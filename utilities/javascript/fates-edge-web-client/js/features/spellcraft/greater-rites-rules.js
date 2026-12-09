/**
 * Greater Rites (The Gray Wanderer's Grimoire), kept pure for the UI and tests.
 *
 * A Greater Rite moves in stages. Each stage has Tasks, which the circle's
 * Hands perform, and a Working roll, which the Celebrant makes. Its Unraveling
 * timer (8 segments) advances on:
 *   - a Task Partial that names no cost (1), and a Task Miss (1, retried);
 *   - a Working Partial when the GM takes the segment (1), a Working Miss (2);
 *   - a Story Beat, at most 1 per stage;
 *   - an interruption that lands (2; the stage restarts from its Tasks);
 *   - an interval that runs past its listed length (1);
 *   - beginning the Culmination outside the Hour (2);
 *   - the first time the second Patron of the Concord pair lends (1).
 * Each Anchor may, once per stage, mark 1 Fatigue to stop 1 segment.
 * When the timer fills, the rite completes at once, wrong.
 *
 * Lending a Resonance: once per rite per member, to one Working roll, +2 dice
 * outside the teamwork cap (+1 for a Patron the rite does not list), for 2
 * Obligation (3 in the Culmination). Both Concord Patrons lent: completes in
 * Concord.
 *
 * The procedure numbers come from data/greater_rites.json (exported from the
 * Grimoire); DEFAULT_PROCEDURE is the same table, for a custom rite or a
 * client whose data file holds no rites.
 */

export const DEFAULT_PROCEDURE = Object.freeze({
    unraveling: 8,
    maxCircle: 8,
    partialAdvance: 1,
    missAdvance: 2,
    taskMissAdvance: 1,
    interruptionAdvance: 2,
    overlongIntervalAdvance: 1,
    storyBeatCapPerStage: 1,
    anchorStopsPerStage: 1,
    anchorFatigue: 1,
    lendDice: 2,
    lendObligation: 2,
    lendObligationCulmination: 3,
    unlistedLendDice: 1,
    concordSecondLendAdvance: 1,
    outsideHourAdvance: 2,
    closeEarlyFatigue: 2,
    closeEarlyEchoStart: 2,
    liturgyMissStart: 2,
});

export const POSITIONS = ['desperate', 'controlled', 'dominant'];

const OUTCOMES = new Set(['success', 'partial', 'miss']);

function clone(state) {
    return JSON.parse(JSON.stringify(state));
}

function key(name) {
    return String(name || '').toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]/g, '');
}

function freshStage() {
    return { anchorStopsUsed: 0, storyBeats: 0, rolls: 0, culminationBegun: false };
}

/**
 * A custom rite (the Grimoire's "Making Your Own"): three to five stages, the
 * last one the Culmination, Working DVs on the 2-5 ladder.
 */
export function customRite({ name = 'Custom rite', dvs = [3, 4, 4, 5], circleMin = 3, resonances = [], concord = [] } = {}) {
    const stages = dvs.map((dv, i) => ({
        number: i + 1,
        title: i === dvs.length - 1 ? 'Culmination' : `Stage ${i + 1}`,
        culmination: i === dvs.length - 1,
        working: { roll: '', dv: Math.min(5, Math.max(2, Number(dv) || 3)) },
    }));
    return { id: 'custom', name, circleMin, resonances, concord: concord.slice(0, 2), unraveling: 8, stages };
}

/**
 * Begin a rite.
 * opts.anchors       Anchors standing in the circle (each stops 1 segment a stage)
 * opts.inHour        whether the Culmination will fall in the rite's Hour
 * opts.liturgyMiss   the Celebrant learned the Liturgy wrong (starts 2 higher)
 * opts.echoOfClosing a rite closed early here before (starts at 2)
 * opts.echoOfRite    a completed rite of this kind left its Echo here
 *                    (the first stage is already complete)
 */
export function beginRite(rite, opts = {}, procedure = DEFAULT_PROCEDURE) {
    const p = { ...DEFAULT_PROCEDURE, ...procedure };
    let start = 0;
    if (opts.liturgyMiss) start += p.liturgyMissStart;
    if (opts.echoOfClosing) start = Math.max(start, p.closeEarlyEchoStart);
    const state = {
        riteId: rite.id,
        name: rite.name,
        stages: rite.stages.map(s => ({ number: s.number, title: s.title, culmination: !!s.culmination, working: s.working })),
        resonances: rite.resonances || [],
        concord: (rite.concord || []).slice(0, 2),
        max: rite.unraveling || p.unraveling,
        unraveling: 0,
        anchors: Math.max(0, Math.min(p.maxCircle, Number(opts.anchors) || 0)),
        inHour: opts.inHour !== false,
        stageIndex: 0,
        stage: freshStage(),
        lends: [],
        concordStrained: false,
        status: 'active',
        procedure: p,
        log: [],
    };
    if (opts.echoOfRite && state.stages.length > 1) {
        state.stageIndex = 1;
        state.log.push(`${state.stages[0].title}: already complete (the site keeps the Echo of an earlier rite).`);
    }
    return start ? advance(state, start, { reason: opts.liturgyMiss ? 'Liturgy learned wrong' : 'Echo of a closed attempt', anchors: 0 }) : state;
}

