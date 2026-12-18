/**
 * NPC wizard: build an adversary step by step, following the SRD's
 * "Building Custom NPCs" (choose a TL, set Harm, assign Armor, add specials,
 * write SB moves), and save it to the shared bestiary.
 *
 * openNpcWizard({ draft }) takes any partial draft: a Hearts card from the
 * Deck of Consequences (npcDraftFromHeartsCard), an existing creature to edit
 * or copy (draftFromCreature), or nothing. Every field stays editable.
 *
 * The rules live in npc-rules.js; this file is only the dialog.
 */

import { escHtml as esc } from '@core/utils.js';
import { getState, saveState } from '@core/state.js';
import { showToast } from '@components/Toast.js';
import { canActAsGM } from '@core/feature-toggles.js';
import {
    TL_BANDS, ATTRIBUTES, ARMOR_NAMES, CATEGORIES, FUNCTION_TAGS,
    bandDefaults, resilienceLabel, phasesForTl, spiritCap, maxMoves,
    validateCreature, creatureFromDraft, clampTl, adversaryFromCreature,
} from './npc-rules.js';
import { saveCustomCreature } from './bestiary-registry.js';
import { categoryLabel } from './workspace.js';

const STEPS = [
    { id: 'concept', label: 'Concept' },
    { id: 'threat', label: 'Threat Level' },
    { id: 'numbers', label: 'Numbers' },
    { id: 'moves', label: 'Abilities & moves' },
    { id: 'review', label: 'Review & save' },
];

let open = null; // { dialog, draft, step, editing, dirty, onSaved }

function blankDraft(tl = 3) {
    const d = bandDefaults(tl);
    return {
        name: '', category: 'npc', summary: '', lore: '', locations: '', connections: '',
        tl, puzzle: d.puzzle, resolution: '', key_attribute: 'Body', dice: '',
        harm: d.harm, fatigue: d.fatigue, armor: 0, specials: [], sb_spends: [],
        wants: '', carries: '', debt: '', price: '', secret: '', timer: '', tags: [], origin: null,
    };
}

/**
 * Open the wizard.
 * @param {object} [options]
 * @param {object} [options.draft]      starting values (any subset of a draft)
 * @param {boolean} [options.editing]   true to overwrite draft.id in place
 * @param {string}  [options.heading]   dialog title
 * @param {(record:object)=>void} [options.onSaved]
 */
export function openNpcWizard({ draft = {}, editing = false, heading, onSaved } = {}) {
    if (!canActAsGM()) { showToast('Only the GM can add to the bestiary.', 'error'); return null; }
    closeNpcWizard();
    const base = blankDraft(clampTl(draft.tl ?? 3));
    const merged = { ...base, ...Object.fromEntries(Object.entries(draft).filter(([, v]) => v !== undefined && v !== null)) };
    merged.tl = clampTl(merged.tl);
    merged.specials = (merged.specials || []).map(s => ({ ...s }));
    merged.sb_spends = (merged.sb_spends || []).map(m => ({ ...m }));
    if (!editing) delete merged.id;

    const dialog = document.createElement('dialog');
    dialog.className = 'modal npc-wizard';
    dialog.setAttribute('aria-labelledby', 'npc-wizard-title');
    document.body.appendChild(dialog);
    open = { dialog, draft: merged, step: 0, editing, dirty: false, onSaved, heading: heading || (editing ? 'Edit creature' : 'New NPC') };
    render();
    dialog.addEventListener('cancel', event => { if (!confirmDiscard()) event.preventDefault(); });
    dialog.addEventListener('close', () => { dialog.remove(); if (open?.dialog === dialog) open = null; }, { once: true });
    dialog.addEventListener('input', onInput);
    dialog.addEventListener('change', onInput);
    dialog.addEventListener('click', onClick);
    dialog.showModal();
    dialog.querySelector('[data-field="name"]')?.focus();
    return dialog;
}

