import { describe, it, assert, assertEqual, assertDeepEqual } from '../runner.js';
import { characterUpdates, setShareStatus, getShareStatus, onShareStatus, shareOutcome, getShareKey, charactersToShare, tableChanges } from '../../js/core/share-status.js';
import { ensureCharacterDefaults } from '../../js/core/state.js';

describe('sharing characters with the table', () => {
    it('sends the attributes the sheet holds, not 2 in everything', () => {
        // The client keeps attributes flat (body, wits...) with a lowercase
        // mirror; this read attributes.Body and always sent 2.
        const sheet = ensureCharacterDefaults({ name: 'Kessa', body: 3, wits: 4, spirit: 1, presence: 5, skills: { stealth: 2 } });
        const { Kessa } = characterUpdates([sheet], 'Ana');
        assertDeepEqual(Kessa.attributes, { Body: 3, Wits: 4, Spirit: 1, Presence: 5 });
        assertEqual(Kessa.playerName, 'Ana');
        assertEqual(Kessa.skills.stealth, 2);
        assertDeepEqual(characterUpdates([{ attributes: { Body: 4 } }, { name: 'Old', attributes: { Body: 4 } }], 'Ana').Old.attributes.Body, 4, 'older capitalized saves still read');
        assertDeepEqual(Object.keys(characterUpdates([{ body: 3 }, null], 'Ana')), [], 'unnamed characters are skipped');
    });

    it('only the server\'s answer marks the roster shared, and a failure keeps its reason', () => {
        const seen = [];
        const stop = onShareStatus(s => seen.push(s.state));
        setShareStatus('queued'); setShareStatus('sending'); setShareStatus('shared', { at: 1000 });
        assertEqual(getShareStatus().at, 1000);
        setShareStatus('failed', { reason: 'No.' });
        assertEqual(getShareStatus().reason, 'No.');
        assertEqual(getShareStatus().at, 1000, 'the last time it was shared is kept');
        setShareStatus('failed', { reason: 'No.' });
        assertDeepEqual(seen, ['queued', 'sending', 'shared', 'failed'], 'no repeat notifications');
        stop(); setShareStatus('idle');
    });

    it('reads the server\'s answer: all shared, some refused, refused outright, or no answer', () => {
        assertEqual(shareOutcome({ ok: true, shared: ['A'], refused: {} }).state, 'shared');
        const partial = shareOutcome({ ok: true, shared: ['A'], refused: { Kessa: 'Another player at this table has a character with this name.', Bram: 'x' } });
        assertEqual(partial.state, 'failed');
        assert(/^Kessa \(and 1 more\): Another player/.test(partial.reason), partial.reason);
        assertEqual(shareOutcome({ type: 'permission-denied', message: 'Spectators can watch but cannot share characters.' }).reason, 'Spectators can watch but cannot share characters.');
        assert(/did not answer/.test(shareOutcome({ error: 'Request timeout' }).reason));
        assertEqual(shareOutcome({ error: 'Not connected' }).state, 'idle');
    });

    it('keeps one random share key per browser', () => {
        const store = new Map();
        const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
        const key = getShareKey(storage);
        assert(/^[0-9a-f]{48}$/.test(key), key);
        assertEqual(getShareKey(storage), key);
    });

    it('a player shares who they are playing, not the whole starter roster', () => {
        const roster = [{ id: 'k', name: 'Kessa' }, { id: 'b', name: 'Bram' }, { id: 's', name: 'Sila' }];
        assertDeepEqual(charactersToShare(roster, { playingIds: ['b'] }).map(c => c.name), ['Bram']);
        assertDeepEqual(charactersToShare(roster, {}), [], 'several and none chosen: nothing');
        assertDeepEqual(charactersToShare([roster[0]], {}).map(c => c.name), ['Kessa'], 'an only character');
        assertEqual(charactersToShare(roster, { gm: true }).length, 3, 'the GM shares the roster');
    });

    it('takes the GM\'s changes onto the sheet, so the next share does not undo them', () => {
        const sent = { harm: 0, fatigue: 1, boons: 2 };
        // The AI GM applied Harm 2 on the server; the sheet still says 0.
        assertDeepEqual(tableChanges({ harm: 0, fatigue: 1, boons: 2 }, { harm: 2, fatigue: 1, boons: 2 }, sent), { harm: 2 });
        // The server holds what this browser sent: nothing to take.
        assertEqual(tableChanges({ harm: 1, fatigue: 1, boons: 2 }, { harm: 0, fatigue: 1, boons: 2 }, sent), null, 'a local edit not yet shared is kept');
        assertEqual(tableChanges({ harm: 0 }, { harm: 0 }, null), null, 'never shared: nothing to compare');
    });
});
