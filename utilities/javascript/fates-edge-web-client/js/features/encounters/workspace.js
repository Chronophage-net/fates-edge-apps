import { escHtml as esc } from '@core/utils.js';
import { getObjectiveType, isCombatType } from '@core/objective-types.js';
import { encounterThreat, resilienceProfile, armorStep, ARMOR_STEPS as STEP_NAMES } from './resolution.js';
import { translator, pluralTranslator, roleLabel, categoryLabel, statusLabel, objectiveLabel, fitLines } from './labels.js';
import { fitToggle, previewFoes } from './fit-view.js';
import { clampPlayers, fitSummary } from './fight-scaling.js';

// Localised labels (keys under feature.encounters.workspace.*).
const L = translator('workspace');
const P = pluralTranslator('workspace');
const F = translator('fit');
export { categoryLabel };

export function filterEncounters(encounters, query = '', status = 'all') {
    const term = query.trim().toLowerCase();
    return encounters.filter(e => (status === 'archived' ? e.archived : !e.archived && (status === 'all' || (e.status || 'draft') === status)))
        .filter(e => [e.title, e.body, e.location, ...(e.adversaries || []).map(a => a.name)].join(' ').toLowerCase().includes(term))
        .sort((a, b) => (({ active: 0, draft: 1, resolved: 2 })[a.status || 'draft'] ?? 3) - (({ active: 0, draft: 1, resolved: 2 })[b.status || 'draft'] ?? 3) || (b.created || 0) - (a.created || 0));
}

// SRD Threat Level table: what each TL is for.
export const TL_ROLES = { 1: 'Rabble', 2: 'Minion', 3: 'Standard', 4: 'Elite', 5: 'Lieutenant', 6: 'Mini-boss', 7: 'Boss', 8: 'Greater boss', 9: 'Legendary', 10: 'Avatar or Power' };
// Armor Step names (SRD Equipment).
export const ARMOR_STEPS = ['None', 'Light', 'Medium', 'Heavy', 'Superior', 'Mythic'];
export function listCreatureCategories(entries) {
    return [...new Set(entries.map(e => e.category).filter(Boolean))].sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b)));
}
// Search matches name, category and description; TL and category are exact.
export function filterCreatures(entries, { query = '', tl = 'all', category = 'all' } = {}) {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return entries.filter(e => (tl === 'all' || String(e.tl) === String(tl))
        && (category === 'all' || e.category === category)
        && words.every(word => [e.name, e.category, categoryLabel(e.category), e.description].join(' ').toLowerCase().includes(word)));
}

export function cloneEncounter(encounter, id) {
    const copy = JSON.parse(JSON.stringify(encounter));
    delete copy.trackerSession;
    return { ...copy, id, title: L('copyTitle', '{{value0}} — copy', { value0: encounter.title || L('encounter', 'Encounter') }), status: 'draft', archived: false, aftermath: '', created: Date.now() };
}

export function snapshotSession(session) {
    return JSON.parse(JSON.stringify({ ...session, version: 1, savedAt: Date.now() }));
}

export function canResume(session) {
    return session?.version === 1 && Array.isArray(session.combatants) && Array.isArray(session.obstacles)
        && Number.isInteger(session.round) && session.round >= 0 && ['players', 'adversaries'].includes(session.turnPhase)
        && Number.isFinite(session.timerSegments) && Number.isFinite(session.timerMax) && session.timerMax > 0;
}

export function parseTrackAmount(value) {
    if (value == null || String(value).trim() === '') return null;
    const amount = Number(value);
    return Number.isSafeInteger(amount) && amount > 0 && amount <= 999 ? amount : null;
}

/** One line on what an encounter puts on the table. */
export function threatLine(adversaries = []) {
    const threat = encounterThreat(adversaries);
    if (!threat.count) return L('noAdversaries', 'No adversaries yet');
    const parts = [L('adversaryCount', 'Adversaries: {{value0}}', { value0: threat.count })];
    if (threat.highestTl) parts.push(L('topTl', 'top TL {{value0}} ({{value1}})', { value0: threat.highestTl, value1: roleLabel(threat.highestTl) }));
    if (threat.resilience) parts.push(L('resilienceTotal', '{{value0}} Resilience in all', { value0: threat.resilience }));
    if (threat.puzzles) parts.push(L('puzzleCount', 'Puzzles: {{value0}}', { value0: threat.puzzles }));
    if (threat.harm) parts.push(L('hitsUpTo', 'hits up to Harm {{value0}}', { value0: threat.harm }));
    return parts.join(' · ');
}

