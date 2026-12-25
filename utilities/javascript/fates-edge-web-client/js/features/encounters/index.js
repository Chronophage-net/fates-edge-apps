/** Encounter library, scene preparation, explicit Bestiary targets, and aftermath. */
import { t as i18nText } from '@core/i18n.js';
import { getState, saveState } from '@core/state.js';
import { generateId, escHtml } from '@core/utils.js';
import { showToast } from '@components/Toast.js';
import { canActAsGM } from '@core/feature-toggles.js';
import { loadBestiaryData, loadWikiData, getCreatureDescription, showCreatureDetail } from './bestiary.js';
import { openTracker, closeTracker } from './combat.js';
import { closeEditor } from './editor.js';
import { renderShell, renderLibrary, renderScene, renderCreatures, cloneEncounter, filterCreatures, listCreatureCategories, categoryLabel } from './workspace.js';
import { BESTIARY_CHANGED_EVENT, findByKey, deleteCustomCreature } from './bestiary-registry.js';
import { adversaryFromCreature, rosterToAdversaries, rosterReading, draftFromCreature } from './npc-rules.js';
import { clampPlayers } from './fight-scaling.js';
import { translator, pluralTranslator } from './labels.js';
import { loadBuilder, saveBuilder, emptyBuilder, addToRoster, changeCount, filterBySource, bestiarySourceLine, renderSourceFilter, renderBuilderShell, renderBuilderList, renderRoster, renderReading } from './builder.js';

const L = translator('builder');
const P = pluralTranslator('builder');

let container = null;
let bestiaryData = [];
let loadVersion = 0;
const ui = { view: 'library', selectedId: null, search: '', status: 'all', bestiarySearch: '', tl: 'all', category: 'all', source: 'all', categories: [], targetId: '', drafts: {} };
let builder = loadBuilder();
const lookup = key => findByKey(bestiaryData, key);
const persistBuilder = () => saveBuilder(builder);
const isGM = () => canActAsGM();
const encounters = () => getState().encounters || [];
const findEncounter = id => encounters().find(e => String(e.id) === String(id));

export async function render(el) {
    container = el;
    const version = ++loadVersion;
    draw();
    document.removeEventListener(BESTIARY_CHANGED_EVENT, onBestiaryChanged);
    document.addEventListener(BESTIARY_CHANGED_EVENT, onBestiaryChanged);
    await reloadBestiary(version);
    try { await loadWikiData(); } catch (error) { console.warn('[Encounters] Wiki unavailable', error); }
}

async function reloadBestiary(version = loadVersion, { refresh = false } = {}) {
    try {
        bestiaryData = await loadBestiaryData({ refresh });
        ui.categories = listCreatureCategories(bestiaryData);
        if (version === loadVersion && container) { renderBestiary(); renderBuilder(); }
    } catch (error) { console.warn('[Encounters] Bestiary unavailable', error); }
}

function onBestiaryChanged() { if (container) reloadBestiary(); }

function draw() {
    if (!container) return;
    const selected = ui.selectedId == null ? null : findEncounter(ui.selectedId);
    container.innerHTML = selected
        ? renderScene({ ...selected, aftermath: ui.drafts[selected.id] ?? selected.aftermath }, isGM(), getState().timers || [])
        : renderShell(encounters(), ui, isGM());
    if (!selected) { renderList(); renderBestiary(); renderBuilder(); }
    attachEvents();
}

function fillCategorySelect(select, value) {
    if (!select || select.options.length > 1 || !ui.categories.length) return;
    for (const category of ui.categories) select.add(new Option(categoryLabel(category), category, false, category === value));
}

function renderBuilder() {
    const host = container?.querySelector('#builder-host');
    if (!host) return;
    if (!host.dataset.ready) {
        host.innerHTML = renderBuilderShell(builder, encounters(), isGM());
        host.dataset.ready = 'true';
        if (!isGM()) return;
        const categoryWrap = host.querySelector('#builder-category-wrap');
        if (categoryWrap) categoryWrap.innerHTML = `<label class="enc-field"><span>${escHtml(L('category', 'Category'))}</span><select id="builder-category"><option value="all">${escHtml(L('all', 'All'))}</option></select></label>`;
    }
    if (!isGM()) return;
    fillCategorySelect(host.querySelector('#builder-category'), builder.category);
    const sourceWrap = host.querySelector('#builder-source-wrap');
    if (sourceWrap) sourceWrap.innerHTML = renderSourceFilter('builder-source', bestiaryData, builder.source);
    const line = host.querySelector('#builder-source-line');
    if (line) line.textContent = bestiarySourceLine(bestiaryData);
    renderBuilderPicks();
    renderBuilderRoster();
}
function renderBuilderPicks() {
    const list = container?.querySelector('#builder-list');
    if (list) list.innerHTML = renderBuilderList(bestiaryData, builder);
}
function renderBuilderRoster() {
    const roster = container?.querySelector('#builder-roster');
    if (roster) roster.innerHTML = renderRoster(builder, lookup);
    const reading = container?.querySelector('#builder-reading');
    if (reading) reading.innerHTML = renderReading(builder, lookup);
}

