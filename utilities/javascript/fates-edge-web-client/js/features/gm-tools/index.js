/**
 * GM Tools Module - Advanced Campaign Management
 * 
 * Features:
 * - Scene management (Boons, timers, session archiving)
 * - Campaign Whiteboard (notes, drawings, sticky notes)
 * - Campaign Kanban Board (To Do, Doing, Done, Blocked)
 * - Encounter & Timer Integration
 * - Deck of Consequences / Crown Spread Integration
 * - Campaign Dashboard with active threats and opportunities
 * - Travel Planner (Cartomancy-based journey generation)
 * - Quick-Generate Panel (NPC, Location, Rumor)
 * - Session Log / Recap (automatic event logging)
 * - Tag Injector (scene tags affecting Position/DV)
 * - Ace Effects Integration (special effects on Ace draws)
 * - 🎥 Session Recording (screen+mic capture -> .zip bundle with a synced
 *   event SRT, optional best-effort live transcription) and a separate
 *   Session Log Export (JSON dump of the text log/VTT events)
 * - 🔄 Automation: auto-tick timers on Partial/Miss, auto-increment SB Bank
 *
 * ── NEW: Adventure Manager cross-links ───────────────────────────────
 * - Scene view now surfaces whatever adventure is currently `status:
 *   'active'` (title/act/scene), with Complete Scene / Start Encounter
 *   buttons right there — no more tab-switching to see where you are.
 * - Quick Generate NPCs/Locations/Rumors can be saved straight into the
 *   active adventure with one click, instead of being throwaway flavor.
 * - A Crown Spread drawn here can be turned into a full adventure
 *   template on the spot (reuses Adventure Manager's own parser via a
 *   dynamic import — no logic duplicated).
 * - Encounters started from an adventure scene now show which
 *   adventure/scene they came from in the Active Encounters list.
 * All cross-feature calls use dynamic import() (not a static import),
 * since Adventure Manager already imports logToSession/addVTTEvent from
 * *this* file — a static import the other way would be circular.
 */

import { t as i18nText } from '@core/i18n.js';
import { getState, addArchive, clearRollHistory, clearChatHistory, saveState, getStableClientId } from '@core/state.js';
import { resetTalentCharges } from '@core/talent-effects.js';
import {
    getSoundTracks, addSoundTrack, removeSoundTrack,
    playAmbience, stopAmbience, getCurrentAmbienceId, playSfx
} from '@core/soundboard.js';
import { getGmState, updateGmState } from '@core/state.js';
import { clamp, escHtml } from '@core/utils.js';
import { showToast } from '@components/Toast.js';
import { isFeatureVisible, getFeatureAccess } from '@core/feature-toggles.js';
import { 
    getSelectedRegion, 
    getRegionNames, 
    quickDraw, 
    quickCrownSpread,
    setSelectedRegion,
    onRegionChange,
    getRegionData,
    ensureRegionsReady,
    resetDeck,
    getDeckRemaining
} from '@features/decks/index.js';
import { isConnectedToServer } from '@core/websocket.js';

// Import media module
import {
    initMediaModule,
    startRecording as mediaStartRecording,
    stopRecording as mediaStopRecording,
    isCurrentlyRecording,
    getRecordingStatus,
    isLiveTranscriptionSupported
} from '@core/media.js';
import { SB_MENU, sceneBudget, spendBeats, endSceneBeats, regionSpends, regionName } from './story-beats.js';
import { TIMER_KINDS, TIMER_LOAD, tickAmount, applyTick, fillText, migrateCampaignTimers } from '../timers/rules.js';
import { clocksInPlay, encountersInPlay } from '../dashboard/summary.js';
import { SUIT_THEMES, SEVERITY, JOKERS, MAX_DRAW, drawCues, severityOf, highestCard, crownSpreadClocks, deckTextHtml } from './consequences.js';
import { ensureIds, campaignTimers, clockFor, makeCampaignClock, clockForThreat, clockForOpportunity } from './campaign.js';
import { threatLine } from '../encounters/workspace.js';

// ============================================================
// STATE
// ============================================================

let container = null;
let activeTab = 'scene';
let moduleCache = {};          // caches kanban, whiteboard, travel
let whiteboardData = {
    notes: [],
    drawings: [],
    stickyNotes: []
};
let kanbanData = {
    columns: {
        todo: { title: '📋 To Do', items: [] },
        doing: { title: '🔄 Doing', items: [] },
        done: { title: '✅ Done', items: [] },
        blocked: { title: '🚫 Blocked', items: [] }
    }
};
let campaignState = {
    activeThreats: [],
    opportunities: [],
    campaignTimers: [],
    notes: '',
    sessionLog: [],
    sceneTags: [],
    vttEvents: []
};

// 👇 NEW: last Quick Generate result, so "Save to Adventure" has
// something concrete to persist (rather than re-parsing rendered HTML).
let lastQuickGenResult = null; // { type: 'npc'|'location'|'rumor', data }

// 👇 NEW: last Crown Spread drawn from this tab, so "Build Adventure
// from this Reading" doesn't need to re-draw or guess at Decks' history.
let lastCrownSpreadReading = null; // { synthesis, cardNames, region }
let lastDeckDraw = null; // { kind: 'draw'|'crown'|'omen', count, cards, cardNames, synthesis, foreshadow:[{position,label,meaning}], clocksMade }

// ============================================================
// LOAD/SAVE
// ============================================================

function loadCampaignData() {
    const saved = getState();
    if (saved.campaign) {
        whiteboardData = saved.campaign.whiteboard || { notes: [], drawings: [], stickyNotes: [] };
        kanbanData = saved.campaign.kanban || { columns: { todo: { title: '📋 To Do', items: [] }, doing: { title: '🔄 Doing', items: [] }, done: { title: '✅ Done', items: [] }, blocked: { title: '🚫 Blocked', items: [] } } };
        campaignState = saved.campaign.state || { activeThreats: [], opportunities: [], campaignTimers: [], notes: '', sessionLog: [], sceneTags: [], vttEvents: [] };
        // Campaign timers now live in state.timers (scope 'campaign'); threats and opportunities need ids to link a clock.
        const moved = migrateCampaignTimers(saved);
        const ided = ensureIds(campaignState.activeThreats || [], 'threat') | ensureIds(campaignState.opportunities || [], 'opportunity');
        if (moved || ided) saveState();
    }
}

function saveCampaignData() {
    const saved = getState();
    if (!saved.campaign) saved.campaign = {};
    saved.campaign.whiteboard = whiteboardData;
    saved.campaign.kanban = kanbanData;
    saved.campaign.state = campaignState;
    saveState();
}

// ============================================================
// SESSION LOG & VTT EVENTS
// ============================================================

function logToSession(message, type = 'info') {
    const state = getState();
    if (!state.campaign) state.campaign = {};
    if (!state.campaign.state) state.campaign.state = {};
    if (!state.campaign.state.sessionLog) state.campaign.state.sessionLog = [];
    
    state.campaign.state.sessionLog.push({
        timestamp: new Date().toISOString(),
        time: new Date().toLocaleTimeString(),
        message: message,
        type: type
    });
    saveState();
    
    if (activeTab === 'campaign' || activeTab === 'session') {
        refreshView();
    }
}

function addVTTEvent(type, data = {}) {
    const state = getState();
    if (!state.campaign) state.campaign = {};
    if (!state.campaign.state) state.campaign.state = {};
    if (!state.campaign.state.vttEvents) state.campaign.state.vttEvents = [];
    
    const event = { timestamp: new Date().toISOString(), type, data };
    state.campaign.state.vttEvents.push(event);
    saveState();
    return event;
}

// ============================================================
// 👇 NEW: ADVENTURE MANAGER CROSS-LINKS
// ============================================================

// "The" active adventure, for cross-linking purposes, is whichever one
// has status 'active' — NOT Adventure Manager's own activeAdventureId
// (that just tracks whichever adventure is currently open in ITS UI,
// which may be none if that tab hasn't been visited this session).
// Reading state.adventures directly here is safe and read-only; no
// import of Adventure Manager needed just to look at data it already
// persists to shared state.
function getRunningAdventure() {
    const state = getState();
    return (state.adventures || []).find(a => a.status === 'active') || null;
}

function renderCurrentAdventurePanel() {
    const adventure = getRunningAdventure();
    if (!adventure) {
        return `
            <div class="panel">
                <h3 class="panel-title" data-i18n="feature.gm-tools.currentAdventure">📖 Current Adventure</h3>
                <p class="text-muted mt-1" data-i18n="feature.gm-tools.noAdventureIsCurrentlyActiveStartOne">No adventure is currently active. Start one from Adventure Manager.</p>
                <button class="btn btn-sm btn-secondary mt-1" onclick="window.openAdventureManager()" data-i18n="feature.gm-tools.openAdventureManager">📖 Open Adventure Manager</button>
            </div>
        `;
    }

    const act = adventure.acts?.[adventure.currentAct];
    const scene = act?.scenes?.[adventure.currentScene];
    const sceneCount = adventure.acts?.reduce((acc, a) => acc + (a.scenes?.length || 0), 0) || 0;
    const completedScenes = adventure.acts?.reduce((acc, a) => acc + (a.scenes?.filter(s => s.completed).length || 0), 0) || 0;

    return `
        <div class="panel" style="border-inline-start: 4px solid var(--gold);">
            <div class="flex-between">
                <h3 class="panel-title">📖 ${escHtml(adventure.title)}</h3>
                <span class="text-xs text-muted">${completedScenes}/${sceneCount} scenes</span>
            </div>
            ${act && scene ? `
                <div class="text-sm mt-1"><span class="text-muted" data-i18n="feature.gm-tools.act">Act:</span> ${escHtml(act.title)}</div>
                <div class="text-sm"><span class="text-muted" data-i18n="feature.gm-tools.scene">Scene:</span> ${escHtml(scene.title)}</div>
                <div class="flex gap-1 mt-2 flex-wrap">
                    <button class="btn btn-sm btn-danger" onclick="window.gmStartSceneEncounter()">⚔️ ${scene.encounterId ? 'Resume' : 'Start'} Encounter</button>
                    ${!scene.completed ? `<button class="btn btn-sm btn-primary" onclick="window.gmCompleteScene()" data-i18n="feature.gm-tools.completeScene">✓ Complete Scene</button>` : `<span class="badge badge-gold" data-i18n="feature.gm-tools.sceneComplete">✅ Scene Complete</span>`}
                    <button class="btn btn-sm btn-secondary" onclick="window.openAdventureManager()" data-i18n="feature.gm-tools.fullDetails">📖 Full Details</button>
                </div>
            ` : `
                <p class="text-muted mt-1" data-i18n="feature.gm-tools.thisAdventureHasNoScenesDefinedYet">This adventure has no scenes defined yet.</p>
                <button class="btn btn-sm btn-secondary mt-1" onclick="window.openAdventureManager()" data-i18n="feature.gm-tools.openAdventureManager">📖 Open Adventure Manager</button>
            `}
        </div>
    `;
}

// 👇 NEW: GM-only "Secrets & Factions" panel for whichever adventure is
// currently active. Surfaces adventure.knowledge[] (the GM truth behind
// each secret, plus its reveal condition) and adventure.factions[] right
// where a GM running a live session is already looking — the Scene tab —
// instead of requiring a tab-switch into Adventure Manager's detail view.
// This is GM Tools' own view, so no extra role gate is needed here beyond
// what already gates the tab itself.
function renderAdventureIntelPanel(adventure) {
    if (!adventure) return '';
    const knowledge = Array.isArray(adventure.knowledge) ? adventure.knowledge : [];
    const factions = Array.isArray(adventure.factions) ? adventure.factions : [];
    if (knowledge.length === 0 && factions.length === 0) return '';

    const knowledgeHtml = knowledge.length ? `
        <div class="panel" style="border-inline-start:2px solid var(--red);">
            <h4 style="margin:0;font-size:0.85rem;" data-i18n="feature.gm-tools.secretsGMOnly">🔒 Secrets (GM Only)</h4>
            <div style="max-height:220px;overflow-y:auto;margin-top:0.2rem;">
                ${knowledge.map(k => `
                    <div style="font-size:0.7rem;padding:0.25rem 0;border-bottom:1px solid var(--border);">
                        <div class="flex-between">
                            <span style="color:var(--gold);font-weight:600;">${escHtml(k.subject || 'Unknown')}</span>
                            <span class="${k.revealed ? 'badge badge-green' : 'badge'}" style="cursor:pointer;font-size:0.6rem;" onclick="window.gmToggleKnowledgeRevealed('${escHtml(k.id || '')}')" title="Click to mark ${k.revealed ? 'hidden' : 'revealed'}">${k.revealed ? '👁️ Revealed' : '🙈 Hidden'}</span>
                        </div>
                        <div style="color:var(--text2);font-size:0.68rem;margin-top:0.1rem;">${escHtml(k.gm || '')}</div>
                        ${k.revealCondition ? `<div style="color:var(--text3);font-size:0.62rem;margin-top:0.1rem;">⤷ Reveals when: ${escHtml(k.revealCondition)}</div>` : ''}
                    </div>
                `).join('')}
            </div>
        </div>
    ` : '';

    const factionsHtml = factions.length ? `
        <div class="panel" style="border-inline-start:2px solid var(--purple);">
            <h4 style="margin:0;font-size:0.85rem;" data-i18n="feature.gm-tools.factions">🏛️ Factions</h4>
            <div style="max-height:160px;overflow-y:auto;margin-top:0.2rem;">
                ${factions.map(f => `
                    <div style="font-size:0.7rem;padding:0.2rem 0;border-bottom:1px solid var(--border);">
                        <span style="font-weight:600;">${escHtml(f.name || 'Unnamed')}</span>
                        ${f.goals ? `<div style="color:var(--text2);font-size:0.65rem;">🎯 ${escHtml(f.goals)}</div>` : ''}
                        ${f.relationship ? `<div style="color:var(--text3);font-size:0.6rem;">🤝 ${escHtml(f.relationship)}</div>` : ''}
                    </div>
                `).join('')}
            </div>
        </div>
    ` : '';

    return `${knowledgeHtml}${factionsHtml}`;
}

window.gmToggleKnowledgeRevealed = async function(knowledgeId) {
    const adventure = getRunningAdventure();
    if (!adventure || !Array.isArray(adventure.knowledge)) return;
    const entry = adventure.knowledge.find(k => k.id === knowledgeId);
    if (!entry) return;
    entry.revealed = !entry.revealed;
    try {
        const advModule = await import('@features/adventure-manager/index.js');
        advModule.loadAdventuresFromState();
        advModule.saveAdventuresToState();
    } catch (e) {
        console.error('[GM Tools] Could not persist knowledge reveal:', e);
    }
    logToSession(`${entry.revealed ? '👁️' : '🙈'} Secret "${entry.subject || knowledgeId}" marked ${entry.revealed ? 'revealed' : 'hidden'} (${adventure.title})`, 'info');
    refreshView();
};

// ============================================================
// TAG INJECTOR
// ============================================================

function getSceneTags() {
    return getState().campaign?.state?.sceneTags || [];
}

function addSceneTag(tag) {
    tag = tag.toUpperCase().trim();
    if (!tag) {
        showToast(i18nText("feature.gm-tools.pleaseEnterATagName", null, "Please enter a tag name."), 'warning');
        return false;
    }
    const state = getState();
    if (!state.campaign) state.campaign = {};
    if (!state.campaign.state) state.campaign.state = {};
    if (!state.campaign.state.sceneTags) state.campaign.state.sceneTags = [];
    if (state.campaign.state.sceneTags.includes(tag)) {
        showToast(i18nText("feature.gm-tools.tagValueAlreadyActive", { value0: tag }, "Tag [{{value0}}] already active."), 'warning');
        return false;
    }
    state.campaign.state.sceneTags.push(tag);
    saveState();
    refreshView();
    logToSession(`🏷️ Tag applied: [${tag}]`, 'info');
    showToast(i18nText("feature.gm-tools.tagValueApplied", { value0: tag }, "Tag [{{value0}}] applied."), 'success');
    return true;
}

function removeSceneTag(tag) {
    const state = getState();
    if (!state.campaign?.state?.sceneTags) return false;
    state.campaign.state.sceneTags = state.campaign.state.sceneTags.filter(t => t !== tag);
    saveState();
    refreshView();
    logToSession(`🏷️ Tag removed: [${tag}]`, 'info');
    return true;
}

function clearSceneTags() {
    const state = getState();
    if (!state.campaign?.state?.sceneTags) return;
    state.campaign.state.sceneTags = [];
    saveState();
    refreshView();
    logToSession('🏷️ All tags cleared.', 'info');
    showToast(i18nText("feature.gm-tools.allTagsCleared", null, "All tags cleared."), 'info');
}