function castSummary(a) {
    if (a.type === 'obstacle') return L('obstacle', 'Obstacle');
    const bits = [];
    if (a.tl != null) bits.push(`TL ${a.tl}${roleLabel(a.tl) ? ` ${roleLabel(a.tl)}` : ''}`);
    const profile = a.tl != null || a.resilience !== undefined ? resilienceProfile(a.tl, a.resilience === undefined && a.resolution ? null : a.resilience) : null;
    if (profile) bits.push(profile.puzzle ? L('puzzle', 'puzzle') : profile.phases > 1 ? L('resiliencePhases', 'Resilience {{value0}} × {{value1}} phases', { value0: profile.pool, value1: profile.phases }) : L('resilience', 'Resilience {{value0}}', { value0: profile.pool }));
    if (Number(a.harm) > 0) bits.push(L('harmValue', 'Harm {{value0}}', { value0: a.harm }));
    const step = armorStep(a.armor ?? a.armorType);
    if (step) bits.push(L(`armor.${STEP_NAMES[step]}`, `${STEP_NAMES[step][0].toUpperCase()}${STEP_NAMES[step].slice(1)} armor`));
    return bits.join(' · ');
}

const button = (action, label, id = '', style = 'btn-secondary') => `<button class="btn ${style}" data-enc-action="${action}" data-id="${esc(id)}">${label}</button>`;
const field = (label, control) => `<label class="enc-field"><span>${label}</span>${control}</label>`;

export function renderShell(encounters, ui, canEdit) {
    const live = encounters.filter(e => !e.archived && e.status === 'active').length;
    return `<section class="enc-workspace"><header class="enc-hero"><div><p class="enc-kicker">${esc(L('kicker', 'SCENES WITH SOMETHING AT STAKE'))}</p><h1 data-i18n="feature.encounters.workspace.encounters">Encounters</h1><p>${esc(L('tagline', 'Prepare the pressure. Run the moment. Remember what changed.'))}</p></div><div class="enc-hero-actions"><span>${L('libraryCounts', '{{value0}} active · {{value1}} in your library', { value0: `<strong>${live}</strong>`, value1: encounters.filter(e => !e.archived).length })}</span>${canEdit ? button('new', esc(L('newEncounter', '+ New encounter')), '', 'btn-gold') : `<span class="enc-chip">${esc(L('readOnly', 'Read-only reference'))}</span>`}</div></header>
    <nav class="enc-tabs" aria-label="Encounter workspace" data-i18n-attr="aria-label:feature.encounters.workspace.encounterWorkspace">${[['library', L('tabLibrary', 'Encounter library')], ['build', L('tabBuild', 'Build an encounter')], ['bestiary', L('tabBestiary', 'Bestiary')]].map(([id,label]) => `<button class="btn ${ui.view === id ? 'btn-gold' : 'btn-ghost'}" data-enc-action="view" data-id="${id}" aria-pressed="${ui.view === id}">${esc(label)}</button>`).join('')}</nav>
    ${ui.view === 'build' ? '<div id="builder-host"></div>' : ui.view === 'library' ? `<div class="enc-tools">${field(esc(L('searchEncounters', 'Search encounters')), `<input id="encounter-search" type="search" value="${esc(ui.search)}" placeholder="${esc(L('searchEncountersPlaceholder', 'Title, location, or adversary…'))}">`)}${field(esc(L('status', 'Status')), `<select id="encounter-status">${['all','active','draft','resolved','archived'].map(s => `<option value="${s}" ${s === ui.status ? 'selected' : ''}>${esc(s === 'all' ? L('allCurrent', 'All current encounters') : statusLabel(s))}</option>`).join('')}</select>`)}</div><div id="encounter-list"></div>` : `<div class="enc-tools">${field(esc(L('searchBestiary', 'Search bestiary')), `<input type="search" id="bestiary-search" value="${esc(ui.bestiarySearch)}" placeholder="${esc(L('searchBestiaryPlaceholder', 'Creature, description, category…'))}">`)}${field(esc(L('threatLevel', 'Threat level')), `<select id="bestiary-filter-tl"><option value="all" data-i18n="feature.encounters.workspace.allThreatLevels">All threat levels</option>${Array.from({length:10},(_,i) => `<option value="${i+1}" ${String(i+1) === ui.tl ? 'selected' : ''}>TL ${i+1} · ${esc(roleLabel(i+1))}</option>`).join('')}</select>`)}${field(esc(L('category', 'Category')), `<select id="bestiary-filter-category"><option value="all" data-i18n="feature.encounters.workspace.allCategories">All categories</option>${(ui.categories || []).map(c => `<option value="${esc(c)}" ${c === ui.category ? 'selected' : ''}>${esc(categoryLabel(c))}</option>`).join('')}</select>`)}<div id="bestiary-source-wrap"></div></div>
    <div class="enc-row"><p class="enc-muted" id="bestiary-source-line"></p>${canEdit ? button('new-npc', esc(L('newNpc', '+ New NPC')), '', 'btn-gold') : ''}</div>
    ${canEdit ? field(esc(L('addCreaturesTo', 'Add creatures to this encounter')), `<select id="encounter-target"><option value="" data-i18n="feature.encounters.workspace.chooseADraftEncounter">Choose a draft encounter…</option>${encounters.filter(e => !e.archived && !e.trackerSession && e.status !== 'resolved').map(e => `<option value="${esc(e.id)}" ${String(e.id) === ui.targetId ? 'selected' : ''}>${esc(e.title)}</option>`).join('')}</select>`) : ''}<p class="enc-muted">${esc(canEdit ? L('targetHint', 'Choose a target before adding. For a running encounter, import creatures inside its tracker.') : L('browseHint', 'Browse creature details. Only the GM can change encounters.'))}</p><div id="bestiary-list" class="enc-card-grid"></div>`}</section>`;
}

