/**
 * Greater Rite tracker (The Gray Wanderer's Grimoire).
 *
 * Keeps one rite's tally for the circle: the stage it stands in, the
 * Unraveling, Anchor stops, the Story Beat cap, lent Resonances and Concord.
 * The rolls themselves are made at the table; this panel records their
 * outcomes. The rules live in ../greater-rites-rules.js; the rite catalogue in
 * data/greater_rites.json (exported from the Grimoire). A client whose data
 * file lists no rites still tracks a custom rite.
 *
 * State is saved on the character as `greaterRite`.
 */

import { getCharacterData, saveCharacter } from '@features/spellcraft/index.js';
import { escHtml } from '@core/utils.js';
import { showToast } from '@components/Toast.js';
import * as rules from '../greater-rites-rules.js';

const DATA_PATH = './data/greater_rites.json';
let catalogCache = null;

async function loadCatalog() {
    if (catalogCache) return catalogCache;
    try {
        const response = await fetch(DATA_PATH);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        catalogCache = { procedure: { ...rules.DEFAULT_PROCEDURE, ...(data.procedure || {}) }, rites: Array.isArray(data.rites) ? data.rites : [] };
    } catch (e) {
        console.warn('Greater Rites: no rite catalogue; custom rites only.', e);
        catalogCache = { procedure: { ...rules.DEFAULT_PROCEDURE }, rites: [] };
    }
    return catalogCache;
}

function save(state) {
    saveCharacter({ greaterRite: state });
}

function segments(state) {
    let html = '';
    for (let i = 0; i < state.max; i++) {
        const filled = i < state.unraveling;
        html += `<span style="display:inline-block;width:1.4rem;height:1.4rem;margin-inline-end:0.2rem;border:1px solid var(--border);border-radius:3px;background:${filled ? 'var(--red)' : 'transparent'};"></span>`;
    }
    return `<div role="meter" aria-label="Unraveling" aria-valuemin="0" aria-valuemax="${state.max}" aria-valuenow="${state.unraveling}" style="margin:0.3rem 0;">${html} <strong>${state.unraveling}/${state.max}</strong></div>`;
}

function setupForm(catalog) {
    const options = catalog.rites.map(r => `<option value="${escHtml(r.id)}">${escHtml(r.name)} (circle of ${r.circleMin}+)</option>`).join('');
    const none = catalog.rites.length ? '' : `<p style="font-size:0.75rem;color:var(--text3);">The eight Greater Rites are written in <em>The Gray Wanderer's Grimoire</em>. Enter your rite's stages here: three to five, the last its Culmination, each Working DV from 2 to 5.</p>`;
    return `
        <div class="card" style="padding:0.8rem;">
            <h3 style="margin-top:0;">Begin a Greater Rite</h3>
            <p style="font-size:0.75rem;color:var(--text2);">A Greater Rite needs a circle, takes time, moves in stages and is opposed by its Unraveling. The Celebrant must be Tier III and walk a road; the rest of the circle needs only to stand in it. Never more than eight.</p>
            ${none}
            <div style="display:grid;gap:0.5rem;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));">
                <label>Rite
                    <select id="gr-rite" class="input">${options}<option value="custom">A rite of your own…</option></select>
                </label>
                <label>Custom name <input id="gr-custom-name" class="input" type="text" placeholder="Name of the rite"></label>
                <label>Custom Working DVs, stage by stage <input id="gr-custom-dvs" class="input" type="text" value="3, 4, 4, 5" aria-describedby="gr-dv-help"></label>
                <label>Custom Resonances <input id="gr-custom-res" class="input" type="text" placeholder="Patrons, comma-separated"></label>
                <label>Custom Concord pair <input id="gr-custom-concord" class="input" type="text" placeholder="Two rival Patrons, comma-separated"></label>
                <label>Anchors in the circle <input id="gr-anchors" class="input" type="number" min="0" max="7" value="2"></label>
            </div>
            <p id="gr-dv-help" style="font-size:0.65rem;color:var(--text3);">The last stage is the Culmination. DVs stay on the 2–5 ladder.</p>
            <div style="display:flex;flex-wrap:wrap;gap:0.8rem;font-size:0.8rem;margin:0.4rem 0;">
                <label><input id="gr-hour" type="checkbox" checked> The Culmination falls in the Hour</label>
                <label><input id="gr-liturgy-miss" type="checkbox"> The Liturgy was learned wrong</label>
                <label><input id="gr-echo-closed" type="checkbox"> An attempt here was closed early</label>
                <label><input id="gr-echo-rite" type="checkbox"> A rite of this kind was completed here</label>
            </div>
            <button type="button" class="btn btn-primary" data-gr="begin">Begin the rite</button>
        </div>`;
}

