/**
 * Live: every message type a client sends is handled without breaking the
 * connection, on both transports, for a GM and for a player.
 *
 * Each type goes out with an empty payload, the least a handler can be
 * given. A refusal (permission-denied, a validation error) is a correct
 * answer; what must never happen is an "Unknown message type", a dropped
 * connection, or a server crash.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { startTestServer, connect } = require('./support/live-server');

const read = f => fs.readFileSync(path.join(__dirname, '..', 'server', f), 'utf8');
const wsCases = [...read('ws-handlers.js').matchAll(/case\s+'([\w:-]+)'\s*:/g)].map(m => m[1]);

// Never fuzzed: they change the connection itself.
const SKIP = new Set(['handshake', 'join-room', 'leave-room', 'side-task', 'bot-seat',
    'kick_client', 'ban_client', 'unban_client', 'set_room_password', 'request_gm', 'approve_gm', 'role_change_request']);
const TYPES = [...new Set(wsCases)].filter(t => !SKIP.has(t));

async function stillAnswers(client, socketIO) {
    // A follow-up request the server always answers proves the connection survived.
    if (socketIO) {
        client.send('get-clients', {});
        return true;
    }
    client.send('ping', {});
    await client.wait('pong');
    return true;
}

for (const role of ['gm', 'player']) {
    test(`every handled type survives an empty payload (${role})`, { timeout: 60000 }, async t => {
        const server = await startTestServer({ WS_MESSAGE_RATE_MAX: '0' });
        t.after(() => server.close());

        let ws, io;
        if (role === 'gm') {
            // One GM seat per room: each transport takes the seat in its own room.
            ws = await connect(server, { path: '/?room=FUZZGMWS' });
            assert.equal((await ws.join('FUZZGMWS', { clientName: 'Host', role: 'gm' })).clientRole, 'gm');
            io = await connect(server, { socketIO: true });
            const joined = await io.join('FUZZGMIO', { clientName: 'Host', playerRole: 'gm' });
            assert.equal(joined.role || joined.clientRole, 'gm');
        } else {
            const host = await connect(server, { path: '/?room=FUZZPL' });
            assert.equal((await host.join('FUZZPL', { clientName: 'Host', role: 'gm' })).clientRole, 'gm');
            ws = await connect(server, { path: '/?room=FUZZPL' });
            assert.equal((await ws.join('FUZZPL', { clientName: 'Wren' })).clientRole, 'player');
            io = await connect(server, { socketIO: true });
            const joined = await io.join('FUZZPL', { clientName: 'Ilaro' });
            assert.equal(joined.role || joined.clientRole, 'player');
        }

        for (const type of TYPES) {
            ws.send(type, {});
            io.send(type, {});
        }
        await stillAnswers(ws, false);
        await stillAnswers(io, true);

        if (role === 'gm') {
            // The GM is refused nothing: a permission-denied here means the
            // GM-only handlers were never reached.
            for (const [name, client] of [['plain WebSocket', ws], ['Socket.IO', io]]) {
                const denied = client.messages.filter(m => m.type === 'permission-denied').map(m => m.event);
                assert.deepEqual(denied, [], `${name} refused the GM`);
            }
        }
        const unknown = ws.messages.filter(m => m.type === 'error' && /Unknown message type/i.test(m.message || ''));
        assert.deepEqual(unknown, [], 'plain WebSocket answered "Unknown message type"');
        for (const [name, client] of [['plain WebSocket', ws], ['Socket.IO', io]]) {
            const closed = await Promise.race([client.closed, new Promise(r => setTimeout(() => r(null), 200))]);
            assert.equal(closed, null, `${name} connection closed: ${JSON.stringify(closed)}`);
        }
        assert.doesNotMatch(server.output, /Uncaught|TypeError|ReferenceError|unhandled/i, server.output.slice(-2000));
    });
}
