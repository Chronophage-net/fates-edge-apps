const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const room = require('../server/room.js');
const { applyStateUpdate, cleanTableTimer, getTableTimers } = require('../server/state-sync.js');

// 'state-updated' (server/state-sync.js): what a client may change and what
// the room hears. Regressions: any player could replace the roster; the raw
// message (including a client's whole local state) was relayed to the room;
// the rebuilt roster used raw-name keys and lost every claim.

const gm = { id: 'g', role: 'gm', userId: 'u-gm' };
const ilsaPlayer = { id: 'p1', role: 'player', userId: 'u-ilsa' };
const otherPlayer = { id: 'p2', role: 'player', userId: 'u-bram' };
const spectator = { id: 's', role: 'spectator', userId: 'u-spec' };

let r;
beforeEach(() => {
    r = room.createRoom(`SYNC${Math.random().toString(36).slice(2, 8).toUpperCase()}`);
    room.updateCharacter(r, 'Ilsa', { name: 'Ilsa', harm: 0, ownerId: 'u-ilsa' });
    r.characterClaims['u-ilsa'] = 'ilsa';
    room.updateCharacter(r, 'Bram', { name: 'Bram', harm: 0 });
});

describe('state-updated', () => {
    test('never relays a client\'s whole local state', () => {
        const res = applyStateUpdate(r, gm, { type: 'state-updated', state: { characters: [{ name: 'Bram', harm: 1 }], campaign: { notes: 'the duke is the traitor' }, gmState: { sbBank: 7 } } }, room);
        assert.ok(res.payload);
        assert.equal(res.payload.state, undefined);
        assert.ok(!JSON.stringify(res.payload).includes('traitor'));
        assert.equal(res.payload.characters.find(c => c.name === 'Bram').harm, 1);
    });

    test('a GM roster keeps claimed characters and their owners, keyed by lower-case name', () => {
        applyStateUpdate(r, gm, { characters: [{ name: 'Bram', harm: 2 }, { name: 'ILSA', harm: 1, ownerId: 'u-hijack' }] }, room);
        assert.equal(room.getCharacter(r, 'bram').harm, 2);
        assert.equal(room.getCharacter(r, 'Ilsa').ownerId, 'u-ilsa');
        assert.ok(room.canEditCharacter(r, ilsaPlayer, 'Ilsa'));
        // A GM roster without a claimed character does not drop it.
        applyStateUpdate(r, gm, { characters: [{ name: 'Bram' }] }, room);
        assert.ok(room.getCharacter(r, 'Ilsa'));
    });

    test('a GM roster keeps a character a guest player is sharing, until they stop', () => {
        const key = 'k'.repeat(32);
        const guest = { id: 'p3', role: 'player', name: 'Cal' };
        room.shareCharacters(r, guest, { Ada: { boons: 2 }, Rook: {} }, key);
        room.shareCharacters(r, guest, { Ada: { boons: 2 } }, key);
        const res = applyStateUpdate(r, gm, { characters: [{ name: 'Villain' }] }, room);
        assert.equal(room.getCharacter(r, 'Ada').boons, 2);
        assert.equal(room.getCharacter(r, 'Rook'), null, 'released, so the GM\'s roster decides');
        assert.ok(res.payload.characters.some(c => c.name === 'Ada'), 'everyone is told');
        assert.ok(room.shareCharacters(r, guest, { Ada: { boons: 1 } }, key).ok);
        assert.equal(room.getCharacter(r, 'Ada').boons, 1, 'the player still owns it');
    });

    test('one player\'s update sends the whole roster, since clients replace theirs with it', () => {
        const res = applyStateUpdate(r, ilsaPlayer, { characters: [{ name: 'Ilsa', harm: 1 }] }, room);
        assert.deepEqual(res.payload.characters.map(c => c.name).sort(), ['Bram', 'Ilsa']);
    });

    test('a player may update only their own claimed character', () => {
        const res = applyStateUpdate(r, ilsaPlayer, { characters: [{ name: 'Ilsa', harm: 2 }, { name: 'Bram', harm: 3 }] }, room);
        assert.deepEqual(res.accepted, ['Ilsa']);
        assert.deepEqual(res.denied, ['Bram']);
        assert.equal(room.getCharacter(r, 'Ilsa').harm, 2);
        assert.equal(room.getCharacter(r, 'Bram').harm, 0);
        assert.equal(res.payload.characters.find(c => c.name === 'Bram').harm, 0);
        // Nothing of theirs to change: nothing relayed.
        const none = applyStateUpdate(r, otherPlayer, { state: { characters: [{ name: 'Ilsa', harm: 3 }] } }, room);
        assert.equal(none.payload, null);
        assert.equal(room.getCharacter(r, 'Ilsa').harm, 2);
    });

    test('a player cannot claim a character by writing ownerId', () => {
        applyStateUpdate(r, ilsaPlayer, { updates: { Ilsa: { ownerId: 'u-bram', harm: 1 } } }, room);
        assert.equal(room.getCharacter(r, 'Ilsa').ownerId, 'u-ilsa');
    });

    test('spectators change nothing', () => {
        assert.equal(applyStateUpdate(r, spectator, { characters: [{ name: 'Bram', harm: 3 }] }, room).payload, null);
    });

    test('only the GM sets the table timers; campaign and shelved ones never reach the room', () => {
        const timers = [
            { id: 't1', name: 'Guards', kind: 'threat', segments: 4, current: 2, consequence: 'They find you' },
            { id: 't2', name: 'The duke\'s levy', scope: 'campaign', segments: 8, current: 3 },
            { id: 't3', name: 'Shelved', active: false, segments: 4 },
        ];
        assert.equal(applyStateUpdate(r, ilsaPlayer, { timers }, room).payload, null);
        assert.equal(getTableTimers(r).length, 0);
        const res = applyStateUpdate(r, gm, { timers }, room);
        assert.deepEqual(res.payload.timers.map(t => t.id), ['t1']);
        assert.deepEqual(getTableTimers(r).map(t => t.name), ['Guards']);
    });

    test('cleans timers to known fields and sane numbers', () => {
        const t = cleanTableTimer({ id: 'x', name: ' Alarm ', kind: 'weird', segments: 99, current: -4, secret: 'gm note', consequence: 'x'.repeat(500) });
        assert.deepEqual(Object.keys(t).sort(), ['consequence', 'current', 'id', 'kind', 'name', 'segments']);
        assert.equal(t.name, 'Alarm');
        assert.equal(t.kind, 'clock');
        assert.equal(t.segments, 24);
        assert.equal(t.current, 0);
        assert.equal(t.consequence.length, 200);
        assert.equal(cleanTableTimer({ name: '' }), null);
    });
});