function stageDetail(def, state) {
    const stage = rules.currentStage(state);
    const src = def?.stages?.[state.stageIndex];
    const working = stage.working ? `${escHtml(stage.working.roll || 'Working')} · DV ${stage.working.dv}` : '';
    const pos = stage.culmination
        ? (state.inHour ? 'In the Hour: +1 Position, never past Controlled.' : 'Outside the Hour: the Unraveling advances 2 when the Culmination begins.')
        : '';
    return `
        <div style="border-inline-start:3px solid var(--gold);padding-inline-start:0.6rem;margin:0.5rem 0;">
            <div><strong>${escHtml(String(stage.number))}. ${escHtml(stage.title)}${stage.culmination ? ' (Culmination)' : ''}</strong> — Working: ${working}</div>
            ${pos ? `<div style="font-size:0.75rem;color:var(--text2);">${pos}</div>` : ''}
            ${src?.tasks ? `<div style="font-size:0.75rem;"><em>Tasks:</em> ${escHtml(src.tasks)}</div>` : ''}
            ${src?.partialCost ? `<div style="font-size:0.75rem;"><em>Partial cost:</em> ${escHtml(src.partialCost)}</div>` : ''}
            ${src?.interval ? `<div style="font-size:0.75rem;"><em>Interval:</em> ${escHtml(src.interval)}</div>` : ''}
        </div>`;
}

