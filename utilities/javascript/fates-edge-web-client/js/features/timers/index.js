/**
 * Timers - Track scene pressure and faction clocks
 * FIXED: Modal is always rebuilt from scratch before editing.
 * FIXED: Explicit fallbacks for missing elements.
 * FIXED: Debug logging to help trace issues.
 * v2 – Role‑based gating: non‑GM cannot create, edit, or delete timers.
 */

import { t as i18nText } from '@core/i18n.js';
import { getState, addTimer, deleteTimer, updateTimer, saveState } from '@core/state.js';
import { logRecordingEvent } from '@core/media.js';
import { TIMER_KINDS, SEGMENT_CHOICES, normalizeTimer, tickAmount, applyTick, fillText, contestRival, loadWarning } from './rules.js';
import { escHtml, safeParseInt, generateId } from '@core/utils.js';
import { showToast } from '@components/Toast.js';
// ─── Role check ──────────────────────────────────────────────
import { getMyStoredRole, isGmLikeRole } from '@core/feature-toggles.js';
import { isConnectedToServer } from '@core/websocket.js';

let container = null;
let editingTimerId = null;

// ─── Modal CSS (fallback) ─────────────────────────────────────────────

function injectModalStyles() {
    if (document.getElementById('timer-modal-styles')) return;
    const style = document.createElement('style');
    style.id = 'timer-modal-styles';
    style.textContent = `
        /* Inline editor screen — not a pop-up. */
        #timerModal {
            display: none;
        }
        #timerModal.open {
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 1rem 0;
        }
        #timerModal .modal-content {
            background: var(--bg, #1e1e2e);
            color: var(--text, #e0e0e0);
            border-radius: 12px;
            max-width: 500px;
            width: 100%;
            margin: 0 auto;
            padding: 1.5rem;
            box-shadow: 0 20px 60px rgba(0,0,0,0.35);
            border: 1px solid var(--border, #333);
        }
        #timerModal .modal-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 1rem;
        }
        #timerModal .modal-footer {
            display: flex;
            justify-content: flex-end;
            gap: 0.5rem;
            margin-top: 1rem;
            padding-top: 0.8rem;
            border-top: 1px solid var(--border, #444);
        }
        .form-row {
            display: flex;
            gap: 0.8rem;
            flex-wrap: wrap;
        }
        .form-row .field {
            flex: 1;
            min-width: 120px;
        }
        .form-row .field.small {
            flex: 0 0 100px;
        }
        .form-row label {
            display: block;
            font-weight: 600;
            font-size: 0.9rem;
            margin-bottom: 0.2rem;
        }
        .form-row input {
            width: 100%;
            padding: 0.4rem;
            background: var(--bg2, #2a2a2a);
            border: 1px solid var(--border, #444);
            border-radius: 6px;
            color: var(--text, #e0e0e0);
            font-size: 0.9rem;
        }
    `;
    document.head.appendChild(style);
}

// ─── Modal creation ────────────────────────────────────────────────────

function getModalTemplate() {
    return `
        <div class="modal-content">
            <div class="modal-header">
                <button id="timerModalClose" class="btn btn-secondary editor-back" data-i18n="feature.timers.back">← Back</button>
                <h3 id="timer-modal-title" data-i18n="feature.timers.timer">Timer</h3>
            </div>
            <div id="timer-editor-content" class="modal-body"></div>
            <div class="modal-footer"></div>
        </div>
    `;
}

let timerModalHiddenSiblings = null;

function ensureModal() {
    // Remove any existing modal to avoid stale references
    const oldModal = document.getElementById('timerModal');
    if (oldModal) {
        oldModal.remove();
    }

    injectModalStyles();

    const modal = document.createElement('div');
    modal.id = 'timerModal';
    modal.className = 'editor-screen-host';
    modal.style.display = 'none';
    modal.innerHTML = getModalTemplate();

    const hostContainer = document.getElementById('app-content') || document.body;
    hostContainer.appendChild(modal);

    return modal;
}

// ─── Modal helpers ─────────────────────────────────────────────────────

function openModal() {
    const modal = document.getElementById('timerModal');
    if (!modal) {
        console.error('[Timers] Modal not found when trying to open');
        return;
    }
    const hostContainer = document.getElementById('app-content') || document.body;
    timerModalHiddenSiblings = Array.from(hostContainer.children).filter(ch => ch !== modal);
    timerModalHiddenSiblings.forEach(ch => { ch.style.display = 'none'; });
    modal.classList.add('open');
    modal.style.display = 'flex';
    window.scrollTo({ top: 0 });
}

