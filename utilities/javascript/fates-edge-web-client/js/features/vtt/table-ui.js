import { t as i18nText } from '@core/i18n.js';
import { TIMER_KINDS, TIMER_LOAD, SEGMENT_CHOICES, normalizeTimer, tickAmount, applyTick } from '../timers/rules.js';

// Localised labels (keys under feature.vtt.tableUi.*).
const L = (key, fallback, params = null) => i18nText(`feature.vtt.tableUi.${key}`, params, fallback);
// Shared enhancements for local and connected tables; no transport logic here.
export function setupTableUI(root) {
    const table = root.querySelector('.vtt-live-table');
    if (!table || table.querySelector('.vtt-quick-nav')) return;
    const nav = document.createElement('nav');
    nav.className = 'vtt-quick-nav';
    nav.setAttribute('aria-label', 'Table sections');
    const sections = [
        ['Chat', '#chatInput', '.chat-box'],
        ['Party', '#vttCharGrid', '.vtt-panel'],
        ['Actions', '#vtt-combat-actions', '.vtt-panel'],
        ['Roller', '#vtt-attr', '.vtt-panel'],
        ['Timers', '#vttTimerList', '.vtt-panel'],
    ];
    for (const [label, selector, panelSelector] of sections) {
        const target = root.querySelector(selector);
        const panel = target?.closest(panelSelector);
        if (!panel) continue;
        panel.id ||= `vtt-section-${label.toLowerCase()}`;
        panel.tabIndex = -1;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-sm btn-ghost';
        button.textContent = label;
        button.setAttribute('aria-controls', panel.id);
        button.addEventListener('click', () => {
            panel.scrollIntoView({block:'start'});
            panel.focus({preventScroll:true});
        });
        nav.appendChild(button);
    }
    table.querySelector('.vtt-header')?.after(nav);
    const labels = {chatInput:'Chat message',chatRecipient:'Send to','vtt-attr':'Attribute','vtt-skill':'Skill','vtt-dv':'Difficulty value','vtt-pos':'Position','vtt-boons':'Boons','vtt-attack-type':'Weapon','vtt-range':'Range'};
    for (const [id, label] of Object.entries(labels)) {
        root.querySelector(`#${id}`)?.setAttribute('aria-label', label);
    }
}

/** Same limits as the Timers page: a name, and 1–24 whole segments. */
export function validTimerInput(name, segments) {
    return typeof name === 'string' && name.trim().length > 0 && name.trim().length <= 100
        && Number.isInteger(segments) && segments >= 1 && segments <= 24;
}

export function showTimerForm(root, onCreate) {
    const button = root?.querySelector('#vtt-add-timer');
    if (!button) return;
    const existing = root.querySelector('.vtt-timer-form');
    if (existing) { existing.querySelector('input').focus(); return; }
    const form = document.createElement('form');
    form.className = 'vtt-timer-form';
    form.setAttribute('aria-label', L('formLabel', 'Create scene timer'));
    const kinds = Object.entries(TIMER_KINDS).map(([id, k]) => `<option value="${id}" ${id === 'threat' ? 'selected' : ''}>${k.icon} ${escapeText(i18nText(`feature.timers.kind.${id}.label`, null, k.label))}</option>`).join('');
    form.innerHTML = `<label>${escapeText(L('timerName', 'Timer name'))}<input name="timerName" value="" placeholder="${escapeText(L('namePh', 'The guards come back, the bridge gives way…'))}" maxlength="100" required></label>
        <label>${escapeText(L('segments', 'Segments (1–24)'))}<input name="segments" type="number" value="6" min="1" max="24" step="1" list="vtt-seg-choices" required></label>
        <datalist id="vtt-seg-choices">${SEGMENT_CHOICES.map(n => `<option value="${n}"></option>`).join('')}</datalist>
        <label>${escapeText(L('kind', 'Kind'))}<select name="kind">${kinds}</select></label>
        <label>${escapeText(L('whenItFills', 'When it fills (optional)'))}<input name="consequence" maxlength="200"></label>
        <p role="alert" hidden></p>
        <div class="vtt-btn-row"><button type="submit" class="btn btn-gold" data-i18n="feature.vtt.table-ui.createTimer">Create timer</button><button type="button" class="btn" data-i18n="feature.vtt.table-ui.cancel">Cancel</button></div>`;
    form.querySelector('[type="button"]').addEventListener('click', () => { form.remove(); button.focus(); });
    form.addEventListener('submit', event => {
        event.preventDefault();
        const name = form.elements.timerName.value.trim();
        const segments = Number(form.elements.segments.value);
        if (!validTimerInput(name, segments)) {
            const error = form.querySelector('[role="alert"]');
            error.hidden = false;
            error.textContent = i18nText("feature.vtt.table-ui.enterANameAndAWholeNumber", null, "Enter a name and a whole number of segments from 1 to 24.");
            return;
        }
        onCreate(newTableTimer({ name, segments, kind: form.elements.kind?.value || 'clock', consequence: form.elements.consequence?.value || '' }));
        form.remove();
        button.focus();
    });
    button.closest('.vtt-panel').appendChild(form);
    form.querySelector('input').focus();
}

