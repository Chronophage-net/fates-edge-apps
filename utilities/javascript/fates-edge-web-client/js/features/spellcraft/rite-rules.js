/**
 * Rite rules (SRD, Runekeeper / Invoker and Obligation), kept pure for the UI and tests.
 *
 * - DV = max(Obligation cost - Spirit, Rite Tier); Low 1, Standard 2, High/Epic 3.
 * - Obligation is tracked per Patron; capacity = Spirit + Presence, against the
 *   total across all Patrons. Each segment over marks 1 Fatigue, and no new Rite
 *   can be invoked until the total is back within capacity.
 */

const TIER_RANK = { cantrip: 1, basic: 1, low: 1, standard: 2, advanced: 2, high: 3, epic: 3, master: 3 };

export function riteTierRank(tier) {
    return TIER_RANK[String(tier || '').trim().toLowerCase()] || 1;
}

export function riteDv(obligationCost, spirit, tier) {
    return Math.max((Number(obligationCost) || 0) - (Number(spirit) || 1), riteTierRank(tier));
}

export function obligationCapacity(char) {
    return (Number(char?.spirit) || 1) + (Number(char?.presence) || 1);
}

/** Fatigue owed when a total rises from `before` to `after` against `capacity`. */
export function overflowFatigue(before, after, capacity) {
    return Math.max(0, after - capacity) - Math.max(0, before - capacity);
}