export function closeNpcWizard() {
    if (open?.dialog?.open) open.dialog.close();
    open?.dialog?.remove();
    open = null;
}

function confirmDiscard() {
    return !open?.dirty || confirm('Discard this NPC? Nothing has been saved.');
}

// ─── Rendering ──────────────────────────────────────────────────────────────

const field = (label, control, hint = '') => `<label class="enc-field"><span>${label}</span>${control}${hint ? `<small class="enc-muted">${hint}</small>` : ''}</label>`;
const text = (name, value, attrs = '') => `<input type="text" data-field="${name}" value="${esc(value ?? '')}" ${attrs}>`;
const area = (name, value, rows = 3, attrs = '') => `<textarea data-field="${name}" rows="${rows}" ${attrs}>${esc(value ?? '')}</textarea>`;
const num = (name, value, min, max) => `<input type="number" data-field="${name}" value="${esc(value)}" min="${min}" ${max != null ? `max="${max}"` : ''} step="1" inputmode="numeric">`;
const range = ([lo, hi], plus = false) => `${lo === hi ? lo : `${lo}–${hi}`}${plus ? '+' : ''}`;

function render() {
    const { dialog, step } = open;
    const scroll = dialog.querySelector('.npc-wizard-body')?.scrollTop || 0;
    const { errors, warnings } = validateCreature(open.draft);
    dialog.innerHTML = `
        <header class="npc-wizard-head">
            <div><p class="enc-kicker">Bestiary</p><h2 id="npc-wizard-title">${esc(open.heading)}${open.draft.name ? `: ${esc(open.draft.name)}` : ''}</h2></div>
            <button type="button" class="btn btn-ghost" data-wiz="close" aria-label="Close">✕</button>
        </header>
        <ol class="npc-wizard-steps">${STEPS.map((s, i) => `<li><button type="button" class="btn ${i === step ? 'btn-gold' : 'btn-ghost'}" data-wiz="goto" data-step="${i}" ${i === step ? 'aria-current="step"' : ''}>${i + 1}. ${s.label}</button></li>`).join('')}</ol>
        ${open.draft.origin?.card ? `<p class="npc-wizard-origin">Drawn from the <strong>${esc(open.draft.origin.card)}</strong>${open.draft.origin.region ? ` in ${esc(open.draft.origin.region)}` : ''}. The card fills a starting point; change anything.</p>` : ''}
        <div class="npc-wizard-body">${renderStep(STEPS[step].id)}</div>
        <div class="npc-wizard-checks" aria-live="polite">${renderChecks(errors, warnings, step === STEPS.length - 1)}</div>
        <footer class="npc-wizard-foot">
            <button type="button" class="btn btn-secondary" data-wiz="back" ${step === 0 ? 'disabled' : ''}>← Back</button>
            <span class="enc-muted">Step ${step + 1} of ${STEPS.length}</span>
            ${step < STEPS.length - 1
                ? `<button type="button" class="btn btn-gold" data-wiz="next">Next →</button>`
                : `<button type="button" class="btn btn-gold" data-wiz="save" ${errors.length ? 'disabled' : ''}>${open.editing ? 'Save changes' : 'Add to bestiary'}</button>`}
        </footer>`;
    const body = dialog.querySelector('.npc-wizard-body');
    if (body) body.scrollTop = scroll;
}

function renderChecks(errors, warnings, full) {
    if (!errors.length && !warnings.length) return full ? '<p class="npc-ok">✓ Ready: this stat block meets the SRD’s rules.</p>' : '';
    // Mid-wizard, flag only what the current step can fix; the review shows all.
    const shown = full ? [...errors, ...warnings] : errors.filter(e => !/^Give it a name/.test(e) || (open.step === 0 && open.dirty)).slice(0, 2);
    if (!shown.length) return '';
    return `<ul>${errors.filter(e => shown.includes(e)).map(e => `<li class="npc-error">✕ ${esc(e)}</li>`).join('')}${full ? warnings.map(w => `<li class="npc-warn">⚠ ${esc(w)}</li>`).join('') : ''}</ul>`;
}