function activeView(state, def) {
    const stops = rules.anchorStopsLeft(state);
    const anchorOpts = Array.from({ length: stops + 1 }, (_, i) => `<option value="${i}">${i}</option>`).join('');
    const stage = rules.currentStage(state);
    const patrons = [...new Set([...(state.concord || []), ...(state.resonances || [])])];
    const lends = state.lends.map(l => `<li>${escHtml(l.member)}: ${escHtml(l.patron)} (+${l.dice} dice, ${l.obligation} Obligation)</li>`).join('');
    const sbLeft = state.procedure.storyBeatCapPerStage - state.stage.storyBeats;
    return `
        <div class="card" style="padding:0.8rem;">
            <h3 style="margin-top:0;">${escHtml(state.name)}</h3>
            <div style="font-size:0.75rem;color:var(--text2);">Stage ${state.stageIndex + 1} of ${state.stages.length} · ${state.anchors} Anchor${state.anchors === 1 ? '' : 's'} · ${state.inHour ? 'in the Hour' : 'outside the Hour'}${state.concord.length === 2 ? ` · Concord: ${escHtml(state.concord.join(' and '))}` : ''}</div>
            ${segments(state)}
            ${stageDetail(def, state)}
            <label style="font-size:0.8rem;">Anchors stopping the next advance (1 Fatigue each; ${stops} left this stage)
                <select id="gr-anchor-stops" class="input" style="width:auto;">${anchorOpts}</select>
            </label>
            <div style="margin-top:0.6rem;"><strong style="font-size:0.8rem;">Task</strong>
                <button type="button" class="btn btn-xs btn-secondary" data-gr="task" data-outcome="success">Success</button>
                <button type="button" class="btn btn-xs btn-secondary" data-gr="task" data-outcome="partial">Partial</button>
                <button type="button" class="btn btn-xs btn-secondary" data-gr="task" data-outcome="partial" data-named="1">Partial, cost it names</button>
                <button type="button" class="btn btn-xs btn-secondary" data-gr="task" data-outcome="miss">Miss</button>
            </div>
            <div style="margin-top:0.4rem;"><strong style="font-size:0.8rem;">Working</strong>
                ${stage.culmination && !state.stage.culminationBegun ? `<button type="button" class="btn btn-xs btn-gold" data-gr="culmination">Begin the Culmination</button>` : ''}
                <button type="button" class="btn btn-xs btn-primary" data-gr="working" data-outcome="success">Success</button>
                <button type="button" class="btn btn-xs btn-primary" data-gr="working" data-outcome="partial">Partial: a segment</button>
                <button type="button" class="btn btn-xs btn-primary" data-gr="working" data-outcome="partial" data-choice="cost">Partial: the listed cost</button>
                <button type="button" class="btn btn-xs btn-primary" data-gr="working" data-outcome="miss">Miss</button>
            </div>
            <div style="margin-top:0.4rem;"><strong style="font-size:0.8rem;">Trouble</strong>
                <button type="button" class="btn btn-xs btn-ghost" data-gr="sb" ${sbLeft > 0 ? '' : 'disabled'} title="No more than 1 SB in each stage may go to the Unraveling">Story Beat</button>
                <button type="button" class="btn btn-xs btn-ghost" data-gr="interruption">Interruption landed</button>
                <button type="button" class="btn btn-xs btn-ghost" data-gr="interval">Interval ran long</button>
            </div>
            <fieldset style="margin-top:0.6rem;border:1px solid var(--border);padding:0.5rem;">
                <legend style="font-size:0.8rem;">Lend a Resonance to this Working</legend>
                <input id="gr-lend-member" class="input" type="text" placeholder="Member" aria-label="Member lending the Resonance">
                <input id="gr-lend-patron" class="input" type="text" list="gr-patrons" placeholder="Patron" aria-label="Patron whose Resonance is lent">
                <datalist id="gr-patrons">${patrons.map(p => `<option value="${escHtml(p)}"></option>`).join('')}</datalist>
                <button type="button" class="btn btn-xs btn-secondary" data-gr="lend">Lend</button>
                <div style="font-size:0.65rem;color:var(--text3);">Once per member per rite. +2 dice outside the teamwork cap (+1 for an unlisted Patron), 2 Obligation, 3 in the Culmination.</div>
                ${lends ? `<ul style="font-size:0.75rem;margin:0.3rem 0 0;">${lends}</ul>` : ''}
            </fieldset>
            <div style="margin-top:0.6rem;display:flex;gap:0.4rem;">
                <button type="button" class="btn btn-xs btn-ghost" data-gr="close" ${state.stage.culminationBegun ? 'disabled' : ''}>Close the rite early</button>
            </div>
        </div>`;
}

function endedView(state, def) {
    const heading = { complete: state.inConcord ? 'Complete, in Concord' : 'Complete', unraveled: 'Unraveled', closed: 'Closed early' }[state.status];
    const parts = [];
    if (state.status === 'complete' && def?.toll) parts.push(`<p><strong>Toll.</strong> ${escHtml(def.toll)}</p>`);
    if (state.status === 'complete' && state.inConcord && def?.inConcord) parts.push(`<p><strong>In Concord.</strong> ${escHtml(def.inConcord)}</p>`);
    if (state.status === 'complete') parts.push('<p style="font-size:0.75rem;color:var(--text2);">The site keeps the rite\'s Echo: the next rite of this kind here starts its first stage already complete.</p>');
    if (state.status === 'unraveled' && def?.ifUnravels) parts.push(`<p><strong>If it unravels.</strong> ${escHtml(def.ifUnravels)}</p>`);
    return `
        <div class="card" style="padding:0.8rem;">
            <h3 style="margin-top:0;">${escHtml(state.name)}: ${heading}</h3>
            ${segments(state)}
            ${parts.join('')}
            <button type="button" class="btn btn-sm btn-secondary" data-gr="clear">Put the rite away</button>
        </div>`;
}