function closeModal() {
    const modal = document.getElementById('timerModal');
    if (modal) {
        modal.classList.remove('open');
        modal.style.display = 'none';
    }
    if (timerModalHiddenSiblings) {
        timerModalHiddenSiblings.forEach(ch => { ch.style.display = ''; });
        timerModalHiddenSiblings = null;
    }
    editingTimerId = null;
}

// ─── Helper to check if current user is GM ──────────────────────────
function isGM() {
    if (!isConnectedToServer()) return true; // solo/local – allow all
    return isGmLikeRole(getMyStoredRole());
}

// ─── Render ────────────────────────────────────────────────────────────

export function render(el) {
    container = el;
    const canEdit = isGM();

    container.innerHTML = `
        <div class="flex-between" style="flex-wrap:wrap;gap:0.5rem;">
            <div>
                <h1 class="page-title" data-i18n="feature.timers.timers">⏱️ Timers</h1>
                <p class="page-sub">Progress to fill, threats to outrun, contests to win. Tick them openly: a Clean Success is 2, a Partial 1, and the GM can spend a Story Beat for 1.</p>
            </div>
            ${canEdit ? `<button class="btn btn-gold" id="add-timer-btn" data-i18n="feature.timers.newTimer">+ New Timer</button>` : ''}
        </div>
        <div class="panel" id="timer-list-container">
            <div id="timer-list"></div>
        </div>
    `;

    renderTimers();
    attachEvents();
}

function timerCard(timer, timers, canEdit) {
    const kind = TIMER_KINDS[timer.kind] || TIMER_KINDS.clock;
    const full = timer.current >= timer.segments;
    const rival = contestRival(timer, timers);
    const encounter = timer.encounterId ? (getState().encounters || []).find(e => String(e.id) === String(timer.encounterId)) : null;
    const segs = Array.from({ length: timer.segments }, (_, i) => `<span class="timer-seg ${i < timer.current ? 'filled' : ''}" aria-hidden="true"></span>`).join('');
    return `
        <article class="timer-card ${full ? 'is-full' : ''} ${timer.active ? '' : 'is-shelved'} kind-${timer.kind}" data-timer-id="${escHtml(timer.id)}">
            <header class="timer-card-head">
                <div>
                    <span class="timer-kind">${kind.icon} ${kind.label}</span>
                    <h3>${escHtml(timer.name)}</h3>
                    ${encounter ? `<span class="timer-link">⚔️ ${escHtml(encounter.title || 'Encounter')}</span>` : ''}
                    ${rival ? `<span class="timer-link">⚖️ vs ${escHtml(rival.name)} (${rival.current}/${rival.segments})</span>` : ''}
                </div>
                <strong class="timer-count" aria-label="${timer.current} of ${timer.segments} segments">${timer.current}/${timer.segments}</strong>
            </header>
            <div class="timer-segs" role="img" aria-label="${timer.current} of ${timer.segments} filled">${segs}</div>
            <p class="timer-fills">${full ? '<strong>Full:</strong> ' : '<span class="text-muted">When it fills:</span> '}${escHtml(fillText(timer))}</p>
            <div class="timer-actions">
                ${timer.active ? `
                <button class="btn btn-sm btn-primary" data-timer-action="clean" ${full ? 'disabled' : ''} title="A Clean Success ticks 2">+2 Clean</button>
                <button class="btn btn-sm btn-secondary" data-timer-action="partial" ${full ? 'disabled' : ''} title="A Partial ticks 1 (GM's call); so does a Story Beat spend">+1</button>
                <button class="btn btn-sm btn-ghost" data-timer-action="back" ${timer.current ? '' : 'disabled'} title="Take back one segment">−1</button>` : '<span class="text-muted text-sm">Shelved — it does not advance until it is back in play.</span>'}
                ${canEdit ? `
                <span class="timer-gm-actions">
                    <button class="btn btn-sm btn-ghost" data-timer-action="shelve">${timer.active ? '📥 Shelve' : '📤 Back in play'}</button>
                    <button class="btn btn-sm btn-ghost" data-timer-action="reset">↺ Reset</button>
                    <button class="btn btn-sm btn-ghost" data-timer-action="edit">✏️ Edit</button>
                    <button class="btn btn-sm btn-ghost" data-timer-action="delete" aria-label="Delete ${escHtml(timer.name)}">🗑️</button>
                </span>` : ''}
            </div>
        </article>`;
}