function renderStep(id) {
    const d = open.draft;
    const tl = clampTl(d.tl);
    const band = TL_BANDS[tl];
    if (id === 'concept') {
        const categories = CATEGORIES.includes(d.category) ? CATEGORIES : [...CATEGORIES, d.category];
        return `<p class="enc-muted">Name what it is and what part of the world it stands for. Only the name is required.</p>
            <div class="npc-grid">
                ${field('Name *', text('name', d.name, 'maxlength="80" required'))}
                ${field('Category', `<select data-field="category">${categories.map(c => `<option value="${esc(c)}" ${c === d.category ? 'selected' : ''}>${esc(categoryLabel(c))}</option>`).join('')}</select>`)}
            </div>
            ${field('At a glance', text('summary', d.summary, 'maxlength="200"'), 'One sentence you could read aloud.')}
            ${field('Lore', area('lore', d.lore, 3))}
            <div class="npc-grid">
                ${field('Wants', area('wants', d.wants, 2))}
                ${field('Carries', area('carries', d.carries, 2))}
                ${field('Bound by', area('debt', d.debt, 2))}
                ${field('Price', area('price', d.price, 2), 'What it costs to deal with them.')}
                ${field('Locations', text('locations', d.locations), 'Comma-separated.')}
                ${field('Connections', text('connections', d.connections), 'Factions, patrons, people. Comma-separated.')}
            </div>
            ${field('Tags', text('tags', (d.tags || []).join(', ')), 'From the card’s subtitle, or your own. Comma-separated.')}
            ${field('GM secret', area('secret', d.secret, 2), 'Shown only to the GM.')}`;
    }
    if (id === 'threat') {
        const phases = phasesForTl(tl);
        const resilience = d.puzzle || tl === 10 ? 'None (puzzle)' : `${resilienceLabel(tl)}${phases > 1 ? `, ${phases} phases` : ''}`;
        return `<p class="enc-muted">Threat Level is the whole rating. It sets how hard the thing hits, how big its pools are, and how much it absorbs.</p>
            ${field('Threat Level', `<select data-field="tl">${Object.entries(TL_BANDS).map(([n, b]) => `<option value="${n}" ${Number(n) === tl ? 'selected' : ''}>TL ${n} · ${b.role}: ${b.what}</option>`).join('')}</select>`)}
            <dl class="npc-band">
                <dt>Role</dt><dd>${esc(band.role)}</dd>
                <dt>Key Attributes</dt><dd>${range(band.attribute, tl === 10)}</dd>
                <dt>Harm it deals</dt><dd>${range(band.harm, tl === 10)}</dd>
                <dt>Dice pools</dt><dd>${range(band.pool)}</dd>
                <dt>Resilience</dt><dd>${esc(resilience)}</dd>
                ${tl >= 7 ? `<dt>Tempo</dt><dd>One offensive activation per exchange${tl === 7 ? '; Relentless Assault in the final phase' : tl === 8 ? '; Relentless Assault on a visible trigger you announce' : ''}.</dd>` : ''}
                ${d.category === 'spirit' ? `<dt>Leash</dt><dd>Binder’s Spirit + ${spiritCap(tl)} (Cap ${spiritCap(tl)})</dd>` : ''}
            </dl>
            <label class="npc-check"><input type="checkbox" data-field="puzzle" ${d.puzzle || tl === 10 ? 'checked' : ''} ${tl === 10 ? 'disabled' : ''}> <span><strong>A puzzle, not a fight.</strong> No Resilience: Harm cannot end it. ${tl === 10 ? 'Every TL 10 Avatar or Power is one.' : 'Available at any TL.'}</span></label>
            ${d.puzzle || tl === 10 ? field('Resolution *', area('resolution', d.resolution, 3), 'A bargain, a true name, a witness, a debt paid: how this ends.') : ''}
            ${field('Timer (optional)', text('timer', d.timer), 'A named clock of 4, 6, 8 or 10 segments, and what happens when it fills.')}`;
    }
    if (id === 'numbers') {
        const defaults = bandDefaults(tl);
        return `<p class="enc-muted">Starting points read off TL ${tl}. Move any of them when the fiction wants it; Resilience follows the TL.</p>
            <div class="npc-grid">
                ${field('Key Attribute', `<select data-field="key_attribute">${ATTRIBUTES.map(a => `<option ${a === d.key_attribute ? 'selected' : ''}>${a}</option>`).join('')}</select>`)}
                ${field('Harm it deals', num('harm', d.harm, 0, 12), `TL ${tl} band: ${range(band.harm, tl === 10)}. Light weapon 1–2, standard 2–3, heavy 3–4.`)}
                ${field('Armor Step', `<select data-field="armor">${ARMOR_NAMES.map((name, i) => `<option value="${i}" ${i === Number(d.armor) ? 'selected' : ''}>${i} · ${name}${i >= 4 ? ' (Tier III / Guide+)' : ''}</option>`).join('')}</select>`, 'Light: leather. Medium: chain. Heavy: plate or thick hide.')}
                ${field('Fatigue track', num('fatigue', d.fatigue, 1, 12), `The key Attribute’s rating; TL ${tl} default ${defaults.fatigue}.`)}
            </div>
            ${field('Dice', text('dice', d.dice, 'placeholder="Melee 4d (Body 3 + Melee 1)"'), 'Only list what will actually be rolled. A printed pool is a competence reference; adversaries never roll against players.')}`;
    }
    if (id === 'moves') {
        const signatureOk = tl >= 5;
        return `<h3 class="npc-sub">Special abilities</h3>
            <p class="enc-muted">One or two. Charge, Poison, Fear Aura, Regeneration, Spellcasting (Low Rite)…</p>
            ${(d.specials || []).map((s, i) => `<div class="npc-row" data-list="specials" data-index="${i}">
                ${field('Name', `<input type="text" data-item="name" value="${esc(s.name)}">`)}
                ${field('What it does', `<textarea data-item="text" rows="2">${esc(s.text)}</textarea>`)}
                <button type="button" class="btn btn-ghost" data-wiz="remove" aria-label="Remove ability">✕</button></div>`).join('')}
            <button type="button" class="btn btn-secondary" data-wiz="add" data-list="specials">+ Special ability</button>
            <h3 class="npc-sub">Story Beat moves</h3>
            <p class="enc-muted">The creature’s personality in mechanical form: write moves only this thing would make. Two to ${maxMoves(tl)}; 1 SB is a jab, 2 turns the scene, 3 changes the situation.${signatureOk ? ' One Signature move may cost 4 or 5.' : ' Signature moves (4–5 SB) open at TL 5.'}</p>
            <datalist id="npc-move-tags">${FUNCTION_TAGS.map(t => `<option value="${t}">`).join('')}</datalist>
            ${(d.sb_spends || []).map((m, i) => `<div class="npc-row npc-move" data-list="sb_spends" data-index="${i}">
                ${field('Cost', `<select data-item="cost">${[1, 2, 3, 4, 5].map(c => `<option value="${c}" ${Number(m.cost) === c ? 'selected' : ''} ${c >= 4 && !signatureOk ? 'disabled' : ''}>${c} SB${c >= 4 ? ' · Signature' : ''}</option>`).join('')}</select>`)}
                ${field('Tag', `<input type="text" data-item="tag" list="npc-move-tags" value="${esc(m.tag || '')}" placeholder="TACTICS">`)}
                ${field('Name', `<input type="text" data-item="name" value="${esc(m.name)}">`)}
                ${field('Effect', `<textarea data-item="effect" rows="2">${esc(m.effect)}</textarea>`)}
                <button type="button" class="btn btn-ghost" data-wiz="remove" aria-label="Remove move">✕</button></div>`).join('')}
            <button type="button" class="btn btn-secondary" data-wiz="add" data-list="sb_spends">+ SB move</button>`;
    }
    return renderReview();
}

