import { describe, it, assert, assertEqual, assertFalse } from '../runner.js';
import { bestPool, topSkills, characterCard, accentFor } from '../../js/features/home/character-cards.js';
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
        const html = characterCard(wren, { mode: 'starter' });
        assert(html.includes('data-action="adopt-pregen"')); assertFalse(html.includes('hc-meters'));
    });
    it('refuses unsafe portrait URLs and gives a stable accent', () => {
        assertFalse(characterCard({ ...wren, avatar: 'javascript:alert(1)' }).includes('javascript:'));
        assertEqual(accentFor('Kessa'), accentFor('Kessa'));
    });
});
