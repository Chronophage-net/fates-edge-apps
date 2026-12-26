/**
 * Rite rules (SRD, Runekeeper / Invoker and Obligation), kept pure for the UI and tests.
 *
 * - DV = max(Obligation cost - Spirit, Rite Tier); Low 1, Standard 2, High/Epic 3.
 * - Obligation is tracked per Patron; capacity = Spirit + Presence, against the
 *   total across all Patrons. Each segment over marks 1 Fatigue, and no new Rite
 *   can be invoked until the total is back within capacity.
 * - Learning Rites (SRD 10.3, 12.x "Learning a Rite", 15 Spending XP):
 *   Runekeeper: Familiar + Codex gives two Low Rites; more cost XP by tier
 *   (Low 2, Standard 4, High 6), written into the Codex in 1 day / 3 days /
 *   1 week. Invoker: each Symbol comes with one Low Rite of its Patron; more
 *   are learned free by downtime study (1 week / 2 weeks / 1 month), then
 *   Wits + Lore vs DV 2 / 3 / 4. Partial: learned, +1 Obligation to that
 *   Patron. Miss: not yet; the next study of the same Rite gains +1 die.
 *   Standard Rites need Tier II and High Rites Tier III on either path.
 * - Invoker costs (SRD 12, Ritual Invocation and Multiple Symbols): a displayed
 *   Symbol takes 1 off the DV (minimum 1) and 1 off the Obligation (minimum 0).
 *   Each earlier invocation of the same Patron this scene adds 1 (Crack the
 *   Seal waives this and pays double the listed cost instead). Carrying four
 *   or more Symbols adds 1 to the first ritual each scene. Carrying a rival
 *   Patron's Symbol adds 1 to the first Rite of each rival Patron each scene.
 *   Calling on a second Patron in the same scene adds 1 to that Patron (SRD 10).
 */

const TIER_RANK = { cantrip: 1, basic: 1, low: 1, standard: 2, advanced: 2, high: 3, epic: 3, master: 3 };

export function riteTierRank(tier) {
    return TIER_RANK[String(tier || '').trim().toLowerCase()] || 1;
}

/** The character Tier a Rite needs: Low I, Standard II, High/Epic III. */
export function riteMinimumTier(tier) {
    return ['I', 'II', 'III'][riteTierRank(tier) - 1];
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

const RUNEKEEPER_XP = { 1: 2, 2: 4, 3: 6 };
const RUNEKEEPER_WRITING = { 1: '1 day', 2: '3 days', 3: '1 week' };
const INVOKER_STUDY = {
    1: { time: '1 week', dv: 2 },
    2: { time: '2 weeks', dv: 3 },
    3: { time: '1 month', dv: 4 },
};

/** Low Rites that come free: two with Familiar + Codex, one per Symbol. */
export const RUNEKEEPER_FREE_LOW_RITES = 2;
export const INVOKER_FREE_LOW_RITES_PER_SYMBOL = 1;

/** XP a Runekeeper pays for a Rite of this tier (Low 2, Standard 4, High 6). */
export function runekeeperRiteXp(tier) {
    return RUNEKEEPER_XP[riteTierRank(tier)];
}

/** Downtime a Runekeeper spends writing a bought Rite into the Codex. */
export function runekeeperWritingTime(tier) {
    return RUNEKEEPER_WRITING[riteTierRank(tier)];
}

/** Invoker study for a Rite of this tier: { time, dv }. */
export function invokerStudy(tier) {
    return { ...INVOKER_STUDY[riteTierRank(tier)] };
}

/**
 * Whether the next Low Rite is one of the free ones.
 * `knownLowCount` counts the Low Rites already known from this Patron.
 */
export function isFreeLowRite(path, tier, knownLowCount) {
    if (riteTierRank(tier) !== 1) return false;
    const free = path === 'runekeeper' ? RUNEKEEPER_FREE_LOW_RITES
        : path === 'invoker' ? INVOKER_FREE_LOW_RITES_PER_SYMBOL : 0;
    return (Number(knownLowCount) || 0) < free;
}

/**
 * Result of an Invoker's study roll, from a dice outcome code
 * ('clean' | 'success_sb' | 'partial' | 'miss').
 * Returns { learned, obligation, nextBonus }.
 */
export function studyResult(outcomeCode) {
    if (outcomeCode === 'clean' || outcomeCode === 'success_sb') return { learned: true, obligation: 0, nextBonus: 0 };
    if (outcomeCode === 'partial') return { learned: true, obligation: 1, nextBonus: 0 };
    return { learned: false, obligation: 0, nextBonus: 1 };
}

/**
 * What an Invoker's Rite costs right now.
 *   listedCost       the Rite's listed Obligation
 *   priorThisScene   earlier invocations of this Patron this scene
 *   ritualThisScene  whether any Invoker ritual has been performed this scene
 *   symbolCount      Symbols carried
 *   otherPatronThisScene  whether another Patron was already invoked this scene
 *   rivalCarried     whether a rival Patron's Symbol is carried
 *   crack            Crack the Seal instead of the ritual
 * Returns { obligation, dv, parts }: dv is null for Crack the Seal, and parts
 * lists each charge as { key, amount } with key symbol | repeat | many | rival | second | crack.
 */
export function invokerRiteCost({ listedCost = 0, tier, spirit, priorThisScene = 0, ritualThisScene = false,
                                  symbolCount = 0, rivalCarried = false, otherPatronThisScene = false, crack = false } = {}) {
    const listed = Math.max(0, Number(listedCost) || 0);
    const prior = Math.max(0, Number(priorThisScene) || 0);
    const parts = [];
    let obligation;
    let dv = null;
    if (crack) {
        obligation = Math.max(listed * 2, riteTierRank(tier) >= 3 ? 3 : 2);
        parts.push({ key: 'crack', amount: obligation });
    } else {
        dv = Math.max(1, riteDv(listed, spirit, tier) - 1);
        obligation = Math.max(0, listed - 1);
        parts.push({ key: 'symbol', amount: obligation });
        if (prior > 0) { obligation += prior; parts.push({ key: 'repeat', amount: prior }); }
        if (symbolCount >= 4 && !ritualThisScene) { obligation += 1; parts.push({ key: 'many', amount: 1 }); }
    }
    if (rivalCarried && prior === 0) { obligation += 1; parts.push({ key: 'rival', amount: 1 }); }
    if (otherPatronThisScene && prior === 0) { obligation += 1; parts.push({ key: 'second', amount: 1 }); }
    return { obligation, dv, parts };
}