/**
 * Scene tags are reminders of the circumstances in play. The SRD charges a
 * circumstance once: it raises the DV of a task *or* worsens Position,
 * whichever the fiction points at — never a fixed sum of both.
 */
function getTagEffects() {
    return { activeTags: getSceneTags() };
}

// ============================================================
// QUICK GENERATE
// ============================================================

const REGION_NAMES = {
    acasia: { first: ['Alboin', 'Authari', 'Liutprand', 'Desiderius'], surnames: ['da Ponte', 'del Ferro', 'di Rocca'], epithets: ['the Stiff', 'Bridge-Born', 'Ash-Finger'] },
    ecktoria: { first: ['Valerius', 'Marcellus', 'Lucius', 'Tiberius'], surnames: ['de Urbe', 'Aquilinus', 'Lateranus'], epithets: ['the Iron', 'Flame-Touched', 'Bread-Counter'] },
    vhasia: { first: ['Valdais', 'Wymund', 'Renaud', 'Corin'], surnames: ['de la Marche', "l'Ever", 'de Lence'], epithets: ['the Unwed', 'Bell-Sworn', 'Ash-Banner'] }
    // Abbreviated for brevity, same as original file
};

function getNamesForRegion(region) {
    const key = region?.toLowerCase() || 'acasia';
    return REGION_NAMES[key] || REGION_NAMES.acasia;
}

function getRandomItem(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
}

function generateRandomName(region) {
    // Prefer the loaded region file's own name lists (every region has them).
    const fromFile = regionName(getRegionData());
    if (fromFile) {
        const [name, ...rest] = fromFile.name.split(' ');
        return { name, surname: rest.join(' '), epithet: fromFile.epithet || '' };
    }
    const names = getNamesForRegion(region);
    return {
        name: getRandomItem(names.first),
        surname: getRandomItem(names.surnames),
        epithet: getRandomItem(names.epithets)
    };
}

/**
 * A drawn card's entry in the loaded region deck, as plain text.
 *
 * The Decks feature loads each region through transformRegionData, which keys
 * every suit by rank: { spades: { '7': 'Title: text [Leverage: …] <em>flavor</em>' } }.
 * The entry is markup-bearing display text; strip it to plain text here and
 * let the renderers escape it. Returns null for a Joker or a rank the region
 * leaves blank, so each generator can use its own fallback.
 * @returns {{title: string, text: string, full: string}|null}
 */
export function cardEntryFromRegion(card, regionData) {
    const entry = card && regionData?.[card.suit]?.[card.rank];
    if (typeof entry !== 'string') return null;
    const full = entry.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    if (!full) return null;
    const cut = full.indexOf(': ');
    const title = cut > 0 && cut <= 80 ? full.slice(0, cut) : '';
    return { title, text: title ? full.slice(cut + 2) : full, full };
}

async function generateQuickNPC() {
    const region = getSelectedRegion() || 'Acasia';
    const data = getRegionData();
    if (!data) return showToast(i18nText("feature.gm-tools.noRegionDataLoaded", null, "No region data loaded."), 'error');
    
    try {
        const result = await quickDraw(2);
        if (!result) return;
        const cards = result.cards;
        const motivation = cardEntryFromRegion(cards[0], data)?.full || 'A matter of loyalty arises.';
        const complication = cardEntryFromRegion(cards[1], data)?.full || 'No complication.';
        const names = generateRandomName(region);
        lastQuickGenResult = {
            type: 'npc',
            data: {
                name: `${names.name} ${names.surname}`,
                role: names.epithet,
                motivation: `${motivation} Complication: ${complication}`
            }
        };
        displayQuickGenResult(renderNPC({ ...names, motivation, complication }));
        logToSession(`👤 Generated NPC: ${names.name} "${names.epithet}"`, 'success');
    } catch (err) {
        console.error('[GM Tools] Quick Generate npc failed:', err);
        showToast(i18nText("feature.gm-tools.errorGeneratingNPC", null, "Error generating NPC."), 'error');
    }
}

async function generateQuickLocation() {
    const region = getSelectedRegion() || 'Acasia';
    const data = getRegionData();
    if (!data) return showToast(i18nText("feature.gm-tools.noRegionDataLoaded", null, "No region data loaded."), 'error');
    
    try {
        const result = await quickDraw(2);
        if (!result) return;
        const cards = result.cards;
        const placeEntry = cardEntryFromRegion(cards[0], data);
        const place = placeEntry?.full || 'A place of significance.';
        const leverage = cardEntryFromRegion(cards[1], data)?.full || 'A hidden opportunity.';
        const name = placeEntry?.title || (place.length > 30 ? place.substring(0, 30) + '…' : place);
        lastQuickGenResult = {
            type: 'location',
            data: {
                name,
                description: `${place} Leverage: ${leverage}`
            }
        };
        displayQuickGenResult(renderLocation({ name, place, leverage, region }));
        logToSession(`📍 Generated Location: ${name}`, 'success');
    } catch (err) {
        console.error('[GM Tools] Quick Generate location failed:', err);
        showToast(i18nText("feature.gm-tools.errorGeneratingLocation", null, "Error generating location."), 'error');
    }
}

async function generateQuickRumor() {
    const region = getSelectedRegion() || 'Acasia';
    const data = getRegionData();
    if (!data) return showToast(i18nText("feature.gm-tools.noRegionDataLoaded", null, "No region data loaded."), 'error');
    
    try {
        const result = await quickDraw(1);
        if (!result) return;
        const card = result.cards[0];
        const meaning = cardEntryFromRegion(card, data)?.full || 'A rumor is circulating.';
        lastQuickGenResult = {
            type: 'rumor',
            data: { text: meaning, region }
        };
        displayQuickGenResult(renderRumor({ text: meaning, region }));
        logToSession(`📜 Generated Rumor: ${meaning.substring(0, 50)}...`, 'info');
    } catch (err) {
        console.error('[GM Tools] Quick Generate rumor failed:', err);
        showToast(i18nText("feature.gm-tools.errorGeneratingRumor", null, "Error generating rumor."), 'error');
    }
}

function renderNPC(npc) {
    return `
        <div class="flex flex-col gap-1">
            <strong class="text-gold">${escHtml(`${npc.name} ${npc.surname}`.trim())}</strong>
            ${npc.epithet ? `<em class="text-muted">“${escHtml(npc.epithet)}”</em>` : ''}
            <div class="text-sm mt-1"><span class="text-muted" data-i18n="feature.gm-tools.motivation">🎯 Motivation:</span> ${escHtml(npc.motivation)}</div>
            <div class="text-sm"><span class="text-muted" data-i18n="feature.gm-tools.complication">⚡ Complication:</span> ${escHtml(npc.complication)}</div>
            <button class="btn btn-xs btn-primary mt-1" style="align-self:flex-start;" onclick="window.gmSaveQuickGenToAdventure()" data-i18n="feature.gm-tools.saveToAdventure">📌 Save to Adventure</button>
        </div>
    `;
}

function renderLocation(loc) {
    return `
        <div class="flex flex-col gap-1">
            <strong class="text-gold">📍 ${escHtml(loc.name)}</strong>
            <div class="text-sm text-muted">Region: ${escHtml(loc.region)}</div>
            <div class="text-sm mt-1"><span class="text-muted" data-i18n="feature.gm-tools.place">Place:</span> ${escHtml(loc.place)}</div>
            <div class="text-sm"><span class="text-muted" data-i18n="feature.gm-tools.leverage">Leverage:</span> ${escHtml(loc.leverage)}</div>
            <button class="btn btn-xs btn-primary mt-1" style="align-self:flex-start;" onclick="window.gmSaveQuickGenToAdventure()" data-i18n="feature.gm-tools.saveToAdventure">📌 Save to Adventure</button>
        </div>
    `;
}

function renderRumor(rumor) {
    return `
        <div class="flex flex-col gap-1">
            <div class="text-sm italic">“${escHtml(rumor.text)}”</div>
            <div class="text-xs text-muted">Region: ${escHtml(rumor.region)}</div>
            <button class="btn btn-xs btn-primary mt-1" style="align-self:flex-start;" onclick="window.gmSaveQuickGenToAdventure()" data-i18n="feature.gm-tools.saveToAdventureNotes">📌 Save to Adventure Notes</button>
        </div>
    `;
}

function displayQuickGenResult(html) {
    const el = document.getElementById('quick-gen-result');
    if (el) {
        el.innerHTML = html;
        el.style.borderLeftColor = 'var(--gold)';
    }
}

// ============================================================
// AUTOMATION: AUTO-TICK & SB BANK
// ============================================================

// Get the active adventure's timers (stored in state.timers and linked via timerIds)
function getActiveAdventureTimers() {
    const adventure = getRunningAdventure();
    if (!adventure || !adventure.timerIds || adventure.timerIds.length === 0) return [];
    const state = getState();
    const timers = state.timers || [];
    return timers.filter(t => adventure.timerIds.includes(t.id));
}

// Tick the timers of the active adventure by the given amount
function tickActiveSceneTimer(adventureId, amount = 1) {
    const adventure = getRunningAdventure();
    if (!adventure) {
        console.warn('[GM Tools] No active adventure to tick timers.');
        return false;
    }
    if (adventure.id !== adventureId) {
        // In case we get an adventureId from the event, but the active adventure may have changed
        // We'll still use the active one, but log a warning.
        console.warn('[GM Tools] Tick requested for adventure ' + adventureId + ' but active is ' + adventure.id);
    }
    const timers = getActiveAdventureTimers();
    if (timers.length === 0) {
        console.warn('[GM Tools] No timers linked to active adventure.');
        return false;
    }
    let ticked = false;
    timers.forEach(timer => {
        const before = timer.current;
        timer.current = Math.min(timer.current + amount, timer.segments);
        if (timer.current !== before) {
            ticked = true;
            // Update the timer in state
            const state = getState();
            const idx = state.timers.findIndex(t => t.id === timer.id);
            if (idx !== -1) state.timers[idx] = timer;
            saveState();
            // Check completion
            if (timer.current >= timer.segments) {
                showToast(i18nText("feature.gm-tools.timerValueCompleted", { value0: timer.name }, "⏱️ Timer \"{{value0}}\" completed!"), 'warning');
                logToSession(`⏱️ Timer "${timer.name}" completed!`, 'warning');
                // Optionally, dispatch an event for the adventure manager to handle scene transitions
                document.dispatchEvent(new CustomEvent('timer-completed', { detail: { timerId: timer.id, adventureId: adventure.id } }));
            }
        }
    });
    if (ticked) {
        // Refresh the view to update progress bars
        refreshView();
        // Also show a toast for the tick
        showToast(i18nText("feature.gm-tools.timersTickedValueForValue", { value0: amount, value1: adventure.title }, "⏱️ Timers ticked ({{value0}}) for \"{{value1}}\""), 'info');
    }
    return ticked;
}

// Handle "timer-tick-request" events
function onTimerTickRequest(event) {
    const gmState = getGmState();
    if (!gmState.autoTickTimers) return; // Auto-tick disabled

    const { adventureId, amount = 1 } = event.detail || {};
    const activeAdventure = getRunningAdventure();
    if (!activeAdventure) {
        console.warn('[GM Tools] Timer tick requested but no active adventure.');
        return;
    }
    // Use the provided adventureId or fallback to active adventure id
    const targetId = adventureId || activeAdventure.id;
    tickActiveSceneTimer(targetId, amount);
}

// Handle "sb-generated" events.
//
// This bank is the counter that matters. The die roller deliberately keeps no
// standing total of its own -- it works out what a roll produced, once, after
// every re-roll in the sequence, and hands the number here. A GM spends from
// one place, so one place counts.
//
// Two feeders now reach this: the character roller, when a roll finishes, and
// the VTT chat pipeline, when a roll message is processed. A roll made with
// the VTT open goes through both, so the same beats would be banked twice.
// Dedupe on the roll's own id rather than on the feeder, because which feeder
// arrives first is a question of which tab is open.
const bankedRollIds = new Set();
const BANKED_ROLL_MEMORY = 200;   // plenty for a session; bounded so it cannot grow forever

function onSbGenerated(event) {
    const { count = 1, rollId = null } = event.detail || {};
    if (rollId) {
        if (bankedRollIds.has(rollId)) return;
        bankedRollIds.add(rollId);
        if (bankedRollIds.size > BANKED_ROLL_MEMORY) {
            // Drop the oldest; Set preserves insertion order.
            bankedRollIds.delete(bankedRollIds.values().next().value);
        }
    }
    const gmState = getGmState();
    const newTotal = (gmState.sbBank || 0) + count;
    updateGmState({ sbBank: newTotal });
    showToast(i18nText("feature.gm-tools.storyBeatValueTotalValue", { value0: count, value1: newTotal }, "🎲 Story Beat +{{value0}} (Total: {{value1}})"), 'info');
    logToSession(`🎲 Story Beat +${count} (Bank: ${newTotal})`, 'success');
}

// Set up event listeners (call once)
function initAutomationListeners() {
    document.addEventListener('timer-tick-request', onTimerTickRequest);
    document.addEventListener('sb-generated', onSbGenerated);
    console.log('[GM Tools] Automation listeners initialized.');
}

// ============================================================
// RENDER
// ============================================================

function render(el) {
    container = el;
    loadCampaignData();

    // BUGFIX: was `state.sessionId || 'local-' + Date.now().toString(36)`,
    // which minted a fresh random id every time this render() ran (i.e.
    // every visit to GM Tools) since state.sessionId was never actually
    // assigned. See getStableClientId() in core/state.js for why that
    // desynced the recording HUD's start/stop tracking and could leave it
    // stuck showing "Someone is recording" after navigating away and back.
    const userId = getStableClientId();
    initMediaModule(userId);

    // Init automation listeners (only once)
    if (!window.__gmAutomationInitialized) {
        initAutomationListeners();
        window.__gmAutomationInitialized = true;
    }

    // ─── Use feature-toggles for view-only detection ──────────────
    const { accessible, reason } = getFeatureAccess('gm-tools');
    const isViewOnly = !accessible;

    container.innerHTML = `
        <div class="gm-tools-modern-layout flex flex-col gap-2">
            <header class="gm-tools-header">
                <h1 class="page-title" data-i18n="feature.gm-tools.gmTools">⚙️ GM Tools</h1>
                <p class="page-sub" data-i18n="feature.gm-tools.manageScenesCampaignTrackingWhiteboardKanbanBoard">Manage scenes, campaign tracking, whiteboard, Kanban board, and journey planning.</p>
                ${isViewOnly ? `<div class="text-muted text-sm" style="color:var(--gold);">👁️ View-only mode: ${reason === 'gm-only' ? 'Only the GM can access these tools.' : 'You have hidden this feature from your sidebar.'}</div>` : ''}
                <div class="flex gap-1 flex-center flex-wrap mt-1">
                    <span class="text-sm text-muted" data-i18n="feature.gm-tools.region">📍 Region:</span>
                    <select id="gm-region-select" aria-label="Region for deck draws and quick generation" style="max-width:220px;" ${isViewOnly ? 'disabled' : ''}>
                        <option value="" data-i18n="feature.gm-tools.loadingRegions">Loading regions…</option>
                    </select>
                    <span class="text-muted text-xs" data-i18n="feature.gm-tools.sharedWithTheDeckOfConsequences">Shared with the Deck of Consequences.</span>
                </div>
            </header>

            <div class="flex gap-1 flex-center flex-wrap" style="border-bottom: 1px solid var(--border); padding-bottom: 0.5rem; margin-bottom: 0.5rem;">
                <button class="btn btn-sm btn-gold gm-tab active" data-view="scene" data-i18n="feature.gm-tools.scene_1np1h">🎬 Scene</button>
                <button class="btn btn-sm btn-secondary gm-tab" data-view="kanban" data-i18n="feature.gm-tools.kanban">📋 Kanban</button>
                <button class="btn btn-sm btn-secondary gm-tab" data-view="whiteboard" data-i18n="feature.gm-tools.whiteboard">✏️ Whiteboard</button>
                <button class="btn btn-sm btn-secondary gm-tab" data-view="campaign" data-i18n="feature.gm-tools.campaign">🏛️ Campaign</button>
                <button class="btn btn-sm btn-secondary gm-tab" data-view="consequences" data-i18n="feature.gm-tools.consequences">🃏 Consequences</button>
                <button class="btn btn-sm btn-secondary gm-tab" data-view="travel" data-i18n="feature.gm-tools.travel">🗺️ Travel</button>
                <button class="btn btn-sm btn-secondary gm-tab" data-view="session" data-i18n="feature.gm-tools.session">🎥 Session</button>
            </div>

            <div id="gm-view-container" class="flex flex-col gap-2">
                ${renderView('scene')}
            </div>
        </div>
    `;

    if (!container.dataset.gmSceneBound) {
        container.dataset.gmSceneBound = '1';
        container.addEventListener('click', handleSceneAction);
        container.addEventListener('change', handleSceneAction);
        container.addEventListener('submit', e => {
            const form = e.target.closest('[data-gm-form="camp-clock"]');
            if (!form) return;
            e.preventDefault();
            if (getFeatureAccess('gm-tools').accessible && addCampaignClockFromForm(form) && activeTab === 'campaign') refreshView();
        });
    }
    attachEvents();
    // Region discovery is async and must not block the first paint: the
    // header select renders as "Loading regions…" and is filled in when
    // this resolves. Doing it here (rather than only on the Consequences
    // tab) is the point — Quick Generate on the Scene tab needs a region
    // too, and used to get whatever null fell back to.
    initRegionControls();
}