function renderTimers() {
    const el = container?.querySelector('#timer-list');
    if (!el) return;
    const state = getState();
    const canEdit = isGM();

    // Migrate: every timer gets an id and the current fields.
    let needsSave = false;
    state.timers = (state.timers || []).map(t => {
        const n = normalizeTimer(t.id ? t : { ...t, id: generateId('timer_') });
        if (!t.id || t.kind !== n.kind || t.active !== n.active) needsSave = true;
        return Object.assign(t, n);
    });
    if (needsSave) saveState();
    const timers = state.timers;

    if (!timers.length) {
        el.innerHTML = `
            <div class="empty-state" style="text-align:center;padding:2rem;color:var(--text3);">
                <div style="font-size:2rem;margin-bottom:0.5rem;">⏱️</div>
                <div>No timers yet.</div>
                ${canEdit ? `<div style="font-size:0.8rem;margin-top:0.3rem;">"New Timer" starts one — a Progress timer for a goal, a Threat timer for what is coming.</div>` : ''}
            </div>`;
        return;
    }
    const active = timers.filter(t => t.active), shelved = timers.filter(t => !t.active);
    const warning = loadWarning(timers);
    el.innerHTML = `
        ${warning ? `<p class="timer-load-warning" role="status">⚠️ ${escHtml(warning)}</p>` : ''}
        <h2 class="timer-group-title">In play (${active.length})</h2>
        <div class="timer-grid">${active.map(t => timerCard(t, timers, canEdit)).join('') || '<p class="text-muted">Nothing in play.</p>'}</div>
        ${shelved.length ? `<details class="timer-shelf"><summary>Shelved (${shelved.length})</summary><div class="timer-grid">${shelved.map(t => timerCard(t, timers, canEdit)).join('')}</div></details>` : ''}
    `;
}

// ─── Timer actions ────────────────────────────────────────────────────

function tickTimer(id, result = 'one') {
    const state = getState();
    const timer = (state.timers || []).find(t => t.id === id);
    if (!timer) return;
    const { justFilled } = applyTick(timer, tickAmount(result));
    saveState();
    logRecordingEvent('timer', `${timer.name}: ${timer.current}/${timer.segments}${justFilled ? ` — full: ${fillText(timer)}` : ''}`);
    renderTimers();
    if (justFilled) {
        const rival = contestRival(timer, state.timers);
        showToast(`⏱️ "${timer.name}" is full — ${fillText(timer)}${rival ? ` (${rival.name} loses the contest)` : ''}`, timer.kind === 'progress' ? 'success' : 'warning');
    }
}

function resetTimer(id) {
    if (!isGM()) return showToast('Only the GM can reset timers.', 'error');
    const state = getState();
    const timer = state.timers.find(t => t.id === id);
    if (!timer) return;
    timer.current = 0;
    saveState();
    renderTimers();
    showToast(i18nText("feature.timers.timerValueReset", { value0: timer.name }, "Timer \"{{value0}}\" reset."), 'info');
}

function shelveTimer(id) {
    if (!isGM()) return showToast('Only the GM can shelve timers.', 'error');
    const timer = (getState().timers || []).find(t => t.id === id);
    if (!timer) return;
    timer.active = !timer.active;
    saveState();
    renderTimers();
}

function deleteTimerHandler(id) {
    if (!isGM()) {
        showToast(i18nText("feature.timers.onlyTheGMCanDeleteTimers", null, "Only the GM can delete timers."), 'error');
        return;
    }
    if (!confirm(i18nText("feature.timers.deleteThisTimer", null, "Delete this timer?"))) return;
    deleteTimer(id);
    renderTimers();
    showToast(i18nText("feature.timers.timerDeleted", null, "Timer deleted."), 'success');
}

// ─── Editor ────────────────────────────────────────────────────────────

