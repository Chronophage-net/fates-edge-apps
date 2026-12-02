import { describe, it, assert, assertEqual } from '../runner.js';
import { rollPlan, rollOdds, describePlan } from '../../js/features/dice/odds.js';
import { performRoll, setSeed } from '../../js/core/dice.js';

const near = (a, b, tol) => Math.abs(a - b) <= tol;

describe('dice: roll plan', () => {
    it('spends Boons on Position before dice, and caps the pool at 10', () => {
        const plan = rollPlan({ attr: 3, skill: 2, position: 'controlled', boons: 2 });
        assertEqual(plan.position, 'dominant'); assertEqual(plan.pool, 6); assertEqual(plan.boonDice, 1);
        const big = rollPlan({ attr: 6, skill: 6, position: 'controlled' });
        assertEqual(big.pool, 10); assertEqual(big.autoSuccesses, 2);
        assertEqual(rollPlan({ attr: 4, skill: 5, maxPool: 8 }).autoSuccesses, 1);
        assert(/Controlled → Dominant/.test(describePlan(plan, 3)));
    });
});

describe('dice: exact odds', () => {
    it('matches the closed form at Controlled', () => {
        const odds = rollOdds(rollPlan({ attr: 1, skill: 0 }), 1);
        assert(near(odds.success, 0.5, 1e-9)); assert(near(odds.miss, 0.5, 1e-9));
        assert(near(odds.anyBeat, 0.1, 1e-9));
        const sum = Object.values(rollOdds(rollPlan({ attr: 3, skill: 2 }), 3)).slice(0, 4).reduce((a, b) => a + b, 0);
        assert(near(sum, 1, 1e-9));
    });
    it('agrees with the dice engine for Dominant and Desperate (simulated)', () => {
        for (const position of ['dominant', 'desperate']) {
            setSeed('odds-check-' + position);
            const plan = rollPlan({ attr: 3, skill: 1, position });
            const odds = rollOdds(plan, 3);
            const n = 20000; let success = 0, beat = 0;
            for (let i = 0; i < n; i++) { const r = performRoll(3, 1, 3, position); if (r.successes >= 3) success++; if (r.storyBeats > 0) beat++; }
            assert(near(success / n, odds.success, 0.015), `${position} success ${success / n} vs ${odds.success}`);
            assert(near(beat / n, odds.anyBeat, 0.015), `${position} SB ${beat / n} vs ${odds.anyBeat}`);
        }
        setSeed(null);
    });
});

import { poolSummary, oddsHtml, setPlanCap } from '../../js/features/dice/workspace.js';
describe('dice: workspace preview', () => {
    it('describes Boons as Position, not dice, and honours a Tier cap', () => {
        setPlanCap(10);
        const v = { attr: '3', skill: '2', dv: '3', position: 'controlled', boons: '1' };
        const text = poolSummary(v);
        assert(/^5 dice/.test(text)); assert(/Controlled → Dominant/.test(text));
        assert(/Success \d+%/.test(oddsHtml(v)));
        setPlanCap(8);
        assert(/\+1 automatic success \(pool capped at 8\)/.test(poolSummary({ ...v, attr: '6', skill: '3', boons: '0' })));
        setPlanCap(10);
    });
});