function renderView(view) {
    activeTab = view;
    // Reload data when switching views
    loadCampaignData();
    switch(view) {
        case 'scene': return renderSceneView();
        case 'kanban': return renderKanbanView();
        case 'whiteboard': return renderWhiteboardView();
        case 'campaign': return renderCampaignView();
        case 'consequences': return renderConsequencesView();
        case 'travel': return renderTravelView();
        case 'session': return renderSessionView();
        default: return renderSceneView();
    }
}

// ============================================================
// SAFETY TOOLS
// ============================================================

function getCampaignSafety() {
    const state = getState();
    if (!state.campaign) state.campaign = {};
    if (!state.campaign.safety) state.campaign.safety = { lines: '', veils: '', sessionZero: {} };
    return state.campaign.safety;
}

function saveCampaignSafety(updates) {
    const state = getState();
    if (!state.campaign) state.campaign = {};
    if (!state.campaign.safety) state.campaign.safety = { lines: '', veils: '', sessionZero: {} };
    Object.assign(state.campaign.safety, updates);
    saveState();
    refreshView();
}

function renderSafetyToolsPanel() {
    const safety = getCampaignSafety();
    return `
        <div class="panel">
            <h3 class="panel-title" data-i18n="feature.gm-tools.safetyTools">🛡️ Safety Tools</h3>
            <p class="text-muted text-sm" data-i18n="feature.gm-tools.setYourGroupSSafetyBoundariesThese">Set your group's safety boundaries. These will be shown when the X‑Card is called.</p>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;margin-top:0.5rem;">
                <div>
                    <label style="font-size:0.8rem;font-weight:600;" data-i18n="feature.gm-tools.linesNeverToAppear">Lines (never to appear)</label>
                    <textarea id="safety-lines" rows="2" style="width:100%;background:var(--bg3);border:1px solid var(--border);border-radius:var(--radius);padding:0.3rem;font-size:0.8rem;">${escHtml(safety.lines || '')}</textarea>
                    <span class="text-muted text-xs" data-i18n="feature.gm-tools.thingsThatAreAbsolutelyOffLimits">Things that are absolutely off-limits.</span>
                </div>
                <div>
                    <label style="font-size:0.8rem;font-weight:600;" data-i18n="feature.gm-tools.veilsFadeToBlack">Veils (fade to black)</label>
                    <textarea id="safety-veils" rows="2" style="width:100%;background:var(--bg3);border:1px solid var(--border);border-radius:var(--radius);padding:0.3rem;font-size:0.8rem;">${escHtml(safety.veils || '')}</textarea>
                    <span class="text-muted text-xs" data-i18n="feature.gm-tools.thingsThatCanHappenOffScreen">Things that can happen off-screen.</span>
                </div>
            </div>

            <button class="btn btn-sm btn-primary mt-1" id="safety-save-btn" data-i18n="feature.gm-tools.saveSafetySettings">💾 Save Safety Settings</button>

            <details style="margin-top:0.5rem;">
                <summary style="cursor:pointer;font-size:0.8rem;color:var(--text2);" data-i18n="feature.gm-tools.sessionZeroChecklist">📋 Session Zero Checklist</summary>
                <div style="padding:0.5rem 0.3rem;font-size:0.8rem;">
                    ${renderSessionZeroChecklist(safety.sessionZero || {})}
                </div>
            </details>
        </div>
    `;
}

function renderSessionZeroChecklist(sessionZero) {
    const fields = [
        { id: 'tone', label: 'Tone of the campaign', placeholder: 'e.g., heroic, grim, mysterious' },
        { id: 'length', label: 'Campaign length', placeholder: 'e.g., one-shot, 6 sessions, ongoing' },
        { id: 'characterHooks', label: 'Character hooks', placeholder: 'What themes are you excited to explore?' },
    ];
    return fields.map(f => `
        <div style="margin-bottom:0.3rem;">
            <label style="font-size:0.75rem;">${escHtml(f.label)}</label>
            <input type="text" id="sz-${f.id}" value="${escHtml(sessionZero[f.id] || '')}" placeholder="${escHtml(f.placeholder)}" style="width:100%;background:var(--bg3);border:1px solid var(--border);border-radius:var(--radius);padding:0.2rem 0.4rem;font-size:0.8rem;" />
        </div>
    `).join('') + `
        <div style="margin-bottom:0.3rem;">
            <label class="inline-check" style="font-size:0.75rem;">
                <input type="checkbox" id="sz-consent" ${sessionZero.consent ? 'checked' : ''} />
                I have discussed consent with the group.
            </label>
        </div>
        <button class="btn btn-xs btn-secondary" id="sz-save-btn" data-i18n="feature.gm-tools.saveSessionZero">Save Session Zero</button>
    `;
}
// ============================================================
// SOUNDBOARD (ambience loop + one-shot SFX)
// ============================================================