export function openTimerEditor(timerId = null, prefill = {}) {
    if (!isGM()) {
        showToast(i18nText("feature.timers.onlyTheGMCanCreateOrEdit", null, "Only the GM can create or edit timers."), 'error');
        return;
    }


    try {
        // 1. Ensure modal exists (this removes any old one and creates a fresh one)
        const modal = ensureModal();

        // 2. Get references to the editable parts
        const title = document.getElementById('timer-modal-title');
        const content = document.getElementById('timer-editor-content');
        const footer = modal.querySelector('.modal-footer');


        if (!title || !content || !footer) {
            console.error('[Timers] Missing modal elements – aborting');
            showToast(i18nText("feature.timers.couldNotOpenTimerEditorMissingModal", null, "Could not open timer editor – missing modal parts."), 'error');
            return;
        }

        // 3. Set editing state
        editingTimerId = timerId;
        const isEdit = !!timerId;
        const state = getState();
        const timer = isEdit ? state.timers.find(t => t.id === timerId) : null;

        // 4. Populate the modal
        title.textContent = isEdit ? 'Edit Timer' : 'New Timer';

        content.innerHTML = `
            <div class="form-row">
                <div class="field">
                    <label for="te-name">Name</label>
                    <input id="te-name" value="${escHtml(timer?.name || prefill.name || '')}" placeholder="Reinforcements arrive, Persuade the Abbess…" />
                </div>
                <div class="field small">
                    <label for="te-segments">Segments</label>
                    <input type="number" id="te-segments" value="${timer?.segments || prefill.segments || 6}" min="1" max="24" list="te-segment-choices" />
                    <datalist id="te-segment-choices">${SEGMENT_CHOICES.map(n => `<option value="${n}"></option>`).join('')}</datalist>
                </div>
            </div>
            <div class="form-row" style="margin-top:0.6rem;">
                <div class="field">
                    <label for="te-kind">Kind</label>
                    <select id="te-kind">${Object.entries(TIMER_KINDS).map(([id, k]) => `<option value="${id}" ${(timer?.kind || prefill.kind || 'threat') === id ? 'selected' : ''}>${k.icon} ${k.label} — ${k.fills}</option>`).join('')}</select>
                </div>
                <div class="field">
                    <label for="te-contest">Contest against</label>
                    <select id="te-contest"><option value="">—</option>${(state.timers || []).filter(o => o.id !== timerId).map(o => `<option value="${escHtml(o.id)}" ${timer?.contestWith === o.id ? 'selected' : ''}>${escHtml(o.name)}</option>`).join('')}</select>
                </div>
            </div>
            <div class="form-row" style="margin-top:0.6rem;">
                <div class="field" style="flex:1 1 100%;">
                    <label for="te-consequence">When it fills…</label>
                    <input id="te-consequence" value="${escHtml(timer?.consequence || prefill.consequence || '')}" placeholder="The bridge falls · She agrees as framed · Reinforcements arrive" />
                </div>
            </div>
            <div class="form-row" style="margin-top:0.6rem;">
                <div class="field">
                    <label for="te-encounter">Encounter</label>
                    <select id="te-encounter"><option value="">— none —</option>${(state.encounters || []).filter(e => !e.archived).map(e => `<option value="${escHtml(String(e.id))}" ${String(timer?.encounterId ?? prefill.encounterId ?? '') === String(e.id) ? 'selected' : ''}>${escHtml(e.title || 'Untitled')}</option>`).join('')}</select>
                </div>
            </div>
            <p class="text-muted" style="font-size:0.8rem;margin-top:0.5rem;">Typical sizes: Progress and Threat 4–8, a ritual 6–12, a persuasion by resolve (easy 4, moderate 6, hard 8).</p>
            ${isEdit ? `<div style="font-size:0.85rem;color:var(--text3);margin-top:0.5rem;">Current: ${timer?.current || 0}/${timer?.segments || 4}</div>` : ''}
        `;

        footer.innerHTML = `
            <button class="btn btn-gold" id="te-save-btn">${isEdit ? '💾 Update' : '➕ Create'}</button>
            <button class="btn" id="te-cancel-btn" data-i18n="feature.timers.cancel">Cancel</button>
        `;

        // 5. Open the modal
        openModal();

        // 6. Focus the name input
        const nameInput = document.getElementById('te-name');
        if (nameInput) setTimeout(() => nameInput.focus(), 50);

        // 7. Attach event listeners to the buttons (with safe cloning to avoid duplicates)
        const saveBtn = document.getElementById('te-save-btn');
        const cancelBtn = document.getElementById('te-cancel-btn');
        const closeBtn = document.getElementById('timerModalClose');

        if (saveBtn) {
            const newSave = saveBtn.cloneNode(true);
            saveBtn.parentNode.replaceChild(newSave, saveBtn);
            newSave.addEventListener('click', onSave);
        }
        if (cancelBtn) {
            const newCancel = cancelBtn.cloneNode(true);
            cancelBtn.parentNode.replaceChild(newCancel, cancelBtn);
            newCancel.addEventListener('click', closeModal);
        }
        if (closeBtn) {
            const newClose = closeBtn.cloneNode(true);
            closeBtn.parentNode.replaceChild(newClose, closeBtn);
            newClose.addEventListener('click', closeModal);
        }

    } catch (err) {
        console.error('[Timers] openTimerEditor error:', err);
        showToast(i18nText("feature.timers.failedToOpenTimerEditor", null, "Failed to open timer editor."), 'error');
    }
}