function renderReview() {
    const d = open.draft;
    const record = creatureFromDraft(d, { id: d.id || 'preview', now: d.created || 0 });
    const lines = [
        ['TL', `${record.tl} · ${TL_BANDS[record.tl].role}`],
        ['Attributes', [record.key_attribute, record.dice].filter(Boolean).join(' · ')],
        ['Harm', record.harm],
        ['Fatigue', record.fatigue],
        ['Resilience', record.resolution !== undefined ? 'None (puzzle)' : `${record.resilience}${phasesForTl(record.tl) > 1 ? `, ${phasesForTl(record.tl)} phases` : ''}`],
        ['Armor', `${ARMOR_NAMES[record.armor]} (Step ${record.armor})`],
        ['Timer', record.timer],
        ['Resolution', record.resolution],
        ['Leash', record.leash],
    ].filter(([, v]) => v !== undefined && v !== '');
    const encounters = (getState().encounters || []).filter(e => !e.archived && !e.trackerSession && e.status !== 'resolved');
    return `<article class="npc-statblock">
            <p class="enc-kicker">${esc(categoryLabel(record.category))}</p>
            <h3>${esc(record.name || 'Unnamed')}</h3>
            ${record.summary ? `<p><em>${esc(record.summary)}</em></p>` : ''}
            <dl class="npc-band">${lines.map(([k, v]) => `<dt>${k}</dt><dd>${esc(String(v))}</dd>`).join('')}</dl>
            ${record.specials.length ? `<h4>Special</h4><ul>${record.specials.map(s => `<li><strong>${esc(s.name)}</strong>${s.text ? ` — ${esc(s.text)}` : ''}</li>`).join('')}</ul>` : ''}
            ${record.sb_spends.length ? `<h4>SB moves</h4><ul>${record.sb_spends.map(m => `<li><strong>${m.cost} SB${m.signature ? ' · Signature' : ''}</strong> ${esc(m.name)}${m.effect ? ` — ${esc(m.effect)}` : ''}</li>`).join('')}</ul>` : ''}
        </article>
        ${encounters.length ? field('Also add to an encounter', `<select data-field="_encounter"><option value="">Bestiary only</option>${encounters.map(e => `<option value="${esc(e.id)}" ${String(e.id) === String(d._encounter || '') ? 'selected' : ''}>${esc(e.title || 'Untitled encounter')}</option>`).join('')}</select>`, 'Draft encounters only; a running encounter takes new creatures in its tracker.') : ''}
        <p class="enc-muted">${open.editing ? 'Saving replaces this creature in your bestiary. Encounters that already use it keep their copy.' : 'Saved creatures join the shared bestiary under “Your creatures”, for the encounter builder, the editor, the tracker and adventures.'}</p>`;
}

