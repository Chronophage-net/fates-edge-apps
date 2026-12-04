/**
 * Fate's Edge - Express API Routes
 * v8 – Full character storage (room.characters) + WebSocket parity
 * v9 – Adventure Engine routes wired in (see server/adventure.js)
 * v10 – /api/modules now includes standalone adventure JSONs from data/adventures/
 * v11 – FIXED: /api/modules legacy-module scan referenced an undefined
 *       `content` variable (only ever defined in the second, unrelated
 *       loop below) inside a try/catch that silently swallowed the
 *       resulting ReferenceError. Every module directory under
 *       server/modules/ therefore threw and was dropped from the list
 *       on every single call, with zero visible error -- only
 *       standalone data/adventures/*.json files ever made it into
 *       /api/modules. Changed `content.tier` to `manifest.tier`, which
 *       is what's actually in scope at that point. See the CHANGED
 *       comment at the call site below.
 */

const express = require('express');
const fs = require('fs');
const fsPromises = fs.promises;
const path = require('path');
const crypto = require('crypto');
const room = require('./room.js');
const deck = require('./deck.js');
const deckRng = require('./rng.js'); // NEW: per-room-seedable shuffle RNG (see rng.js)
const { safeAssign, buildSafeDict, isSafeModuleId, isSafeCampaignCode, clampCount, UNSAFE_KEYS, createRateLimiter, MAX_NAME_LENGTH, isSpectator } = require('./security.js');
const adventure = require('./adventure.js');
const adventureRecovery = require('./adventure-recovery.js');
const timers = require('./timers.js'); // NEW: ad-hoc timers -- deliberately separate from adventure.js, see server/timers.js header
const { deriveManifestFromContent } = require('./module-manifest-utils.js');
const auth = require('./auth.js');
const turn = require('./turn.js');

let config = {};

function timingSafeEqual(a, b) {
    const bufA = Buffer.from(String(a));
    const bufB = Buffer.from(String(b));
    if (bufA.length !== bufB.length) {
        crypto.timingSafeEqual(bufA, bufA);
        return false;
    }
    return crypto.timingSafeEqual(bufA, bufB);
}

function authenticate(req, res, next) {
    if (config.manager) {
        if (!req.managerClaims) return res.status(403).json({ error: 'Managed room token required' });
        req.apiKeyData = { name: req.managerClaims.sub };
        return next();
    }
    const apiKey = req.headers['x-api-key'] || req.query.apiKey;
    if (!apiKey) return res.status(401).json({ error: 'API key required' });
    if (!config.apiKey || !timingSafeEqual(apiKey, config.apiKey)) {
        return res.status(403).json({ error: 'Invalid API key' });
    }
    req.apiKeyData = { name: 'System' };
    next();
}

// ─── Pluggable storage ──────────────────────────────────────────────
let storage = null;
try {
    storage = require('./storage.js');
    console.log('📦 Using custom storage module for campaigns.');
} catch (e) {
    storage = {
        async saveCampaign(roomCode, campaignCode, data) {
            const campaignsDir = path.join(__dirname, 'campaigns');
            await fsPromises.mkdir(campaignsDir, { recursive: true });
            const fileName = `${roomCode}-${campaignCode}.json`;
            const filePath = path.join(campaignsDir, fileName);
            await fsPromises.writeFile(filePath, JSON.stringify(data, null, 2));
            const files = await getCampaignFilesAsync(roomCode, campaignsDir);
            const MAX_CAMPAIGNS = 2;
            if (files.length > MAX_CAMPAIGNS) {
                const toDelete = files.slice(MAX_CAMPAIGNS);
                for (const file of toDelete) {
                    try { await fsPromises.unlink(file.path); } catch (e) { /* ignore */ }
                }
            }
            return campaignCode;
        },
        async loadCampaign(roomCode, campaignCode) {
            const campaignsDir = path.join(__dirname, 'campaigns');
            const fileName = `${roomCode}-${campaignCode}.json`;
            const filePath = path.join(campaignsDir, fileName);
            const data = await fsPromises.readFile(filePath, 'utf-8');
            return JSON.parse(data);
        },
        // NEW: dedicated auto-save read/write, in a SEPARATE directory
        // from the manual-share campaigns above. Same fix as storage.js's
        // dedicated `autosaves` table -- if this reused saveCampaign's
        // directory/pruning (MAX_CAMPAIGNS=2, keyed by mtime), constant
        // auto-save churn would crowd out and silently delete a player's
        // manually-uploaded !gm upload snapshot before they got to use
        // it. One file per room, always overwritten in place, nothing to
        // prune.
        async saveAutoSave(roomCode, data) {
            const autosaveDir = path.join(__dirname, 'campaigns', 'autosave');
            await fsPromises.mkdir(autosaveDir, { recursive: true });
            const filePath = path.join(autosaveDir, `${roomCode}.json`);
            await fsPromises.writeFile(filePath, JSON.stringify(data, null, 2));
        },
        async loadAutoSave(roomCode) {
            const filePath = path.join(__dirname, 'campaigns', 'autosave', `${roomCode}.json`);
            const data = await fsPromises.readFile(filePath, 'utf-8');
            return JSON.parse(data);
        }
    };
    console.log('📁 Using file system storage for campaigns.');
}

async function getCampaignFilesAsync(roomCode, campaignsDir) {
    const files = await fsPromises.readdir(campaignsDir);
    const filtered = files.filter(f => f.startsWith(`${roomCode}-`) && f.endsWith('.json'));
    const stats = await Promise.all(filtered.map(async (f) => {
        const fullPath = path.join(campaignsDir, f);
        const stat = await fsPromises.stat(fullPath);
        return { name: f, path: fullPath, mtime: stat.mtime };
    }));
    return stats.sort((a, b) => b.mtime - a.mtime);
}

