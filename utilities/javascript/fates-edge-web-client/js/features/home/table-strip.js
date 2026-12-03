/**
 * "Tonight's table" on the landing page, for players who already have a
 * game going: the clocks in play, a fight under way and how many things
 * need attention, with a way straight back in. Pure (no DOM).
 */
import { t as i18nText } from '@core/i18n.js';
import { escHtml } from '@core/utils.js';
import { clocksInPlay, encountersInPlay, attentionItems } from '../dashboard/summary.js';

const L = (key, fallback, params = null) => i18nText(`feature.home.table.${key}`, params, fallback);

/** Empty string when there is no game going (no characters, clocks or encounters). */
export function tableStripHtml(state = {}) {
    const chars = (state.characters || []).filter(c => c && c.name);
    const clocks = clocksInPlay(state.timers || []);
    const encounters = encountersInPlay(state.encounters || []);
    if (!chars.length && !clocks.length && !encounters.length) return '';
    const running = encounters.find(e => e.trackerSession);
    const urgent = attentionItems(state).filter(i => i.level !== 'info').length;
    const bits = [];
    if (running) bits.push(`<span class="ts-chip ts-fight">⚔️ ${escHtml(L('fight', '“{{value0}}”, round {{value1}}', { value0: running.title || L('encounter', 'Encounter'), value1: Number(running.trackerSession.round) || 1 }))}</span>`);
    for (const t of clocks.slice(0, 3)) bits.push(`<span class="ts-chip">⏱️ ${escHtml(t.name || '')} ${Number(t.current) || 0}/${Number(t.segments) || 1}</span>`);
    if (clocks.length > 3) bits.push(`<span class="ts-chip">${escHtml(L('moreClocks', '+{{value0}} more', { value0: clocks.length - 3 }))}</span>`);
    if (urgent) bits.push(`<span class="ts-chip ts-warn">⚠️ ${escHtml(L('needAttention', 'Needs attention: {{value0}}', { value0: urgent }))}</span>`);
    if (!bits.length) bits.push(`<span class="ts-chip">${escHtml(L('quiet', 'All quiet: no clocks running'))}</span>`);
    return `
        <div class="ts-strip" role="region" aria-label="${escHtml(L('label', 'Tonight’s table'))}">
            <span class="ts-title">${escHtml(L('label', 'Tonight’s table'))}</span>
            <div class="ts-chips">${bits.join('')}</div>
            <div class="ts-actions">
                ${running ? `<button type="button" class="btn btn-sm btn-primary" data-action="resume-encounter" data-id="${escHtml(String(running.id))}">${escHtml(L('resume', 'Resume the fight'))}</button>` : ''}
                <button type="button" class="btn btn-sm ${running ? 'btn-secondary' : 'btn-primary'}" data-action="open-dashboard">${escHtml(L('dashboard', 'Open the dashboard'))}</button>
            </div>
        </div>`;
}
