/**
 * Scaling a Fight to the Party (SRD, Encounters).
 *
 * Fights are written for four players. For any other number, once, before the
 * fight starts: tough foes (TL 4+) get 2 Resilience per player, one minor foe
 * (TL 1-3) joins or leaves for each player away from four, and the GM opens
 * with 2 Story Beats for each player past three.
 *
 * An encounter stays stored as written. The fit is worked out for previews and
 * applied when the tracker first opens, so changing the party size never
 * scales the same fight twice.
 */

import { isCombatType, DEFAULT_OBJECTIVE_TYPE } from '@core/objective-types.js';

export const WRITTEN_FOR = 4;

export const clampPlayers = n => Math.max(1, Math.min(12, Math.trunc(Number(n)) || WRITTEN_FOR));

export const openingStoryBeats = players => 2 * Math.max(0, clampPlayers(players) - 3);

/** Does this encounter use the rule? Older saves have no setting and stay as they were. */
export const fitsParty = encounter => !!encounter?.scaleToParty && isCombatType(encounter.type || DEFAULT_OBJECTIVE_TYPE);

const isFoe = f => f.type !== 'obstacle' && !f.puzzle;
const isTough = f => isFoe(f) && Number(f.tl) > 3;
const isMinor = f => isFoe(f) && Number(f.tl) >= 1 && Number(f.tl) <= 3;
const kind = f => String(f.name || '').replace(/\s+\d+$/, '');

/** A tough foe's Resilience for this party: 2 per player when 8 is printed, and in proportion otherwise. */
export const fitResilience = (printed, players) => Math.max(1, Math.round(printed * clampPlayers(players) / WRITTEN_FOR));

/** Refit one fresh tracker entry. Minor foes and puzzles come back as they are. */
export function fitFoe(foe, players) {
    if (!isTough(foe) || !foe.resilienceMax) return foe;
    const pool = fitResilience(foe.resilienceMax, players);
    return { ...foe, resilience: pool, resilienceMax: pool, ...(foe.maxHarm === undefined ? {} : { maxHarm: pool }) };
}

/**
 * Fit a list of fresh tracker entries to the party. `copy` makes the extra
 * minor foe from an existing one; the tracker uses it to give each its own id.
 */
export function fitFoes(foes, players, copy = f => ({ ...f })) {
    const out = foes.map(f => fitFoe(f, players));
    for (let left = clampPlayers(players) - WRITTEN_FOR; left !== 0; left -= Math.sign(left)) {
        const groups = new Map();
        for (const f of out.filter(isMinor)) groups.set(kind(f), [...(groups.get(kind(f)) || []), f]);
        const most = [...groups.values()].sort((a, b) => b.length - a.length)[0];
        if (!most) break;
        const last = most[most.length - 1];
        if (left < 0) {
            if (out.filter(f => f.type !== 'obstacle').length < 2) break; // always leave a foe
            out.splice(out.indexOf(last), 1);
        } else {
            const numbers = most.map(f => Number(/\s(\d+)$/.exec(f.name)?.[1]) || 1);
            out.splice(out.indexOf(last) + 1, 0, { ...copy(last), name: `${kind(last)} ${Math.max(most.length, ...numbers) + 1}` });
        }
    }
    return out;
}

/** What the fit changes, for a preview: tough foes' Resilience, minor foes' numbers, opening Story Beats. */
export function fitSummary(foes, players) {
    const after = fitFoes(foes, players);
    const count = (list, name) => list.filter(f => isMinor(f) && kind(f) === name).length;
    const tough = new Map();
    for (const f of foes.filter(isTough)) if (f.resilienceMax) tough.set(kind(f), { name: kind(f), was: f.resilienceMax, is: fitResilience(f.resilienceMax, players), phases: f.phases || 1 });
    return {
        players: clampPlayers(players),
        tough: [...tough.values()].filter(t => t.was !== t.is),
        minor: [...new Set(foes.filter(isMinor).map(kind))].map(name => ({ name, was: count(foes, name), is: count(after, name) })).filter(m => m.was !== m.is),
        foes: after,
        openingBeats: openingStoryBeats(players),
    };
}
