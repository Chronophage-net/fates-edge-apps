import { describe, it, assert, assertEqual, assertDeepEqual } from '../runner.js';
import { characterUpdates, setShareStatus, getShareStatus, onShareStatus, shareFailureReason } from '../../js/core/share-status.js';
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
        setShareStatus('failed', { reason: shareFailureReason(403) });
        assert(/API key/.test(getShareStatus().reason), 'a refused key says so');
        assertEqual(getShareStatus().at, 1000, 'the last time it was shared is kept');
        setShareStatus('failed', { reason: shareFailureReason(403) });
        assertDeepEqual(seen, ['queued', 'sending', 'shared', 'failed'], 'no repeat notifications');
        stop(); setShareStatus('idle');
    });
});
