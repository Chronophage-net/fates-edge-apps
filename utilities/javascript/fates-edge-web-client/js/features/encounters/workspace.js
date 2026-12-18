import { escHtml as esc } from '@core/utils.js';
import { getObjectiveType } from '@core/objective-types.js';
import { encounterThreat, resilienceProfile, armorStep, ARMOR_STEPS as STEP_NAMES } from './resolution.js';
import { t as i18nText } from '@core/i18n.js';

// Localised labels (keys under feature.encounters.workspace.*).
const L = (key, fallback, params = null) => i18nText(`feature.encounters.workspace.${key}`, params, fallback);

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
// "patron-avatar" -> "Patron avatar"; "npc" -> "NPC".
export function categoryLabel(category) {
    const value = String(category || '').trim();
    if (!value) return 'Adversary';
    if (value.toLowerCase() === 'npc') return 'NPC';
    const words = value.replace(/[-_]+/g, ' ');
    return words[0].toUpperCase() + words.slice(1);
}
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
    return { ...copy, id, title: `${encounter.title || 'Encounter'} — copy`, status: 'draft', archived: false, aftermath: '', created: Date.now() };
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
    if (threat.highestTl) parts.push(L('topTl', 'top TL {{value0}} ({{value1}})', { value0: threat.highestTl, value1: L(`role.${threat.highestTl}`, TL_ROLES[threat.highestTl]) }));
    if (threat.resilience) parts.push(L('resilienceTotal', '{{value0}} Resilience in all', { value0: threat.resilience }));
    if (threat.puzzles) parts.push(L('puzzleCount', 'Puzzles: {{value0}}', { value0: threat.puzzles }));
    if (threat.harm) parts.push(L('hitsUpTo', 'hits up to Harm {{value0}}', { value0: threat.harm }));
    return parts.join(' · ');
}

function castSummary(a) {
    if (a.type === 'obstacle') return L('obstacle', 'Obstacle');
    const bits = [];
    if (a.tl != null) bits.push(`TL ${a.tl}${TL_ROLES[a.tl] ? ` ${TL_ROLES[a.tl]}` : ''}`);
    const profile = a.tl != null || a.resilience !== undefined ? resilienceProfile(a.tl, a.resilience === undefined && a.resolution ? null : a.resilience) : null;
    if (profile) bits.push(profile.puzzle ? L('puzzle', 'puzzle') : profile.phases > 1 ? L('resiliencePhases', 'Resilience {{value0}} × {{value1}} phases', { value0: profile.pool, value1: profile.phases }) : L('resilience', 'Resilience {{value0}}', { value0: profile.pool }));
    if (Number(a.harm) > 0) bits.push(`Harm ${a.harm}`);
    const step = armorStep(a.armor ?? a.armorType);
    if (step) bits.push(L(`armor.${STEP_NAMES[step]}`, `${STEP_NAMES[step][0].toUpperCase()}${STEP_NAMES[step].slice(1)} armor`));
    return bits.join(' · ');
}

const button = (action, label, id = '', style = 'btn-secondary') => `<button class="btn ${style}" data-enc-action="${action}" data-id="${esc(id)}">${label}</button>`;
const field = (label, control) => `<label class="enc-field"><span>${label}</span>${control}</label>`;