// ─── Mini combat card (shared by local and connected tables) ────────────────
const bareName = name => String(name || '').replace(/^👤\s*/, '').trim().toLowerCase();
const escapeText = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

/**
 * The VTT's read-only view of the GM's tracker: round, who has yet to take
 * the spotlight, Reactions spent, adversary Resilience (or puzzle), PC Harm,
 * and the range from the selected character.
 */
export function renderMiniTrackerHtml(trackerState, { selectedName = '', rangeBetween, rangeInfo, isCombatType = () => true, resolveObjectiveType = () => ({}) } = {}) {
    const list = trackerState?.combatants || [];
    if (!list.length) return `<div class="text-muted text-sm">${escapeText(L('noEncounter', 'No active encounter. The GM opens one from Encounters.'))}</div>`;
    const self = selectedName ? list.find(c => c.type === 'player' && bareName(c.name) === bareName(selectedName)) : null;
    const waiting = list.filter(c => c.type === 'player' && c.status === 'active' && !c.acted).length;
    const rows = list.map(c => {
        const combat = isCombatType(c.objectiveType);
        const pills = [];
        if (!combat) {
            const type = resolveObjectiveType(c.objectiveType, c) || {};
            pills.push(`<span class="text-sm" style="color:var(--orange);" title="${escapeText(type.progressLabel || 'Progress')}">${escapeText(type.icon || '')}${c.harm}/${c.maxHarm}</span>`);
        } else if (c.type === 'adversary' && c.puzzle) {
            pills.push(`<span class="text-sm" title="${escapeText(L('puzzleTitle', 'Ends by its Resolution, not by Harm'))}">🧩</span>`);
        } else if (c.type === 'adversary' && c.resilienceMax) {
            pills.push(`<span class="text-sm" style="color:var(--red);" title="Resilience left" data-i18n-attr="title:feature.vtt.table-ui.resilienceLeft">R${Number(c.resilience) || 0}/${Number(c.resilienceMax) || 0}</span>`);
            if (c.dealsHarm) pills.push(`<span class="text-muted text-sm" title="Harm it deals — your defense DV" data-i18n-attr="title:feature.vtt.table-ui.harmItDealsYourDefenseDV">⚔${Number(c.dealsHarm) || 0}</span>`);
        } else if (c.harm > 0) {
            pills.push(`<span class="text-sm" style="color:var(--red);" title="Harm level" data-i18n-attr="title:feature.vtt.table-ui.harmLevel">H${c.harm}</span>`);
        }
        if (combat && c.fatigue > 0) pills.push(`<span class="text-muted text-sm" title="Fatigue" data-i18n-attr="title:feature.vtt.table-ui.fatigue">F${c.fatigue}</span>`);
        if (c.type === 'player' && c.reactionUsed) pills.push(`<span class="text-muted text-sm" title="${escapeText(L('reactionSpent', 'Reaction spent this turn'))}">↺</span>`);
        if (self && self.id !== c.id && rangeBetween && rangeInfo) {
            const info = rangeInfo(rangeBetween(self.id, c.id)) || {};
            pills.push(`<span class="vtt-stat-pill" style="background:${info.color}22;border:1px solid ${info.color};color:${info.color};font-size:0.7rem;" title="${escapeText(L('rangeFrom', 'Range from {{value0}}', { value0: self.name }))}">${escapeText(info.short || '')}</span>`);
        }
        const canAct = c.type === 'player' && c.status === 'active' && !c.acted;
        const down = c.status === 'defeated' || c.status === 'resolved';
        return `<div class="vtt-mini-row${canAct ? ' is-up' : ''}${down ? ' is-down' : ''}">
            <span class="vtt-mini-mark" aria-hidden="true">${canAct ? '▶' : c.type === 'player' && c.acted ? '✓' : ''}</span>
            <span class="vtt-mini-name" style="color:${c.type === 'player' ? 'var(--blue)' : 'var(--red)'};">${escapeText(c.name)}</span>
            ${pills.join('')}
        </div>`;
    }).join('');
    return `<div class="text-muted text-sm" style="margin-bottom:0.3rem;">${escapeText(L('round', 'Round {{value0}}', { value0: trackerState.round || 0 }))} · ${escapeText(waiting ? L('pcsYetToAct', 'PCs yet to act: {{value0}}', { value0: waiting }) : L('everyoneActed', 'every PC has acted'))}</div>
        <div class="vtt-mini-list">${rows}</div>`;
}

// ─── Scene timers panel (shared) ────────────────────────────────────────────

/**
 * The timers the table sees: scene timers in play. Shelved ones are out of
 * play, and campaign clocks are the GM's long game (faction plans, the season
 * turning), not something to put in front of the players mid-scene.
 */
export function tableTimers(timers = []) {
    return timers.filter(t => t && t.active !== false && t.scope !== 'campaign');
}