function encounterFromBuilder() {
    const adversaries = rosterToAdversaries(builder.roster, lookup);
    const reading = rosterReading(builder.roster.map(r => lookup(r.key)).filter(Boolean));
    return {
        id: `enc_${generateId(20)}`,
        title: builder.title.trim() || (adversaries.length
            ? (adversaries.length > 1 ? L('autoTitleOthers', '{{value0}} and others', { value0: adversaries[0].name.replace(/ \d+$/, '') }) : adversaries[0].name.replace(/ \d+$/, ''))
            : L('newEncounterTitle', 'New encounter')),
        body: '', stakes: builder.stakes.trim(), location: builder.location.trim(),
        difficulty: reading.top || 3, status: 'draft', type: builder.type || 'combat',
        adversaries, created: Date.now(),
        partySize: builder.partySize, scaleToParty: builder.scaleToParty,
    };
}

async function openWizard(options) {
    const { openNpcWizard } = await import('./npc-wizard.js');
    return openNpcWizard(options);
}

// Called by the editor and tracker when returning to this workspace.
export function renderEncounters() { draw(); }
function renderList() {
    const list = container?.querySelector('#encounter-list');
    if (list) list.innerHTML = renderLibrary(encounters(), ui, isGM());
}
function renderBestiary() {
    const list = container?.querySelector('#bestiary-list');
    if (!list) return;
    // The category list arrives with the data, after the shell first draws.
    fillCategorySelect(container.querySelector('#bestiary-filter-category'), ui.category);
    const sourceWrap = container.querySelector('#bestiary-source-wrap');
    if (sourceWrap) sourceWrap.innerHTML = renderSourceFilter('bestiary-filter-source', bestiaryData, ui.source);
    const line = container.querySelector('#bestiary-source-line');
    if (line) line.textContent = bestiarySourceLine(bestiaryData);
    const described = bestiaryData.map(e => ({ ...e, description: getCreatureDescription(e) }));
    const visible = filterBySource(filterCreatures(described, { query: ui.bestiarySearch, tl: ui.tl, category: ui.category }), ui.source);
    const target = findEncounter(ui.targetId);
    list.innerHTML = renderCreatures(visible, isGM(), !!target && !target.archived && !target.trackerSession && target.status !== 'resolved');
}

export async function openEncounterEditor(id) {
    if (!isGM()) return showToast(i18nText("feature.encounters.onlyTheGMCanEditEncounters", null, "Only the GM can edit encounters."), 'error');
    ui.selectedId = id;
    const editor = await import('./editor.js');
    if (!isGM()) return;
    editor.openEditor(id);
}

function openCombatTracker(id) {
    if (!isGM()) return showToast(i18nText("feature.encounters.onlyTheGMCanRunEncounters", null, "Only the GM can run encounters."), 'error');
    ui.selectedId = id;
    openTracker(id).catch(error => showToast(i18nText("feature.encounters.couldNotOpenTrackerValue", { value0: error.message }, "Could not open tracker: {{value0}}"), 'error'));
}

