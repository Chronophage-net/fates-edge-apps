import { describe, it, assertEqual, assertTrue, assertFalse } from '../runner.js';
import { techniqueTerms, hasResonanceSlot } from '../../js/features/spellcraft/monk-rules.js';
import { riteDv } from '../../js/features/spellcraft/rite-rules.js';

describe('Patron techniques', () => {
    it('enforces the Rite floor without adding printed Obligation twice', () => {
        for (const [level, rite, minimum] of [['basic','Low',1], ['advanced','Standard',1], ['master','High',2]]) {
            for (const cost of ['Free', 'Passive', '1 Fatigue and +1 Obligation', '+' + minimum + ' Obligation']) {
                const terms = techniqueTerms({ spirit: 2 }, level, cost);
                assertEqual(terms.amount, minimum);
                assertEqual(terms.dv, riteDv(minimum, 2, rite));
                assertEqual(terms.cost.split('Obligation').length, 2);
            }
        }
        const higher = techniqueTerms({ spirit: 1 }, 'basic', '1 Boon and +3 Obligation');
        assertEqual(higher.cost, '1 Boon and +3 Obligation');
        assertEqual(higher.dv, 2);
    });
    it('gates Advanced and Master by character tier', () => {
        assertFalse(techniqueTerms({ tier: 'I' }, 'advanced').eligible);
        assertTrue(techniqueTerms({ tier: 'II' }, 'advanced').eligible);
        assertFalse(techniqueTerms({ totalXp: 90 }, 'master').eligible);
        assertTrue(techniqueTerms({ totalXp: 91 }, 'master').eligible);
    });
    it('requires Disciplined Body and a separate Resonance purchase for each Patron', () => {
        const char = { talents: ['Monastic Resonance'] };
        assertFalse(hasResonanceSlot(char, 'a'));
        char.talents.push('Disciplined Body');
        assertTrue(hasResonanceSlot(char, 'a'));
        char.monkPatrons = ['a'];
        assertTrue(hasResonanceSlot(char, 'a'));
        assertFalse(hasResonanceSlot(char, 'b'));
        char.talents.push({ name: 'Monastic Resonance' });
        assertTrue(hasResonanceSlot(char, 'b'));
    });
});
