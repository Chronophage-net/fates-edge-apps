/**
 * Live: 'state-updated' on both transports relays only what the sender may
 * change. Regression: the raw message (a client's whole local state) went to
 * everyone, and any player could replace the roster.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, connect } = require('./support/live-server');

const sleep = ms => new Promise(r => setTimeout(r, ms));

test('state-updated relays only accepted characters and GM timers, on both transports', { timeout: 20000 }, async t => {
    const server = await startTestServer();
    t.after(() => server.close());

    const gm = await connect(server, { path: '/?room=SYNCLIVE' });
    await gm.join('SYNCLIVE', { clientName: 'GM', role: 'gm' });
    const io = await connect(server, { socketIO: true });
    await io.join('SYNCLIVE', { clientName: 'Ilaro' });
    const ws = await connect(server, { path: '/?room=SYNCLIVE' });
    await ws.join('SYNCLIVE', { clientName: 'Wren' });

    // The GM's whole local state: only the characters and scene timers get out.
    gm.send('state-updated', {
        state: { characters: [{ name: 'Bram', harm: 1 }], campaign: { notes: 'the duke is the traitor' } },
    });
    const first = await io.wait('state-updated');
    assert.equal(first.state, undefined, 'no state blob relayed');
    assert.ok(!JSON.stringify(first).includes('traitor'));
    assert.equal(first.characters[0].name, 'Bram');
    assert.equal((await ws.wait('state-updated')).characters[0].harm, 1);

    gm.send('state-updated', { timers: [{ id: 't1', name: 'Guards', segments: 4, current: 1 }, { id: 't2', name: 'Levy', scope: 'campaign', segments: 8 }] });
    const timers = await io.wait('state-updated');
    assert.deepEqual(timers.timers.map(x => x.name), ['Guards']);

    // A player without a claim changes nothing and relays nothing, on either transport.
    for (const player of [io, ws]) {
        player.send('state-updated', { characters: [{ name: 'Bram', harm: 3 }], timers: [{ name: 'Fake', segments: 4 }] });
        assert.equal((await player.wait('error')).code, 'CHARACTER_EDIT_DENIED');
    }
    await sleep(200);
    assert.ok(!gm.messages.some(m => m.type === 'state-updated'), 'nothing reached the GM');

    // The GM's sync also reaches anything watching the room's timers.
    assert.ok((await io.wait('adhoc-timer-state')).timers.some(x => x.name === 'Guards' && x.source === 'table'));

    // A room timer (as the AI GM or Adventure Manager makes) survives the GM's next sync.
    gm.send('adhoc-timer-create', { name: 'Village Unrest', segments: 6, description: 'Riots' });
    await io.wait('adhoc-timer-created');
    gm.send('state-updated', { timers: [{ id: 't1', name: 'Guards', segments: 4, current: 2 }] });
    await io.wait('state-updated');

    // A late joiner gets every room timer with the snapshot.
    const late = await connect(server, { socketIO: true });
    const joined = await late.join('SYNCLIVE', { clientName: 'Late' });
    assert.deepEqual(joined.timers.map(x => x.name).sort(), ['Guards', 'Village Unrest']);
    assert.equal(joined.timers.find(x => x.name === 'Guards').current, 2);
    assert.equal(joined.characters.find(c => c.name === 'Bram').harm, 1);
});
