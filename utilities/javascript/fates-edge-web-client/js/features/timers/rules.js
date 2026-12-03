/**
 * Timer rules (SRD 17.2 Timers in Encounters; Complications & Timers), pure.
 *
 * - Progress timer (4-8): fill it to succeed.
 * - Threat timer (4-8): when it fills, the disaster happens.
 * - Contest: two timers, one per side; the first to fill wins.
 * - Ticks: a Clean Success 2, a Partial 1 (GM's call), a Miss may tick an
 *   opposing timer; the GM may spend SB to tick one (1 SB = +1 on a 4-6 timer).
 * - Timer load: keep no more than three active in the shared space; shelve the
 *   rest and bring them back when relevant. Shelved timers do not advance.
 */
export const TIMER_KINDS = {
    progress: { label: 'Progress', icon: '🏁', fills: 'Fill it to succeed.', default: 'They get what they were working for.' },
    threat: { label: 'Threat', icon: '⚠️', fills: 'When it fills, the danger arrives.', default: 'The danger arrives.' },
    contest: { label: 'Contest', icon: '⚖️', fills: 'Two sides race; the first to fill wins.', default: 'This side wins the contest.' },
    clock: { label: 'Clock', icon: '⏱️', fills: 'A named clock.', default: '' },
};

export const SEGMENT_CHOICES = [4, 6, 8, 10, 12];
export const TIMER_LOAD = 3;

export function normalizeTimer(t = {}) {
    const segments = Math.max(1, Math.min(24, Math.trunc(Number(t.segments) || 4)));
    return {
        ...t,
        kind: TIMER_KINDS[t.kind] ? t.kind : 'clock',
        segments,
        current: Math.max(0, Math.min(segments, Math.trunc(Number(t.current) || 0))),
        active: t.active !== false,
        consequence: t.consequence || '',
    };
}

/** Segments a result ticks: 'clean' 2, 'partial' 1, 'sb' 1, 'back' -1. */
export function tickAmount(result) {
    return { clean: 2, partial: 1, sb: 1, one: 1, back: -1 }[result] ?? 1;
}

/** Apply a tick; returns {timer, filled, justFilled}. */
export function applyTick(timer, amount) {
    const before = timer.current || 0;
    timer.current = Math.max(0, Math.min(timer.segments, before + amount));
    const filled = timer.current >= timer.segments;
    return { timer, filled, justFilled: filled && before < timer.segments };
}

/** What happens when it fills, in words. */
export function fillText(timer) {
    const kind = TIMER_KINDS[timer.kind] || TIMER_KINDS.clock;
    return timer.consequence || kind.default || 'The timer is full.';
}

/** For a contest timer, its rival (linked by contestWith). */
export function contestRival(timer, timers = []) {
    return timer.kind === 'contest' && timer.contestWith ? timers.find(t => t.id === timer.contestWith) || null : null;
}

/** Campaign clocks run across sessions (faction plans, the season turning); they are not scene clocks. */
export function isCampaignTimer(t) { return t?.scope === 'campaign'; }

/**
 * GM Tools used to keep campaign timers in a list of their own
 * (campaign.state.campaignTimers) that no other page could see. Move them
 * into state.timers as campaign-scope clocks. Mutates; returns how many moved.
 */
export function migrateCampaignTimers(state) {
    const old = state?.campaign?.state?.campaignTimers;
    if (!Array.isArray(old) || !old.length) return 0;
    state.timers ||= [];
    // A peer on an older build may sync the old list back; don't add a clock twice.
    const have = new Set(state.timers.filter(isCampaignTimer).map(t => t.name));
    old.filter(t => !have.has(t.name || 'Campaign clock')).forEach((t, i) => state.timers.push(normalizeTimer({
        id: t.id || `timer_campaign_${Date.now().toString(36)}_${i}`,
        name: t.name || 'Campaign clock', segments: t.segments, current: t.current,
        kind: t.kind || 'clock', scope: 'campaign', consequence: t.consequence || '',
    })));
    state.campaign.state.campaignTimers = [];
    return old.length;
}

export function loadWarning(timers = []) {
    const active = timers.filter(t => !isCampaignTimer(t) && t.active !== false && (t.current || 0) < (t.segments || 1)).length;
    return active > TIMER_LOAD ? `${active} timers are running. The SRD suggests no more than ${TIMER_LOAD} at once — shelve the ones not in play.` : '';
}
