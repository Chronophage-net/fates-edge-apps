/**
 * State management for Fate's Edge Toolkit
 * v3.2 – With full Spellcraft & Magic support
 * - Extended character schema for all magical paths
 * - Tracks: Obligation, Corruption, Leash, Mental Strain, Shadow, Shame, Identity Strain
 * - Spellbook, bound spirits, repertoire, symbols
 * - Helper functions for magic-related data
 * 
 * v3.3 – Safety Tools & GM Bank
 * - Added campaign.safety (Lines, Veils, Session Zero)
 * - Added gm.sbBank and gm.autoTickTimers
 */

import { generateId, getBaseUrl as utilsGetBaseUrl, getStorage, setStorage, removeStorage } from './utils.js';
import { t as i18nText } from './i18n.js';
import { stripFreePathTalents, xpOffSheet } from '../features/spellcraft/path-requirements.js';

// ============================================================
// CONSTANTS
// ============================================================

export const DEFAULT_ATTRIBUTES = { body: 1, wits: 1, spirit: 1, presence: 1 };

// Canonical twelve-skill schema shared by character creation and rolling.
export const DEFAULT_SKILLS = {
  melee: 0,
  ranged: 0,
  athletics: 0,
  stealth: 0,
  endurance: 0,
  craft: 0,
  sway: 0,
  deception: 0,
  performance: 0,
  insight: 0,
  lore: 0,
  arcana: 0,
};

// Skills retired when the list was consolidated from sixteen to twelve, mapped
// to the skill that absorbed them. A character saved under the old list keeps
// their investment: the surviving skill takes the HIGHER of the two ratings, so
// somebody with Melee 2 and an old Unarmed 3 rating ends up with Melee 3.
// Retired keys are then deleted so they can't linger and be re-displayed.
export const RETIRED_SKILLS = {
  unarmed: 'melee',
  brawl: 'melee',
  subterfuge: 'deception',
  investigation: 'insight',
  tactics: 'insight',
  medicine: 'craft',
  ritual: 'lore',
  survival: 'insight',
  command: 'sway',
  resolve: 'endurance',
};

// Magic paths
export const MAGIC_PATHS = [
  'none',
  'runekeeper',
  'invoker',
  'cantor',
  'witch',
  'psion',
  'summoner',
  'free-caster'
];

// ============================================================
// STATE
// ============================================================

const DEFAULT_STATE = {
    passwordHash: '',
    theme: 'dark',
    characters: [],
    campaigns: [],
    settings: {},
    timers: [],
    encounters: [],
    wikiEntries: [],
    archives: [],
    diceHistory: [],
    macros: [],
    soundboard: { tracks: [] },
    npcs: [],
    chatMessages: [],
    baseUrl: '',
    _version: {},
    _lastSync: 0,
    campaign: {
        whiteboard: {
            notes: [],
            drawings: [],
            stickyNotes: [],
        },
        kanban: {
            columns: {
                todo: { title: '📋 To Do', items: [] },
                doing: { title: '🔄 Doing', items: [] },
                done: { title: '✅ Done', items: [] },
                blocked: { title: '🚫 Blocked', items: [] }
            }
        },
        state: {
            activeThreats: [],
            opportunities: [],
            campaignTimers: [],
            notes: '',
            sessionLog: [],
            sceneTags: [],
            vttEvents: []
        },
        app: {
            version: '0.8.0',
            activeTab: 'home',
            theme: 'dark',
            notifications: [],
            welcomeSeen: false,
            magicTourSeen: false,
        },        
        safety: {
            lines: '',
            veils: '',
            sessionZero: {
                tone: '',
                length: '',
                characterHooks: '',
                consent: false
            }
        }

    },
    // ----- NEW: GM state (Story Beat bank, auto‑tick toggle) -----
    gm: {
        sbBank: 0,
        autoTickTimers: false
    }
};

let state = { ...DEFAULT_STATE };
let saveCallbacks = [];
// Fired specifically on local character add/update/delete — narrower than
// onSave() (which fires on every saveState(), for any kind of state
// change) so consumers that only care about pushing character edits to
// the server (see websocket sync) aren't woken up on unrelated saves.
let characterChangeCallbacks = [];
const STORAGE_KEY = 'fates-edge-state';
let pendingConflicts = [];

// ============================================================
// STATE OPERATIONS
// ============================================================

export function loadState() {
    try {
        const saved = getStorage(STORAGE_KEY);
        if (saved) {
            state = deepMerge({ ...DEFAULT_STATE }, saved);
        } else {
            state = { ...DEFAULT_STATE };
        }
    } catch (e) {
        console.warn('Failed to load state:', e);
        state = { ...DEFAULT_STATE };
    }
    return state;
}

function deepMerge(target, ...sources) {
    if (!sources.length) return target;
    const [source, ...rest] = sources;
    
    if (source === null || typeof source !== 'object') {
        return deepMerge(target, ...rest);
    }
    
    const result = Array.isArray(target) ? [...target] : { ...target };
    
    for (const key of Object.keys(source)) {
        if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
            result[key] = deepMerge(result[key] || {}, source[key]);
        } else {
            result[key] = source[key];
        }
    }
    
    return deepMerge(result, ...rest);
}

export function saveState() {
    try {
        setStorage(STORAGE_KEY, state);
        triggerSaveEvent('saved');
    } catch (e) {
        console.warn('Failed to save state:', e);
        triggerSaveEvent('error');
    }
}

export function forceSave() {
    return saveState();
}

export function getState() {
    return state;
}

export function updateState(updates) {
    state = { ...state, ...updates };
    saveState();
    return state;
}

export function clearState() {
    state = { ...DEFAULT_STATE };
    removeStorage(STORAGE_KEY);
    triggerSaveEvent('cleared');
    return state;
}