function logView(state) {
    const lines = state.log.slice(-12).reverse().map(l => `<li>${escHtml(l)}</li>`).join('');
    return `<details style="margin-top:0.6rem;" open><summary style="font-size:0.8rem;">What has happened</summary><ol reversed style="font-size:0.72rem;color:var(--text2);">${lines}</ol></details>`;
}

function value(el, id) {
    return el.querySelector(`#${id}`)?.value ?? '';
}

function checked(el, id) {
    return !!el.querySelector(`#${id}`)?.checked;
}

function list(text) {
    return String(text || '').split(',').map(s => s.trim()).filter(Boolean);
}

function begin(el, catalog) {
    const choice = value(el, 'gr-rite');
    let def = catalog.rites.find(r => r.id === choice);
    if (!def) {
        const dvs = list(value(el, 'gr-custom-dvs')).map(Number).filter(n => Number.isFinite(n));
        if (dvs.length < 2) {
            showToast('Give the rite at least two stages.', 'warning');
            return;
        }
        def = rules.customRite({
            name: value(el, 'gr-custom-name').trim() || 'A rite of our own',
            dvs,
            resonances: list(value(el, 'gr-custom-res')),
            concord: list(value(el, 'gr-custom-concord')),
        });
    }
    const state = rules.beginRite(def, {
        anchors: Number(value(el, 'gr-anchors')) || 0,
        inHour: checked(el, 'gr-hour'),
        liturgyMiss: checked(el, 'gr-liturgy-miss'),
        echoOfClosing: checked(el, 'gr-echo-closed'),
        echoOfRite: checked(el, 'gr-echo-rite'),
    }, catalog.procedure);
    save(state);
}

function act(el, button, state) {
    const anchors = Number(value(el, 'gr-anchor-stops')) || 0;
    const kind = button.dataset.gr;
    const outcome = button.dataset.outcome;
    switch (kind) {
        case 'task':
            return rules.resolveTask(state, outcome, { namedCost: button.dataset.named === '1', anchors });
        case 'working':
            return rules.resolveWorking(state, outcome, { gmChoice: button.dataset.choice || 'unraveling', anchors });
        case 'culmination':
            return rules.beginCulmination(state, { anchors });
        case 'sb': {
            const r = rules.spendStoryBeat(state, { anchors });
            if (!r.allowed) showToast('Only one Story Beat a stage may go to the Unraveling.', 'info');
            return r.state;
        }
        case 'interruption':
            return rules.interruptionLands(state, { anchors });
        case 'interval':
            return rules.overlongInterval(state, { anchors });
        case 'lend': {
            const r = rules.lendResonance(state, { member: value(el, 'gr-lend-member'), patron: value(el, 'gr-lend-patron'), anchors });
            if (!r.allowed) showToast(r.reason, 'warning');
            return r.state;
        }
        case 'close': {
            if (!window.confirm('Close the rite? Every member of the circle marks 2 Fatigue.')) return null;
            const r = rules.closeEarly(state);
            return r.state;
        }
        default:
            return null;
    }
}

export async function renderGreaterRites(el) {
    const catalog = await loadCatalog();
    const char = getCharacterData();
    const state = char?.greaterRite || null;
    const def = state ? catalog.rites.find(r => r.id === state.riteId) : null;

    if (!state) el.innerHTML = setupForm(catalog);
    else if (state.status === 'active') el.innerHTML = activeView(state, def) + logView(state);
    else el.innerHTML = endedView(state, def) + logView(state);

    // The wrapper is created fresh for each render, so this listener goes with it.
    el.addEventListener('click', (event) => {
        const button = event.target.closest('[data-gr]');
        if (!button || !el.contains(button)) return;
        const current = getCharacterData()?.greaterRite || null;
        if (button.dataset.gr === 'begin') return begin(el, catalog);
        if (button.dataset.gr === 'clear') {
            saveCharacter({ greaterRite: null });
            return;
        }
        if (!current) return;
        const next = act(el, button, current);
        if (next) save(next);
    });
}

export default { renderGreaterRites };
