import { describe, it, assertEqual, assertTrue, assertFalse } from '../runner.js';
import { startingXp, startingHooks, followerCost, skillCapViolations, shieldConflict } from '../../js/features/characters/creation-rules.js';
import { heritageShift, applyHeritage, heritageSummary } from '../../js/features/characters/heritage-rules.js';
import { calculateDicePool } from '../../js/features/characters/roller.js';

describe('character creation: starting XP', () => {
    it('counts two Bonds and/or Complications in total, any mix', () => {
        const yes = { start: true };
        assertEqual(startingXp([yes], [yes]), 36);
        assertEqual(startingXp([yes, yes, yes], [yes, yes]), 36);
        assertEqual(startingHooks([yes, yes, yes], [yes]).extra, 2);
        assertEqual(startingXp([], [yes]), 34);
        assertEqual(startingXp([{ start: false }], []), 32);
    });
    it('prices Followers at Cap squared', () => {
        assertEqual(followerCost(1), 1); assertEqual(followerCost(3), 9);
    });
    it('flags a Skill above its Attribute, and a shield with a Heavy or Ranged weapon', () => {
        const v = skillCapViolations({ body: 2, wits: 1, skills: { melee: 3, lore: 1 } });
        assertEqual(v.length, 1); assertEqual(v[0].skill, 'melee');
        assertTrue(shieldConflict({ shieldType: 'heater', weaponClass: 'heavy' }));
        assertFalse(shieldConflict({ shieldType: 'heater', weaponClass: 'medium' }));
        assertTrue(shieldConflict({ shieldType: 'heater', weaponClass: 'ranged-heavy' }));
        assertFalse(shieldConflict({ shieldType: 'buckler', weaponClass: 'ranged-light' }));
    });
});

describe('heritage: Affinity and Limit', () => {
    it('reads the Player’s Guide traits', () => {
        assertEqual(heritageShift({ heritage: 'ykrul' }, 'wits', 'endurance').steps, 1);
        assertEqual(heritageShift({ heritage: 'ykrul' }, 'presence', 'sway').steps, -1);
        assertEqual(heritageShift({ heritage: 'lethai-thora' }, 'body', 'lore').steps, 0);
        assertEqual(heritageShift({ heritage: 'narethi' }, 'spirit', 'arcana').steps, 1);
        assertEqual(heritageSummary('narethi'), 'Affinity: Spirit or Arcana • Limit: Body');
    });
    it('gives Humans Affinity on untrained Skills only', () => {
        assertEqual(heritageShift({ heritage: 'human', skills: { stealth: 0 } }, 'wits', 'stealth').steps, 1);
        assertEqual(heritageShift({ heritage: 'human', skills: { stealth: 1 } }, 'wits', 'stealth').steps, 0);
    });
    it('uses a Mixed heritage’s chosen traits', () => {
        const c = { heritage: 'mixed', heritageAffinity: { attr: 'wits', skill: 'lore' }, heritageLimit: 'body' };
        assertEqual(heritageShift(c, 'body', 'melee').steps, -1);
    });
    it('never turns into dice', () => {
        assertEqual(applyHeritage('dominant', 1), 'dominant');
        assertEqual(applyHeritage('desperate', -1), 'desperate');
        const pool = calculateDicePool(3, 2, { position: 'dominant', character: { heritage: 'aeler', skills: {} }, attrKey: 'body', skillKey: 'craft' });
        assertEqual(pool.pool, 5); assertEqual(pool.positionAfterFatigue, 'dominant');
        const limited = calculateDicePool(2, 1, { position: 'controlled', character: { heritage: 'aeler', skills: {} }, attrKey: 'presence', skillKey: 'sway' });
        assertEqual(limited.positionAfterFatigue, 'desperate'); assertEqual(limited.pool, 3);
    });
});
