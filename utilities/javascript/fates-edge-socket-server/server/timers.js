/**
 * Fate's Edge - Server-side Ad-Hoc Timer module.
 *
 * Deliberately SEPARATE from server/adventure.js and its scene/encounter
 * management. adventure.js owns pre-authored, adventure-module-scripted
 * timers (scene.timers[], module.campaignTimers[]) -- their existence,
 * segment counts, and descriptions come from the loaded adventure
 * module's authored content, and adventure.js only ever TICKS them
 * (POST /api/rooms/:code/adventure/timer). This module owns AD-HOC
 * timers instead: the kind a GM/AI improvises mid-session ("Guard
 * Patrol", "Village Unrest") that aren't part of any authored adventure.
 *
 * Ad-hoc timers live in their own room.data.timers bucket, completely
 * independent of room.data.adventure -- they exist and tick the same way
 * whether or not an adventure module is loaded, and adventure.js's
 * resetAdventure()/loadAdventureModule()/loadAdventureContent() never
 * touch them (nor does this file ever touch room.data.adventure). This
 * keeps "ad-hoc timer management" and "authored adventure management" as
 * two genuinely separate concerns rather than one bolted onto the other.
 *
 * One store for the whole table: the GM's VTT timers land here too, tagged
 * source 'table' (see setTableTimers() and server/state-sync.js), next to
 * those the AI GM and the REST API make (source 'api') and those made over
 * the socket by the Adventure Manager (source 'socket'). Every timer has an
 * id and a kind; ticks accept an id or a name.
 *
 * Timer Load (SRD, Core Principles): "Keep no more than three timers active
 * in the shared play space at a time. This is a usability guideline, not a
 * rules cap. Between scenes or encounters, swap which timers are active;
 * keep unresolved timers in your notes and bring them back when relevant.
 * Do not advance an inactive timer unless an established event calls for
 * it." So a fourth running timer SHELVES the least pressing of the others
 * (active: false); nothing is merged or lost, and shelveTimer() /
 * activateTimer() swap them by hand. This replaced a merge-on-overflow
 * rule ported from the bot, which folded the overflow into one
 * "Merged: ..." timer and threw the originals away.
 */

const MAX_ACTIVE_TIMERS = 3;
const MAX_LOG_ENTRIES = 100;

/** Ensure room.data.timers exists, and return it. */
function ensureTimerState(room) {
    if (!room.data) room.data = {};
    if (!room.data.timers) {
        room.data.timers = { list: [], log: [], updatedAt: null };
    }
    return room.data.timers;
}

function appendLog(state, entry) {
    state.log.push({ timestamp: Date.now(), ...entry });
    if (state.log.length > MAX_LOG_ENTRIES) {
        state.log = state.log.slice(-MAX_LOG_ENTRIES);
    }
}

/** `ref` accepts a name string, a timer id, or a numeric list index. */
function findTimer(state, ref) {
    // A missing ref is a malformed request, not a timer that wasn't found
    // (which read 'Timer "undefined" not found').
    if (ref === undefined || ref === null || ref === '') throw new Error('ref (or name) is required');
    if (typeof ref === 'number') return state.list[ref] || null;
    return state.list.find(t => t.id === ref) || state.list.find(t => t.name === ref) || null;
}

const isActive = t => t.active !== false;
const isRunning = t => isActive(t) && (t.current || 0) < t.segments;

/**
 * Keep the Timer Load: while more than MAX_ACTIVE_TIMERS are running, shelve
 * the least pressing (least filled, then oldest) of them -- never `keep`,
 * the timer just created or brought back. Returns the shelved timers.
 */
function keepTimerLoad(state, keep = null) {
    const shelved = [];
    let running = state.list.filter(isRunning);
    while (running.length > MAX_ACTIVE_TIMERS) {
        const candidates = running.filter(t => t !== keep);
        if (!candidates.length) break;
        candidates.sort((a, b) => ((a.current || 0) / a.segments) - ((b.current || 0) / b.segments) || (a.createdAt || 0) - (b.createdAt || 0));
        const t = candidates[0];
        t.active = false;
        shelved.push(t);
        appendLog(state, { type: 'shelved', message: `Timer "${t.name}" shelved: more than ${MAX_ACTIVE_TIMERS} running (it keeps its ${t.current || 0}/${t.segments})` });
        running = state.list.filter(isRunning);
    }
    return shelved;
}

