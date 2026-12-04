/**
 * Sharing characters over the table connection (room.shareCharacters).
 *
 * Players used to push their sheets through POST /api/rooms/:code/
 * characters/update, which needs the server's admin API key. They now
 * share over the socket they are seated on, and may only overwrite what
 * they shared themselves.
 */
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

process.env.AUTH_JWT_SECRET = process.env.AUTH_JWT_SECRET || 'test-secret-for-unit-tests';
const room = require('../server/room.js');

const KEY_A = 'a'.repeat(32);
const KEY_B = 'b'.repeat(32);
const client = (id, role, extra = {}) => ({ id, role, name: id, ...extra });
const sheet = (extra = {}) => ({ attributes: { Body: 3, Wits: 4, Spirit: 1, Presence: 5 }, harm: 1, skills: { stealth: 2 }, ...extra });

describe('room.shareCharacters', () => {
    let r;
    beforeEach(() => { r = room.createRoom('SH' + Math.random().toString(36).slice(2, 6).toUpperCase()); });

    test('a guest player shares their characters with a share key; the sheet arrives as sent', () => {
        const result = room.shareCharacters(r, client('Ana', 'player'), { Kessa: sheet() }, KEY_A);
        assert.deepEqual(result.shared, ['Kessa']);
        const kessa = room.getCharacter(r, 'Kessa');
        assert.deepEqual(kessa.attributes, { Body: 3, Wits: 4, Spirit: 1, Presence: 5 });
        assert.equal(kessa.harm, 1);
        assert.equal(kessa.playerName, 'Ana', 'the seat\'s name, not the payload\'s');
        assert.ok(!JSON.stringify(kessa).includes(KEY_A), 'the share key is not on the broadcast record');
    });

    test('only the browser that shared a character can overwrite it; a GM always can', () => {
        room.shareCharacters(r, client('Ana', 'player'), { Kessa: sheet() }, KEY_A);
        const other = room.shareCharacters(r, client('Bo', 'player'), { Kessa: sheet({ harm: 3 }) }, KEY_B);
        assert.deepEqual(other.shared, []);
        assert.match(other.refused.Kessa, /Another player/);
        assert.equal(room.getCharacter(r, 'Kessa').harm, 1);
        assert.deepEqual(room.shareCharacters(r, client('Ana-again', 'player'), { Kessa: sheet({ harm: 2 }) }, KEY_A).shared, ['Kessa'], 'same key, new connection');
        assert.deepEqual(room.shareCharacters(r, client('gm-1', 'gm'), { Kessa: sheet({ harm: 3 }) }).shared, ['Kessa']);
        assert.equal(room.getCharacter(r, 'Kessa').harm, 3);
    });

    test('a player cannot overwrite the GM\'s characters or an account\'s claimed character', () => {
        room.shareCharacters(r, client('gm-1', 'gm'), { Villain: sheet() });
        assert.match(room.shareCharacters(r, client('Bo', 'player'), { Villain: sheet() }, KEY_B).refused.Villain, /GM/);
        room.claimCharacter(r, client('c1', 'player', { userId: 'u1' }), 'id-1', { name: 'Khor' });
        assert.match(room.shareCharacters(r, client('Bo', 'player'), { Khor: sheet() }, KEY_B).refused.Khor, /Another player/);
        assert.deepEqual(room.shareCharacters(r, client('c1b', 'player', { userId: 'u1' }), { Khor: sheet() }).shared, ['Khor'], 'the account that claimed it can');
    });

    test('an unowned record shared under the same player name can be taken back (a loaded campaign)', () => {
        room.updateCharacter(r, 'Sila', { name: 'Sila', playerName: 'Ana' });
        assert.deepEqual(room.shareCharacters(r, client('Ana', 'player'), { Sila: sheet() }, KEY_A).shared, ['Sila']);
    });

    test('spectators and keyless guests are refused; values are clamped and junk dropped', () => {
        assert.equal(room.shareCharacters(r, client('s', 'spectator'), { X: sheet() }, KEY_A).ok, false);
        assert.equal(room.shareCharacters(r, client('p', 'player'), { X: sheet() }, 'short').ok, false);
        room.shareCharacters(r, client('p', 'player'), { X: { attributes: { Body: 99, Wits: 'x' }, harm: -4, skills: { __proto__: 1, lore: 50 }, isGM: true } }, KEY_A);
        const x = room.getCharacter(r, 'X');
        assert.equal(x.attributes.Body, 10);
        assert.equal(x.attributes.Wits, 2);
        assert.equal(x.harm, 0);
        assert.equal(x.skills.lore, 10);
        assert.equal(x.isGM, undefined, 'only sheet fields are kept');
    });

    test('a character a player stops sharing is released for others', () => {
        room.shareCharacters(r, client('Ana', 'player'), { Kessa: sheet(), Bram: sheet() }, KEY_A);
        assert.match(room.shareCharacters(r, client('Bo', 'player'), { Bram: sheet() }, KEY_B).refused.Bram, /Another player/);
        room.shareCharacters(r, client('Ana', 'player'), { Kessa: sheet() }, KEY_A);
        assert.deepEqual(room.shareCharacters(r, client('Bo', 'player'), { Bram: sheet() }, KEY_B).shared, ['Bram']);
    });

    test('a character removed from the roster is no longer held by whoever shared it', () => {
        room.shareCharacters(r, client('Ana', 'player'), { Kessa: sheet() }, KEY_A);
        room.setCharacters(r, []);
        assert.deepEqual(room.shareCharacters(r, client('Bo', 'player'), { Kessa: sheet() }, KEY_B).shared, ['Kessa']);
    });

    test('no more than 12 characters at once', () => {
        const many = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`C${i}`, sheet()]));
        const result = room.shareCharacters(r, client('p', 'player'), many, KEY_A);
        assert.equal(result.shared.length, 12);
        assert.equal(Object.keys(result.refused).length, 2);
    });
});
