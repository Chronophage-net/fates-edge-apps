/**
 * Story Beats, the GM's side of the dice (SRD "Complications & Timers").
 *
 *  - Each 1 rolled gives the GM 1 SB.
 *  - Spend menu: 1 minor pressure · 2 moderate setback · 3 serious trouble ·
 *    4+ scene-shaping turn.
 *  - No per-scene limit: the players' dice set the pace.
 *  - A session opens with 1 SB for each player, plus 1 for each unresolved
 *    starting Complication.
 *  - Unspent SB may carry into the next scene, at most 4.
 *
 * Region files carry a flavoured table for the same tiers (sb_spend_table).
 * Pure (no DOM).
 */
import { complicationBeats } from '../characters/creation-rules.js';

export const SB_MENU = [
    { cost: 1, key: 'minor', label: 'Minor pressure', text: 'Noise, a trace, tick a 4–6 segment timer +1, or worsen Position one step.', table: 'minor_complications' },
    { cost: 2, key: 'moderate', label: 'Moderate setback', text: 'Alarm raised, cover or advantage lost, a lesser foe appears, the party is split briefly.', table: 'moderate_setbacks' },
    { cost: 3, key: 'serious', label: 'Serious trouble', text: 'Reinforcements arrive, key gear breaks for now, a major twist shifts the scene.', table: 'serious_trouble' },
    { cost: 4, key: 'major', label: 'Scene-shaping turn', text: 'A trap springs, authority arrives, the place changes dramatically, a Patron sends an omen.', table: 'major_turns' },
];

export const SB_CARRY_MAX = 4;

/**
 * Spend SB from the bank. Returns { ok, bank, spent, reason }.
 * Refuses only when the bank is short.
 */
export function spendBeats({ bank = 0, spent = 0 } = {}, cost = 1) {
    const n = Math.max(1, Math.trunc(Number(cost) || 1));
    if (n > bank) return { ok: false, bank, spent, reason: 'bank' };
    return { ok: true, bank: bank - n, spent: spent + n };
}

/**
 * A new session: 1 SB for each player, plus their unresolved starting Complications.
 * It replaces whatever was left. If the session opens on a fight scaled to the party,
 * the GM uses that fight's Opening SB in place of the 1 for each player.
 */
export function openingSessionBeats(characters = []) {
    return (characters || []).reduce((sum, c) => sum + 1 + complicationBeats(c), 0);
}

/**
 * End of scene: keep at most 4 unspent SB; the scene's spending resets. Then the
 * next scene opens, and each unresolved starting Complication adds 1.
 */
export function endSceneBeats(bank = 0, characters = []) {
    const kept = Math.min(Math.max(0, Number(bank) || 0), SB_CARRY_MAX);
    const added = (characters || []).reduce((sum, c) => sum + complicationBeats(c), 0);
    return { bank: kept + added, spent: 0, kept, added, dropped: Math.max(0, (Number(bank) || 0) - kept) };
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
