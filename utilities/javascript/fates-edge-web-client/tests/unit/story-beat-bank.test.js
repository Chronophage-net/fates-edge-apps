import { describe, it, assertEqual } from '../runner.js';
import { spendBeats, endSceneBeats, openingSessionBeats } from '../../js/features/gm-tools/story-beats.js';

describe('the Story Beat bank (SRD)', () => {
    it('spends from the bank and never past it; a scene has no limit', () => {
        assertEqual(JSON.stringify(spendBeats({ bank: 3, spent: 0 }, 2)), JSON.stringify({ ok: true, bank: 1, spent: 2 }));
        assertEqual(spendBeats({ bank: 1, spent: 0 }, 2).reason, 'bank');
        assertEqual(spendBeats({ bank: 9, spent: 40 }, 2).ok, true);
    });
    it('carries at most 4 unspent SB into the next scene', () => {
        const r = endSceneBeats(7);
        assertEqual([r.bank, r.spent, r.dropped, r.added].join(), '4,0,3,0');
        assertEqual(endSceneBeats(2).bank, 2);
    });
    it('adds 1 for each unresolved starting Complication as the next scene opens', () => {
        const hunted = { name: 'Hunted', start: true }, debt = { name: 'Debt', start: true };
        const pc = (complications, bonds = []) => ({ bonds, complications });
        assertEqual(endSceneBeats(7, [pc([hunted]), pc([debt, hunted])]).bank, 7);
        assertEqual(endSceneBeats(1, [pc([{ ...hunted, resolved: true }, debt])]).bank, 2);
        assertEqual(endSceneBeats(0, [pc([{ name: 'Found in play' }])]).bank, 0);
        // Two hooks in total count, Bonds first; an old sheet keeps its stored number.
        assertEqual(endSceneBeats(0, [pc([hunted, debt], [{ name: 'Sister', start: true }])]).bank, 1);
        assertEqual(endSceneBeats(0, [{ complicationSbPerScene: 2 }]).bank, 2);
        assertEqual(endSceneBeats(0, [{ ...pc([{ ...hunted, resolved: true }]), complicationSbPerScene: 1 }]).bank, 0);
    });
    it('opens a session with 1 SB for each player, plus starting Complications', () => {
        assertEqual(openingSessionBeats([{}, {}, {}, {}]), 4);
        assertEqual(openingSessionBeats([{ complicationSbPerScene: 2 }, {}, { complicationSbPerScene: 0 }]), 5);
        assertEqual(openingSessionBeats([]), 0);
        assertEqual(openingSessionBeats(undefined), 0);
    });
});
