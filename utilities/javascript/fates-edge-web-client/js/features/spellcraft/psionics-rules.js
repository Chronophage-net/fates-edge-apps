/**
 * Psionics rules (Psionics expansion), kept pure for the UI and tests.
 *
 * - Roll the Art's key attribute + Psionics vs DV; the alternate attribute is +1 DV.
 * - Mental Strain track = Spirit (minimum 2); Psychic Reservoir adds 2;
 *   Mind Over Body makes it Spirit + Wits (min 6, cap 12).
 * - A cost you cannot pay: each unpaid point becomes +2 Fatigue or +1 Harm
 *   (Stress). The Art still happens.
 * - Psionic Strain: mark 1 Fatigue for a DV 4+ effect. At 2+ Fatigue, -1 die
 *   to psionic rolls.
 */

export function psionicsSkill(char) {
    return Number(char?.skills?.psionics ?? char?.psionics) || 0;
}

export function strainMax(char) {
    const talents = char?.learnedTalents || [];
    const spirit = Number(char?.spirit) || 1;
    if (talents.includes('mind-over-body')) return Math.min(12, Math.max(6, spirit + (Number(char?.wits) || 1)));
    return Math.max(2, spirit) + (talents.includes('psychic-reservoir') ? 2 : 0);
}

/** Pay a Mental Strain cost; points that do not fit are returned as `unpaid`. */
export function payStrain(current, cost, max) {
    const room = Math.max(0, max - (Number(current) || 0));
    const paid = Math.min(room, Math.max(0, Number(cost) || 0));
    return { strain: (Number(current) || 0) + paid, unpaid: (Number(cost) || 0) - paid };
}

/** What unpaid points cost, by the player's choice. */
export function unpaidCost(unpaid, choice) {
    return choice === 'harm' ? { harm: unpaid, fatigue: 0 } : { harm: 0, fatigue: unpaid * 2 };
}

export function psionicDv(dv, alternate = false) {
    return (Number(dv) || 2) + (alternate ? 1 : 0);
}

/** -1 die at 2+ Fatigue (Psionic Strain thresholds). */
export function fatiguePenalty(fatigue) {
    return (Number(fatigue) || 0) >= 2 ? 1 : 0;
}

export function outcomeOf(result, dv) {
    const s = Number(result?.successes) || 0;
    if (s >= dv) return { outcome: result?.storyBeats ? 'sb' : 'clean', label: result?.storyBeats ? 'Success with SB' : 'Clean Success', boons: 0 };
    return s > 0 ? { outcome: 'partial', label: 'Partial', boons: 1 } : { outcome: 'miss', label: 'Miss', boons: 2 };
}
