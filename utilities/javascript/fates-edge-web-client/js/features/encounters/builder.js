/**
 * Encounter builder: pick adversaries from whatever bestiary is loaded, set
 * how many of each, read what the roster puts on the table, and save it as a
 * draft encounter (or add it to one).
 *
 * Rendering only. The roster lives in the encounters workspace's ui state and
 * is persisted per browser session; index.js owns the events.
 */

import { escHtml as esc } from '@core/utils.js';
import { OBJECTIVE_TYPES, DEFAULT_OBJECTIVE_TYPE, isCombatType } from '@core/objective-types.js';
import { categoryLabel, filterCreatures } from './workspace.js';
import { rosterReading, rosterToAdversaries } from './npc-rules.js';
import { usingSrdFallback } from './bestiary-registry.js';
import { fitToggle, previewFoes } from './fit-view.js';
import { fitSummary } from './fight-scaling.js';
import { translator, pluralTranslator, roleLabel, sourceLabel, objectiveLabel, fitLines } from './labels.js';

const L = translator('builder');
const P = pluralTranslator('builder');
const F = translator('fit');

export const BUILDER_STORAGE_KEY = 'fe-encounter-builder';

export function emptyBuilder() {
    return { title: '', location: '', stakes: '', type: DEFAULT_OBJECTIVE_TYPE, partySize: 4, scaleToParty: true, roster: [], targetId: '', search: '', tl: 'all', category: 'all', source: 'all' };
}

export function loadBuilder() {
    try {
        const saved = JSON.parse(sessionStorage.getItem(BUILDER_STORAGE_KEY) || 'null');
        if (saved && typeof saved === 'object' && Array.isArray(saved.roster)) return { ...emptyBuilder(), ...saved };
    } catch { /* ignore */ }
    return emptyBuilder();
}

export function saveBuilder(builder) {
    try { sessionStorage.setItem(BUILDER_STORAGE_KEY, JSON.stringify(builder)); } catch { /* ignore */ }
}

/** Add one of a creature to the roster (or one more of it). */
export function addToRoster(builder, key, count = 1) {
    const row = builder.roster.find(r => r.key === key);
    if (row) row.count = Math.min(99, row.count + count);
    else builder.roster.push({ key, count: Math.max(1, Math.min(99, count)) });
    return builder;
}

export function changeCount(builder, key, delta) {
    const row = builder.roster.find(r => r.key === key);
    if (!row) return builder;
    row.count = Math.min(99, row.count + delta);
    if (row.count < 1) builder.roster = builder.roster.filter(r => r !== row);
    return builder;
}

/** Bestiary sources present, with counts: [[kind, count], ...]. */
export function sourceCounts(entries) {
    const counts = new Map();
    for (const e of entries) counts.set(e.source?.kind || 'published', (counts.get(e.source?.kind || 'published') || 0) + 1);
    return ['custom', 'adventure', 'pack', 'published', 'srd'].filter(k => counts.has(k)).map(k => [k, counts.get(k)]);
}

export function filterBySource(entries, source = 'all') {
    return source === 'all' ? entries : entries.filter(e => (e.source?.kind || 'published') === source);
}

const field = (label, control, hint = '') => `<label class="enc-field"><span>${label}</span>${control}${hint ? `<small class="enc-muted">${hint}</small>` : ''}</label>`;
const sourceChip = e => e.source ? `<span class="enc-chip enc-source enc-source-${esc(e.source.kind)}" title="${esc(e.source.label)}">${esc(e.source.kind === 'adventure' || e.source.kind === 'pack' ? e.source.label : sourceLabel(e.source.kind) || e.source.label)}</span>` : '';

/** A line saying what the bestiary is made of right now. */
export function bestiarySourceLine(entries) {
    if (!entries.length) return L('noneLoaded', 'No creatures are loaded. Build one with the NPC wizard.');
    const parts = sourceCounts(entries).map(([kind, n]) => `${sourceLabel(kind)} ${n}`);
    const line = P('sourceLine', entries.length, '{{count}} creature ({{parts}}).', '{{count}} creatures ({{parts}}).', { parts: parts.join(' · ') });
    return usingSrdFallback(entries) ? `${line} ${L('srdFallback', 'The SRD templates stand in until an adventure, expansion or the published library adds creatures.')}` : line;
}

export function renderSourceFilter(id, entries, value) {
    const kinds = sourceCounts(entries);
    return field(esc(L('source', 'Source')), `<select id="${id}"><option value="all">${esc(L('allSources', 'All sources'))}</option>${kinds.map(([kind, n]) => `<option value="${kind}" ${kind === value ? 'selected' : ''}>${esc(sourceLabel(kind))} (${n})</option>`).join('')}</select>`);
}

