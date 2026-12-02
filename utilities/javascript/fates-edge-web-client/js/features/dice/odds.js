/**
 * Roll planning and exact odds for the core d10 pool, matching core/dice.js
 * performRoll():
 * - each Boon spent improves Position one step; steps past Dominant are dice;
 * - the pool caps at 10 (lower at Tiers I-II); extra dice are automatic successes;
 * - 6-9 is one success, 10 is two, each 1 is a Story Beat;
 * - Dominant re-rolls one failure (1-5); Desperate re-rolls one success (6-9,
 *   never a 10). A re-rolled 1 keeps its Story Beat; a new 1 adds one.
 */
import { shiftPosition, capPool, MAX_POOL } from '@core/dice.js';

const POSITION_LABEL = { desperate: 'Desperate', controlled: 'Controlled', dominant: 'Dominant' };

export function rollPlan({ attr = 1, skill = 0, position = 'controlled', boons = 0, maxPool = MAX_POOL } = {}) {
    const shift = shiftPosition(position, Number(boons) || 0);
    const basePool = Math.max(1, (Number(attr) || 0) + (Number(skill) || 0) + shift.diceDelta);
    const { pool, autoSuccesses } = capPool(basePool, maxPool);
    return { requested: position, position: shift.position, boonDice: shift.diceDelta, basePool, pool, autoSuccesses, cap: maxPool };
}

export function describePlan(plan, dv) {
    const parts = [`${plan.pool} ${plan.pool === 1 ? 'die' : 'dice'}`];
    parts.push(plan.position === plan.requested ? POSITION_LABEL[plan.position] : `${POSITION_LABEL[plan.requested]} → ${POSITION_LABEL[plan.position]}`);
    if (plan.boonDice > 0) parts.push(`+${plan.boonDice} ${plan.boonDice === 1 ? "die" : "dice"} from Boons past Dominant`);
    if (plan.autoSuccesses) parts.push(`+${plan.autoSuccesses} automatic success${plan.autoSuccesses === 1 ? '' : 'es'} (pool capped at ${plan.cap})`);
    parts.push(`DV ${dv}`);
    return parts.join(' · ');
}

// One d10: [successes, isOne, probability]
const FACES = [[0, 1, 0.1], [0, 0, 0.4], [1, 0, 0.4], [2, 0, 0.1]];

/**
 * Exact outcome chances.
 * @returns {{clean:number, sb:number, partial:number, miss:number, success:number, anyBeat:number}}
 */
export function rollOdds(plan, dv) {
    const eligible = plan.position === 'dominant' ? (s, one) => s === 0 || one : plan.position === 'desperate' ? (s) => s === 1 : () => false;
    // state key: successes|hasEligible|hasOne
    let states = new Map([['0|0|0', 1]]);
    for (let i = 0; i < plan.pool; i++) {
        const next = new Map();
        for (const [key, p] of states) {
            const [s, e, o] = key.split('|').map(Number);
            for (const [ds, one, q] of FACES) {
                const k = `${s + ds}|${e || (eligible(ds, one) ? 1 : 0)}|${o || one}`;
                next.set(k, (next.get(k) || 0) + p * q);
            }
        }
        states = next;
    }
    const out = { clean: 0, sb: 0, partial: 0, miss: 0 };
    let anyBeat = 0;
    const settle = (s, beat, p) => {
        const total = s + plan.autoSuccesses;
        if (beat) anyBeat += p;
        if (total >= dv) out[beat ? 'sb' : 'clean'] += p;
        else if (total > 0) out.partial += p;
        else out.miss += p;
    };
    for (const [key, p] of states) {
        const [s, e, o] = key.split('|').map(Number);
        if (!e || plan.position === 'controlled') { settle(s, o, p); continue; }
        // One die is re-rolled: Dominant turns a failure (0 successes) into a
        // new face; Desperate replaces a 6-9 (1 success) with a new face.
        const base = plan.position === 'desperate' ? s - 1 : s;
        for (const [ds, one, q] of FACES) settle(base + ds, o || one, p * q);
    }
    return { ...out, success: out.clean + out.sb, anyBeat };
}

export const OUTCOME_MEANING = {
    'clean-success': 'You get what you wanted, cleanly.',
    'success-with-sb': 'You get what you wanted; the GM banks a Story Beat for each 1 to spend on complications.',
    partial: 'Progress at a cost or in part — and you gain 1 Boon.',
    miss: 'It fails and the situation moves against you — you gain 2 Boons.',
};
