/**
 * Message coverage — every event the web client sends is handled by both
 * transports and allowed in managed rooms.
 *
 * The bugs this locks down:
 *   - Managed rooms gated on an allow-list of invented names ('roll',
 *     'dice-roll', 'webrtc-offer', 'voice-state'), so the real 'roll-result'
 *     and 'roll-dice' came back "not enabled for managed rooms" on every
 *     dice roll, along with voice, presence, sync and generic events.
 *   - 'whiteboard-ping' and the X-card events had no handler on either
 *     transport: plain WS answered "Unknown message type", Socket.IO
 *     dropped them.
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

process.env.AUTH_JWT_SECRET = process.env.AUTH_JWT_SECRET || 'test-secret-for-unit-tests';
const { managedEventScope } = require('../server/manager.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', 'server', f), 'utf8');
const wsSource = read('ws-handlers.js');
const ioSource = read('socketio-handlers.js');
const relayBlock = ioSource.slice(ioSource.indexOf('const relayEvents = ['), ioSource.indexOf('];', ioSource.indexOf('const relayEvents = [')))
    .replace(/\/\/.*$/gm, '');
const wsHandles = e => wsSource.includes(`case '${e}':`);

// The events a Socket.IO connection actually listens for: register the real
// handlers on a recording socket. Matching source text missed handlers
// registered in a loop (adhoc-timer-shelve/-activate).
function registeredIoEvents() {
    const { setupSocketIO } = require('../server/socketio-handlers.js');
    const names = new Set();
    let onConnection = null;
    const noop = () => {};
    const socket = new Proxy({
        id: 'probe', rooms: new Set(), handshake: { headers: {}, address: '127.0.0.1', query: {}, auth: {} },
        on(name) { names.add(name); return socket; },
    }, { get: (target, key) => (key in target ? target[key] : typeof key === 'string' ? noop : undefined) });
    setupSocketIO({ on: (event, fn) => { if (event === 'connection') onConnection = fn; } }, {});
    onConnection(socket);
    return names;
}
const IO_EVENTS = registeredIoEvents();
const ioHandles = e => IO_EVENTS.has(e) || relayBlock.includes(`'${e}'`);

// Every message type the web client and the terminal client put on the wire,
// read from their source (this monorepo's siblings; skipped if absent).
function clientSends(dir) {
    if (!fs.existsSync(dir)) return null;
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e =>
        e.name === 'node_modules' || e.name.startsWith('.') ? []
            : e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []);
    const found = new Map();
    const note = (type, where) => { if (!found.has(type)) found.set(type, where); };
    for (const file of walk(dir)) {
        const src = fs.readFileSync(file, 'utf8')
            .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '))
            .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
        const where = path.relative(dir, file);
        // send helpers taking an object: read the `type:` at the object's top level
        for (const m of src.matchAll(/\b(sendMessage|sendEvent|sendWSMessage|this\.send|socket\.send|ws\.send)\(\s*(JSON\.stringify\(\s*)?\{/g)) {
            let i = m.index + m[0].length, depth = 1, top = '';
            while (i < src.length && depth) { const ch = src[i++]; if (ch === '{') depth++; else if (ch === '}') depth--; top += depth === 1 ? ch : ' '; }
            const t = top.match(/\btype:\s*(['"`])([\w:-]+)\1/);
            if (t) note(t[2], where);
            else if (m[1] === 'sendEvent' && !/\btype\b/.test(top)) note('event', where);
        }
        // socket.emit('name') and the terminal's sendMessage('name', data)
        for (const m of src.matchAll(/\b(socket\.emit|sendMessage)\(\s*(['"])([\w:-]+)\2/g)) note(m[3], where);
    }
    return found;
}
const appsDir = path.join(__dirname, '..', '..');
const WEB_SENDS = clientSends(path.join(appsDir, 'fates-edge-web-client', 'js'));
const TERMINAL_SENDS = clientSends(path.join(appsDir, 'fates-edge-terminal', 'lib'));

// Sent on one transport by design, each with its counterpart on the other.
const WS_ONLY = new Set([
    'handshake',               // plain WS joins with a handshake; Socket.IO uses join-room
    'ping',                    // Socket.IO has its own heartbeat
    'adventure-state-request', // Socket.IO asks with 'adventure-state' and a callback
    'adventure-reference-request',
]);
const IO_ONLY = new Set(['join-room', 'leave-room', 'adventure-state', 'adventure-reference']);

// What a player's web client sends during play (js/core/websocket.js and
// its callers), under the names that actually go out on the wire.
const PLAYER_EVENTS = [
    'chat-message', 'roll-result', 'roll-dice', 'event', 'presence', 'character-select',
    'claim-character', 'release-character', 'character-share', 'whiteboard-update', 'whiteboard-ping',
    'sync-state', 'state-updated', 'x-card-raised', 'x-card-resumed',
    'voice-offer', 'voice-answer', 'voice-ice-candidate', 'voice-status', 'media_recording',
    'turn-credentials-request', 'get-clients', 'sync-request', 'deck-history', 'module-list',
    'adhoc-timer-request',
];

describe('every player event is handled on both transports', () => {
    for (const e of PLAYER_EVENTS) {
        test(e, () => {
            assert.ok(wsHandles(e), `plain WebSocket has no case for '${e}'`);
            assert.ok(ioHandles(e), `Socket.IO has no listener or relay for '${e}'`);
        });
    }
});

describe('managed rooms', () => {
    test('allow every player event', () => {
        for (const e of PLAYER_EVENTS) assert.ok(managedEventScope(e), `'${e}' is refused in managed rooms`);
    });
    test('dice rolls need only a player\'s character:write scope', () => {
        assert.equal(managedEventScope('roll-result'), 'character:write');
        assert.equal(managedEventScope('roll-dice'), 'character:write');
    });
    test('the full adventure reference needs campaign:write', () => {
        const { checkEventPermission } = require('../server/security.js');
        assert.ok(checkEventPermission('adventure-reference', 'player'), 'players cannot read unrevealed GM knowledge');
        assert.equal(checkEventPermission('adventure-reference', 'co-gm'), null);
        assert.equal(managedEventScope('adventure-reference'), 'campaign:write');
        assert.equal(managedEventScope('adventure-reference-request'), 'campaign:write');
    });
    test('membership and seat changes stay with the manager', () => {
        for (const e of ['request_gm', 'approve_gm', 'role_change_request', 'kick_client', 'ban_client', 'set_room_password']) {
            assert.equal(managedEventScope(e), null, e);
        }
    });
    test('every name on the allow-list is handled somewhere', () => {
        const src = read('manager.js');
        const list = src.slice(src.indexOf('const participantEvents = new Set(['), src.indexOf(']);', src.indexOf('const participantEvents')));
        for (const [, e] of list.matchAll(/'([\w-]+)'/g)) {
            assert.ok(wsHandles(e) || ioHandles(e), `'${e}' is allowed but no transport handles it`);
        }
    });
});

describe('every message a client sends has a handler', () => {
    const cases = [['web client', WEB_SENDS], ['terminal client', TERMINAL_SENDS]];
    for (const [name, sends] of cases) {
        test(name, { skip: sends ? false : `${name} source not found` }, () => {
            assert.ok(sends.size > 20, `found only ${sends.size} message types; the scan is broken`);
            const missing = [];
            for (const [type, where] of sends) {
                if (!IO_ONLY.has(type) && !wsHandles(type)) missing.push(`plain WebSocket: '${type}' (${where})`);
                // The terminal speaks plain WebSocket only.
                if (name === 'web client' && !WS_ONLY.has(type) && !ioHandles(type)) missing.push(`Socket.IO: '${type}' (${where})`);
            }
            assert.deepEqual(missing, []);
        });
    }
    test('module pushes come from the server, never relayed from a client', () => {
        // Broadcast only after 'module-push-request' loads and checks the module.
        for (const e of ['module-push', 'module-cleanup']) {
            assert.ok(!wsHandles(e), `plain WebSocket relays a client-sent '${e}'`);
            assert.ok(!ioHandles(e), `Socket.IO relays a client-sent '${e}'`);
        }
        for (const e of ['module-push-request', 'module-cleanup-request']) assert.ok(wsHandles(e) && ioHandles(e), e);
    });
});

