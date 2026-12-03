/**
 * Path wizard: choose a magic path and get what it needs, in two steps.
 *
 *  1. Choose — every path, with what it requires and whether this character
 *     is ready ("Ready", "Needs 6 XP", "Needs a Patron").
 *  2. Learn — the checklist for that path: what is already on the sheet, what
 *     XP will buy (talents, ratings, Symbols, each with its cost), and the
 *     choices only the player can make (a Patron, a Symbol's Patron). It shows
 *     the spend against unspent XP, then applies it all at once.
 *
 * Nothing is granted for free: the talents are added to the sheet with their
 * XP cost, the same as buying them in the editor.
 */
import { t as i18nText } from '@core/i18n.js';
import { escHtml } from '@core/utils.js';
import { getState } from '@core/state.js';
import { checkPath, planPath, requirementSummary, xpAvailable } from '../path-requirements.js';

const L = (key, fallback, params = null) => i18nText(`feature.spellcraft.pathWizard.${key}`, params, fallback);

let overlay = null;
let ctx = null; // { char, meta, apply, onClose, path, choices, returnFocus }

function patronList() {
    return (getState().patrons?.cosmic || [])
        .map(p => ({ id: p.id, name: p.name || p.title || p.id }))
        .sort((a, b) => a.name.localeCompare(b.name));
}

function statusFor(char, id) {
    if (id === (char.magicPath || 'none')) return { tone: 'is-current', text: L('current', 'Your path') };
    const check = checkPath(char, id);
    if (check.ok) return { tone: 'is-ready', text: L('ready', 'Ready') };
    const needsChoice = check.missing.find(m => m.type === 'patron');
    const parts = [];
    if (check.xp) parts.push(L('needsXp', 'Needs {{value0}} XP', { value0: check.xp }));
    if (needsChoice) parts.push(L('needsPatron', 'Needs a Patron'));
    return { tone: 'is-needs', text: parts.join(' · ') };
}

function chooseStep() {
    const { char, meta } = ctx;
    const ids = Object.keys(meta).filter(id => id !== 'none');
    return `
        <p class="pw-lead">${escHtml(L('chooseLead', 'Each path is opened by a talent, a skill or a Symbol. Pick one to see what {{value0}} already has and what it would cost.', { value0: char.name || L('thisCharacter', 'this character') }))}</p>
        <p class="pw-xp">${escHtml(L('unspent', 'Unspent XP: {{value0}}', { value0: xpAvailable(char) }))}</p>
        <div class="pw-grid">
            ${ids.map(id => {
                const m = meta[id];
                const s = statusFor(char, id);
                return `
                <button type="button" class="pw-path ${s.tone}" data-pw="pick" data-path="${escHtml(id)}">
                    <span class="pw-path-head"><span aria-hidden="true">${escHtml(m.icon)}</span> <strong>${escHtml(m.label)}</strong></span>
                    <span class="pw-path-req">${escHtml(requirementSummary(id).join(' · '))}</span>
                    <span class="pw-status">${escHtml(s.text)}</span>
                </button>`;
            }).join('')}
        </div>
        ${char.magicPath && char.magicPath !== 'none' ? `<div class="pw-foot"><button type="button" class="btn btn-sm btn-ghost" data-pw="set-none">${escHtml(L('setAside', 'Set magic aside (talents stay on the sheet)'))}</button></div>` : ''}`;
}

function itemLine(m, ok) {
    let note = '';
    if (!ok) {
        if (m.type === 'talent' || m.type === 'anyTalent') note = L('willLearn', 'learn it: {{value0}} XP', { value0: m.cost });
        else if (m.type === 'attr' || m.type === 'skill' || m.type === 'anySkill') note = L('willRaise', 'raise {{value0}} → {{value1}}: {{value2}} XP', { value0: m.from, value1: m.to, value2: m.cost });
        else if (m.type === 'symbol') note = L('willSymbol', 'choose a Patron below: {{value0}} XP', { value0: m.cost });
        else if (m.type === 'patron') note = L('willPatron', 'choose below');
    }
    return `<li class="${ok ? 'is-met' : 'is-missing'}"><span aria-hidden="true">${ok ? '✓' : '○'}</span> ${escHtml(m.label)}${note ? ` <span class="pw-note">— ${escHtml(note)}</span>` : ''}</li>`;
}