// ============================================================
// STABLE CLIENT SESSION ID
// ============================================================
//
// BUGFIX: `state.sessionId` was read (with a `Date.now().toString(36)`
// fallback) in four different places — app.js, gm-tools/index.js,
// vtt/voice.js, vtt-connected.js — but NEVER actually assigned anywhere,
// so every single read hit the fallback and minted a brand-new random id.
// Each of those four call sites feeds this into core/media.js's
// `initMediaModule(userId)`, which stores it as `currentUserId` and uses
// it to (a) tell your own recording broadcasts apart from a remote
// player's so the "🔴 Recording" HUD doesn't show for your own capture,
// and (b) match a later 'stop' broadcast back to the 'start' entry it's
// supposed to clear. Regenerating the id every time a feature that calls
// initMediaModule() is (re)entered — e.g. navigating into GM Tools or the
// VTT after a recording has already started — desyncs start/stop
// bookkeeping and can leave the recording HUD showing "Someone is
// recording" indefinitely (only self-clearing after the module's 60s
// OVERLAY_TIMEOUT), which reads as "an overlay that appeared and won't
// dismiss." getStableClientId() fixes this by minting the id once and
// persisting it in state, so every caller gets the same value all
// session (and across reloads).
export function getStableClientId() {
    if (!state.sessionId) {
        state.sessionId = 'client-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
        saveState();
    }
    return state.sessionId;
}

// ============================================================
// CHARACTER DEFAULTS (extended for Spellcraft)
// ============================================================

/**
 * Ensure a character object has all required fields.
 * Now includes magic tracks, spellbook, bound spirits, etc.
 */
export function ensureCharacterDefaults(char) {
    if (!char) return null;

    if (typeof char.sheetMode !== 'string') char.sheetMode = 'fates-edge';
    if (!char.sheetData || typeof char.sheetData !== 'object' || Array.isArray(char.sheetData)) char.sheetData = {};

    // ---- Attributes ----
    // CANONICAL SCHEMA: flat char.body / char.wits / char.spirit / char.presence.
    // This is what the character editor (editor.js), the dice roller (roller.js),
    // and the magic-cost helpers (rites.js/summoning.js/vtt-core.js) all actually
    // read and write. A separate nested char.attributes.{body,...} shape used to be
    // built here but nothing in the live UI wrote to it, so characters created via
    // the editor always rolled with attribute 1 wherever code read char.attributes.*.
    // We keep char.attributes in sync as a read-only mirror for any code (old saves,
    // sync payloads, third-party packs) that still expects the nested shape.

    // Migrate legacy mind/soul keys and legacy nested-only data into the flat fields.
    if (char.attributes && typeof char.attributes === 'object') {
        if (char.attributes.mind !== undefined && char.attributes.wits === undefined) {
            char.attributes.wits = char.attributes.mind;
        }
        if (char.attributes.soul !== undefined && char.attributes.spirit === undefined) {
            char.attributes.spirit = char.attributes.soul;
        }
        for (const key of ['body', 'wits', 'spirit', 'presence']) {
            if (char[key] === undefined && char.attributes[key] !== undefined) {
                char[key] = char.attributes[key];
            }
        }
    }
    for (const [key, val] of Object.entries(DEFAULT_ATTRIBUTES)) {
        if (char[key] === undefined || char[key] === null) {
            char[key] = val;
        }
    }
    // Rebuild the mirror from the now-authoritative flat fields.
    char.attributes = {
        body: char.body,
        wits: char.wits,
        spirit: char.spirit,
        presence: char.presence,
    };

    // ---- Skills ----
    if (!char.skills || typeof char.skills !== 'object') {
        char.skills = { ...DEFAULT_SKILLS };
    } else {
        // Fold any retired skill into the one that absorbed it, keeping the
        // higher rating, then drop the retired key.
        for (const [oldKey, newKey] of Object.entries(RETIRED_SKILLS)) {
            if (char.skills[oldKey] === undefined) continue;
            const oldVal = Number(char.skills[oldKey]) || 0;
            const newVal = Number(char.skills[newKey]) || 0;
            char.skills[newKey] = Math.max(oldVal, newVal);
            delete char.skills[oldKey];
        }
        for (const [key, val] of Object.entries(DEFAULT_SKILLS)) {
            if (char.skills[key] === undefined) {
                char.skills[key] = val;
            }
        }
    }

    // ---- Portrait ----
    if (char.avatar === undefined) char.avatar = '';

    // ---- Talents ----
    if (!Array.isArray(char.talents)) char.talents = [];
    // Tracks which use-limited talents (once/scene, once/session, etc.) have been
    // spent, keyed by talent id (or name as a fallback). See js/core/talent-effects.js.
    if (!char.talentUses || typeof char.talentUses !== 'object') char.talentUses = {};

    // ---- Magic Path & Patron ----
    if (char.magicPath === undefined) char.magicPath = 'none';
    // Older versions granted a path's talents just for choosing it; keep only
    // the ones actually on the sheet (with their XP). Spellcraft shows a
    // banner to put the rest right.
    if (!char._pathTalentsChecked) {
        stripFreePathTalents(char);
        char._pathTalentsChecked = true;
    }
    if (char.patron === undefined) char.patron = null;

    // ---- Tracks ----
    // Obligation (Runekeeper / Invoker)
    if (char.obligation === undefined) char.obligation = 0;
    // Corruption (Cantor)
    if (char.corruption === undefined) char.corruption = 0;
    if (char.corruptionMax === undefined) {
        // default to spirit, but we'll recompute on the fly if needed
        char.corruptionMax = char.attributes?.spirit || 3;
    }
    // Leash (Summoner)
    if (char.leash === undefined) char.leash = 0;
    if (char.leashMax === undefined) char.leashMax = 4;
    // Mental Strain (Psion)
    if (char.mentalStrain === undefined) char.mentalStrain = 0;
    if (char.mentalStrainMax === undefined) {
        char.mentalStrainMax = char.attributes?.spirit || 3;
    }
    // Witch tracks
    if (char.shadow === undefined) char.shadow = 0;
    if (char.shame === undefined) char.shame = 0;
    if (char.identityStrain === undefined) char.identityStrain = 0;

    // ---- Spellbook ----
    if (char.spellbook === undefined) char.spellbook = [];
    // ---- Bound Spirits ----
    if (char.boundSpirits === undefined) char.boundSpirits = [];
    // ---- Repertoire (Cantor songs) ----
    if (char.repertoire === undefined) char.repertoire = [];
    // ---- Symbols (Invoker) ----
    if (char.symbols === undefined) char.symbols = [];
    // ---- XP spent off the sheet (Wonders, upkeep, Rites, Songs) ----
    if (!Number.isFinite(char.xpOffSheet)) char.xpOffSheet = xpOffSheet(char);
    // (mind→wits / soul→spirit / attributes mirror migration now handled above,
    // in the Attributes section, against the canonical flat fields.)
    return char;
}

