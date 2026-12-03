/**
 * Campaign tab helpers: threats and opportunities that can carry a clock.
 *
 * Campaign clocks live in state.timers with scope 'campaign', so the Timers
 * page, the dashboard and GM Tools all show the same ones. A threat's clock
 * is a Threat timer (when it fills, the threat lands); an opportunity's is a
 * Progress timer (when it fills, the party has it). Pure (no DOM).
 */
import { normalizeTimer } from '../timers/rules.js';

const uid = prefix => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Give every entry an id (old saves have none). Mutates; returns true if any changed. */
export function ensureIds(list = [], prefix = 'item') {
    let changed = false;
    for (const item of list) if (item && !item.id) { item.id = uid(prefix); changed = true; }
    return changed;
}

/** Campaign clocks, running ones first, then the full ones; shelved clocks left out. */
export function campaignTimers(timers = []) {
    return timers
        .filter(t => t && t.scope === 'campaign' && t.active !== false)
        .sort((a, b) => (a.current >= a.segments) - (b.current >= b.segments));
}

/** The clock tied to a threat or opportunity, if it has one. */
export function clockFor(timers = [], linkId) {
    return linkId ? timers.find(t => t && t.linkId === linkId && t.scope === 'campaign') || null : null;
}

/**
 * A new campaign clock. For a threat: kind 'threat', its description as what
 * happens when it fills. For an opportunity: kind 'progress'.
 */
export function makeCampaignClock({ name, segments = 6, kind = 'clock', linkId = null, consequence = '' } = {}) {
    return normalizeTimer({
        id: uid('timer_campaign'),
        name: String(name || 'Campaign clock').slice(0, 80),
        segments, current: 0, kind, scope: 'campaign',
        linkId, consequence: String(consequence || '').slice(0, 200),
    });
}

export const clockForThreat = threat => makeCampaignClock({ name: threat.name, segments: { low: 8, medium: 6, high: 4 }[threat.severity] || 6, kind: 'threat', linkId: threat.id, consequence: threat.description });
export const clockForOpportunity = opp => makeCampaignClock({ name: opp.name, segments: 6, kind: 'progress', linkId: opp.id, consequence: opp.description });