export function renderLibrary(encounters, ui, canEdit) {
    const visible = filterEncounters(encounters, ui.search, ui.status);
    if (!visible.length) return `<div class="enc-empty"><span aria-hidden="true">⚔</span><h2>${esc(encounters.length ? L('noMatch', 'No encounters match.') : L('emptyTitle', 'Every scene starts with a question.'))}</h2><p>${esc(encounters.length ? L('noMatchHint', 'Try a different search or status.') : L('emptyHint', 'Will they win the argument, stop the ritual, or survive the ambush?'))}</p>${canEdit && !encounters.length ? button('new', esc(L('buildFirst', 'Build your first encounter')), '', 'btn-gold') : ''}</div>`;
    return `<p class="enc-muted" role="status">${esc(P('encounterCount', visible.length, '{{count}} encounter', '{{count}} encounters'))}</p><div class="enc-card-grid">${visible.map(e => {
        const type = getObjectiveType(e.type);
        return `<article class="enc-card"><div class="enc-row"><span class="enc-kicker">${esc(type.icon)} ${esc(objectiveLabel(e.type))}</span><span class="enc-chip">${esc(statusLabel(e.archived ? 'archived' : e.status || 'draft'))}</span></div><h2>${esc(e.title || L('untitled', 'Untitled encounter'))}</h2><p class="enc-muted">${esc(e.location || L('noLocation', 'Location undecided'))} · TL ${esc(e.difficulty || 3)}</p><p class="enc-clamp">${esc(e.stakes || e.body || L('noStakes', 'Define what the party wants and what stands in the way.'))}</p><p class="enc-muted enc-threat">${esc(threatLine(e.adversaries))}</p><div class="enc-card-foot"><span>${esc(canResume(e.trackerSession) && canEdit ? L('savedAtRound', 'Saved at round {{value0}}', { value0: e.trackerSession.round }) : (e.status === 'resolved' ? L('resolved', 'Resolved') : L('notYetRun', 'Not yet run')))}</span>${button('open', esc(L('openEncounter', 'Open encounter')), e.id, 'btn-gold')}</div></article>`;
    }).join('')}</div>`;
}

function sceneTimers(e, timers) {
    const mine = (timers || []).filter(t => String(t.encounterId ?? '') === String(e.id));
    const icon = { progress: '🏁', threat: '⚠️', contest: '⚖️' };
    return `<article class="enc-section"><div class="enc-row"><h2 data-i18n="feature.encounters.workspace.timers">Timers</h2>${button('open-timers', esc(L('openTimers', 'Open Timers')), e.id, 'btn-ghost')}</div>
        ${mine.length ? `<ul class="enc-timers">${mine.map(t => `<li><span>${icon[t.kind] || '⏱️'} ${esc(t.name)}${t.active === false ? ` <span class="enc-muted">${esc(L('shelved', '(shelved)'))}</span>` : ''}</span><strong>${t.current || 0}/${t.segments || 0}</strong></li>`).join('')}</ul>`
            : `<p class="enc-muted">${esc(L('noSceneTimers', 'No timers for this scene. A Threat timer shows what is coming; a Progress timer shows how close the party is.'))}</p>`}
        ${'%%CAN_EDIT%%'}</article>`;
}