/** HTML for the VTT timer list. GMs get +2 / +1 / −1 buttons (data-vtt-tick). */
export function renderTableTimersHtml(timers = [], { isGM = false } = {}) {
    const list = tableTimers(timers);
    if (!list.length) return `<div class="empty-state vtt-timers-empty">${escapeText(L('noTimers', '⏱️ No timers in play'))}</div>`;
    const running = list.filter(t => (t.current || 0) < (t.segments || 1)).length;
    const warn = running > TIMER_LOAD
        ? `<div class="vtt-timer-load" role="status">⚠️ ${escapeText(L('load', '{{value0}} running: the SRD suggests no more than {{value1}} at once.', { value0: running, value1: TIMER_LOAD }))}</div>` : '';
    return warn + list.map(t => {
        const kind = TIMER_KINDS[t.kind] || TIMER_KINDS.clock;
        const segs = Math.max(1, Number(t.segments) || 1), cur = Math.max(0, Math.min(segs, Number(t.current) || 0));
        const full = cur >= segs;
        const id = escapeText(String(t.id));
        // A timer that lives on the server (the AI GM's, the Adventure Manager's) ticks there.
        const room = t.source && t.source !== 'table' ? ' data-room="1"' : '';
        const badge = t.source === 'api' ? ` <span class="vtt-timer-src" title="${escapeText(L('fromAi', 'From the AI GM'))}">🤖</span>` : t.source === 'socket' ? ` <span class="vtt-timer-src" title="${escapeText(L('fromRoom', 'Room timer'))}">📜</span>` : '';
        const pips = Array.from({ length: segs }, (_, i) => `<span class="vtt-pip${i < cur ? ' is-on' : ''}"></span>`).join('');
        return `
            <div class="vtt-timer${full ? ' is-full' : ''}">
                <div class="vtt-timer-head">
                    <span class="vtt-timer-name"><span aria-hidden="true">${kind.icon}</span> ${escapeText(t.name || 'Timer')}${badge}</span>
                    <span class="vtt-timer-count">${cur}/${segs}</span>
                </div>
                <div class="vtt-pips" role="progressbar" aria-valuemin="0" aria-valuemax="${segs}" aria-valuenow="${cur}" aria-label="${escapeText(t.name || 'Timer')}">${pips}</div>
                ${t.consequence ? `<div class="vtt-timer-fills">${escapeText(full ? L('full', 'Full: {{value0}}', { value0: t.consequence }) : L('whenFills', 'When it fills: {{value0}}', { value0: t.consequence }))}</div>` : ''}
                ${isGM ? `<div class="vtt-timer-actions">
                    <button type="button" class="btn btn-xs btn-ghost" data-vtt-tick="clean" data-id="${id}"${room} title="${escapeText(L('tickClean', 'Clean Success: +2'))}">+2</button>
                    <button type="button" class="btn btn-xs btn-ghost" data-vtt-tick="partial" data-id="${id}"${room} title="${escapeText(L('tickPartial', 'Partial, or a Story Beat: +1'))}">+1</button>
                    <button type="button" class="btn btn-xs btn-ghost" data-vtt-tick="back" data-id="${id}"${room} title="${escapeText(L('tickBack', 'Wind back one'))}">−1</button>
                </div>` : ''}
            </div>`;
    }).join('');
}

/** A server timer (server/timers.js's list or tableView) in the table's shape. */
export function roomTimerView(t) {
    if (!t || typeof t !== 'object' || !t.name) return null;
    return {
        id: t.id || `adhoc:${t.name}`, name: t.name,
        kind: TIMER_KINDS[t.kind] ? t.kind : 'threat',
        segments: Math.max(1, Number(t.segments) || 1), current: Math.max(0, Number(t.current) || 0),
        consequence: t.consequence || t.description || '', source: t.source || 'api',
        // Shelved on the server (SRD Timer Load): kept, but not on the table.
        active: t.active !== false,
    };
}

/**
 * What the table shows. The GM: their own timers (the source of truth on
 * their screen) plus the room's timers from elsewhere (AI GM, Adventure
 * Manager). Everyone else: the room's list.
 */
export function combineTableTimers(local = [], room = [], isGM = false) {
    // Shelved on the server (SRD Timer Load) stays in the GM's notes, not on the table.
    const inPlay = room.filter(t => t && t.active !== false);
    if (!isGM) return inPlay;
    const names = new Set(local.map(t => t.name));
    return [...local, ...inPlay.filter(t => t.source !== 'table' && !names.has(t.name))];
}

/** Tick a timer in the list by id. Returns { timer, justFilled } or null. */
export function tickTableTimer(timers = [], id, result = 'partial') {
    const t = timers.find(x => String(x.id) === String(id));
    if (!t) return null;
    const { justFilled } = applyTick(t, tickAmount(result));
    return { timer: t, justFilled };
}

/** A new scene timer from the VTT form, normalised like every other timer. */
export function newTableTimer({ name, segments, kind = 'clock', consequence = '' }) {
    return normalizeTimer({
        id: `timer_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
        name: String(name).trim().slice(0, 80), segments, kind, consequence: String(consequence || '').trim().slice(0, 200),
        current: 0, active: true, scope: 'scene', createdAt: new Date().toISOString(),
    });
}

export { SEGMENT_CHOICES };