// ============================================================
// MERGE (with defaults)
// ============================================================

export function mergeState(remoteState, version) {
    const conflicts = [];

    if (remoteState.characters) {
        state.characters = state.characters || [];
        remoteState.characters.forEach(remoteChar => {
            const localChar = state.characters.find(c => c.id === remoteChar.id);
            if (localChar) {
                if ((localChar._syncVersion || 0) > (remoteChar._syncVersion || 0)) {
                    conflicts.push({
                        type: 'character',
                        id: remoteChar.id,
                        local: localChar,
                        remote: remoteChar,
                        resolution: 'pending'
                    });
                } else {
                    const mergedChar = { ...localChar, ...remoteChar };
                    ensureCharacterDefaults(mergedChar);
                    const idx = state.characters.indexOf(localChar);
                    state.characters[idx] = mergedChar;
                }
            } else {
                ensureCharacterDefaults(remoteChar);
                state.characters.push(remoteChar);
            }
        });
    }

    // Other merges (timers, wiki, chat, campaign) unchanged...
    if (remoteState.timers) {
        state.timers = state.timers || [];
        remoteState.timers.forEach(remoteTimer => {
            const localTimer = state.timers.find(t => t.id === remoteTimer.id);
            if (localTimer) {
                if ((remoteTimer.lastTick || 0) > (localTimer.lastTick || 0)) {
                    const idx = state.timers.indexOf(localTimer);
                    state.timers[idx] = remoteTimer;
                }
            } else {
                state.timers.push(remoteTimer);
            }
        });
    }

    if (remoteState.wikiEntries) {
        state.wikiEntries = state.wikiEntries || [];
        remoteState.wikiEntries.forEach(remoteEntry => {
            const localEntry = state.wikiEntries.find(w => w.id === remoteEntry.id);
            if (localEntry) {
                if ((remoteEntry.lastEdited || 0) > (localEntry.lastEdited || 0)) {
                    const idx = state.wikiEntries.indexOf(localEntry);
                    state.wikiEntries[idx] = remoteEntry;
                }
            } else {
                state.wikiEntries.push(remoteEntry);
            }
        });
    }

    if (remoteState.chatMessages) {
        state.chatMessages = state.chatMessages || [];
        const localIds = new Set(state.chatMessages.map(m => m.id));
        remoteState.chatMessages.forEach(msg => {
            if (!localIds.has(msg.id)) {
                state.chatMessages.push(msg);
            }
        });
        if (state.chatMessages.length > 200) {
            state.chatMessages = state.chatMessages.slice(-200);
        }
    }

    if (remoteState.campaign && remoteState.campaign.state) {
        const remoteCampaignState = remoteState.campaign.state;
        const localCampaignState = state.campaign ? state.campaign.state : {};
        
        if (remoteCampaignState.sessionLog && Array.isArray(remoteCampaignState.sessionLog)) {
            const localLog = localCampaignState.sessionLog || [];
            const localTimestamps = new Set(localLog.map(e => e.timestamp));
            remoteCampaignState.sessionLog.forEach(entry => {
                if (!localTimestamps.has(entry.timestamp)) {
                    localLog.push(entry);
                }
            });
            localLog.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
            if (localLog.length > 500) {
                localCampaignState.sessionLog = localLog.slice(-500);
            } else {
                localCampaignState.sessionLog = localLog;
            }
        }
        
        if (remoteCampaignState.sceneTags && Array.isArray(remoteCampaignState.sceneTags)) {
            const localTags = localCampaignState.sceneTags || [];
            const tagSet = new Set(localTags);
            remoteCampaignState.sceneTags.forEach(tag => tagSet.add(tag));
            localCampaignState.sceneTags = Array.from(tagSet);
        }
        
        if (remoteCampaignState.vttEvents && Array.isArray(remoteCampaignState.vttEvents)) {
            const localEvents = localCampaignState.vttEvents || [];
            const localIds = new Set(localEvents.map(e => e.id));
            remoteCampaignState.vttEvents.forEach(event => {
                if (!localIds.has(event.id)) {
                    localEvents.push(event);
                }
            });
            if (localEvents.length > 200) {
                localCampaignState.vttEvents = localEvents.slice(-200);
            } else {
                localCampaignState.vttEvents = localEvents;
            }
        }
        
        if (remoteCampaignState.activeThreats && Array.isArray(remoteCampaignState.activeThreats)) {
            const localThreats = localCampaignState.activeThreats || [];
            const localIds = new Set(localThreats.map(t => t.id));
            remoteCampaignState.activeThreats.forEach(threat => {
                if (!localIds.has(threat.id)) {
                    localThreats.push(threat);
                }
            });
            localCampaignState.activeThreats = localThreats;
        }
        
        if (remoteCampaignState.opportunities && Array.isArray(remoteCampaignState.opportunities)) {
            const localOpps = localCampaignState.opportunities || [];
            const localIds = new Set(localOpps.map(o => o.id));
            remoteCampaignState.opportunities.forEach(opp => {
                if (!localIds.has(opp.id)) {
                    localOpps.push(opp);
                }
            });
            localCampaignState.opportunities = localOpps;
        }
        
        if (remoteCampaignState.campaignTimers && Array.isArray(remoteCampaignState.campaignTimers)) {
            const localTimers = localCampaignState.campaignTimers || [];
            const remoteMap = new Map(remoteCampaignState.campaignTimers.map(t => [t.id, t]));
            const merged = localTimers.map(t => remoteMap.get(t.id) || t);
            remoteCampaignState.campaignTimers.forEach(t => {
                if (!merged.some(m => m.id === t.id)) {
                    merged.push(t);
                }
            });
            localCampaignState.campaignTimers = merged;
        }
        
        if (remoteCampaignState.notes && localCampaignState.notes !== remoteCampaignState.notes) {
            localCampaignState.notes = remoteCampaignState.notes + (localCampaignState.notes ? '\n\n--- Remote Sync ---\n' + localCampaignState.notes : '');
        }
        
        if (!state.campaign) state.campaign = { ...DEFAULT_STATE.campaign };
        state.campaign.state = localCampaignState;
    }

    // --- Merge safety and gm fields from remote ---
    if (remoteState.campaign && remoteState.campaign.safety) {
        if (!state.campaign) state.campaign = { ...DEFAULT_STATE.campaign };
        state.campaign.safety = deepMerge(state.campaign.safety || {}, remoteState.campaign.safety);
    }
    if (remoteState.gm) {
        state.gm = deepMerge(state.gm || {}, remoteState.gm);
    }

    if (conflicts.length > 0) {
        pendingConflicts = [...pendingConflicts, ...conflicts];
        document.dispatchEvent(new CustomEvent('syncConflict', {
            detail: { conflicts }
        }));
    }

    state._version = version;
    state._lastSync = Date.now();
    saveState();
}