// ─── Events ─────────────────────────────────────────────────────────────────

function onInput(event) {
    if (!open) return;
    const target = event.target;
    const d = open.draft;
    if (target.dataset.item) {
        const row = target.closest('[data-list]');
        const item = d[row.dataset.list]?.[Number(row.dataset.index)];
        if (!item) return;
        item[target.dataset.item] = target.dataset.item === 'cost' ? Number(target.value) : target.value;
        if (target.dataset.item === 'cost') item.signature = Number(target.value) >= 4;
        open.dirty = true;
        if (event.type === 'change') refreshChecks();
        return;
    }
    const name = target.dataset.field;
    if (!name) return;
    open.dirty = true;
    if (name === 'tl') {
        const before = bandDefaults(d.tl), tl = clampTl(target.value), after = bandDefaults(tl);
        // Follow the band unless the GM has already moved a number off it.
        if (Number(d.harm) === before.harm) d.harm = after.harm;
        if (Number(d.fatigue) === before.fatigue) d.fatigue = after.fatigue;
        d.tl = tl;
        if (tl === 10) d.puzzle = true;
        for (const m of d.sb_spends) if (Number(m.cost) >= 4 && tl < 5) { m.cost = 3; m.signature = false; }
        render();
        return;
    }
    if (name === 'puzzle') { d.puzzle = target.checked; render(); return; }
    if (name === 'tags') d.tags = target.value.split(',').map(t => t.trim()).filter(Boolean);
    else if (['harm', 'fatigue', 'armor'].includes(name)) d[name] = target.value === '' ? '' : Number(target.value);
    else d[name] = target.value;
    if (name === 'name') { const title = open.dialog.querySelector('#npc-wizard-title'); if (title) title.textContent = `${open.heading}${d.name ? `: ${d.name}` : ''}`; }
    if (name === 'category' && event.type === 'change') render();
    else if (event.type === 'change') refreshChecks();
}

