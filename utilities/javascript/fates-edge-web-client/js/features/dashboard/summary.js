/**
 * Dashboard summary: what the table needs to know right now, computed from
 * app state. Pure (no DOM), so it can be tested.
 */
import { maxBoonsForXp, getTierFromXp } from '@core/tiers.js';
import { followerLimitCheck } from '../characters/creation-rules.js';
import { TIMER_LOAD } from '../timers/rules.js';

const n = v => Number(v) || 0;

const running = t => t && t.active !== false && n(t.current) < Math.max(1, n(t.segments));

/** Campaign clocks still running (they tick between sessions, not in a scene). */
export function campaignClocks(timers = []) {
    return timers.filter(t => running(t) && t.scope === 'campaign');
}

/** Scene clocks in play: not shelved, not yet full, not campaign clocks; the closest to filling first. */
export function clocksInPlay(timers = []) {
    return timers
        .filter(t => running(t) && t.scope !== 'campaign')
        .sort((a, b) => (n(b.current) / Math.max(1, n(b.segments))) - (n(a.current) / Math.max(1, n(a.segments))));
}

/** Encounters worth showing: running ones first, then drafts; archived and resolved left out. */
export function encountersInPlay(encounters = []) {
    const rank = e => (e.trackerSession ? 0 : (e.status || 'draft') === 'active' ? 1 : 2);
    return encounters
        .filter(e => e && !e.archived && e.status !== 'resolved')
        .sort((a, b) => rank(a) - rank(b) || n(b.created) - n(a.created));
}

/** Total Obligation per character across all patrons, against Spirit + Presence. */
export function obligationRows(state = {}) {
    const ledger = state.patrons?.obligation || {};
    return (state.characters || []).map(c => {
        const total = Object.values(ledger[c.id] || {}).reduce((s, v) => s + n(v), 0) || n(c.obligation);
        const capacity = n(c.spirit || 1) + n(c.presence || 1);
        return { id: c.id, name: c.name, total, capacity, over: total > capacity };
    }).filter(r => r.total > 0);
}

/** Followers from Factions plus each character's own. */
export function allFollowers(state = {}) {
    const fromFactions = (state.factions?.followers || []).map(f => ({ ...f, owner: '' }));
    const fromParty = (state.characters || []).flatMap(c => (c.followers || []).map(f => ({ ...f, owner: c.name })));
    return [...fromParty, ...fromFactions];
}

/**
 * Things to deal with, most urgent first.
 * @returns {{level:'danger'|'warn'|'info', text:string, action?:string, id?:string}[]}
 */
export function attentionItems(state = {}) {
    const items = [];
    for (const c of state.characters || []) {
        const harm = n(c.harm), fatigue = n(c.fatigue), fmax = Math.max(1, n(c.fatigueMax || c.body || 1));
        if (harm >= 3) items.push({ level: 'danger', key: 'harm3', name: c.name, action: 'open-character', id: c.id });
        else if (harm === 2) items.push({ level: 'warn', key: 'harm2', name: c.name, action: 'open-character', id: c.id });
        if (fatigue >= fmax) items.push({ level: 'warn', key: 'fatigueFull', name: c.name, action: 'open-character', id: c.id });
        if (n(c.boons) > Math.min(2, maxBoonsForXp(n(c.totalXp) || 32))) items.push({ level: 'info', key: 'boonsOverScene', name: c.name, value: n(c.boons) });
        const kept = followerLimitCheck(c.followers || [], getTierFromXp(n(c.totalXp) || 32));
        if (kept.over) items.push({ level: 'warn', key: 'followersOver', name: c.name, value: kept.counted, cap: kept.limit, action: 'open-character', id: c.id });
    }
    for (const row of obligationRows(state)) if (row.over) items.push({ level: 'warn', key: 'obligationOver', name: row.name, value: row.total, cap: row.capacity, action: 'open-character', id: row.id });
    const clocks = clocksInPlay(state.timers || []);
    for (const t of [...clocks, ...campaignClocks(state.timers || [])]) {
        const left = Math.max(1, n(t.segments)) - n(t.current);
        if (left <= 1) items.push({ level: t.kind === 'progress' ? 'info' : 'danger', key: t.kind === 'progress' ? 'clockNearDone' : 'clockNearFull', name: t.name, value: left, action: 'open-timers' });
    }
    if (clocks.length > TIMER_LOAD) items.push({ level: 'info', key: 'tooManyClocks', value: clocks.length, cap: TIMER_LOAD, action: 'open-timers' });
    for (const e of encountersInPlay(state.encounters || [])) if (e.trackerSession) items.push({ level: 'info', key: 'encounterRunning', name: e.title || 'Encounter', value: n(e.trackerSession.round), action: 'resume-encounter', id: e.id });
    const order = { danger: 0, warn: 1, info: 2 };
    return items.sort((a, b) => order[a.level] - order[b.level]);
}