export function getPendingConflicts() {
    return pendingConflicts;
}

export function resolveConflict(conflictId, choice) {
    const conflict = pendingConflicts.find(c => c.id === conflictId);
    if (!conflict) return;

    switch (choice) {
        case 'local':
            break;
        case 'remote': {
            const idx = state.characters.indexOf(conflict.local);
            if (idx !== -1) state.characters[idx] = conflict.remote;
            break;
        }
        case 'merge': {
            const merged = { ...conflict.local, ...conflict.remote };
            merged._syncVersion = Math.max(
                conflict.local._syncVersion || 0,
                conflict.remote._syncVersion || 0
            ) + 1;
            const mergeIdx = state.characters.indexOf(conflict.local);
            if (mergeIdx !== -1) state.characters[mergeIdx] = merged;
            break;
        }
    }

    pendingConflicts = pendingConflicts.filter(c => c.id !== conflictId);
    saveState();
}

export function getStateValue(path, defaultValue = null) {
    const parts = path.split('.');
    let current = state;
    for (const part of parts) {
        if (current === undefined || current === null) {
            return defaultValue;
        }
        current = current[part];
    }
    return current !== undefined ? current : defaultValue;
}

export function setStateValue(path, value) {
    const parts = path.split('.');
    let current = state;
    for (let i = 0; i < parts.length - 1; i++) {
        const part = parts[i];
        if (current[part] === undefined || current[part] === null || typeof current[part] !== 'object') {
            current[part] = {};
        }
        current = current[part];
    }
    current[parts[parts.length - 1]] = value;
    saveState();
    return state;
}

export function getBaseUrl() {
    return utilsGetBaseUrl(state);
}

export function setBaseUrl(url) {
    state.baseUrl = url;
    saveState();
    return state;
}

export function setPasswordHash(hash) {
    state.passwordHash = hash;
    saveState();
    return state;
}

// ============================================================
// CAMPAIGN STATE OPERATIONS
// ============================================================

export function getCampaignState() {
    if (!state.campaign) {
        state.campaign = { ...DEFAULT_STATE.campaign };
        saveState();
    }
    if (!state.campaign.state) {
        state.campaign.state = { ...DEFAULT_STATE.campaign.state };
        saveState();
    }
    return state.campaign.state;
}

export function updateCampaignState(updates) {
    const campaignState = getCampaignState();
    Object.assign(campaignState, updates);
    saveState();
    return campaignState;
}

export function addSessionLogEntry(message, type = 'info') {
    const campaignState = getCampaignState();
    if (!campaignState.sessionLog) {
        campaignState.sessionLog = [];
    }
    const entry = {
        timestamp: new Date().toISOString(),
        time: new Date().toLocaleTimeString(),
        message: message,
        type: type
    };
    campaignState.sessionLog.push(entry);
    if (campaignState.sessionLog.length > 500) {
        campaignState.sessionLog = campaignState.sessionLog.slice(-500);
    }
    saveState();
    return entry;
}

export function getSessionLog() {
    const campaignState = getCampaignState();
    return campaignState.sessionLog || [];
}

export function clearSessionLog() {
    const campaignState = getCampaignState();
    campaignState.sessionLog = [];
    saveState();
    return true;
}

export function getSceneTags() {
    const campaignState = getCampaignState();
    return campaignState.sceneTags || [];
}