export function currentStage(state) {
    return state.stages[state.stageIndex] || null;
}

export function anchorStopsLeft(state) {
    return Math.max(0, state.anchors * state.procedure.anchorStopsPerStage - state.stage.anchorStopsUsed);
}

/**
 * Advance the Unraveling n segments. opts.anchors Anchors (each once per
 * stage, 1 Fatigue) stop that many of them. Fills -> the rite unravels.
 */
export function advance(state, n, { reason = '', anchors = 0 } = {}) {
    const s = clone(state);
    if (s.status !== 'active' || n <= 0) return s;
    const stops = Math.min(n, Math.max(0, anchors), anchorStopsLeft(s));
    s.stage.anchorStopsUsed += stops;
    const net = n - stops;
    s.unraveling = Math.min(s.max, s.unraveling + net);
    let line = `Unraveling +${n}${reason ? ` (${reason})` : ''}`;
    if (stops) line += `; ${stops} stopped by Anchor${stops > 1 ? 's' : ''} (${stops * s.procedure.anchorFatigue} Fatigue)`;
    s.log.push(`${line} → ${s.unraveling}/${s.max}.`);
    if (s.unraveling >= s.max) {
        s.status = 'unraveled';
        s.log.push('The Unraveling is full: the rite completes at once, wrong. Read its If It Unravels entry.');
    }
    return s;
}

/** A Task's outcome. A Partial costs 1 segment unless the Task names its own cost. */
export function resolveTask(state, outcome, { namedCost = false, anchors = 0 } = {}) {
    if (!OUTCOMES.has(outcome)) throw new Error(`unknown outcome: ${outcome}`);
    if (outcome === 'success') {
        const s = clone(state);
        s.log.push('Task done.');
        return s;
    }
    if (outcome === 'partial') {
        if (namedCost) {
            const s = clone(state);
            s.log.push('Task done at the cost it names.');
            return s;
        }
        return advance(state, state.procedure.partialAdvance, { reason: 'Task Partial', anchors });
    }
    return advance(state, state.procedure.taskMissAdvance, { reason: 'Task Miss; try again another way', anchors });
}

/**
 * The Celebrant's Working. On a Partial the GM chooses 'unraveling' (1
 * segment) or 'cost' (the stage's listed Partial cost).
 */
export function resolveWorking(state, outcome, { gmChoice = 'unraveling', anchors = 0 } = {}) {
    if (!OUTCOMES.has(outcome)) throw new Error(`unknown outcome: ${outcome}`);
    if (state.status !== 'active') return clone(state);
    const stage = currentStage(state);
    if (stage.culmination && !state.stage.culminationBegun) {
        // A Culmination Working always begins the Culmination (and pays for
        // missing the Hour) first; Anchors spent there are not spent twice.
        const used = state.stage.anchorStopsUsed;
        state = beginCulmination(state, { anchors });
        anchors = Math.max(0, anchors - (state.stage.anchorStopsUsed - used));
        if (state.status !== 'active') return state;
    }
    if (outcome === 'miss') {
        const s = advance(state, state.procedure.missAdvance, { reason: 'Working Miss', anchors });
        s.stage.rolls += 1;
        if (s.status === 'active') s.log.push('The stage does not complete. One Task of the GM\'s choice must be done again.');
        return s;
    }
    let s = clone(state);
    if (outcome === 'partial') {
        if (gmChoice === 'cost') s.log.push(`${stage.title}: the stage's Partial cost is paid.`);
        else s = advance(s, s.procedure.partialAdvance, { reason: 'Working Partial', anchors });
        if (s.status !== 'active') return s;
    }
    s.log.push(`${stage.title}: complete.`);
    if (stage.culmination) {
        s.status = 'complete';
        s.inConcord = isConcord(s);
        s.log.push(s.inConcord ? 'The rite completes in Concord. Someone pays its Toll.' : 'The rite completes. Someone pays its Toll.');
        return s;
    }
    s.stageIndex += 1;
    s.stage = freshStage();
    return s;
}

