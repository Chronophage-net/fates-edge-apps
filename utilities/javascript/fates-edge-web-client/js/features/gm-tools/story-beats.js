/**
 * Story Beats, the GM's side of the dice (SRD "Complications & Timers").
 *
 *  - Each 1 rolled gives the GM 1 SB.
 *  - Spend menu: 1 minor pressure · 2 moderate setback · 3 serious trouble ·
 *    4+ scene-shaping turn.
 *  - Per-scene budget: 4 + the highest character Tier; at most 12 in a
 *    standard scene, 16 in a climactic one.
 *  - Unspent SB may carry into the next scene, at most 4.
 *
 * Region files carry a flavoured table for the same tiers (sb_spend_table).
 * Pure (no DOM).
 */
import { getTierFromXp } from '@core/tiers.js';

export const SB_MENU = [
    { cost: 1, key: 'minor', label: 'Minor pressure', text: 'Noise, a trace, tick a 4–6 segment timer +1, or worsen Position one step.', table: 'minor_complications' },
    { cost: 2, key: 'moderate', label: 'Moderate setback', text: 'Alarm raised, cover or advantage lost, a lesser foe appears, the party is split briefly.', table: 'moderate_setbacks' },
    { cost: 3, key: 'serious', label: 'Serious trouble', text: 'Reinforcements arrive, key gear breaks for now, a major twist shifts the scene.', table: 'serious_trouble' },
    { cost: 4, key: 'major', label: 'Scene-shaping turn', text: 'A trap springs, authority arrives, the place changes dramatically, a Patron sends an omen.', table: 'major_turns' },
];

export const SB_CARRY_MAX = 4;
export const SB_SCENE_CAP = 12;
export const SB_CLIMAX_CAP = 16;

const tierNumber = c => {
    const t = getTierFromXp(Number(c?.totalXp) || 32)?.tier;
    return typeof t === 'number' ? t : ({ I: 1, II: 2, III: 3, IV: 4, V: 5 }[t] || 1);
};

/** What the GM may spend this scene: 4 + highest Tier, capped. */
export function sceneBudget(characters = [], { climactic = false } = {}) {
    const highest = characters.reduce((m, c) => Math.max(m, tierNumber(c)), 1);
    return Math.min(4 + highest, climactic ? SB_CLIMAX_CAP : SB_SCENE_CAP);
}

/**
 * Spend SB from the bank. Returns { ok, bank, spent, reason }.
 * Refuses when the bank is short or the scene budget would be passed.
 */
export function spendBeats({ bank = 0, spent = 0, budget = Infinity } = {}, cost = 1) {
    const n = Math.max(1, Math.trunc(Number(cost) || 1));
    if (n > bank) return { ok: false, bank, spent, reason: 'bank' };
    if (spent + n > budget) return { ok: false, bank, spent, reason: 'budget' };
    return { ok: true, bank: bank - n, spent: spent + n };
}

/** End of scene: keep at most 4 unspent SB; the scene's spending resets. */
export function endSceneBeats(bank = 0) {
    const kept = Math.min(Math.max(0, Number(bank) || 0), SB_CARRY_MAX);
    return { bank: kept, spent: 0, dropped: Math.max(0, (Number(bank) || 0) - kept) };
}

/** Plain text from the region tables' light markdown ("**Noise:** …"). */
export function plainSpend(text = '') {
    return String(text).replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
}

/** The region's flavoured options for a menu tier (plus region-specific ones on 4+). */
export function regionSpends(regionData, cost) {
    const table = regionData?.sb_spend_table;
    if (!table) return [];
    const tier = SB_MENU.find(m => m.cost === Math.min(4, cost));
    const list = [...(table[tier?.table] || [])];
    if (cost >= 4) list.push(...(table.region_specific || []));
    return list.map(plainSpend).filter(Boolean);
}

/** A name from the region file's own lists, e.g. "Gisela del Ferro, the Stiff". */
export function regionName(regionData, rand = Math.random) {
    const n = regionData?.names;
    if (!n) return null;
    const pick = arr => (Array.isArray(arr) && arr.length ? arr[Math.floor(rand() * arr.length)] : '');
    const firsts = [...(n.first_male || []), ...(n.first_female || []), ...(n.first || [])];
    const first = pick(firsts);
    if (!first) return null;
    return { name: [first, pick(n.surnames)].filter(Boolean).join(' '), epithet: pick(n.epithets) };
}