function refreshChecks() {
    const { errors, warnings } = validateCreature(open.draft);
    const last = open.step === STEPS.length - 1;
    const box = open.dialog.querySelector('.npc-wizard-checks');
    if (box) box.innerHTML = renderChecks(errors, warnings, last);
    const save = open.dialog.querySelector('[data-wiz="save"]');
    if (save) save.disabled = errors.length > 0;
}

function onClick(event) {
    if (!open) return;
    if (event.target === open.dialog) {
        const r = open.dialog.getBoundingClientRect();
        if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) { if (confirmDiscard()) closeNpcWizard(); }
        return;
    }
    const button = event.target.closest('[data-wiz]');
    if (!button) return;
    const action = button.dataset.wiz;
    const d = open.draft;
    if (action === 'close') { if (confirmDiscard()) closeNpcWizard(); return; }
    if (action === 'back') open.step = Math.max(0, open.step - 1);
    if (action === 'next') open.step = Math.min(STEPS.length - 1, open.step + 1);
    if (action === 'goto') open.step = Number(button.dataset.step) || 0;
    if (action === 'add') {
        const list = button.dataset.list;
        d[list].push(list === 'specials' ? { name: '', text: '' } : { cost: 1, tag: '', name: '', effect: '', signature: false });
        open.dirty = true;
        render();
        open.dialog.querySelector(`[data-list="${list}"][data-index="${d[list].length - 1}"] input[data-item="name"]`)?.focus();
        return;
    }
    if (action === 'remove') {
        const row = button.closest('[data-list]');
        d[row.dataset.list].splice(Number(row.dataset.index), 1);
        open.dirty = true;
    }
    if (action === 'save') return save();
    render();
    if (['back', 'next', 'goto'].includes(action)) open.dialog.querySelector('.npc-wizard-body')?.scrollTo?.(0, 0);
}

function save() {
    if (!canActAsGM()) return showToast('Only the GM can add to the bestiary.', 'error');
    const d = open.draft;
    const { errors } = validateCreature(d);
    if (errors.length) { refreshChecks(); return; }
    const record = saveCustomCreature(creatureFromDraft(d, { id: open.editing ? d.id : undefined }));
    let addedTo = null;
    if (d._encounter) {
        const encounter = (getState().encounters || []).find(e => String(e.id) === String(d._encounter));
        if (encounter && !encounter.trackerSession && encounter.status !== 'resolved') {
            (encounter.adversaries ||= []).push(adversaryFromCreature(record));
            saveState();
            addedTo = encounter.title;
        }
    }
    const onSaved = open.onSaved;
    open.dirty = false;
    closeNpcWizard();
    showToast(addedTo ? `${record.name} saved to the bestiary and added to ${addedTo}.` : `${record.name} saved to the bestiary.`, 'success');
    try { onSaved?.(record); } catch (error) { console.warn('[NPC wizard] onSaved failed', error); }
}

export default { openNpcWizard, closeNpcWizard };