function readExtraFields() {
    const val = id => document.getElementById(id)?.value || '';
    const fields = { kind: val('te-kind') || 'clock', consequence: val('te-consequence').trim().slice(0, 200), encounterId: val('te-encounter') || null };
    fields.contestWith = fields.kind === 'contest' ? (val('te-contest') || null) : null;
    return fields;
}

function onSave() {
    if (!isGM()) {
        showToast(i18nText("feature.timers.onlyTheGMCanSaveTimerChanges", null, "Only the GM can save timer changes."), 'error');
        closeModal();
        return;
    }
    try {
        const nameInput = document.getElementById('te-name');
        const segmentsInput = document.getElementById('te-segments');
        const name = nameInput?.value.trim() || 'Unnamed';
        const segments = Math.max(1, safeParseInt(segmentsInput?.value, 4));

        const state = getState();
        const timers = state.timers || [];

        if (editingTimerId) {
            const timer = timers.find(t => t.id === editingTimerId);
            if (timer) {
                timer.name = name;
                timer.segments = segments;
                Object.assign(timer, readExtraFields());
                if (timer.current > segments) timer.current = segments;
                saveState();
                showToast(i18nText("feature.timers.timerValueUpdated", { value0: name }, "Timer \"{{value0}}\" updated."), 'success');
            } else {
                showToast(i18nText("feature.timers.timerNotFound", null, "Timer not found."), 'error');
                return;
            }
        } else {
            addTimer({
                id: generateId('timer_'),
                name,
                segments,
                current: 0,
                active: true,
                ...readExtraFields(),
            });
            showToast(i18nText("feature.timers.timerValueCreated", { value0: name }, "Timer \"{{value0}}\" created."), 'success');
        }

        closeModal();
        renderTimers();
    } catch (err) {
        console.error('[Timers] Save error:', err);
        showToast(i18nText("feature.timers.errorSavingTimer", null, "Error saving timer."), 'error');
    }
}

// ─── Event listeners ──────────────────────────────────────────────────

let _newTimerListener = null;
let _editListener = null;

export function attachEvents() {
    if (!container) return;

    // Remove previous listener if any
    if (_newTimerListener) {
        container.removeEventListener('click', _newTimerListener);
        _newTimerListener = null;
    }

    // Direct click listener on the button using delegation (safe)
    _newTimerListener = (e) => {
        const btn = e.target.closest('#add-timer-btn');
        if (btn) {
            e.preventDefault();
            openTimerEditor();
            return;
        }
        const action = e.target.closest('[data-timer-action]');
        const card = action?.closest('[data-timer-id]');
        if (!action || !card || action.disabled) return;
        const id = card.dataset.timerId;
        const kind = action.dataset.timerAction;
        if (['clean', 'partial', 'back'].includes(kind)) tickTimer(id, kind);
        else if (kind === 'shelve') shelveTimer(id);
        else if (kind === 'reset') resetTimer(id);
        else if (kind === 'edit') openTimerEditor(id);
        else if (kind === 'delete') deleteTimerHandler(id);
    };
    container.addEventListener('click', _newTimerListener);

    // Listen for "timer-edit" events (other features can ask to open a timer)
    if (_editListener) {
        document.removeEventListener('timer-edit', _editListener);
        _editListener = null;
    }
    _editListener = (e) => {
        if (e.detail && e.detail.id) {
            openTimerEditor(e.detail.id);
        }
    };
    document.addEventListener('timer-edit', _editListener);
}

// ─── Lifecycle ─────────────────────────────────────────────────────────

export function onActivate() {
    renderTimers();
    // "+ Timer for this scene" in Encounters hands over a prefilled editor.
    let pending = null;
    try { pending = JSON.parse(sessionStorage.getItem('fe-pending-timer') || 'null'); sessionStorage.removeItem('fe-pending-timer'); } catch {}
    if (pending) openTimerEditor(null, pending);
}

export function onDeactivate() {}

export function refresh() {
    if (container) render(container);
}

export function destroy() {
    if (container && _newTimerListener) {
        container.removeEventListener('click', _newTimerListener);
        _newTimerListener = null;
    }
    if (_editListener) {
        document.removeEventListener('timer-edit', _editListener);
        _editListener = null;
    }
    container = null;
}

// ─── Exports ──────────────────────────────────────────────────────────

export default {
    render,
    onActivate,
    onDeactivate,
    refresh,
    destroy,
    attachEvents,
    openTimerEditor,
};