import { describe, it, assert, assertEqual, assertFalse } from '../runner.js';
import { bestPool, topSkills, characterCard, accentFor } from '../../js/features/home/character-cards.js';
import { readFileSync } from 'node:fs';

const pregens = JSON.parse(readFileSync(new URL('../../data/pre-gens.json', import.meta.url), 'utf8'));
const SA = { melee: 'body', ranged: 'wits', athletics: 'body', stealth: 'wits', endurance: 'body', craft: 'wits', sway: 'presence', deception: 'presence', performance: 'presence', insight: 'wits', lore: 'wits', arcana: 'wits' };
const xp = c => ['body', 'wits', 'spirit', 'presence'].reduce((s, a) => { for (let i = 2; i <= c[a]; i++) s += i * 3; return s; }, 0)
    + Object.values(c.skills).reduce((s, r) => { for (let i = 1; i <= r; i++) s += i * 2; return s; }, 0)
    + c.talents.reduce((s, t) => s + (Number(t.cost) || 0), 0) + (c.followers || []).reduce((s, f) => s + f.cap * f.cap, 0);

describe('landing page: starter characters follow the Player’s Guide', () => {
    it('each spends exactly 32 + their two starting hooks, and rolls five dice at their best', () => {
        for (const c of pregens) {
            const hooks = [...(c.bonds || []), ...(c.complications || [])].filter(h => h.start).length;
            assertEqual(xp(c), 32 + Math.min(2, hooks) * 2, `${c.name} XP`);
            assertEqual(c.totalXp, xp(c), `${c.name} totalXp`);
            assertEqual(bestPool(c).dice, 5, `${c.name} best pool`);
            for (const [s, r] of Object.entries(c.skills)) assert(r <= c[SA[s]], `${c.name}: ${s} above its Attribute`);
            for (const e of c.equipment || []) assertEqual(e.cost, 0, `${c.name}: ${e.name} should be free kit`);
        }
    });
});

describe('landing page: character cards', () => {
    const wren = { id: 'w1', name: 'Wren <Ash>', heritage: 'aeler', region: 'Ubral', totalXp: 60, body: 3, wits: 2, spirit: 1, presence: 1,
        skills: { melee: 2, stealth: 1, lore: 1 }, talents: [{ name: 'Weapon Master' }], followers: [{ name: 'Ash', cap: 1 }], harm: 1, fatigue: 1, boons: 2, magicPath: 'witch' };
    it('finds the strongest roll and the top skills', () => {
        assertEqual(JSON.stringify(bestPool(wren)), JSON.stringify({ attr: 'body', skill: 'melee', rank: 2, dice: 5 }));
        assertEqual(topSkills(wren).map(([s]) => s).join(), 'melee,lore,stealth');
    });
    it('renders roster cards with meters and actions, escaped', () => {
        const html = characterCard(wren, { mode: 'roster' });
        assert(html.includes('Wren &lt;Ash&gt;')); assertFalse(html.includes('<Ash>'));
        assert(html.includes('Tier II')); assert(html.includes('5 dice')); assert(html.includes('Body + Melee'));
        assert(html.includes('data-action="open-sheet"')); assert(html.includes('hc-meters'));
        assert(html.includes('🕯️ Witchcraft'));
    });
    it('renders starter cards with a Play-as button and no meters', () => {
        const html = characterCard(pregens[0], { mode: 'starter' });
        assert(html.includes('data-action="adopt-pregen"')); assertFalse(html.includes('hc-meters'));
    });
    it('refuses unsafe portrait URLs and gives a stable accent', () => {
        assertFalse(characterCard({ ...wren, avatar: 'javascript:alert(1)' }).includes('javascript:'));
        assertEqual(accentFor('Kessa'), accentFor('Kessa'));
    });
});
