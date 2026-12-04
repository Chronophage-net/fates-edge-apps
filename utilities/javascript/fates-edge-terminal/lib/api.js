/**
 * The socket server's REST API: admin commands (with API_KEY), account
 * login and saved characters, and the Freesound sound search.
 */
const { ADMIN_MODE, adminApiKey, colors } = require('./config');
const S = require('./state');
const { printSystemMessage, promptAgain } = require('./output');

// ─── REST API (admin) ──────────────────────────────────────────
async function makeApiRequest(endpoint, method = 'GET', data = null) {
    const url = `${S.apiBaseUrl}${endpoint}`;
    const options = {
        method,
        headers: { 'Content-Type': 'application/json', 'x-api-key': adminApiKey }
    };
    if (data && method !== 'GET') options.body = JSON.stringify(data);
    const res = await fetch(url, options);
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`HTTP ${res.status}: ${text}`);
    }
    return res.json();
}

// ─── REST API (optional account auth) ───────────────────────────
// NEW: separate from makeApiRequest() above, which always attaches the
// static admin x-api-key -- /api/auth/register and /api/auth/login don't
// require it at all, and /api/auth/me needs a per-user Bearer token
// instead. Kept as its own helper rather than overloading makeApiRequest
// so the two auth models (admin key vs. player account) can't get
// accidentally crossed.
async function makeAuthRequest(endpoint, method = 'GET', data = null, bearerToken = null) {
    const url = `${S.apiBaseUrl}${endpoint}`;
    const headers = { 'Content-Type': 'application/json' };
    if (bearerToken) headers['Authorization'] = `Bearer ${bearerToken}`;
    const options = { method, headers };
    if (data && method !== 'GET') options.body = JSON.stringify(data);
    const res = await fetch(url, options);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
    return body;
}

async function getClientIdFromApi(name) {
    if (!ADMIN_MODE || !S.roomCode) return null;
    try {
        const result = await makeApiRequest(`/rooms/${S.roomCode}/clients`);
        const client = result.clients.find(c => c.name.toLowerCase() === name.toLowerCase());
        return client ? client.id : null;
    } catch (err) {
        printSystemMessage(`API error: ${err.message}`, colors.red);
        return null;
    }
}

async function resolveTargetId(identifier) {
    if (identifier.startsWith('ws-') || /^[a-f0-9]{20}$/i.test(identifier)) return identifier;
    const id = await getClientIdFromApi(identifier);
    if (!id) printSystemMessage(`Player "${identifier}" not found.`, colors.red);
    return id;
}

async function handleAdminCommand(args) {
    if (!ADMIN_MODE) { printSystemMessage('Admin mode not available.', colors.red); return; }
    if (!S.roomCode) { printSystemMessage('Not connected to a room.', colors.red); return; }

    const subCmd = args[0]?.toLowerCase();
    const arg1 = args[1];
    const reason = args.slice(2).join(' ') || 'Admin action';

    try {
        switch (subCmd) {
            case 'players':
            case 'list': {
                const result = await makeApiRequest(`/rooms/${S.roomCode}/clients`);
                printSystemMessage(`👥 Clients in room (${result.clients.length}):`);
                result.clients.forEach(c => console.log(`  \`${c.id}\` - ${c.name} (${c.role})`));
                promptAgain(true);
                break;
            }
            case 'kick': {
                if (!arg1) { printSystemMessage('Usage: /admin kick <name|id> [reason]', colors.red); return; }
                const targetId = await resolveTargetId(arg1);
                if (!targetId) return;
                await makeApiRequest(`/rooms/${S.roomCode}/clients/${targetId}/kick`, 'POST', { reason });
                printSystemMessage(`👢 Kicked ${arg1}`);
                break;
            }
            case 'ban': {
                if (!arg1) { printSystemMessage('Usage: /admin ban <name|id> [reason]', colors.red); return; }
                const targetId = await resolveTargetId(arg1);
                if (!targetId) return;
                await makeApiRequest(`/rooms/${S.roomCode}/clients/${targetId}/ban`, 'POST', { reason });
                printSystemMessage(`🚫 Banned ${arg1}`);
                break;
            }
            case 'unban': {
                if (!arg1) { printSystemMessage('Usage: /admin unban <clientId>', colors.red); return; }
                await makeApiRequest(`/rooms/${S.roomCode}/clients/${arg1}/unban`, 'POST');
                printSystemMessage(`✅ Unbanned ${arg1}`);
                break;
            }
            default: printSystemMessage('Admin commands: players, kick, ban, unban');
        }
    } catch (err) {
        printSystemMessage(`Admin error: ${err.message}`, colors.red);
    }
}

// ─── Sound search (Freesound, via server/api.js's GET /api/soundboard/search
// proxy) ──────────────────────────────────────────────────────────────
// Not room-scoped -- same global admin x-api-key as /admin above, but its
// own top-level command since it doesn't need an active room. Lookup only:
// there's no server-side "soundboard" to add a result *to* (soundboard
// tracks live client-side in the web client's localStorage -- see
// core/soundboard.js), so this just prints preview links for the GM to
// grab, same role as the AI GM bot's `!gm soundsearch`.
async function handleSoundSearchCommand(args) {
    if (!ADMIN_MODE) { printSystemMessage('Sound search requires an admin API key (start with --api-key, or set API_KEY).', colors.red); return; }
    const query = args.join(' ').trim();
    if (!query || query.length < 2) { printSystemMessage('Usage: /soundsearch <query> (at least 2 characters)', colors.red); return; }
    try {
        const data = await makeApiRequest(`/soundboard/search?q=${encodeURIComponent(query)}&page=1&page_size=10`);
        const results = data.results || [];
        if (results.length === 0) { printSystemMessage(`No sounds found for "${query}".`); return; }
        printSystemMessage(`🔎 ${results.length} of ${data.count || results.length} results for "${query}":`);
        results.forEach(s => {
            const duration = typeof s.duration === 'number' ? s.duration.toFixed(1) : '?';
            console.log(`  ${colors.bold}${s.name}${colors.reset} by ${s.username} (${duration}s) — ${classifySoundLicense(s.license)}`);
            console.log(`    ${colors.dim}${s.preview_url || '(no preview available)'}${colors.reset}`);
        });
    } catch (err) {
        printSystemMessage(`Sound search failed: ${err.message}`, colors.red);
    }
    promptAgain(true);
}

// Mirrors the web client's classifyLicense() (js/features/gm-tools/
// sound-search.js) at a glance -- matched by CC license URL path segment;
// an unrecognized license reads as restricted rather than "safe".
function classifySoundLicense(licenseUrl) {
    const url = String(licenseUrl || '').toLowerCase();
    if (url.includes('/publicdomain/zero') || url.includes('/publicdomain/')) return 'CC0 (Public Domain)';
    if (url.includes('/by-nc-sa/')) return 'CC BY-NC-SA (non-commercial, attribution)';
    if (url.includes('/by-nc/')) return 'CC BY-NC (non-commercial, attribution)';
    if (url.includes('/by-sa/')) return 'CC BY-SA (attribution)';
    if (url.includes('/by/')) return 'CC BY (attribution)';
    if (url.includes('sampling+')) return 'Sampling+ (attribution)';
    return 'Unknown license (treat as restricted)';
}

module.exports = { handleAdminCommand, handleSoundSearchCommand, makeAuthRequest };
