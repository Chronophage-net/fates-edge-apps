import { describe, it, assert, assertEqual, assertTrue, assertFalse } from '../runner.js';
import { aimStatus, consumeAim, RANGE_BANDS, actionsFor, weaponAtRange, worsenPosition, defenseDv, commonRolls } from '../../js/features/vtt/combat-rules.js';
import { renderMiniTrackerHtml } from '../../js/features/vtt/table-ui.js';

describe('Ranged weight classes', () => {
    it('gives Light, Medium and Heavy ranged their SRD range dice', () => {
        assertEqual(weaponAtRange('ranged-light', 'close').bonus, 0);
        assertEqual(weaponAtRange('ranged-light', 'near').bonus, 1);
        assertTrue(weaponAtRange('ranged-light', 'far').blocked);
        assertEqual(weaponAtRange('ranged', 'far').bonus, 1);
        assertEqual(weaponAtRange('ranged-heavy', 'far').bonus, 3);
        assertEqual(weaponAtRange('ranged-heavy', 'near').bonus, 1);
        assertEqual(weaponAtRange('ranged-heavy', 'reach').bonus, weaponAtRange('ranged-heavy', 'near').bonus);
    });
    it('offers Aim only with a Medium ranged weapon', () => {
        assertTrue(actionsFor({ ranged: 1 }, 'ranged').some(a => a.id === 'aim'));
        assertFalse(actionsFor({ ranged: 1 }, 'ranged-light').some(a => a.id === 'aim'));
        assertFalse(actionsFor({ ranged: 1 }, 'ranged-heavy').some(a => a.id === 'aim'));
        const aims = new Map([['a', { encounter: 'e', round: 0, target: 't' }]]);
        assertFalse(consumeAim(aims, 'a', 'e', 1, 't', 'ranged-heavy'));
    });
});

describe('VTT combat rules', () => {
    it('has the four SRD bands plus Absent, Reach included', () => {
        assertEqual(RANGE_BANDS.map(b => b.key).join(','), 'close,near,reach,far,absent');
    });
    it('offers Charge only with Melee and Skirmish and Aim only with Ranged', () => {
        const ids = actionsFor({ melee: 1 }).map(a => a.id);
        assertTrue(ids.includes('charge')); assertFalse(ids.includes('skirmish'));
        assertTrue(ids.includes('observe') && ids.includes('defend') && ids.includes('shove') && ids.includes('trip'));
        assertFalse(ids.includes('aim'));
        const aim = actionsFor({ ranged: 1 }).find(a => a.id === 'aim');
        assertEqual(aim.costs, 'Action');
        assertTrue(aim.effect.includes('Strike Deeper'));
    });
    it('reserves Aim for the next round in this encounter only', () => {
        const aim = { encounter: 'deck', round: 0 };
        assertEqual(aimStatus(aim, 'deck', 0), 'waiting');
        assertEqual(aimStatus(aim, 'deck', 1), 'ready');
        assertEqual(aimStatus(aim, 'deck', 2), 'expired');
        assertEqual(aimStatus(aim, 'road', 1), 'expired');
    });
    it('spends Aim once on the matching shot regardless of outcome', () => {
        const aim = { encounter: null, round: 0, target: 'wolf' };
        const aims = new Map([['A', aim], ['B', aim]]);
        const roll = (round, target, weapon) => consumeAim(aims, 'A', null, round, target, weapon);
        assertFalse(roll(0, 'wolf', 'ranged'));
        assertFalse(roll(1, 'bear', 'ranged'));
        assertFalse(roll(1, 'wolf', 'melee'));
        assertTrue(roll(1, 'wolf', 'ranged'));
        assertFalse(roll(1, 'wolf', 'ranged'));
        assertTrue(aims.has('B'));
    });
    it('reads weapon dice from the shared range table', () => {
        assertEqual(weaponAtRange('heavy', 'reach').bonus, 0);
        assertTrue(weaponAtRange('light', 'reach').blocked);
        assertEqual(weaponAtRange('ranged', 'far').bonus, 1);
    });
    it('worsens Position one step and sets Reaction DV to the Harm', () => {
        assertEqual(worsenPosition('controlled'), 'desperate');
        assertEqual(worsenPosition('dominant'), 'controlled');
        assertEqual(defenseDv(5), 5);
        assertEqual(defenseDv(0), 1);
    });
    it('lists the twelve skills, trained first', () => {
        const rolls = commonRolls({ body: 3, skills: { stealth: 2 } });
        assertEqual(rolls.length, 12);
        assertEqual(rolls[0].skill, 'stealth');
        assertEqual(rolls[0].attr, 'wits');
    });
});

describe('VTT mini combat card', () => {
    it('shows Resilience, puzzles, who is up, and range from the selected PC', () => {
        const state = { round: 2, combatants: [
            { id: 'p', name: '👤 Wren', type: 'player', status: 'active', acted: false, harm: 1, fatigue: 0 },
            { id: 'a', name: 'Bandit', type: 'adversary', status: 'active', resilience: 2, resilienceMax: 3, dealsHarm: 2, fatigue: 1 },
            { id: 'e', name: 'Echo <x>', type: 'adversary', status: 'active', puzzle: true },
        ] };
        const html = renderMiniTrackerHtml(state, { selectedName: 'Wren', rangeBetween: () => 'near', rangeInfo: () => ({ short: 'N', color: '#fff' }) });
        assert(html.includes('R2/3')); assert(html.includes('⚔2')); assert(html.includes('🧩'));
        assert(html.includes('PCs yet to act: 1')); assert(html.includes('is-up'));
        assert(html.includes('>N<')); assertFalse(html.includes('<x>'));
    });
});
