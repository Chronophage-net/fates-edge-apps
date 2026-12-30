import { describe, it, assertEqual, assertTrue, assertFalse } from '../runner.js';
import { startingXp, startingHooks, followerCost, skillCapViolations, shieldConflict } from '../../js/features/characters/creation-rules.js';
import { heritageShift, applyHeritage, heritageSummary } from '../../js/features/characters/heritage-rules.js';
import { HERITAGES, REGIONS, heritageOptionsHtml, regionOptionsHtml, heritageChoicesHtml, readHeritageChoices, heritageChoiceSummary } from '../../js/features/characters/peoples.js';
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

describe('heritage: the peoples of Peoples and Cultures', () => {
    it('lists every people once, each with a rule and a note', () => {
        assertEqual(new Set(HERITAGES.map(h => h.id)).size, HERITAGES.length);
        for (const h of HERITAGES) { assertTrue(h.adj.length > 0, `${h.id} has no rule`); assertTrue(h.note.length > 0, `${h.id} has no note`); }
        for (const id of ['beastfolk', 'dragonfolk', 'others', 'ostkin', 'ghyll', 'kuvani', 'ashen', 'pereshi', 'tideborn', 'unledgered', 'brasswrought', 'trow', 'mazereth', 'umbral-kin', 'archive-keepers']) {
            assertTrue(HERITAGES.some(h => h.id === id), id);
        }
        assertEqual(new Set(REGIONS).size, REGIONS.length);
        for (const r of ['Nihori', 'Sihai', 'Ayokha', 'Midh-Akhaz', 'Crimson Valley', 'Brass Coast']) assertTrue(REGIONS.includes(r), r);
    });
    it('rolls a branch as the people it comes from', () => {
        assertEqual(heritageShift({ heritage: 'mazereth' }, 'wits', 'craft').steps, 1);
        assertEqual(heritageShift({ heritage: 'umbral-kin' }, 'body', 'melee').steps, -1);
    });
    it('reminds, and moves nothing, when only the table can tell', () => {
        const up = heritageShift({ heritage: 'ghyll' }, 'body', 'athletics');
        assertEqual(up.steps, 0); assertTrue(up.note.includes('confined ground'));
        const down = heritageShift({ heritage: 'web-sworn' }, 'body', 'melee');
        assertEqual(down.steps, 0); assertTrue(down.note.includes('without preparation'));
        assertEqual(heritageShift({ heritage: 'web-sworn' }, 'wits', 'insight').steps, 1);
        assertEqual(heritageShift({ heritage: 'beastfolk' }, 'body', 'melee').steps, 0);
    });
    it('asks Beastfolk and Dragonfolk for their choices, and forgets them with the people', () => {
        assertTrue(heritageChoicesHtml('beastfolk', { heritageChoice: 'Hunt' }).includes('value="Hunt" selected'));
        assertEqual(heritageChoicesHtml('aeler'), '');
        const picks = { heritageChoice: 'Storm', heritageMark: 'Wards know you' };
        const c = readHeritageChoices({ heritage: 'dragonfolk' }, f => picks[f]);
        assertEqual(heritageChoiceSummary(c), 'Echo: Storm • The Mark You Carry: Wards know you');
        c.heritage = 'human';
        assertEqual(readHeritageChoices(c, f => picks[f]).heritageMark, undefined);
        assertEqual(readHeritageChoices({ heritage: 'beastfolk' }, f => picks[f]).heritageChoice, undefined);
    });
    it('keeps a region the list does not know, and a blank one', () => {
        assertTrue(regionOptionsHtml('Old Homebrew').includes('value="Old Homebrew" selected'));
        assertTrue(regionOptionsHtml('').startsWith('<option value="" selected'));
        assertTrue(heritageOptionsHtml('trow').includes('value="trow" selected'));
    });
});
