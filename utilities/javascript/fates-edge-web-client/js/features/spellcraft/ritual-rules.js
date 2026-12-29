/**
 * Rituals (Any Path) (SRD and Player's Guide), kept pure for the UI and tests.
 *
 * - One lasting change that suits the path. It takes at least an hour.
 * - DV by size: 3 (a person or a room), 4 (a household or a building),
 *   5 (a village or district, or a turning point), 6 from Tier IV.
 * - The price is named before the roll. It is paid on a Success or a Partial,
 *   never on a Miss, and marks 1, 2, 3 or 4 of the path's own cost.
 * - Each path rolls its own way. An Invoker shows the Symbol, for 1 less
 *   Obligation (minimum 1). A free caster marks nothing: something is used up,
 *   and Backlash applies as it does for any spell.
 * - Helpers can lower the DV by 1 each, 2 at most (GM Guide).
 * - Over Obligation Capacity, no Patron ritual can be performed.
 *
 * A witch's Full Ritual has its own threshold procedure, on the Witchcraft tab.
 */
import { hasTalent, canFreeCast } from './path-requirements.js';
import { castingOutcome } from './casting.js';
import { psionicsSkill, fatiguePenalty } from './psionics-rules.js';

export const RITUAL_SIZES = { 3: { marks: 1 }, 4: { marks: 2 }, 5: { marks: 3 }, 6: { marks: 4, tierFour: true } };

const ANY = ['body', 'wits', 'spirit', 'presence'];
export const RITUAL_PATHS = {
    'free-caster': { attributes: ['wits', 'spirit'], skill: 'arcana', cost: 'component' },
    runekeeper: { attributes: ['spirit', 'wits', 'presence', 'body'], skill: 'lore', cost: 'obligation' },
    invoker: { attributes: ['spirit', 'wits', 'presence', 'body'], skill: 'lore', cost: 'obligation' },
    cantor: { attributes: ['presence'], skill: 'performance', cost: 'corruption' },
    summoner: { attributes: ['presence'], skill: 'sway', cost: 'leash' },
    psion: { attributes: ['spirit', 'wits', 'presence', 'body'], skill: 'psionics', cost: 'strain' },
};

/** Patrons whose Symbols the character carries. */
export function symbolPatrons(char) {
    return [...new Set((char?.symbols || []).map(s => (typeof s === 'string' ? s : s?.patronId || s?.patron || s?.id)).filter(Boolean))];
}

/** The paths a character can perform a ritual by, their chosen path first. What counts is what they own. */
export function ritualPaths(char) {
    if (!char) return [];
    const owned = {
        'free-caster': canFreeCast(char),
        runekeeper: !!(char.patron || char.boundPatron) && hasTalent(char, 'familiar') && hasTalent(char, 'codex'),
        invoker: symbolPatrons(char).length > 0,
        cantor: hasTalent(char, 'cantors-path'),
        summoner: hasTalent(char, 'pact-whisperer'),
        psion: psionicsSkill(char) > 0,
    };
    return Object.keys(RITUAL_PATHS).filter(p => owned[p])
        .sort((a, b) => (b === char.magicPath) - (a === char.magicPath));
}

/** How much of the path's cost a ritual of this size marks. */
export function ritualMarks(size, path) {
    if (RITUAL_PATHS[path]?.cost === 'component') return 0;
    const marks = RITUAL_SIZES[size]?.marks || 1;
    return path === 'invoker' ? Math.max(1, marks - 1) : marks;
}

/** DV after helpers: 1 less each, 2 at most, never under 2. */
export function ritualDv(size, helpers = 0) {
    return Math.max(2, Number(size) - Math.max(0, Math.min(2, Number(helpers) || 0)));
}

/** { attribute, rating, skill, dice } for a path's ritual roll. */
export function ritualPool(char, path, attribute) {
    const def = RITUAL_PATHS[path];
    const key = def.attributes.includes(attribute) && ANY.includes(attribute) ? attribute : def.attributes[0];
    const penalty = path === 'psion' ? fatiguePenalty(char?.fatigue) : 0;
    const rating = Math.max(0, (Number(char?.[key]) || 1) - penalty);
    const skill = path === 'psion' ? psionicsSkill(char) : Number(char?.skills?.[def.skill]) || 0;
    return { attribute: key, rating, skill, dice: Math.max(1, rating + skill) };
}

/** What a roll means: whether the change happens, whether the price is paid, Boons, and a caster's Backlash. */
export function resolveRitual(result, dv, path) {
    const cast = castingOutcome(result, dv);
    const happens = cast.outcome !== 'miss';
    const backlash = path === 'free-caster' && (cast.consequences > 0 || cast.fallout) ? cast : null;
    return { outcome: cast.outcome, happens, flawed: cast.outcome === 'partial', paysPrice: happens, boons: cast.boons, backlash };
}
