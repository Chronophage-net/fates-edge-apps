/**
 * Free casting resolution (SRD, Free Casting and Backlash), kept pure so the
 * calculator and the tests share one reading of the rules.
 *
 * - Resolve normally against the spell's DV.
 * - Backlash: one consequence on a Partial, two on a Miss. A success that shows
 *   two or more 1s also brings elemental fallout. A clean success, or a success
 *   with a single 1, has no Backlash: its Story Beats simply go to the GM.
 * - Consequences come from one menu and are colored by the spell's elements.
 *   Corruption is never a Backlash consequence; it needs its own trigger.
 * - The standard DV ladder ends at 5; DV 6-8 is open only from Tier IV.
 */
import { getTag } from './tags.js';

export const BACKLASH_MENU = [
    'Worsened Position',
    '1 Fatigue, Harm 1, or a fleeting Condition',
    'Exposure: someone notices the working',
    'A component or tool is lost or spent',
    'Threatened collateral to people or places nearby',
];

/**
 * @param {{successes:number, storyBeats:number}} result
 * @param {number} dv
 */
export function castingOutcome(result, dv) {
    const successes = Number(result?.successes) || 0;
    const ones = Number(result?.storyBeats) || 0;
    if (successes >= dv) {
        return ones >= 2
            ? { outcome: 'sb', label: 'Success with SB', consequences: 0, fallout: true, boons: 0 }
            : { outcome: ones ? 'sb' : 'clean', label: ones ? 'Success with SB' : 'Clean Success', consequences: 0, fallout: false, boons: 0 };
    }
    if (successes > 0) return { outcome: 'partial', label: 'Partial', consequences: 1, fallout: false, boons: 1 };
    return { outcome: 'miss', label: 'Miss', consequences: 2, fallout: false, boons: 2 };
}

/** A sentence describing the Backlash an outcome brings. */
export function backlashText(outcome) {
    if (outcome.consequences === 2) return 'Two consequences from the Backlash menu, colored by the spell’s elements.';
    if (outcome.consequences === 1) return 'One consequence from the Backlash menu, colored by the spell’s elements.';
    if (outcome.fallout) return 'Two or more 1s: the spell works, and elemental fallout follows.';
    return 'None. Any Story Beats go to the GM as usual.';
}

/** The "Backlash:" flavor lines of the element tags in a spell. */
export function elementalFlavor(tags = []) {
    return [...new Set(tags)].map(tag => {
        const text = getTag(tag)?.description || '';
        const match = text.match(/Backlash:\s*([^.]*)/);
        return match ? `${getTag(tag).name}: ${match[1].trim()}` : null;
    }).filter(Boolean);
}

/**
 * Exact chances for a pool of d10s against a DV at Controlled Position:
 * 1-5 no success, 6-9 one, 10 two.
 * @returns {{success:number, partial:number, miss:number}}
 */
export function castingOdds(pool, dv) {
    const dice = Math.max(0, Math.floor(Number(pool) || 0));
    let dist = [1];
    for (let i = 0; i < dice; i++) {
        const next = new Array(dist.length + 2).fill(0);
        dist.forEach((p, s) => { next[s] += p * 0.5; next[s + 1] += p * 0.4; next[s + 2] += p * 0.1; });
        dist = next;
    }
    const miss = dist[0] || 0;
    const success = dist.reduce((sum, p, s) => sum + (s >= dv ? p : 0), 0);
    return { success, partial: Math.max(0, 1 - success - miss), miss };
}

/** DV 6-8 is open only to a Tier IV+ caster (151+ total XP). */
export function dvCeiling(totalXp) {
    return Number(totalXp) >= 151 ? 8 : 5;
}
