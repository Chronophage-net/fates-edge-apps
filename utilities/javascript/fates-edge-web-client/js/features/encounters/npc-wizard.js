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
    bandDefaults, phasesForTl, spiritCap, maxMoves,
    validateCreature, creatureFromDraft, clampTl, adversaryFromCreature,
} from './npc-rules.js';
import { saveCustomCreature } from './bestiary-registry.js';
import { translator, categoryLabel, roleLabel, tlWhatLabel, armorStepLabel, attributeLabel } from './labels.js';

const L = translator('wizard');

const STEPS = [
    { id: 'concept', label: () => L('step.concept', 'Concept') },
    { id: 'threat', label: () => L('step.threat', 'Threat Level') },
    { id: 'numbers', label: () => L('step.numbers', 'Numbers') },
    { id: 'moves', label: () => L('step.moves', 'Abilities & moves') },
    { id: 'review', label: () => L('step.review', 'Review & save') },
];
const gmOnly = () => L('gmOnly', 'Only the GM can add to the bestiary.');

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
    if (!canActAsGM()) { showToast(gmOnly(), 'error'); return null; }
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
    open = { dialog, draft: merged, step: 0, editing, dirty: false, onSaved, heading: heading || (editing ? L('editHeading', 'Edit creature') : L('newHeading', 'New NPC')) };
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
    return !open?.dirty || confirm(L('discard', 'Discard this NPC? Nothing has been saved.'));
}

// ─── Rendering ──────────────────────────────────────────────────────────────

const field = (label, control, hint = '') => `<label class="enc-field"><span>${label}</span>${control}${hint ? `<small class="enc-muted">${hint}</small>` : ''}</label>`;
const text = (name, value, attrs = '') => `<input type="text" data-field="${name}" value="${esc(value ?? '')}" ${attrs}>`;
const area = (name, value, rows = 3, attrs = '') => `<textarea data-field="${name}" rows="${rows}" ${attrs}>${esc(value ?? '')}</textarea>`;
const num = (name, value, min, max) => `<input type="number" data-field="${name}" value="${esc(value)}" min="${min}" ${max != null ? `max="${max}"` : ''} step="1" inputmode="numeric">`;
const range = ([lo, hi], plus = false) => `${lo === hi ? lo : `${lo}–${hi}`}${plus ? '+' : ''}`;
const titleText = () => open.draft.name ? L('headingNamed', '{{value0}}: {{value1}}', { value0: open.heading, value1: open.draft.name }) : open.heading;

// "3 (standard)" and friends, plus phases: the band's Resilience, as words.
function resilienceText(tl, phases) {
    const n = clampTl(tl);
    const base = n <= 3 ? L('resStandard', '3 (standard)') : n <= 6 ? L('resAdvanced', '8 (advanced)') : L('resPerPhase', '8 per phase');
    return phases > 1 ? L('resPhases', '{{value0}}, {{value1}} phases', { value0: base, value1: phases }) : base;
}

function render() {
    const { dialog, step } = open;
    const scroll = dialog.querySelector('.npc-wizard-body')?.scrollTop || 0;
    const { errors, warnings, nameMissing } = validateCreature(open.draft);
    dialog.innerHTML = `
        <header class="npc-wizard-head">
            <div><p class="enc-kicker">${esc(L('kicker', 'Bestiary'))}</p><h2 id="npc-wizard-title">${esc(titleText())}</h2></div>
            <button type="button" class="btn btn-ghost" data-wiz="close" aria-label="${esc(L('close', 'Close'))}">✕</button>
        </header>
        <ol class="npc-wizard-steps">${STEPS.map((s, i) => `<li><button type="button" class="btn ${i === step ? 'btn-gold' : 'btn-ghost'}" data-wiz="goto" data-step="${i}" ${i === step ? 'aria-current="step"' : ''}>${i + 1}. ${esc(s.label())}</button></li>`).join('')}</ol>
        ${open.draft.origin?.card ? `<p class="npc-wizard-origin">${open.draft.origin.region
            ? L('originRegion', 'Drawn from the {{value0}} in {{value1}}. The card fills a starting point; change anything.', { value0: `<strong>${esc(open.draft.origin.card)}</strong>`, value1: esc(open.draft.origin.region) })
            : L('origin', 'Drawn from the {{value0}}. The card fills a starting point; change anything.', { value0: `<strong>${esc(open.draft.origin.card)}</strong>` })}</p>` : ''}
        <div class="npc-wizard-body">${renderStep(STEPS[step].id)}</div>
        <div class="npc-wizard-checks" aria-live="polite">${renderChecks(errors, warnings, step === STEPS.length - 1, nameMissing)}</div>
        <footer class="npc-wizard-foot">
            <button type="button" class="btn btn-secondary" data-wiz="back" ${step === 0 ? 'disabled' : ''}>${esc(L('back', '← Back'))}</button>
            <span class="enc-muted">${esc(L('stepOf', 'Step {{value0}} of {{value1}}', { value0: step + 1, value1: STEPS.length }))}</span>
            ${step < STEPS.length - 1
                ? `<button type="button" class="btn btn-gold" data-wiz="next">${esc(L('next', 'Next →'))}</button>`
                : `<button type="button" class="btn btn-gold" data-wiz="save" ${errors.length ? 'disabled' : ''}>${esc(open.editing ? L('saveChanges', 'Save changes') : L('addToBestiary', 'Add to bestiary'))}</button>`}
        </footer>`;
    const body = dialog.querySelector('.npc-wizard-body');
    if (body) body.scrollTop = scroll;
}