/**
 * Create (or re-arm, if a timer of the same name already exists) an
 * ad-hoc timer. Enforces the 3-active-timer cap on creation of a
 * genuinely new timer.
 */
const TIMER_KINDS = new Set(['progress', 'threat', 'contest', 'clock']);
let idSeq = 0;
const newId = () => `adhoc_${Date.now().toString(36)}${(idSeq++).toString(36)}`;

function createTimer(room, { name, segments, description = '', kind = 'threat', source = 'api' } = {}) {
    if (!name) throw new Error('name is required');
    segments = Number(segments);
    if (!Number.isFinite(segments) || segments <= 0) throw new Error('segments must be a positive number');

    const state = ensureTimerState(room);
    let timer = findTimer(state, name);
    if (timer) {
        timer.segments = segments;
        timer.current = 0;
        timer.active = true;
        timer.description = description || timer.description;
    } else {
        timer = {
            id: newId(), name, segments, current: 0, description, active: true,
            kind: TIMER_KINDS.has(kind) ? kind : 'threat', source, createdAt: Date.now(),
        };
        state.list.push(timer);
    }
    const shelved = keepTimerLoad(state, timer);

    appendLog(state, { type: 'created', message: `Timer "${name}" created (${segments} segments)` });
    state.updatedAt = Date.now();
    room.lastActivity = Date.now();
    const result = getPublicState(room);
    if (shelved.length) result.shelvedTimers = shelved.map(t => ({ ...t }));
    return result;
}

/** Take a timer out of play without losing it (SRD Timer Load). */
function shelveTimer(room, ref) {
    const state = ensureTimerState(room);
    const timer = findTimer(state, ref);
    if (!timer) throw new Error(`Timer "${ref}" not found`);
    timer.active = false;
    appendLog(state, { type: 'shelved', message: `Timer "${timer.name}" shelved at ${timer.current || 0}/${timer.segments}` });
    state.updatedAt = Date.now();
    room.lastActivity = Date.now();
    return getPublicState(room);
}

/**
 * Bring a shelved timer back into play, at the progress it had. If that
 * puts more than three running, the least pressing other one is shelved.
 */
function activateTimer(room, ref) {
    const state = ensureTimerState(room);
    const timer = findTimer(state, ref);
    if (!timer) throw new Error(`Timer "${ref}" not found`);
    timer.active = true;
    const shelved = keepTimerLoad(state, timer);
    appendLog(state, { type: 'activated', message: `Timer "${timer.name}" back in play at ${timer.current || 0}/${timer.segments}` });
    state.updatedAt = Date.now();
    room.lastActivity = Date.now();
    const result = getPublicState(room);
    if (shelved.length) result.shelvedTimers = shelved.map(t => ({ ...t }));
    return result;
}

/**
 * Tick a timer by `amount` (default +1, can be negative), clamped to
 * [0, segments]. `ref` accepts a name string (the common case) or a
 * numeric list index; `name` is accepted as an alias for `ref`.
 */
function tickTimer(room, { ref, name, amount = 1 } = {}) {
    const timerRef = ref !== undefined ? ref : name;
    if (timerRef === undefined || timerRef === null || timerRef === '') {
        throw new Error('ref (or name) is required');
    }
    const state = ensureTimerState(room);
    const timer = findTimer(state, timerRef);
    if (!timer) throw new Error(`Timer "${timerRef}" not found`);

    timer.current = Math.max(0, Math.min(timer.segments, (timer.current || 0) + Number(amount)));
    const isFull = timer.current >= timer.segments;

    appendLog(state, { type: 'tick', message: `${timer.name}: ${timer.current}/${timer.segments}${isFull ? ' (FULL)' : ''}` });
    state.updatedAt = Date.now();
    room.lastActivity = Date.now();

    const result = getPublicState(room);
    result.tickedTimer = { ...timer, full: isFull };
    return result;
}

/** Remove a timer outright (no fill event) -- e.g. a GM abandoning a threat that no longer applies. */
function removeTimer(room, ref) {
    const state = ensureTimerState(room);
    const timer = findTimer(state, ref);
    if (!timer) throw new Error(`Timer "${ref}" not found`);

    state.list = state.list.filter(t => t !== timer);
    appendLog(state, { type: 'removed', message: `Timer "${timer.name}" removed` });
    state.updatedAt = Date.now();
    room.lastActivity = Date.now();
    return getPublicState(room);
}