function sceneFit(e) {
    const players = clampPlayers(e.partySize);
    return `<article class="enc-section enc-fit"><h2>${esc(F('partyTitle', 'The party'))}</h2>
        ${field(esc(F('players', 'Players')), `<input id="scene-party" type="number" min="1" max="12" value="${players}">`)}
        ${fitToggle('scene-fit', !!e.scaleToParty)}
        ${e.scaleToParty && (e.adversaries || []).length ? `<ul class="enc-builder-notes">${fitLines(fitSummary(previewFoes(e.adversaries), players)).map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}</article>`;
}

export function renderScene(e, canEdit, timers = []) {
    const session = canResume(e.trackerSession) ? e.trackerSession : null;
    const type = getObjectiveType(e.type);
    return `<section class="enc-workspace"><div class="enc-row">${button('back', esc(L('backToLibrary', '← Encounter library')))}<span class="enc-chip">${esc(statusLabel(e.archived ? 'archived' : e.status || 'draft'))}</span></div>
    <header class="enc-hero"><div><p class="enc-kicker">${esc(type.icon)} ${esc(objectiveLabel(e.type))} · TL ${esc(e.difficulty || 3)}</p><h1>${esc(e.title)}</h1><p>${esc(e.location || L('noLocation', 'Location undecided'))}</p><p class="enc-threat">${esc(threatLine(e.adversaries))}</p></div><div class="enc-hero-actions">${canEdit && !e.archived && e.status !== 'resolved' ? button('track', esc(session ? L('resume', 'Resume encounter') : L('run', 'Run encounter')), e.id, 'btn-gold') : ''}${canEdit ? button('edit', esc(L('editPreparation', 'Edit preparation')), e.id) : ''}</div></header>
    <div class="enc-scene-grid"><div><article class="enc-section"><h2 data-i18n="feature.encounters.workspace.theSituation">The situation</h2><p class="enc-prose">${esc(e.body || L('noBody', 'No scene description yet.'))}</p><div class="enc-stakes"><h3 data-i18n="feature.encounters.workspace.whatIsAtStake">What is at stake?</h3><p class="enc-prose">${esc(e.stakes || L('noStakesScene', 'Agree the objective and the cost of failure before the first roll.'))}</p></div></article>
    <article class="enc-section"><div class="enc-row"><h2 data-i18n="feature.encounters.workspace.castObstacles">Cast & obstacles</h2><span>${esc(L('preparedCount', '{{value0}} prepared', { value0: (e.adversaries || []).length }))}</span></div>${(e.adversaries || []).map(a => `<details class="enc-cast"><summary><strong>${esc(a.name)}</strong> <span class="enc-muted">${esc(castSummary(a))}</span></summary>${a.resolution ? `<p class="enc-prose"><strong>${esc(L('resolutionLabel', 'Resolution:'))}</strong> ${esc(a.resolution)}</p>` : ''}<p class="enc-prose">${esc(a.body || L('noNotes', 'No notes.'))}</p>${(a.sb_spends || []).length ? `<ul class="enc-moves">${a.sb_spends.map(m => `<li><strong>${esc(m.cost ?? '?')} SB</strong> ${esc(m.name || m.label || '')}${m.effect || m.description ? ` — ${esc(m.effect || m.description)}` : ''}</li>`).join('')}</ul>` : ''}</details>`).join('') || `<p class="enc-muted">${esc(L('noCast', 'Add adversaries or obstacles in the editor or from the Bestiary. The tracker can also add players and custom entries.'))}</p>`}</article>
    ${canEdit ? `<article class="enc-section"><h2 data-i18n="feature.encounters.workspace.aftermath">Aftermath</h2><p class="enc-muted">${esc(L('aftermathHint', 'Record the outcome, bargains, costs, and threads for next time.'))}</p><form id="enc-aftermath" data-id="${esc(e.id)}">${field(esc(L('outcomeNotes', 'Outcome & follow-up notes')), `<textarea name="aftermath" rows="5" maxlength="12000">${esc(e.aftermath || '')}</textarea>`)}<div class="enc-row"><button class="btn btn-secondary" type="submit" data-i18n="feature.encounters.workspace.saveNotes">Save notes</button>${!e.archived && e.status !== 'resolved' ? `<button class="btn btn-gold" name="resolve" value="yes" type="submit">${esc(L('saveResolve', 'Save & resolve encounter'))}</button>` : ''}</div></form></article>` : ''}</div>
    <aside><article class="enc-section"><p class="enc-kicker">${esc(L('atTheTable', 'AT THE TABLE'))}</p><h2>${esc(session && canEdit ? L('sessionSaved', 'Session saved') : L('ready', 'Ready when you are'))}</h2>${session && canEdit ? `<p>${esc(L('round', 'Round {{value0}}', { value0: session.round }))}</p><p>${esc(L('sessionCounts', '{{value0}} combatants · {{value1}} obstacles', { value0: session.combatants.length, value1: session.obstacles.length }))}</p>${(timers || []).filter(tm => String(tm.encounterId ?? '') === String(e.id) && tm.active !== false).map(tm => `<p>⏱️ ${esc(tm.name)} · ${tm.current || 0}/${tm.segments || 0}</p>`).join('')}` : `<p>${esc(L('howItRuns', 'No initiative: the spotlight follows the fiction, and ambushers act first. Each PC has 1 Action + 1 Move and one Reaction. Adversaries take no turns — they press through narrated pressure and Story Beat moves. Non-combat objectives use progress and threat timers.'))}</p>`}<p class="enc-muted">${esc(L('autosave', 'Tracker changes save automatically. Closing the tracker pauses your view; it does not reset the scene or resolve it.'))}</p></article>
    ${canEdit && !session && !e.archived && e.status !== 'resolved' && isCombatType(e.type || 'combat') ? sceneFit(e) : ''}
    ${sceneTimers(e, timers).replace('%%CAN_EDIT%%', canEdit && !e.archived ? button('add-timer', esc(L('addSceneTimer', '+ Timer for this scene')), e.id) : '')}
    ${canEdit ? `<article class="enc-section"><h2 data-i18n="feature.encounters.workspace.gmPreparation">GM preparation</h2><p class="enc-prose">${esc(e.gmNotes || L('noGmNotes', 'No private notes yet. Add reveals, motives, or escalation ideas in the editor.'))}</p></article><details class="enc-section"><summary data-i18n="feature.encounters.workspace.manageEncounter">Manage encounter</summary><div class="enc-manage">${button('clone', esc(L('duplicate', 'Duplicate as a fresh draft')), e.id)}${button('archive', esc(e.archived ? L('restore', 'Restore to library') : L('archive', 'Archive · keep all data')), e.id)}${e.status === 'resolved' ? button('reopen', esc(L('reopen', 'Reopen saved session')), e.id) : ''}</div></details>` : ''}</aside></div></section>`;
}

export function renderCreatures(entries, canEdit, hasTarget) {
    return entries.length ? `<p class="enc-muted" role="status">${esc(P('creatureCount', entries.length, '{{count}} creature', '{{count}} creatures'))}</p>` + entries.slice(0,80).map(entry => { const key = entry.key || entry.name; const custom = entry.source?.kind === 'custom'; return `<article class="enc-card"><p class="enc-kicker">${esc(categoryLabel(entry.category))} · TL ${esc(entry.tl ?? '?')}${roleLabel(entry.tl) ? ` · ${esc(roleLabel(entry.tl))}` : ''}</p><h2>${esc(entry.name)}</h2>${entry.source ? `<p class="enc-muted enc-source-line">${esc(entry.source.kind === 'adventure' || entry.source.kind === 'pack' ? entry.source.label : ({ custom: L('sourceCustom', 'Your creature'), srd: L('sourceSrd', 'SRD template'), published: L('sourcePublished', 'Published library') })[entry.source.kind] || entry.source.label)}</p>` : ''}<p class="enc-clamp">${esc(entry.description || '')}</p><div class="enc-row">${button('creature', esc(L('readCreature', 'Read creature')), key)}${canEdit ? `<button class="btn btn-gold" data-enc-action="add-creature" data-id="${esc(key)}" ${hasTarget ? '' : 'disabled'}>${esc(L('addToSelected', 'Add to selected encounter'))}</button>` : ''}</div>${canEdit ? `<div class="enc-row">${button('builder-add', esc(L('toBuilder', '+ Builder')), key, 'btn-ghost')}${button('edit-creature', esc(custom ? L('edit', 'Edit') : L('copyEdit', 'Copy & edit')), key, 'btn-ghost')}${custom ? button('delete-creature', esc(L('delete', 'Delete')), key, 'btn-ghost') : ''}</div>` : ''}</article>`; }).join('') + (entries.length > 80 ? `<p class="enc-muted">${esc(L('first80', 'Showing the first 80 matches. Refine your search to narrow the list.'))}</p>` : '') : `<div class="enc-empty"><h2>${esc(L('noCreatures', 'No creatures match.'))}</h2><p>${esc(L('noCreaturesHint', 'Try another name or threat level.'))}</p></div>`;
}