function learnStep() {
    const { char, meta, path, choices } = ctx;
    const m = meta[path] || {};
    const plan = planPath(char, path, choices);
    const check = plan.check;
    const avail = xpAvailable(char);
    // Until the player has made their choices, show what the whole path will cost.
    const spend = plan.unresolved.length ? check.xp : plan.spend;
    const over = spend - avail;
    const patrons = patronList();
    const needPatron = check.missing.some(x => x.type === 'patron');
    const needSymbol = check.missing.some(x => x.type === 'symbol');
    const capped = plan.unresolved.filter(u => u.reason === 'cap');
    const blocked = plan.unresolved.length > 0;
    const patronSelect = (id, value, label) => `
        <label class="pw-choice">${escHtml(label)}
            <select id="${id}">
                <option value="">${escHtml(L('pickPatron', '— choose a Patron —'))}</option>
                ${patrons.map(p => `<option value="${escHtml(p.id)}" ${p.id === value ? 'selected' : ''}>${escHtml(p.name)}</option>`).join('')}
            </select>
        </label>`;
    return `
        <h3 class="pw-title"><span aria-hidden="true">${escHtml(m.icon || '')}</span> ${escHtml(m.label || path)}</h3>
        <p class="pw-lead">${escHtml(m.description || '')}</p>
        <h4 class="pw-sub">${escHtml(L('needs', 'What it needs'))}</h4>
        <ul class="pw-list">${check.met.map(x => itemLine(x, true)).join('')}${check.missing.map(x => itemLine(x, false)).join('')}</ul>
        ${needPatron ? patronSelect('pw-patron', choices.patron, L('patron', 'Patron')) : ''}
        ${needSymbol ? patronSelect('pw-symbol', (choices.symbols || [])[0], L('symbolOf', 'Symbol of')) : ''}
        ${needPatron || needSymbol ? (patrons.length ? '' : `<p class="pw-warn">${escHtml(L('noPatrons', 'No Patrons are loaded yet. Open the Patrons page once, then come back.'))}</p>`) : ''}
        ${capped.map(u => `<p class="pw-warn">${escHtml(L('capped', '{{value0}} cannot go above {{value1}}. Raise {{value1}} on the character sheet first.', { value0: u.label, value1: u.attr[0].toUpperCase() + u.attr.slice(1) }))}</p>`).join('')}
        <p class="pw-xp ${over > 0 ? 'is-over' : ''}" role="status">
            ${escHtml(spend
                ? L('spend', 'This spends {{value0}} XP of {{value1}} unspent.', { value0: spend, value1: avail })
                : L('free', 'Nothing to buy: {{value0}} already has what this path needs.', { value0: char.name || '' }))}
            ${blocked && !capped.length ? `<br>${escHtml(L('chooseFirst', 'Make the choice above to continue.'))}` : ''}
            ${over > 0 ? `<br>${escHtml(L('over', '{{value0}} XP over budget. Take it only if the GM allows.', { value0: over }))}` : ''}
        </p>
        <div class="pw-foot">
            <button type="button" class="btn btn-sm btn-ghost" data-pw="back">${escHtml(L('back', '← All paths'))}</button>
            <button type="button" class="btn btn-sm btn-primary" data-pw="apply" ${blocked ? 'disabled' : ''}>${escHtml(spend ? L('learnAndTake', 'Learn and take this path') : L('take', 'Take this path'))}</button>
        </div>`;
}

function draw() {
    if (!overlay || !ctx) return;
    const body = overlay.querySelector('.pw-body');
    body.innerHTML = ctx.path ? learnStep() : chooseStep();
    overlay.querySelector('.pw-step').textContent = ctx.path ? L('step2', 'Step 2 of 2 — Learn') : L('step1', 'Step 1 of 2 — Choose');
    (body.querySelector('[data-pw="apply"]:not([disabled])') || body.querySelector('.pw-path.is-ready, .pw-path') || body.querySelector('button'))?.focus({ preventScroll: true });
}

function apply() {
    const { char, path, choices } = ctx;
    const plan = planPath(char, path, choices);
    if (plan.unresolved.length) return;
    const over = plan.spend - xpAvailable(char);
    if (over > 0 && !confirm(L('confirmOver', '{{value0}} XP over budget. Take the path anyway? (The GM may allow it.)', { value0: over }))) return;
    const ok = ctx.apply(plan.updates, { path, spend: plan.spend });
    if (ok !== false) closePathWizard();
}

function onClick(e) {
    const btn = e.target.closest('[data-pw]');
    if (!btn) { if (e.target === overlay) closePathWizard(); return; }
    const act = btn.dataset.pw;
    if (act === 'pick') { ctx.path = btn.dataset.path; ctx.choices = {}; draw(); }
    else if (act === 'back') { ctx.path = null; draw(); }
    else if (act === 'apply') apply();
    else if (act === 'close') closePathWizard();
    else if (act === 'set-none') { if (ctx.apply({ magicPath: 'none' }, { path: 'none', spend: 0 }) !== false) closePathWizard(); }
}

function onChange(e) {
    if (e.target.id === 'pw-patron') { ctx.choices.patron = e.target.value; draw(); }
    if (e.target.id === 'pw-symbol') { ctx.choices.symbols = e.target.value ? [e.target.value] : []; draw(); }
}

function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); closePathWizard(); }
}

/**
 * Open the wizard.
 * @param {{ char:object, meta:object, path?:string, apply:(updates:object, info:object)=>boolean|void, onClose?:Function }} options
 *   meta: PATH_META (icon, label, description per path). apply: save the updates.
 */
export function openPathWizard({ char, meta, path = null, apply: save, onClose } = {}) {
    if (!char || !meta || typeof save !== 'function') return;
    closePathWizard();
    ctx = { char, meta, apply: save, onClose, path: path && path !== 'none' ? path : null, choices: {}, returnFocus: document.activeElement };
    overlay = document.createElement('div');
    overlay.className = 'pw-overlay';
    overlay.innerHTML = `
        <div class="pw-card" role="dialog" aria-modal="true" aria-labelledby="pw-heading">
            <header class="pw-header">
                <div><h2 id="pw-heading">${escHtml(L('title', '🧭 Path wizard'))}</h2><span class="pw-step"></span></div>
                <button type="button" class="btn btn-sm btn-ghost" data-pw="close" aria-label="${escHtml(L('close', 'Close'))}">✕</button>
            </header>
            <div class="pw-body"></div>
        </div>`;
    overlay.addEventListener('click', onClick);
    overlay.addEventListener('change', onChange);
    overlay.addEventListener('keydown', onKey);
    document.body.appendChild(overlay);
    draw();
    // Patrons may not be loaded yet; load them and redraw if a choice needs them.
    if (!patronList().length) {
        import('@features/patrons/index.js').then(m => m.loadPatronData?.()).then(() => { if (overlay) draw(); }).catch(() => {});
    }
}

export function closePathWizard() {
    if (!overlay) return;
    overlay.remove();
    overlay = null;
    const done = ctx?.onClose;
    const back = ctx?.returnFocus;
    ctx = null;
    done?.();
    back?.focus?.({ preventScroll: true });
}