export function renderShell(encounters, ui, canEdit) {
    const live = encounters.filter(e => !e.archived && e.status === 'active').length;
    return `<section class="enc-workspace"><header class="enc-hero"><div><p class="enc-kicker">SCENES WITH SOMETHING AT STAKE</p><h1 data-i18n="feature.encounters.workspace.encounters">Encounters</h1><p>Prepare the pressure. Run the moment. Remember what changed.</p></div><div class="enc-hero-actions"><span><strong>${live}</strong> active · ${encounters.filter(e => !e.archived).length} in your library</span>${canEdit ? button('new', '+ New encounter', '', 'btn-gold') : '<span class="enc-chip">Read-only reference</span>'}</div></header>
    <nav class="enc-tabs" aria-label="Encounter workspace" data-i18n-attr="aria-label:feature.encounters.workspace.encounterWorkspace">${[['library','Encounter library'],['build','Build an encounter'],['bestiary','Bestiary']].map(([id,label]) => `<button class="btn ${ui.view === id ? 'btn-gold' : 'btn-ghost'}" data-enc-action="view" data-id="${id}" aria-pressed="${ui.view === id}">${label}</button>`).join('')}</nav>
    ${ui.view === 'build' ? '<div id="builder-host"></div>' : ui.view === 'library' ? `<div class="enc-tools">${field('Search encounters', `<input id="encounter-search" type="search" value="${esc(ui.search)}" placeholder="Title, location, or adversary…">`)}${field('Status', `<select id="encounter-status">${['all','active','draft','resolved','archived'].map(s => `<option value="${s}" ${s === ui.status ? 'selected' : ''}>${s === 'all' ? 'All current encounters' : s}</option>`).join('')}</select>`)}</div><div id="encounter-list"></div>` : `<div class="enc-tools">${field('Search bestiary', `<input type="search" id="bestiary-search" value="${esc(ui.bestiarySearch)}" placeholder="Creature, description, category…">`)}${field('Threat level', `<select id="bestiary-filter-tl"><option value="all" data-i18n="feature.encounters.workspace.allThreatLevels">All threat levels</option>${Array.from({length:10},(_,i) => `<option value="${i+1}" ${String(i+1) === ui.tl ? 'selected' : ''}>TL ${i+1} · ${TL_ROLES[i+1]}</option>`).join('')}</select>`)}${field('Category', `<select id="bestiary-filter-category"><option value="all" data-i18n="feature.encounters.workspace.allCategories">All categories</option>${(ui.categories || []).map(c => `<option value="${esc(c)}" ${c === ui.category ? 'selected' : ''}>${esc(categoryLabel(c))}</option>`).join('')}</select>`)}<div id="bestiary-source-wrap"></div></div>
    <div class="enc-row"><p class="enc-muted" id="bestiary-source-line"></p>${canEdit ? button('new-npc', '+ New NPC', '', 'btn-gold') : ''}</div>
    ${canEdit ? field('Add creatures to this encounter', `<select id="encounter-target"><option value="" data-i18n="feature.encounters.workspace.chooseADraftEncounter">Choose a draft encounter…</option>${encounters.filter(e => !e.archived && !e.trackerSession && e.status !== 'resolved').map(e => `<option value="${esc(e.id)}" ${String(e.id) === ui.targetId ? 'selected' : ''}>${esc(e.title)}</option>`).join('')}</select>`) : ''}<p class="enc-muted">${canEdit ? 'Choose a target before adding. For a running encounter, import creatures inside its tracker.' : 'Browse creature details. Only the GM can change encounters.'}</p><div id="bestiary-list" class="enc-card-grid"></div>`}</section>`;
}