/** The builder's frame: filters, the empty list, the roster form. */
export function renderBuilderShell(builder, encounters, canEdit) {
    if (!canEdit) return `<div class="enc-empty"><h2>${esc(L('gmOnly', 'Only the GM builds encounters.'))}</h2><p>${esc(L('gmOnlyHint', 'Browse the Bestiary tab for creature details.'))}</p></div>`;
    const drafts = encounters.filter(e => !e.archived && !e.trackerSession && e.status !== 'resolved');
    return `<div class="enc-builder">
        <section class="enc-section enc-builder-pick" aria-labelledby="builder-pick-title">
            <div class="enc-row"><h2 id="builder-pick-title">${esc(L('chooseAdversaries', 'Choose adversaries'))}</h2><button class="btn btn-secondary" data-enc-action="new-npc">${esc(L('newNpc', '+ New NPC'))}</button></div>
            <p class="enc-muted" id="builder-source-line"></p>
            <div class="enc-builder-filters">
                ${field(esc(L('search', 'Search')), `<input type="search" id="builder-search" value="${esc(builder.search)}" placeholder="${esc(L('searchPlaceholder', 'Name, category, description…'))}">`)}
                ${field(esc(L('threatLevel', 'Threat level')), `<select id="builder-tl"><option value="all">${esc(L('all', 'All'))}</option>${Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}" ${String(i + 1) === String(builder.tl) ? 'selected' : ''}>TL ${i + 1} · ${esc(roleLabel(i + 1))}</option>`).join('')}</select>`)}
                <div id="builder-category-wrap"></div>
                <div id="builder-source-wrap"></div>
            </div>
            <div id="builder-list" class="enc-builder-list" aria-live="polite"></div>
        </section>
        <section class="enc-section enc-builder-roster" aria-labelledby="builder-roster-title">
            <h2 id="builder-roster-title">${esc(L('yourEncounter', 'Your encounter'))}</h2>
            ${field(esc(L('title', 'Title')), `<input id="builder-title" value="${esc(builder.title)}" maxlength="120" placeholder="${esc(L('titlePlaceholder', 'The ambush at the ford'))}">`)}
            <div class="enc-builder-pair">
                ${field(esc(L('location', 'Location')), `<input id="builder-location" value="${esc(builder.location)}" maxlength="120" placeholder="${esc(L('locationPlaceholder', 'Where?'))}">`)}
                ${field(esc(L('partySize', 'Party size')), `<input id="builder-party" type="number" min="1" max="12" value="${esc(builder.partySize)}">`)}
            </div>
            ${fitToggle('builder-fit', builder.scaleToParty)}
            ${field(esc(L('objectiveType', 'Objective type')), `<select id="builder-type">${Object.entries(OBJECTIVE_TYPES).map(([id, t]) => `<option value="${esc(id)}" ${id === builder.type ? 'selected' : ''}>${esc(t.icon)} ${esc(objectiveLabel(id))}</option>`).join('')}</select>`)}
            ${field(esc(L('stakes', 'Stakes')), `<textarea id="builder-stakes" rows="2" maxlength="4000" placeholder="${esc(L('stakesPlaceholder', 'What the party wants, and what failure costs.'))}">${esc(builder.stakes)}</textarea>`)}
            <div id="builder-roster"></div>
            <div id="builder-reading" class="enc-builder-reading"></div>
            <div class="enc-builder-actions">
                <button class="btn btn-gold" data-enc-action="builder-save-new">${esc(L('saveNew', 'Save as new encounter'))}</button>
                ${drafts.length ? `<div class="enc-builder-pair">${field(esc(L('orAddToDraft', 'Or add to a draft')), `<select id="builder-target"><option value="">${esc(L('chooseDraft', 'Choose a draft encounter…'))}</option>${drafts.map(e => `<option value="${esc(e.id)}" ${String(e.id) === String(builder.targetId) ? 'selected' : ''}>${esc(e.title || L('untitled', 'Untitled encounter'))}</option>`).join('')}</select>`)}<button class="btn btn-secondary" data-enc-action="builder-add-to">${esc(L('addRoster', 'Add roster'))}</button></div>` : ''}
                <button class="btn btn-ghost" data-enc-action="builder-clear">${esc(L('clearRoster', 'Clear roster'))}</button>
            </div>
        </section>
    </div>`;
}

export function renderBuilderList(entries, builder) {
    const visible = filterBySource(filterCreatures(entries, { query: builder.search, tl: builder.tl, category: builder.category }), builder.source);
    if (!visible.length) return `<div class="enc-empty"><h2>${esc(L('noMatch', 'No creatures match.'))}</h2><p>${esc(entries.length ? L('noMatchHint', 'Try another search, or build what you need.') : L('nothingLoaded', 'Nothing is loaded yet.'))}</p><button class="btn btn-gold" data-enc-action="new-npc">${esc(L('newNpc', '+ New NPC'))}</button></div>`;
    const inRoster = new Map(builder.roster.map(r => [r.key, r.count]));
    return `<p class="enc-muted" role="status">${esc(L('shownOf', '{{value0}} of {{value1}}', { value0: visible.length, value1: entries.length }))}</p><ul class="enc-builder-rows">${visible.slice(0, 120).map(e => `<li>
        <div><strong>${esc(e.name)}</strong> <span class="enc-muted">TL ${esc(e.tl ?? '?')}${roleLabel(e.tl) ? ` · ${esc(roleLabel(e.tl))}` : ''} · ${esc(categoryLabel(e.category))}</span> ${sourceChip(e)}
        ${e.description ? `<p class="enc-clamp enc-builder-desc">${esc(e.description)}</p>` : ''}</div>
        <div class="enc-builder-buttons"><button class="btn btn-ghost" data-enc-action="creature" data-id="${esc(e.key || e.name)}" aria-label="${esc(L('readName', 'Read {{value0}}', { value0: e.name }))}">${esc(L('read', 'Read'))}</button><button class="btn btn-gold" data-enc-action="builder-add" data-id="${esc(e.key || e.name)}" aria-label="${esc(L('addName', 'Add {{value0}}', { value0: e.name }))}">${esc(L('add', '+ Add'))}${inRoster.has(e.key) ? ` (${inRoster.get(e.key)})` : ''}</button></div>
    </li>`).join('')}</ul>${visible.length > 120 ? `<p class="enc-muted">${esc(L('first120', 'Showing the first 120. Narrow the search to see the rest.'))}</p>` : ''}`;
}

export function renderRoster(builder, lookup) {
    if (!builder.roster.length) return `<p class="enc-muted enc-builder-empty">${esc(L('rosterEmpty', 'No adversaries yet. Add them from the list, or build one with + New NPC.'))}</p>`;
    return `<ul class="enc-builder-rows enc-roster">${builder.roster.map(row => {
        const c = lookup(row.key);
        if (!c) return `<li class="enc-missing"><div><strong>${esc(L('missing', 'Missing creature'))}</strong> <span class="enc-muted">${esc(L('missingHint', 'Its adventure, pack or entry is no longer loaded.'))}</span></div><div class="enc-builder-buttons"><button class="btn btn-ghost" data-enc-action="builder-remove" data-id="${esc(row.key)}">${esc(L('remove', 'Remove'))}</button></div></li>`;
        return `<li><div><strong>${esc(c.name)}</strong> <span class="enc-muted">TL ${esc(c.tl ?? '?')} · ${esc(L('harmValue', 'Harm {{value0}}', { value0: c.harm ?? '—' }))}</span> ${sourceChip(c)}</div>
            <div class="enc-builder-buttons enc-count" role="group" aria-label="${esc(L('howMany', 'How many {{value0}}', { value0: c.name }))}">
                <button class="btn btn-ghost" data-enc-action="builder-dec" data-id="${esc(row.key)}" aria-label="${esc(L('oneFewer', 'One fewer {{value0}}', { value0: c.name }))}">−</button>
                <output aria-live="polite">${row.count}</output>
                <button class="btn btn-ghost" data-enc-action="builder-inc" data-id="${esc(row.key)}" aria-label="${esc(L('oneMore', 'One more {{value0}}', { value0: c.name }))}">+</button>
                <button class="btn btn-ghost" data-enc-action="builder-remove" data-id="${esc(row.key)}" aria-label="${esc(L('removeName', 'Remove {{value0}}', { value0: c.name }))}">✕</button>
            </div></li>`;
    }).join('')}</ul>`;
}

export function renderReading(builder, lookup) {
    const creatures = builder.roster.flatMap(row => { const c = lookup(row.key); return c ? Array(row.count).fill(c) : []; });
    const r = rosterReading(creatures, { partySize: builder.partySize });
    if (!r.count) return '';
    const fit = builder.scaleToParty && isCombatType(builder.type) ? fitSummary(previewFoes(rosterToAdversaries(builder.roster, lookup)), builder.partySize) : null;
    if (fit) {
        r.count = fit.foes.length;
        r.resilience = fit.foes.reduce((n, f) => n + (f.puzzle ? 0 : f.resilienceMax * f.phases), 0);
    }
    return `<h3>${esc(L('readingTitle', 'What this puts on the table'))}</h3><dl class="npc-band">
        <dt>${esc(L('adversaries', 'Adversaries'))}</dt><dd>${esc(L('againstParty', '{{value0}} against a party of {{value1}}', { value0: r.count, value1: builder.partySize }))}</dd>
        <dt>${esc(L('topThreat', 'Top threat'))}</dt><dd>TL ${r.top} · ${esc(roleLabel(r.top))}</dd>
        <dt>${esc(L('resilience', 'Resilience'))}</dt><dd>${esc(r.puzzles ? P('resiliencePuzzles', r.puzzles, '{{value0}} in all, plus {{count}} puzzle', '{{value0}} in all, plus {{count}} puzzles', { value0: r.resilience }) : L('resilienceAll', '{{value0}} in all', { value0: r.resilience }))}</dd>
        <dt>${esc(L('hardestHit', 'Hardest hit'))}</dt><dd>${esc(L('harmValue', 'Harm {{value0}}', { value0: r.harm }))}</dd></dl>
        ${fit ? `<h4>${esc(F('heading', 'Fitted for {{value0}}', { value0: fit.players }))}</h4><ul class="enc-builder-notes">${fitLines(fit).map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
        ${r.notes.length ? `<ul class="enc-builder-notes">${r.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
        <p class="enc-muted">${esc(L('readingNote', 'The SRD rates adversaries, not encounters: this reads the roster, it does not score it. Adversaries take no turns; they act through the Story Beats the players hand over.'))}</p>`;
}
