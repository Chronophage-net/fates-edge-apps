import { describe, it, assertEqual, assertTrue, assertFalse } from '../runner.js';
import { startingXp, startingHooks, followerCost, skillCapViolations, shieldConflict } from '../../js/features/characters/creation-rules.js';
import { heritageShift, applyHeritage, heritageSummary, characterHeritageSummary, hasStance, CORE_PEOPLES } from '../../js/features/characters/heritage-rules.js';
import { HERITAGES, REGIONS, heritageOptionsHtml, regionOptionsHtml, heritageChoicesHtml, readHeritageChoices, heritageChoiceSummary, mixedHeritageFields, readMixedHeritage } from '../../js/features/characters/peoples.js';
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
    it('knows the Skill, and asks the player about the rest', () => {
        assertEqual(heritageShift({ heritage: 'ykrul' }, 'wits', 'endurance').steps, 1);
        assertEqual(heritageShift({ heritage: 'ykrul' }, 'body', 'melee').steps, 0);
        assertEqual(heritageShift({ heritage: 'ykrul' }, 'presence', 'sway').steps, 0);
        assertEqual(heritageShift({ heritage: 'ykrul' }, 'presence', 'sway', 'with').steps, 1);
        assertEqual(heritageShift({ heritage: 'ykrul' }, 'presence', 'sway', 'against').steps, -1);
    });
    it('is one step at most, and cancels', () => {
        assertEqual(heritageShift({ heritage: 'aeler' }, 'wits', 'craft', 'with').steps, 1);
        assertEqual(heritageShift({ heritage: 'aeler' }, 'wits', 'craft', 'against').steps, 0);
    });
    it('never names an Attribute, for any core people', () => {
        for (const [id] of CORE_PEOPLES) {
            assertFalse(/\b(Body|Wits|Spirit|Presence)\b/.test(heritageSummary(id).replace('Gift of the Body', '')), id);
            for (const attr of ['body', 'wits', 'spirit', 'presence']) assertEqual(heritageShift({ heritage: id, skills: { performance: 1 } }, attr, 'performance').steps, 0);
            assertEqual(heritageShift({ heritage: id, skills: { performance: 1 } }, 'body', 'performance', 'against').steps, -1);
        }
        assertEqual(CORE_PEOPLES.length, 9);
    });
    it('gives Humans Affinity on untrained Skills, and a Limit like anybody', () => {
        assertEqual(heritageShift({ heritage: 'human', skills: { stealth: 0 } }, 'wits', 'stealth').steps, 1);
        assertEqual(heritageShift({ heritage: 'human', skills: { stealth: 1 } }, 'wits', 'stealth').steps, 0);
        assertEqual(heritageShift({ heritage: 'human', skills: { sway: 1 } }, 'presence', 'sway', 'against').steps, -1);
    });
    it('uses a Mixed heritage’s own choices', () => {
        const picks = { 'mixed-way': 'aeler', 'mixed-aff-skill': 'lore', 'mixed-limit': 'ykrul' };
        const c = readMixedHeritage({ heritage: 'mixed' }, f => picks[f]);
        assertEqual(heritageShift(c, 'wits', 'lore').steps, 1);
        assertEqual(heritageShift(c, 'body', 'melee', 'against').steps, -1);
        assertTrue(characterHeritageSummary(c).includes('bare word') === false && characterHeritageSummary(c).includes('giving a promise a body'));
        assertTrue(mixedHeritageFields(c, ['Lore']).includes('value="aeler" selected'));
        assertEqual(readMixedHeritage({ ...c, heritage: 'human' }, f => picks[f]).heritageLimit, undefined);
    });
    it('gives the Lethai a Gift and its loss, and the Bridge-Born both Gifts', () => {
        const al = { heritage: 'lethai-al' }, thora = { heritage: 'sundered-elves' };
        for (const s of ['melee', 'athletics', 'endurance']) assertEqual(heritageShift(al, 'body', s).steps, 1, s);
        assertEqual(heritageShift(al, 'wits', 'lore').steps, -1);
        assertEqual(heritageShift(al, 'wits', 'lore', 'with').steps, 0);
        assertEqual(heritageShift(al, 'wits', 'stealth').steps, 0);
        for (const s of ['lore', 'insight', 'arcana']) assertEqual(heritageShift(thora, 'wits', s).steps, 1, s);
        assertEqual(heritageShift(thora, 'body', 'athletics').steps, -1);
        assertEqual(heritageShift(thora, 'body', 'melee').steps, 0);
        assertTrue(heritageSummary('lethai-al').endsWith('or any roll using Lore'));
        const half = { heritage: 'mixed', heritageAffinity: { way: 'lethai-al', skill: 'gift-body' }, heritageLimit: 'human' };
        assertEqual(heritageShift(half, 'wits', 'lore').steps, -1);
        half.talents = [{ name: 'Bridge-Born Birthright' }];
        assertEqual(heritageShift(half, 'wits', 'lore').steps, 1);
        assertEqual(heritageShift(half, 'body', 'athletics').steps, 1);
    });
    it('lets Worn Smooth lift the Limit and nothing else', () => {
        const talents = ['Worn Smooth (2 XP)'];
        const al = { heritage: 'lethai-al', talents };
        assertEqual(heritageShift(al, 'wits', 'lore').steps, 0);
        assertEqual(heritageShift(al, 'wits', 'lore', 'with').steps, 1);
        assertEqual(heritageShift(al, 'body', 'melee').steps, 1);
        const ykrul = { heritage: 'ykrul', talents: [{ name: 'Worn Smooth', cost: 2 }] };
        assertEqual(heritageShift(ykrul, 'presence', 'sway', 'against').steps, 0);
        assertTrue(heritageShift(ykrul, 'presence', 'sway', 'against').note.includes('Worn Smooth'));
        assertTrue(characterHeritageSummary(ykrul).endsWith('(Worn Smooth: no penalty)'));
        assertEqual(characterHeritageSummary({ heritage: 'beastfolk', talents }), heritageSummary('beastfolk'));
    });
    it('leaves an older Mixed sheet blank rather than wrong', () => {
        const old = { heritage: 'mixed', heritageAffinity: { attr: 'wits', skill: 'lore' }, heritageLimit: 'body' };
        assertEqual(heritageShift(old, 'body', 'melee').steps, 0);
        assertEqual(heritageShift(old, 'wits', 'lore').steps, 1);
    });
    it('offers a stance only to a people that has one', () => {
        assertTrue(hasStance({ heritage: 'narethi' })); assertTrue(hasStance({ heritage: 'ghyll' }));
        assertFalse(hasStance({ heritage: 'beastfolk' })); assertFalse(hasStance(null));
    });
    it('never turns into dice', () => {
        assertEqual(applyHeritage('dominant', 1), 'dominant');
        assertEqual(applyHeritage('desperate', -1), 'desperate');
        const pool = calculateDicePool(3, 2, { position: 'dominant', character: { heritage: 'aeler', skills: {} }, attrKey: 'body', skillKey: 'craft' });
        assertEqual(pool.pool, 5); assertEqual(pool.positionAfterFatigue, 'dominant');
        const limited = calculateDicePool(2, 1, { position: 'controlled', character: { heritage: 'aeler', skills: {} }, attrKey: 'presence', skillKey: 'sway', heritageStance: 'against' });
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
        assertEqual(heritageShift({ heritage: 'umbral-kin' }, 'body', 'melee', 'against').steps, -1);
    });
    it('reminds, and moves nothing, when only the table can tell', () => {
        const up = heritageShift({ heritage: 'ghyll' }, 'body', 'athletics');
        assertEqual(up.steps, 0); assertTrue(up.note.includes('confined ground'));
        const down = heritageShift({ heritage: 'web-sworn' }, 'body', 'melee');
        assertEqual(down.steps, 0); assertTrue(down.note.includes('without preparation'));
        assertEqual(heritageShift({ heritage: 'web-sworn' }, 'body', 'melee', 'against').steps, -1);
        assertEqual(heritageShift({ heritage: 'ghyll' }, 'body', 'athletics', 'with').steps, 1);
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