function renderChecks(errors, warnings, full, nameMissing = false) {
    if (!errors.length && !warnings.length) return full ? `<p class="npc-ok">${esc(L('ready', '✓ Ready: this stat block meets the SRD’s rules.'))}</p>` : '';
    // Mid-wizard, flag only what the current step can fix; the review shows all.
    // validateCreature puts the missing-name error first.
    const holdName = nameMissing && !(open.step === 0 && open.dirty);
    const shown = full ? [...errors, ...warnings] : errors.filter((e, i) => !(holdName && i === 0)).slice(0, 2);
    if (!shown.length) return '';
    return `<ul>${errors.filter(e => shown.includes(e)).map(e => `<li class="npc-error">✕ ${esc(e)}</li>`).join('')}${full ? warnings.map(w => `<li class="npc-warn">⚠ ${esc(w)}</li>`).join('') : ''}</ul>`;
}

function renderStep(id) {
    const d = open.draft;
    const tl = clampTl(d.tl);
    const band = TL_BANDS[tl];
    if (id === 'concept') {
        const categories = CATEGORIES.includes(d.category) ? CATEGORIES : [...CATEGORIES, d.category];
        return `<p class="enc-muted">${esc(L('conceptIntro', 'Name what it is and what part of the world it stands for. Only the name is required.'))}</p>
            <div class="npc-grid">
                ${field(esc(L('nameRequired', 'Name *')), text('name', d.name, 'maxlength="80" required'))}
                ${field(esc(L('category', 'Category')), `<select data-field="category">${categories.map(c => `<option value="${esc(c)}" ${c === d.category ? 'selected' : ''}>${esc(categoryLabel(c))}</option>`).join('')}</select>`)}
            </div>
            ${field(esc(L('summary', 'At a glance')), text('summary', d.summary, 'maxlength="200"'), esc(L('summaryHint', 'One sentence you could read aloud.')))}
            ${field(esc(L('lore', 'Lore')), area('lore', d.lore, 3))}
            <div class="npc-grid">
                ${field(esc(L('wants', 'Wants')), area('wants', d.wants, 2))}
                ${field(esc(L('carries', 'Carries')), area('carries', d.carries, 2))}
                ${field(esc(L('boundBy', 'Bound by')), area('debt', d.debt, 2))}
                ${field(esc(L('price', 'Price')), area('price', d.price, 2), esc(L('priceHint', 'What it costs to deal with them.')))}
                ${field(esc(L('locations', 'Locations')), text('locations', d.locations), esc(L('commaSeparated', 'Comma-separated.')))}
                ${field(esc(L('connections', 'Connections')), text('connections', d.connections), esc(L('connectionsHint', 'Factions, patrons, people. Comma-separated.')))}
            </div>
            ${field(esc(L('tags', 'Tags')), text('tags', (d.tags || []).join(', ')), esc(L('tagsHint', 'From the card’s subtitle, or your own. Comma-separated.')))}
            ${field(esc(L('secret', 'GM secret')), area('secret', d.secret, 2), esc(L('secretHint', 'Shown only to the GM.')))}`;
    }
    if (id === 'threat') {
        const phases = phasesForTl(tl);
        const resilience = d.puzzle || tl === 10 ? L('nonePuzzle', 'None (puzzle)') : resilienceText(tl, phases);
        const tempo = tl === 7 ? L('tempo7', 'One offensive activation per exchange; Relentless Assault in the final phase.')
            : tl === 8 ? L('tempo8', 'One offensive activation per exchange; Relentless Assault on a visible trigger you announce.')
            : L('tempo', 'One offensive activation per exchange.');
        return `<p class="enc-muted">${esc(L('threatIntro', 'Threat Level is the whole rating. It sets how hard the thing hits, how big its pools are, and how much it absorbs.'))}</p>
            ${field(esc(L('threatLevel', 'Threat Level')), `<select data-field="tl">${Object.keys(TL_BANDS).map(n => `<option value="${n}" ${Number(n) === tl ? 'selected' : ''}>${esc(L('tlOption', 'TL {{value0}} · {{value1}}: {{value2}}', { value0: n, value1: roleLabel(Number(n)), value2: tlWhatLabel(Number(n)) }))}</option>`).join('')}</select>`)}
            <dl class="npc-band">
                <dt>${esc(L('role', 'Role'))}</dt><dd>${esc(roleLabel(tl))}</dd>
                <dt>${esc(L('keyAttributes', 'Key Attributes'))}</dt><dd>${range(band.attribute, tl === 10)}</dd>
                <dt>${esc(L('harmDeals', 'Harm it deals'))}</dt><dd>${range(band.harm, tl === 10)}</dd>
                <dt>${esc(L('dicePools', 'Dice pools'))}</dt><dd>${range(band.pool)}</dd>
                <dt>${esc(L('resilience', 'Resilience'))}</dt><dd>${esc(resilience)}</dd>
                ${tl >= 7 ? `<dt>${esc(L('tempoLabel', 'Tempo'))}</dt><dd>${esc(tempo)}</dd>` : ''}
                ${d.category === 'spirit' ? `<dt>${esc(L('leash', 'Leash'))}</dt><dd>${esc(L('leashValue', 'Binder’s Spirit + {{value0}} (Cap {{value0}})', { value0: spiritCap(tl) }))}</dd>` : ''}
            </dl>
            <label class="npc-check"><input type="checkbox" data-field="puzzle" ${d.puzzle || tl === 10 ? 'checked' : ''} ${tl === 10 ? 'disabled' : ''}> <span><strong>${esc(L('puzzleTitle', 'A puzzle, not a fight.'))}</strong> ${esc(L('puzzleBody', 'No Resilience: Harm cannot end it.'))} ${esc(tl === 10 ? L('puzzleTl10', 'Every TL 10 Avatar or Power is one.') : L('puzzleAnyTl', 'Available at any TL.'))}</span></label>
            ${d.puzzle || tl === 10 ? field(esc(L('resolutionRequired', 'Resolution *')), area('resolution', d.resolution, 3), esc(L('resolutionHint', 'A bargain, a true name, a witness, a debt paid: how this ends.'))) : ''}
            ${field(esc(L('timer', 'Timer (optional)')), text('timer', d.timer), esc(L('timerHint', 'A named clock of 4, 6, 8 or 10 segments, and what happens when it fills.')))}`;
    }
    if (id === 'numbers') {
        const defaults = bandDefaults(tl);
        return `<p class="enc-muted">${esc(L('numbersIntro', 'Starting points read off TL {{value0}}. Move any of them when the fiction wants it; Resilience follows the TL.', { value0: tl }))}</p>
            <div class="npc-grid">
                ${field(esc(L('keyAttribute', 'Key Attribute')), `<select data-field="key_attribute">${ATTRIBUTES.map(a => `<option value="${a}" ${a === d.key_attribute ? 'selected' : ''}>${esc(attributeLabel(a))}</option>`).join('')}</select>`)}
                ${field(esc(L('harmDeals', 'Harm it deals')), num('harm', d.harm, 0, 12), esc(L('harmHint', 'TL {{value0}} band: {{value1}}. Light weapon 1–2, standard 2–3, heavy 3–4.', { value0: tl, value1: range(band.harm, tl === 10) })))}
                ${field(esc(L('armorStep', 'Armor Step')), `<select data-field="armor">${ARMOR_NAMES.map((name, i) => `<option value="${i}" ${i === Number(d.armor) ? 'selected' : ''}>${i} · ${esc(armorStepLabel(i))}${i >= 4 ? ` ${esc(L('armorRare', '(Tier III / Guide+)'))}` : ''}</option>`).join('')}</select>`, esc(L('armorHint', 'Light: leather. Medium: chain. Heavy: plate or thick hide.')))}
                ${field(esc(L('fatigueTrack', 'Fatigue track')), num('fatigue', d.fatigue, 1, 12), esc(L('fatigueHint', 'The key Attribute’s rating; TL {{value0}} default {{value1}}.', { value0: tl, value1: defaults.fatigue })))}
            </div>
            ${field(esc(L('dice', 'Dice')), text('dice', d.dice, `placeholder="${esc(L('dicePlaceholder', 'Melee 4d (Body 3 + Melee 1)'))}"`), esc(L('diceHint', 'Only list what will actually be rolled. A printed pool is a competence reference; adversaries never roll against players.')))}`;
    }
    if (id === 'moves') {
        const signatureOk = tl >= 5;
        return `<h3 class="npc-sub">${esc(L('specials', 'Special abilities'))}</h3>
            <p class="enc-muted">${esc(L('specialsHint', 'One or two. Charge, Poison, Fear Aura, Regeneration, Spellcasting (Low Rite)…'))}</p>
            ${(d.specials || []).map((s, i) => `<div class="npc-row" data-list="specials" data-index="${i}">
                ${field(esc(L('name', 'Name')), `<input type="text" data-item="name" value="${esc(s.name)}">`)}
                ${field(esc(L('whatItDoes', 'What it does')), `<textarea data-item="text" rows="2">${esc(s.text)}</textarea>`)}
                <button type="button" class="btn btn-ghost" data-wiz="remove" aria-label="${esc(L('removeAbility', 'Remove ability'))}">✕</button></div>`).join('')}
            <button type="button" class="btn btn-secondary" data-wiz="add" data-list="specials">${esc(L('addSpecial', '+ Special ability'))}</button>
            <h3 class="npc-sub">${esc(L('sbMoves', 'Story Beat moves'))}</h3>
            <p class="enc-muted">${esc(L('sbMovesHint', 'The creature’s personality in mechanical form: write moves only this thing would make. Two to {{value0}}; 1 SB is a jab, 2 turns the scene, 3 changes the situation.', { value0: maxMoves(tl) }))} ${esc(signatureOk ? L('signatureOpen', 'One Signature move, once per scene, costs 4 or 5. A Follow-through is free.') : L('signatureLocked', 'One Signature move, once per scene, costs 3 below TL 5. A Follow-through is free.'))}</p>
            <datalist id="npc-move-tags">${FUNCTION_TAGS.map(t => `<option value="${t}">`).join('')}</datalist>
            ${(d.sb_spends || []).map((m, i) => `<div class="npc-row npc-move" data-list="sb_spends" data-index="${i}">
                ${field(esc(L('cost', 'Cost')), `<select data-item="cost"><option value="0" ${m.follow_through ? 'selected' : ''}>${esc(L('followThrough', 'Free · Follow-through'))}</option>${['1', '2', '3', ...(signatureOk ? ['4', '5'] : ['3s'])].map(c => `<option value="${c}" ${!m.follow_through && c === (m.signature && Number(m.cost) === 3 && !signatureOk ? '3s' : String(m.cost)) ? 'selected' : ''}>${parseInt(c, 10)} SB${c === '3s' || Number(c) >= 4 ? ` · ${esc(L('signature', 'Signature'))}` : ''}</option>`).join('')}</select>`)}
                ${field(esc(L('tag', 'Tag')), `<input type="text" data-item="tag" list="npc-move-tags" value="${esc(m.tag || '')}" placeholder="TACTICS">`)}
                ${field(esc(L('name', 'Name')), `<input type="text" data-item="name" value="${esc(m.name)}">`)}
                ${field(esc(L('effect', 'Effect')), `<textarea data-item="effect" rows="2">${esc(m.effect)}</textarea>`)}
                <button type="button" class="btn btn-ghost" data-wiz="remove" aria-label="${esc(L('removeMove', 'Remove move'))}">✕</button></div>`).join('')}
            <button type="button" class="btn btn-secondary" data-wiz="add" data-list="sb_spends">${esc(L('addMove', '+ SB move'))}</button>`;
    }
    return renderReview();
}

