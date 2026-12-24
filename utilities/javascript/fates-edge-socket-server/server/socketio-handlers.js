/**
 * Fate's Edge - Socket.io Handlers
 * v6 – Adventure Engine wired in (see server/adventure.js)
 */

const room = require('./room.js');
const sideTasks = require('./side-tasks');
const deck = require('./deck.js');
const logger = require('./logger.js').createLogger(process.env.LOG_LEVEL || 'INFO');
const fs = require('fs');
const path = require('path');
const { buildSafeDict, isSafeModuleId, clampCount, clampString, MAX_NAME_LENGTH, sanitizeCharacterSelection, isGmLike, createConnectionMessageLimiter, checkEventPermission, permissionDeniedMessage } = require('./security.js');
const adventure = require('./adventure.js');
const stateSync = require('./state-sync.js');
const gmSeat = require('./gm-seat.js');
const timers = require('./timers.js'); // NEW: ad-hoc timers -- deliberately separate from adventure.js, see server/timers.js header
const auth = require('./auth.js');
const turn = require('./turn.js');

// Optional -- see storage.js's file-header note on why account features
// degrade gracefully instead of hard-failing if the DB module isn't
// available (e.g. the file-system fallback in api.js is active).
let storage = null;
try { storage = require('./storage.js'); } catch (e) { storage = null; }
function hasAccountSupport() { return !!(storage && typeof storage.getMembership === 'function'); }

let socketStats = { socketIOConnections: 0, totalConnections: 0 };
let ioConfig = {};

