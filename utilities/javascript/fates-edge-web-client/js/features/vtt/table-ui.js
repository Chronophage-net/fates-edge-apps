import { t as i18nText } from '@core/i18n.js';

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

export function validTimerInput(name, segments) {
    return typeof name === 'string' && name.trim().length > 0 && name.trim().length <= 100
        && Number.isInteger(segments) && segments >= 1 && segments <= 60;
}

export function showTimerForm(root, onCreate) {
    const button = root?.querySelector('#vtt-add-timer');
    if (!button) return;
    const existing = root.querySelector('.vtt-timer-form');
    if (existing) { existing.querySelector('input').focus(); return; }
    const form = document.createElement('form');
    form.className = 'vtt-timer-form';
    form.setAttribute('aria-label', 'Create scene timer');
    form.innerHTML = `<label>Timer name<input name="timerName" value="Scene Timer" maxlength="100" required></label>
        <label>Segments (1–60)<input name="segments" type="number" value="6" min="1" max="60" step="1" required></label>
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
            error.textContent = i18nText("feature.vtt.table-ui.enterANameAndAWholeNumber", null, "Enter a name and a whole number of segments from 1 to 60.");
            return;
        }
        onCreate({name, segments, current:0});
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
            pills.push(`<span class="text-sm" style="color:var(--red);" title="Resilience left" data-i18n-attr="title:feature.vtt.table-ui.resilienceLeft">R${c.resilience}/${c.resilienceMax}</span>`);
            if (c.dealsHarm) pills.push(`<span class="text-muted text-sm" title="Harm it deals — your defense DV" data-i18n-attr="title:feature.vtt.table-ui.harmItDealsYourDefenseDV">⚔${c.dealsHarm}</span>`);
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