function renderReview() {
    const d = open.draft;
    const record = creatureFromDraft(d, { id: d.id || 'preview', now: d.created || 0 });
    const lines = [
        ['TL', `${record.tl} · ${roleLabel(record.tl)}`],
        [L('attributes', 'Attributes'), [attributeLabel(record.key_attribute), record.dice].filter(Boolean).join(' · ')],
        [L('harm', 'Harm'), record.harm],
        [L('fatigue', 'Fatigue'), record.fatigue],
        [L('resilience', 'Resilience'), record.resolution !== undefined ? L('nonePuzzle', 'None (puzzle)') : resilienceText(record.tl, phasesForTl(record.tl))],
        [L('armor', 'Armor'), L('armorValue', '{{value0}} (Step {{value1}})', { value0: armorStepLabel(record.armor), value1: record.armor })],
        [L('timerLabel', 'Timer'), record.timer],
        [L('resolution', 'Resolution'), record.resolution],
        [L('leash', 'Leash'), record.leash === undefined ? undefined : L('leashReview', 'Your Spirit + {{value0}} (TL {{value1}} converts to Cap {{value0}}).', { value0: spiritCap(record.tl), value1: record.tl })],
    ].filter(([, v]) => v !== undefined && v !== '');
    const encounters = (getState().encounters || []).filter(e => !e.archived && !e.trackerSession && e.status !== 'resolved');
    return `<article class="npc-statblock">
            <p class="enc-kicker">${esc(categoryLabel(record.category))}</p>
            <h3>${esc(record.name || L('unnamed', 'Unnamed'))}</h3>
            ${record.summary ? `<p><em>${esc(record.summary)}</em></p>` : ''}
            <dl class="npc-band">${lines.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(String(v))}</dd>`).join('')}</dl>
            ${record.specials.length ? `<h4>${esc(L('special', 'Special'))}</h4><ul>${record.specials.map(s => `<li><strong>${esc(s.name)}</strong>${s.text ? ` — ${esc(s.text)}` : ''}</li>`).join('')}</ul>` : ''}
            ${record.sb_spends.length ? `<h4>${esc(L('sbMovesShort', 'SB moves'))}</h4><ul>${record.sb_spends.map(m => `<li><strong>${m.follow_through ? esc(L('followThrough', 'Free · Follow-through')) : `${m.cost} SB`}${m.signature ? ` · ${esc(L('signature', 'Signature'))}` : ''}</strong> ${esc(m.name)}${m.effect ? ` — ${esc(m.effect)}` : ''}</li>`).join('')}</ul>` : ''}
        </article>
        ${encounters.length ? field(esc(L('alsoAdd', 'Also add to an encounter')), `<select data-field="_encounter"><option value="">${esc(L('bestiaryOnly', 'Bestiary only'))}</option>${encounters.map(e => `<option value="${esc(e.id)}" ${String(e.id) === String(d._encounter || '') ? 'selected' : ''}>${esc(e.title || L('untitledEncounter', 'Untitled encounter'))}</option>`).join('')}</select>`, esc(L('alsoAddHint', 'Draft encounters only; a running encounter takes new creatures in its tracker.'))) : ''}
        <p class="enc-muted">${esc(open.editing ? L('saveReplaces', 'Saving replaces this creature in your bestiary. Encounters that already use it keep their copy.') : L('saveJoins', 'Saved creatures join the shared bestiary under “Your creatures”, for the encounter builder, the editor, the tracker and adventures.'))}</p>`;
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
        item[target.dataset.item] = target.dataset.item === 'cost' ? parseInt(target.value, 10) : target.value; // '3s' is a 3 SB Signature
        if (target.dataset.item === 'cost') { item.signature = target.value === '3s' || item.cost >= 4; item.follow_through = item.cost === 0; }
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
        for (const m of d.sb_spends) if (Number(m.cost) >= 4 && tl < 5) { m.cost = 3; m.signature = true; }
        render();
        return;
    }
    if (name === 'puzzle') { d.puzzle = target.checked; render(); return; }
    if (name === 'tags') d.tags = target.value.split(',').map(t => t.trim()).filter(Boolean);
    else if (['harm', 'fatigue', 'armor'].includes(name)) d[name] = target.value === '' ? '' : Number(target.value);
    else d[name] = target.value;
    if (name === 'name') { const title = open.dialog.querySelector('#npc-wizard-title'); if (title) title.textContent = titleText(); }
    if (name === 'category' && event.type === 'change') render();
    else if (event.type === 'change') refreshChecks();
}

function refreshChecks() {
    const { errors, warnings, nameMissing } = validateCreature(open.draft);
    const last = open.step === STEPS.length - 1;
    const box = open.dialog.querySelector('.npc-wizard-checks');
    if (box) box.innerHTML = renderChecks(errors, warnings, last, nameMissing);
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
    if (!canActAsGM()) return showToast(gmOnly(), 'error');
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
    showToast(addedTo
        ? L('savedAndAdded', '{{value0}} saved to the bestiary and added to {{value1}}.', { value0: record.name, value1: addedTo })
        : L('saved', '{{value0}} saved to the bestiary.', { value0: record.name }), 'success');
    try { onSaved?.(record); } catch (error) { console.warn('[NPC wizard] onSaved failed', error); }
}

export default { openNpcWizard, closeNpcWizard };
