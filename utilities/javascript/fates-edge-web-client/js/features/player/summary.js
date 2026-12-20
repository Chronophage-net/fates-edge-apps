/**
 * Player view summary: what one player needs at the table, from app state.
 * Pure (no DOM, no i18n), so it can be tested. The view in ./index.js
 * turns these into words.
 */

const n = v => Number(v) || 0;

/** Harm 0–3; 3 means the character cannot act (see roller.js). */
export const HARM_MAX = 3;

/** Attribute key each skill rolls with — the same pairing as roller.js's ALL_SKILLS. */
export const SKILL_ATTR = {
    melee: 'body', ranged: 'wits', athletics: 'body', stealth: 'wits',
    endurance: 'body', craft: 'wits', sway: 'presence', deception: 'presence',
    performance: 'presence', insight: 'wits', lore: 'wits', arcana: 'wits',
};

/** Harm, Fatigue, Boons, and the one track the character's magic path keeps. */
export function characterTracks(c = {}) {
    const harm = Math.min(HARM_MAX, Math.max(0, n(c.harm)));
    const tracks = [
        { key: 'harm', value: harm, max: HARM_MAX, bad: harm >= HARM_MAX },
        { key: 'fatigue', value: n(c.fatigue), max: Math.max(1, n(c.fatigueMax) || n(c.body) || 1) },
        { key: 'boons', value: n(c.boons), max: 5 },
    ];
    const path = c.magicPath || 'none';
    const pathTrack = {
        runekeeper: ['obligation', Math.max(1, n(c.obligationCapacity) || n(c.spirit) + n(c.presence))],
        invoker: ['obligation', Math.max(1, n(c.obligationCapacity) || n(c.spirit) + n(c.presence))],
        cantor: ['corruption', Math.max(1, n(c.corruptionMax))],
        summoner: ['leash', Math.max(1, n(c.leashCapacity) || n(c.leashMax) || 4)],
        psion: ['mentalStrain', Math.max(1, n(c.mentalStrainMax) || n(c.spirit) || 1)],
    }[path];
    if (pathTrack) tracks.push({ key: pathTrack[0], value: n(c[pathTrack[0]]), max: pathTrack[1] });
    for (const t of tracks) t.full = t.value >= t.max;
    return tracks;
}

/** Can this character roll at all? Harm 3 takes them out of the action. */
export function canAct(c = {}) {
    return n(c.harm) < HARM_MAX;
}

/** One row per skill: its attribute and the dice it would roll (attribute + skill), best first. */
export function skillRows(c = {}) {
    const skills = c.skills || {};
    return Object.entries(SKILL_ATTR)
        .map(([key, attr]) => {
            const rating = n(skills[key]);
            const attrValue = Math.max(1, n(c[attr]) || 1);
            return { key, attr, rating, attrValue, pool: attrValue + rating };
        })
        .sort((a, b) => b.rating - a.rating || b.pool - a.pool || a.key.localeCompare(b.key));
}

const names = list => (Array.isArray(list) ? list : [])
    .map(x => (typeof x === 'string' ? x : x?.name || x?.title || ''))
    .map(s => String(s).trim())
    .filter(Boolean);

/**
 * What the character can call on: talents, then whatever their path keeps
 * (rites, spells, songs, gifts, arts, bound spirits). Empty groups dropped.
 */
export function abilityGroups(c = {}) {
    return [
        ['talents', names(c.talents)],
        ['rites', names(c.rites)],
        ['spells', names(c.spellbook)],
        ['repertoire', names(c.repertoire)],
        ['hedgeGifts', names(c.hedgeGifts)],
        ['psionicArts', names(c.psionicArts)],
        ['boundSpirits', names(c.boundSpirits)],
    ].filter(([, items]) => items.length).map(([key, items]) => ({ key, items }));
}

/** The character's Complications, as names. */
export function complications(c = {}) {
    return names(c.complications);
}

/**
 * The scene as the table sees it: the GM's scene tags and the clocks in
 * play (Timers are open to the whole table; campaign clocks and shelved or
 * full ones are left out, as on the Dashboard).
 */
export function sceneSummary(state = {}) {
    const tags = (state.campaign?.state?.sceneTags || []).map(String).filter(Boolean);
    const clocks = (state.timers || [])
        .filter(t => t && t.active !== false && t.scope !== 'campaign' && n(t.current) < Math.max(1, n(t.segments)))
        .map(t => ({ id: t.id, name: t.name || '', kind: t.kind || 'clock', current: n(t.current), segments: Math.max(1, n(t.segments)) }))
        .sort((a, b) => b.current / b.segments - a.current / a.segments);
    return { tags, clocks };
}

/** The last few rolls at this table, newest first. */
export function recentRolls(state = {}, limit = 5) {
    return (state.diceHistory || []).slice(0, limit).map(r => ({
        who: r.characterName || '',
        outcome: r.outcome || '',
        successes: n(r.successes),
        dv: n(r.dv),
        skill: r.skillName || '',
        // addDiceRoll stamps an ISO string; the character roller a number.
        at: typeof r.timestamp === 'number' ? r.timestamp : (Date.parse(r.timestamp) || 0),
    }));
}