export function addSceneTag(tag) {
    const campaignState = getCampaignState();
    if (!campaignState.sceneTags) {
        campaignState.sceneTags = [];
    }
    const normalizedTag = tag.toUpperCase().trim();
    if (!normalizedTag) return false;
    if (campaignState.sceneTags.includes(normalizedTag)) return false;
    campaignState.sceneTags.push(normalizedTag);
    saveState();
    return true;
}

export function removeSceneTag(tag) {
    const campaignState = getCampaignState();
    if (!campaignState.sceneTags) return false;
    const normalizedTag = tag.toUpperCase().trim();
    const index = campaignState.sceneTags.indexOf(normalizedTag);
    if (index === -1) return false;
    campaignState.sceneTags.splice(index, 1);
    saveState();
    return true;
}

export function clearSceneTags() {
    const campaignState = getCampaignState();
    campaignState.sceneTags = [];
    saveState();
    return true;
}

// ============================================================
// SAFETY TOOLS (NEW)
// ============================================================

export function getCampaignSafety() {
    if (!state.campaign) {
        state.campaign = { ...DEFAULT_STATE.campaign };
    }
    if (!state.campaign.safety) {
        state.campaign.safety = { ...DEFAULT_STATE.campaign.safety };
    }
    return state.campaign.safety;
}

export function updateCampaignSafety(updates) {
    const safety = getCampaignSafety();
    Object.assign(safety, updates);
    saveState();
    return safety;
}

// ============================================================
// GM STATE (NEW)
// ============================================================

export function getGmState() {
    if (!state.gm) {
        state.gm = { ...DEFAULT_STATE.gm };
    }
    return state.gm;
}

export function updateGmState(updates) {
    const gm = getGmState();
    Object.assign(gm, updates);
    saveState();
    return gm;
}

// ============================================================
// VTT EVENT OPERATIONS
// ============================================================

export function addVTTEvent(event) {
    const campaignState = getCampaignState();
    if (!campaignState.vttEvents) {
        campaignState.vttEvents = [];
    }
    if (!event.id) {
        event.id = generateId(8);
    }
    if (!event.timestamp) {
        event.timestamp = new Date().toISOString();
    }
    campaignState.vttEvents.push(event);
    if (campaignState.vttEvents.length > 200) {
        campaignState.vttEvents = campaignState.vttEvents.slice(-200);
    }
    saveState();
    return event;
}

export function getVTTEvents() {
    const campaignState = getCampaignState();
    return campaignState.vttEvents || [];
}

export function clearVTTEvents() {
    const campaignState = getCampaignState();
    campaignState.vttEvents = [];
    saveState();
    return true;
}

// ============================================================
// CHARACTER OPERATIONS (extended)
// ============================================================

export function getCharacters() {
    if (state.characters) {
        state.characters = state.characters.map(c => ensureCharacterDefaults(c));
    }
    return state.characters || [];
}

export function getCharacter(id) {
    const characters = state.characters || [];
    const char = characters.find(c => c.id === id) || null;
    return char ? ensureCharacterDefaults(char) : null;
}

export function addCharacter(character) {
    if (!character.id) {
        character.id = generateId(8);
    }
    if (!character.createdAt) {
        character.createdAt = new Date().toISOString();
    }
    ensureCharacterDefaults(character);
    character._syncVersion = Date.now();
    state.characters = [...(state.characters || []), character];
    saveState();
    triggerCharacterChangeEvent('add', character);
    return character;
}

export function updateCharacter(id, updates) {
    const characters = state.characters || [];
    const index = characters.findIndex(c => c.id === id);
    if (index === -1) return null;

    const existing = characters[index];
    const updated = {
        ...existing,
        ...updates,
        updatedAt: new Date().toISOString(),
        _syncVersion: Date.now()
    };
    ensureCharacterDefaults(updated);
    state.characters = [...characters.slice(0, index), updated, ...characters.slice(index + 1)];
    saveState();
    triggerCharacterChangeEvent('update', updated);
    return updated;
}

export function deleteCharacter(id) {
    state.characters = (state.characters || []).filter(c => c.id !== id);
    saveState();
    triggerCharacterChangeEvent('delete', { id });
    return true;
}

// ---- Attribute & Skill helpers ----
export function getCharacterAttribute(charId, attrName) {
    const char = getCharacter(charId);
    if (!char) return null;
    return char.attributes?.[attrName] ?? null;
}

export function getCharacterSkill(charId, skillName) {
    const char = getCharacter(charId);
    if (!char) return null;
    return char.skills?.[skillName] ?? null;
}

// ---- Magic helpers (new) ----
export function getCharacterMagicPath(charId) {
    const char = getCharacter(charId);
    return char ? char.magicPath || 'none' : 'none';
}

export function getCharacterPatron(charId) {
    const char = getCharacter(charId);
    return char ? char.patron || null : null;
}

export function getCharacterTrack(charId, trackName) {
    const char = getCharacter(charId);
    if (!char) return null;
    const validTracks = ['obligation', 'corruption', 'corruptionMax', 'leash', 'leashMax',
                         'mentalStrain', 'mentalStrainMax', 'shadow', 'shame', 'identityStrain'];
    if (validTracks.includes(trackName)) {
        return char[trackName] ?? 0;
    }
    return null;
}

export function updateCharacterTrack(charId, trackName, value) {
    const char = getCharacter(charId);
    if (!char) return null;
    const validTracks = ['obligation', 'corruption', 'corruptionMax', 'leash', 'leashMax',
                         'mentalStrain', 'mentalStrainMax', 'shadow', 'shame', 'identityStrain'];
    if (!validTracks.includes(trackName)) return null;
    const updates = { [trackName]: Math.max(0, value) };
    return updateCharacter(charId, updates);
}

// Spellbook helpers
export function getCharacterSpellbook(charId) {
    const char = getCharacter(charId);
    return char ? char.spellbook || [] : [];
}

