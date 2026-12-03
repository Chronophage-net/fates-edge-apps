import { describe, it, assert, assertEqual } from '../runner.js';
import { checkPath, canFreeCast, hasTalent, planPath, xpSpent, PATH_REQUIREMENTS } from '../../js/features/spellcraft/path-requirements.js';
import fs from 'node:fs';

const base = { body: 2, wits: 3, spirit: 2, presence: 2, totalXp: 36, skills: { arcana: 2, lore: 1 }, talents: [] };

describe('magic paths: free casting needs Spellcraft', () => {
    it('refuses free casting on the path alone', () => {
        assertEqual(canFreeCast({ ...base, magicPath: 'free-caster' }), false);
        assertEqual(canFreeCast({ ...base, talents: [{ name: 'Spellcraft', cost: 6 }] }), true);
        assertEqual(canFreeCast({ ...base, learnedTalents: ['spellcraft'] }), true);
    });
    it('reports Spellcraft as the missing 6 XP', () => {
        const c = checkPath(base, 'free-caster');
        assertEqual(c.ok, false); assertEqual(c.missing[0].label, 'Spellcraft'); assertEqual(c.xp, 6);
    });
});

describe('magic paths: requirements', () => {
    it('Cantor needs Cantor\'s Path and Presence 2, Performance 2, Lore 1', () => {
        const c = checkPath(base, 'cantor');
        assertEqual(c.missing.map(m => m.key).join(), 'cantors-path,performance');
        assertEqual(c.xp, 8 + 6);
    });
    it('Runekeeper needs a Patron as well as Familiar and Codex', () => {
        const c = checkPath({ ...base, talents: [{ name: 'Familiar' }, { name: 'Codex' }] }, 'runekeeper');
        assertEqual(c.missing.map(m => m.type).join(), 'patron');
        assert(checkPath({ ...base, patron: 'mykkiel', learnedTalents: ['thiasos', 'codex'] }, 'runekeeper').ok, 'Thiasos counts as the Familiar');
    });
    it('Invoker needs a Symbol, not a talent', () => {
        assertEqual(checkPath(base, 'invoker').xp, 4);
        assert(checkPath({ ...base, symbols: ['inaea'] }, 'invoker').ok);
    });
    it('Psion needs the Psionics skill; Monk needs any Monk talent', () => {
        assertEqual(checkPath(base, 'psion').missing[0].key, 'psionics');
        assert(checkPath({ ...base, skills: { psionics: 1 } }, 'psion').ok);
        assert(checkPath({ ...base, talents: [{ name: 'Iron Fist Way' }] }, 'monk').ok);
        assertEqual(checkPath(base, 'monk').missing.map(m => m.key).join(), 'disciplined-body,melee');
    });
    it('every path the app offers has requirements defined', () => {
        for (const id of ['free-caster', 'runekeeper', 'familiar-only', 'invoker', 'cantor', 'witch', 'hedge-gifts', 'summoner', 'psion', 'monk']) assert(PATH_REQUIREMENTS[id], id);
    });
    it('the starter characters meet their own paths', () => {
        const pregens = JSON.parse(fs.readFileSync(new URL('../../data/pre-gens.json', import.meta.url)));
        for (const p of pregens) assert(checkPath(p, p.magicPath || 'none').ok, `${p.name} ${p.magicPath}`);
    });
});

describe('magic paths: learning a path', () => {
    it('buys the talents and ratings and charges their XP', () => {
        const plan = planPath(base, 'cantor');
        assertEqual(plan.spend, 14);
        assert(hasTalent(plan.updates, 'cantors-path'));
        assertEqual(plan.updates.skills.performance, 2);
        assertEqual(plan.unresolved.length, 0);
        const after = { ...base, ...plan.updates };
        assertEqual(xpSpent(after) - xpSpent(base), 14);
        assert(checkPath(after, 'cantor').ok);
    });
    it('will not raise a Skill above its Attribute', () => {
        const plan = planPath({ ...base, presence: 1 }, 'cantor');
        assertEqual(plan.updates.presence, 2, 'Presence raised first');
        assertEqual(plan.updates.skills.performance, 2);
        const capped = planPath({ ...base, body: 1, skills: {} }, 'monk');
        assertEqual(capped.updates.body, 2);
        assertEqual(capped.updates.skills.melee, 1);
    });
    it('leaves Patron and Symbol choices to the player', () => {
        assertEqual(planPath(base, 'runekeeper').unresolved[0].type, 'patron');
        const inv = planPath(base, 'invoker', { symbols: ['inaea'] });
        assertEqual(inv.spend, 4); assertEqual(inv.updates.symbols.join(), 'inaea');
    });
});

import { stripFreePathTalents } from '../../js/features/spellcraft/path-requirements.js';
describe('magic paths: cleaning up free talents', () => {
    it('removes path talents that are not on the sheet, and invented ones', () => {
        const c = { magicPath: 'free-caster', learnedTalents: ['spellcraft', 'psionic-training', 'high-cantor'], talents: [] };
        assertEqual(stripFreePathTalents(c).join(), 'spellcraft,psionic-training');
        assertEqual(c.learnedTalents.join(), 'high-cantor');
        assertEqual(canFreeCast(c), false);
    });
    it('keeps the ones the character paid for', () => {
        const c = { learnedTalents: ['familiar', 'codex'], talents: [{ name: 'Thiasos', cost: 2 }, { id: 'codex', name: 'Codex', cost: 4 }] };
        assertEqual(stripFreePathTalents(c).length, 0);
    });
});