/** Resolve a (typically filled) timer: remove it and hand back its data for narration -- mirrors the old bot-local resolveTimer(). */
function resolveTimer(room, ref) {
    const state = ensureTimerState(room);
    const timer = findTimer(state, ref);
    if (!timer) throw new Error(`Timer "${ref}" not found`);

    state.list = state.list.filter(t => t !== timer);
    appendLog(state, { type: 'resolved', message: `Timer "${timer.name}" resolved` });
    state.updatedAt = Date.now();
    room.lastActivity = Date.now();

    const result = getPublicState(room);
    result.resolvedTimer = timer;
    return result;
}

/** The full set of active ad-hoc timers plus a recent log slice -- safe to send on every broadcast. */
function getPublicState(room) {
    const state = ensureTimerState(room);
    return {
        timers: state.list.map(t => ({ ...t, active: t.active !== false, full: t.current >= t.segments })),
        log: state.log.slice(-20),
        updatedAt: state.updatedAt,
    };
}

/**
 * The GM's table timers (from the VTT) live in the same list as the timers
 * the AI GM and the REST API create, tagged source 'table'. A GM sync
 * replaces only the table's own timers: an AI GM clock is never dropped
 * because the GM's screen didn't list it. A table timer with the same name
 * as an existing one takes its place.
 * `list` must already be cleaned (see state-sync.js's cleanTableTimers).
 */
function setTableTimers(room, list = []) {
    const state = ensureTimerState(room);
    const names = new Set(list.map(t => t.name));
    const before = new Map(state.list.map(t => [t.name, t]));
    const kept = state.list.filter(t => t.source !== 'table' && !names.has(t.name));
    state.list = [
        ...kept,
        ...list.map(t => ({
            ...t, description: t.consequence || '', source: 'table',
            createdAt: before.get(t.name)?.createdAt || Date.now(),
        })),
    ];
    state.updatedAt = Date.now();
    room.lastActivity = Date.now();
    return state.list;
}

/** Every room timer in the shape the VTT table shows. */
function tableView(room) {
    const state = room?.data?.timers;
    if (!state || !Array.isArray(state.list)) return [];
    return state.list.map(t => ({
        id: t.id || `adhoc:${t.name}`,
        name: t.name,
        kind: TIMER_KINDS.has(t.kind) ? t.kind : 'threat',
        segments: t.segments,
        current: t.current || 0,
        consequence: t.consequence || t.description || '',
        source: t.source || 'api',
        active: t.active !== false,
    }));
}

/**
 * Apply deck-draw consequences to ad-hoc timers: an Ace ticks one random
 * ad-hoc timer, a Crown Spread ticks all of them. Ported from the bot's
 * former local applyDeckDrawToTimers() for parity -- not yet wired into
 * any deck-draw route (it wasn't wired into any draw path bot-side
 * either), available for a caller that wants to opt in.
 */
function applyDeckDrawToTimers(room, drawResult) {
    const state = ensureTimerState(room);
    const ticked = [];
    // SRD: don't advance an inactive (shelved) timer unless an established event calls for it.
    const inPlay = state.list.filter(isActive);
    if (inPlay.length === 0) return ticked;

    const isAce = !!drawResult?.cards?.some(c => c.rank === 'A');
    const isCrown = drawResult?.type === 'crown';

    if (isCrown) {
        for (const timer of inPlay) {
            timer.current = Math.min(timer.segments, timer.current + 1);
            ticked.push({ name: timer.name, current: timer.current, segments: timer.segments });
        }
    } else if (isAce) {
        const idx = Math.floor(Math.random() * inPlay.length);
        const timer = inPlay[idx];
        timer.current = Math.min(timer.segments, timer.current + 1);
        ticked.push({ name: timer.name, current: timer.current, segments: timer.segments });
    }

    if (ticked.length > 0) {
        appendLog(state, { type: 'deck-tick', message: `Deck draw ticked: ${ticked.map(t => t.name).join(', ')}` });
        state.updatedAt = Date.now();
        room.lastActivity = Date.now();
    }
    return ticked;
}

module.exports = {
    MAX_ACTIVE_TIMERS,
    ensureTimerState,
    createTimer,
    tickTimer,
    removeTimer,
    resolveTimer,
    getPublicState,
    applyDeckDrawToTimers,
    setTableTimers,
    tableView,
    shelveTimer,
    activateTimer,
};
