import { describe, it, assertEqual, assertTrue } from '../runner.js';
import { strikeDeeperOptions, strikeDeeperCost, payStrikeDeeper, isAttackSkill } from '../../js/features/characters/strike-deeper.js';
import { getState, getCharacter } from '../../js/core/state.js';

const over = { id: 'overreach', name: 'Overreach', useLimit: 'once-scene' };
const hit = (extra = {}) => ({ result: { successes: 3, dv: 3 }, attack: true, boonsSpent: 0, ...extra });
const opts = (char, ctx = hit()) => strikeDeeperOptions({ body: 2, boons: 1, ...char }, ctx).join(',');

describe('Strike deeper', () => {
    it('is offered after a weapon or unarmed hit to someone who can pay', () => {
        assertEqual(opts({}), 'boon');
        assertEqual(opts({ boons: 0 }), '');
        assertEqual(opts({ harm: 3 }), '');
        assertTrue(isAttackSkill('Melee') && isAttackSkill('ranged') && !isAttackSkill('arcana'));
    });
    it('needs a full success on an attack', () => {
        assertEqual(opts({}, hit({ result: { successes: 2, dv: 3 } })), '');
        assertEqual(opts({}, hit({ result: { successes: 0, dv: 0 } })), '');
        assertEqual(opts({}, hit({ attack: false })), '');
    });
    it('is the one Boon for the roll', () => {
        assertEqual(opts({ talents: [over] }, hit({ boonsSpent: 1 })), '');
    });
    it('lets Fatigue pay only with Overreach, once a scene, with room on the track', () => {
        assertEqual(opts({ boons: 0, talents: [over] }), 'overreach');
        assertEqual(opts({ talents: [over] }), 'boon,overreach');
        assertEqual(opts({ boons: 0, fatigue: 2, talents: [over] }), '');
        const spent = strikeDeeperCost({ boons: 0, body: 2, fatigue: 0, talents: [over] }, 'overreach');
        assertEqual(spent.fatigue, 1); assertEqual(spent.boons, undefined);
        assertEqual(opts({ boons: 0, talents: [over], ...spent }), '');
    });
    it('charges the sheet once per hit', () => {
        const before = getState().characters;
        getState().characters = [{ id: 'sd1', name: 'Ada', body: 2, boons: 2, skills: {}, talents: [] }];
        const ctx = hit();
        assertTrue(payStrikeDeeper('sd1', 'boon', ctx).includes('+1 Harm'));
        assertEqual(getCharacter('sd1').boons, 1);
        assertEqual(payStrikeDeeper('sd1', 'boon', ctx), '');
        assertEqual(payStrikeDeeper('sd1', 'overreach', hit()), '');
        assertEqual(getCharacter('sd1').boons, 1);
        getState().characters = before;
    });
});