export function addSpellToCharacter(charId, spell) {
    const char = getCharacter(charId);
    if (!char) return null;
    if (!spell.id) spell.id = generateId('spell_');
    if (!char.spellbook) char.spellbook = [];
    char.spellbook.push(spell);
    return updateCharacter(charId, { spellbook: char.spellbook });
}

export function removeSpellFromCharacter(charId, spellId) {
    const char = getCharacter(charId);
    if (!char) return null;
    if (!char.spellbook) return null;
    char.spellbook = char.spellbook.filter(s => s.id !== spellId);
    return updateCharacter(charId, { spellbook: char.spellbook });
}

// Bound spirits helpers
export function getCharacterSpirits(charId) {
    const char = getCharacter(charId);
    return char ? char.boundSpirits || [] : [];
}

export function addSpiritToCharacter(charId, spirit) {
    const char = getCharacter(charId);
    if (!char) return null;
    if (!spirit.id) spirit.id = generateId('spirit_');
    if (!char.boundSpirits) char.boundSpirits = [];
    char.boundSpirits.push(spirit);
    return updateCharacter(charId, { boundSpirits: char.boundSpirits });
}

export function removeSpiritFromCharacter(charId, spiritId) {
    const char = getCharacter(charId);
    if (!char) return null;
    if (!char.boundSpirits) return null;
    char.boundSpirits = char.boundSpirits.filter(s => s.id !== spiritId);
    return updateCharacter(charId, { boundSpirits: char.boundSpirits });
}

// Repertoire helpers (Cantor)
export function getCharacterRepertoire(charId) {
    const char = getCharacter(charId);
    return char ? char.repertoire || [] : [];
}

export function addSongToRepertoire(charId, songName) {
    const char = getCharacter(charId);
    if (!char) return null;
    if (!char.repertoire) char.repertoire = [];
    if (!char.repertoire.includes(songName)) {
        char.repertoire.push(songName);
        return updateCharacter(charId, { repertoire: char.repertoire });
    }
    return char;
}

export function removeSongFromRepertoire(charId, songName) {
    const char = getCharacter(charId);
    if (!char) return null;
    if (!char.repertoire) return null;
    char.repertoire = char.repertoire.filter(s => s !== songName);
    return updateCharacter(charId, { repertoire: char.repertoire });
}

// Symbols helpers (Invoker)
export function getCharacterSymbols(charId) {
    const char = getCharacter(charId);
    return char ? char.symbols || [] : [];
}

export function addSymbolToCharacter(charId, symbol) {
    const char = getCharacter(charId);
    if (!char) return null;
    if (!symbol.id) symbol.id = generateId('sym_');
    if (!char.symbols) char.symbols = [];
    char.symbols.push(symbol);
    return updateCharacter(charId, { symbols: char.symbols });
}

export function removeSymbolFromCharacter(charId, symbolId) {
    const char = getCharacter(charId);
    if (!char) return null;
    if (!char.symbols) return null;
    char.symbols = char.symbols.filter(s => s.id !== symbolId);
    return updateCharacter(charId, { symbols: char.symbols });
}

// ============================================================
// NPC OPERATIONS (unchanged)
// ============================================================

export function addNPC(npc) {
    if (!npc.id) {
        npc.id = generateId(8);
    }
    if (!npc.createdAt) {
        npc.createdAt = new Date().toISOString();
    }
    if (npc.characterId) {
        const character = getCharacter(npc.characterId);
        if (character) {
            if (!character.npcs) {
                character.npcs = [];
            }
            character.npcs.push(npc);
            updateCharacter(npc.characterId, character);
            return npc;
        }
    }
    if (!state.npcs) {
        state.npcs = [];
    }
    state.npcs.push(npc);
    saveState();
    return npc;
}

export function getNPCs() {
    return state.npcs || [];
}

export function getNPC(id) {
    const npcs = state.npcs || [];
    return npcs.find(n => n.id === id) || null;
}

export function getCharacterNPCs(characterId) {
    const character = getCharacter(characterId);
    if (character) {
        return character.npcs || [];
    }
    return [];
}

// ============================================================
// CAMPAIGN OPERATIONS (unchanged)
// ============================================================

export function getCampaigns() {
    return state.campaigns || [];
}

export function getCampaign(id) {
    const campaigns = state.campaigns || [];
    return campaigns.find(c => c.id === id) || null;
}

export function addCampaign(campaign) {
    if (!campaign.id) {
        campaign.id = generateId(8);
    }
    if (!campaign.createdAt) {
        campaign.createdAt = new Date().toISOString();
    }
    state.campaigns = [...(state.campaigns || []), campaign];
    saveState();
    return campaign;
}

export function updateCampaign(id, updates) {
    const campaigns = state.campaigns || [];
    const index = campaigns.findIndex(c => c.id === id);
    if (index === -1) return null;
    
    const updated = { ...campaigns[index], ...updates, updatedAt: new Date().toISOString() };
    state.campaigns = [...campaigns.slice(0, index), updated, ...campaigns.slice(index + 1)];
    saveState();
    return updated;
}

export function deleteCampaign(id) {
    state.campaigns = (state.campaigns || []).filter(c => c.id !== id);
    saveState();
    return true;
}

// ============================================================
// TIMER OPERATIONS (unchanged)
// ============================================================

export function getTimers() {
    return state.timers || [];
}

export function getTimer(id) {
    const timers = state.timers || [];
    return timers.find(t => t.id === id) || null;
}

export function addTimer(timer) {
    if (!timer.id) {
        timer.id = generateId(8);
    }
    if (!timer.createdAt) {
        timer.createdAt = new Date().toISOString();
    }
    state.timers = [...(state.timers || []), timer];
    saveState();
    return timer;
}

