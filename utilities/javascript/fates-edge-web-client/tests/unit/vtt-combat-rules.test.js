import { describe, it, assert, assertEqual, assertTrue, assertFalse } from '../runner.js';
import { RANGE_BANDS, actionsFor, weaponAtRange, worsenPosition, defenseDv, commonRolls } from '../../js/features/vtt/combat-rules.js';
import { renderMiniTrackerHtml } from '../../js/features/vtt/table-ui.js';

describe('VTT combat rules', () => {
    it('has the four SRD bands plus Absent, Reach included', () => {
        assertEqual(RANGE_BANDS.map(b => b.key).join(','), 'close,near,reach,far,absent');
    });
    it('offers Charge only with Melee and Skirmish only with Ranged; no homebrew', () => {
        const ids = actionsFor({ melee: 1 }).map(a => a.id);
        assertTrue(ids.includes('charge')); assertFalse(ids.includes('skirmish'));
        assertTrue(ids.includes('observe') && ids.includes('defend') && ids.includes('shove'));
        assertFalse(ids.some(id => /aim/.test(id)));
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