function setupSocketIO(io, appConfig) {
    ioConfig = appConfig || {};

    // ─── Per-connection message rate limiting ──────────────────────────
    // NEW: see security.js's createConnectionMessageLimiter() and
    // config.js's WS_MESSAGE_RATE_WINDOW_MS/WS_MESSAGE_RATE_MAX. One
    // limiter FACTORY shared across all connections (it's stateless --
    // just closes over the configured window/max); each connection gets
    // its own state object below, so connections never share or contend
    // over a counter. Set WS_MESSAGE_RATE_MAX=0 to disable.
    const checkMessageRate = ioConfig.wsMessageRateMax > 0
        ? createConnectionMessageLimiter({ windowMs: ioConfig.wsMessageRateWindowMs, max: ioConfig.wsMessageRateMax })
        : null;

    io.on('connection', (socket) => {
        socketStats.socketIOConnections++;
        socketStats.totalConnections++;

        logger.debug('🔌 Socket.io client connected', { socketId: socket.id });

        socket.on('bot-seat', data => {
            const current = room.rooms.get(socket.room);
            if (!current || !current.clients.has(socket.id)) return;
            require('./seat-presence').update(current, socket.clientData, data);
            room.broadcastToRoom(current.code, 'presence', { clients: room.getClientsList(current) });
        });
        socket.clientData = {
            id: socket.id,
            name: 'Player',
            role: 'player',
            email: '',
            type: 'socket.io',
            socket: socket
        };
        // Session-only roles are still roles for the life of this
        // connection. Remember them per room so a Spectator cannot launder
        // the restriction by emitting join-room again with role:'player'.
        socket.sessionRoomRoles = new Map();
        if (ioConfig.manager) {
            socket.use((packet, next) => {
                if (packet[0] === 'join-room') return next();
                try {
                    ioConfig.manager.permit(socket.managerClaims, packet[0], room.rooms.get(socket.room)?.code);
                    next();
                } catch {
                    socket.emit('permission-denied', { message: 'Managed room access rejected', event: packet[0] });
                    next(new Error('permission_denied'));
                }
            });
        }

        // ─── Rate-limit gate ────────────────────────────────────────────
        // socket.use() is inbound middleware: it runs for EVERY event this
        // socket receives, before whichever socket.on(...) handler below
        // would otherwise fire, so this single gate covers all ~40 event
        // types without touching each handler individually. Calling
        // next(err) (rather than next()) makes Socket.IO skip dispatching
        // to the matching handler and instead emit a local 'error' event
        // on this socket -- it does NOT disconnect the client, matching
        // the HTTP API's 429-without-connection-drop behavior, so a
        // legitimate client that briefly bursts past the cap just has
        // that one message dropped, not its whole session.
        // Registered UNCONDITIONALLY, and before any socket.use() below.
        // Socket.IO turns a middleware's next(err) into an 'error' event on
        // this socket, and Socket extends Node's EventEmitter -- an 'error'
        // with no listener throws and takes the process down. This used to
        // live inside the `if (checkMessageRate)` block, which was safe only
        // because the rate gate was the only middleware. It no longer is.
        socket.on('error', (err) => {
            if (err && err.message === 'rate_limited') {
                socket.emit('server_announcement', {
                    message: 'You are sending messages too quickly. Please slow down.',
                    level: 'warning',
                    timestamp: Date.now()
                });
                return;
            }
            if (err && err.message === 'permission_denied') {
                // The gate below already emitted a 'permission-denied' with
                // the event name and the role it wanted; nothing to add.
                return;
            }
            logger.warn('Socket error', { socketId: socket.id, error: err?.message });
        });

        if (checkMessageRate) {
            const rateState = {};
            socket.use((packet, next) => {
                if (!checkMessageRate(rateState)) {
                    return next(new Error('rate_limited'));
                }
                next();
            });
        }

        // ─── Permission gate ────────────────────────────────────────────
        // Second inbound middleware, same mechanism as the rate gate
        // above and for the same reason: one place instead of ~40. The
        // event/role table lives in security.js (checkEventPermission)
        // so this transport and the plain-WS one cannot drift apart.
        //
        // Before this existed, EVERY deck and adventure event was open to
        // any connected client, spectators included. The Decks and GM
        // Tools tabs are hidden from non-GMs, but that is a localStorage
        // role string deciding whether to render a button -- it never
        // reached the wire. A player could draw the Deck of Consequences,
        // shuffle it out from under the GM, wipe its history, reveal
        // knowledge the GM was holding back, or reset the adventure.
        //
        // Refusals are announced, not silent: a client whose role is
        // stale after a demotion should be told why its button stopped
        // working rather than watching it do nothing.
        socket.use((packet, next) => {
            const [event] = packet;
            const denied = checkEventPermission(event, socket.clientData?.role);
            if (!denied) return next();
            logger.warn('Blocked event from insufficient role', {
                socketId: socket.id,
                room: socket.room || null,
                event,
                role: socket.clientData?.role || 'unknown'
            });
            socket.emit('permission-denied', {
                event,
                requires: denied.requires,
                message: permissionDeniedMessage(denied),
                timestamp: Date.now()
            });
            return next(new Error('permission_denied'));
        });

        // ─── Join Room ──────────────────────────────────────────────
        // NEW: `authToken` is optional -- a client with no account (or an
        // expired/invalid token) joins exactly as before, anonymously,
        // always subject to the room password if one is set. A client
        // that supplies a valid token gets three things layered on top:
        // (1) a persistent ban tied to their account survives across
        // reconnects/new socket ids, where the old ban Set (keyed by
        // ephemeral socket.id) didn't; (2) once they've joined a
        // password-protected room once, they don't have to re-enter the
        // password on later joins; (3) their GM status can be persisted
        // (see room.js's handleGmRequest/handleGmApproval) for future
        // features to build on, though live GM election behavior itself
        // is unchanged.
        socket.on('join-room', async (data) => {
            if (socket.joinInProgress) {
                socket.emit('error', { code: 'JOIN_IN_PROGRESS', message: 'A room join is already in progress. Wait for its result before retrying.' });
                return;
            }
            socket.joinInProgress = true;
            try {
            // Flexible payload: accept either clientData object or flat fields
            const {
                roomCode,
                password,
                authToken,
                clientData = {},
                playerName = clientData.name || 'Player',
                playerRole = clientData.role || 'player',
                playerEmail = clientData.email || ''
            } = data || {};

            if (!roomCode || !room.validateRoomCode(roomCode)) {
                socket.emit('error', { message: 'Invalid room code. Check the code supplied by your host.', code: 'ROOM_CODE_INVALID' });
                return;
            }
            let roomKey = roomCode.toUpperCase();
            let managerClaims = null;
            if (ioConfig.manager) {
                if (socket.managerClaims) { socket.emit('error', { message: 'Reconnect to enter a managed room again' }); return; }
                if (socket.managerJoining) return;
                socket.managerJoining = true;
                try { managerClaims = await ioConfig.manager.verify(data.roomToken, roomKey); }
                catch { socket.emit('error', { message: 'Managed room access rejected. Get a fresh connection from the manager and try again.', code: 'MANAGED_ACCESS_REJECTED' }); socket.managerJoining = false; return; }
                socket.managerJoining = false;

            }
            const authUser = managerClaims ? { userId: managerClaims.sub, username: playerName } : auth.verifyTokenOptional(authToken);

            let currentRoom = room.rooms.get(roomKey);
            if (!currentRoom) {
                currentRoom = room.createRoom(roomKey);
                logger.info('📋 Room created via Socket.io', { room: roomKey });
            }

            const sideAccess = sideTasks.access(currentRoom, authUser, data);
            if (!sideAccess.allowed) return socket.emit('error', { message: 'Not invited to this side task. Ask the host for an invitation.', code: 'ROOM_INVITATION_REQUIRED' });

            // NEW: rooms are deleted from the in-memory Map whenever they
            // go empty (see the disconnect handler below) and rebuilt
            // fresh -- with password: null -- on the next join. Without
            // this, a persisted room password would silently stop being
            // enforced the moment a room's last client left, even for
            // seconds. Only hydrate when the in-memory value is empty;
            // set_room_password / the admin route already keep storage
            // and the in-memory room in sync going forward, so this is
            // strictly "recover what we lost when the room object was
            // recreated", not a competing source of truth.
            if (!managerClaims && !currentRoom.password && hasAccountSupport()) {
                try {
                    const persistedHash = await storage.getRoomPasswordHash(roomKey);
                    if (persistedHash) currentRoom.password = persistedHash;
                } catch (e) {
                    logger.warn('Failed to hydrate persisted room password', { error: e.message });
                    socket.emit('error', { code: 'ROOM_AUTH_UNAVAILABLE', message: 'Room access could not be verified. Please try again shortly.' });
                    return;
                }
            }

            // Ban check (ephemeral, by socket id -- unaffected by accounts)
            if (room.isBanned(currentRoom, socket.id)) {
                socket.emit('error', { message: 'You are banned from this room.', code: 'ROOM_BANNED' });
                if (!socket.room || socket.room === currentRoom.room_id) socket.disconnect(true);
                return;
            }

            // A same-socket rejoin already occupies a seat; new members obey the cap.
            if (ioConfig.maxClientsPerRoom > 0 && currentRoom.clients.size >= ioConfig.maxClientsPerRoom && !currentRoom.clients.has(socket.id)) {
                socket.emit('error', { message: 'This room is full.', code: 'ROOM_FULL' });
                if (!socket.room || socket.room === currentRoom.room_id) socket.disconnect(true);
                return;
            }

            // Persistent ban check (by account, survives reconnects/new socket ids)
            let membership = managerClaims ? { role: managerClaims.role } : null;
            if (!managerClaims && authUser && hasAccountSupport()) {
                try {
                    if (await storage.isMemberBanned(roomKey, authUser.userId)) {
                        socket.emit('error', { message: 'You are banned from this room.', code: 'ROOM_BANNED' });
                        if (!socket.room || socket.room === currentRoom.room_id) socket.disconnect(true);
                        return;
                    }
                    membership = await storage.getMembership(roomKey, authUser.userId);
                } catch (e) {
                    logger.warn('Account membership lookup failed', { error: e.message });
                    socket.emit('error', { code: 'ROOM_AUTH_UNAVAILABLE', message: 'Room access could not be verified. Please try again shortly.' });
                    return;
                }
            }

            // Password check (if room has one) -- known members (an
            // existing membership row) skip re-entering it. Everyone else
            // (anonymous clients, or an authenticated user's first visit
            // to this room) still needs it.
            if (currentRoom.password && !membership) {
                const ok = await auth.verifyPassword(password, currentRoom.password);
                if (!ok) {
                    socket.emit('error', { message: 'Incorrect room password. Check it with your host and try again.', code: 'ROOM_PASSWORD_INVALID' });
                    if (!socket.room || socket.room === currentRoom.room_id) socket.disconnect(true);
                    return;
                }
            }

            // Password/membership checks can yield; another client may have taken the last seat.
            if (ioConfig.maxClientsPerRoom > 0 && currentRoom.clients.size >= ioConfig.maxClientsPerRoom && !currentRoom.clients.has(socket.id)) {
                socket.emit('error', { code: 'ROOM_FULL', message: 'This room is full. Ask the host to free a seat before retrying.' });
                return;
            }
            // Admission succeeded: only now replace the previous room membership.
            if (socket.disconnected) return;
            if (managerClaims) {
                socket.managerCleanup?.();
                socket.managerClaims = managerClaims;
                socket.managerCleanup = ioConfig.manager.track(managerClaims, () => socket.disconnect(true));
                socket.once('disconnect', () => socket.managerCleanup?.());
            }
            // Leave previous room
            if (socket.room) {
                socket.leave(socket.room);
                const oldRoom = room.rooms.get(socket.room);
                if (oldRoom) {
                    const wasGm = oldRoom.clients.get(socket.id)?.role === 'gm';
                    if (wasGm) gmSeat.clear(oldRoom);
                    oldRoom.clients.delete(socket.id);
                    const oldClientsList = room.getClientsList(oldRoom);
                    room.broadcastToRoom(socket.room, 'player-left', {
                        clientId: socket.id,
                        clientName: socket.clientData?.name || 'Player',
                        clients: oldClientsList
                    }, socket.id);
                    if (wasGm) {
                        room.broadcastToRoom(socket.room, 'server_announcement', {
                            message: 'The Game Master has disconnected.',
                            timestamp: Date.now()
                        }, socket.id);
                    }
                }
            }

            // GM conflict + role validation.
            //
            // NEW (v4.8, extended v4.12 for assistant-gm): a client's
            // self-declared `playerRole` is only trusted for
            // 'gm'/'player'/'spectator' -- 'co-gm' and 'assistant-gm' can
            // ONLY be reached by inheriting a previously-saved grant from
            // `membership.role` (set via room.handleRoleChangeRequest with
            // persist:true). Without this, any client could just claim
            // `role: 'co-gm'` (or, since v4.12, `role: 'assistant-gm'`) on
            // join and get that role unchecked -- for assistant-gm that
            // wouldn't grant elevated server permissions (see security.js's
            // GM_LIKE_ROLES), but it WOULD let any client masquerade as the
            // AI GM Bot's own recognized seat, which is still not something
            // a self-declaration alone should be able to do.
            let assignedRole = sideAccess.role || (managerClaims ? managerClaims.role : auth.resolveRoomJoinRole(playerRole, membership?.role));
            if (socket.sessionRoomRoles.get(roomKey) === 'spectator') {
                assignedRole = 'spectator';
            }
            // The GM seat survives a dropped connection (server/gm-seat.js).
            const seat = gmSeat.admit(currentRoom, assignedRole, data?.gmSeatToken, room.getExistingGm(currentRoom));
            if (seat.evict && seat.evict.id !== socket.id) gmSeat.evict(currentRoom, seat.evict);
            assignedRole = seat.role;
            if (seat.conflict) socket.emit('error', { message: seat.conflict, code: 'GM_CONFLICT' });
            const seatToken = assignedRole === 'gm' ? gmSeat.issue(currentRoom, socket.id) : undefined;

            roomKey = currentRoom.room_id;
            socket.join(roomKey);
            socket.room = roomKey;
            // NEW: previously unbounded -- a client could send an
            // arbitrarily long playerName, which then gets stored in
            // clientData and re-broadcast to every other client in the
            // room (presence lists, chat attribution, etc.) on every
            // update. Clamp rather than reject so a long paste doesn't
            // just disconnect a well-meaning player.
            socket.clientData.name = clampString(playerName, MAX_NAME_LENGTH) || (authUser ? authUser.username : 'Player');
            socket.clientData.role = assignedRole;
            socket.clientData.email = playerEmail;
            socket.clientData.userId = authUser ? authUser.userId : null;
            currentRoom.clients.set(socket.id, socket.clientData);
            socket.sessionRoomRoles.set(roomKey, assignedRole);
            currentRoom.lastActivity = Date.now();

            if (!managerClaims && authUser && hasAccountSupport()) {
                storage.upsertMembership(roomKey, authUser.userId, {}).catch(e =>
                    logger.warn('Failed to upsert room membership', { error: e.message })
                );
            }

            // v4.8: re-resolve a previously-claimed character on rejoin,
            // so a returning player doesn't have to re-pick it every time.
            // Best-effort -- a missing/renamed character or a fresh room
            // (whose in-memory roster doesn't have this claim's character
            // yet) just leaves the player unclaimed, same as a first join.
            if (!managerClaims && authUser && hasAccountSupport() && typeof storage.getCharacterClaim === 'function') {
                try {
                    const claim = await storage.getCharacterClaim(roomKey, authUser.userId);
                    if (claim) {
                        if (!currentRoom.characterClaims) currentRoom.characterClaims = Object.create(null);
                        const existingChar = Object.values(currentRoom.characters || {}).find(c => c.ownerId === authUser.userId);
                        if (existingChar) {
                            currentRoom.characterClaims[authUser.userId] = room.normalizeCharKey(existingChar.name);
                            socket.clientData.selectedCharacter = existingChar.name;
                            socket.clientData.selectedCharacters = [existingChar.name];
                        }
                    }
                } catch (e) {
                    logger.warn('Failed to resolve character claim on join', { error: e.message });
                }
            }

            Object.assign(socket.clientData, require('./seat-presence').metadata(data, ioConfig.apiKey));
            if (socket.clientData.botSeatRejected) {
                logger.warn('Rejected bot seat handshake', { reason: socket.clientData.botSeatRejected });
                socket.emit('error', { message: `Bot seat rejected: ${socket.clientData.botSeatRejected}` });
                return socket.disconnect(true);
            }
            const clientsList = room.getClientsList(currentRoom);

            // Consistent handshake acknowledgment (like plain WebSocket)
            socket.emit('handshake_ack', {
                success: true,
                clientId: socket.id,
                clientRole: assignedRole,
                room_id: currentRoom.room_id,
                versionVector: {},
                activeClients: clientsList
            });

            // ─── Include characters in room-joined ──────────────────
            const charArray = currentRoom.characters ? Object.values(currentRoom.characters) : [];

            socket.emit('room-joined', {
                ...(managerClaims ? { serverId: managerClaims.server_id, placementVersion: managerClaims.placement_version } : {}),
                room: roomKey,
                clients: clientsList,
                clientRole: assignedRole,
                ...(seatToken ? { gmSeatToken: seatToken } : {}),
                deckRemaining: currentRoom.deck.length,
                deckHistory: currentRoom.deckHistory.slice(-20),
                totalClients: currentRoom.clients.size,
                whiteboard: currentRoom.whiteboard || {},
                characters: charArray,  // <-- send full characters
                // Rolling chat window (see room.js's recordChatMessage()) --
                // already capped to ioConfig.maxChatHistory at write time,
                // so no further slicing needed here. Empty array (not
                // missing) when MAX_CHAT_HISTORY=0 disables the feature,
                // so older clients that don't check for the field's
                // presence still behave correctly either way.
                chatHistory: currentRoom.chatHistory || [],
                // The table's scene timers, so a late joiner sees the clocks in play.
                timers: stateSync.getTableTimers(currentRoom)
            });

            // Broadcast with sender exclusion
            room.broadcastToRoom(roomKey, 'presence', { clients: clientsList }, socket.id);
            logger.info('🔌 Client joined', { room: roomKey, name: socket.clientData.name, role: socket.clientData.role, via: 'socket.io' });
            room.broadcastToRoom(roomKey, 'player-joined', {
                clientId: socket.id,
                clientName: socket.clientData.name,
                role: socket.clientData.role,
                clients: clientsList
            }, socket.id);
            } catch (error) {
                logger.warn('Room join failed', { name: error?.name });
                socket.emit('error', { code: 'ROOM_JOIN_FAILED', message: 'The room could not be joined. Try again or contact the host.' });
            } finally {
                socket.joinInProgress = false;
            }
        });

        // ─── Character selection ───────────────────────────────────
        // NEW: the plain-WS transport (ws-handlers.js) already had this;
        // Socket.IO never did, so a client connected via Socket.IO could
        // never actually tell the room "I'm playing character X" -- their
        // presence row's `selectedCharacter(s)` just stayed empty forever.
        // Mirrors ws-handlers.js's handling: accepts either the legacy
        // single `character` string or a `characters` array ("Remote
        // enabled" -- one client driving more than one PC/NPC at once),
        // normalized and capped at MAX_CONTROLLED_CHARACTERS (6) by
        // sanitizeCharacterSelection().
        socket.on('character-select', (data) => {
            const targetId = (data && data.clientId) || socket.id;
            // Only the owning connection (or a GM) may point a presence row at a character.
            if (targetId !== socket.id && !isGmLike(socket.clientData?.role)) return;
            const r = room.rooms.get(socket.room);
            if (!r) return;
            const clientEntry = r.clients.get(targetId);
            if (!clientEntry) return;
            const selected = sanitizeCharacterSelection(data && (data.characters !== undefined ? data.characters : data.character));
            clientEntry.selectedCharacters = selected;
            clientEntry.selectedCharacter = selected[0] || '';
            r.clients.set(targetId, clientEntry);
            room.broadcastToRoom(socket.room, 'presence', { clients: room.getClientsList(r) }, socket.id);
            room.broadcastToRoom(socket.room, 'character-select', data || {}, socket.id);
        });

        // ─── Presence ─────────────────────────────────────────────
        // Mirrors ws-handlers.js's 'presence' case: update this client's
        // display name / active view and send everyone the refreshed
        // roster. Role is never taken from the payload; it changes only
        // through the guarded GM/role flow.
        socket.on('presence', (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return;
            const entry = r.clients.get(socket.id);
            if (!entry) return;
            if (data && data.name) {
                const name = clampString(data.name, MAX_NAME_LENGTH);
                if (name) { entry.name = name; if (socket.clientData) socket.clientData.name = name; }
            }
            if (data && typeof data.activeView === 'string') entry.activeView = clampString(data.activeView, MAX_NAME_LENGTH);
            r.clients.set(socket.id, entry);
            room.broadcastToRoom(socket.room, 'presence', { clients: room.getClientsList(r) }, socket.id);
        });

        // ─── GM requests ────────────────────────────────────────────
        socket.on('request_gm', () => {
            if (!socket.room) return;
            const r = room.rooms.get(socket.room);
            if (!r) return;
            room.handleGmRequest(r, socket.id);
        });

        socket.on('approve_gm', (data) => {
            if (!socket.room) return;
            const r = room.rooms.get(socket.room);
            if (!r) return;
            const targetId = data?.targetId;
            if (!targetId) return;
            room.handleGmApproval(r, socket.id, targetId);
        });

        // ─── v4.8: Role management (Co-GM / Player / Spectator) ─────
        // GM-only (enforced inside room.handleRoleChangeRequest via
        // canManageGmSeat()) -- promotes/demotes anyone except the GM
        // seat itself, which stays on request_gm/approve_gm above.
        socket.on('role_change_request', (data, callback) => {
            const cb = typeof callback === 'function' ? callback : () => {};
            if (!socket.room) return cb({ ok: false, error: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return cb({ ok: false, error: 'Room not found' });
            const { targetId, role, persist } = data || {};
            if (!targetId || !role) return cb({ ok: false, error: 'Missing targetId or role' });
            if (!auth.isValidRole(role) || role === 'gm') return cb({ ok: false, error: 'Invalid role' });
            const result = room.handleRoleChangeRequest(r, socket.id, targetId, role, !!persist);
            cb(result);
        });

        // ─── v4.8: Character registration (claim/release) ───────────
        // Binds an account-owned character (from GET /api/account/characters)
        // to this room's live roster for the calling account. Requires the
        // socket to have joined with a valid account token (socket.clientData.
        // userId) -- see join-room below, which sets this from auth.verifyTokenOptional.
        socket.on('claim-character', (data, callback) => {
            const cb = typeof callback === 'function' ? callback : () => {};
            if (!socket.room) return cb({ ok: false, error: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return cb({ ok: false, error: 'Room not found' });
            const clientEntry = r.clients.get(socket.id);
            if (!clientEntry) return cb({ ok: false, error: 'Client not found' });
            const { characterId, character } = data || {};
            if (!characterId || !character) return cb({ ok: false, error: 'Missing characterId or character' });
            const result = room.claimCharacter(r, clientEntry, characterId, character);
            cb(result);
        });

        socket.on('character-share', (data, callback) => {
            const cb = typeof callback === 'function' ? callback : () => {};
            if (!socket.room) return cb({ ok: false, error: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return cb({ ok: false, error: 'Room not found' });
            cb(room.shareCharacters(r, r.clients.get(socket.id), data && data.characters, data && data.shareKey));
        });

        socket.on('release-character', (data, callback) => {
            const cb = typeof callback === 'function' ? callback : () => {};
            if (!socket.room) return cb({ ok: false, error: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return cb({ ok: false, error: 'Room not found' });
            const clientEntry = r.clients.get(socket.id);
            if (!clientEntry) return cb({ ok: false, error: 'Client not found' });
            const result = room.releaseCharacter(r, clientEntry);
            cb(result);
        });

        // ─── Deck operations ────────────────────────────────────────
        socket.on('deck-draw', async (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            try {
                const { region = 'Acasia' } = data || {};
                const count = clampCount(data?.count);
                if (!r.deck || r.deck.length === 0) r.deck = deck.buildDeck();
                if (r.deck.length < count) r.deck = deck.buildDeck();

                const drawn = [];
                for (let i = 0; i < count; i++) {
                    if (r.deck.length === 0) r.deck = deck.buildDeck();
                    drawn.push(r.deck.pop());
                }

                const regionData = await deck.loadRegionData(region);
                const isCrown = count === 5;
                const synthesis = isCrown
                    ? deck.synthesiseCrownSpread(drawn.slice(0,4), drawn[4], regionData)
                    : deck.synthesiseConsequence(drawn, regionData);

                const result = {
                    cards: drawn,
                    synthesis,
                    type: isCrown ? 'crown' : String(count),
                    ...(typeof data?.requestId === 'string' && data.requestId.length <= 128 ? { requestId: data.requestId } : {}),
                    region,
                    remaining: r.deck.length,
                    clientName: socket.clientData?.name || 'Player',
                    timestamp: Date.now()
                };

                r.deckHistory = r.deckHistory || [];
                r.deckHistory.push({
                    cards: drawn.map(c => c.isJoker ? `🃏${c.rank}` : `${c.rankName} of ${c.suitName}`).join(' | '),
                    synthesis: typeof synthesis === 'string' ? synthesis : (synthesis?.synthesis || synthesis),
                    type: isCrown ? 'Crown Spread' : `${count} Draw${count > 1 ? 's' : ''}`,
                    clientName: socket.clientData?.name || 'Player',
                    timestamp: Date.now()
                });
                if (r.deckHistory.length > 100) r.deckHistory = r.deckHistory.slice(-100);

                r.lastActivity = Date.now();
                room.broadcastToRoom(socket.room, 'deck-drawn', result, socket.id);
            } catch (error) {
                logger.error('Error in Socket.io deck draw', { error: error.message });
                socket.emit('error', { message: error.message });
            }
        });

        socket.on('deck-shuffle', () => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            r.deck = deck.buildDeck();
            r.deckOffset = Math.floor(Math.random() * 1000);
            r.lastActivity = Date.now();
            room.broadcastToRoom(socket.room, 'deck-shuffled', {
                clientName: socket.clientData?.name || 'Player',
                remaining: r.deck.length,
                timestamp: Date.now()
            }, socket.id);
        });

        socket.on('deck-history', (callback) => {
            if (!socket.room) { callback?.({ error: 'Not in a room' }); return; }
            const r = room.rooms.get(socket.room);
            if (!r) { callback?.({ error: 'Room not found' }); return; }
            const history = (r.deckHistory || []).slice(-50);
            if (typeof callback === 'function') callback({ history, count: history.length, total: r.deckHistory?.length || 0 });
        });

        socket.on('deck-history-clear', () => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            r.deckHistory = [];
            r.lastActivity = Date.now();
            room.broadcastToRoom(socket.room, 'deck-history-cleared', {
                clientName: socket.clientData?.name || 'Player',
                timestamp: Date.now()
            }, socket.id);
        });

        socket.on('crown-spread', async (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            try {
                const { region = 'Acasia' } = data || {};
                if (!r.deck || r.deck.length < 5) r.deck = deck.buildDeck();
                const cards = [];
                for (let i = 0; i < 5; i++) {
                    if (r.deck.length === 0) r.deck = deck.buildDeck();
                    cards.push(r.deck.pop());
                }
                const mainCards = cards.slice(0,4);
                const wildcard = cards[4];
                const regionData = await deck.loadRegionData(region);
                const result = deck.synthesiseCrownSpread(mainCards, wildcard, regionData);

                r.deckHistory = r.deckHistory || [];
                r.deckHistory.push({
                    cards: cards.map(c => c.isJoker ? `🃏${c.rank}` : `${c.rankName} of ${c.suitName}`).join(' | '),
                    synthesis: result.synthesis,
                    type: 'Crown Spread',
                    clientName: socket.clientData?.name || 'Player',
                    timestamp: Date.now()
                });
                r.lastActivity = Date.now();
                const response = {
                    success: true,
                    ...(typeof data?.requestId === 'string' && data.requestId.length <= 128 ? { requestId: data.requestId } : {}),
                    cards, mainCards, wildcard,
                    result, remaining: r.deck.length,
                    clientName: socket.clientData?.name || 'Player',
                    timestamp: Date.now()
                };
                room.broadcastToRoom(socket.room, 'crown-spread', response, socket.id);
            } catch (error) {
                socket.emit('error', { message: 'Failed to process crown spread: ' + error.message });
            }
        });

        // ─── Region ──────────────────────────────────────────────────
        socket.on('set-region', (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            const region = data?.region;
            if (!region) return socket.emit('error', { message: 'Region name required' });
            if (!r.data) r.data = {};
            r.data.region = region;
            r.lastActivity = Date.now();
            room.broadcastToRoom(socket.room, 'region-updated', { region, clientName: socket.clientData?.name || 'Player' }, socket.id);
        });

        // ─── Adventure Engine ────────────────────────────────────────
        // See server/adventure.js. Mirrors the exact room-lookup pattern
        // already used by set-region above (room.rooms.get(socket.room)).
        socket.on('adventure-load', (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            try {
                const state = adventure.loadAdventureModule(r, data?.moduleId);
                room.broadcastToRoom(socket.room, 'adventure-loaded', state);
            } catch (error) {
                socket.emit('error', { message: error.message });
            }
        });

        socket.on('adventure-reset', () => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            try {
                const state = adventure.resetAdventure(r);
                room.broadcastToRoom(socket.room, 'adventure-reset', state);
            } catch (error) {
                socket.emit('error', { message: error.message });
            }
        });

        socket.on('adventure-scene', (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            try {
                const target = {};
                if (typeof data?.actIndex === 'number') target.actIndex = data.actIndex;
                if (typeof data?.sceneIndex === 'number') target.sceneIndex = data.sceneIndex;
                const state = adventure.advanceScene(r, target);
                room.broadcastToRoom(socket.room, 'scene-changed', state);
            } catch (error) {
                socket.emit('error', { message: error.message });
            }
        });

        socket.on('adventure-encounter-start', (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            try {
                const state = adventure.startEncounter(r, data?.ref, data?.encounter || null);
                room.broadcastToRoom(socket.room, 'encounter-started', state);
            } catch (error) {
                socket.emit('error', { message: error.message });
            }
        });

        socket.on('adventure-encounter-resolve', (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            try {
                const state = adventure.resolveEncounter(r, { outcome: data?.outcome, notes: data?.notes });
                room.broadcastToRoom(socket.room, 'encounter-resolved', state);
            } catch (error) {
                socket.emit('error', { message: error.message });
            }
        });

        socket.on('adventure-timer', (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            // The web client runs adventures locally and reports every tick
            // here; with nothing loaded server-side there is nothing to tick.
            if (!adventure.ensureAdventureState(r).module) return;
            try {
                const state = adventure.tickTimer(r, { scope: data?.scope, ref: data?.ref, name: data?.name, amount: data?.amount });
                room.broadcastToRoom(socket.room, 'timer-ticked', state);
            } catch (error) {
                socket.emit('error', { message: error.message });
            }
        });

        // NEW: ad-hoc timers (server/timers.js) -- see the matching case
        // in ws-handlers.js for the full rationale on why these are kept
        // separate from 'adventure-timer' above.
        socket.on('adhoc-timer-create', (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            try {
                const state = timers.createTimer(r, { name: data?.name, segments: data?.segments, description: data?.description, kind: data?.kind, source: 'socket' });
                room.broadcastToRoom(socket.room, 'adhoc-timer-created', state);
            } catch (error) {
                socket.emit('error', { message: error.message });
            }
        });

        socket.on('adhoc-timer-tick', (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            try {
                const state = timers.tickTimer(r, { ref: data?.ref, name: data?.name, amount: data?.amount });
                room.broadcastToRoom(socket.room, 'adhoc-timer-ticked', state);
            } catch (error) {
                socket.emit('error', { message: error.message });
            }
        });

        socket.on('adhoc-timer-remove', (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            try {
                const state = timers.removeTimer(r, data?.ref !== undefined ? data.ref : data?.name);
                room.broadcastToRoom(socket.room, 'adhoc-timer-removed', state);
            } catch (error) {
                socket.emit('error', { message: error.message });
            }
        });

        // Timer Load (SRD): take a timer out of play, or bring one back.
        for (const [event, fn] of [['adhoc-timer-shelve', timers.shelveTimer], ['adhoc-timer-activate', timers.activateTimer]]) {
            socket.on(event, (data) => {
                if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
                const r = room.rooms.get(socket.room);
                if (!r) return socket.emit('error', { message: 'Room not found' });
                try {
                    room.broadcastToRoom(socket.room, 'adhoc-timer-state', fn(r, data?.ref !== undefined ? data.ref : data?.name));
                } catch (error) {
                    socket.emit('error', { message: error.message });
                }
            });
        }

        // NEW: request/response for a client to seed its local ad-hoc
        // timer list on join/mount (no REST precedent exists in the web
        // client for this -- see the matching plain-WS case for the
        // full rationale).
        socket.on('adhoc-timer-request', () => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            socket.emit('adhoc-timer-state', timers.getPublicState(r));
        });

        socket.on('adventure-log', (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            try {
                const state = adventure.logBeat(r, { text: data?.text, author: data?.author });
                room.broadcastToRoom(socket.room, 'adventure-log', state);
            } catch (error) {
                socket.emit('error', { message: error.message });
            }
        });

        // NEW: knowledge state (module.knowledge[] entries) -- see
        // server/adventure.js's KNOWLEDGE STATE doc comment and the REST
        // equivalents (POST .../adventure/knowledge/reveal|hide) in api.js.
        socket.on('adventure-knowledge-reveal', (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            try {
                const state = adventure.revealKnowledge(r, data?.id, { by: data?.by });
                room.broadcastToRoom(socket.room, 'adventure-knowledge-revealed', { id: data?.id, ...state });
            } catch (error) {
                socket.emit('error', { message: error.message });
            }
        });

        socket.on('adventure-knowledge-hide', (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            try {
                const state = adventure.hideKnowledge(r, data?.id, { by: data?.by });
                room.broadcastToRoom(socket.room, 'adventure-knowledge-hidden', { id: data?.id, ...state });
            } catch (error) {
                socket.emit('error', { message: error.message });
            }
        });

        socket.on('adventure-state', (callback) => {
            if (!socket.room) { callback?.({ error: 'Not in a room' }); return; }
            const r = room.rooms.get(socket.room);
            if (!r) { callback?.({ error: 'Room not found' }); return; }
            if (typeof callback === 'function') callback(adventure.getPublicState(r));
        });

        socket.on('adventure-reference', (callback) => {
            if (!socket.room) { callback?.({ error: 'Not in a room' }); return; }
            const r = room.rooms.get(socket.room);
            if (!r) { callback?.({ error: 'Room not found' }); return; }
            try {
                if (typeof callback === 'function') callback(adventure.getReferenceData(r));
            } catch (error) {
                if (typeof callback === 'function') callback({ error: error.message });
            }
        });

        // ─── TURN credentials ──────────────────────────────────────────
        // See server/turn.js. Supports both the ack-callback style (used
        // here) and, since the client only calls this via a fire-and-listen
        // pattern for transport symmetry with the plain-WS path, also
        // emits a 'turn-credentials' event back to the same socket.
        socket.on('turn-credentials-request', (callback) => {
            const result = turn.mintCredentials(ioConfig, socket.id);
            const payload = result || { iceServers: [] };
            if (typeof callback === 'function') callback(payload);
            socket.emit('turn-credentials', payload);
        });

        // ─── Module management ──────────────────────────────────────
        socket.on('module-push-request', (data, callback) => {
            const { moduleId } = data || {};
            if (!moduleId) return callback?.({ error: 'Module ID required' });
            if (!isSafeModuleId(moduleId)) return callback?.({ error: 'Invalid module id' });
            // FIX: was `path.join(__dirname, 'modules', moduleId)` -- see
            // the identical fix + explanation in api.js's listModulesHandler.
            const modulesPath = path.join(__dirname, '..', 'modules', moduleId);
            if (!fs.existsSync(modulesPath)) return callback?.({ error: 'Module not found' });
            const manifestPath = path.join(modulesPath, 'manifest.json');
            if (!fs.existsSync(manifestPath)) return callback?.({ error: 'Module manifest not found' });

            try {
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
                if (socket.room) {
                    room.broadcastToRoom(socket.room, 'module-push', {
                        source: socket.id,
                        clientName: socket.clientData?.name || 'Player',
                        module: moduleData,
                        timestamp: Date.now()
                    }, socket.id);
                }
                callback?.({ success: true, module: moduleData });
            } catch (error) {
                callback?.({ error: error.message });
            }
        });

        socket.on('module-cleanup-request', (data, callback) => {
            const { moduleId } = data || {};
            if (!moduleId) return callback?.({ error: 'Module ID required' });
            if (socket.room) {
                room.broadcastToRoom(socket.room, 'module-cleanup', {
                    moduleId,
                    source: socket.id,
                    clientName: socket.clientData?.name || 'Player',
                    timestamp: Date.now()
                }, socket.id);
            }
            callback?.({ success: true, moduleId });
        });

        socket.on('module-list', (callback) => {
            const modules = [];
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
                                    route: manifest.route || null
                                });
                            } catch (e) { /* ignore */ }
                        }
                    }
                }
            }
            if (typeof callback === 'function') callback({ modules, count: modules.length, timestamp: Date.now() });
        });

        // ─── WHITEBOARD: store full object ──────────────────────────
        socket.on('whiteboard-update', (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            let newWhiteboard = data.whiteboard || data.state || data;
            r.whiteboard = newWhiteboard;
            r.lastActivity = Date.now();
            room.broadcastToRoom(socket.room, 'whiteboard-update', {
                whiteboard: r.whiteboard,
                timestamp: Date.now(),
                source: 'socket.io',
                clientName: socket.clientData?.name || 'Player'
            }, socket.id);
        });

        // ─── CHARACTER SYNC: store full characters ──────────────────
        socket.on('state-updated', (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            // Only what this client may change is stored, and only that is
            // relayed: never the raw message (see server/state-sync.js).
            const res = stateSync.applyStateUpdate(r, socket.clientData, data, room);
            if (res.denied.length) {
                socket.emit('error', { code: 'CHARACTER_EDIT_DENIED', message: 'You can only update your own claimed character.', characters: res.denied.slice(0, 10) });
            }
            if (!res.payload) return;
            room.broadcastToRoom(socket.room, 'state-updated', res.payload, socket.id);
            // Anything else watching the room's timers (Adventure Manager, the AI GM) hears it too.
            if (res.timersChanged) room.broadcastToRoom(socket.room, 'adhoc-timer-state', timers.getPublicState(r));
        });

        // ─── Sync requests ──────────────────────────────────────────
        socket.on('sync-request', (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            if (!r) return socket.emit('error', { message: 'Room not found' });
            // Send presence update
            socket.emit('presence', { clients: room.getClientsList(r) });
            // Send whiteboard state
            socket.emit('sync-state', { state: r.whiteboard || {}, timestamp: Date.now() });
            // Also send characters if present
            if (r.characters || stateSync.getTableTimers(r).length) {
                socket.emit('state-updated', {
                    characters: r.characters ? Object.values(r.characters) : [],
                    timers: stateSync.getTableTimers(r),
                    timestamp: Date.now()
                });
            }
        });

        socket.on('sync-state', (data) => {
            socket.emit('whiteboard-update', data);
        });

        // ─── Chat messages (recorded into the room's rolling history) ──
        // Pulled out of the generic relayEvents loop below because this
        // one needs a side effect (room.recordChatMessage) before the
        // broadcast, not just a pass-through -- see that function's doc
        // comment in room.js and the matching 'chatHistory' field added
        // to 'room-joined' further down.
        socket.on('chat-message', (data) => {
            if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
            const r = room.rooms.get(socket.room);
            const chatMsg = (data && data.message) || data;
            // SECURITY FIX: the web client treats a chat message's `sender`
            // field of 'GM' as trusted and renders it with a more
            // permissive HTML allowlist (see vtt-core.js's
            // renderChatMessageText/isTrusted) -- but `sender` is whatever
            // string the SENDING client put in its own message body, so any
            // player could just claim `sender: 'GM'` to get that richer
            // treatment. Stamp the server's own authoritative role for this
            // socket (set only via the guarded join/request-gm/approve-gm
            // flow, never from message content) directly onto the message
            // object -- not the outer envelope -- since that's what the
            // client actually reads (`data.message || data`), and do it
            // BEFORE recording history so replayed backlog messages carry
            // the real verdict too, not an absent/spoofed one.
            if (chatMsg && typeof chatMsg === 'object') {
                chatMsg.verifiedGM = isGmLike(socket.clientData?.role);
                chatMsg.senderRole = socket.clientData?.role || 'player';
                chatMsg.senderClientId = socket.id;
                chatMsg.senderUserId = socket.clientData?.userId == null ? null : String(socket.clientData.userId);
            }
            if (!r) return;
            if (require('./seat-presence').privateCommand(r, socket.clientData, chatMsg)) return;
            if (r) room.recordChatMessage(r, chatMsg, ioConfig.maxChatHistory);
            const payload = {
                ...data,
                clientName: socket.clientData?.name || 'Player',
            };
            if (room.isPrivateChatMessage(chatMsg)) {
                if (!room.deliverWhisper(socket.room, 'chat-message', payload, socket.id, chatMsg.recipient)) {
                    socket.emit('error', { code: 'WHISPER_UNDELIVERABLE', message: 'Whisper not sent: the recipient is unavailable or ambiguous.' });
                }
                return;
            }
            room.broadcastToRoom(socket.room, 'chat-message', payload, socket.id, { exceptSender: true });
        });

        // ─── Relay events ───────────────────────────────────────────
        const relayEvents = [
            'media_recording', 'voice-offer', 'voice-answer', 'voice-ice-candidate',
            'voice-status', 'roll-dice', 'roll-result', 'whiteboard-ping',
            // Safety-tool X-card: a pause any participant may call.
            'x-card-raised', 'x-card-resumed',
            'event', 'operation', 'operation_ack',
            // NEW: parity with the plain-WS handler's direct-broadcast list
            // (ws-handlers.js) -- these were relay-only there but silently
            // dropped for Socket.IO-connected clients, since Socket.IO only
            // relays events explicitly listed here. Non-destructive,
            // broadcast-only notifications (e.g. a VTT mod announcing its
            // current scene/combat status) should reach every connected
            // client regardless of which transport they used to connect.
            'scene-status-update', 'combat-status-update',
            // Voice table seating for positional voice audio (GM-side only;
            // see security.js STORY_AUTHORITY_EVENTS).
            'voice-table',
            // End of scene (GM-side only); each client updates its own sheets.
            'scene-ended',
            // Effect callouts (see security.js's STORY_AUTHORITY_EVENTS and
            // the schema note in the web client's DATA_SCHEMA.md). Effect is
            // a NARRATIVE quantity in Fate's Edge -- Scale mismatch moves
            // Effect, never DV or dice -- so it is announced and never
            // stored. This relay carries the announcement and nothing else;
            // no server-side state is touched, by design.
            'effect-called',
            // NEW: AI GM Bot voice narration (optional -- see
            // fates-edge-ai-gm-bot's modules/tts-client.js). The bot
            // synthesizes speech for its own chat replies and sends the
            // resulting audio as this event; relayed exactly like
            // 'chat-message' so every connected web client can decode and
            // play it (see fates-edge-web-client's
            // js/features/vtt/tts-narration.js). Base64-encoded audio in
            // `data.audio` can be a few hundred KB -- see index.js's
            // maxHttpBufferSize, raised above Socket.IO's 1MB default to
            // accommodate it.
            'tts-audio',
            // NEW: Reactive Soundscape (optional -- see fates-edge-ai-gm-bot's
            // adventure-context.js mood -> trackId profile and
            // process-tags.js's [MOOD "..."] tag). Fired by the bot when a
            // scene advances or the AI explicitly sets a mood; relayed
            // exactly like 'tts-audio' above so every connected web client
            // picks it up and crossfades ambience (see
            // fates-edge-web-client's js/core/soundboard.js and
            // js/features/vtt/vtt-connected.js). Payload is either
            // { mood, trackId, transitionDuration } (a GM-curated
            // profile entry -- trackId must already exist in the
            // receiving room's own soundboard) or, when the bot's
            // SOUNDSCAPE_AUTO_SEARCH is on and no profile entry matched,
            // { mood, url, name, attribution?, transitionDuration } from
            // a live GET /api/soundboard/search lookup (see that route
            // below) -- the receiving client auto-adds a track from the
            // URL instead of looking one up by id. Either way this is a
            // tiny JSON payload (no audio data), so it needs no special
            // payload-size handling.
            'soundboard-ambience',
            // NEW: Assistant GM suggestion queue (optional -- see
            // fates-edge-ai-gm-bot's modules/assistant-suggestions.js and
            // ROADMAP.md item 2). Fired by the bot whenever it enqueues/
            // approves/rejects a pending suggestion (SB spend + Crown
            // Spread LLM synthesis, plus every pre-existing suggestion
            // kind, all sharing the same event shape). Plain pass-through
            // relay exactly like 'tts-audio'/'soundboard-ambience' above --
            // see ws-handlers.js's matching case for the full rationale.
            'assistant-suggestion-created',
            'assistant-suggestion-resolved'
        ];
        relayEvents.forEach(eventName => {
            socket.on(eventName, (data) => {
                if (!socket.room) return socket.emit('error', { message: 'Not in a room' });
                room.broadcastToRoom(socket.room, eventName, {
                    ...data,
                    clientName: socket.clientData?.name || 'Player',
                    // SECURITY FIX: for the generic 'event' relay specifically
                    // (js/core/websocket.js's sendEvent(), used by Kon'reh's
                    // and Toll & Veil's connected-mode bridges), `data.socketId`
                    // was whatever the sending client's own message claimed —
                    // trivially spoofable by any client emitting a raw
                    // socket.io 'event' with a forged socketId, letting it
                    // impersonate another player for turn-order/seat-ownership
                    // checks those features key off this field for. Stamp the
                    // connection's real, server-assigned socket.id here,
                    // overwriting any client-supplied value. See ws-handlers.js's
                    // matching fix for the plain-WS transport.
                    ...(eventName === 'event' ? { socketId: socket.id } : {}),
                }, socket.id, { exceptSender: true });
            });
        });

        // ─── Room password (GM only) ─────────────────────────────────
        // NEW: previously nothing could actually set room.password (see
        // room.js's setRoomPassword comment) -- this is the live,
        // client-facing way for a GM to add/change/clear it mid-session,
        // mirroring the REST admin route POST /api/rooms/:code/password.
        socket.on('set_room_password', async (data) => {
            if (!socket.room || !isGmLike(socket.clientData.role)) return;
            const r = room.rooms.get(socket.room);
            if (!r) return;
            const password = data && data.password;
            const hash = password ? await auth.hashPassword(String(password)) : null;
            room.setRoomPassword(r, hash);
            if (hasAccountSupport()) {
                storage.setRoomPasswordHash(r.code, hash).catch(e =>
                    logger.warn('Failed to persist room password', { error: e.message })
                );
            }
            socket.emit('set_room_password_ack', { success: true, passwordSet: !!hash });
        });

        // ─── Ban/Kick ───────────────────────────────────────────────
        socket.on('kick_client', (data) => {
            if (!socket.room || !isGmLike(socket.clientData.role)) return;
            const r = room.rooms.get(socket.room);
            if (!r) return;
            room.kickClient(r, data.targetId, data.reason || 'Kicked by GM');
            room.broadcastToRoom(socket.room, 'presence', { clients: room.getClientsList(r) }, socket.id);
        });

        socket.on('ban_client', (data) => {
            if (!socket.room || !isGmLike(socket.clientData.role)) return;
            const r = room.rooms.get(socket.room);
            if (!r) return;
            room.banClient(r, data.targetId, data.reason || 'Banned by GM');
            room.broadcastToRoom(socket.room, 'presence', { clients: room.getClientsList(r) }, socket.id);
        });

        socket.on('unban_client', (data) => {
            if (!socket.room || !isGmLike(socket.clientData.role)) return;
            const r = room.rooms.get(socket.room);
            if (!r) return;
            room.unbanClient(r, data.targetId);
            socket.emit('unban_client_ack', { targetId: data.targetId });
        });

        // ─── Disconnect ─────────────────────────────────────────────
        // ─── Leave Room ─────────────────────────────────────────────
        // Explicit leave (as opposed to disconnect): client is staying
        // connected but navigating away from this room.
        socket.on('leave-room', (roomCodeArg) => {
            const targetRoom = (typeof roomCodeArg === 'string' ? roomCodeArg : socket.room);
            if (!targetRoom || targetRoom !== socket.room) return;
            socket.leave(targetRoom);
            const r = room.rooms.get(targetRoom);
            if (r) {
                const wasGm = r.clients.get(socket.id)?.role === 'gm';
                if (wasGm) gmSeat.clear(r);
                r.clients.delete(socket.id);
                room.broadcastToRoom(targetRoom, 'presence', { clients: room.getClientsList(r) }, socket.id);
                room.broadcastToRoom(targetRoom, 'player-left', {
                    clientId: socket.id,
                    clientName: socket.clientData?.name || 'Player',
                    clients: room.getClientsList(r)
                }, socket.id);
                if (wasGm) {
                    room.broadcastToRoom(targetRoom, 'server_announcement', {
                        message: 'The Game Master has disconnected.',
                        timestamp: Date.now()
                    }, socket.id);
                }
                if (r.clients.size === 0 && !r.sideTask) {
                    room.rooms.delete(targetRoom);
                    logger.info('🗑️ Room closed (empty)', { room: r.code });
                }
            }
            socket.room = null;
        });

        // ─── Get Clients ────────────────────────────────────────────
        // Returns the client list for the caller's current room via the
        // ack callback, per DESIGN.md's documented `get-clients` event.
        socket.on('get-clients', (callback) => {
            if (typeof callback !== 'function') return;
            if (!socket.room) { callback([]); return; }
            const r = room.rooms.get(socket.room);
            callback(r ? room.getClientsList(r) : []);
        });

        socket.on('disconnect', (reason) => {
            socketStats.socketIOConnections--;
            if (socket.room) {
                logger.info('👋 Client left', { room: socket.room, name: socket.clientData?.name, via: 'socket.io', reason });
                const r = room.rooms.get(socket.room);
                if (r) {
                    const wasGm = r.clients.get(socket.id)?.role === 'gm';
                    if (wasGm) gmSeat.release(r, socket.id);
                    r.clients.delete(socket.id);
                    room.broadcastToRoom(socket.room, 'presence', { clients: room.getClientsList(r) }, socket.id);
                    room.broadcastToRoom(socket.room, 'player-left', {
                        clientId: socket.id,
                        clientName: socket.clientData?.name || 'Player',
                        clients: room.getClientsList(r)
                    }, socket.id);
                    if (wasGm) {
                        room.broadcastToRoom(socket.room, 'server_announcement', {
                            message: gmSeat.heldSeconds(r) ? `The Game Master has disconnected. Their seat is held for them for ${gmSeat.heldSeconds(r)}s.` : 'The Game Master has disconnected.',
                            timestamp: Date.now()
                        }, socket.id);
                    }
                    if (r.clients.size === 0 && !r.sideTask) {
                        room.rooms.delete(socket.room);
                        logger.info('🗑️ Room closed (empty)', { room: r.code });
                    }
                }
            }
        });
    });
}

module.exports = { setupSocketIO, socketStats };