describe('one timer store for the table, the AI GM and the API', () => {
    const timersMod = require('../server/timers.js');

    test('a GM sync replaces only the table\'s own timers', () => {
        timersMod.createTimer(r, { name: 'Village Unrest', segments: 6, description: 'Riots', source: 'api' });
        applyStateUpdate(r, gm, { timers: [{ id: 't1', name: 'Guards', segments: 4, current: 1 }] }, room);
        assert.deepEqual(getTableTimers(r).map(t => `${t.name}:${t.source}`).sort(), ['Guards:table', 'Village Unrest:api']);
        // The GM's next sync no longer lists Guards: it goes, the AI GM's clock stays.
        applyStateUpdate(r, gm, { timers: [] }, room);
        assert.deepEqual(getTableTimers(r).map(t => t.name), ['Village Unrest']);
        assert.equal(getTableTimers(r)[0].consequence, 'Riots');
    });

    test('a table timer with the same name takes the AI GM\'s place', () => {
        timersMod.createTimer(r, { name: 'Guards', segments: 6, source: 'api' });
        applyStateUpdate(r, gm, { timers: [{ id: 't1', name: 'Guards', segments: 4, current: 3 }] }, room);
        const list = getTableTimers(r);
        assert.equal(list.length, 1);
        assert.equal(list[0].source, 'table');
        assert.equal(list[0].current, 3);
    });

    test('timers get ids and kinds, and tick by id or name', () => {
        const state = timersMod.createTimer(r, { name: 'Bridge', segments: 4, kind: 'progress' });
        const t = state.timers.find(x => x.name === 'Bridge');
        assert.ok(t.id);
        assert.equal(t.kind, 'progress');
        timersMod.tickTimer(r, { ref: t.id, amount: 2 });
        timersMod.tickTimer(r, { ref: 'Bridge', amount: 1 });
        assert.equal(getTableTimers(r).find(x => x.name === 'Bridge').current, 3);
    });
});
