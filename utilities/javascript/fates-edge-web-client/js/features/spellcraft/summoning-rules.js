/**
 * Summoning rules (SRD, Call, Bind and the Leash), kept pure for the UI and tests.
 *
 * - Call: 1 Action; the spirit manifests at Near.
 * - Bind: spend 1 Boon or mark 1 Fatigue.
 * - Leash capacity: the binder's Spirit + the spirit's Cap, in segments.
 * - Ticks: 1 per Harm level the spirit takes; 1 for a command against its
 *   nature; 1 for split focus; a ward's DV when it crosses a ward undispelled.
 * - Boon Finesse: once per round, 1 Boon clears 1 tick (not once the Leash is full).
 * - When the Leash fills, the spirit acts once according to its nature, then
 *   departs (or turns hostile); the bond is broken.
 */

import { hasTalent } from './path-requirements.js';
import { parseBestiary } from '../encounters/bestiary-schema.js';

export const BIND_COSTS = { boon: '1 Boon', fatigue: '1 Fatigue' };

export const LEASH_TICKS = [
    { id: 'harm', label: 'The spirit takes Harm', ticks: '1 per Harm level' },
    { id: 'nature', label: 'A command against its nature', ticks: '1' },
    { id: 'upkeep', label: 'Significant action', ticks: '1' },
    { id: 'focus', label: 'Split Focus per secondary Directed spirit (Spirit Link waives one total)', ticks: '1' },
    { id: 'ward', label: 'It crosses a ward without dispelling it', ticks: 'the ward’s DV' },
];

/** Leash capacity = binder's Spirit + spirit Cap (minimum 1). */
export function leashCapacity(spiritRating, tl) {
    return Math.max(1, (Number(spiritRating) || 1) + spiritCap(tl));
}

/** The roster class shown for a TL, for spirits that carry no class of their own. */
export function classForTl(tl) {
    return ['I', 'I', 'II', 'III'][Math.max(0, Math.min(3, Number(tl) || 1))];
}

/** Boon Finesse: returns the new Leash, or throws when it cannot be used. */
export function boonFinesse(leash, max, boons) {
    if ((Number(boons) || 0) < 1) throw new Error('Boon Finesse needs 1 Boon.');
    if (leash >= max) throw new Error('The Leash is already full: the spirit acts on its nature and departs.');
    if (leash <= 0) throw new Error('There is no tension on the Leash to clear.');
    return leash - 1;
}

/** Bestiary categories a summoner can Call and Bind: spirits and the things that answer like them. */
export const SUMMONABLE_CATEGORIES = new Set(['spirit', 'undead', 'demon', 'fey']);

/**
 * The summoner's roster from bestiary.json, each with an id. Only summonable
 * categories: it offered every creature, so a summoner could bind a bandit
 * or a wolf. Records without a category (older or hand-made packs) are kept,
 * since nothing says they aren't spirits.
 *
 * The file is a licensed envelope ({ schemaVersion, data: [...] }); this
 * used to read it as a name → details map, so the roster listed
 * "schemaVersion" and "data" as spirits.
 */
export function spiritsFromBestiary(payload) {
    return parseBestiary(payload)
        .filter(entry => !entry.category || SUMMONABLE_CATEGORIES.has(String(entry.category).toLowerCase()))
        .map(entry => ({
            ...entry,
            id: entry.id || entry.name.toLowerCase().replace(/[^a-z0-9]/g, '-'),
        }));
}

export const spiritCap = tl => Math.max(1, Math.ceil((Number(tl) || 1) / 2));

/** Harm a bound creature deals: its bestiary Harm, up to its Cap. Its Story Beat moves stay with the GM. */
export const boundHarm = (harm, tl) => Math.min(spiritCap(tl), Math.max(1, Number.parseInt(harm, 10) || 1));

export function summonerProfile(char) {
    const ranks = (char.talents || []).filter(t => hasTalent({ talents: [t] }, 'dual-pactwright')).length;
    const slots = Math.min(Number(char.spirit) || 1, 1 + (ranks || Number(hasTalent(char, 'dual-pactwright'))));
    return {
        slots: hasTalent(char, 'pact-whisperer') ? slots : 0,
        maxTL: hasTalent(char, 'greater-pactwright') ? 6 : 2,
        link: hasTalent(char, 'spirit-link') && slots > 1
    };
}

// Resolve the simultaneous surcharge before orders. Upkeep is paid as each spirit acts.
export function splitFocus(spirits, primary, waived, link) {
    const ids = new Set(spirits.map(s => s.id));
    if (ids.size !== spirits.length || !ids.has(primary)) throw new Error('Choose one primary among the Directed spirits.');
    if (waived && (!link || waived === primary || !ids.has(waived))) throw new Error('Spirit Link can spare one secondary spirit.');
    return spirits.map(s => {
        const tick = Number(s.id !== primary && s.id !== waived);
        const currentLeash = Number(s.currentLeash || 0) + tick;
        return { id: s.id, currentLeash, broken: currentLeash >= s.leashMax };
    });
}
