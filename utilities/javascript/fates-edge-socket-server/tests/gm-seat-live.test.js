/**
 * Live: the GM seat survives a dropped connection (server/gm-seat.js).
 * Regression: a player who took GM came back a Player after any disconnect,
 * anyone could take the seat in the gap, and a reconnect the server saw
 * before the old connection's close was refused as a second GM.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, connect } = require('./support/live-server');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const roleOf = (joined) => joined.clientRole;

test('a GM who took the seat gets it back after a dropped connection, on both transports', { timeout: 30000 }, async t => {
    const server = await startTestServer({ GM_SEAT_HOLD_MS: '3000' });
    t.after(() => server.close());

    for (const socketIO of [true, false]) {
        const code = socketIO ? 'SEATIO' : 'SEATWS';
        const path = `/?room=${code}`;
        const other = await connect(server, { socketIO, path });
        await other.join(code, { clientName: 'Bram' });

        // Ana joins as a Player and takes the empty seat.
        const ana = await connect(server, { socketIO, path });
        assert.equal(roleOf(await ana.join(code, { clientName: 'Ana' })), 'player');
        ana.send('request_gm');
        const granted = await ana.wait('gm_role_update');
        assert.equal(granted.role, 'gm');
        assert.ok(granted.seatToken, 'the new GM gets a seat token');
        assert.ok(!other.messages.some(m => JSON.stringify(m).includes(granted.seatToken)), 'nobody else sees the token');

        // Her connection drops. The seat is held: Bram can't take it.
        ana.ws.terminate();
        const note = await other.wait('server_announcement');
        while (!/disconnected/.test(note.message)) Object.assign(note, await other.wait('server_announcement'));
        assert.match(note.message, /held for them/);
        other.send('request_gm');
        await sleep(200);
        assert.ok(!other.messages.some(m => m.type === 'gm_role_update'), 'the held seat was not given away');
        const thief = await connect(server, { socketIO, path });
        const thiefJoin = await thief.join(code, socketIO ? { clientName: 'Cal', playerRole: 'gm' } : { clientName: 'Cal', role: 'gm' });
        assert.equal(roleOf(thiefJoin), 'player');

        // She reconnects with the token and is GM again, with a fresh token.
        const back = await connect(server, { socketIO, path });
        const rejoined = await back.join(code, socketIO
            ? { clientName: 'Ana', playerRole: 'gm', gmSeatToken: granted.seatToken }
            : { clientName: 'Ana', role: 'gm', gmSeatToken: granted.seatToken });
        assert.equal(roleOf(rejoined), 'gm');
        assert.ok(rejoined.gmSeatToken && rejoined.gmSeatToken !== granted.seatToken);

        // Back again before the server noticed the old connection die: the
        // stale one is dropped, not the returning GM.
        const again = await connect(server, { socketIO, path });
        const reclaimed = await again.join(code, socketIO
            ? { clientName: 'Ana', playerRole: 'gm', gmSeatToken: rejoined.gmSeatToken }
            : { clientName: 'Ana', role: 'gm', gmSeatToken: rejoined.gmSeatToken });
        assert.equal(roleOf(reclaimed), 'gm');
        await back.closed;

        // A wrong token is just a GM request: refused while a GM is present.
        const forger = await connect(server, { socketIO, path });
        const forged = await forger.join(code, socketIO
            ? { clientName: 'Dee', playerRole: 'gm', gmSeatToken: 'x'.repeat(24) }
            : { clientName: 'Dee', role: 'gm', gmSeatToken: 'x'.repeat(24) });
        assert.equal(roleOf(forged), 'player');
        for (const c of [other, thief, again, forger]) c.ws.terminate();
    }
});

test('the hold runs out, and then anyone may take the seat', { timeout: 15000 }, async t => {
    const server = await startTestServer({ GM_SEAT_HOLD_MS: '300' });
    t.after(() => server.close());
    const other = await connect(server, { socketIO: true });
    await other.join('SEATEXP', { clientName: 'Bram' });
    const gm = await connect(server, { socketIO: true });
    assert.equal((await gm.join('SEATEXP', { clientName: 'Ana', playerRole: 'gm' })).clientRole, 'gm');
    gm.ws.terminate();
    await sleep(700);
    other.send('request_gm');
    assert.equal((await other.wait('gm_role_update')).role, 'gm');
});