export function updateTimer(id, updates) {
    const timers = state.timers || [];
    const index = timers.findIndex(t => t.id === id);
    if (index === -1) return null;
    
    const updated = { ...timers[index], ...updates, updatedAt: new Date().toISOString() };
    state.timers = [...timers.slice(0, index), updated, ...timers.slice(index + 1)];
    saveState();
    return updated;
}

export function deleteTimer(id) {
    state.timers = (state.timers || []).filter(t => t.id !== id);
    saveState();
    return true;
}

// ============================================================
// ENCOUNTER OPERATIONS (unchanged)
// ============================================================

export function getEncounters() {
    return state.encounters || [];
}

export function getEncounter(id) {
    const encounters = state.encounters || [];
    return encounters.find(e => e.id === id) || null;
}

export function addEncounter(encounter) {
    if (!encounter.id) {
        encounter.id = generateId(8);
    }
    if (!encounter.createdAt) {
        encounter.createdAt = new Date().toISOString();
    }
    state.encounters = [...(state.encounters || []), encounter];
    saveState();
    return encounter;
}

export function updateEncounter(id, updates) {
    const encounters = state.encounters || [];
    const index = encounters.findIndex(e => e.id === id);
    if (index === -1) return null;
    
    const updated = { ...encounters[index], ...updates, updatedAt: new Date().toISOString() };
    state.encounters = [...encounters.slice(0, index), updated, ...encounters.slice(index + 1)];
    saveState();
    return updated;
}

export function deleteEncounter(id) {
    state.encounters = (state.encounters || []).filter(e => e.id !== id);
    saveState();
    return true;
}

// ============================================================
// WIKI OPERATIONS (unchanged)
// ============================================================

export function getWikiEntries() {
    return state.wikiEntries || [];
}

export function getWikiEntry(id) {
    const wikiEntries = state.wikiEntries || [];
    return wikiEntries.find(w => w.id === id) || null;
}

export function addWikiEntry(entry) {
    if (!entry.id) {
        entry.id = generateId(8);
    }
    if (!entry.createdAt) {
        entry.createdAt = new Date().toISOString();
    }
    entry.lastEdited = Date.now();
    state.wikiEntries = [...(state.wikiEntries || []), entry];
    saveState();
    return entry;
}

export function updateWikiEntry(id, updates) {
    const wikiEntries = state.wikiEntries || [];
    const index = wikiEntries.findIndex(w => w.id === id);
    if (index === -1) return null;
    
    const updated = { ...wikiEntries[index], ...updates, updatedAt: new Date().toISOString(), lastEdited: Date.now() };
    state.wikiEntries = [...wikiEntries.slice(0, index), updated, ...wikiEntries.slice(index + 1)];
    saveState();
    return updated;
}

export function deleteWikiEntry(id) {
    state.wikiEntries = (state.wikiEntries || []).filter(w => w.id !== id);
    saveState();
    return true;
}

// ============================================================
// ARCHIVE OPERATIONS (unchanged)
// ============================================================

export function getArchives() {
    return state.archives || [];
}

export function getArchive(id) {
    const archives = state.archives || [];
    return archives.find(a => a.id === id) || null;
}

export function addArchive(archive) {
    if (!archive.id) {
        archive.id = generateId(8);
    }
    if (!archive.createdAt) {
        archive.createdAt = new Date().toISOString();
    }
    state.archives = [...(state.archives || []), archive];
    saveState();
    return archive;
}

export function updateArchive(id, updates) {
    const archives = state.archives || [];
    const index = archives.findIndex(a => a.id === id);
    if (index === -1) return null;
    
    const updated = { ...archives[index], ...updates, updatedAt: new Date().toISOString() };
    state.archives = [...archives.slice(0, index), updated, ...archives.slice(index + 1)];
    saveState();
    return updated;
}

export function deleteArchive(id) {
    state.archives = (state.archives || []).filter(a => a.id !== id);
    saveState();
    return true;
}

// ============================================================
// DICE OPERATIONS (unchanged)
// ============================================================

export function getDiceHistory() {
    return state.diceHistory || [];
}

export function addDiceRoll(roll) {
    if (!roll.id) {
        roll.id = generateId(8);
    }
    if (!roll.timestamp) {
        roll.timestamp = new Date().toISOString();
    }
    state.diceHistory = [roll, ...(state.diceHistory || [])].slice(0, 100);
    saveState();
    return roll;
}

export function addRoll(roll) {
    return addDiceRoll(roll);
}

export function clearDiceHistory() {
    state.diceHistory = [];
    saveState();
    return true;
}

export function clearRollHistory() {
    return clearDiceHistory();
}

// ============================================================
// MACRO OPERATIONS (saved roll presets / quick-action bar)
// ============================================================

export function getMacros() {
    return state.macros || [];
}

export function getMacro(id) {
    return (state.macros || []).find(m => m.id === id) || null;
}

export function addMacro(macro) {
    if (!macro.id) macro.id = generateId('macro_');
    if (!macro.createdAt) macro.createdAt = new Date().toISOString();
    state.macros = [...(state.macros || []), macro];
    saveState();
    return macro;
}

export function updateMacro(id, updates) {
    const macros = state.macros || [];
    const index = macros.findIndex(m => m.id === id);
    if (index === -1) return null;
    const updated = { ...macros[index], ...updates, updatedAt: new Date().toISOString() };
    state.macros = [...macros.slice(0, index), updated, ...macros.slice(index + 1)];
    saveState();
    return updated;
}

export function deleteMacro(id) {
    state.macros = (state.macros || []).filter(m => m.id !== id);
    saveState();
    return true;
}

export function reorderMacros(orderedIds) {
    const macros = state.macros || [];
    const byId = new Map(macros.map(m => [m.id, m]));
    const reordered = orderedIds.map(id => byId.get(id)).filter(Boolean);
    // Keep any macros not present in orderedIds (defensive) appended at the end.
    macros.forEach(m => { if (!orderedIds.includes(m.id)) reordered.push(m); });
    state.macros = reordered;
    saveState();
    return state.macros;
}