export function attachEvents() {
    const root = container?.querySelector('.enc-workspace');
    if (!root || root.dataset.bound) return;
    root.dataset.bound = 'true';
    root.addEventListener('input', event => {
        if (event.target.id === 'encounter-search') { ui.search = event.target.value; renderList(); }
        if (event.target.id === 'bestiary-search') { ui.bestiarySearch = event.target.value; renderBestiary(); }
        if (event.target.name === 'aftermath') ui.drafts[event.target.closest('form').dataset.id] = event.target.value;
        const builderFields = { 'builder-title': 'title', 'builder-location': 'location', 'builder-stakes': 'stakes', 'builder-search': 'search' };
        if (builderFields[event.target.id]) {
            builder[builderFields[event.target.id]] = event.target.value; persistBuilder();
            if (event.target.id === 'builder-search') renderBuilderPicks();
        }
        if (event.target.id === 'builder-party') { builder.partySize = clampPlayers(event.target.value); persistBuilder(); renderBuilderRoster(); }
    });
    root.addEventListener('change', event => {
        if (event.target.id === 'encounter-status') { ui.status = event.target.value; renderList(); }
        if (event.target.id === 'bestiary-filter-tl') { ui.tl = event.target.value; renderBestiary(); }
        if (event.target.id === 'bestiary-filter-category') { ui.category = event.target.value; renderBestiary(); }
        if (event.target.id === 'encounter-target') { ui.targetId = event.target.value; renderBestiary(); }
        if (event.target.id === 'bestiary-filter-source') { ui.source = event.target.value; renderBestiary(); }
        const builderSelects = { 'builder-tl': 'tl', 'builder-category': 'category', 'builder-source': 'source', 'builder-type': 'type', 'builder-target': 'targetId' };
        if (builderSelects[event.target.id]) {
            builder[builderSelects[event.target.id]] = event.target.value; persistBuilder();
            if (['tl', 'category', 'source'].includes(builderSelects[event.target.id])) renderBuilderPicks();
            if (event.target.id === 'builder-type') renderBuilderRoster();
        }
        if (event.target.id === 'builder-fit') { builder.scaleToParty = event.target.checked; persistBuilder(); renderBuilderRoster(); }
        if (event.target.id === 'scene-party' || event.target.id === 'scene-fit') {
            const encounter = findEncounter(ui.selectedId);
            if (!isGM() || !encounter || encounter.trackerSession) return;
            if (event.target.id === 'scene-party') encounter.partySize = clampPlayers(event.target.value);
            else encounter.scaleToParty = event.target.checked;
            const id = event.target.id;
            saveState(); draw();
            container.querySelector(`#${id}`)?.focus();
        }
    });
    root.addEventListener('submit', event => {
        if (event.target.id !== 'enc-aftermath') return;
        event.preventDefault();
        if (!isGM()) return;
        const encounter = findEncounter(event.target.dataset.id);
        if (!encounter) return;
        encounter.aftermath = String(new FormData(event.target).get('aftermath') || '').trim().slice(0,12000);
        if (event.submitter?.name === 'resolve') encounter.status = 'resolved';
        delete ui.drafts[encounter.id];
        saveState(); draw(); showToast(event.submitter?.name === 'resolve' ? L('resolvedToast', 'Encounter resolved. Session and notes preserved.') : L('aftermathSaved', 'Aftermath saved.'), 'success');
    });
    root.addEventListener('click', event => {
        const button = event.target.closest('[data-enc-action]');
        if (!button || button.disabled) return;
        const { encAction: action, id } = button.dataset;
        if (action === 'view') { ui.view = id; ui.selectedId = null; draw(); return; }
        if (action === 'back') { ui.selectedId = null; ui.view = 'library'; draw(); return; }
        if (action === 'open') { ui.selectedId = id; draw(); return; }
        if (action === 'open-timers') { location.hash = 'timers'; return; }
        if (action === 'add-timer') {
            if (!isGM()) return showToast(i18nText("feature.encounters.onlyTheGMCanCreateTimers", null, "Only the GM can create timers."), 'error');
            const encounter = findEncounter(id);
            try { sessionStorage.setItem('fe-pending-timer', JSON.stringify({ encounterId: id, kind: 'threat', name: encounter ? `${encounter.title}: ` : '' })); } catch {}
            location.hash = 'timers';
            return;
        }
        if (action === 'creature') {
            const creature = lookup(id);
            if (creature) showCreatureDetail(creature, { readOnly: true, gm: isGM() });
            return;
        }
        // Recheck permissions at action time, not just while rendering controls.
        if (!isGM()) return showToast(i18nText("feature.encounters.onlyTheGMCanChangeEncounters", null, "Only the GM can change encounters."), 'error');
        if (action === 'new') return openEncounterEditor(null);
        if (action === 'edit') return openEncounterEditor(id);
        if (action === 'track') return openCombatTracker(id);
        if (action === 'add-creature') {
            const target = findEncounter(ui.targetId), creature = lookup(id);
            if (!target || !creature || target.archived || target.trackerSession || target.status === 'resolved') return showToast(i18nText("feature.encounters.chooseADraftTargetRunningEncountersAccept", null, "Choose a draft target. Running encounters accept imports in their tracker."), 'warning');
            (target.adversaries ||= []).push({ ...adversaryFromCreature(creature), body: getCreatureDescription(creature) });
            saveState(); showToast(i18nText("feature.encounters.valueAddedToValue", { value0: creature.name, value1: target.title }, "{{value0}} added to {{value1}}."), 'success'); return;
        }
        if (action === 'new-npc') {
            openWizard({ onSaved: record => {
                if (ui.view !== 'build') return;
                // The registry reloads on its change event; add by the key it will carry.
                addToRoster(builder, `custom:${record.id}`); persistBuilder();
            } });
            return;
        }
        if (action === 'edit-creature') {
            const creature = lookup(id);
            if (!creature) return;
            const custom = creature.source?.kind === 'custom';
            const draft = draftFromCreature(creature);
            if (!custom) { delete draft.id; draft.origin = { kind: 'copy', from: creature.name, source: creature.source?.label }; }
            openWizard({ draft, editing: custom, heading: custom ? L('editCreature', 'Edit creature') : L('copyCreature', 'Copy {{value0}}', { value0: creature.name }) });
            return;
        }
        if (action === 'delete-creature') {
            const creature = lookup(id);
            if (!creature || creature.source?.kind !== 'custom') return;
            if (!confirm(L('confirmDelete', 'Delete {{value0}} from your bestiary? Encounters that already use it keep their copy.', { value0: creature.name }))) return;
            deleteCustomCreature(creature.id);
            showToast(L('deleted', '{{value0}} deleted.', { value0: creature.name }), 'info');
            return;
        }
        if (action.startsWith('builder-')) return builderAction(action, id);
        const encounter = findEncounter(id); if (!encounter) return;
        if (action === 'clone') {
            const copy = cloneEncounter(encounter, `enc_${generateId(20)}`);
            getState().encounters.push(copy); ui.selectedId = copy.id;
        }
        if (action === 'archive') encounter.archived = !encounter.archived;
        if (action === 'reopen') encounter.status = encounter.trackerSession ? 'active' : 'draft';
        saveState(); draw();
    });
}