function renderSoundboardPanel(isViewOnly) {
    const tracks = getSoundTracks();
    const ambienceTracks = tracks.filter(t => t.type === 'ambience');
    const sfxTracks = tracks.filter(t => t.type === 'sfx');
    const currentAmbienceId = getCurrentAmbienceId();

    const ambienceOptions = ambienceTracks.map(t =>
        `<option value="${t.id}" ${t.id === currentAmbienceId ? 'selected' : ''}>${escHtml(t.name)}</option>`
    ).join('');

    const sfxButtons = sfxTracks.map(t => {
        const attrTitle = t.attribution ? ` \u2014 attribution: ${escHtml(t.attribution.author)} (${escHtml(t.attribution.license)})` : '';
        return `
        <span style="display:inline-flex;align-items:center;gap:0.2rem;background:var(--bg3);border:1px solid var(--border);border-radius:999px;padding:0.2rem 0.3rem 0.2rem 0.6rem;font-size:0.78rem;">
            <button type="button" class="btn-sound-sfx" data-id="${t.id}" style="background:none;border:none;color:var(--text);cursor:pointer;font-size:0.78rem;padding:0;" ${isViewOnly ? 'disabled' : ''} title="${escHtml(t.name)}${attrTitle}">🔊 ${escHtml(t.name)}${t.attribution ? ' ⚠' : ''}</button>
            <button type="button" class="btn-sound-remove" data-id="${t.id}" style="background:none;border:none;color:var(--text3);cursor:pointer;font-size:0.72rem;padding:0 0.2rem;" ${isViewOnly ? 'disabled' : ''} title="Remove">✕</button>
        </span>
    `;
    }).join('');

    return `
        <div class="panel">
            <h3 class="panel-title" data-i18n="feature.gm-tools.soundboard">🔊 Soundboard</h3>
            <div style="display:flex;flex-direction:column;gap:0.5rem;margin-top:0.3rem;">
                <div>
                    <label style="font-size:0.75rem;color:var(--text2);" data-i18n="feature.gm-tools.ambienceLoops">Ambience (loops)</label>
                    <div style="display:flex;gap:0.4rem;flex-wrap:wrap;align-items:center;margin-top:0.2rem;">
                        <select id="sb-ambience-select" style="flex:1;min-width:140px;background:var(--bg3);border:1px solid var(--border);border-radius:var(--radius);padding:0.2rem 0.4rem;font-size:0.8rem;" ${isViewOnly ? 'disabled' : ''}>
                            <option value="">${ambienceTracks.length ? '— choose ambience —' : 'No ambience tracks yet'}</option>
                            ${ambienceOptions}
                        </select>
                        <button class="btn btn-xs btn-secondary" id="sb-ambience-play" ${isViewOnly ? 'disabled' : ''}>▶ Play</button>
                        <button class="btn btn-xs btn-secondary" id="sb-ambience-stop" ${isViewOnly || !currentAmbienceId ? 'disabled' : ''}>⏹ Stop</button>
                    </div>
                    ${(() => {
                        const playing = ambienceTracks.find(t => t.id === currentAmbienceId);
                        if (!playing?.attribution) return '';
                        const a = playing.attribution;
                        const safeHref = /^https?:\/\//i.test(String(a.url || '')) ? escHtml(a.url) : '';
        return `<div style="font-size:0.7rem;color:var(--text3);margin-top:0.2rem;">⚠ Attribution: ${safeHref ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" style="color:var(--text2);">${escHtml(a.author)}</a>` : escHtml(a.author || '')} &middot; ${escHtml(a.license || '')}</div>`;
                    })()}
                </div>
                <div>
                    <label style="font-size:0.75rem;color:var(--text2);" data-i18n="feature.gm-tools.sfxOneShot">SFX (one-shot)</label>
                    <div id="sb-sfx-list" style="display:flex;flex-wrap:wrap;gap:0.3rem;margin-top:0.2rem;">
                        ${sfxButtons || '<span style="font-size:0.75rem;color:var(--text3);">No SFX yet.</span>'}
                    </div>
                </div>
                <div class="flex" style="gap:0.4rem;">
                    <button class="btn btn-xs btn-secondary" id="sb-add-sound-btn" ${isViewOnly ? 'disabled' : ''}>+ Add Sound</button>
                    <button class="btn btn-xs btn-gold" id="sb-search-sound-btn" ${isViewOnly ? 'disabled' : ''}>🔎 Search Sounds</button>
                </div>
            </div>
        </div>
    `;
}

function handleOpenSoundSearch() {
    import('./sound-search.js').then(module => {
        module.openSoundSearchModal({ onChange: refreshView });
    }).catch(err => {
        console.error('Failed to load sound search:', err);
        showToast(i18nText("feature.gm-tools.soundSearchNotAvailable", null, "Sound search not available."), 'error');
    });
}

function handleAddSound() {
    const name = prompt(i18nText("feature.gm-tools.soundNameEGTavernMurmurSword", null, "Sound name (e.g. \"Tavern murmur\", \"Sword clash\"):"));
    if (!name || !name.trim()) return;
    const url = prompt(i18nText("feature.gm-tools.audioURLMp3OggWavLink", null, "Audio URL (mp3/ogg/wav link):"));
    if (!url || !url.trim()) return;
    const isAmbience = confirm(i18nText("feature.gm-tools.isThisALoopingAMBIENCETrackOK", null, "Is this a looping AMBIENCE track?\n\nOK = Ambience (loops)\nCancel = one-shot SFX"));
    addSoundTrack({ name: name.trim(), url: url.trim(), type: isAmbience ? 'ambience' : 'sfx' });
    showToast(i18nText("feature.gm-tools.addedValueToTheSoundboard", { value0: name.trim() }, "🔊 Added \"{{value0}}\" to the soundboard."), 'success');
    refreshView();
}

function attachSoundboardEvents() {
    document.getElementById('sb-add-sound-btn')?.addEventListener('click', handleAddSound);
    document.getElementById('sb-search-sound-btn')?.addEventListener('click', handleOpenSoundSearch);

    document.getElementById('sb-ambience-play')?.addEventListener('click', () => {
        const id = document.getElementById('sb-ambience-select')?.value;
        if (!id) { showToast(i18nText("feature.gm-tools.chooseAnAmbienceTrackFirst", null, "Choose an ambience track first."), 'warning'); return; }
        // Plays for the whole table when connected (see vtt/mixer.js).
        import('@features/vtt/mixer.js').then(m => m.cuePlayTrack(id, 2000)).catch(() => playAmbience(id)).finally(refreshView);
    });
    document.getElementById('sb-ambience-stop')?.addEventListener('click', () => {
        import('@features/vtt/mixer.js').then(m => m.cueStop(1500)).catch(() => stopAmbience()).finally(refreshView);
    });

    document.querySelectorAll('.btn-sound-sfx').forEach(btn => {
        btn.addEventListener('click', () => import('@features/vtt/mixer.js').then(m => m.cueSfx(btn.dataset.id)).catch(() => playSfx(btn.dataset.id)));
    });
    document.querySelectorAll('.btn-sound-remove').forEach(btn => {
        btn.addEventListener('click', () => {
            removeSoundTrack(btn.dataset.id);
            refreshView();
        });
    });
}

// ============================================================
// SCENE VIEW
// ============================================================

function renderSceneView() {
    const state = getState();
    const tagEffects = getTagEffects();
    const gmState = getGmState();
    const autoTick = gmState.autoTickTimers || false;
    const { accessible } = getFeatureAccess('gm-tools');
    const isViewOnly = !accessible;

    return `
        <div class="flex flex-col gap-2">
            ${renderCurrentAdventurePanel()}
            ${renderAdventureIntelPanel(getRunningAdventure())}

            <div class="panel">
                <h3 class="panel-title" data-i18n="feature.gm-tools.gmSettings">⚙️ GM Settings</h3>
                <div class="flex gap-1 flex-center flex-wrap mt-1">
                    <label class="inline-check" style="display:flex;align-items:center;gap:0.5rem;cursor:pointer;">
                        <input type="checkbox" id="auto-tick-toggle" ${autoTick ? 'checked' : ''} ${isViewOnly ? 'disabled' : ''} />
                        <span>Auto-tick active timers on Partial/Miss</span>
                    </label>
                    <span class="text-muted text-xs" data-i18n="feature.gm-tools.storyBeatsAutoIncrementTheSBBank">(Story Beats auto‑increment the SB Bank)</span>
                </div>
            </div>
            ${renderSafetyToolsPanel()}
            ${renderStoryBeatsPanel(isViewOnly)}
            <div class="panel">
                <h3 class="panel-title" data-i18n="feature.gm-tools.quickActions">⚡ Quick Actions</h3>
                <div class="grid-2 mt-1">
                    <button class="btn btn-secondary" data-gm-action="end-scene" title="${escHtml(LS('endSceneTitle', 'Boons down to 2, once-per-scene talents back, up to 4 SB carried over'))}" ${isViewOnly ? 'disabled' : ''}>${escHtml(LS('endScene', '🎬 End the scene'))}</button>
                    <button class="btn btn-utility" onclick="window.resetAllTimers()" ${isViewOnly ? 'disabled' : ''}>⏱️ Reset Timers</button>
                    <button class="btn btn-secondary" onclick="window.newSession()" ${isViewOnly ? 'disabled' : ''}>📦 New Session</button>
                    <button class="btn btn-secondary" onclick="window.openCombatTracker()" ${isViewOnly ? 'disabled' : ''}>⚔️ Combat Tracker</button>
                    <button class="btn btn-secondary" onclick="window.openKanban()" data-i18n="feature.gm-tools.kanbanBoard">📋 Kanban Board</button>
                    <button class="btn btn-secondary" onclick="window.openWhiteboard()" data-i18n="feature.gm-tools.whiteboard">✏️ Whiteboard</button>
                    <button class="btn btn-secondary" onclick="window.openCrownSpread()" data-i18n="feature.gm-tools.crownSpread">👑 Crown Spread</button>
                    <button class="btn btn-secondary" onclick="window.openTravelPlanner()" data-i18n="feature.gm-tools.travelPlanner">🗺️ Travel Planner</button>
                </div>
            </div>

            ${renderSoundboardPanel(isViewOnly)}

            <div class="panel">
                <h3 class="panel-title" data-i18n="feature.gm-tools.quickGenerate">⚡ Quick Generate</h3>
                <div class="flex gap-1 flex-center flex-wrap mt-1">
                    <button class="btn btn-sm btn-gold" id="gen-npc-btn" ${isViewOnly ? 'disabled' : ''}>👤 NPC</button>
                    <button class="btn btn-sm btn-gold" id="gen-location-btn" ${isViewOnly ? 'disabled' : ''}>📍 Location</button>
                    <button class="btn btn-sm btn-gold" id="gen-rumor-btn" ${isViewOnly ? 'disabled' : ''}>📜 Rumor</button>
                    <span class="text-muted text-sm mx-auto" data-i18n="feature.gm-tools.usesTheRegionSelectedAbove">Uses the region selected above</span>
                </div>
                <div id="quick-gen-result" class="mt-1 panel" style="background:var(--bg3); border-inline-start: 3px solid var(--border);">
                    <span class="text-muted text-sm" data-i18n="feature.gm-tools.generateAnNPCLocationOrRumor">Generate an NPC, Location, or Rumor.</span>
                </div>
            </div>

            <div class="panel">
                <h3 class="panel-title" data-i18n="feature.gm-tools.sceneTags">🏷️ Scene Tags</h3>
                <div class="flex gap-1 flex-center flex-wrap mt-1">
                    <input type="text" id="scene-tag-input" placeholder="e.g., WARD, FIRE, DARK" class="flex-1" style="min-width: 120px;" ${isViewOnly ? 'disabled' : ''} />
                    <button class="btn btn-sm btn-primary" id="scene-tag-add-btn" ${isViewOnly ? 'disabled' : ''}>+ Add Tag</button>
                    <button class="btn btn-sm btn-secondary" id="scene-tag-clear-btn" ${isViewOnly ? 'disabled' : ''}>Clear All</button>
                </div>
                <div id="scene-tag-container" class="flex gap-1 flex-wrap mt-1">
                    ${tagEffects.activeTags.length === 0 ? '<span class="text-muted text-sm">No tags active.</span>' : ''}
                    ${tagEffects.activeTags.map(tag => `
                        <span class="badge badge-gold flex gap-1 flex-center">[${escHtml(tag)}] <button type="button" class="gm-tag-remove" data-tag="${escHtml(tag)}" aria-label="${escHtml(LS('removeTag', 'Remove {{value0}}', { value0: tag }))}">✕</button></span>
                    `).join('')}
                </div>
                ${tagEffects.activeTags.length > 0 ? `
                    <p class="text-xs text-muted mt-1">${escHtml(LS('tagRule', 'Charge each circumstance once: it raises the DV (the task is harder) or worsens Position (failure is worse), whichever the fiction points at, not both.'))}</p>
                ` : ''}
            </div>

            ${renderSceneTimersPanel(isViewOnly)}
            ${renderSceneEncountersPanel(isViewOnly)}
            ${renderSceneCharactersPanel()}
        </div>
    `;
}

// ============================================================
// SCENE PANELS — Story Beats, clocks, encounters, the party
// ============================================================

// Localised labels for the scene panels (keys under feature.gm-tools.scene.*).
const LS = (key, fallback, params = null) => i18nText(`feature.gm-tools.scene.${key}`, params, fallback);

function sbState() {
    const gm = getGmState();
    const budget = sceneBudget(getState().characters || [], { climactic: !!gm.sbClimactic });
    return { bank: Number(gm.sbBank) || 0, spent: Number(gm.sbSpentThisScene) || 0, budget, climactic: !!gm.sbClimactic };
}

function renderStoryBeatsPanel(isViewOnly) {
    const sb = sbState();
    const region = getRegionData();
    const dis = isViewOnly ? 'disabled' : '';
    return `
        <div class="panel gm-sb-panel">
            <div class="flex-between">
                <h3 class="panel-title">${escHtml(LS('sbTitle', '🎲 Story Beats'))}</h3>
                <label class="inline-check text-xs"><input type="checkbox" data-gm-action="sb-climax" ${sb.climactic ? 'checked' : ''} ${dis}> ${escHtml(LS('climactic', 'Climactic scene'))}</label>
            </div>
            <div class="gm-sb-head">
                <div class="gm-sb-bank" aria-live="polite"><strong>${sb.bank}</strong><span>${escHtml(LS('inBank', 'in the bank'))}</span></div>
                <div class="gm-sb-adjust">
                    <button type="button" class="btn btn-xs btn-ghost" data-gm-action="sb-add" data-n="-1" ${dis} aria-label="${escHtml(LS('minusOne', 'Remove one'))}">−1</button>
                    <button type="button" class="btn btn-xs btn-ghost" data-gm-action="sb-add" data-n="1" ${dis} aria-label="${escHtml(LS('plusOne', 'Add one'))}">+1</button>
                </div>
                <div class="gm-sb-budget">
                    <div class="timer-bar-track"><div class="timer-bar-fill ${sb.spent >= sb.budget ? 'urgent' : ''}" style="width:${Math.min(100, (sb.spent / Math.max(1, sb.budget)) * 100)}%"></div></div>
                    <span class="text-xs text-muted">${escHtml(LS('spentOf', 'Spent this scene: {{value0}} of {{value1}} (4 + highest Tier)', { value0: sb.spent, value1: sb.budget }))}</span>
                </div>
            </div>
            <div class="gm-sb-menu">
                ${SB_MENU.map(m => {
                    const options = regionSpends(region, m.cost).slice(0, m.cost >= 4 ? 5 : 3);
                    const can = sb.bank >= m.cost && sb.spent + m.cost <= sb.budget;
                    return `
                    <div class="gm-sb-tier${can ? '' : ' is-short'}">
                        <div class="gm-sb-tier-head">
                            <span class="gm-sb-cost">${m.cost}${m.cost === 4 ? '+' : ''} SB</span>
                            <strong>${escHtml(LS(`menu.${m.key}`, m.label))}</strong>
                            <button type="button" class="btn btn-xs btn-secondary" data-gm-action="sb-spend" data-cost="${m.cost}" ${can && !isViewOnly ? '' : 'disabled'}>${escHtml(LS('spend', 'Spend {{value0}}', { value0: m.cost }))}</button>
                        </div>
                        <p class="text-xs text-muted">${escHtml(LS(`menuText.${m.key}`, m.text))}</p>
                        ${options.length ? `<div class="gm-sb-options">${options.map((o, i) => `<button type="button" class="gm-sb-option" data-gm-action="sb-spend" data-cost="${m.cost}" data-text="${escHtml(o)}" ${can && !isViewOnly ? '' : 'disabled'}>${escHtml(o)}</button>`).join('')}</div>` : ''}
                    </div>`;
                }).join('')}
            </div>
            <p class="text-xs text-muted">${escHtml(LS('sbRule', 'Spend them to change the situation and give the players something new to decide, never to take a decision away. At the end of the scene up to 4 unspent SB carry over.'))}</p>
        </div>`;
}

function renderSceneTimersPanel(isViewOnly) {
    const timers = getState().timers || [];
    const clocks = clocksInPlay(timers);
    const shelved = timers.filter(t => t.active === false).length;
    const dis = isViewOnly ? 'disabled' : '';
    return `
        <div class="panel">
            <div class="flex-between">
                <h3 class="panel-title">${escHtml(LS('clocks', '⏱️ Clocks in play'))}</h3>
                <button class="btn btn-sm btn-primary" onclick="window.addTimerFromScene()" ${dis}>${escHtml(LS('addTimer', '+ Add Timer'))}</button>
            </div>
            ${clocks.length > TIMER_LOAD ? `<p class="text-xs" style="color:var(--orange);">⚠️ ${escHtml(LS('tooMany', 'More than {{value0}} clocks in play. Shelve the ones not in this scene.', { value0: TIMER_LOAD }))}</p>` : ''}
            ${clocks.length === 0 ? `<p class="text-muted mt-1">${escHtml(LS('noClocks', 'No clocks in play.'))}</p>` : `
                <div class="flex flex-col gap-1 mt-1">
                    ${clocks.map(t => {
                        const kind = TIMER_KINDS[t.kind] || TIMER_KINDS.clock;
                        const segs = Math.max(1, Number(t.segments) || 1), cur = Number(t.current) || 0;
                        const id = escHtml(String(t.id));
                        return `
                        <div class="flex gap-1 flex-center">
                            <span class="flex-1 text-sm"><span aria-hidden="true">${kind.icon}</span> ${escHtml(t.name || '')}</span>
                            <div class="timer-progress flex-1" style="background:var(--bg3); border-radius:var(--radius); height:8px; overflow:hidden;">
                                <div style="width:${(cur / segs) * 100}%; height:100%; background:${segs - cur <= 1 ? 'var(--red)' : 'var(--gold)'};"></div>
                            </div>
                            <span class="text-xs text-muted">${cur}/${segs}</span>
                            <button class="btn btn-xs btn-ghost" data-gm-action="tick" data-result="clean" data-id="${id}" title="${escHtml(LS('tickClean', 'Clean Success: +2'))}" ${dis}>+2</button>
                            <button class="btn btn-xs btn-ghost" data-gm-action="tick" data-result="partial" data-id="${id}" title="${escHtml(LS('tickPartial', 'Partial: +1'))}" ${dis}>+1</button>
                            <button class="btn btn-xs btn-ghost" data-gm-action="tick-sb" data-id="${id}" title="${escHtml(LS('tickSb', 'Spend 1 SB: +1'))}" ${dis}>+1 SB</button>
                            <button class="btn btn-xs btn-ghost" data-gm-action="tick" data-result="back" data-id="${id}" title="${escHtml(LS('tickBack', 'Wind back one'))}" ${dis}>−1</button>
                            <button class="btn btn-xs btn-ghost" data-gm-action="shelve" data-id="${id}" title="${escHtml(LS('shelve', 'Shelve until it matters again'))}" ${dis}>⏸</button>
                        </div>`;
                    }).join('')}
                </div>`}
            ${shelved ? `<p class="text-xs text-muted mt-1">${escHtml(LS('shelvedCount', 'Shelved: {{value0}}', { value0: shelved }))}</p>` : ''}
        </div>`;
}

function renderSceneEncountersPanel(isViewOnly) {
    const list = encountersInPlay(getState().encounters || []);
    const dis = isViewOnly ? 'disabled' : '';
    return `
        <div class="panel">
            <div class="flex-between">
                <h3 class="panel-title">${escHtml(LS('encounters', '⚔️ Encounters in play'))}</h3>
                <button class="btn btn-sm btn-primary" onclick="window.addEncounterFromScene()" ${dis}>${escHtml(LS('addEncounter', '+ Add Encounter'))}</button>
            </div>
            ${list.length === 0 ? `<p class="text-muted mt-1">${escHtml(LS('noEncounters', 'Nothing in play.'))}</p>` : `
                <div class="flex flex-col gap-1 mt-1">
                    ${list.slice(0, 6).map(e => {
                        const running = !!e.trackerSession;
                        return `
                        <div class="flex gap-1 flex-center">
                            <span class="flex-1 text-sm"><strong>${escHtml(e.title || e.name || LS('untitled', 'Untitled'))}</strong>
                                <span class="text-xs text-muted"> · ${escHtml(threatLine(e.adversaries || []))}</span></span>
                            ${e.fromAdventureTitle ? `<span class="badge badge-purple" title="${escHtml(e.fromSceneTitle || '')}">📖 ${escHtml(e.fromAdventureTitle)}</span>` : ''}
                            <span class="badge ${running ? 'badge-red' : 'badge-gold'}">${escHtml(running ? LS('round', 'Round {{value0}}', { value0: Number(e.trackerSession.round) || 1 }) : (e.status || 'draft') === 'active' ? LS('active', 'Active') : LS('draft', 'Draft'))}</span>
                            <button class="btn btn-xs btn-primary" data-gm-action="run-encounter" data-id="${escHtml(String(e.id))}" ${dis}>${escHtml(running ? LS('resume', 'Resume') : LS('run', 'Run'))}</button>
                        </div>`;
                    }).join('')}
                </div>`}
        </div>`;
}

function renderSceneCharactersPanel() {
    const chars = getState().characters || [];
    const ledger = getState().patrons?.obligation || {};
    return `
        <div class="panel">
            <h3 class="panel-title">${escHtml(LS('party', '👤 The party'))}</h3>
            <div class="flex flex-wrap gap-1 mt-1">
                ${chars.map(c => {
                    const harm = Number(c.harm) || 0, fatigue = Number(c.fatigue) || 0, boons = Number(c.boons) || 0;
                    const fmax = Math.max(1, Number(c.fatigueMax || c.body || 1));
                    const obligation = Object.values(ledger[c.id] || {}).reduce((s, v) => s + (Number(v) || 0), 0) || Number(c.obligation) || 0;
                    const cap = (Number(c.spirit) || 1) + (Number(c.presence) || 1);
                    return `
                    <div class="panel flex gap-1 flex-center gm-party-chip${harm >= 3 ? ' is-out' : ''}" style="padding: 0.3rem 0.6rem; background: var(--bg3);">
                        <span class="text-sm">${escHtml(c.name || '')}</span>
                        <span class="badge ${harm >= 2 ? 'badge-red' : ''}" title="${escHtml(LS('harm', 'Harm'))}">❤️ ${harm}/3</span>
                        <span class="badge ${fatigue >= fmax ? 'badge-red' : 'badge-purple'}" title="${escHtml(LS('fatigue', 'Fatigue'))}">▲ ${fatigue}/${fmax}</span>
                        <span class="badge ${boons > 2 ? 'badge-red' : 'badge-gold'}" title="${escHtml(LS('boonsTitle', 'Boons (trimmed to 2 at scene end)'))}">🪙 ${boons}</span>
                        ${obligation ? `<span class="badge ${obligation > cap ? 'badge-red' : 'badge-blue'}" title="${escHtml(LS('obligationTitle', 'Obligation against Spirit + Presence'))}">⛓ ${obligation}/${cap}</span>` : ''}
                    </div>`;
                }).join('')}
                ${chars.length === 0 ? `<p class="text-muted">${escHtml(LS('noCharacters', 'No characters loaded.'))}</p>` : ''}
            </div>
        </div>`;
}

function sceneTick(id, result) {
    const timer = (getState().timers || []).find(t => String(t.id) === String(id));
    if (!timer) return false;
    const { justFilled } = applyTick(timer, tickAmount(result));
    saveState();
    if (justFilled) {
        logToSession(`⏱️ ${timer.name}: ${fillText(timer)}`, 'warning');
        showToast(LS('timerFull', '“{{value0}}” is full — {{value1}}', { value0: timer.name, value1: fillText(timer) }), timer.kind === 'progress' ? 'success' : 'warning');
    }
    return true;
}

function spendStoryBeats(cost, text = '') {
    const sb = sbState();
    const res = spendBeats(sb, cost);
    if (!res.ok) {
        showToast(res.reason === 'bank'
            ? LS('shortBank', 'Not enough Story Beats in the bank ({{value0}}).', { value0: sb.bank })
            : LS('shortBudget', 'That would pass this scene’s budget of {{value0}} SB.', { value0: sb.budget }), 'warning');
        return false;
    }
    updateGmState({ sbBank: res.bank, sbSpentThisScene: res.spent, sbLastSpend: cost });
    const line = text ? `${cost} SB — ${text}` : `${cost} SB — ${LS(`menu.${SB_MENU.find(m => m.cost === Math.min(4, cost))?.key}`, '')}`;
    logToSession(`🎲 ${line}`, 'warning');
    showToast(LS('spent', 'Spent {{value0}} SB. Bank: {{value1}}.', { value0: cost, value1: res.bank }), 'info');
    return true;
}

/** End the scene: Boons to 2, once-per-scene talents back, SB carry-over (max 4). */
function endScene() {
    sceneEndTrimBoons();
    const gm = getGmState();
    const { bank, dropped } = endSceneBeats(gm.sbBank);
    updateGmState({ sbBank: bank, sbSpentThisScene: 0 });
    if (dropped) logToSession(`🎲 ${LS('sbCarry', 'Scene over: {{value0}} SB carried over, {{value1}} let go.', { value0: bank, value1: dropped })}`, 'info');
}

function handleSceneAction(e) {
    const el = e.target.closest('[data-gm-action]');
    if (!el || !container?.contains(el)) return;
    if (e.type === 'click' && el.matches('input')) return;
    if (!getFeatureAccess('gm-tools').accessible) return;
    const { gmAction: action, id } = el.dataset;
    let changed = false;
    if (action === 'sb-add') { updateGmState({ sbBank: Math.max(0, sbState().bank + Number(el.dataset.n)) }); changed = true; }
    else if (action === 'sb-spend') changed = spendStoryBeats(Number(el.dataset.cost), el.dataset.text || '');
    else if (action === 'sb-climax') { updateGmState({ sbClimactic: el.checked }); changed = true; }
    else if (action === 'tick') changed = sceneTick(id, el.dataset.result);
    else if (action === 'tick-sb') { if (spendStoryBeats(1, LS('tickedClock', 'tick “{{value0}}” +1', { value0: (getState().timers || []).find(t => String(t.id) === String(id))?.name || '' }))) changed = sceneTick(id, 'sb'); }
    else if (action === 'shelve') {
        const t = (getState().timers || []).find(x => String(x.id) === String(id));
        if (t) { t.active = false; saveState(); changed = true; }
    } else if (action === 'run-encounter') {
        try { sessionStorage.setItem('fe-pending-combat-tracker', id); } catch {}
        window.location.hash = 'encounters';
        return;
    } else if (action === 'end-scene') { endScene(); changed = true; }
    else if (action.startsWith('camp-')) changed = handleCampaignAction(action, el);
    else if (action.startsWith('deck-')) {
        if (e.type !== 'click') return;
        handleDeckAction(action, el).then(ok => { if (ok && activeTab === 'consequences') refreshView(); });
        return;
    }
    if (changed && (activeTab === 'scene' || activeTab === 'campaign')) refreshView();
}

// ============================================================
// KANBAN VIEW
// ============================================================

function renderKanbanView() {
    const columns = kanbanData.columns;
    return `
        <div class="kanban-view">
            <div class="panel">
                <div class="flex-between">
                    <h3 class="panel-title" data-i18n="feature.gm-tools.campaignKanban">📋 Campaign Kanban</h3>
                    <button class="btn btn-sm btn-primary" onclick="window.gmAddKanbanItem()" data-i18n="feature.gm-tools.addItem">+ Add Item</button>
                </div>
                <div class="grid-2 mt-1">
                    ${Object.entries(columns).filter(([key, col]) => /^[\w-]+$/.test(key) && Array.isArray(col?.items)).map(([key, col]) => `
                        <div class="panel" data-column="${key}" style="background:var(--bg3); min-height: 150px;">
                            <div class="panel-title text-sm">${escHtml(col.title || key)}</div>
                            <div class="flex flex-col gap-1 mt-1">
                                ${col.items.length === 0 ? '<p class="text-muted text-xs">Empty</p>' : ''}
                                ${col.items.map((item, idx) => `
                                    <div class="panel" data-column="${key}" data-index="${idx}" style="padding: 0.5rem; background: var(--bg2); border-inline-start: 3px solid var(--gold);">
                                        <div class="text-sm font-bold">${escHtml(item.title)}</div>
                                        ${item.description ? `<div class="text-xs text-muted mt-1">${escHtml(item.description)}</div>` : ''}
                                        <div class="flex gap-1 mt-1 flex-center">
                                            <button class="btn btn-xs btn-ghost" onclick="window.gmMoveKanbanItem('${key}', ${idx}, -1)">←</button>
                                            <button class="btn btn-xs btn-ghost" onclick="window.gmMoveKanbanItem('${key}', ${idx}, 1)">→</button>
                                            <button class="btn btn-xs btn-danger ml-auto" onclick="window.gmRemoveKanbanItem('${key}', ${idx})">✕</button>
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>
        </div>
    `;
}

// ============================================================
// WHITEBOARD VIEW
// ============================================================

function renderWhiteboardView() {
    return `
        <div class="panel flex-center" style="min-height: 200px;">
            <div class="text-center">
                <div style="font-size:2rem;margin-bottom:0.5rem;">⏳</div>
                <p class="text-muted" data-i18n="feature.gm-tools.loadingWhiteboard">Loading whiteboard...</p>
            </div>
        </div>
    `;
}

// ============================================================
// CAMPAIGN VIEW
// ============================================================

const LC = (key, fallback, params = null) => i18nText(`feature.gm-tools.campaign.${key}`, params, fallback);
const SEVERITY_TONE = { high: 'var(--red)', medium: 'var(--orange)', low: 'var(--gold)' };

function campaignClockRow(t, { compact = false } = {}) {
    const kind = TIMER_KINDS[t.kind] || TIMER_KINDS.clock;
    const full = t.current >= t.segments;
    const pips = Array.from({ length: t.segments }, (_, i) => `<span class="gm-pip${i < t.current ? ' is-on' : ''}"></span>`).join('');
    return `
        <div class="gm-camp-clock${full ? ' is-full' : ''}">
            ${compact ? '' : `<span class="gm-camp-clock-name"><span aria-hidden="true">${kind.icon}</span> ${escHtml(t.name)}</span>`}
            <span class="gm-pips" role="img" aria-label="${escHtml(`${t.current}/${t.segments}`)}">${pips}</span>
            <span class="text-xs text-muted">${t.current}/${t.segments}</span>
            <button type="button" class="btn btn-xs btn-ghost" data-gm-action="camp-tick" data-id="${escHtml(t.id)}" data-n="-1" aria-label="${escHtml(LC('tickBack', 'Tick back one'))}">−1</button>
            <button type="button" class="btn btn-xs btn-primary" data-gm-action="camp-tick" data-id="${escHtml(t.id)}" data-n="1">+1</button>
            ${compact ? '' : `<button type="button" class="btn btn-xs btn-danger" data-gm-action="camp-clock-remove" data-id="${escHtml(t.id)}" aria-label="${escHtml(LC('removeClock', 'Remove clock'))}">✕</button>`}
            ${full ? `<span class="gm-camp-fills">${escHtml(LC('filled', 'Filled: {{value0}}', { value0: fillText(t) }))}</span>` : ''}
        </div>`;
}

function campaignItemCard(item, { list, tone, clock }) {
    return `
        <div class="gm-camp-item" style="border-inline-start-color:${tone};">
            <div class="flex gap-1 flex-center">
                <span class="text-sm flex-1"><strong>${escHtml(item.name)}</strong></span>
                ${list === 'threat' ? `<span class="badge ${item.severity === 'high' ? 'badge-red' : 'badge-gold'}">${escHtml(LC(`severity.${item.severity || 'medium'}`, item.severity || 'medium'))}</span>` : ''}
                ${clock ? '' : `<button type="button" class="btn btn-xs btn-ghost" data-gm-action="camp-make-clock" data-list="${list}" data-id="${escHtml(item.id)}">⏱ ${escHtml(LC('makeClock', 'Make it a clock'))}</button>`}
                <button type="button" class="btn btn-xs btn-danger" data-gm-action="camp-remove" data-list="${list}" data-id="${escHtml(item.id)}" aria-label="${escHtml(LC('remove', 'Remove'))}">✕</button>
            </div>
            ${item.description ? `<div class="text-xs text-muted mt-1">${escHtml(item.description)}</div>` : ''}
            ${clock ? campaignClockRow(clock, { compact: true }) : ''}
        </div>`;
}

function renderCampaignView() {
    const saved = getState();
    const campaign = saved.campaign?.state || {};
    const threats = campaign.activeThreats || [];
    const opportunities = campaign.opportunities || [];
    const timers = saved.timers || [];
    const linked = new Set([...threats, ...opportunities].map(x => x.id).filter(Boolean));
    const clocks = campaignTimers(timers).filter(t => !linked.has(t.linkId));
    const sessionLog = campaign.sessionLog || [];
    const logTone = { success: 'var(--green)', warning: 'var(--orange)', danger: 'var(--red)' };

    return `
        <div class="flex flex-col gap-2">
            <div class="panel">
                <h3 class="panel-title" data-i18n="feature.gm-tools.campaignNotes">📝 Campaign Notes</h3>
                <textarea id="campaign-notes" rows="4" class="mt-1" aria-label="${escHtml(LC('notesLabel', 'Campaign notes'))}">${escHtml(campaign.notes || '')}</textarea>
                <button class="btn btn-sm btn-primary mt-1" onclick="window.saveCampaignNotes()" data-i18n="feature.gm-tools.saveNotes">💾 Save Notes</button>
            </div>

            <div class="grid-2">
                <div class="panel">
                    <div class="flex-between">
                        <h3 class="panel-title" data-i18n="feature.gm-tools.activeThreats">⚠️ Active Threats</h3>
                        <button type="button" class="btn btn-sm btn-primary" data-gm-action="camp-add" data-list="threat" data-i18n="feature.gm-tools.addThreat">+ Add Threat</button>
                    </div>
                    <p class="text-xs text-muted">${escHtml(LC('threatHint', 'A threat with a clock fills as the world moves; when it fills, it lands.'))}</p>
                    ${threats.length === 0 ? `<p class="text-muted mt-1">${escHtml(LC('noThreats', 'No active threats.'))}</p>` : `
                        <div class="flex flex-col gap-1 mt-1">
                            ${threats.map(t => campaignItemCard(t, { list: 'threat', tone: SEVERITY_TONE[t.severity] || SEVERITY_TONE.medium, clock: clockFor(timers, t.id) })).join('')}
                        </div>`}
                </div>

                <div class="panel">
                    <div class="flex-between">
                        <h3 class="panel-title" data-i18n="feature.gm-tools.opportunities">🌟 Opportunities</h3>
                        <button type="button" class="btn btn-sm btn-primary" data-gm-action="camp-add" data-list="opportunity" data-i18n="feature.gm-tools.addOpportunity">+ Add Opportunity</button>
                    </div>
                    <p class="text-xs text-muted">${escHtml(LC('oppHint', 'An opportunity with a clock is a Progress timer: fill it and the party has it.'))}</p>
                    ${opportunities.length === 0 ? `<p class="text-muted mt-1">${escHtml(LC('noOpportunities', 'No opportunities tracked.'))}</p>` : `
                        <div class="flex flex-col gap-1 mt-1">
                            ${opportunities.map(o => campaignItemCard(o, { list: 'opportunity', tone: 'var(--green)', clock: clockFor(timers, o.id) })).join('')}
                        </div>`}
                </div>
            </div>

            <div class="panel">
                <div class="flex-between">
                    <h3 class="panel-title" data-i18n="feature.gm-tools.campaignTimers">⏱️ Campaign Timers</h3>
                    <a class="btn btn-sm btn-ghost" href="#timers">${escHtml(LC('openTimers', 'Open Timers →'))}</a>
                </div>
                <p class="text-xs text-muted">${escHtml(LC('clocksHint', 'Clocks that run between sessions. They show on the Timers page and the dashboard, and do not count towards the three in play.'))}</p>
                ${clocks.length ? `<div class="flex flex-col gap-1 mt-1">${clocks.map(t => campaignClockRow(t)).join('')}</div>` : `<p class="text-muted mt-1">${escHtml(LC('noClocks', 'No campaign clocks of their own (threat and opportunity clocks show on their cards).'))}</p>`}
                <form class="gm-camp-add mt-1" data-gm-form="camp-clock">
                    <input id="camp-clock-name" placeholder="${escHtml(LC('clockNamePh', 'The duke’s levy, winter closes the pass…'))}" aria-label="${escHtml(LC('clockName', 'Clock name'))}" maxlength="80">
                    <select id="camp-clock-segments" aria-label="${escHtml(LC('segments', 'Segments'))}">${[4, 6, 8, 10, 12].map(n => `<option value="${n}" ${n === 6 ? 'selected' : ''}>${n}</option>`).join('')}</select>
                    <select id="camp-clock-kind" aria-label="${escHtml(LC('kind', 'Kind'))}">${['threat', 'progress', 'clock'].map(k => `<option value="${k}">${TIMER_KINDS[k].icon} ${escHtml(i18nText(`feature.timers.kind.${k}.label`, null, TIMER_KINDS[k].label))}</option>`).join('')}</select>
                    <button type="submit" class="btn btn-sm btn-primary">${escHtml(LC('addClock', '+ Add clock'))}</button>
                </form>
            </div>

            <div class="panel">
                <div class="flex-between">
                    <h3 class="panel-title" data-i18n="feature.gm-tools.sessionLog">📋 Session Log</h3>
                    <div class="flex gap-1">
                        <button class="btn btn-sm btn-secondary" onclick="window.copySessionLog()" data-i18n="feature.gm-tools.copy">📋 Copy</button>
                        <button class="btn btn-sm btn-danger" onclick="window.clearSessionLog()" data-i18n="feature.gm-tools.clear">🗑️ Clear</button>
                    </div>
                </div>
                <div id="session-log-container" class="mt-1 panel" style="max-height:250px; overflow-y:auto; background:var(--bg2); padding: 0.5rem; font-family: var(--font-code); font-size: 0.85rem;">
                    ${sessionLog.length === 0 ? `<span class="text-muted text-sm">${escHtml(LC('noLog', 'No events logged yet.'))}</span>` :
                        sessionLog.map(entry => `
                            <div style="padding:0.2rem 0;border-bottom:1px solid var(--border);display:flex;gap:0.5rem;">
                                <span class="text-muted" style="white-space:nowrap;">[${escHtml(entry.time || '')}]</span>
                                <span style="color:${logTone[entry.type] || 'var(--text)'};">${escHtml(entry.message || '')}</span>
                            </div>
                        `).join('')
                    }
                </div>
            </div>
        </div>
    `;
}

/** Campaign actions (delegated from handleSceneAction). Returns true if the view should redraw. */
function handleCampaignAction(action, el) {
    const state = getState();
    state.timers ||= [];
    const { id, list } = el.dataset;
    const key = list === 'threat' ? 'activeThreats' : 'opportunities';
    const items = campaignState[key] ||= [];
    if (action === 'camp-tick') {
        const t = state.timers.find(x => String(x.id) === String(id));
        if (!t) return false;
        const { justFilled } = applyTick(t, Number(el.dataset.n) || 1);
        saveState();
        if (justFilled) {
            showToast(LC('clockFilled', '⏱️ “{{value0}}” has filled: {{value1}}', { value0: t.name, value1: fillText(t) }), 'warning');
            logToSession(LC('clockFilledLog', 'Campaign clock filled: {{value0}}', { value0: t.name }), 'warning');
        }
        return true;
    }
    if (action === 'camp-clock-remove') {
        const i = state.timers.findIndex(x => String(x.id) === String(id));
        if (i < 0 || !confirm(LC('confirmRemoveClock', 'Remove the clock “{{value0}}”?', { value0: state.timers[i].name }))) return false;
        state.timers.splice(i, 1);
        saveState();
        return true;
    }
    if (action === 'camp-add') {
        const isThreat = list === 'threat';
        const name = prompt(isThreat ? i18nText('feature.gm-tools.enterThreatName', null, 'Enter threat name:') : i18nText('feature.gm-tools.enterOpportunityName', null, 'Enter opportunity name:'));
        if (!name?.trim()) return false;
        const item = { id: `${list}_${Date.now().toString(36)}`, name: name.trim().slice(0, 120) };
        if (isThreat) {
            const sev = (prompt(i18nText('feature.gm-tools.severityLowMediumHigh', null, 'Severity (low/medium/high):'), 'medium') || 'medium').trim().toLowerCase();
            item.severity = ['low', 'medium', 'high'].includes(sev) ? sev : 'medium';
        }
        item.description = (prompt(i18nText('feature.gm-tools.description', null, 'Description:')) || '').trim().slice(0, 300);
        items.push(item);
        saveCampaignData();
        showToast(isThreat ? i18nText('feature.gm-tools.addedThreatValue', { value0: item.name }, '⚠️ Added threat: {{value0}}') : i18nText('feature.gm-tools.addedOpportunityValue', { value0: item.name }, '🌟 Added opportunity: {{value0}}'), 'success');
        return true;
    }
    const item = items.find(x => x.id === id);
    if (!item) return false;
    if (action === 'camp-make-clock') {
        if (clockFor(state.timers, item.id)) return false;
        state.timers.push(list === 'threat' ? clockForThreat(item) : clockForOpportunity(item));
        saveState();
        return true;
    }
    if (action === 'camp-remove') {
        const clock = clockFor(state.timers, item.id);
        const msg = clock
            ? LC('confirmRemoveWithClock', 'Remove “{{value0}}” and its clock?', { value0: item.name })
            : LC('confirmRemove', 'Remove “{{value0}}”?', { value0: item.name });
        if (!confirm(msg)) return false;
        items.splice(items.indexOf(item), 1);
        if (clock) state.timers.splice(state.timers.indexOf(clock), 1);
        saveCampaignData();
        return true;
    }
    return false;
}

function addCampaignClockFromForm(form) {
    const name = form.querySelector('#camp-clock-name')?.value.trim();
    if (!name) { form.querySelector('#camp-clock-name')?.focus(); return false; }
    const state = getState();
    (state.timers ||= []).push(makeCampaignClock({
        name,
        segments: Number(form.querySelector('#camp-clock-segments')?.value) || 6,
        kind: form.querySelector('#camp-clock-kind')?.value || 'threat',
    }));
    saveState();
    showToast(i18nText('feature.gm-tools.addedTimerValue', { value0: name }, '⏱️ Added timer: {{value0}}'), 'success');
    return true;
}

// ============================================================
// CONSEQUENCES VIEW
// ============================================================

const LQ = (key, fallback, params = null) => i18nText(`feature.gm-tools.deck.${key}`, params, fallback);

function deckResultHtml() {
    const d = lastDeckDraw;
    if (!d) return `<p class="text-muted text-sm">${escHtml(LQ('empty', 'Draw to see a consequence. Turn it into fiction that builds on the scene; don’t apply it as a bare penalty.'))}</p>`;
    const top = d.kind === 'crown' ? null : highestCard(d.cards);
    const sev = severityOf(top);
    const title = d.kind === 'crown' ? LQ('crownTitle', '👑 Crown Spread')
        : d.kind === 'omen' ? LQ('omenTitle', '🔮 An omen for later')
        : LQ('drawnTitle', '🃏 {{value0}} drawn', { value0: d.count === 1 ? LQ('oneCard', '1 card') : LQ('nCards', '{{value0}} cards', { value0: d.count }) });
    return `
        <div class="gm-deck-result">
            <div class="font-bold text-gold">${escHtml(title)}</div>
            <div class="text-muted text-sm">${escHtml(d.cardNames || '')}</div>
            ${sev ? `<div class="gm-deck-sev is-${escHtml(sev.key)}"><strong>${escHtml(LQ(`sev.${sev.key}.label`, sev.label))}</strong> — ${escHtml(LQ(`sev.${sev.key}.text`, sev.text))}</div>` : ''}
            <div class="gm-deck-text">${deckTextHtml(d.synthesis || '', escHtml)}</div>
            ${d.kind === 'crown' ? `
                <div class="flex gap-1 flex-wrap mt-1">
                    ${d.clocksMade
                        ? `<span class="text-sm text-muted">${escHtml(LQ('clocksMade', '⏱ Foreshadow Timers made. They are on the Campaign tab.'))}</span>`
                        : `<button type="button" class="btn btn-sm btn-primary" data-gm-action="deck-foreshadow">⏱ ${escHtml(LQ('makeForeshadow', 'Make Foreshadow Timers ({{value0}} × 4) and the Campaign Timer (8)', { value0: (d.foreshadow || []).length }))}</button>`}
                    <button type="button" class="btn btn-sm btn-gold" onclick="window.gmBuildAdventureFromCrownSpread()" data-i18n="feature.gm-tools.buildAdventureFromThisReading">📖 Build Adventure from this Reading</button>
                </div>` : ''}
        </div>`;
}

function renderConsequencesView() {
    const regionNames = getRegionNames() || ['Acasia'];
    const selectedRegion = getSelectedRegion() || 'Acasia';
    const state = getState();
    const gm = getGmState();
    const cues = drawCues({ diceHistory: state.diceHistory || [], timers: state.timers || [], lastSpend: Number(gm.sbLastSpend) || 0, ack: gm.deckAck || {} });
    const remaining = getDeckRemaining();
    const cueText = {
        ones: c => LQ('cue.ones', 'The last roll had {{value0}} dice showing 1.', { value0: c.detail }),
        spend: c => LQ('cue.spend', 'You just spent {{value0}} Story Beats at once.', { value0: c.detail }),
        timer: c => LQ('cue.timer', 'A clock has filled: {{value0}}.', { value0: c.detail }),
    };
    const live = cues.filter(c => c.on);

    return `
        <div class="flex flex-col gap-2">
            <div class="panel">
                <h3 class="panel-title" data-i18n="feature.gm-tools.deckOfConsequences">🃏 Deck of Consequences</h3>
                <p class="text-muted text-sm">${escHtml(LQ('lead', 'Draw as many cards as the Story Beats spent (1 to 3), then read the suits together and let the highest card set how bad it is.'))}</p>

                <div class="flex gap-1 flex-center flex-wrap mt-1 gm-deck-bar">
                    <label class="text-sm text-muted" for="scene-consequences-region-select" data-i18n="feature.gm-tools.region">📍 Region:</label>
                    <select id="scene-consequences-region-select" class="flex-1" style="max-width: 200px;">
                        ${regionNames.map(name => `<option value="${escHtml(name)}" ${name === selectedRegion ? 'selected' : ''}>${escHtml(name)}</option>`).join('')}
                    </select>
                    <span class="text-sm text-muted gm-deck-left">${escHtml(remaining == null ? LQ('fresh', 'Fresh deck') : LQ('left', '{{value0}} cards left', { value0: remaining }))}</span>
                </div>

                ${live.length ? `
                <div class="gm-deck-cues mt-1" role="status">
                    <strong>${escHtml(LQ('cueTitle', 'Time to draw?'))}</strong>
                    ${live.map(c => `
                        <div class="flex gap-1 flex-center flex-wrap">
                            <span class="text-sm flex-1">${escHtml(cueText[c.key](c))}</span>
                            <button type="button" class="btn btn-xs btn-gold" data-gm-action="deck-draw" data-n="${c.count}" data-cue="${c.key}">${escHtml(LQ('drawN', 'Draw {{value0}}', { value0: c.count }))}</button>
                            <button type="button" class="btn btn-xs btn-ghost" data-gm-action="deck-dismiss" data-cue="${c.key}">${escHtml(LQ('dismiss', 'Not now'))}</button>
                        </div>`).join('')}
                </div>` : ''}

                <div class="flex gap-1 flex-wrap flex-center mt-2">
                    ${Array.from({ length: MAX_DRAW }, (_, i) => `<button type="button" class="btn btn-sm btn-gold" data-gm-action="deck-draw" data-n="${i + 1}">🃏 ${escHtml(LQ('drawSb', 'Draw {{value0}} ({{value0}} SB)', { value0: i + 1 }))}</button>`).join('')}
                    <label class="text-sm gm-deck-spend"><input type="checkbox" id="deck-spend-sb"> ${escHtml(LQ('spendFromBank', 'Take the SB from the bank ({{value0}})', { value0: Number(gm.sbBank) || 0 }))}</label>
                </div>
                <div class="flex gap-1 flex-wrap mt-1">
                    <button type="button" class="btn btn-sm btn-primary" data-gm-action="deck-crown" data-i18n="feature.gm-tools.crownSpread">👑 Crown Spread</button>
                    <button type="button" class="btn btn-sm btn-secondary" data-gm-action="deck-omen">🔮 ${escHtml(LQ('omen', 'Omen for later'))}</button>
                    <button type="button" class="btn btn-sm btn-ghost" data-gm-action="deck-shuffle">🔀 ${escHtml(LQ('shuffle', 'Shuffle'))}</button>
                </div>

                <div id="consequence-result" class="mt-2 panel gm-deck-result-box" aria-live="polite">${deckResultHtml()}</div>
            </div>

            <div class="panel">
                <h3 class="panel-title" data-i18n="feature.gm-tools.quickReference">📋 Quick Reference</h3>
                <div class="grid-2 mt-1">
                    <div>
                        <h4 class="gm-deck-h">${escHtml(LQ('suitsTitle', 'Suits'))}</h4>
                        <table class="gm-deck-table">
                            <thead><tr><th></th><th>${escHtml(LQ('low', 'Low (2–5)'))}</th><th>${escHtml(LQ('high', 'High (J–A)'))}</th></tr></thead>
                            <tbody>${SUIT_THEMES.map(t => `<tr><th scope="row"><span class="gm-suit is-${t.suit}" aria-hidden="true">${t.symbol}</span> ${escHtml(LQ(`suit.${t.suit}.label`, t.label))}<div class="text-xs text-muted">${escHtml(LQ(`suit.${t.suit}.theme`, t.theme))}</div></th><td>${escHtml(LQ(`suit.${t.suit}.low`, t.low))}</td><td>${escHtml(LQ(`suit.${t.suit}.high`, t.high))}</td></tr>`).join('')}</tbody>
                        </table>
                    </div>
                    <div>
                        <h4 class="gm-deck-h">${escHtml(LQ('ranksTitle', 'Ranks'))}</h4>
                        <ul class="gm-deck-ranks">
                            ${[...SEVERITY, JOKERS.red, JOKERS.black].map(r => `<li><strong>${escHtml(LQ(`sev.${r.key}.label`, r.label))}</strong> — ${escHtml(LQ(`sev.${r.key}.text`, r.text))}</li>`).join('')}
                        </ul>
                        <h4 class="gm-deck-h">${escHtml(LQ('whenTitle', 'When to draw'))}</h4>
                        <ul class="gm-deck-ranks">
                            <li>${escHtml(LQ('when.ones', 'A roll shows three or more 1s.'))}</li>
                            <li>${escHtml(LQ('when.spend', 'You spend 2+ Story Beats at once.'))}</li>
                            <li>${escHtml(LQ('when.timer', 'A major timer fills, scene or campaign.'))}</li>
                            <li>${escHtml(LQ('when.travel', 'Travel, for an unexpected encounter.'))}</li>
                        </ul>
                        <p class="text-xs text-muted">${escHtml(LQ('budget', 'Aim for one or two draws a session. Don’t reshuffle until the deck runs out or the session ends: the deck is the session’s fate budget. If a card doesn’t fit, draw again or move its rank up or down one.'))}</p>
                    </div>
                </div>
            </div>
        </div>
    `;
}

/** Deck actions (delegated). Async: the deck loads region data. Redraws the tab itself. */
async function handleDeckAction(action, el) {
    const gm = getGmState();
    if (action === 'deck-dismiss') {
        ackCue(el.dataset.cue);
        return true;
    }
    if (action === 'deck-shuffle') {
        const left = getDeckRemaining();
        if (left && !confirm(LQ('confirmShuffle', '{{value0}} cards are still in the deck. The SRD keeps the deck unshuffled until it runs out or the session ends. Shuffle anyway?', { value0: left }))) return false;
        resetDeck();
        lastDeckDraw = null;
        return true;
    }
    if (action === 'deck-draw' || action === 'deck-omen') {
        const n = action === 'deck-omen' ? 1 : Math.max(1, Math.min(MAX_DRAW, Number(el.dataset.n) || 1));
        const spend = action === 'deck-draw' && !el.dataset.cue && document.getElementById('deck-spend-sb')?.checked;
        if (spend && !spendStoryBeats(n, LQ('spendLog', 'Deck of Consequences, {{value0}} card(s)', { value0: n }))) return false;
        const region = document.getElementById('scene-consequences-region-select')?.value || null;
        let result;
        try { result = await quickDraw(n, region); } catch { result = null; }
        if (!result) { showToast(i18nText('feature.gm-tools.couldNotDrawCards', null, 'Could not draw cards'), 'error'); return false; }
        lastDeckDraw = { kind: action === 'deck-omen' ? 'omen' : 'draw', count: n, cards: result.cards || [], cardNames: result.cardNames, synthesis: result.synthesis };
        if (el.dataset.cue) ackCue(el.dataset.cue);
        else if (gm.sbLastSpend) updateGmState({ sbLastSpend: 0 });
        const sev = severityOf(highestCard(result.cards || []));
        logToSession(`🃏 ${result.cardNames}${sev ? ` — ${LQ(`sev.${sev.key}.label`, sev.label)}` : ''}`, sev?.key === 'ace' || sev?.key === 'redJoker' ? 'danger' : 'warning');
        if (action === 'deck-omen') {
            // SRD: draw at the end of a session, note the theme, bring it in later.
            campaignState.notes = `${campaignState.notes ? `${campaignState.notes.trimEnd()}\n` : ''}🔮 ${new Date().toLocaleDateString()} — ${result.cardNames}`;
            saveCampaignData();
            showToast(LQ('omenNoted', '🔮 Omen noted in the Campaign notes.'), 'info');
        }
        return true;
    }
    if (action === 'deck-crown') {
        const region = document.getElementById('scene-consequences-region-select')?.value || null;
        let result;
        try { result = await quickCrownSpread(region); } catch { result = null; }
        if (!result) { showToast(i18nText('feature.gm-tools.couldNotPerformCrownSpread', null, 'Could not perform Crown Spread'), 'error'); return false; }
        lastCrownSpreadReading = { synthesis: result.result.synthesis, cardNames: result.cardNames, region: getSelectedRegion() || 'Acasia' };
        const positions = result.result.positions || [];
        const foreshadow = positions.map(p => ({ position: p.position?.label || '', label: p.isJoker ? 'Joker' : `${p.rankName} of ${p.suitName}`, meaning: p.regionMeaning || '' }));
        const w = result.wildcard;
        if (w) foreshadow.push({ position: LQ('twist', 'Twist'), label: w.isJoker ? `${w.rankName || ''} Joker`.trim() : `${w.rankName} of ${w.suitName}`, meaning: '' });
        lastDeckDraw = { kind: 'crown', count: result.cards?.length || 5, cards: result.cards || [], cardNames: result.cardNames, synthesis: result.result.synthesis, foreshadow, clocksMade: false };
        logToSession(`👑 ${result.cardNames}`, 'info');
        return true;
    }
    if (action === 'deck-foreshadow') {
        if (!lastDeckDraw || lastDeckDraw.kind !== 'crown' || lastDeckDraw.clocksMade) return false;
        const state = getState();
        state.timers ||= [];
        const clocks = crownSpreadClocks(lastDeckDraw.foreshadow, { existing: state.timers });
        state.timers.push(...clocks);
        saveState();
        lastDeckDraw.clocksMade = true;
        showToast(LQ('foreshadowMade', '⏱ {{value0}} campaign clocks added.', { value0: clocks.length }), 'success');
        return true;
    }
    return false;
}

/** Mark a draw cue as dealt with, so it stops asking. */
function ackCue(key) {
    const state = getState();
    const gm = getGmState();
    const cue = drawCues({ diceHistory: state.diceHistory || [], timers: state.timers || [], lastSpend: Number(gm.sbLastSpend) || 0, ack: gm.deckAck || {} }).find(c => c.key === key);
    const ack = { roll: gm.deckAck?.roll || null, timers: [...(gm.deckAck?.timers || [])] };
    if (key === 'ones' && cue?.roll) ack.roll = cue.roll;
    if (key === 'timer') ack.timers.push(...(cue?.ids || []));
    updateGmState({ deckAck: { roll: ack.roll, timers: ack.timers.slice(-50) }, ...(key === 'spend' ? { sbLastSpend: 0 } : {}) });
}

// ============================================================
// TRAVEL VIEW
// ============================================================

function renderTravelView() {
    return `
        <div class="panel flex-center" style="min-height: 200px;">
            <div class="text-center">
                <div style="font-size:2rem;margin-bottom:0.5rem;">⏳</div>
                <p class="text-muted" data-i18n="feature.gm-tools.loadingTravelPlanner">Loading travel planner...</p>
                <button class="btn btn-sm btn-primary mt-2" onclick="window.loadTravelPlanner()" data-i18n="feature.gm-tools.load">🔄 Load</button>
            </div>
        </div>
    `;
}

// ============================================================
// SESSION VIEW
// ============================================================

function renderSessionView() {
    const saved = getState();
    const campaign = saved.campaign?.state || { sessionLog: [], vttEvents: [] };
    const sessionLog = campaign.sessionLog || [];
    const vttEvents = campaign.vttEvents || [];
    const recordingStatus = getRecordingStatus();
    
    return `
        <div class="flex flex-col gap-2">
            <div class="panel">
                <h3 class="panel-title" data-i18n="feature.gm-tools.sessionRecording">🎙️ Session Recording</h3>
                <p class="text-muted text-sm">Records screen + mic as a .webm, and logs in-app events (deck draws, timers, scene changes, etc.) to a synced SRT subtitle track. Stopping the recording downloads BOTH as one .zip bundle -- drop the SRT into Premiere/Resolve/etc. as a subtitle track.</p>

                <div class="flex gap-1 flex-wrap mt-2">
                    <button class="btn btn-primary" id="session-record-btn" aria-label="Start screen and audio recording" ${recordingStatus.isRecording ? 'style="display:none;"' : ''}>🎤 Record</button>
                    <button class="btn btn-danger" id="session-stop-btn" aria-label="Stop recording" ${!recordingStatus.isRecording ? 'style="display:none;"' : ''}>⏹️ Stop</button>
                    <button class="btn btn-secondary" id="session-clear-btn" data-i18n="feature.gm-tools.clearSessionLog">🧹 Clear Session Log</button>
                </div>
                <label class="text-sm text-muted mt-1" style="display:flex;align-items:center;gap:0.4rem;${recordingStatus.isRecording ? 'opacity:0.5;pointer-events:none;' : ''}" title="${isLiveTranscriptionSupported() ? 'Adds best-effort speech-to-text lines to the SRT using your browser\'s built-in speech recognition. Not a substitute for a real transcription tool -- see the README.' : 'Not supported in this browser -- try Chrome or Edge.'}">
                    <input type="checkbox" id="session-live-transcription" ${isLiveTranscriptionSupported() ? '' : 'disabled'} />
                    🗣️ Live transcription (experimental, best-effort -- see README)
                </label>
                <div id="session-recording-status" class="text-sm text-muted mt-1">
                    ${recordingStatus.isRecording ? `🔴 Recording... (${Math.floor(recordingStatus.duration)}s)` : 'Not recording'}
                </div>

                <h4 class="mt-2" style="font-size:0.9rem;" data-i18n="feature.gm-tools.sessionLogExport">📦 Session Log Export</h4>
                <p class="text-muted text-sm">Separately, export the text session log + VTT event history (not the video/SRT above) as JSON -- useful for your own records or tooling, independent of whether you recorded anything.</p>
                <div class="flex gap-1 flex-wrap mt-1">
                    <button class="btn btn-secondary" id="session-export-btn" data-i18n="feature.gm-tools.exportSessionLogJSON">📦 Export Session Log (JSON)</button>
                </div>
            </div>
            
            <div class="panel">
                <h3 class="panel-title" data-i18n="feature.gm-tools.sessionLog">📋 Session Log</h3>
                <div id="session-log-display" class="mt-1 panel" style="max-height:200px; overflow-y:auto; background:var(--bg2); padding: 0.5rem; font-family: var(--font-code); font-size: 0.85rem;">
                    ${sessionLog.length === 0 ? '<span class="text-muted text-sm">No events logged yet.</span>' : 
                        sessionLog.map(entry => `
                            <div style="padding:0.2rem 0;border-bottom:1px solid var(--border);display:flex;gap:0.5rem;">
                                <span class="text-muted" style="white-space:nowrap;">[${entry.time}]</span>
                                <span style="color:${entry.type === 'success' ? 'var(--green)' : entry.type === 'warning' ? 'var(--orange)' : entry.type === 'danger' ? 'var(--red)' : 'var(--text)'};">${escHtml(entry.message)}</span>
                            </div>
                        `).join('')
                    }
                </div>
            </div>
            
            <div class="panel">
                <h3 class="panel-title" data-i18n="feature.gm-tools.vttEvents">🎬 VTT Events</h3>
                <div id="vtt-events-display" class="mt-1 panel" style="max-height:150px; overflow-y:auto; background:var(--bg2); padding: 0.5rem; font-family: var(--font-code); font-size: 0.85rem;">
                    ${vttEvents.length === 0 ? '<span class="text-muted text-sm">No VTT events captured.</span>' : 
                        vttEvents.slice().reverse().map(evt => `
                            <div style="padding:0.2rem 0;border-bottom:1px solid var(--border);display:flex;gap:0.5rem;">
                                <span class="text-muted" style="white-space:nowrap;">[${new Date(evt.timestamp).toLocaleTimeString()}]</span>
                                <span style="color:var(--text);">${evt.type}</span>
                                ${evt.data ? `<span class="text-muted">${JSON.stringify(evt.data).substring(0, 60)}</span>` : ''}
                            </div>
                        `).join('')
                    }
                </div>
            </div>
        </div>
    `;
}

// ============================================================
// EXPORT SESSION BUNDLE
// ============================================================

function exportSessionBundle() {
    const saved = getState();
    const campaign = saved.campaign?.state || { sessionLog: [], vttEvents: [] };
    
    const bundle = {
        sessionId: saved.sessionId || 'unknown',
        startTime: campaign.sessionLog.length > 0 ? campaign.sessionLog[0].timestamp : new Date().toISOString(),
        endTime: new Date().toISOString(),
        duration: campaign.sessionLog.length > 0 ? (Date.now() - new Date(campaign.sessionLog[0].timestamp).getTime()) / 1000 : 0,
        log: campaign.sessionLog,
        vttEvents: campaign.vttEvents,
        metadata: {
            campaign: saved.campaign?.name || 'Unknown Campaign',
            players: (saved.characters || []).map(c => c.name).filter(Boolean)
        }
    };
    
    const json = JSON.stringify(bundle, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `session_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(i18nText("feature.gm-tools.sessionLogExportedJSON", null, "Session log exported (JSON)."), 'success');
    logToSession('📦 Session bundle exported.', 'success');
}

function clearSessionData() {
    if (!confirm(i18nText("feature.gm-tools.clearTheSessionLogAndVTTEvents", null, "Clear the session log and VTT events? This does not affect recordings."))) return;
    const state = getState();
    if (state.campaign?.state) {
        state.campaign.state.sessionLog = [];
        state.campaign.state.vttEvents = [];
        saveState();
        refreshView();
        showToast(i18nText("feature.gm-tools.sessionDataCleared", null, "Session data cleared."), 'info');
    }
}

// ============================================================
// MODULE LOADERS
// ============================================================

async function loadKanbanModule(containerEl) {
    try {
        if (moduleCache.kanban) return moduleCache.kanban.render(containerEl);
        const module = await import('@features/kanban/index.js');
        moduleCache.kanban = module;
        module.render(containerEl);
    } catch (e) {
        containerEl.innerHTML = `<div class="panel"><h3 class="panel-title" data-i18n="feature.gm-tools.kanbanBoard">📋 Kanban Board</h3><p class="text-muted" style="color:var(--red);">Error loading: ${e.message}</p><button class="btn btn-sm btn-primary mt-1" onclick="window.loadKanban()" data-i18n="feature.gm-tools.retry">🔄 Retry</button></div>`;
    }
}

async function loadWhiteboardModule(containerEl) {
    try {
        if (moduleCache.whiteboard) return moduleCache.whiteboard.render(containerEl);
        const module = await import('@features/whiteboard/index.js');
        moduleCache.whiteboard = module;
        module.render(containerEl);
    } catch (e) {
        containerEl.innerHTML = `<div class="panel"><h3 class="panel-title" data-i18n="feature.gm-tools.whiteboard">✏️ Whiteboard</h3><p class="text-muted" style="color:var(--red);">Error loading: ${e.message}</p><button class="btn btn-sm btn-primary mt-1" onclick="window.loadWhiteboard()" data-i18n="feature.gm-tools.retry">🔄 Retry</button></div>`;
    }
}

async function loadTravelPlannerModule(containerEl) {
    try {
        if (moduleCache.travel && moduleCache.travel.render) return moduleCache.travel.render(containerEl);
        const module = await import('@features/travel-planner/index.js');
        moduleCache.travel = module;
        if (module.render) module.render(containerEl);
        else if (module.default?.render) module.default.render(containerEl);
        else containerEl.innerHTML = `<div class="panel"><h3 class="panel-title" data-i18n="feature.gm-tools.travelPlanner">🗺️ Travel Planner</h3><p class="text-muted" data-i18n="feature.gm-tools.renderFunctionNotFound">Render function not found.</p></div>`;
    } catch (e) {
        containerEl.innerHTML = `<div class="panel"><h3 class="panel-title" data-i18n="feature.gm-tools.travelPlanner">🗺️ Travel Planner</h3><p class="text-muted" style="color:var(--red);">Error loading: ${e.message}</p><button class="btn btn-sm btn-primary mt-1" onclick="window.loadTravelPlanner()" data-i18n="feature.gm-tools.retry">🔄 Retry</button></div>`;
    }
}

// ============================================================
// CONSEQUENCES VIEW EVENTS
// ============================================================

// ============================================================
// REGION
// ============================================================
//
// GM Tools does not own a region — it consumes the one the Deck of
// Consequences owns, via decks/index.js. It has its own <select> (in the
// header, so it is visible from every tab, not just Consequences) but
// that select is a VIEW of shared state, not a second copy of it.
//
// Three things were wrong before:
//
//  1. Region discovery only ran inside decks' render(). A GM who opened
//     GM Tools without first visiting Decks got getRegionNames() === []
//     and getSelectedRegion() === null, so every quick-draw fell back to
//     the string 'Acasia' and then failed on "No region data loaded."
//     ensureRegionsReady() now performs that discovery from either side.
//
//  2. setSelectedRegion() only loaded the new region's DATA if decks'
//     own <select> happened to be in the document. Changing the region
//     from GM Tools therefore moved the name and left regionData on the
//     previous region — cards drawn from GM Tools were read against the
//     wrong region's meanings, silently.
//
//  3. The only selector lived on the Consequences tab, while Quick
//     Generate (Scene tab) drew on the region too and merely asserted
//     "Uses current region's deck" with no way to see or set it.

/** Fill every region <select> GM Tools has rendered and select `current`. */
function paintRegionSelects(names, current) {
    const options = names.length
        ? names.map(n => `<option value="${escHtml(n)}"${n === current ? ' selected' : ''}>${escHtml(n)}</option>`).join('')
        : '<option value="">No regions found</option>';
    for (const id of ['gm-region-select', 'scene-consequences-region-select']) {
        const el = document.getElementById(id);
        if (!el) continue;
        el.innerHTML = options;
        if (current) el.value = current;
    }
}

async function chooseRegion(name) {
    if (!name) return;
    try {
        const ok = await setSelectedRegion(name);
        if (!ok) return showToast(i18nText("feature.gm-tools.regionValueIsNotAvailable", { value0: name }, "Region \"{{value0}}\" is not available."), 'error');
        showToast(i18nText("feature.gm-tools.regionSetToValue", { value0: name }, "Region set to {{value0}}"), 'info');
    } catch (err) {
        showToast(i18nText("feature.gm-tools.couldNotChangeRegion", null, "Could not change region"), 'error');
    }
}

/** Subscriber kept as a module-level reference so registerRegionChange's
 *  de-duplication can recognise it across repeated tab renders. */
function syncRegionSelects(regionName) {
    for (const id of ['gm-region-select', 'scene-consequences-region-select']) {
        const el = document.getElementById(id);
        if (el && regionName) el.value = regionName;
    }
}

async function initRegionControls() {
    onRegionChange(syncRegionSelects);
    let names = [];
    try {
        names = await ensureRegionsReady();
    } catch (err) {
        console.warn('[GMTools] Region discovery failed', err);
    }
    paintRegionSelects(names, getSelectedRegion());

    for (const id of ['gm-region-select', 'scene-consequences-region-select']) {
        const el = document.getElementById(id);
        if (!el || el.dataset.regionBound === '1') continue;
        el.dataset.regionBound = '1';
        el.addEventListener('change', e => chooseRegion(e.target.value));
    }
}

function attachConsequencesEvents() {
    // The selector on this tab is repainted and rebound by the shared
    // region wiring, so it stays in step with the header's.
    initRegionControls();
}

// ============================================================
// WINDOW EXPOSURES
// ============================================================

window.sceneEndTrimBoons = sceneEndTrimBoons;
window.resetAllTimers = resetAllTimers;
window.newSession = newSession;

// ─── Robust tab loaders: directly load the module into the container ───
window.openKanban = function() {
    const containerEl = document.getElementById('gm-view-container');
    if (!containerEl) return;
    activeTab = 'kanban';
    loadKanbanModule(containerEl).then(() => {
        document.querySelectorAll('.gm-tab').forEach(t => t.classList.replace('btn-gold', 'btn-secondary'));
        document.querySelector('.gm-tab[data-view="kanban"]')?.classList.replace('btn-secondary', 'btn-gold');
    });
};

window.openWhiteboard = function() {
    const containerEl = document.getElementById('gm-view-container');
    if (!containerEl) return;
    activeTab = 'whiteboard';
    loadWhiteboardModule(containerEl).then(() => {
        document.querySelectorAll('.gm-tab').forEach(t => t.classList.replace('btn-gold', 'btn-secondary'));
        document.querySelector('.gm-tab[data-view="whiteboard"]')?.classList.replace('btn-secondary', 'btn-gold');
    });
};

window.openTravelPlanner = function() {
    const containerEl = document.getElementById('gm-view-container');
    if (!containerEl) return;
    activeTab = 'travel';
    loadTravelPlannerModule(containerEl).then(() => {
        document.querySelectorAll('.gm-tab').forEach(t => t.classList.replace('btn-gold', 'btn-secondary'));
        document.querySelector('.gm-tab[data-view="travel"]')?.classList.replace('btn-secondary', 'btn-gold');
    });
};

// Legacy loader functions (kept for backward compatibility)
window.loadTravelPlanner = function() { window.openTravelPlanner(); };
window.loadKanban = function() { window.openKanban(); };
window.loadWhiteboard = function() { window.openWhiteboard(); };

// 👇 NEW: jump to the Adventure Manager tab — same hash-navigation
// pattern already used elsewhere in this app (e.g. "Open Whiteboard"
// from the VTT).
window.openAdventureManager = function() {
    window.location.hash = 'adventure-manager';
};

// 👇 NEW: Complete the current scene of whichever adventure is
// status:'active', straight from the Scene tab. Delegates to Adventure
// Manager's own completeScene() (dynamic import — see file header for
// why this can't be a static import) so logging/broadcast/persistence
// all happen through the one real implementation.
window.gmCompleteScene = async function() {
    const adventure = getRunningAdventure();
    if (!adventure) return;
    try {
        const advModule = await import('@features/adventure-manager/index.js');
        // Ensure the adventure manager's cache is synced
        advModule.loadAdventuresFromState();
        const result = advModule.completeScene(adventure.id, adventure.currentAct, adventure.currentScene);
        if (result) showToast(i18nText("feature.gm-tools.sceneCompleted", null, "✅ Scene completed!"), 'success');
        refreshView();
    } catch (e) {
        console.error('[GM Tools] Could not complete scene:', e);
        showToast(i18nText("feature.gm-tools.adventureManagerNotAvailable", null, "Adventure Manager not available."), 'error');
    }
};

// 👇 NEW: start/resume the Combat Tracker for the current scene of
// whichever adventure is active, via Adventure Manager's own bridge.
window.gmStartSceneEncounter = async function() {
    const adventure = getRunningAdventure();
    if (!adventure) return;
    try {
        const advModule = await import('@features/adventure-manager/index.js');
        advModule.loadAdventuresFromState();
        await advModule.startSceneEncounter(adventure.id, adventure.currentAct, adventure.currentScene);
    } catch (e) {
        console.error('[GM Tools] Could not start scene encounter:', e);
        showToast(i18nText("feature.gm-tools.adventureManagerNotAvailable", null, "Adventure Manager not available."), 'error');
    }
};

// 👇 NEW: persist a Quick Generate result into whichever adventure is
// currently active, instead of it staying throwaway flavor text.
window.gmSaveQuickGenToAdventure = async function() {
    if (!lastQuickGenResult) return;
    const adventure = getRunningAdventure();
    if (!adventure) {
        showToast(i18nText("feature.gm-tools.noActiveAdventureToSaveToStart", null, "No active adventure to save to — start one in Adventure Manager first."), 'warning');
        return;
    }
    try {
        const advModule = await import('@features/adventure-manager/index.js');
        advModule.loadAdventuresFromState();
        const { type, data } = lastQuickGenResult;
        if (type === 'npc') {
            const npcs = [...(adventure.npcs || []), { id: 'npc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...data }];
            advModule.updateAdventure(adventure.id, { npcs });
            showToast(i18nText("feature.gm-tools.savedValueToValue", { value0: data.name, value1: adventure.title }, "👤 Saved \"{{value0}}\" to \"{{value1}}\""), 'success');
        } else if (type === 'location') {
            const locations = [...(adventure.locations || []), { id: 'loc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...data }];
            advModule.updateAdventure(adventure.id, { locations });
            showToast(i18nText("feature.gm-tools.savedValueToValue_i9zrj", { value0: data.name, value1: adventure.title }, "📍 Saved \"{{value0}}\" to \"{{value1}}\""), 'success');
        } else if (type === 'rumor') {
            const notes = `${adventure.notes || ''}\n\nRumor (${data.region}): ${data.text}`.trim();
            advModule.updateAdventure(adventure.id, { notes });
            showToast(i18nText("feature.gm-tools.savedRumorToValueNotes", { value0: adventure.title }, "📜 Saved rumor to \"{{value0}}\" notes"), 'success');
        }
    } catch (e) {
        console.error('[GM Tools] Could not save quick-gen result to adventure:', e);
        showToast(i18nText("feature.gm-tools.adventureManagerNotAvailable", null, "Adventure Manager not available."), 'error');
    }
};

// 👇 NEW: turn a Crown Spread just drawn here into a full adventure
// template, reusing Adventure Manager's own parser/builder so the exact
// same logic (per-position scenes, NPC/Location extraction, timer from
// the highest card) runs regardless of which tab the reading started in.
window.gmBuildAdventureFromCrownSpread = async function() {
    if (!lastCrownSpreadReading) return;
    try {
        const advModule = await import('@features/adventure-manager/index.js');
        const adventure = advModule.createAdventureFromCrownSpreadReading(lastCrownSpreadReading);
        if (adventure) {
            showToast(i18nText("feature.gm-tools.builtValueOpeningAdventureManager", { value0: adventure.title }, "👑 Built \"{{value0}}\" — opening Adventure Manager…"), 'success');
            window.location.hash = 'adventure-manager';
        }
    } catch (e) {
        console.error('[GM Tools] Could not build adventure from reading:', e);
        showToast(i18nText("feature.gm-tools.adventureManagerNotAvailable", null, "Adventure Manager not available."), 'error');
    }
};

window.openCombatTracker = function() {
    import('@features/encounters/combat.js').then(module => {
        if (module.default?.openTracker) module.default.openTracker(null);
        else if (module.openTracker) module.openTracker(null);
        else showToast(i18nText("feature.gm-tools.combatTrackerNotAvailable", null, "Combat tracker not available"), 'error');
    }).catch(() => showToast(i18nText("feature.gm-tools.combatTrackerNotAvailable", null, "Combat tracker not available"), 'error'));
};

window.addTimerFromScene = function() {
    import('@features/timers/index.js').then(module => {
        if (module.openTimerEditor) module.openTimerEditor(null);
        else showToast(i18nText("feature.gm-tools.timerModuleNotAvailable", null, "Timer module not available"), 'error');
    }).catch(() => showToast(i18nText("feature.gm-tools.timerModuleNotAvailable", null, "Timer module not available"), 'error'));
};

window.addEncounterFromScene = function() {
    import('@features/encounters/index.js').then(module => {
        if (module.openEncounterEditor) module.openEncounterEditor(null);
        else showToast(i18nText("feature.gm-tools.encounterModuleNotAvailable", null, "Encounter module not available"), 'error');
    }).catch(() => showToast(i18nText("feature.gm-tools.encounterModuleNotAvailable", null, "Encounter module not available"), 'error'));
};

window.openEncounterTracker = function(id) {
    import('@features/encounters/combat.js').then(module => {
        if (module.default?.openTracker) module.default.openTracker(id);
        else if (module.openTracker) module.openTracker(id);
        else showToast(i18nText("feature.gm-tools.combatTrackerNotAvailable", null, "Combat tracker not available"), 'error');
    }).catch(() => showToast(i18nText("feature.gm-tools.combatTrackerNotAvailable", null, "Combat tracker not available"), 'error'));
};

window.tickTimer = function(id) {
    const state = getState();
    const timer = state.timers.find(t => t.id === id);
    if (timer) {
        const { justFilled } = applyTick(timer, tickAmount('one'));
        saveState();
        if (justFilled) {
            logToSession(`⏱️ Timer completed: ${timer.name}`, 'warning');
            showToast(i18nText("feature.gm-tools.timerValueCompleted", { value0: timer.name }, "⏱️ Timer \"{{value0}}\" completed!"), 'warning');
        }
        refreshView();
    }
};

window.completeTimer = function(id) {
    const state = getState();
    const timer = state.timers.find(t => t.id === id);
    if (timer) {
        timer.current = timer.segments;
        saveState();
        logToSession(`⏱️ Timer completed: ${timer.name}`, 'warning');
        showToast(i18nText("feature.gm-tools.timerValueCompleted", { value0: timer.name }, "⏱️ Timer \"{{value0}}\" completed!"), 'warning');
        refreshView();
    }
};

window.gmAddKanbanItem = function() {
    const title = prompt(i18nText("feature.gm-tools.enterItemTitle", null, "Enter item title:"));
    if (!title) return;
    const description = prompt(i18nText("feature.gm-tools.enterDescriptionOptional", null, "Enter description (optional):")) || '';
    const column = prompt(i18nText("feature.gm-tools.selectColumnTodoDoingDoneBlocked", null, "Select column (todo/doing/done/blocked):"), 'todo') || 'todo';
    if (!kanbanData.columns[column]) return showToast(i18nText("feature.gm-tools.invalidColumn", null, "Invalid column"), 'error');
    kanbanData.columns[column].items.push({ title, description });
    saveCampaignData();
    refreshView();
    showToast(i18nText("feature.gm-tools.addedValueToValue", { value0: title, value1: column }, "📋 Added \"{{value0}}\" to {{value1}}"), 'success');
};

window.gmMoveKanbanItem = function(column, index, direction) {
    const cols = ['todo', 'doing', 'done', 'blocked'];
    const newIdx = cols.indexOf(column) + direction;
    if (newIdx < 0 || newIdx >= cols.length) return showToast(i18nText("feature.gm-tools.cannotMoveFurther", null, "Cannot move further"), 'warning');
    const targetCol = cols[newIdx];
    const item = kanbanData.columns[column].items[index];
    kanbanData.columns[column].items.splice(index, 1);
    kanbanData.columns[targetCol].items.push(item);
    saveCampaignData();
    refreshView();
    showToast(i18nText("feature.gm-tools.movedToValue", { value0: targetCol }, "📋 Moved to {{value0}}"), 'success');
};

window.gmRemoveKanbanItem = function(column, index) {
    if (!confirm(i18nText("feature.gm-tools.removeThisItem", null, "Remove this item?"))) return;
    kanbanData.columns[column].items.splice(index, 1);
    saveCampaignData();
    refreshView();
};

window.saveCampaignNotes = function() {
    const notes = document.getElementById('campaign-notes')?.value;
    if (notes !== undefined) {
        campaignState.notes = notes;
        saveCampaignData();
        showToast(i18nText("feature.gm-tools.campaignNotesSaved", null, "💾 Campaign notes saved"), 'success');
    }
};

window.copySessionLog = function() {
    const log = getState().campaign?.state?.sessionLog || [];
    const text = log.map(e => `[${e.time}] ${e.message}`).join('\n');
    if (!text) return showToast(i18nText("feature.gm-tools.sessionLogIsEmpty", null, "Session log is empty."), 'warning');
    navigator.clipboard.writeText(text).then(() => showToast(i18nText("feature.gm-tools.sessionLogCopied", null, "Session log copied."), 'success')).catch(() => prompt(i18nText("feature.gm-tools.copyTheLog", null, "Copy the log:"), text));
};

window.clearSessionLog = function() {
    if (!confirm(i18nText("feature.gm-tools.clearTheSessionLog", null, "Clear the session log?"))) return;
    const state = getState();
    if (state.campaign?.state) {
        state.campaign.state.sessionLog = [];
        saveState();
        refreshView();
        showToast(i18nText("feature.gm-tools.sessionLogCleared", null, "Session log cleared."), 'info');
    }
};

window.addSceneTag = function() {
    const input = document.getElementById('scene-tag-input');
    if (input && addSceneTag(input.value)) {
        input.value = '';
        input.focus();
    }
};

window.removeSceneTag = removeSceneTag;
window.clearSceneTags = clearSceneTags;
window.generateNPC = generateQuickNPC;
window.generateLocation = generateQuickLocation;
window.generateRumor = generateQuickRumor;
window.exportSessionBundle = exportSessionBundle;
window.clearSessionData = clearSessionData;

// ============================================================
// CORE FUNCTIONS
// ============================================================

function sceneEndTrimBoons() {
    const state = getState();
    let trimmed = 0;
    (state.characters || []).forEach(c => {
        const before = c.boons || 0;
        c.boons = clamp(c.boons || 0, 0, 2);
        if (before > c.boons) trimmed += (before - c.boons);
        // Refresh any "once per scene" talent charges (Second Wind, Backstab, etc.)
        c.talentUses = resetTalentCharges(c, 'once-scene');
    });
    saveState();
    if (trimmed > 0) showToast(i18nText("feature.gm-tools.sceneEndTrimmedValueExcessBoonsRefreshed", { value0: trimmed }, "Scene end: trimmed {{value0}} excess Boons, refreshed once/scene talents."), 'success');
    else showToast(i18nText("feature.gm-tools.sceneEndBoonsAlreadyTrimmedRefreshedOnce", null, "Scene end: Boons already trimmed; refreshed once/scene talents."), 'info');
}

function resetAllTimers() {
    if (!confirm(i18nText("feature.gm-tools.resetEveryTimerToZeroSegments", null, "Reset every timer to zero segments?"))) return;
    const state = getState();
    (state.timers || []).forEach(t => t.current = 0);
    saveState();
    showToast(i18nText("feature.gm-tools.allTimersReset", null, "All timers reset."), 'success');
}

function newSession() {
    const state = getState();
    const rolls = [...(state.diceHistory || [])];
    const chat = [...(state.chatMessages || [])];
    if (rolls.length === 0 && chat.length === 0) return showToast(i18nText("feature.gm-tools.noDataToArchive", null, "No data to archive."), 'info');

    const label = prompt(i18nText("feature.gm-tools.sessionLabel", null, "Session label:"), `Session ${state.sessionId || 1}`) || `Session ${state.sessionId || 1}`;
    addArchive({ id: Date.now(), timestamp: Date.now(), rollHistory: rolls, chatHistory: chat, label });
    clearRollHistory();
    clearChatHistory();
    // A new session implies every scene within it has also ended.
    (state.characters || []).forEach(c => {
        c.talentUses = resetTalentCharges(c, 'once-session');
        c.talentUses = resetTalentCharges(c, 'once-scene');
    });
    saveState();
    // SRD: the Deck of Consequences is reshuffled when the session ends.
    try { resetDeck(); lastDeckDraw = null; updateGmState({ sbLastSpend: 0 }); } catch {}
    showToast(i18nText("feature.gm-tools.newSessionStartedPreviousArchivedRefreshedOnce", null, "New session started; previous archived; refreshed once/session (and once/scene) talents."), 'success');
}

// ============================================================
// VIEW MANAGEMENT & EVENT LISTENERS
// ============================================================

function refreshView() {
    const containerEl = document.getElementById('gm-view-container');
    if (!containerEl) return;
    
    loadCampaignData();
    
    if (activeTab === 'kanban') loadKanbanModule(containerEl);
    else if (activeTab === 'whiteboard') loadWhiteboardModule(containerEl);
    else if (activeTab === 'travel') loadTravelPlannerModule(containerEl);
    else {
        containerEl.innerHTML = renderView(activeTab);
        attachEvents();
        if (activeTab === 'consequences') attachConsequencesEvents();
        if (activeTab === 'session') attachSessionEvents();
        if (activeTab === 'scene') attachSoundboardEvents();
    }
}

// attachEvents() runs on the initial render AND after every tab switch
// (the tab handler re-renders the view container and calls it again).
// Anything it binds to an element that OUTLIVES that re-render therefore
// has to be bound once, or the handler count grows with every click —
// the leak that froze the crafting panel. Two kinds here: the .gm-tab
// buttons, which live outside #gm-view-container and survive, and the
// two document-level listeners at the bottom, which survive everything.
let documentLevelEventsBound = false;

function attachEvents() {
    document.querySelectorAll('.gm-tab').forEach(tab => {
        // Per-element, not a module flag: a full render() rebuilds these
        // buttons, and fresh buttons do need binding.
        if (tab.dataset.gmTabBound === '1') return;
        tab.dataset.gmTabBound = '1';
        tab.addEventListener('click', async () => {
            document.querySelectorAll('.gm-tab').forEach(t => t.classList.replace('btn-gold', 'btn-secondary'));
            tab.classList.replace('btn-secondary', 'btn-gold');
            
            const view = tab.dataset.view;
            const containerEl = document.getElementById('gm-view-container');
            if (!containerEl) return;
            
            activeTab = view;
            
            if (view === 'kanban') await loadKanbanModule(containerEl);
            else if (view === 'whiteboard') await loadWhiteboardModule(containerEl);
            else if (view === 'travel') await loadTravelPlannerModule(containerEl);
            else {
                containerEl.innerHTML = renderView(view);
                attachEvents();
                if (view === 'consequences') attachConsequencesEvents();
                if (view === 'session') attachSessionEvents();
                if (view === 'scene') attachSoundboardEvents();
            }
        });
    });
    
    if (activeTab === 'consequences') attachConsequencesEvents();
    if (activeTab === 'session') attachSessionEvents();
    if (activeTab === 'scene') attachSoundboardEvents();

    document.getElementById('gen-npc-btn')?.addEventListener('click', generateQuickNPC);
    document.getElementById('gen-location-btn')?.addEventListener('click', generateQuickLocation);
    document.getElementById('gen-rumor-btn')?.addEventListener('click', generateQuickRumor);
    document.getElementById('scene-tag-add-btn')?.addEventListener('click', window.addSceneTag);
    document.getElementById('scene-tag-clear-btn')?.addEventListener('click', window.clearSceneTags);

    // 👇 NEW: auto-tick toggle
    const autoTickToggle = document.getElementById('auto-tick-toggle');
    if (autoTickToggle) {
        autoTickToggle.addEventListener('change', (e) => {
            updateGmState({ autoTickTimers: e.target.checked });
            showToast(e.target.checked
                ? i18nText('feature.gm-tools.autoTickEnabled', null, 'Auto-tick enabled.')
                : i18nText('feature.gm-tools.autoTickDisabled', null, 'Auto-tick disabled.'), 'info');
        });
    }
    
    if (!documentLevelEventsBound) {
        documentLevelEventsBound = true;
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && document.activeElement === document.getElementById('scene-tag-input')) {
                window.addSceneTag();
            }
        });

        document.addEventListener('click', (e) => {
            const target = e.target.closest('.gm-tag-remove');
            if (target) window.removeSceneTag(target.dataset.tag);
        });
    }

    // Safety Tools
    document.getElementById('safety-save-btn')?.addEventListener('click', () => {
        const lines = document.getElementById('safety-lines')?.value || '';
        const veils = document.getElementById('safety-veils')?.value || '';
        saveCampaignSafety({ lines, veils });
        showToast(i18nText("feature.gm-tools.safetySettingsSaved", null, "Safety settings saved."), 'success');
    });

    document.getElementById('sz-save-btn')?.addEventListener('click', () => {
        const tone = document.getElementById('sz-tone')?.value || '';
        const length = document.getElementById('sz-length')?.value || '';
        const characterHooks = document.getElementById('sz-characterHooks')?.value || '';
        const consent = document.getElementById('sz-consent')?.checked || false;
        saveCampaignSafety({ sessionZero: { tone, length, characterHooks, consent } });
        showToast(i18nText("feature.gm-tools.sessionZeroSaved", null, "Session Zero saved."), 'success');
    });
}

function attachSessionEvents() {
    document.getElementById('session-record-btn')?.addEventListener('click', async () => {
        const state = getState();
        const userName = state.characters?.[0]?.name || 'Player';
        const liveTranscription = document.getElementById('session-live-transcription')?.checked || false;
        await mediaStartRecording(userName, { liveTranscription });
        updateRecordingUI();
    });
    document.getElementById('session-stop-btn')?.addEventListener('click', () => {
        mediaStopRecording();
        updateRecordingUI();
    });
    document.getElementById('session-export-btn')?.addEventListener('click', exportSessionBundle);
    document.getElementById('session-clear-btn')?.addEventListener('click', clearSessionData);
    
    document.removeEventListener('media-recording-state', handleMediaStateChange);
    document.addEventListener('media-recording-state', handleMediaStateChange);
}

function handleMediaStateChange() {
    updateRecordingUI();
}

function updateRecordingUI() {
    const status = getRecordingStatus();
    const recordBtn = document.getElementById('session-record-btn');
    const stopBtn = document.getElementById('session-stop-btn');
    const statusEl = document.getElementById('session-recording-status');
    const transcriptionLabel = document.getElementById('session-live-transcription')?.closest('label');

    if (recordBtn) recordBtn.style.display = status.isRecording ? 'none' : 'inline-block';
    if (stopBtn) stopBtn.style.display = status.isRecording ? 'inline-block' : 'none';
    if (statusEl) statusEl.textContent = status.isRecording ? `🔴 Recording... (${status.duration}s)` : 'Not recording';
    // The transcription checkbox is read once at recording start -- lock it
    // while a recording is in progress so it can't be flipped mid-recording
    // and silently do nothing.
    if (transcriptionLabel) {
        transcriptionLabel.style.opacity = status.isRecording ? '0.5' : '';
        transcriptionLabel.style.pointerEvents = status.isRecording ? 'none' : '';
    }
}

// ============================================================
// LIFECYCLE
// ============================================================

function onActivate() {
    loadCampaignData();
    if (activeTab === 'consequences') setTimeout(attachConsequencesEvents, 100);
    if (activeTab === 'session') setTimeout(attachSessionEvents, 100);
}

function onDeactivate() {
    saveCampaignData();
}

function refresh() {
    loadCampaignData();
    refreshView();
}

function destroy() {
    container = null;
    saveCampaignData();
    moduleCache = {};
}


export {
    render,
    destroy,
    onActivate,
    onDeactivate,
    refresh,
    logToSession,
    addVTTEvent,
    addSceneTag,
    removeSceneTag,
    clearSceneTags,
    getSceneTags,
    getTagEffects,
    sceneEndTrimBoons,
    endScene,
    resetAllTimers,
    newSession,
    // 👇 NEW exports (optional)
    tickActiveSceneTimer,
    getActiveAdventureTimers
};

// ✅ Default export (re‑exporting the same)
export default {
    render,
    destroy,
    onActivate,
    onDeactivate,
    refresh,
    sceneEndTrimBoons,
    resetAllTimers,
    newSession,
    logToSession,
    addVTTEvent,
    addSceneTag,
    removeSceneTag,
    clearSceneTags,
    getSceneTags,
    getTagEffects,
    tickActiveSceneTimer,
    getActiveAdventureTimers
};