export function renderLibrary(encounters, ui, canEdit) {
    const visible = filterEncounters(encounters, ui.search, ui.status);
    if (!visible.length) return `<div class="enc-empty"><span aria-hidden="true">⚔</span><h2>${encounters.length ? 'No encounters match.' : 'Every scene starts with a question.'}</h2><p>${encounters.length ? 'Try a different search or status.' : 'Will they win the argument, stop the ritual, or survive the ambush?'}</p>${canEdit && !encounters.length ? button('new','Build your first encounter','','btn-gold') : ''}</div>`;
    return `<p class="enc-muted" role="status">${visible.length} encounter${visible.length === 1 ? '' : 's'}</p><div class="enc-card-grid">${visible.map(e => {
        const type = getObjectiveType(e.type);
        return `<article class="enc-card"><div class="enc-row"><span class="enc-kicker">${esc(type.icon)} ${esc(type.label)}</span><span class="enc-chip">${esc(e.archived ? 'archived' : e.status || 'draft')}</span></div><h2>${esc(e.title || 'Untitled encounter')}</h2><p class="enc-muted">${esc(e.location || 'Location undecided')} · TL ${esc(e.difficulty || 3)}</p><p class="enc-clamp">${esc(e.stakes || e.body || 'Define what the party wants and what stands in the way.')}</p><p class="enc-muted enc-threat">${esc(threatLine(e.adversaries))}</p><div class="enc-card-foot"><span>${canResume(e.trackerSession) && canEdit ? `Saved at round ${e.trackerSession.round}` : (e.status === 'resolved' ? 'Resolved' : 'Not yet run')}</span>${button('open','Open encounter',e.id,'btn-gold')}</div></article>`;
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

export function renderScene(e, canEdit, timers = []) {
    const session = canResume(e.trackerSession) ? e.trackerSession : null;
    const type = getObjectiveType(e.type);
    return `<section class="enc-workspace"><div class="enc-row">${button('back','← Encounter library')}<span class="enc-chip">${esc(e.archived ? 'archived' : e.status || 'draft')}</span></div>
    <header class="enc-hero"><div><p class="enc-kicker">${esc(type.icon)} ${esc(type.label)} · TL ${esc(e.difficulty || 3)}</p><h1>${esc(e.title)}</h1><p>${esc(e.location || 'Location undecided')}</p><p class="enc-threat">${esc(threatLine(e.adversaries))}</p></div><div class="enc-hero-actions">${canEdit && !e.archived && e.status !== 'resolved' ? button('track',session ? 'Resume encounter' : 'Run encounter',e.id,'btn-gold') : ''}${canEdit ? button('edit','Edit preparation',e.id) : ''}</div></header>
    <div class="enc-scene-grid"><div><article class="enc-section"><h2 data-i18n="feature.encounters.workspace.theSituation">The situation</h2><p class="enc-prose">${esc(e.body || 'No scene description yet.')}</p><div class="enc-stakes"><h3 data-i18n="feature.encounters.workspace.whatIsAtStake">What is at stake?</h3><p class="enc-prose">${esc(e.stakes || 'Agree the objective and the cost of failure before the first roll.')}</p></div></article>
    <article class="enc-section"><div class="enc-row"><h2 data-i18n="feature.encounters.workspace.castObstacles">Cast & obstacles</h2><span>${(e.adversaries || []).length} prepared</span></div>${(e.adversaries || []).map(a => `<details class="enc-cast"><summary><strong>${esc(a.name)}</strong> <span class="enc-muted">${esc(castSummary(a))}</span></summary>${a.resolution ? `<p class="enc-prose"><strong>Resolution:</strong> ${esc(a.resolution)}</p>` : ''}<p class="enc-prose">${esc(a.body || 'No notes.')}</p>${(a.sb_spends || []).length ? `<ul class="enc-moves">${a.sb_spends.map(m => `<li><strong>${esc(m.cost ?? '?')} SB</strong> ${esc(m.name || m.label || '')}${m.effect || m.description ? ` — ${esc(m.effect || m.description)}` : ''}</li>`).join('')}</ul>` : ''}</details>`).join('') || '<p class="enc-muted">Add adversaries or obstacles in the editor or from the Bestiary. The tracker can also add players and custom entries.</p>'}</article>
    ${canEdit ? `<article class="enc-section"><h2 data-i18n="feature.encounters.workspace.aftermath">Aftermath</h2><p class="enc-muted">Record the outcome, bargains, costs, and threads for next time.</p><form id="enc-aftermath" data-id="${esc(e.id)}">${field('Outcome & follow-up notes', `<textarea name="aftermath" rows="5" maxlength="12000">${esc(e.aftermath || '')}</textarea>`)}<div class="enc-row"><button class="btn btn-secondary" type="submit" data-i18n="feature.encounters.workspace.saveNotes">Save notes</button>${!e.archived && e.status !== 'resolved' ? '<button class="btn btn-gold" name="resolve" value="yes" type="submit">Save & resolve encounter</button>' : ''}</div></form></article>` : ''}</div>
    <aside><article class="enc-section"><p class="enc-kicker">AT THE TABLE</p><h2>${session && canEdit ? 'Session saved' : 'Ready when you are'}</h2>${session && canEdit ? `<p>Round ${session.round}</p><p>${session.combatants.length} combatants · ${session.obstacles.length} obstacles</p>${(timers || []).filter(tm => String(tm.encounterId ?? '') === String(e.id) && tm.active !== false).map(tm => `<p>⏱️ ${esc(tm.name)} · ${tm.current || 0}/${tm.segments || 0}</p>`).join('')}` : '<p>No initiative: the spotlight follows the fiction, and ambushers act first. Each PC has 1 Action + 1 Move and one Reaction. Adversaries take no turns — they press through narrated pressure and Story Beat moves. Non-combat objectives use progress and threat timers.</p>'}<p class="enc-muted">Tracker changes save automatically. Closing the tracker pauses your view; it does not reset the scene or resolve it.</p></article>
    ${sceneTimers(e, timers).replace('%%CAN_EDIT%%', canEdit && !e.archived ? button('add-timer', esc(L('addSceneTimer', '+ Timer for this scene')), e.id) : '')}
    ${canEdit ? `<article class="enc-section"><h2 data-i18n="feature.encounters.workspace.gmPreparation">GM preparation</h2><p class="enc-prose">${esc(e.gmNotes || 'No private notes yet. Add reveals, motives, or escalation ideas in the editor.')}</p></article><details class="enc-section"><summary data-i18n="feature.encounters.workspace.manageEncounter">Manage encounter</summary><div class="enc-manage">${button('clone','Duplicate as a fresh draft',e.id)}${button('archive',e.archived ? 'Restore to library' : 'Archive · keep all data',e.id)}${e.status === 'resolved' ? button('reopen','Reopen saved session',e.id) : ''}</div></details>` : ''}</aside></div></section>`;
}

export function renderCreatures(entries, canEdit, hasTarget) {
    return entries.length ? `<p class="enc-muted" role="status">${entries.length} creature${entries.length === 1 ? '' : 's'}</p>` + entries.slice(0,80).map(entry => { const key = entry.key || entry.name; const custom = entry.source?.kind === 'custom'; return `<article class="enc-card"><p class="enc-kicker">${esc(categoryLabel(entry.category))} · TL ${esc(entry.tl ?? '?')}${TL_ROLES[entry.tl] ? ` · ${TL_ROLES[entry.tl]}` : ''}</p><h2>${esc(entry.name)}</h2>${entry.source ? `<p class="enc-muted enc-source-line">${esc(entry.source.kind === 'adventure' || entry.source.kind === 'pack' ? entry.source.label : ({ custom: 'Your creature', srd: 'SRD template', published: 'Published library' })[entry.source.kind] || entry.source.label)}</p>` : ''}<p class="enc-clamp">${esc(entry.description || '')}</p><div class="enc-row">${button('creature','Read creature',key)}${canEdit ? `<button class="btn btn-gold" data-enc-action="add-creature" data-id="${esc(key)}" ${hasTarget ? '' : 'disabled'}>Add to selected encounter</button>` : ''}</div>${canEdit ? `<div class="enc-row">${button('builder-add','+ Builder',key,'btn-ghost')}${button('edit-creature',custom ? 'Edit' : 'Copy & edit',key,'btn-ghost')}${custom ? button('delete-creature','Delete',key,'btn-ghost') : ''}</div>` : ''}</article>`; }).join('') + (entries.length > 80 ? '<p class="enc-muted">Showing the first 80 matches. Refine your search to narrow the list.</p>' : '') : '<div class="enc-empty"><h2>No creatures match.</h2><p>Try another name or threat level.</p></div>';
}