/** A Story Beat spent on the Unraveling; only one per stage may be. */
export function spendStoryBeat(state, { anchors = 0 } = {}) {
    if (state.stage.storyBeats >= state.procedure.storyBeatCapPerStage) {
        return { state: clone(state), allowed: false };
    }
    const s = advance(state, 1, { reason: 'Story Beat', anchors });
    s.stage.storyBeats += 1;
    return { state: s, allowed: true };
}

/** An interruption a Warden did not stop: +2, and the stage restarts from its Tasks. */
export function interruptionLands(state, { anchors = 0 } = {}) {
    const s = advance(state, state.procedure.interruptionAdvance, { reason: 'interruption landed', anchors });
    if (s.status === 'active') s.log.push(`${currentStage(s).title}: the circle breaks; start the stage again from its Tasks.`);
    return s;
}

export function overlongInterval(state, { anchors = 0 } = {}) {
    return advance(state, state.procedure.overlongIntervalAdvance, { reason: 'interval ran long', anchors });
}

/** Begin the Culmination: +2 if it is not performed in the Hour. */
export function beginCulmination(state, { anchors = 0 } = {}) {
    const stage = currentStage(state);
    if (!stage || !stage.culmination || state.stage.culminationBegun) return clone(state);
    let s = clone(state);
    s.stage.culminationBegun = true;
    if (!s.inHour) s = advance(s, s.procedure.outsideHourAdvance, { reason: 'Culmination outside the Hour', anchors });
    else s.log.push('The Culmination begins in the Hour.');
    return s;
}

/** The Hour lifts the Culmination's Working one step, never past Controlled. */
export function workingPosition(state, base = 'controlled') {
    const stage = currentStage(state);
    if (!stage || !stage.culmination || !state.inHour) return base;
    const i = POSITIONS.indexOf(base);
    const cap = POSITIONS.indexOf('controlled');
    return i < cap ? POSITIONS[Math.min(i + 1, cap)] : base;
}

function listed(state, patron) {
    const k = key(patron);
    return [...state.resonances, ...state.concord].some(n => key(n) === k);
}

function concordIndex(state, patron) {
    const k = key(patron);
    return state.concord.findIndex(n => key(n) === k);
}

export function isConcord(state) {
    if (state.concord.length < 2) return false;
    return state.concord.every((_, i) => state.lends.some(l => l.concordIndex === i));
}

/**
 * A member lends a Patron's Resonance to this stage's Working roll.
 * Returns { state, allowed, dice, obligation, reason }.
 */
export function lendResonance(state, { member, patron, anchors = 0 }) {
    const who = String(member || '').trim();
    if (!who || !String(patron || '').trim()) {
        return { state: clone(state), allowed: false, reason: 'Name the member and the Patron.' };
    }
    if (state.status !== 'active') return { state: clone(state), allowed: false, reason: 'The rite is over.' };
    if (state.lends.some(l => key(l.member) === key(who))) {
        return { state: clone(state), allowed: false, reason: `${who} has already lent a Resonance in this rite.` };
    }
    if (state.lends.some(l => l.stageIndex === state.stageIndex && l.roll === state.stage.rolls)) {
        return { state: clone(state), allowed: false, reason: 'Only one Resonance may be lent to any one roll.' };
    }
    const p = state.procedure;
    const stage = currentStage(state);
    const isListed = listed(state, patron);
    const dice = isListed ? p.lendDice : p.unlistedLendDice;
    const obligation = stage.culmination ? p.lendObligationCulmination : p.lendObligation;
    const ci = concordIndex(state, patron);
    let s = clone(state);
    s.lends.push({ member: who, patron, stageIndex: s.stageIndex, roll: s.stage.rolls, dice, obligation, concordIndex: ci });
    s.log.push(`${who} lends ${patron}'s Resonance to ${stage.title}: +${dice} dice outside the teamwork cap; ${who} marks ${obligation} Obligation.`);
    const pairDone = ci >= 0 && s.concord.length === 2 && s.lends.some(l => l.concordIndex === 1 - ci);
    if (pairDone && !s.concordStrained) {
        s.concordStrained = true;
        s = advance(s, p.concordSecondLendAdvance, { reason: 'rivals in one circle', anchors });
    }
    return { state: s, allowed: true, dice, obligation };
}

/** Close the rite between stages: every member marks 2 Fatigue; the site keeps the attempt's Echo. */
export function closeEarly(state) {
    const s = clone(state);
    if (s.status !== 'active') return { state: s, allowed: false };
    if (s.stage.culminationBegun) return { state: s, allowed: false };
    s.status = 'closed';
    s.log.push(`Closed between stages. Every member marks ${s.procedure.closeEarlyFatigue} Fatigue; the next attempt here starts its Unraveling at ${s.procedure.closeEarlyEchoStart}.`);
    return { state: s, allowed: true };
}