function createApiRouter(appConfig) {
    config = appConfig;
    const router = express.Router();

    // ─── Health ──────────────────────────────────────────────────────
    router.get('/healthz', (req, res) => res.status(200).send('OK'));
    router.get('/api/healthz', (req, res) => res.status(200).send('OK'));
    router.get(config.healthEndpoint, (req, res) => {
        const totalClients = Array.from(room.rooms.values()).reduce((sum, entry) => sum + entry.clients.size, 0);
        res.json({
            status: 'ok',
            timestamp: Date.now(),
            uptime: process.uptime(),
            stats: {
                totalRooms: room.rooms.size,
                totalClients
            }
        });
    });

    // ─── General API rate limiting ─────────────────────────────────────
    // NEW: previously only /api/auth/login and /api/auth/register were
    // rate-limited (see below); the rest of the API had no per-IP request
    // cap at all (see ROADMAP.md's former "General API rate limiting" item
    // and DESIGN.md §5). This is deliberately placed AFTER the health-check
    // routes above (so uptime monitors / load balancer health probes are
    // never throttled -- they've already been handled and responded to by
    // the time a request would reach this middleware) and BEFORE every
    // other route (so everything else, including TURN credentials and the
    // room list below, is covered). It stacks with -- doesn't replace --
    // the tighter auth-specific limiters further down: this one is a
    // broad, generous ceiling meant to blunt scripted abuse, not to get in
    // the way of normal interactive use. Set API_RATE_LIMIT_MAX=0 to
    // disable it entirely (e.g. if a deployment already rate-limits at a
    // reverse proxy/CDN layer and doesn't want it done twice).
    if (config.apiRateLimitMax > 0) {
        router.use(createRateLimiter({
            windowMs: config.apiRateLimitWindowMs,
            max: config.apiRateLimitMax,
            message: 'Too many requests. Please slow down.'
        }));
    }

    // ─── TURN credentials ─────────────────────────────────────────────
    // Deliberately NOT behind `authenticate` (the admin API key). Any
    // player's browser needs this to establish voice chat, same trust
    // boundary as being able to join a room/WS connection at all -- the
    // credential itself is short-lived (see turn.js) specifically so it's
    // safe to hand out without an admin key.
    router.get('/api/turn-credentials', (req, res) => {
        const label = typeof req.query.clientId === 'string' ? req.query.clientId : 'anon';
        const result = turn.mintCredentials(config, label);
        if (!result) {
            return res.status(404).json({ error: 'No TURN server configured on this deployment.' });
        }
        res.json(result);
    });

    // ─── Recent server log (web console) ─────────────────────────────
    router.get('/api/admin/log', authenticate, (req, res) => {
        const since = Math.max(0, parseInt(req.query.since, 10) || 0);
        res.json({ entries: require('./logger.js').recentLogs(since) });
    });

    // ─── Room list ──────────────────────────────────────────────────
    router.get('/api/rooms', authenticate, (req, res) => {
        // This used to reference an undefined `roomStats` and answer every
        // call with a 500, which broke the CLI's `rooms list`.
        const roomStats = Array.from(room.rooms.keys()).map(key => room.getRoomStats(key)).filter(Boolean);
        const totalClients = roomStats.reduce((sum, entry) => sum + entry.clients, 0);
        res.json({ rooms: roomStats, count: roomStats.length, totalClients, timestamp: Date.now() });
    });

    // ─── Optional account auth ──────────────────────────────────────
    // NEW: layered on top of the existing anonymous room-code+password
    // flow, not a replacement for it. A client that never calls any of
    // these routes keeps working exactly as it always has (see
    // join-room handling in socketio-handlers.js / ws-handlers.js).
    //
    // Only available when the real DB-backed storage module loaded (the
    // file-system fallback above doesn't implement accounts -- reusing
    // that fallback for password hashes/PII didn't seem worth building
    // out, since it exists purely as a last resort for saveCampaign/
    // loadCampaign). hasAccountSupport() gates all account routes so
    // they fail with a clear 503 instead of a confusing TypeError if
    // that fallback is ever active.
    function hasAccountSupport() {
        return typeof storage.createUser === 'function';
    }
    function requireAccountSupport(req, res, next) {
        if (!hasAccountSupport()) {
            return res.status(503).json({ error: 'Account features require the database storage module (server/storage.js), which failed to load. Check server logs.' });
        }
        next();
    }
    async function requireRoomParticipant(req, res, next) {
        try {
            const membership = await storage.getMembership(req.params.code.toUpperCase(), req.user.userId);
            if (isSpectator(membership?.role)) {
                return res.status(403).json({
                    error: 'Spectators can watch this room but cannot change it.',
                    code: 'SPECTATOR_READ_ONLY'
                });
            }
            next();
        } catch (err) {
            next(err);
        }
    }

    // NEW: /api/auth/login and /api/auth/register are the only routes in
    // this file that are reachable WITHOUT the admin x-api-key -- by
    // design, anyone should be able to create an account or log in. That
    // also means they were previously wide open to unlimited password
    // guessing (login) or account-creation spam (register), with nothing
    // slowing an attacker down beyond bcrypt's own per-attempt cost. Cap
    // both to a modest per-IP rate so credential stuffing / brute force
    // is impractical without blocking legitimate users who mistype a
    // password a few times.
    const loginLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 10, message: 'Too many login attempts. Please wait a few minutes and try again.' });
    const registerLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 10, message: 'Too many accounts created from this address. Please try again later.' });

    router.post('/api/auth/register', registerLimiter, requireAccountSupport, async (req, res) => {
        try {
            const { username, password } = req.body || {};
            if (!auth.isValidUsername(username)) {
                return res.status(400).json({ error: 'username must be 3-32 characters: letters, numbers, underscore, dash' });
            }
            if (!auth.isValidPassword(password)) {
                return res.status(400).json({ error: 'password must be 8-256 characters' });
            }
            const existing = await storage.getUserByUsername(username);
            if (existing) {
                return res.status(409).json({ error: 'Username already taken' });
            }
            const passwordHash = await auth.hashPassword(password);
            const user = await storage.createUser(username, passwordHash);
            const token = auth.signToken({ userId: user.id, username: user.username });
            res.status(201).json({ success: true, token, user: { id: user.id, username: user.username } });
        } catch (err) {
            res.status(err.message === 'Username already taken' ? 409 : 500).json({ error: err.message });
        }
    });

    router.post('/api/auth/login', loginLimiter, requireAccountSupport, async (req, res) => {
        try {
            const { username, password } = req.body || {};
            if (!username || !password) {
                return res.status(400).json({ error: 'username and password are required' });
            }
            const user = await storage.getUserByUsername(username);
            // Always run the compare (even against a dummy hash) so a
            // nonexistent username doesn't respond measurably faster than
            // a wrong password -- avoids a trivial username-enumeration
            // timing side-channel.
            const passwordHash = user ? user.password_hash : '$2a$10$invalidsaltinvalidsaltinvalidsalthashvalue0000000000000';
            const ok = await auth.verifyPassword(password, passwordHash);
            if (!user || !ok) {
                return res.status(401).json({ error: 'Invalid username or password' });
            }
            const token = auth.signToken({ userId: user.id, username: user.username });
            res.json({ success: true, token, user: { id: user.id, username: user.username } });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.get('/api/auth/me', requireAccountSupport, auth.requireAuth, async (req, res) => {
        try {
            const user = await storage.getUserById(req.user.userId);
            if (!user) return res.status(404).json({ error: 'User not found' });
            res.json({ id: user.id, username: user.username });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // ─── Room password (persistent, hashed) ────────────────────────
    // NEW: previously room.js exported setRoomPassword() but NOTHING
    // ever called it -- there was no route or socket event that could
    // actually put a password on a room, so the password-gated join
    // check in socketio-handlers.js/ws-handlers.js was permanently dead
    // code. This is the admin/API path (gated by the existing static
    // x-api-key, same as the other /api/rooms/:code/* admin routes);
    // GMs can also set it live from the client via the `set_room_password`
    // socket event (see socketio-handlers.js / ws-handlers.js).
    router.post('/api/rooms/:code/password', authenticate, async (req, res) => {
        try {
            const roomCode = req.params.code.toUpperCase();
            const r = room.getRoom(roomCode); // verify room exists
            const { password } = req.body || {};
            const hash = password ? await auth.hashPassword(String(password)) : null;
            room.setRoomPassword(r, hash); // in-memory (now stores a hash, not plaintext), checked at join time
            if (hasAccountSupport()) {
                await storage.setRoomPasswordHash(roomCode, hash); // survives restarts
            }
            res.json({ success: true, code: roomCode, passwordSet: !!hash });
        } catch (err) {
            res.status(err.message.includes('not found') ? 404 : 500).json({ error: err.message });
        }
    });

    // ─── Account character library (prep for account-owned characters) ──
    // NEW: a per-user character library, capped at storage.MAX_CHARACTERS_
    // PER_USER (5). This is intentionally separate from room.js's
    // room.characters (the live, in-session character state synced to
    // everyone at the table) -- nothing here is wired into a room's live
    // state yet. That bridge (attaching one of your saved characters to a
    // room's live roster on join) is a larger, separate change; this is
    // the account-side storage + CRUD it would build on.
    router.get('/api/account/characters', requireAccountSupport, auth.requireAuth, async (req, res) => {
        try {
            const characters = await storage.listCharacters(req.user.userId);
            res.json({ characters, count: characters.length, limit: storage.MAX_CHARACTERS_PER_USER });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.post('/api/account/characters', requireAccountSupport, auth.requireAuth, async (req, res) => {
        try {
            const { name, data } = req.body || {};
            if (!name || typeof name !== 'string' || UNSAFE_KEYS.has(name) || name.length > MAX_NAME_LENGTH) {
                return res.status(400).json({ error: `A valid character name (max ${MAX_NAME_LENGTH} characters) is required` });
            }
            const character = await storage.createCharacter(req.user.userId, name, data || {});
            res.status(201).json({ success: true, character });
        } catch (err) {
            if (err.code === 'CHARACTER_LIMIT') return res.status(409).json({ error: err.message });
            res.status(500).json({ error: err.message });
        }
    });

    router.put('/api/account/characters/:id', requireAccountSupport, auth.requireAuth, async (req, res) => {
        try {
            const character = await storage.updateCharacterById(req.user.userId, req.params.id, req.body || {});
            if (!character) return res.status(404).json({ error: 'Character not found' });
            res.json({ success: true, character });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.delete('/api/account/characters/:id', requireAccountSupport, auth.requireAuth, async (req, res) => {
        try {
            const deleted = await storage.deleteCharacter(req.user.userId, req.params.id);
            if (!deleted) return res.status(404).json({ error: 'Character not found' });
            res.json({ success: true });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // ─── v4.8: Character registration -- the bridge between the account
    // character library above and a room's live roster (room.characters),
    // flagged as a "planned follow-up" in this file's docs block for a
    // while. Binds one library character to `(room, account)`; at most one
    // live claim per account per room -- claiming again just replaces it.
    //
    // This is a plain JWT-authed REST route (not gated on a live socket
    // connection), so a player can claim a character before ever opening
    // a room connection; socketio-handlers.js / ws-handlers.js re-resolve
    // the claim automatically against the live room on join/rejoin.
    router.post('/api/rooms/:code/claim-character', requireAccountSupport, auth.requireAuth, requireRoomParticipant, async (req, res) => {
        try {
            const roomCode = req.params.code.toUpperCase();
            const { characterId } = req.body || {};
            if (!characterId) return res.status(400).json({ error: 'characterId is required' });

            const banned = await storage.isMemberBanned(roomCode, req.user.userId);
            if (banned) return res.status(403).json({ error: 'You are banned from this room' });

            const libraryChar = await storage.getCharacterById(req.user.userId, characterId);
            if (!libraryChar) return res.status(404).json({ error: 'Character not found in your library' });

            await storage.setCharacterClaim(roomCode, req.user.userId, characterId);

            // Also apply immediately to the room's LIVE roster, if that
            // room happens to exist in memory right now (a GM-hosted room
            // with connected clients). If it doesn't yet, the claim row
            // alone is enough -- join-room/handshake resolves it later.
            let liveRoom = null;
            try { liveRoom = room.getRoom(roomCode); } catch (e) { liveRoom = null; }
            if (liveRoom) {
                const snapshot = { name: libraryChar.name, ...(libraryChar.data || {}) };
                const char = room.updateCharacter(liveRoom, libraryChar.name, { ...snapshot, ownerId: req.user.userId });
                if (!liveRoom.characterClaims) liveRoom.characterClaims = Object.create(null);
                liveRoom.characterClaims[req.user.userId] = room.normalizeCharKey(libraryChar.name);
                room.broadcastToRoom(roomCode, 'character_claimed', { userId: req.user.userId, characterId, name: libraryChar.name });
                room.broadcastToRoom(roomCode, 'state-updated', { characters: room.getCharacters(liveRoom), timestamp: Date.now() });
            }

            res.json({ success: true, roomCode, characterId, name: libraryChar.name });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.delete('/api/rooms/:code/claim-character', requireAccountSupport, auth.requireAuth, requireRoomParticipant, async (req, res) => {
        try {
            const roomCode = req.params.code.toUpperCase();
            const existing = await storage.getCharacterClaim(roomCode, req.user.userId);
            await storage.deleteCharacterClaim(roomCode, req.user.userId);

            let liveRoom = null;
            try { liveRoom = room.getRoom(roomCode); } catch (e) { liveRoom = null; }
            if (liveRoom && liveRoom.characterClaims) {
                delete liveRoom.characterClaims[req.user.userId];
                room.broadcastToRoom(roomCode, 'character_released', { userId: req.user.userId });
            }

            res.json({ success: true, roomCode, wasClaimed: !!existing });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.get('/api/rooms/:code/claim-character', requireAccountSupport, auth.requireAuth, async (req, res) => {
        try {
            const roomCode = req.params.code.toUpperCase();
            const claim = await storage.getCharacterClaim(roomCode, req.user.userId);
            res.json({ claim: claim || null });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // ─── Deck endpoints ─────────────────────────────────────────────
    // NEW: buildDeck() now takes each room's OWN rng (deckRng.getRoomRng(r)),
    // isolated from every other room, instead of the shared global
    // Math.random() -- see rng.js's doc comment for why. Behavior for
    // rooms that never touch the new seed endpoints below is unchanged
    // (still unpredictable draws); the only difference is that draws for
    // any two rooms can no longer influence each other's sequence, and a
    // room's sequence becomes reproducible once you know its seed.
    router.get('/api/rooms/:code/deck', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            if (!r.deck) {
                const rng = deckRng.getRoomRng(r);
                r.deck = deck.buildDeck(rng);
                r.deckHistory = [];
                r.deckOffset = Math.floor(rng() * 1000);
            }
            res.json({
                code: req.params.code.toUpperCase(),
                name: r.name,
                deck: r.deck,
                deckHistory: r.deckHistory || [],
                remaining: r.deck.length,
                offset: r.deckOffset
            });
        } catch (err) {
            res.status(404).json({ error: err.message });
        }
    });

    router.post('/api/rooms/:code/deck/shuffle', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const rng = deckRng.getRoomRng(r);
            r.deck = deck.buildDeck(rng);
            r.deckOffset = Math.floor(rng() * 1000);
            r.lastActivity = Date.now();
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'deck-shuffled', {
                source: 'api',
                remaining: r.deck.length,
                timestamp: Date.now()
            });
            res.json({ success: true, code: roomCode, remaining: r.deck.length, message: 'Deck shuffled' });
        } catch (err) {
            res.status(404).json({ error: err.message });
        }
    });

    // NEW: read this room's current deck seed -- auto-generates and
    // persists one on first call if the room hasn't drawn/shuffled yet,
    // so this is always safe to call for a "what seed are we on?" display.
    router.get('/api/rooms/:code/deck/seed', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            res.json({ code: req.params.code.toUpperCase(), seed: deckRng.getRoomSeed(r) });
        } catch (err) {
            res.status(404).json({ error: err.message });
        }
    });

    // NEW: explicitly (re)seed this room's deck RNG and immediately
    // rebuild+reshuffle the deck under the new seed, so the room's very
    // next draw is reproducible from a known starting point -- useful for
    // tournament play (every table plays the identical sequence) and for
    // reproducing a specific draw sequence when chasing down a bug.
    // `seed` (required) can be any string/number; the same seed on the
    // same room always regenerates the identical card order.
    router.post('/api/rooms/:code/deck/seed', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { seed } = req.body;
            if (seed === undefined || seed === null || seed === '') {
                return res.status(400).json({ error: 'seed is required' });
            }
            deckRng.setRoomSeed(r, seed);
            r.deck = deck.buildDeck(deckRng.getRoomRng(r));
            r.deckHistory = [];
            r.lastActivity = Date.now();
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'deck-shuffled', {
                source: 'api',
                reason: 'reseeded',
                remaining: r.deck.length,
                timestamp: Date.now()
            });
            res.json({ success: true, code: roomCode, seed: r.data.deckSeed, remaining: r.deck.length });
        } catch (err) {
            res.status(404).json({ error: err.message });
        }
    });

    router.post('/api/rooms/:code/deck/draw', authenticate, async (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { region = 'Acasia' } = req.body;
            const count = clampCount(req.body.count);
            const rng = deckRng.getRoomRng(r);
            if (!r.deck || r.deck.length === 0) r.deck = deck.buildDeck(rng);
            if (r.deck.length < count) r.deck = deck.buildDeck(rng);

            const drawn = [];
            for (let i = 0; i < count; i++) {
                if (r.deck.length === 0) r.deck = deck.buildDeck(rng);
                drawn.push(r.deck.pop());
            }

            const regionData = await deck.loadRegionData(region);
            const isCrown = count === 5;
            const synthesis = isCrown
                ? deck.synthesiseCrownSpread(drawn.slice(0, 4), drawn[4], regionData, region)
                : deck.synthesiseConsequence(drawn, regionData);

            const result = {
                cards: drawn,
                synthesis,
                type: isCrown ? 'crown' : String(count),
                region,
                remaining: r.deck.length,
                timestamp: Date.now()
            };

            r.deckHistory = r.deckHistory || [];
            r.deckHistory.push({
                cards: drawn.map(c => c.isJoker ? `🃏${c.rank}` : `${c.rankName} of ${c.suitName}`).join(' | '),
                synthesis: typeof synthesis === 'string' ? synthesis : (synthesis?.synthesis || synthesis),
                type: isCrown ? 'Crown Spread' : `${count} Draw${count > 1 ? 's' : ''}`,
                timestamp: Date.now()
            });
            if (r.deckHistory.length > config.maxDeckHistory) r.deckHistory = r.deckHistory.slice(-config.maxDeckHistory);

            r.lastActivity = Date.now();
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'deck-drawn', result);
            res.json({ success: true, code: roomCode, ...result, deliveredTo: r.clients.size });
        } catch (err) {
            res.status(404).json({ error: err.message });
        }
    });

    router.post('/api/rooms/:code/deck/crown', authenticate, async (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { region = 'Acasia' } = req.body;
            const rng = deckRng.getRoomRng(r);
            if (!r.deck || r.deck.length < 5) r.deck = deck.buildDeck(rng);

            const cards = [];
            for (let i = 0; i < 5; i++) {
                if (r.deck.length === 0) r.deck = deck.buildDeck(rng);
                cards.push(r.deck.pop());
            }
            const mainCards = cards.slice(0, 4);
            const wildcard = cards[4];

            const regionData = await deck.loadRegionData(region);
            const result = deck.synthesiseCrownSpread(mainCards, wildcard, regionData, region);

            r.deckHistory = r.deckHistory || [];
            r.deckHistory.push({
                cards: cards.map(c => c.isJoker ? `🃏${c.rank}` : `${c.rankName} of ${c.suitName}`).join(' | '),
                synthesis: result.synthesis,
                type: 'Crown Spread',
                timestamp: Date.now()
            });
            r.lastActivity = Date.now();

            const response = {
                success: true,
                code: req.params.code.toUpperCase(),
                cards, mainCards, wildcard,
                result, remaining: r.deck.length,
                timestamp: Date.now()
            };
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'crown-spread', response);
            res.json(response);
        } catch (err) {
            res.status(404).json({ error: err.message });
        }
    });

    router.get('/api/rooms/:code/deck/history', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const limit = parseInt(req.query.limit) || 50;
            const history = (r.deckHistory || []).slice(-limit);
            res.json({
                code: req.params.code.toUpperCase(),
                name: r.name,
                history, count: history.length,
                total: r.deckHistory?.length || 0
            });
        } catch (err) {
            res.status(404).json({ error: err.message });
        }
    });

    router.delete('/api/rooms/:code/deck/history', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            r.deckHistory = [];
            r.lastActivity = Date.now();
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'deck-history-cleared', { source: 'api', timestamp: Date.now() });
            res.json({ success: true, code: roomCode, message: 'Deck history cleared' });
        } catch (err) {
            res.status(404).json({ error: err.message });
        }
    });

    // ─── Clients: list, kick, ban, unban ───────────────────────────
    router.get('/api/rooms/:code/clients', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const clients = room.getClientsList(r);
            res.json({ code: r.code, clients });
        } catch (err) {
            res.status(404).json({ error: err.message });
        }
    });

    router.post('/api/rooms/:code/clients/:clientId/kick', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const targetId = req.params.clientId;
            if (!r.clients.has(targetId)) {
                return res.status(404).json({ error: 'Client not found in room' });
            }
            const reason = req.body.reason || 'Kicked by API admin';
            const success = room.kickClient(r, targetId, reason);
            if (success) {
                room.broadcastToRoom(r.code, 'presence', { clients: room.getClientsList(r) });
                res.json({ success: true, message: `Client ${targetId} kicked.` });
            } else {
                res.status(500).json({ error: 'Failed to kick client' });
            }
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.post('/api/rooms/:code/clients/:clientId/ban', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const targetId = req.params.clientId;
            const reason = req.body.reason || 'Banned by API admin';
            room.banClient(r, targetId, reason);
            room.broadcastToRoom(r.code, 'presence', { clients: room.getClientsList(r) });
            res.json({ success: true, message: `Client ${targetId} banned.` });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.post('/api/rooms/:code/clients/:clientId/unban', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const targetId = req.params.clientId;
            const removed = room.unbanClient(r, targetId);
            res.json({ success: true, message: removed ? `Client ${targetId} unbanned.` : `Client ${targetId} was not banned.` });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // ─── Role assignment (Co-GM / Assistant GM / Player / Spectator) ───
    // NEW: the socket-only `role_change_request` event (see room.js's
    // handleRoleChangeRequest and ROLES.md) required an in-room GM
    // connection to act as the sender. That left every REST-only
    // integration (the Discord bot's admin commands are entirely
    // apiRequest()-based) with no way to promote/demote anyone at all,
    // even though the Roll20 integration and Foundry bridge already had
    // (or could easily add) the same capability over their own socket
    // connections. This route uses room.setClientRole() -- same mutation,
    // broadcasts, and persist semantics as the socket path, but trusted
    // by the API key alone (no sender/GM check), exactly like the
    // kick/ban routes just above never check a sender's role either.
    router.post('/api/rooms/:code/clients/:clientId/role', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const targetId = req.params.clientId;
            if (!r.clients.has(targetId)) {
                return res.status(404).json({ error: 'Client not found in room' });
            }
            const { role, persist } = req.body || {};
            const result = room.setClientRole(r, targetId, role, !!persist);
            if (!result.ok) {
                return res.status(400).json({ error: result.error });
            }
            res.json({ success: true, targetId, role: result.role, persist: result.persist });
        } catch (err) {
            res.status(404).json({ error: err.message });
        }
    });

    // ─── Ban/unban by persistent account (userId), not live client id ──
    // NEW: the routes above ban whoever currently holds a given
    // socket/ws id, which resets the moment that id disconnects. These
    // target a userId directly (from a membership row, or from the AI
    // GM bot's own knowledge of who's misbehaving), so it works even
    // against someone who isn't connected right now, and survives their
    // next reconnect under a fresh id. Requires account support.
    router.post('/api/rooms/:code/members/:userId/ban', authenticate, requireAccountSupport, async (req, res) => {
        try {
            if (!room.validateRoomCode(req.params.code)) {
                return res.status(400).json({ error: 'Invalid room code format' });
            }
            const roomKey = req.params.code.toUpperCase();
            await room.setMemberBannedByUserId(roomKey, req.params.userId, true);
            res.json({ success: true, message: `User ${req.params.userId} banned from room ${roomKey}.` });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.post('/api/rooms/:code/members/:userId/unban', authenticate, requireAccountSupport, async (req, res) => {
        try {
            if (!room.validateRoomCode(req.params.code)) {
                return res.status(400).json({ error: 'Invalid room code format' });
            }
            const roomKey = req.params.code.toUpperCase();
            await room.setMemberBannedByUserId(roomKey, req.params.userId, false);
            res.json({ success: true, message: `User ${req.params.userId} unbanned from room ${roomKey}.` });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // ─── Modules ──────────────────────────────────────────────────────
    // NEW: also mounted at /api/rooms/:code/modules (see listModulesHandler
    // below) -- the module catalog itself isn't room-scoped, but the AI GM
    // bot's apiRequest() helper always builds URLs as
    // `${API_BASE}/rooms/${ROOM_CODE}/${...}`, so `apiRequest('GET',
    // ['modules'])` was hitting a path that never existed server-side and
    // 404ing every time (`!gm modules`/module-browsing commands). Both
    // routes now serve the identical handler/response.
    function listModulesHandler(req, res) {
        const modules = [];
        // 1. Scan <repo-root>/modules/ (installable module folders).
        // FIX: this was `path.join(__dirname, 'modules')` -- __dirname
        // here is server/, so that resolved to server/modules/, which
        // has never existed. The real directory (what the Dockerfile
        // COPYs, what generate-manifest.js targets, and where the
        // shipped example-module/ actually lives) is one level up. Every
        // module install/list/push/cleanup route below had this same bug.
        const modulesPath = path.join(__dirname, '..', 'modules');
        if (fs.existsSync(modulesPath)) {
            const items = fs.readdirSync(modulesPath);
            for (const item of items) {
                const itemPath = path.join(modulesPath, item);
                if (fs.statSync(itemPath).isDirectory()) {
                    const manifestPath = path.join(itemPath, 'manifest.json');
                    if (fs.existsSync(manifestPath)) {
                        try {
                            const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
                            modules.push({
                                id: item,
                                name: manifest.name || item,
                                version: manifest.version || '1.0.0',
                                description: manifest.description || '',
                                author: manifest.author || '',
                                type: manifest.type || 'module',
                                icon: manifest.icon || '📦',
                                route: manifest.route || null,
                                // FIXED: was `content.tier || content.tierRange || '?'`.
                                // `content` doesn't exist in this scope (it's only
                                // defined in the standalone-adventure-JSON loop
                                // below) -- that ReferenceError was thrown on every
                                // iteration and silently swallowed by the catch
                                // block below, so no module directory ever made it
                                // into this list. `manifest` is what's actually in
                                // scope here and is what tier data should come from.
                                tier: manifest.tier || manifest.tierRange || '?'
                            });
                        } catch (e) { /* ignore */ }
                    }
                }
            }
        }

        // 2. Scan data/adventures/ for standalone adventure JSON files
        const adventuresDir = path.resolve(process.cwd(), 'data', 'adventures');
        if (fs.existsSync(adventuresDir)) {
            const files = fs.readdirSync(adventuresDir);
            for (const file of files) {
                if (file.endsWith('.json')) {
                    const id = path.basename(file, '.json');
                    try {
                        const content = JSON.parse(fs.readFileSync(path.join(adventuresDir, file), 'utf-8'));
                        modules.push({
                            id: id,
                            name: content.title || id,
                            version: content.version || '1.0.0',
                            description: content.description || '',
                            author: content.author || '',
                            type: 'adventure',
                            icon: content.icon || '📖',
                            route: null,
                            // FIX: this loop never set tier/tierRange at all (unlike
                            // the server/modules/ branch above, which reads
                            // manifest.tier || manifest.tierRange), even though every
                            // standalone adventure JSON here already carries both
                            // fields. Callers (e.g. the AI GM bot's adventure-director
                            // `${m.tierRange || m.tier || '?'}`) always fell back to
                            // '?' for anything sourced from this directory.
                            tier: content.tier || content.tierRange || '?',
                            tierRange: content.tierRange || content.tier || '?'
                        });
                    } catch (e) { /* skip invalid JSON */ }
                }
            }
        }

        res.json({ modules, count: modules.length, timestamp: Date.now() });
    }
    router.get('/api/modules', authenticate, listModulesHandler);
    router.get('/api/rooms/:code/modules', authenticate, listModulesHandler);

    // Permanently install an adventure module: writes manifest.json +
    // adventure.json to server/modules/<id>/, so it shows up in the list
    // above and can be loaded by anyone (bot or human GM) from then on --
    // unlike POST /api/rooms/:code/adventure/load-custom, which only ever
    // exists in that one room's memory. `manifest` is optional; if
    // omitted, one is derived from content's own title/description/
    // author/tier (see module-manifest-utils.js -- the same derivation
    // the generate-manifest.js CLI script uses for files dropped in by
    // hand, so the two paths can't disagree).
    router.post('/api/modules', authenticate, async (req, res) => {
        try {
            const { id, content, manifest: manifestOverrides, overwrite } = req.body;

            if (!id || !isSafeModuleId(id)) {
                return res.status(400).json({ error: 'A valid id is required (letters, numbers, underscore, dash; 1-64 chars)' });
            }
            if (!content || typeof content !== 'object') {
                return res.status(400).json({ error: 'content (the adventure object) is required' });
            }
            if (!content.title) {
                return res.status(400).json({ error: 'content.title is required' });
            }
            if (!Array.isArray(content.acts) || content.acts.length === 0) {
                return res.status(400).json({ error: 'content.acts must be a non-empty array' });
            }

            const moduleDir = path.join(__dirname, '..', 'modules', id);
            const manifestPath = path.join(moduleDir, 'manifest.json');
            const adventurePath = path.join(moduleDir, 'adventure.json');

            if (fs.existsSync(moduleDir) && !overwrite) {
                return res.status(409).json({ error: `Module "${id}" already exists. Pass { overwrite: true } to replace it.` });
            }

            const manifest = deriveManifestFromContent(content, manifestOverrides || {});

            await fsPromises.mkdir(moduleDir, { recursive: true });
            await fsPromises.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
            await fsPromises.writeFile(adventurePath, JSON.stringify(content, null, 2));

            res.json({ success: true, id, manifest, message: `Module "${id}" installed permanently.` });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.post('/api/modules/:id/push', authenticate, (req, res) => {
        try {
            const moduleId = req.params.id;
            if (!isSafeModuleId(moduleId)) {
                return res.status(400).json({ error: 'Invalid module id' });
            }
            const { roomCode } = req.body;
            const modulesPath = path.join(__dirname, '..', 'modules', moduleId);
            if (!fs.existsSync(modulesPath)) return res.status(404).json({ error: 'Module not found' });
            const manifestPath = path.join(modulesPath, 'manifest.json');
            if (!fs.existsSync(manifestPath)) return res.status(404).json({ error: 'Module manifest not found' });

            const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
            const moduleData = { id: moduleId, manifest, files: {} };
            const files = fs.readdirSync(modulesPath);
            for (const file of files) {
                if (file !== 'manifest.json') {
                    const filePath = path.join(modulesPath, file);
                    if (fs.statSync(filePath).isFile()) {
                        moduleData.files[file] = fs.readFileSync(filePath, 'utf-8');
                    }
                }
            }

            if (roomCode) {
                const r = room.getRoom(roomCode);
                const roomKey = roomCode.toUpperCase();
                room.broadcastToRoom(roomKey, 'module-push', {
                    source: 'api',
                    module: moduleData,
                    timestamp: Date.now(),
                    pushedBy: req.apiKeyData.name
                });
                res.json({ success: true, module: moduleId, room: roomKey, clients: r.clients.size, message: `Module ${manifest.name} pushed to room ${roomKey}` });
            } else {
                let totalClients = 0;
                for (const [code, r] of room.rooms) {
                    const clientCount = r.clients.size;
                    if (clientCount > 0) {
                        room.broadcastToRoom(code, 'module-push', { source: 'api', module: moduleData, timestamp: Date.now(), pushedBy: req.apiKeyData.name });
                        totalClients += clientCount;
                    }
                }
                res.json({ success: true, module: moduleId, rooms: room.rooms.size, clients: totalClients, message: `Module ${manifest.name} pushed to all rooms` });
            }
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    router.post('/api/modules/:id/cleanup', authenticate, (req, res) => {
        try {
            const moduleId = req.params.id;
            if (!isSafeModuleId(moduleId)) {
                return res.status(400).json({ error: 'Invalid module id' });
            }
            const { roomCode } = req.body;

            if (roomCode) {
                const r = room.getRoom(roomCode);
                const roomKey = roomCode.toUpperCase();
                room.broadcastToRoom(roomKey, 'module-cleanup', { source: 'api', moduleId, timestamp: Date.now(), cleanedBy: req.apiKeyData.name });
                res.json({ success: true, module: moduleId, room: roomKey, message: `Module ${moduleId} cleanup requested for room ${roomKey}` });
            } else {
                let totalClients = 0;
                for (const [code, r] of room.rooms) {
                    const clientCount = r.clients.size;
                    if (clientCount > 0) {
                        room.broadcastToRoom(code, 'module-cleanup', { source: 'api', moduleId, timestamp: Date.now(), cleanedBy: req.apiKeyData.name });
                        totalClients += clientCount;
                    }
                }
                res.json({ success: true, module: moduleId, rooms: room.rooms.size, clients: totalClients, message: `Module ${moduleId} cleanup requested for all rooms` });
            }
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // ─── Soundboard sound search (Freesound proxy) ──────────────────
    // Backs the GM soundboard panel's "Search Sounds" modal (see
    // js/features/gm-tools/sound-search.js in the web client). This
    // proxies https://freesound.org's text-search API so the Freesound
    // API key stays server-side -- it is never sent to the browser.
    // Behind `authenticate` (the same admin x-api-key every other GM-only
    // route here uses) since it costs real Freesound quota per call; the
    // web client already prompts the GM for this key for the equivalent
    // VTT character-push feature (see vtt-connected.js), so this doesn't
    // introduce a new credential the GM has to manage.
    const soundSearchLimiter = createRateLimiter({
        windowMs: 60 * 1000,
        max: 20,
        message: 'Too many sound searches. Please wait a moment and try again.'
    });

    router.get('/api/soundboard/search', soundSearchLimiter, authenticate, async (req, res) => {
        if (!config.freesoundApiKey) {
            return res.status(503).json({ error: 'Sound search is not configured on this server (missing FREESOUND_API_KEY).' });
        }

        const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
        if (!q || q.length < 2) {
            return res.status(400).json({ error: 'Search query must be at least 2 characters' });
        }
        // Freesound query strings top out well under this, but there's no
        // reason to forward an absurdly long value to their API either.
        if (q.length > 200) {
            return res.status(400).json({ error: 'Search query is too long' });
        }

        const page = clampCount(req.query.page, { min: 1, max: 1000, fallback: 1 });
        const pageSize = clampCount(req.query.page_size, { min: 1, max: 50, fallback: 20 });

        try {
            const freesoundUrl = `https://freesound.org/apiv2/text-search/?query=${encodeURIComponent(q)}&page=${page}&page_size=${pageSize}&fields=id,name,previews,license,username,duration,description`;
            const response = await fetch(freesoundUrl, {
                headers: { 'Authorization': `Token ${config.freesoundApiKey}` }
            });

            if (response.status === 429) {
                return res.status(429).json({ error: 'Freesound rate limit exceeded. Please wait a moment and try again.' });
            }
            if (!response.ok) {
                throw new Error(`Freesound API error: ${response.status}`);
            }

            const data = await response.json();
            const results = (data.results || []).map(sound => ({
                id: sound.id,
                name: sound.name,
                username: sound.username,
                duration: sound.duration,
                license: sound.license,
                preview_url: sound.previews?.['preview-hq-mp3'] || sound.previews?.['preview-lq-mp3'] || null,
                description: (sound.description || '').slice(0, 200)
            }));

            res.json({
                count: data.count || 0,
                page,
                pageSize,
                hasNext: Boolean(data.next),
                hasPrevious: Boolean(data.previous),
                results
            });
        } catch (err) {
            console.error('[Soundboard Search] Error:', err.message);
            res.status(502).json({ error: 'Failed to search sounds' });
        }
    });

    // ─── Soundboard sound "download" (resolve a direct playable URL) ──
    // NOTE: Freesound's true original-file download endpoint
    // (/apiv2/sounds/:id/download/) requires three-legged OAuth2, which
    // this server -- authenticating to Freesound with a plain API-key
    // Token, same as the search route above -- cannot obtain. This route
    // does NOT attempt that; it just re-resolves the sound's preview URL
    // server-side (useful if a client only has the numeric Freesound ID,
    // e.g. from a track's stored attribution, and wants a fresh preview
    // link without re-running a search). The soundboard's actual "Add"
    // flow uses the preview URL returned by /search directly and never
    // needs this route at all.
    router.get('/api/soundboard/download/:id', authenticate, async (req, res) => {
        if (!config.freesoundApiKey) {
            return res.status(503).json({ error: 'Sound search is not configured on this server (missing FREESOUND_API_KEY).' });
        }
        const id = req.params.id;
        if (!/^\d+$/.test(String(id))) {
            return res.status(400).json({ error: 'Invalid sound id' });
        }
        try {
            const metaResponse = await fetch(
                `https://freesound.org/apiv2/sounds/${id}/?fields=id,name,previews,license,username`,
                { headers: { 'Authorization': `Token ${config.freesoundApiKey}` } }
            );
            if (metaResponse.status === 429) {
                return res.status(429).json({ error: 'Freesound rate limit exceeded. Please wait a moment and try again.' });
            }
            if (!metaResponse.ok) {
                throw new Error(`Failed to fetch sound metadata: ${metaResponse.status}`);
            }
            const meta = await metaResponse.json();
            const previewUrl = meta.previews?.['preview-hq-mp3'] || meta.previews?.['preview-lq-mp3'] || null;
            if (!previewUrl) {
                return res.status(404).json({ error: 'No playable preview available for this sound.' });
            }
            res.json({ id: meta.id, name: meta.name, username: meta.username, license: meta.license, url: previewUrl });
        } catch (err) {
            console.error('[Soundboard Download] Error:', err.message);
            res.status(502).json({ error: 'Failed to resolve sound' });
        }
    });

    // ─── Adventure Engine ───────────────────────────────────────────
    // See server/adventure.js for the underlying state machine. These
    // routes let a GM's own tooling -- or a fully automated/AI agent --
    // drive an entire adventure through plain authenticated REST calls.
    // They call the exact same functions the matching WS/Socket.io
    // commands do, so everyone in the room sees the same updates via
    // room.broadcastToRoom() regardless of which path drove the change.
    // "Pushing" an adventure's source content to human clients still
    // uses the /api/modules/:id/push route above, unchanged -- these
    // routes are for the LIVE, authoritative state instead.

    router.post('/api/rooms/:code/public-memory/forget', authenticate, (req, res) => {
        try {
            const r=room.getRoom(req.params.code);
            const query=String(req.body?.query || '').trim().toLowerCase();
            if(!query || query.length>500)return res.status(400).json({error:'Supply a query up to 500 characters.'});
            r.chatHistory=(r.chatHistory || []).filter(m=>!String(m.text||'').toLowerCase().includes(query));
            room.broadcastToRoom(r.code,'public-memory-forgotten',{query});
            res.json({success:true});
        } catch(err){res.status(404).json({error:err.message});}
    });

    router.post('/api/rooms/:code/rotate-code', authenticate, (req, res) => {
        // Managed/cluster placements must rotate through their shared manager, not this local directory.
        if(config.manager || config.redisUrl || Number(process.env.CLUSTER_WORKERS || 0)>1 || process.env.CLUSTER_WORKERS==='auto')
            return res.status(409).json({error:'Rotate through the placement manager in clustered deployments.'});
        try { res.json(room.rotateRoomCode(req.params.code,String(req.body?.code || '').toUpperCase())); }
        catch(err) { res.status(400).json({error:err.message}); }
    });

    router.get('/api/rooms/:code/public-sheet/:clientId', authenticate, (req, res) => {
        try {
            const r=room.getRoom(req.params.code), actor=r.clients.get(req.params.clientId);
            const claim=actor?.userId && r.characterClaims?.[actor.userId];
            const sheet=claim && r.characters?.[claim];
            if(!sheet || (sheet.ownerId && String(sheet.ownerId)!==String(actor.userId)))return res.status(403).json({error:'Claim your own character before requesting its full sheet.'});
            res.json(sheet);
        } catch(err){res.status(404).json({error:err.message});}
    });

    router.get('/api/rooms/:code/public-context', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const knowledge = (r.data?.adventure?.module?.knowledge || []).filter(k => k.revealed === true)
                .map(k => ({ id: k.id, revealed: true, text: String(k.gm || k.text || '') }));
            const chat = (r.chatHistory || []).filter(m => !m.whisper && !m.privateOnly && (!m.recipient || m.recipient === 'all') && !/^!gm\b/i.test(m.text || ''))
                .map(m => ({ id: m.id, text: m.text, sender: m.sender, timestamp: m.timestamp }));
            res.json({ room_id: r.room_id, knowledge, chat });
        } catch (err) { res.status(404).json({ error: err.message }); }
    });

    router.get('/api/rooms/:code/adventure', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            res.json(adventure.getPublicState(r));
        } catch (err) {
            res.status(404).json({ error: err.message });
        }
    });

    router.get('/api/rooms/:code/adventure/full', authenticate, (req, res) => {
        try { res.json(adventureRecovery.full(room.getRoom(req.params.code))); }
        catch (err) { res.status(err.status || 404).json({ ok: false, error: err.message }); }
    });

    router.post('/api/rooms/:code/adventure/restore', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const result = adventureRecovery.restore(r, req.body?.snapshot, { force: req.body?.force === true });
            room.broadcastToRoom(r.room_id, 'adventure-state', { source: 'recovery', ...adventure.getPublicState(r) });
            room.broadcastToRoom(r.room_id, 'adhoc-timer-state', timers.getPublicState(r));
            res.json(result);
        } catch (err) { res.status(err.status || 400).json({ ok: false, error: err.message }); }
    });

    router.get('/api/rooms/:code/adventure/reference', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            res.json(adventure.getReferenceData(r));
        } catch (err) {
            res.status(err.message.includes('No adventure') ? 400 : 404).json({ error: err.message });
        }
    });

    router.post('/api/rooms/:code/adventure/load', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { moduleId } = req.body;
            if (!moduleId) return res.status(400).json({ error: 'moduleId is required' });
            const state = adventure.loadAdventureModule(r, moduleId);
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'adventure-loaded', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            const notFound = err.message.includes('not found') || err.message.includes("isn't an adventure");
            res.status(notFound ? 404 : 400).json({ error: err.message });
        }
    });

    // Load an adventure that only exists in memory (e.g. an AI GM's
    // Crown-Spread-generated adventure) -- no file on disk needed. `id`
    // is optional, mainly useful for the caller's own bookkeeping/logging.
    // `dynamicGrowth` (bool) and `climaxAfterSessions` (number) opt this
    // adventure into the growth system -- see server/adventure.js.
    router.post('/api/rooms/:code/adventure/load-custom', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { content, id, dynamicGrowth, climaxAfterSessions, climaxPadScenes } = req.body;
            if (!content || typeof content !== 'object') return res.status(400).json({ error: 'content object is required' });
            const state = adventure.loadAdventureContent(r, content, { id, dynamicGrowth, climaxAfterSessions, climaxPadScenes });
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'adventure-loaded', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    // NEW: append a single scene to an existing act -- used by the
    // bot-side dynamic-growth logic to extend a Crown-Spread-built
    // adventure as it's played, BEFORE calling /adventure/scene (with no
    // body) to advance into it via ordinary sequential advance.
    router.post('/api/rooms/:code/adventure/scene/append', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { actIndex, scene } = req.body;
            if (typeof actIndex !== 'number' || !scene) {
                return res.status(400).json({ error: 'actIndex (number) and scene object are required' });
            }
            const state = adventure.appendScene(r, actIndex, scene);
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'scene-appended', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    // NEW: append a whole new act (e.g. a generated climax/conclusion).
    router.post('/api/rooms/:code/adventure/act/append', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { act } = req.body;
            if (!act) return res.status(400).json({ error: 'act object is required' });
            const state = adventure.appendAct(r, act);
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'act-appended', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    // NEW: register an ad-hoc NPC into the currently loaded adventure's
    // own npcs[] -- used by the [NPC CREATE ...] tag so an improvised
    // character the AI invents mid-narration becomes a real, trackable
    // NPC instead of disposable prose.
    router.post('/api/rooms/:code/adventure/npc', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { npc } = req.body;
            if (!npc) return res.status(400).json({ error: 'npc object is required' });
            const state = adventure.addNpc(r, npc);
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'npc-added', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    // NEW: same as above, for the bestiary.
    router.post('/api/rooms/:code/adventure/creature', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { creature } = req.body;
            if (!creature) return res.status(400).json({ error: 'creature object is required' });
            const state = adventure.addCreature(r, creature);
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'creature-added', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    // NEW: mark a real-world play session as ended -- increments the
    // sessionsPlayed counter the bot-side director checks against
    // climaxAfterSessions to decide when to generate a climax.
    router.post('/api/rooms/:code/adventure/session/end', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const state = adventure.markSessionEnd(r);
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'session-ended', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    // NEW: mark that the climax act has already been generated for this
    // adventure, so growth logic doesn't generate a second one.
    router.post('/api/rooms/:code/adventure/climax-triggered', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const state = adventure.markClimaxTriggered(r);
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'adventure-climax-triggered', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    // NEW: CLIMAX PACING -- mark that the bot-side director has forced a
    // dramatic turn to keep a stalled climax moving (see
    // DEFAULT_CLIMAX_PAD_SCENES in server/adventure.js). Mirrors the
    // climax-triggered route just above.
    router.post('/api/rooms/:code/adventure/climax-forced', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const state = adventure.markClimaxForced(r);
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'adventure-climax-forced', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    router.post('/api/rooms/:code/adventure/reset', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const state = adventure.resetAdventure(r);
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'adventure-reset', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    // NEW: flip a knowledge[] entry's live `revealed` gate. `by` is
    // optional free-form provenance (e.g. 'AI_GM', a GM's display name)
    // for the log/reference dump -- see server/adventure.js's KNOWLEDGE
    // STATE doc comment for the full design. Broadcasting
    // 'adventure-knowledge-revealed'/'-hidden' (rather than reusing a
    // generic 'adventure-loaded'-style event) lets clients react to just
    // this without re-rendering the whole adventure panel.
    router.post('/api/rooms/:code/adventure/knowledge/reveal', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { id, by } = req.body;
            if (!id) return res.status(400).json({ error: 'id is required' });
            const state = adventure.revealKnowledge(r, id, { by });
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'adventure-knowledge-revealed', { source: 'api', id, ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            const notFound = err.message.includes('No knowledge entry') || err.message.includes('No adventure');
            res.status(notFound ? 404 : 400).json({ error: err.message });
        }
    });

    router.post('/api/rooms/:code/adventure/knowledge/hide', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { id, by } = req.body;
            if (!id) return res.status(400).json({ error: 'id is required' });
            const state = adventure.hideKnowledge(r, id, { by });
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'adventure-knowledge-hidden', { source: 'api', id, ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            const notFound = err.message.includes('No knowledge entry') || err.message.includes('No adventure');
            res.status(notFound ? 404 : 400).json({ error: err.message });
        }
    });

    router.post('/api/rooms/:code/adventure/scene', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { actIndex, sceneIndex } = req.body;
            const target = {};
            if (typeof actIndex === 'number') target.actIndex = actIndex;
            if (typeof sceneIndex === 'number') target.sceneIndex = sceneIndex;
            const state = adventure.advanceScene(r, target);
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'scene-changed', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    // `ref` is looked up in the CURRENT scene by index (number) or by
    // name/creatureId (string). `encounter`, if given, is used directly
    // as a full ad-hoc encounter object instead ({ name/creatureId, dv,
    // position, outcomes, type? }), for an improvised fight (or any other
    // objective) with no pre-written encounter. `type` is an OPTIONAL
    // objective-type id passed through verbatim (see adventure.js's schema
    // comment for the full id list); defaults to 'combat' when absent.
    router.post('/api/rooms/:code/adventure/encounter/start', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { ref, encounter } = req.body;
            if (ref === undefined && !encounter) return res.status(400).json({ error: 'ref or encounter is required' });
            const state = adventure.startEncounter(r, ref, encounter || null);
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'encounter-started', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    router.post('/api/rooms/:code/adventure/encounter/resolve', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { outcome, notes } = req.body;
            const state = adventure.resolveEncounter(r, { outcome, notes });
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'encounter-resolved', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    // Tick a timer -- either the CURRENT SCENE's own timers (default) or
    // the module's campaignTimers[]. `ref` accepts a numeric index or a
    // name string; directly supports outcome text like "Tick Village
    // Safety +1" being turned into a real state change.
    router.post('/api/rooms/:code/adventure/timer', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { scope, ref, name, amount } = req.body;
            if (ref === undefined && !name) return res.status(400).json({ error: 'ref (or name) is required' });
            const state = adventure.tickTimer(r, { scope, ref, name, amount });
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'timer-ticked', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    router.post('/api/rooms/:code/adventure/log', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { text, author } = req.body;
            const state = adventure.logBeat(r, { text, author });
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'adventure-log', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    // ─── AD-HOC TIMERS (server/timers.js) ─────────────────────────────
    // Deliberately its own top-level resource, NOT nested under
    // /adventure/* -- these are GM/AI-improvised timers independent of
    // any loaded adventure module (see server/timers.js's header doc for
    // why this is kept separate from adventure.js's scene/encounter
    // management). Use /api/rooms/:code/adventure/timer instead for
    // ticking a pre-authored adventure-module timer.
    router.get('/api/rooms/:code/timers', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            res.json({ success: true, code: req.params.code.toUpperCase(), ...timers.getPublicState(r) });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    router.post('/api/rooms/:code/timers', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { name, segments, description } = req.body;
            const state = timers.createTimer(r, { name, segments, description, kind: req.body?.kind, source: 'api' });
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'adhoc-timer-created', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    router.post('/api/rooms/:code/timers/tick', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { ref, name, amount } = req.body;
            if (ref === undefined && !name) return res.status(400).json({ error: 'ref (or name) is required' });
            const state = timers.tickTimer(r, { ref, name, amount });
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'adhoc-timer-ticked', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    router.post('/api/rooms/:code/timers/resolve', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { ref, name } = req.body;
            const timerRef = ref !== undefined ? ref : name;
            if (timerRef === undefined || timerRef === null || timerRef === '') return res.status(400).json({ error: 'ref (or name) is required' });
            const state = timers.resolveTimer(r, timerRef);
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'adhoc-timer-resolved', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    // Timer Load (SRD): take a timer out of play, or bring one back.
    for (const [action, fn] of [['shelve', timers.shelveTimer], ['activate', timers.activateTimer]]) {
        router.post(`/api/rooms/:code/timers/:ref/${action}`, authenticate, (req, res) => {
            try {
                const r = room.getRoom(req.params.code);
                const state = fn(r, req.params.ref);
                const roomCode = req.params.code.toUpperCase();
                room.broadcastToRoom(roomCode, 'adhoc-timer-state', { source: 'api', ...state });
                res.json({ success: true, code: roomCode, ...state });
            } catch (err) {
                res.status(400).json({ error: err.message });
            }
        });
    }

    router.delete('/api/rooms/:code/timers/:ref', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const state = timers.removeTimer(r, req.params.ref);
            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'adhoc-timer-removed', { source: 'api', ...state });
            res.json({ success: true, code: roomCode, ...state });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    // ─── FULL CHARACTER STORAGE ──────────────────────────────────────
    // FIXED: this whole section used to reimplement character storage
    // inline (its own `ensureCharacters(r)` + direct `chars[name]`
    // access) as a SEPARATE, case-sensitive code path from room.js's own
    // getCharacter()/updateCharacter() helpers -- which room.js exported
    // but nothing ever actually called. Two independent implementations
    // of the same storage, neither normalizing case, is exactly how
    // "Khor" and "khor" could silently become two different server-side
    // characters. Now uses room.js's helpers directly (which normalize
    // to lowercase internally -- see room.js's normalizeCharKey()),
    // removing the duplication and the case bug in the same change.

    // ─── Get current whiteboard state ─────────────────────────────
    // NEW: previously the only way to read whiteboard state was the
    // initial handshake/sync-request payload over the socket connection;
    // there was no REST route at all, so any caller doing an on-demand
    // GET (the AI GM bot's `!gm whiteboard` command calls exactly this)
    // always failed with "route doesn't exist server-side". `room.js`
    // already tracks whiteboard state per-room (see createDefaultWhiteboard()
    // / handleWhiteboardUpdate() in ws-handlers.js) -- this just exposes it.
    router.get('/api/rooms/:code/whiteboard', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            // CHANGED: return the whiteboard fields directly on the response
            // body (not nested under a `whiteboard` key) -- the AI GM bot's
            // `!gm whiteboard`/`!gm grid` commands read `data.drawings`,
            // `data.notes`, `data.images`, `data.gridCombat` straight off
            // whatever apiRequest() resolves to, matching the shape the
            // socket-pushed `sync-state`/`room-state` payloads already use
            // (`state: roomState.whiteboard`). A `{ whiteboard: {...} }`
            // wrapper would have silently made every one of those fields
            // read as undefined.
            res.json({ ...(r.whiteboard || {}) });
        } catch (err) {
            res.status(404).json({ error: err.message });
        }
    });

    // ─── Grid Combat: token sync for the AI GM ─────────────────────
    // NEW: gives the AI GM a way to actually WRITE to the whiteboard,
    // not just read it. Previously the only whiteboard mutation path was
    // the `whiteboard-update` socket event that the human whiteboard UI
    // sends wholesale (the entire whiteboard object, freeform); a bot
    // driving a text conversation has no canvas of its own to compute a
    // full replacement object from. These routes instead expose small,
    // targeted, authenticated REST operations on just `gridCombat.tokens`
    // -- the piece of whiteboard state that maps directly onto things the
    // AI GM already tracks in prose (an NPC/creature entering a scene, an
    // encounter's participants, who's still standing). Every mutation
    // updates `room.whiteboard` (the same object the socket handlers
    // read/write) and re-broadcasts a `whiteboard-update` event with the
    // exact payload shape `handleWhiteboardUpdate()` in ws-handlers.js
    // already uses, so connected human clients (Socket.IO or plain-WS)
    // see the token appear/move/disappear live, same as if a human had
    // dragged it.
    //
    // Tokens are addressed by grid CELL (col/row), not raw canvas pixels
    // -- the bot has no idea how large anyone's canvas is, but it knows
    // "this creature is now 2 cells away". `x`/`y` (pixel) are derived
    // from `col`/`row` * the room's current `gridCombat.cellSize` (or the
    // default 40) at write time, matching exactly how the whiteboard's own
    // addGridToken() computes token position.
    function tokenCellToPixel(gc, col, row) {
        const cellSize = gc.cellSize || 40;
        return { x: Math.round(col * cellSize), y: Math.round(row * cellSize) };
    }

    router.post('/api/rooms/:code/whiteboard/tokens', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { token } = req.body || {};
            if (!token || typeof token !== 'object') {
                return res.status(400).json({ error: 'token object is required' });
            }
            if (!r.whiteboard) r.whiteboard = { drawings: [], notes: [], images: [], gridCombat: { enabled: false, gridType: 'square', cellSize: 40, tokens: [] } };
            const gc = r.whiteboard.gridCombat = r.whiteboard.gridCombat || { enabled: false, gridType: 'square', cellSize: 40, tokens: [] };
            gc.tokens = gc.tokens || [];

            const col = Number.isFinite(token.col) ? token.col : 0;
            const row = Number.isFinite(token.row) ? token.row : 0;
            const { x, y } = tokenCellToPixel(gc, col, row);

            let saved;
            const existingIdx = token.id ? gc.tokens.findIndex(t => t.id === token.id) : -1;
            if (existingIdx >= 0) {
                saved = gc.tokens[existingIdx] = {
                    ...gc.tokens[existingIdx],
                    ...token,
                    x, y
                };
            } else {
                saved = {
                    id: token.id || `token-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    label: token.label || token.name || 'Token',
                    faction: token.faction || 'enemy',
                    body: Number.isFinite(token.body) ? token.body : 3,
                    x, y,
                    color: token.color || (token.faction === 'ally' ? '#5a8ab5' : '#c45a5a'),
                    harm: token.harm || 0,
                    fatigue: token.fatigue || 0,
                    tags: token.tags || [],
                    layerId: 'tokens',
                    vision: Number.isFinite(token.vision) ? token.vision : 0
                };
                gc.tokens.push(saved);
            }
            // Placing a token implies the fight is now visible on the board.
            gc.enabled = true;
            r.whiteboard.lastActivity = Date.now();

            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'whiteboard-update', {
                whiteboard: r.whiteboard,
                timestamp: Date.now(),
                source: 'api'
            });
            res.json({ success: true, token: saved, gridCombat: gc });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    router.post('/api/rooms/:code/whiteboard/tokens/:id/move', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const gc = r.whiteboard?.gridCombat;
            if (!gc || !Array.isArray(gc.tokens)) {
                return res.status(404).json({ error: 'No grid combat tokens in this room' });
            }
            const tokenObj = gc.tokens.find(t => t.id === req.params.id);
            if (!tokenObj) return res.status(404).json({ error: `No token with id "${req.params.id}"` });

            const { col, row } = req.body || {};
            if (!Number.isFinite(col) || !Number.isFinite(row)) {
                return res.status(400).json({ error: 'col and row (numbers) are required' });
            }
            const { x, y } = tokenCellToPixel(gc, col, row);
            tokenObj.x = x;
            tokenObj.y = y;
            r.whiteboard.lastActivity = Date.now();

            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'whiteboard-update', {
                whiteboard: r.whiteboard,
                timestamp: Date.now(),
                source: 'api'
            });
            res.json({ success: true, token: tokenObj });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    router.delete('/api/rooms/:code/whiteboard/tokens/:id', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const gc = r.whiteboard?.gridCombat;
            if (!gc || !Array.isArray(gc.tokens)) {
                return res.status(404).json({ error: 'No grid combat tokens in this room' });
            }
            const before = gc.tokens.length;
            gc.tokens = gc.tokens.filter(t => t.id !== req.params.id);
            if (gc.tokens.length === before) {
                return res.status(404).json({ error: `No token with id "${req.params.id}"` });
            }
            r.whiteboard.lastActivity = Date.now();

            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'whiteboard-update', {
                whiteboard: r.whiteboard,
                timestamp: Date.now(),
                source: 'api'
            });
            res.json({ success: true, removed: req.params.id, remaining: gc.tokens.length });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    // Toggle/configure grid combat mode itself (e.g. the AI GM enabling it
    // the moment an encounter starts, even before any tokens exist yet).
    router.post('/api/rooms/:code/whiteboard/grid-combat', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            if (!r.whiteboard) r.whiteboard = { drawings: [], notes: [], images: [], gridCombat: { enabled: false, gridType: 'square', cellSize: 40, tokens: [] } };
            const gc = r.whiteboard.gridCombat = r.whiteboard.gridCombat || { enabled: false, gridType: 'square', cellSize: 40, tokens: [] };

            const { enabled, gridType, cellSize } = req.body || {};
            if (typeof enabled === 'boolean') gc.enabled = enabled;
            if (gridType) gc.gridType = gridType;
            if (Number.isFinite(cellSize) && cellSize > 0) gc.cellSize = cellSize;
            r.whiteboard.lastActivity = Date.now();

            const roomCode = req.params.code.toUpperCase();
            room.broadcastToRoom(roomCode, 'whiteboard-update', {
                whiteboard: r.whiteboard,
                timestamp: Date.now(),
                source: 'api'
            });
            res.json({ success: true, gridCombat: gc });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    // ─── Get all characters in a room ────────────────────────────
    router.get('/api/rooms/:code/characters', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const result = room.getCharacters(r);
            res.json({ characters: result, count: result.length });
        } catch (err) {
            res.status(404).json({ error: err.message });
        }
    });

    // ─── Get a single character ──────────────────────────────────
    router.get('/api/rooms/:code/characters/:name', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const name = req.params.name;
            if (!name || UNSAFE_KEYS.has(name)) {
                return res.status(404).json({ error: 'Character not found' });
            }
            const char = room.getCharacter(r, name);
            if (!char) {
                return res.status(404).json({ error: 'Character not found' });
            }
            res.json(char);
        } catch (err) {
            res.status(404).json({ error: err.message });
        }
    });

    // ─── Bulk update characters (full objects) ──────────────────
    router.post('/api/rooms/:code/characters/update', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { updates } = req.body;
            if (!updates || typeof updates !== 'object') {
                return res.status(400).json({ error: 'Missing updates object' });
            }

            const results = {};
            for (const [name, data] of Object.entries(updates)) {
                if (!name || UNSAFE_KEYS.has(name)) continue;
                // Preserve the display-case name the caller sent, in case
                // `data` didn't already include its own `.name` field.
                const merged = room.updateCharacter(r, name, { name, ...data });
                if (merged) results[name] = merged;
            }

            r.lastActivity = Date.now();

            // Broadcast the update to all WebSocket clients in the room
            const charArray = room.getCharacters(r);
            room.broadcastToRoom(r.code, 'state-updated', {
                characters: charArray,
                timestamp: Date.now()
            });

            res.json({ success: true, results });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // ─── Legacy numeric field endpoints (backward‑compatible) ────
    // These read/write to the full character objects
    const CHAR_FIELDS = ['harm', 'fatigue', 'obligation', 'boons', 'leash', 'corruption'];

    CHAR_FIELDS.forEach(field => {
        router.post(`/api/rooms/:code/characters/:name/${field}`, authenticate, (req, res) => {
            try {
                const r = room.getRoom(req.params.code);
                const name = req.params.name;
                if (!name || UNSAFE_KEYS.has(name) || name.length > MAX_NAME_LENGTH) {
                    return res.status(400).json({ error: 'Invalid character name' });
                }
                const existing = room.getCharacter(r, name);
                const delta = typeof req.body.delta === 'number' ? req.body.delta : 0;
                const current = (existing && existing[field]) || 0;
                const newValue = Math.max(0, current + delta);
                room.updateCharacter(r, name, { [field]: newValue });
                r.lastActivity = Date.now();

                // Broadcast the individual update
                room.broadcastToRoom(r.code, 'character-update', {
                    name,
                    field,
                    value: newValue
                });

                res.json({ success: true, name, field, value: newValue });
            } catch (err) {
                res.status(500).json({ error: err.message });
            }
        });
    });

    // ─── One-time cleanup: merge case-fragmented character records ──
    // NEW: for rooms that already have duplicate records from before
    // case-normalization existed (e.g. both "Khor" and "khor" as
    // separate keys). See room.js's mergeDuplicateCharacters() for the
    // merge heuristic and its limitations.
    router.post('/api/rooms/:code/characters/cleanup', authenticate, (req, res) => {
        try {
            const r = room.getRoom(req.params.code);
            const { merged, removedKeys } = room.mergeDuplicateCharacters(r);
            if (merged > 0) {
                room.broadcastToRoom(r.code, 'state-updated', {
                    characters: room.getCharacters(r),
                    timestamp: Date.now()
                });
            }
            res.json({ success: true, merged, removedKeys });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // ─── Character roster export (global) ──────────────────────────
    router.get('/api/characters/export', authenticate, (req, res) => {
        try {
            const result = {
                rooms: {},
                timestamp: Date.now()
            };
            for (const [code, r] of room.rooms) {
                const roomData = {
                    name: r.name || code,
                    characters: {}
                };
                if (r.characters) {
                    for (const [name, data] of Object.entries(r.characters)) {
                        roomData.characters[name] = data;
                    }
                }
                result.rooms[code] = roomData;
            }
            res.json(result);
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // ─── Campaign auto-save (deterministic per-room slot) ────────────
    // NEW: unlike the random-code routes below (POST /campaigns,
    // GET /campaigns/:campaignCode -- kept unchanged, for the explicit
    // manual share flow via !gm upload / !gm load <code>), these use a
    // FIXED key equal to the room code itself, so the bot's automatic
    // restart-survival persistence (CampaignManager.save()/load() in
    // world-manager.js) never needs to track a separately-generated
    // random code via a local pointer file that might not survive a
    // restart. Declared BEFORE the `:campaignCode` param routes below so
    // Express's declaration-order route matching doesn't ambiguously
    // swallow a literal request to `.../campaigns/auto-save`.
    //
    // FIXED: these used to call storage.saveCampaign/loadCampaign with a
    // magic campaignCode of 'autosave' -- reusing the SAME table/pruning
    // logic as manual !gm upload snapshots. Since auto-save fires after
    // nearly every command, its row was almost always the most recently
    // updated one for a room, leaving only one slot for manual uploads
    // under the default retention of 2 -- silently pruning a player's
    // shared snapshot code before they could use it. Now calls dedicated
    // saveAutoSave/loadAutoSave functions (both storage.js and the
    // file-based fallback above implement these completely separately
    // from the manual-share retention logic).
    router.post('/api/rooms/:code/campaigns/auto-save', authenticate, async (req, res) => {
        try {
            const roomCode = req.params.code.toUpperCase();
            const r = room.getRoom(roomCode);
            await storage.saveAutoSave(r.room_id, req.body);
            res.json({ success: true, room: roomCode, message: 'Campaign auto-saved' });
        } catch (err) {
            res.status(err.message.includes('not found') ? 404 : 500).json({ error: err.message });
        }
    });

    router.get('/api/rooms/:code/campaigns/auto-save', authenticate, async (req, res) => {
        try {
            const roomCode = req.params.code.toUpperCase();
            const r = room.getRoom(roomCode);
            let data;
            try { data = await storage.loadAutoSave(r.room_id); }
            catch (err) {
                if (!(err.code === 'ENOENT' || /not found|no auto-saved campaign found/i.test(err.message))) throw err;
                // Read old slots once, then migrate to the stable room identity.
                const legacyCode = r.legacy_code || r.code;
                data = await storage.loadAutoSave(legacyCode);
                await storage.saveAutoSave(r.room_id, data);
            }
            res.json(data);
        } catch (err) {
            if (err.code === 'ENOENT' || /not found|no auto-saved campaign found/i.test(err.message)) {
                return res.status(404).json({ error: 'No auto-saved campaign found' });
            }
            res.status(500).json({ error: err.message });
        }
    });

    // ─── Campaign sharing ────────────────────────────────────────────
    router.post('/api/rooms/:code/campaigns', authenticate, async (req, res) => {
        try {
            const roomCode = req.params.code.toUpperCase();
            room.getRoom(roomCode); // verify room exists

            const random = Math.random().toString(36).substring(2, 8);
            const campaignCode = random;

            await storage.saveCampaign(roomCode, campaignCode, req.body);

            res.json({ success: true, code: campaignCode, room: roomCode, message: 'Campaign stored' });
        } catch (err) {
            res.status(err.message.includes('not found') ? 404 : 500).json({ error: err.message });
        }
    });

    router.get('/api/rooms/:code/campaigns/:campaignCode', authenticate, async (req, res) => {
        try {
            const roomCode = req.params.code.toUpperCase();
            room.getRoom(roomCode); // verify room exists
            const campaignCode = req.params.campaignCode;
            if (!isSafeCampaignCode(campaignCode)) {
                return res.status(400).json({ error: 'Invalid campaign code' });
            }

            const data = await storage.loadCampaign(roomCode, campaignCode);
            res.json(data);
        } catch (err) {
            if (err.code === 'ENOENT' || err.message.includes('not found')) {
                return res.status(404).json({ error: 'Campaign not found' });
            }
            res.status(500).json({ error: err.message });
        }
    });

    // ─── API Docs ──────────────────────────────────────────────────
    router.get('/api/data/docs', (req, res) => {
        res.json({
            title: "Fate's Edge API Documentation",
            version: "9.0.0",
            endpoints: {
                health: { get: `GET ${config.healthEndpoint} - Server health check with stats` },
                turn: { get: 'GET /api/turn-credentials?clientId=X - Mint short-lived TURN credentials (no API key required; 404 if TURN_SECRET is not configured)' },
                rooms: { get: 'GET /api/rooms - List all rooms with stats' },
                clients: {
                    list: 'GET /api/rooms/:code/clients - List clients in room',
                    kick: 'POST /api/rooms/:code/clients/:clientId/kick - Kick a client',
                    ban: 'POST /api/rooms/:code/clients/:clientId/ban - Ban a client (ephemeral, by live socket/ws id)',
                    unban: 'POST /api/rooms/:code/clients/:clientId/unban - Unban a client (ephemeral)',
                    banMember: 'POST /api/rooms/:code/members/:userId/ban - Ban an account by userId (persistent, survives reconnects; requires account support)',
                    unbanMember: 'POST /api/rooms/:code/members/:userId/unban - Unban an account by userId (requires account support)'
                },
                auth: {
                    register: 'POST /api/auth/register - Create an account ({ username, password }); returns a JWT (requires account support)',
                    login: 'POST /api/auth/login - Log in ({ username, password }); returns a JWT (requires account support)',
                    me: 'GET /api/auth/me - Get the current account for a Bearer token (requires account support)',
                    note: 'Accounts are OPTIONAL. Clients that never call these routes join rooms exactly as before -- anonymous, with the room password (if any) required on every join. An authenticated client that has joined a password-protected room once can rejoin without re-entering the password, and a ban tied to their account survives reconnects. Pass the JWT as { authToken } in the join-room / handshake payload.'
                },
                roomPassword: {
                    set: 'POST /api/rooms/:code/password - Set/change/clear a room password ({ password } or {} to clear); also settable live by a GM via the set_room_password socket event',
                },
                accountCharacters: {
                    list: 'GET /api/account/characters - List the current account\'s saved characters (max 5; requires Bearer token + account support)',
                    create: 'POST /api/account/characters - Save a new character ({ name, data }); 409 once 5 are already saved',
                    update: 'PUT /api/account/characters/:id - Update a saved character ({ name?, data? })',
                    remove: 'DELETE /api/account/characters/:id - Delete a saved character',
                    note: 'This is an account-owned character LIBRARY, separate from a room\'s live character roster (GET /api/rooms/:code/characters below). See characterRegistration below for the bridge between the two.'
                },
                // v4.8: roles + character registration.
                roomRoles: {
                    values: "gm | co-gm | assistant-gm | player | spectator. Exactly one 'gm' per room (unchanged); any number of 'co-gm's. Co-GM has every GM permission except transferring/revoking the GM seat, promoting/demoting another Co-GM, or deleting/resetting the room. 'assistant-gm' carries no special server-side permissions beyond 'player' -- it exists so a GM can hand it to the AI GM Bot's own client, which changes its own in-process behavior when it sees itself holding that role (see fates-edge-ai-gm-bot's README).",
                    change: "Socket event role_change_request { targetId, role: 'co-gm'|'assistant-gm'|'player'|'spectator', persist? } - GM-only (checked against the sender's own in-room connection). persist:false (default) grants Co-GM/Assistant GM for the current connection only; persist:true saves it to the account's room membership so it survives reconnects. Demotions always save.",
                    changeViaApi: "POST /api/rooms/:code/clients/:clientId/role { role, persist? } - API-key admin equivalent of role_change_request, for integrations that don't hold a live GM connection (e.g. the Discord bot, which is REST-only for admin actions). Trusted by the API key alone, same as the kick/ban routes above -- there is no GM-seat check here because the API key already implies more authority than any in-room GM.",
                    seat: 'The GM seat itself still uses the existing request_gm / approve_gm socket events, not role_change_request or the REST route above.',
                    broadcast: "role_update { targetId, role, byId, persist } is broadcast to the room on every change -- byId is the requesting client's id for the socket path, or the literal string 'api' for the REST path."
                },
                characterRegistration: {
                    claim: 'POST /api/rooms/:code/claim-character { characterId } - Bind one of your saved library characters (see accountCharacters above) to this room as your live, controlled character. Replaces any existing claim for you in this room. Requires Bearer token + account support.',
                    release: 'DELETE /api/rooms/:code/claim-character - Release your claim in this room (the character stays in your library).',
                    get: 'GET /api/rooms/:code/claim-character - Get your current claim (if any) for this room.',
                    note: 'One live claim per (room, account). A claimed character\'s room roster entry is tagged with ownerId so a Player can only be considered the controller of their own claimed character. Also available as socket events claim-character / release-character while connected; either path keeps the persisted claim row and the live room roster in sync. On rejoin, a previously-saved claim auto-resolves against the room\'s live roster.'
                },
                deck: {
                    get: 'GET /api/rooms/:code/deck - Get current deck state',
                    shuffle: 'POST /api/rooms/:code/deck/shuffle - Shuffle the deck',
                    draw: 'POST /api/rooms/:code/deck/draw - Draw cards from deck',
                    crown: 'POST /api/rooms/:code/deck/crown - Draw a Crown Spread (5 cards)',
                    getSeed: 'GET /api/rooms/:code/deck/seed - Read this room\'s current deck RNG seed',
                    setSeed: 'POST /api/rooms/:code/deck/seed - ({ seed }) Reseed this room\'s deck RNG and reshuffle for a reproducible draw sequence',
                    history: 'GET /api/rooms/:code/deck/history - Get deck draw history',
                    clearHistory: 'DELETE /api/rooms/:code/deck/history - Clear deck history'
                },
                modules: {
                    list: 'GET /api/modules (also aliased at GET /api/rooms/:code/modules) - List available modules',
                    install: 'POST /api/modules - Permanently install an adventure module ({ id, content, manifest?, overwrite? }); manifest is derived from content if omitted',
                    push: 'POST /api/modules/:id/push - Push module to clients',
                    cleanup: 'POST /api/modules/:id/cleanup - Clean up module from clients'
                },
                adventure: {
                    get: 'GET /api/rooms/:code/adventure - Get current adventure state (module, act, scene, active encounter, campaign timers, recent log, growth tracking)',
                    reference: 'GET /api/rooms/:code/adventure/reference - Get bestiary/npcs/locations/factions/notes for the loaded adventure',
                    load: 'POST /api/rooms/:code/adventure/load - Load an adventure module ({ moduleId }); modules need "type": "adventure" in manifest.json plus an adventure.json',
                    loadCustom: 'POST /api/rooms/:code/adventure/load-custom - Load an in-memory adventure with no file on disk ({ content, id?, dynamicGrowth?, climaxAfterSessions? }) -- for AI-GM-generated adventures',
                    reset: 'POST /api/rooms/:code/adventure/reset - Reset the loaded adventure back to planned (position, completed flags, timers, session/climax tracking)',
                    scene: 'POST /api/rooms/:code/adventure/scene - Advance the adventure ({ actIndex?, sceneIndex? } both optional; omit both to advance sequentially)',
                    sceneAppend: 'POST /api/rooms/:code/adventure/scene/append - Append a new scene to an existing act ({ actIndex, scene }) -- call /adventure/scene afterward to advance into it',
                    actAppend: 'POST /api/rooms/:code/adventure/act/append - Append a whole new act ({ act: { title, description?, scenes: [...] } })',
                    npcAdd: 'POST /api/rooms/:code/adventure/npc - Register an ad-hoc NPC into the loaded adventure ({ npc: { name, role?, motivation? } })',
                    creatureAdd: 'POST /api/rooms/:code/adventure/creature - Register an ad-hoc creature into the bestiary ({ creature: { name, ... } })',
                    sessionEnd: 'POST /api/rooms/:code/adventure/session/end - Mark a real-world play session as ended (increments sessionsPlayed)',
                    climaxTriggered: 'POST /api/rooms/:code/adventure/climax-triggered - Mark that the climax act has already been generated for this adventure',
                    climaxForced: 'POST /api/rooms/:code/adventure/climax-forced - Mark that the director forced a dramatic turn to keep a stalled climax moving',
                    encounterStart: "POST /api/rooms/:code/adventure/encounter/start - Start an encounter ({ ref } by index or name/creatureId in the current scene, OR { encounter } as a full ad-hoc object for an improvised fight/objective; optional encounter.type sets its objective-type id, e.g. 'combat'|'lockpick'|'heist'|'social', default 'combat')",
                    encounterResolve: 'POST /api/rooms/:code/adventure/encounter/resolve - Resolve the active encounter ({ outcome: "clean"|"partial"|"miss", notes? })',
                    timer: 'POST /api/rooms/:code/adventure/timer - Tick a timer ({ scope: "scene"|"campaign", ref (index or name), amount? } amount defaults to +1, can be negative)',
                    log: 'POST /api/rooms/:code/adventure/log - Append a free-form narrative beat to the adventure log ({ text, author? })'
                },
                timers: {
                    get: 'GET /api/rooms/:code/timers - List active ad-hoc timers (independent of any loaded adventure -- see server/timers.js)',
                    create: 'POST /api/rooms/:code/timers - Create (or re-arm) an ad-hoc timer ({ name, segments, description? }); enforces a 3-active cap, auto-merging overflow',
                    tick: 'POST /api/rooms/:code/timers/tick - Tick an ad-hoc timer ({ ref (index or name), amount? } amount defaults to +1, can be negative)',
                    resolve: 'POST /api/rooms/:code/timers/resolve - Resolve (remove) a filled ad-hoc timer and get its data back for narration ({ ref (index or name) })',
                    remove: 'DELETE /api/rooms/:code/timers/:ref - Remove an ad-hoc timer outright by name or index'
                },
                whiteboard: {
                    get: 'GET /api/rooms/:code/whiteboard - Get current whiteboard state (drawings, notes, images, gridCombat, ... returned directly, not wrapped)',
                    gridCombat: 'POST /api/rooms/:code/whiteboard/grid-combat - Enable/configure grid combat ({ enabled?, gridType?, cellSize? })',
                    tokenPlace: 'POST /api/rooms/:code/whiteboard/tokens - Place or update a token ({ token: { id?, label, faction, col, row, color?, harm?, fatigue?, tags?, vision?, body? } }); col/row are grid cells, not pixels; auto-enables grid combat',
                    tokenMove: 'POST /api/rooms/:code/whiteboard/tokens/:id/move - Move an existing token ({ col, row })',
                    tokenRemove: 'DELETE /api/rooms/:code/whiteboard/tokens/:id - Remove a token'
                },
                characters: {
                    get: 'GET /api/rooms/:code/characters/:name - Get full character object',
                    list: 'GET /api/rooms/:code/characters - List all full character objects in a room',
                    update: 'POST /api/rooms/:code/characters/update - Bulk update full character objects (admin/bot; players share over the socket with \'character-share\')',
                    export: 'GET /api/characters/export - Export all characters across all rooms',
                    cleanup: 'POST /api/rooms/:code/characters/cleanup - One-time merge of case-fragmented duplicate character records (e.g. "Khor"/"khor") left over from before case-normalization',
                    fields: {
                        harm: 'POST /api/rooms/:code/characters/:name/harm - Adjust harm',
                        fatigue: 'POST /api/rooms/:code/characters/:name/fatigue - Adjust fatigue',
                        obligation: 'POST /api/rooms/:code/characters/:name/obligation - Adjust obligation',
                        boons: 'POST /api/rooms/:code/characters/:name/boons - Adjust boons',
                        leash: 'POST /api/rooms/:code/characters/:name/leash - Adjust leash',
                        corruption: 'POST /api/rooms/:code/characters/:name/corruption - Adjust corruption'
                    }
                },
                campaigns: {
                    upload: 'POST /api/rooms/:code/campaigns - Store campaign state (returns a random code)',
                    download: 'GET /api/rooms/:code/campaigns/:campaignCode - Retrieve stored campaign using the returned code'
                },
                soundboard: {
                    search: 'GET /api/soundboard/search?q=&page=&page_size= - Proxy a Freesound text search (requires FREESOUND_API_KEY on this server; 503 if unset)',
                    resolve: 'GET /api/soundboard/download/:id - Re-resolve a Freesound sound ID to its playable preview URL'
                }
            }
        });
    });

    return router;
}

module.exports = { createApiRouter };