function builderAction(action, key) {
    if (action === 'builder-add') {
        const creature = lookup(key);
        if (!creature) return;
        addToRoster(builder, creature.key || key); persistBuilder();
        if (ui.view === 'build') { renderBuilderPicks(); renderBuilderRoster(); }
        else showToast(L('addedToBuilder', '{{value0}} added to the encounter builder.', { value0: creature.name }), 'success');
        return;
    }
    if (action === 'builder-inc') changeCount(builder, key, 1);
    if (action === 'builder-dec') changeCount(builder, key, -1);
    if (action === 'builder-remove') builder.roster = builder.roster.filter(r => r.key !== key);
    if (action === 'builder-clear') {
        if (builder.roster.length && !confirm(L('confirmClear', 'Clear the roster and the encounter details?'))) return;
        builder = { ...emptyBuilder(), search: builder.search, tl: builder.tl, category: builder.category, source: builder.source };
        persistBuilder();
        const host = container?.querySelector('#builder-host');
        if (host) delete host.dataset.ready;
        renderBuilder();
        return;
    }
    if (action === 'builder-save-new' || action === 'builder-add-to') {
        const adversaries = rosterToAdversaries(builder.roster, lookup);
        if (!adversaries.length) return showToast(L('needAdversary', 'Add at least one adversary first.'), 'warning');
        if (action === 'builder-save-new') {
            const encounter = encounterFromBuilder();
            (getState().encounters ||= []).push(encounter);
            saveState();
            showToast(L('savedDraft', 'Encounter “{{value0}}” saved as a draft.', { value0: encounter.title }), 'success');
            builder = { ...emptyBuilder(), search: builder.search, tl: builder.tl, category: builder.category, source: builder.source };
            persistBuilder();
            ui.selectedId = encounter.id; ui.view = 'library';
            draw();
            return;
        }
        const target = findEncounter(builder.targetId);
        if (!target || target.archived || target.trackerSession || target.status === 'resolved') return showToast(L('chooseDraftToast', 'Choose a draft encounter to add the roster to.'), 'warning');
        (target.adversaries ||= []).push(...adversaries);
        saveState();
        showToast(P('addedToTarget', adversaries.length, '{{count}} adversary added to {{value0}}.', '{{count}} adversaries added to {{value0}}.', { value0: target.title }), 'success');
        return;
    }
    persistBuilder();
    renderBuilderPicks();
    renderBuilderRoster();
}

export function destroy() { document.removeEventListener(BESTIARY_CHANGED_EVENT, onBestiaryChanged); container = null; loadVersion++; closeEditor(); closeTracker(); }
export function onActivate() {
    for (const [key, open] of [['fe-pending-combat-tracker',openCombatTracker],['fe-pending-encounter-editor',openEncounterEditor]]) {
        const id = sessionStorage.getItem(key);
        if (id) { sessionStorage.removeItem(key); open(id); }
    }
}
export default { render, destroy, attachEvents, onActivate };