// ============================================================
// CHAT OPERATIONS (unchanged)
// ============================================================

export function addChatMessage(message) {
    if (!message.id) {
        message.id = generateId(8);
    }
    if (!message.timestamp) {
        message.timestamp = new Date().toISOString();
    }
    if (!state.chatMessages) {
        state.chatMessages = [];
    }
    state.chatMessages = [message, ...state.chatMessages].slice(0, 100);
    saveState();
    return message;
}

export function getChatMessages() {
    return state.chatMessages || [];
}

export function clearChatHistory() {
    state.chatMessages = [];
    saveState();
    return true;
}

// ============================================================
// DATA IMPORT/EXPORT (unchanged)
// ============================================================

export function importData(data) {
    try {
        if (!data || typeof data !== 'object') {
            throw new Error('Invalid data format');
        }
        const merged = deepMerge({ ...DEFAULT_STATE }, state, data);
        state = merged;
        saveState();
        return { success: true };
    } catch (e) {
        console.error('Failed to import data:', e);
        return { success: false, error: e.message };
    }
}

export function exportData() {
    return {
        ...state,
        exportedAt: new Date().toISOString(),
        version: '1.0'
    };
}

export function clearAllData() {
    if (confirm(i18nText('feature.core.state.confirmClearAllData', null, 'Are you sure you want to clear all data? This cannot be undone.'))) {
        clearState();
        return true;
    }
    return false;
}

// ============================================================
// SAVE STATUS
// ============================================================

export function onSave(callback) {
    if (typeof callback === 'function') {
        saveCallbacks.push(callback);
        callback('saved');
    }
}

export function offSave(callback) {
    const index = saveCallbacks.indexOf(callback);
    if (index > -1) {
        saveCallbacks.splice(index, 1);
    }
}

// ============================================================
// CHARACTER CHANGE EVENTS
// ============================================================
//
// Narrow, character-specific counterpart to onSave() above. Used to push
// local character edits (from the sheet editor, wizard, roller, etc. —
// anything that calls addCharacter/updateCharacter/deleteCharacter) out
// to the server so the AI GM bot's view of the party stays current
// between its own periodic aggressive-sync polls. See
// features/vtt/vtt-connected.js's pushCharactersToServer() subscriber.

export function onCharacterChange(callback) {
    if (typeof callback === 'function') {
        characterChangeCallbacks.push(callback);
    }
}

export function offCharacterChange(callback) {
    const index = characterChangeCallbacks.indexOf(callback);
    if (index > -1) {
        characterChangeCallbacks.splice(index, 1);
    }
}

function triggerCharacterChangeEvent(action, character) {
    characterChangeCallbacks.forEach(cb => {
        try {
            cb(action, character);
        } catch (e) {
            console.warn('Character change callback error:', e);
        }
    });
}

function triggerSaveEvent(status) {
    saveCallbacks.forEach(cb => {
        try { 
            cb(status); 
        } catch (e) {
            console.warn('Save callback error:', e);
        }
    });
}

// ============================================================
// EXPORT DEFAULT
// ============================================================

export default {
    loadState,
    saveState,
    forceSave,
    getState,
    updateState,
    clearState,
    mergeState,
    getPendingConflicts,
    resolveConflict,
    getStateValue,
    setStateValue,
    getBaseUrl,
    setBaseUrl,
    setPasswordHash,
    getCampaignState,
    updateCampaignState,
    addSessionLogEntry,
    getSessionLog,
    clearSessionLog,
    getSceneTags,
    addSceneTag,
    removeSceneTag,
    clearSceneTags,
    // ---- NEW exports ----
    getCampaignSafety,
    updateCampaignSafety,
    getGmState,
    updateGmState,
    // ---- end new ----
    addVTTEvent,
    getVTTEvents,
    clearVTTEvents,
    getCharacters,
    getCharacter,
    addCharacter,
    updateCharacter,
    deleteCharacter,
    getCharacterAttribute,
    getCharacterSkill,
    getCharacterMagicPath,
    getCharacterPatron,
    getCharacterTrack,
    updateCharacterTrack,
    getCharacterSpellbook,
    addSpellToCharacter,
    removeSpellFromCharacter,
    getCharacterSpirits,
    addSpiritToCharacter,
    removeSpiritFromCharacter,
    getCharacterRepertoire,
    addSongToRepertoire,
    removeSongFromRepertoire,
    getCharacterSymbols,
    addSymbolToCharacter,
    removeSymbolFromCharacter,
    ensureCharacterDefaults,
    addNPC,
    getNPCs,
    getNPC,
    getCharacterNPCs,
    getCampaigns,
    getCampaign,
    addCampaign,
    updateCampaign,
    deleteCampaign,
    getTimers,
    getTimer,
    addTimer,
    updateTimer,
    deleteTimer,
    getEncounters,
    getEncounter,
    addEncounter,
    updateEncounter,
    deleteEncounter,
    getWikiEntries,
    getWikiEntry,
    addWikiEntry,
    updateWikiEntry,
    deleteWikiEntry,
    getArchives,
    getArchive,
    addArchive,
    updateArchive,
    deleteArchive,
    getDiceHistory,
    addDiceRoll,
    addRoll,
    clearDiceHistory,
    clearRollHistory,
    getMacros,
    getMacro,
    addMacro,
    updateMacro,
    deleteMacro,
    reorderMacros,
    addChatMessage,
    getChatMessages,
    clearChatHistory,
    importData,
    exportData,
    clearAllData,
    onSave,
    offSave,
    onCharacterChange,
    offCharacterChange,
};
