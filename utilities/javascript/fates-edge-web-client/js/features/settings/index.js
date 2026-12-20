import { connectionFeedback } from '@core/connection-feedback.js';
import { getConnectionDefaults } from '@core/connection-defaults.js';
/**
 * Settings Module – Data management, sync, preferences
 * 
 * Features:
 * - Data export/import/clear
 * - Password protection management
 * - WebSocket configuration
 * - Live campaign sync (WebSocket + HTTP)
 * - Pack management
 * - Session archives
 * - Theme switching
 * - License display
 * - Tours & Onboarding (Product Tour + Welcome Tour + Magic Paths Tour)
 */

import { openPaperImport } from './paper-import.js';
import { t as i18nText } from '@core/i18n.js';
import {
    getState as getAppState,
    getArchives,
    addArchive,
    deleteArchive,
    clearAllData,
    importData,
    setBaseUrl,
    getBaseUrl,
    setPasswordHash,
    saveState
} from '@core/state.js';
import { hashPassword } from '@core/password.js';
import { escHtml } from '@core/utils.js';
import { showToast } from '@components/Toast.js';
import { getUserAvatar } from '@core/gravatar.js';
import { backupFilename, backupContents, parseBackup, summarizeBackup, hasContent } from '@core/backup.js';
import {
    connectWebSocket,
    connectManagedRoom,
    disconnectWebSocket,
    isWSConnected,
    getWSStatus,
    testWSConnection,
    sendWSMessage,
    onWSEvent,
    joinTable,
    getTableClients,
    getRoomCode,
    getSocketId
} from '@core/websocket.js';
import {
    installPack,
    uninstallPack,
    getInstalledPacks,
    getDocuments,
    initPackManager
} from '@core/pack-manager.js';
import {
    getThemes,
    getTheme,
    setTheme as applyTheme,
    getCurrentPreference,
    getResolvedThemeId
} from '@core/theme-manager.js';
import {
    getLocales,
    getLocale,
    getLocalePreference,
    getLocaleDescriptor,
    getCoverage,
    setLocale,
    detectBrowserLocale,
    t as translate
} from '@core/i18n.js';
import { getStorage, setStorage } from '@core/utils.js';
import { canActAsGM } from '@core/feature-toggles.js';
import {
    loadAdventureManifest,
    loadAdventureFromFile
} from '@features/adventure-manager/index.js';

let container = null;
let themeChangeListenerAttached = false;
let localeChangeListenerAttached = false;

// ============================================================
// ADVENTURE MODULE LIBRARY (Settings/Admin one-click install)
// ============================================================
//
// browseAdventureLibrary() (adventure-manager/index.js) already lists
// and installs from the local /data/adventures/ folder, but only from
// inside the Adventures panel itself, as a modal takeover -- there was
// no admin-facing entry point, and no lightweight metadata preview
// (title/tier/author/description) without either opening that modal or
// hand-placing a .json file. This section reuses the same underlying
// pieces (loadAdventureManifest(), loadAdventureFromFile()) from
// Settings, with a read-only metadata fetch for the card list so
// browsing doesn't itself install anything -- only clicking "Install"
// does.
//
// Must match adventure-manager/index.js's own ADVENTURES_DATA_PATH --
// not exported from there, so kept in sync here manually.
const ADVENTURE_LIBRARY_PATH = '/data/adventures/';

let adventureLibraryEntries = null; // null = not yet loaded this session
let adventureLibraryLoading = false;
let adventureLibraryError = null;

const isGMForLibrary = canActAsGM;

// Read-only metadata fetch -- does NOT call loadAdventureFromFile(), so
// merely opening/refreshing this panel never installs anything.
async function fetchAdventurePreview(id) {
    const candidates = [`${ADVENTURE_LIBRARY_PATH}${id}.json`, `.${ADVENTURE_LIBRARY_PATH}${id}.json`];
    for (const url of candidates) {
        try {
            const response = await fetch(url);
            if (!response.ok) continue;
            const data = await response.json();
            return {
                id,
                title: data.title || id,
                tier: data.tierRange || data.tier || '',
                author: data.author || '',
                description: data.description || data.notes || '',
                sessions: data.sessions || ''
            };
        } catch (e) { /* try next candidate */ }
    }
    return { id, title: id, tier: '', author: '', description: '(Could not load metadata)', sessions: '' };
}

async function loadAdventureLibrary() {
    adventureLibraryLoading = true;
    adventureLibraryError = null;
    render(container);
    try {
        const ids = await loadAdventureManifest();
        if (ids === null) {
            adventureLibraryError = `Couldn't reach manifest.json under ${ADVENTURE_LIBRARY_PATH}.`;
            adventureLibraryEntries = [];
        } else {
            adventureLibraryEntries = await Promise.all(ids.map(fetchAdventurePreview));
        }
    } catch (e) {
        adventureLibraryError = e.message || String(e);
        adventureLibraryEntries = [];
    } finally {
        adventureLibraryLoading = false;
        render(container);
    }
}

async function handleAdventureInstall(id, btn) {
    if (!isGMForLibrary()) {
        showToast(i18nText("feature.settings.onlyTheGMCanInstallAdventureModules", null, "Only the GM can install adventure modules."), 'error');
        return;
    }
    if (btn) { btn.disabled = true; btn.textContent = i18nText("feature.settings.installing", null, "⏳ Installing…"); }
    try {
        const installed = await loadAdventureFromFile(id);
        if (installed) {
            showToast(i18nText("feature.settings.installedValueIntoYourAdventureLibrary", { value0: installed.title }, "📚 Installed \"{{value0}}\" into your adventure library."), 'success');
        } else {
            showToast(i18nText("feature.settings.failedToInstallValueCheckTheConsole", { value0: id }, "Failed to install \"{{value0}}\" — check the console for details."), 'error');
        }
    } catch (e) {
        showToast(i18nText("feature.settings.failedToInstallValueValue", { value0: id, value1: e.message || e }, "Failed to install \"{{value0}}\": {{value1}}"), 'error');
    }
    render(container);
}

// ============================================================
// LICENSE & COPYRIGHT NOTICE
// ============================================================

const LICENSE_TEXT = `
╔══════════════════════════════════════════════════════════════╗
║                                                              ║
║                     FATE'S EDGE                              ║
║                                                              ║
║                      COPYRIGHT NOTICE                        ║
║                                                              ║
╠══════════════════════════════════════════════════════════════╣
║                                                              ║
║  Fate's Edge is © Nicholas A. Gasper. Used with permission, All rights reserved.   ║
║                                                              ║
║  ── Dual License ──                                          ║
║                                                              ║
║  The System Reference Document (SRD) and Essentials guide    ║
║  are licensed under the Creative Commons Attribution-        ║
║  NonCommercial-ShareAlike 4.0 International License          ║
║  (CC BY-NC-SA 4.0).                                          ║
║                                                              ║
║  ═════════════════════════════════════════════════════════   ║
║                                                              ║
║  ALL OTHER CONTENT IS ALL RIGHTS RESERVED, including but    ║
║  not limited to:                                             ║
║                                                              ║
║    • Setting lore (Acasia, Aeler, Vhasia, the Curse, etc.)  ║
║    • Original characters, NPCs, and named figures           ║
║    • Faction descriptions and campaign-specific content     ║
║    • Proprietary magic systems (Runekeeper, Invoker,        ║
║      Cantor, Summoner, etc.)                                ║
║    • Artwork, maps, and graphical elements                  ║
║    • Original prose, framing devices, and narrative text    ║
║    • The Deck of Consequences and Crown Spread systems      ║
║    • The Travel Framework and regional generators          ║
║    • Any content not explicitly marked as SRD              ║
║                                                              ║
║  ── Code License ──                                          ║
║                                                              ║
║  The source code for this toolkit is licensed under the     ║
║  MIT License. See the LICENSE file in the repository.       ║
║                                                              ║
║  ── Permissions ──                                           ║
║                                                              ║
║  For permissions regarding Copyright, contact:    ║
║  support@fates-edge.com                                     ║
║                                                              ║
║                                                              ║
║  "The coin that never spends is the one you don't           ║
║   remember taking."                                         ║
║          — Serafine of the Velvet Touch                     ║
║                                                              ║
╚══════════════════════════════════════════════════════════════╝
`;

const LICENSE_SUMMARY = `
FATE'S EDGE — LICENSE SUMMARY
=============================

📜 Fate's Edge is © Nicholas A. Gasper. Used with permission, All rights reserved.

📖 The SRD and Essentials guide are licensed under 
   CC BY-NC-SA 4.0 (Creative Commons Attribution-NonCommercial-ShareAlike 4.0)

🔒 ALL OTHER CONTENT is All Rights Reserved:
   • Setting lore, original characters, factions
   • Proprietary magic systems (Runekeeper, Invoker, Cantor, etc.)
   • Artwork, maps, graphical elements
   • Original prose, narrative text
   • Deck of Consequences, Crown Spread, Travel Framework
   • Any content not explicitly marked as SRD

💻 The toolkit source code is MIT Licensed.

📧 For permissions: support@fates-edge.com

"The coin that never spends is the one you don't remember taking."
— Serafine of the Velvet Touch
`;

// ============================================================
// DEFAULT CONFIGURATION
// ============================================================

// Overridable at BUILD time via Vite env vars (VITE_WS_URL / VITE_WS_ROOM /
// VITE_SERVER_URL) -- e.g. docker-compose.full.yml's demo build bakes in
// ws://localhost:<port> + room DEMO here so a locally-built demo image talks
// to its own local server out of the box, instead of everyone's first run
// silently connecting elsewhere. The combined Docker stack uses the browser's
// hostname and its configured game port. Saved Settings still override these
// shared defaults, used by both the form and the initial connection.
const {wsUrl: DEFAULT_WS_URL, room: DEFAULT_WS_ROOM, serverUrl: DEFAULT_SERVER_URL} = getConnectionDefaults();

// ============================================================
// RENDER
// ============================================================

export function render(el) {
    container = el;
    const state = getAppState();
    const archives = getArchives();
    const settings = state.settings || {};
    
    const serverUrl = localStorage.getItem('fates-edge-server-url') || DEFAULT_SERVER_URL;
    const userEmail = localStorage.getItem('fates-edge-user-email') || '';
    const userName = localStorage.getItem('fates-edge-client-name') || '';
    const showAvatars = localStorage.getItem('fates-edge-show-avatars') !== 'false';
    const useGravatars = localStorage.getItem('fates-edge-use-gravatars') !== 'false';
    const accountUsername = localStorage.getItem('fates-edge-auth-username') || '';
    
    const wsConnected = isWSConnected ? isWSConnected() : false;
    const wsStatus = getWSStatus ? getWSStatus() : 'disconnected';
    
    const installedPacks = getInstalledPacks();
    const packDocuments = getDocuments();
    const installedAdventureIds = new Set((state.adventures || []).map(a => a.id));

    container.innerHTML = `
        <div class="settings-layout">
            <style>
                /* ─── Settings Panel Header Fix ───────────────────────────── */
                .settings-header {
                    background: var(--bg2);
                    padding: 1rem 1.2rem;
                    border-radius: var(--radius);
                    border: 1px solid var(--border);
                    margin-bottom: 1rem;
                }
                .settings-header .page-title {
                    margin: 0;
                    color: var(--gold);
                }
                .settings-header .page-sub {
                    margin: 0.1rem 0 0;
                    color: var(--text3);
                    font-size: 0.9rem;
                }
                /* ─── Tours panel ─────────────────────────────────────────── */
                .settings-tours .flex {
                    gap: 0.5rem;
                    flex-wrap: wrap;
                }
                /* ─── Stats bar ───────────────────────────────────────────── */
                .settings-stats {
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
                    gap: 0.5rem;
                    margin-bottom: 1rem;
                }
                .stat-item {
                    background: var(--bg2);
                    padding: 0.5rem 0.8rem;
                    border-radius: var(--radius);
                    border: 1px solid var(--border);
                    text-align: center;
                }
                .stat-label {
                    font-size: 0.65rem;
                    color: var(--text3);
                    text-transform: uppercase;
                    letter-spacing: 0.05em;
                    display: block;
                }
                .stat-value {
                    font-size: 1.1rem;
                    font-weight: 700;
                    color: var(--text);
                }
                .stat-value.enabled { color: var(--green); }
                .stat-value.disabled { color: var(--text3); }
                /* ─── Sync status ──────────────────────────────────────────── */
                .sync-status {
                    padding: 0.3rem 0.6rem;
                    border-radius: var(--radius);
                    margin-top: 0.5rem;
                    font-size: 0.9rem;
                }
                .sync-status.connected {
                    background: rgba(76, 175, 80, 0.12);
                    color: var(--green);
                    border: 1px solid var(--green);
                }
                .sync-status.disconnected {
                    background: rgba(244, 67, 54, 0.08);
                    color: var(--red);
                    border: 1px solid var(--red);
                }
                .sync-status.connecting {
                    background: rgba(255, 193, 7, 0.12);
                    color: var(--gold);
                    border: 1px solid var(--gold);
                }
                .sync-status.error {
                    background: rgba(244, 67, 54, 0.12);
                    color: var(--red);
                    border: 1px solid var(--red);
                }
                .status-badge {
                    display: inline-block;
                    padding: 0.1rem 0.6rem;
                    border-radius: 12px;
                    font-size: 0.75rem;
                    font-weight: 600;
                }
                .status-badge.connected {
                    background: rgba(76, 175, 80, 0.15);
                    color: var(--green);
                }
                .status-badge.disconnected {
                    background: rgba(244, 67, 54, 0.1);
                    color: var(--red);
                }
                /* ─── Avatar preview ───────────────────────────────────────── */
                .avatar-preview-container {
                    display: flex;
                    align-items: center;
                    gap: 0.8rem;
                    padding: 0.3rem 0.6rem;
                    background: var(--bg3);
                    border-radius: var(--radius);
                    margin: 0.3rem 0;
                }
                .avatar-preview-container img {
                    border-radius: 50%;
                    border: 2px solid var(--border);
                    width: 48px;
                    height: 48px;
                    object-fit: cover;
                }
                .avatar-name {
                    font-weight: 600;
                    color: var(--text);
                }
                .avatar-email {
                    font-size: 0.8rem;
                    color: var(--text3);
                }
                /* ─── Presence list ────────────────────────────────────────── */
                .presence-list {
                    max-height: 120px;
                    overflow-y: auto;
                    padding: 0.2rem 0.4rem;
                    background: var(--bg3);
                    border-radius: var(--radius);
                }
                .presence-item {
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                    padding: 0.2rem 0.3rem;
                    border-bottom: 1px solid var(--border);
                }
                .presence-item:last-child { border-bottom: none; }
                .presence-item .avatar {
                    width: 28px;
                    height: 28px;
                    border-radius: 50%;
                    object-fit: cover;
                }
                .presence-item .name { flex: 1; font-weight: 500; font-size: 0.85rem; }
                .presence-item .role { font-size: 0.65rem; color: var(--text3); }
                .presence-item .status-dot {
                    width: 8px;
                    height: 8px;
                    border-radius: 50%;
                    display: inline-block;
                }
                .presence-item .status-dot.online { background: var(--green); }
                .presence-item .status-dot.away { background: var(--gold); }
                /* ─── Password status ──────────────────────────────────────── */
                .password-status-badge {
                    font-size: 0.7rem;
                    padding: 0.1rem 0.6rem;
                    border-radius: 12px;
                    font-weight: 600;
                }
                .password-status-badge.enabled {
                    background: rgba(76, 175, 80, 0.15);
                    color: var(--green);
                }
                .password-status-badge.disabled {
                    background: rgba(244, 67, 54, 0.1);
                    color: var(--text3);
                }
                .password-settings-row {
                    display: grid;
                    grid-template-columns: 1fr 1fr 1fr;
                    gap: 0.5rem;
                    margin-bottom: 0.5rem;
                }
                @media (max-width: 700px) {
                    .password-settings-row {
                        grid-template-columns: 1fr;
                    }
                }
                /* ─── Session archives ────────────────────────────────────── */
                .session-archive-item {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    padding: 0.3rem 0.5rem;
                    border-bottom: 1px solid var(--border);
                }
                .session-archive-item:last-child { border-bottom: none; }
                .session-archive-item .name { font-weight: 500; }
                .session-archive-item .meta { font-size: 0.7rem; color: var(--text3); }
                /* ─── Pack list ───────────────────────────────────────────── */
                .pack-item {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    padding: 0.3rem 0.5rem;
                    border-bottom: 1px solid var(--border);
                }
                .pack-item:last-child { border-bottom: none; }
                .pack-item .pack-name { font-weight: 500; }
                .pack-item .pack-version { font-size: 0.65rem; color: var(--text2); background: var(--bg3); padding: 0.05rem 0.4rem; border-radius: 8px; }
                .pack-item .pack-type { font-size: 0.6rem; color: var(--text3); text-transform: uppercase; }
                .pack-item .pack-meta { font-size: 0.7rem; color: var(--text3); }
                .pack-document-item {
                    display: inline-block;
                    padding: 0.1rem 0.5rem;
                    margin: 0.1rem;
                    background: var(--bg3);
                    border-radius: 12px;
                    font-size: 0.75rem;
                }
                .pack-document-item .doc-title { color: var(--text); }
                .pack-document-item .doc-category { color: var(--text3); margin-inline-start: 0.3rem; font-size: 0.65rem; }
                .campaign-feedback {
                    padding: 0.3rem 0.6rem;
                    border-radius: var(--radius);
                    font-size: 0.85rem;
                    min-height: 1.5rem;
                }
                .campaign-feedback.success { color: var(--green); background: rgba(76,175,80,0.08); border: 1px solid var(--green); }
                .campaign-feedback.error { color: var(--red); background: rgba(244,67,54,0.08); border: 1px solid var(--red); }
                .license-box {
                    background: var(--bg3);
                    padding: 0.8rem 1rem;
                    border-radius: var(--radius);
                    font-size: 0.8rem;
                    color: var(--text2);
                    border: 1px solid var(--border);
                }
                .license-box p { margin: 0.3rem 0; }
                .bundled-packs-hint {
                    background: var(--bg3);
                    padding: 0.7rem 0.9rem;
                    border-radius: var(--radius);
                    border: 1px solid var(--border);
                    border-inline-start: 3px solid var(--gold);
                }
                .bundled-packs-hint code {
                    background: var(--bg4);
                    padding: 0.05rem 0.3rem;
                    border-radius: 4px;
                    font-size: 0.75rem;
                    color: var(--text2);
                    word-break: break-all;
                }
                .theme-btn.active { border-color: var(--gold); background: var(--bg4); }
                .theme-status-badge {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.35rem;
                    padding: 0.3rem 0.6rem;
                    border-radius: var(--radius);
                    background: var(--bg3);
                    border: 1px solid var(--border);
                    font-size: 0.85rem;
                }
                .theme-status-badge .dot {
                    width: 8px;
                    height: 8px;
                    border-radius: 50%;
                    background: var(--green);
                    display: inline-block;
                }
                .theme-status-badge .source-tag {
                    font-size: 0.65rem;
                    color: var(--text3);
                    text-transform: uppercase;
                    letter-spacing: 0.03em;
                    background: var(--bg4);
                    padding: 0.05rem 0.4rem;
                    border-radius: 8px;
                    margin-inline-start: 0.2rem;
                }
            </style>

            <header class="settings-header">
                <h1 class="page-title" data-i18n="feature.settings.settings">⚙️ Settings</h1>
                <p class="page-sub" data-i18n="feature.settings.manageYourDataBackupsAndPreferences">Manage your data, backups, and preferences.</p>
            </header>

            <!-- ============================================================
                 QUICK STATS BAR
                 ============================================================ -->
            <div class="settings-stats">
                <div class="stat-item"><span class="stat-label" data-i18n="feature.settings.storage">💾 Storage</span><span class="stat-value">Local</span></div>
                <div class="stat-item"><span class="stat-label" data-i18n="feature.settings.archives">📦 Archives</span><span class="stat-value">${archives.length}</span></div>
                <div class="stat-item"><span class="stat-label" data-i18n="feature.settings.packs">📚 Packs</span><span class="stat-value">${installedPacks.length}</span></div>
                <div class="stat-item"><span class="stat-label" data-i18n="feature.settings.password_1gy4a">🔐 Password</span><span class="stat-value ${state.passwordHash ? 'enabled' : 'disabled'}">${state.passwordHash ? '✅ Set' : '❌ Not set'}</span></div>
            </div>
            
            <!-- ============================================================
                 PACK MANAGEMENT
                 ============================================================ -->
            <div class="panel settings-panel" id="pack-management-panel">
                <div class="panel-header">
                    <h3 data-i18n="feature.settings.packManagement">📦 Pack Management</h3>
                    <span class="badge pack-count">${escHtml(translate("feature.settings.valueInstalled", { value0: installedPacks.length }))}</span>
                </div>
                <p class="text-muted small" data-i18n="feature.settings.installCustomPacksToExtendTheToolkit">Install custom packs to extend the toolkit with new modules, documents, and data.</p>

                <div class="bundled-packs-hint mt-1">
                    <strong style="color:var(--gold);">📚 What a pack contains</strong>
                    <p class="text-sm" style="margin:0.3rem 0;">A pack is a single <code>.zip</code> that can carry a full reskin — colors, borders, glow and vignette treatment — alongside the content it belongs to: factions, regions, adversaries, and quick-reference documents. Several expansions ship one, so installing the pack themes the whole toolkit to match the book you are running.</p>
                    <p class="text-xs text-muted" style="margin:0;">Drop a <code>.zip</code> below to install it. A pack that carries a theme adds it to Theme &amp; Appearance further down this page; everything else it brings shows up in the library it belongs to.</p>
                </div>

                <div class="form-row">
                    <div class="field" style="flex:3;">
                        <label data-i18n="feature.settings.installPack">Install Pack</label>
                        <input type="file" id="pack-file-input" accept=".zip" />
                        <div class="field-hint" data-i18n="feature.settings.selectAZipPackFileToInstall">Select a .zip pack file to install</div>
                    </div>
                </div>
                
                <div class="flex">
                    <button class="btn btn-gold" id="pack-install-btn" data-i18n="feature.settings.installPack_1eguc">📦 Install Pack</button>
                    <button class="btn btn-sm btn-utility" id="pack-refresh-btn" data-i18n="feature.settings.refresh">↻ Refresh</button>
                </div>
                
                <div id="pack-install-feedback" class="mt-1" style="min-height:1.5rem;"></div>
                
                <div class="mt-1">
                    <h4 style="margin:0.5rem 0 0.2rem;font-size:0.95rem;" data-i18n="feature.settings.installedPacks">📋 Installed Packs</h4>
                    <div id="pack-list" class="pack-list">
                        ${installedPacks.length === 0 ? '<div class="text-muted small">No packs installed.</div>' : ''}
                        ${installedPacks.map(pack => `
                            <div class="pack-item">
                                <div class="pack-info">
                                    <span class="pack-name">${escHtml(pack.name)}</span>
                                    <span class="pack-version">v${escHtml(pack.version)}</span>
                                    <span class="pack-type">${escHtml(pack.type)}</span>
                                    ${pack.theme ? `<span class="pack-type" title="This pack registers a theme: ${escHtml(pack.theme.label)}">🎨 theme</span>` : ''}
                                    <span class="pack-meta">${pack.author ? `by ${escHtml(pack.author)}` : ''} · ${new Date(pack.installed).toLocaleDateString()}</span>
                                </div>
                                <div class="flex">
                                    <button class="btn btn-xs btn-danger uninstall-pack-btn" data-id="${escHtml(pack.id)}">🗑️ Uninstall</button>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
                
                <div class="mt-1">
                    <h4 style="margin:0.5rem 0 0.2rem;font-size:0.95rem;" data-i18n="feature.settings.packDocuments">📄 Pack Documents</h4>
                    <div id="pack-documents-list">
                        ${packDocuments.length === 0 ? '<div class="text-muted small">No documents loaded from packs.</div>' : ''}
                        ${packDocuments.map(doc => `
                            <div class="pack-document-item">
                                <span class="doc-title">${escHtml(doc.title)}</span>
                                <span class="doc-category">${escHtml(doc.category || 'general')}</span>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>

            <!-- ============================================================
                 ADVENTURE MODULE LIBRARY (one-click install)
                 ============================================================ -->
            <div class="panel settings-panel" id="adventure-library-panel">
                <div class="panel-header">
                    <h3 data-i18n="feature.settings.adventureModuleLibrary">🗺️ Adventure Module Library</h3>
                    <span class="badge">${escHtml(translate("feature.settings.valueInstalled", { value0: installedAdventureIds.size }))}</span>
                </div>
                <p class="text-muted small">Browse adventure modules bundled in the local <code>${ADVENTURE_LIBRARY_PATH}</code> folder and install them into your library in one click — no manual JSON placement or modal needed.</p>

                <div class="flex">
                    <button class="btn btn-gold" id="adventure-library-browse-btn">📚 ${adventureLibraryEntries === null ? 'Browse Library' : 'Refresh List'}</button>
                </div>

                ${adventureLibraryError ? `<div class="mt-1" style="color:var(--red);">⚠️ ${escHtml(adventureLibraryError)}</div>` : ''}

                <div class="mt-1" id="adventure-library-list">
                    ${adventureLibraryLoading ? '<div class="text-muted small">⏳ Loading module list…</div>' : ''}
                    ${!adventureLibraryLoading && adventureLibraryEntries === null ? '<div class="text-muted small">Click "Browse Library" to see available modules.</div>' : ''}
                    ${!adventureLibraryLoading && adventureLibraryEntries !== null && adventureLibraryEntries.length === 0 && !adventureLibraryError ? '<div class="text-muted small">No modules found.</div>' : ''}
                    ${!adventureLibraryLoading && adventureLibraryEntries ? adventureLibraryEntries.map(entry => {
                        const already = installedAdventureIds.has(entry.id);
                        return `
                            <div class="pack-item" style="align-items:flex-start;">
                                <div class="pack-info" style="flex:1;">
                                    <span class="pack-name">${escHtml(entry.title)}</span>
                                    ${entry.tier ? `<span class="pack-type">Tier ${escHtml(entry.tier)}</span>` : ''}
                                    ${entry.sessions ? `<span class="pack-type">${escHtml(entry.sessions)} sessions</span>` : ''}
                                    <div class="pack-meta">${entry.author ? `by ${escHtml(entry.author)}` : ''}</div>
                                    <div class="text-sm text-muted" style="margin-top:0.2rem;max-width:520px;">${escHtml(entry.description)}</div>
                                </div>
                                <div class="flex" style="flex-shrink:0;">
                                    <button class="btn btn-xs ${already ? 'btn-secondary' : 'btn-gold'} adventure-install-btn" data-id="${escHtml(entry.id)}" ${already ? 'disabled' : ''}>
                                        ${already ? '✅ Installed' : '⬇️ Install'}
                                    </button>
                                </div>
                            </div>
                        `;
                    }).join('') : ''}
                </div>
            </div>

            <!-- ============================================================
                 WEBSOCKET SETTINGS
                 ============================================================ -->
            <div class="panel settings-panel">
                <div class="panel-header">
                    <h3 data-i18n="feature.settings.websocketConnection">🔗 WebSocket Connection</h3>
                    <span class="badge ${wsConnected ? 'connected' : 'disconnected'}">${wsConnected ? '🟢 Connected' : '🔴 Disconnected'}</span>
                    <a class="btn btn-sm btn-ghost" href="#system-status" title="See which connections and services are working" data-i18n-attr="title:feature.settings.openSystemStatusTitle" data-i18n="feature.settings.openSystemStatus">🩺 System status →</a>
                </div>
                <p class="text-muted small">Configure the WebSocket server for real-time VTT features. Default: <strong>${DEFAULT_WS_URL}</strong></p>
                
                <div class="form-row">
                    <div class="field" style="flex:3;">
                        <label data-i18n="feature.settings.websocketServerURL">WebSocket Server URL</label>
                        <input type="text" id="settings-ws-url" 
                               value="${escHtml(settings.wsUrl || DEFAULT_WS_URL)}" 
                               placeholder="${DEFAULT_WS_URL}" />
                        <div class="field-hint" data-i18n="feature.settings.theWebSocketServerURLForVTTSynchronization">The WebSocket server URL for VTT synchronization</div>
                    </div>
                    <div class="field" style="flex:1;">
                        <label data-i18n="feature.settings.roomName">Room Name</label>
                        <input type="text" id="settings-ws-room" 
                               value="${escHtml(settings.wsRoom || DEFAULT_WS_ROOM)}" 
                               placeholder="${DEFAULT_WS_ROOM}" />
                        <div class="field-hint" data-i18n="feature.settings.roomToJoinForMultiplayer">Room to join for multiplayer</div>
                    </div>
                </div>
                
                <div class="form-row">
                    <div class="field" style="flex:0 0 auto;">
                        <label class="inline-check">
                            <input type="checkbox" id="settings-ws-enabled"
                                   ${settings.wsEnabled !== false ? 'checked' : ''} />
                            Enable WebSocket
                        </label>
                        <!-- NEW: real local-only mode. Unchecking this is the
                             same "no connection attempts, no reconnect loop"
                             toggle as the "Work fully offline" button on the
                             VTT local view (core/websocket.js's
                             isLocalOnlyMode()/setLocalOnlyMode()) -- spelled
                             out here since "Enable WebSocket" alone doesn't
                             make that clear from Settings. -->
                        <div class="field-hint" data-i18n="feature.settings.uncheckingThisFullyDisablesAutoConnectAnd">Unchecking this fully disables auto-connect and background reconnect attempts &mdash; use it to work offline with no connection noise.</div>
                    </div>
                    <div class="field" style="flex:0 0 auto;">
                        <label class="inline-check">
                            <input type="checkbox" id="settings-ws-reconnect" 
                                   ${settings.wsReconnect !== false ? 'checked' : ''} />
                            Auto-reconnect
                        </label>
                    </div>
                    <div class="field" style="flex:0 0 120px;">
                        <label data-i18n="feature.settings.reconnectInterval">Reconnect Interval</label>
                        <input type="number" id="settings-ws-interval" 
                               value="${settings.wsReconnectInterval || 3000}" 
                               min="1000" max="10000" step="500" />
                        <div class="field-hint" data-i18n="feature.settings.msBetweenReconnectAttempts">ms between reconnect attempts</div>
                    </div>
                </div>
                
                <div class="flex">
                    <button class="btn btn-sm btn-secondary" id="settings-ws-test" data-i18n="feature.settings.testConnection">🔍 Test Connection</button>
                    <button class="btn btn-sm btn-gold" id="settings-ws-connect" data-i18n="feature.settings.connect">🔗 Connect</button>
                    <button class="btn btn-sm btn-secondary" id="settings-ws-disconnect" data-i18n="feature.settings.disconnect">🔌 Disconnect</button>
                    <span id="settings-ws-status" class="status-badge ${wsConnected ? 'connected' : 'disconnected'}">
                        ${wsConnected ? '🟢 Connected' : '🔴 Disconnected'}
                    </span>
                </div>
                
                <div id="settings-ws-result" class="mt-1" style="display:none;"></div>
            </div>
            
            <!-- ============================================================
                 ACCOUNT (optional)
                 ============================================================ -->
            <div class="panel settings-panel" id="account-panel">
                <div class="panel-header">
                    <h3>🔐 Account <span class="text-muted small" data-i18n="feature.settings.optional">(optional)</span></h3>
                    <span id="account-status-badge" class="badge ${accountUsername ? '' : 'disconnected'}">${accountUsername ? `✅ ${escHtml(accountUsername)}` : '🔴 Not logged in'}</span>
                </div>
                <p class="text-muted small">
                    Completely optional. Without an account, joining a campaign works exactly as before --
                    you'll just need the room password every time. With an account, a GM can let you back into
                    a password-protected room without re-entering it, and bans against your account stick even
                    across reconnects. Accounts require the server you're connecting to have database storage
                    configured -- ask your GM/host if registration fails.
                </p>
                ${accountUsername ? `
                <div class="flex">
                    <button class="btn btn-sm btn-danger" id="account-logout-btn">🚪 Log Out (${escHtml(accountUsername)})</button>
                </div>
                ` : `
                <div class="form-row">
                    <div class="field">
                        <label data-i18n="feature.settings.username">Username</label>
                        <input type="text" id="account-username" placeholder="3-32 chars, letters/numbers/_/-" / data-i18n-attr="placeholder:feature.settings.332CharsLettersNumbers">
                    </div>
                    <div class="field">
                        <label data-i18n="feature.settings.password">Password</label>
                        <input type="password" id="account-password" placeholder="8+ characters" / data-i18n-attr="placeholder:feature.settings.8Characters">
                    </div>
                </div>
                <div class="flex">
                    <button class="btn btn-sm btn-gold" id="account-login-btn" data-i18n="feature.settings.logIn">🔑 Log In</button>
                    <button class="btn btn-sm btn-secondary" id="account-register-btn" data-i18n="feature.settings.register">✨ Register</button>
                </div>
                <div id="account-result" class="mt-1" style="display:none;"></div>
                `}
            </div>

            <!-- ============================================================
                 LIVE CAMPAIGN (Sync)
                 ============================================================ -->
            <div class="panel settings-panel" id="sync-panel">
                <div class="panel-header">
                    <h3 data-i18n="feature.settings.liveCampaign">🌐 Live Campaign</h3>
                    <span id="sync-status-badge" class="badge disconnected" data-i18n="feature.settings.disconnected">🔴 Disconnected</span>
                </div>
                <p class="text-muted small">Connect to a campaign server for real-time collaboration with your group. Default: <strong>${DEFAULT_SERVER_URL}</strong></p>
                
                <!-- User Profile Settings -->
                <div class="form-row" style="margin-bottom:0.6rem;">
                    <div class="field">
                        <label data-i18n="feature.settings.yourName">Your Name</label>
                        <input type="text" id="sync-user-name" placeholder="Your display name" value="${escHtml(userName)}" />
                    </div>
                    <div class="field">
                        <label>Your Email <span class="text-muted small" data-i18n="feature.settings.forGravatar">(for Gravatar)</span></label>
                        <input type="email" id="sync-user-email" placeholder="your@email.com" value="${escHtml(userEmail)}" />
                    </div>
                    <div class="field" style="flex:0 0 auto;align-self:end;">
                        <button class="btn btn-sm btn-primary" id="sync-save-profile-btn" data-i18n="feature.settings.saveProfile">💾 Save Profile</button>
                    </div>
                </div>

                <div class="field" style="flex:0 0 120px;">
                    <label data-i18n="feature.settings.role">Role</label>
                    <select id="sync-user-role" style="height: 38px;">
                        <option value="player" ${localStorage.getItem('fates-edge-client-role') === 'player' ? 'selected' : ''}>👤 Player</option>
                        <option value="gm" ${localStorage.getItem('fates-edge-client-role') === 'gm' ? 'selected' : ''}>🎯 GM</option>
                        <option value="spectator" ${localStorage.getItem('fates-edge-client-role') === 'spectator' ? 'selected' : ''}>👁️ Spectator</option>
                    </select>
                    <p class="text-muted small" style="font-size:0.7rem;margin:0.2rem 0 0;" data-i18n="feature.settings.coGMIsnTSelfSelectableHere">Co-GM isn't self-selectable here — it's granted by the room's GM after you join.</p>
                </div>
 
                <!-- Avatar Preview -->
                <div class="avatar-preview-container">
                    <img id="avatar-preview" src="${getUserAvatar(userEmail, userName, 48)}" 
                         alt="Your avatar" />
                    <div>
                        <div class="avatar-name" id="avatar-preview-name">${escHtml(userName || 'You')}</div>
                        <div class="avatar-email" id="avatar-preview-email">${escHtml(userEmail || 'No email set')}</div>
                    </div>
                </div>
                
                <!-- Avatar Settings -->
                <div class="flex mt-1" style="margin-bottom:0.6rem;padding:0.3rem 0.6rem;background:var(--bg3);border-radius:var(--radius);flex-wrap:wrap;">
                    <label class="inline-check">
                        <input type="checkbox" id="sync-show-avatars" ${showAvatars ? 'checked' : ''} />
                        Show avatars in presence list
                    </label>
                    <label class="inline-check">
                        <input type="checkbox" id="sync-use-gravatars" ${useGravatars ? 'checked' : ''} />
                        Use Gravatar (fallback to initials)
                    </label>
                </div>
                
                <details class="panel" id="managed-room-panel">
                    <summary data-i18n="feature.settings.managedRoom">Managed room</summary>
                    <p>In your manager dashboard, open a room and choose <strong>Get connection</strong>. Paste it here to enter with your assigned role.</p>
                    <label for="managed-room-credential" data-i18n="feature.settings.roomConnection">Room connection</label>
                    <textarea id="managed-room-credential" rows="3" autocomplete="off" spellcheck="false" maxlength="18000" placeholder="Paste the connection copied from your manager" data-i18n-attr="placeholder:feature.settings.pasteTheConnectionCopiedFromYourManager"></textarea>
                    <p class="text-muted small">Kept only for this connection. After ten minutes, get a fresh connection from the manager. Never paste your account password or an integration API key.</p>
                    <button class="btn btn-primary" id="managed-room-connect" data-i18n="feature.settings.enterManagedRoom">Enter managed room</button>
                    <button class="btn btn-secondary" id="managed-room-disconnect" data-i18n="feature.settings.leaveManagedRoom">Leave managed room</button>
                    <p id="managed-room-status" role="status" aria-live="polite"></p>
                </details>

                <!-- Connection Settings -->
                <div class="form-row">
                    <div class="field large">
                        <label data-i18n="feature.settings.serverURL">Server URL</label>
                        <input type="text" id="sync-server-url" placeholder="${DEFAULT_SERVER_URL}" value="${escHtml(serverUrl)}" />
                    </div>
                    <div class="field">
                        <label data-i18n="feature.settings.campaignCode">Campaign Code</label>
                        <input type="text" id="sync-campaign-code" placeholder="AC12" maxlength="6" style="text-transform:uppercase;" / data-i18n-attr="placeholder:feature.settings.ac12">
                    </div>
                    <div class="field">
                        <label data-i18n="feature.settings.password">Password</label>
                        <input type="password" id="sync-password" placeholder="Campaign password" / data-i18n-attr="placeholder:feature.settings.campaignPassword">
                    </div>
                </div>
                
                <div class="flex">
                    <button class="btn btn-gold" id="sync-connect-btn" data-i18n="feature.settings.connect">🔗 Connect</button>
                    <button class="btn btn-danger" id="sync-disconnect-btn" style="display:none;" data-i18n="feature.settings.disconnect_y1yd4">⛔ Disconnect</button>
                    <button class="btn btn-sm btn-utility" id="sync-refresh-btn" data-i18n="feature.settings.refresh">↻ Refresh</button>
                </div>
                
                <div id="sync-status" class="sync-status disconnected">
                    🔴 Disconnected
                </div>
                
                <div class="mt-1">
                    <h4 style="margin:0.5rem 0 0.2rem;font-size:0.95rem;" data-i18n="feature.settings.onlinePlayers">👥 Online Players</h4>
                    <div id="settings-presence-list" class="presence-list text-muted small">
                        No other users online
                    </div>
                </div>
            </div>
            
            <!-- ============================================================
                 CAMPAIGN SHARING (HTTP)
                 ============================================================ -->
            <div class="panel settings-panel">
                <div class="panel-header">
                    <h3 data-i18n="feature.settings.campaignSharingHTTP">📦 Campaign Sharing (HTTP)</h3>
                </div>
                <p class="text-muted small">Upload your current toolkit state to a campaign server, then share the generated code with your group. They can load it with the same code. Default: <strong>${DEFAULT_SERVER_URL}</strong></p>
                <div class="form-row">
                    <div class="field large"><label data-i18n="feature.settings.serverURL">Server URL</label><input type="text" id="campaign-server-url" placeholder="${DEFAULT_SERVER_URL}" value="${escHtml(serverUrl)}" /></div>
                    <div class="field" style="flex:0 0 120px;"><label data-i18n="feature.settings.campaignCode">Campaign Code</label><input type="text" id="campaign-code" placeholder="AC12" maxlength="6" style="text-transform:uppercase;" / data-i18n-attr="placeholder:feature.settings.ac12"></div>
                </div>
                <div class="flex">
                    <button class="btn btn-gold" id="campaign-upload-btn" data-i18n="feature.settings.uploadCurrentState">⬆ Upload Current State</button>
                    <button class="btn btn-primary" id="campaign-load-btn" data-i18n="feature.settings.loadState">⬇ Load State</button>
                    <button class="btn btn-danger" id="campaign-delete-btn" data-i18n="feature.settings.deleteCampaign">🗑️ Delete Campaign</button>
                </div>
                <div id="campaign-feedback" class="campaign-feedback mt-1"></div>
            </div>
            
            <!-- ============================================================
                 PREFERENCES – TOURS & ONBOARDING (NEW)
                 ============================================================ -->
            <div class="panel settings-panel settings-tours">
                <div class="panel-header">
                    <h3 data-i18n="feature.settings.toursOnboarding">🎭 Tours & Onboarding</h3>
                </div>
                <p class="text-muted small" data-i18n="feature.settings.reOpenTheIntroductoryToursIfYou">Re‑open the introductory tours if you dismissed them earlier.</p>
                <div class="flex">
                    <button class="btn btn-sm btn-gold" id="settings-show-product-tour" data-i18n="feature.settings.takeTheProductTour">Take the Product Tour</button>
                    <button class="btn btn-sm btn-secondary" id="settings-show-welcome-tour" data-i18n="feature.settings.showWelcomeCard">Show Welcome Card</button>
                    <button class="btn btn-sm btn-secondary" id="settings-show-magic-tour" data-i18n="feature.settings.showMagicPathsGuide">Show Magic Paths Guide</button>
                </div>
                <div class="text-muted small mt-1" style="font-size:0.7rem;">
                    The product tour visits the table tools. The welcome card appears on Home; the Magic Paths guide appears in Spellcraft.
                </div>
            </div>
            
            <!-- ============================================================
                 PASSWORD PROTECTION
                 ============================================================ -->
            <div class="panel settings-panel" id="password-settings-panel">
                <div class="panel-header">
                    <h3 data-i18n="feature.settings.passwordProtection">🔐 Password Protection</h3>
                    <span id="passwordStatusBadge" class="password-status-badge ${state.passwordHash ? 'enabled' : 'disabled'}">
                        ${state.passwordHash ? '🔒 Enabled' : '🔓 Disabled'}
                    </span>
                </div>
                <p class="text-muted small" data-i18n="feature.settings.requireAPasswordToAccessTheEntire">Require a password to access the entire toolkit. Ideal for sharing with playtesters.</p>
                <div id="passwordSettingsContent">
                    <div class="password-settings-row">
                        <div class="field"><label>Current Password <span class="text-muted small" data-i18n="feature.settings.requiredToChange">(required to change)</span></label><input type="password" id="ps-current-pw" placeholder="Enter current password" autocomplete="current-password" / data-i18n-attr="placeholder:feature.settings.enterCurrentPassword"></div>
                        <div class="field"><label data-i18n="feature.settings.newPassword">New Password</label><input type="password" id="ps-new-pw" placeholder="New password (min 4 chars)" autocomplete="new-password" / data-i18n-attr="placeholder:feature.settings.newPasswordMin4Chars"></div>
                        <div class="field"><label data-i18n="feature.settings.confirm">Confirm</label><input type="password" id="ps-confirm-pw" placeholder="Confirm new password" autocomplete="new-password" / data-i18n-attr="placeholder:feature.settings.confirmNewPassword"></div>
                    </div>
                    <div class="flex">
                        <button class="btn btn-gold" id="ps-save-btn" data-i18n="feature.settings.setChangePassword">🔑 Set / Change Password</button>
                        <button class="btn btn-danger" id="ps-remove-btn" data-i18n="feature.settings.removePassword">🗝️ Remove Password</button>
                    </div>
                    <div id="passwordSettingsFeedback" class="mt-1 small" style="min-height:1.4rem;"></div>
                </div>
            </div>
            
            <!-- ============================================================
                 BASE URL
                 ============================================================ -->
            <div class="panel settings-panel">
                <div class="panel-header">
                    <h3 data-i18n="feature.settings.documentBaseURL">🌐 Document Base URL</h3>
                </div>
                <p class="text-muted small" data-i18n="feature.settings.setTheBaseURLUsedWhenGenerating">Set the base URL used when generating shareable document links. Leave empty to auto-detect from the browser.</p>
                <div class="form-row">
                    <div class="field large"><label data-i18n="feature.settings.baseURL">Base URL</label><input type="text" id="ps-base-url" placeholder="e.g. https://yourdomain.com/fates-edge/" value="${escHtml(state.baseUrl || '')}" /></div>
                    <div class="field" style="flex:0 0 auto;align-self:end;"><button class="btn btn-primary" id="ps-base-url-btn" data-i18n="feature.settings.save">💾 Save</button></div>
                </div>
                <div id="baseUrlFeedback" class="mt-1 small" style="min-height:1.2rem;"></div>
                <div class="text-muted small mt-1">Current document links will use: <span id="currentBaseUrlDisplay" style="color:var(--gold);">${getBaseUrl()}</span></div>
            </div>
            
            <!-- ============================================================
                 SESSION ARCHIVES
                 ============================================================ -->
            <div class="panel settings-panel">
                <div class="panel-header">
                    <h3 data-i18n="feature.settings.sessionArchives">📦 Session Archives</h3>
                    <span class="badge">${archives.length} archives</span>
                </div>
                <div id="session-archives"></div>
                <button class="btn btn-sm btn-primary mt-1" id="settings-new-session" data-i18n="feature.settings.newSessionArchiveCurrent">📦 New Session (archive current)</button>
            </div>

            <!-- ============================================================
                 DATA MANAGEMENT
                 Backup/restore/wipe everything in local storage. The
                 handlers (exportAllData/importAllData/clearAllDataHandler)
                 already existed and were wired in attachEvents(), but this
                 panel was never actually rendered -- restored here.
                 ============================================================ -->
            <div class="panel settings-panel">
                <div class="panel-header">
                    <h3 data-i18n="feature.settings.dataManagement">💾 Data Management</h3>
                </div>
                <p class="text-muted small" data-i18n="feature.settings.backUpEverythingCharactersCampaignStateSettings">Back up everything (characters, campaign state, settings) to a file, restore from a backup, or wipe all local data.</p>
                <div class="flex" style="gap:0.5rem;flex-wrap:wrap;">
                    <button class="btn btn-sm btn-primary" id="settings-export-btn" data-i18n="feature.settings.exportAllData">⬇️ Export All Data</button>
                    <button class="btn btn-sm btn-secondary" id="settings-import-btn" data-i18n="feature.settings.importData">⬆️ Import Data</button>
                    <button class="btn btn-sm btn-secondary" id="settings-paper-import" data-i18n="paperImport.title">Import from Paper</button>
                    <input type="file" id="settings-import-file" accept="application/json" style="display:none;" />
                    <button class="btn btn-sm btn-danger" id="settings-clear-btn" data-i18n="feature.settings.clearAllData">🗑️ Clear All Data</button>
                </div>
            </div>
            
            <!-- ============================================================
                 THEME & APPEARANCE
                 CHANGED: the built-in dark/light/auto buttons used to be the
                 only three that could ever exist here — now the row is
                 rendered from theme-manager's registry, so any theme a pack
                 registers (see core/theme-manager.js's doc comment, and a
                 pack's optional pack.json theme block) shows up right
                 alongside them the moment that pack is installed, no code
                 change needed here. "Auto" is still handled as a meta-option
                 (not a registered theme) exactly as before.
                 ============================================================ -->
            <!-- ============================================================
                 LANGUAGE
                 ============================================================
                 Deliberately placed next to Theme & Appearance: both are
                 "how the interface presents itself" preferences, both are
                 stored locally rather than synced (a shared campaign should
                 not force everyone at the table into one language), and both
                 use the same button-row pattern.

                 Only the INTERFACE is translated. Adventures, wiki entries,
                 patrons and the rest of /data are authored content, not UI
                 strings, and stay in whatever language they were written in
                 — saying so here avoids a support question later.
                 ============================================================ -->
            <div class="panel settings-panel">
                <div class="panel-header">
                    <h3>${escHtml(translate('settings.language.heading', null, '🌐 Language'))}</h3>
                    <span class="badge" id="locale-count-badge">${escHtml(localeCountLabel())}</span>
                </div>
                <p class="text-muted small">${escHtml(translate('settings.language.intro', null, "Choose the language the toolkit's interface is shown in. Game content — adventures, wiki entries, patrons and other data — stays in the language it was written in. Anything not yet translated falls back to English, so nothing goes missing."))}</p>
                <div class="flex" style="gap:0.5rem;flex-wrap:wrap;" id="locale-picker">
                    ${renderLocaleButtons()}
                </div>
                <div id="locale-status-line" class="mt-1">
                    ${renderLocaleStatusLine()}
                </div>
                <p class="text-xs text-muted" style="margin:0.5rem 0 0;">
                    ${escHtml(translate('settings.language.contribute', null, 'Adding a language takes one JSON file — see TRANSLATION.md in the web client.'))}
                    <a href="#" id="locale-dev-toggle" style="color:inherit;text-decoration:underline;cursor:pointer;">${escHtml(devLocalesVisible()
                        ? translate('settings.language.hideDevLocale', null, 'Hide the translation-test locales')
                        : translate('settings.language.showDevLocale', null, 'Show the translation-test locales'))}</a>.
                </p>
            </div>

            <div class="panel settings-panel">
                <div class="panel-header">
                    <h3 data-i18n="feature.settings.themeAppearance">🎨 Theme & Appearance</h3>
                    <span class="badge" id="theme-count-badge">${escHtml(translate("feature.settings.valueInstalled", { value0: getThemes().length }))}</span>
                </div>
                <p class="text-muted small" data-i18n="feature.settings.themeIntro">Pick from any built-in theme, or a theme registered by an installed pack (see Pack Management above). "Auto" follows your system's light/dark preference.</p>
                <div class="flex" style="gap:0.5rem;flex-wrap:wrap;" id="theme-picker">
                    ${renderThemeButtons()}
                </div>
                <div id="theme-status-line" class="mt-1">
                    ${renderThemeStatusLine()}
                </div>
            </div>
            
            <!-- ============================================================
                 LICENSE & COPYRIGHT
                 ============================================================ -->
            <div class="panel settings-panel">
                <div class="panel-header">
                    <h3 data-i18n="feature.settings.licenseCopyright">📜 License & Copyright</h3>
                </div>
                <div class="license-box">
                    <p><strong>Fate's Edge</strong> is © Nicholas A. Gasper. <strong>Used with permission, All rights reserved.</strong></p>
                    <p>The <strong>SRD</strong> and <strong>Essentials</strong> guide are licensed under CC BY-NC-SA 4.0.</p>
                    <p>All other content — setting lore, original characters, proprietary magic systems, artwork, etc. — is <strong>All Rights Reserved</strong>.</p>
                    <p><strong>Code:</strong> MIT License</p>
                    <div class="flex" style="gap:0.5rem;margin-top:0.5rem;">
                        <button class="btn btn-sm btn-secondary" id="settings-license-btn" data-i18n="feature.settings.fullLicense">📜 Full License</button>
                        <button class="btn btn-sm btn-secondary" id="settings-license-summary-btn" data-i18n="feature.settings.summary">📋 Summary</button>
                    </div>
                </div>
            </div>
            
            <!-- ============================================================
                 ABOUT (UPDATED)
                 ============================================================ -->
            <div class="panel settings-panel">
                <div class="panel-header">
                    <h3 data-i18n="feature.settings.aboutFateSEdge">ℹ️ About Fate's Edge</h3>
                </div>
                <div style="display:flex; gap:1rem; align-items:flex-start; margin-bottom:1rem;">
                    <span style="font-size:2.5rem;">🐉</span>
                    <div>
                        <p style="margin:0 0 0.5rem; color:var(--text);">
                            <strong>Fate's Edge</strong> is an open-source, narrative-first Virtual Tabletop. 
                            It runs entirely in your browser; all data stays local.
                        </p>
                        <p style="margin:0; color:var(--text2); font-size:0.9rem;">
                            <strong>Toolkit v4.0</strong> — Modular Edition · WebSocket & Voice Support
                        </p>
                    </div>
                </div>
                <hr style="border-color:var(--border); margin:1rem 0;" />
                <div>
                    <h4 style="margin:0 0 0.5rem; color:var(--gold);">
                        🛠️ Creator: Nicholas A. Gasper 
                        <span style="font-weight:400; color:var(--text2);">(Chronophage)</span>
                    </h4>
                    <p style="margin:0 0 0.5rem; color:var(--text); font-size:0.95rem;">
                        I've been rolling dice since I was twelve — over three decades of tabletop stories.
                        I live in the Twin Cities, Minnesota, and I'm a friendly, if slightly shy, 
                        sysadmin/DevOps consultant with 20+ years in FreeBSD / Linux.
                    </p>
                    <p style="margin:0 0 0.8rem; color:var(--text); font-size:0.95rem;">
                        <em>Fate's Edge</em> is the game I always wanted to run and could never quite find —
                        so I built the system, then built this Virtual Tabletop to run it in, entirely as a
                        first software project. Every layer of it exists because a rule, a tool, or a table
                        actually needed it.
                    </p>
                    <blockquote style="margin:0.8rem 0; padding:0.8rem 1rem; background:rgba(201,168,76,0.05); border-inline-start:3px solid var(--gold); border-radius:4px; font-style:italic; color:var(--text2); font-size:0.9rem;">
                        <p style="margin:0;">
                            “Keep It Stupid — minimal but not fragile. Work from user needs, 
                            set a feature limit, build in layers. I'm not a developer by trade, 
                            but that pattern has served me for decades.”
                        </p>
                    </blockquote>
                    <p style="margin:0.5rem 0 0.8rem; color:var(--text3); font-size:0.85rem;">
                        ☕ Fueled by coffee · 🧠 Neurodivergent & proud · 🌱 Community grows from within and without
                    </p>
                    <p style="margin:0 0 0.6rem; font-size:0.9rem;">
                        📝 I write about the build (and the occasional detour) on the
                        <a href="https://blog.fates-edge.com" target="_blank" rel="noopener" style="color:var(--gold);">dev blog</a>.
                    </p>
                    <p style="margin:0; font-size:0.8rem; color:var(--text3);">
                        <a href="https://github.com/Chronophage-net" target="_blank" rel="noopener" style="color:var(--text3);">GitHub</a>
                        &nbsp;·&nbsp;
                        <a href="https://dev.fates-edge.com" target="_blank" rel="noopener" style="color:var(--text3);">Dev Portal</a>
                    </p>
                </div>
            </div>
            <!-- END ABOUT SECTION -->
        </div>
    `;
    
    renderSessionArchives();
    linkFieldLabels(container);
    attachEvents();
      
    setTimeout(initSyncUI, 100);
    
    try {
        initPackManager();
    } catch (e) {
        // Pack manager may not be available
    }
}

/**
 * Tie each `.field` label to the control beside it. The markup writes bare
 * <label>s, so screen readers announced the selects and inputs unnamed and
 * tapping a label did nothing.
 */
function linkFieldLabels(root) {
    for (const field of root.querySelectorAll('.field')) {
        const label = field.querySelector(':scope > label');
        const control = field.querySelector(':scope > input[id], :scope > select[id], :scope > textarea[id]');
        if (label && control && !label.htmlFor && !label.contains(control)) label.htmlFor = control.id;
    }
}

// ============================================================
// PACK MANAGEMENT FUNCTIONS
// ============================================================

async function handlePackInstall() {
    const fileInput = document.getElementById('pack-file-input');
    const feedback = document.getElementById('pack-install-feedback');
    const installBtn = document.getElementById('pack-install-btn');
    
    if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
        feedback.innerHTML = '<span style="color:var(--red);">❌ Please select a .zip pack file.</span>';
        showToast(i18nText("feature.settings.pleaseSelectAPackFile", null, "Please select a pack file"), 'error');
        return;
    }
    
    const file = fileInput.files[0];
    
    if (!file.name.endsWith('.zip')) {
        feedback.innerHTML = '<span style="color:var(--red);">❌ File must be a .zip archive.</span>';
        showToast(i18nText("feature.settings.invalidPackFormat", null, "Invalid pack format"), 'error');
        return;
    }
    
    feedback.innerHTML = '<span style="color:var(--gold);">⏳ Installing pack...</span>';
    installBtn.disabled = true;
    
    try {
        const result = await installPack(file);
        feedback.innerHTML = `
            <span style="color:var(--green);">✅ Pack "${escHtml(result.name)}" v${escHtml(result.version)} installed successfully!</span>
            <span class="text-muted small"> ${result.modules?.length || 0} modules, ${result.documents?.length || 0} documents</span>
        `;
        showToast(i18nText("feature.settings.packValueInstalled", { value0: result.name }, "Pack \"{{value0}}\" installed!"), 'success');
        fileInput.value = '';
        render(container);
    } catch (err) {
        feedback.innerHTML = `<span style="color:var(--red);">❌ ${escHtml(err.message)}</span>`;
        showToast(i18nText("feature.settings.installFailedValue", { value0: err.message }, "Install failed: {{value0}}"), 'error');
    } finally {
        installBtn.disabled = false;
    }
}

function handlePackUninstall(packId) {
    if (!packId) return;
    try {
        uninstallPack(packId);
        setTimeout(() => render(container), 500);
        showToast(i18nText("feature.settings.packUninstalled", null, "Pack uninstalled"), 'success');
    } catch (e) {
        showToast(i18nText("feature.settings.uninstallFailedValue", { value0: e.message }, "Uninstall failed: {{value0}}"), 'error');
    }
}

function refreshPackList() {
    render(container);
    showToast(i18nText("feature.settings.packListRefreshed", null, "Pack list refreshed"), 'info');
}

// ============================================================
// SYNC UI INITIALIZATION
// ============================================================

function initSyncUI() {
    function updateSyncStatus(status) {
        const statusEl = document.getElementById('sync-status');
        const badgeEl = document.getElementById('sync-status-badge');
        const connectBtn = document.getElementById('sync-connect-btn');
        const disconnectBtn = document.getElementById('sync-disconnect-btn');
        const presenceList = document.getElementById('settings-presence-list');
        const showAvatars = document.getElementById('sync-show-avatars')?.checked !== false;
        
        if (!statusEl || !connectBtn || !disconnectBtn) return;
        
        if (status && status.isConnected) {
            statusEl.textContent = `🟢 Connected to ${status.campaignCode || 'campaign'}`;
            statusEl.className = 'sync-status connected';
            if (badgeEl) {
                badgeEl.textContent = i18nText("feature.settings.connected", null, "🟢 Connected");
                badgeEl.className = 'badge connected';
            }
            connectBtn.style.display = 'none';
            disconnectBtn.style.display = 'inline-block';
            
            if (presenceList) {
                const clients = status.clients || status.onlineClients || [];
                if (clients.length > 0) {
                    presenceList.innerHTML = clients
                        .filter(client => client.id !== status.clientId)
                        .map(client => {
                            const avatarUrl = showAvatars 
                                ? getUserAvatar(client.email || '', client.name || 'User', 32)
                                : '';
                            return `
                                <div class="presence-item">
                                    ${showAvatars ? `<img src="${escHtml(avatarUrl)}" alt="${escHtml(client.name) || 'User'}" class="avatar" loading="lazy" />` : ''}
                                    <span class="name">${escHtml(client.name || 'Anonymous')}</span>
                                    <span class="role">${({ gm: '🎯 GM', 'co-gm': '⚜️ Co-GM', spectator: '👁️ Spectator' })[client.role] || '👤 Player'}</span>
                                    <span class="status-dot ${client.status === 'online' ? 'online' : 'away'}"></span>
                                </div>
                            `;
                        }).join('') || '<div style="color:var(--text2);padding:0.3rem 0;">Only you are connected</div>';
                } else {
                    presenceList.innerHTML = '<div style="color:var(--text2);padding:0.3rem 0;">No other users online</div>';
                }
            }
        } else {
            // A dropped table reconnects by itself: say so, and say when it gave up.
            statusEl.textContent = status?.wsStatus === 'reconnecting'
                ? i18nText('feature.settings.reconnecting', null, '🟠 Connection lost. Reconnecting…')
                : status?.wsStatus === 'failed'
                    ? i18nText('feature.settings.reconnectFailed', null, '❌ Lost the connection. Connect again when the server is back.')
                    : '🔴 Disconnected';
            statusEl.className = 'sync-status disconnected';
            if (badgeEl) {
                badgeEl.textContent = i18nText("feature.settings.disconnected", null, "🔴 Disconnected");
                badgeEl.className = 'badge disconnected';
            }
            connectBtn.style.display = 'inline-block';
            disconnectBtn.style.display = 'none';
            
            if (presenceList) {
                presenceList.innerHTML = '<div style="color:var(--text2);padding:0.3rem 0;">Not connected</div>';
            }
        }
    }
    
    // The table connection (core/websocket.js) is the one joining uses.
    // Subscribed once; each update looks the elements up afresh, so it
    // keeps working across Settings re-renders.
    updateSyncStatus(tableStatus());
    if (!tableStatusSubscribed) {
        tableStatusSubscribed = true;
        for (const event of ['connected', 'disconnected', 'error', 'player-joined', 'player-left', 'gm_role_update', 'role_update']) {
            // Deferred: on a drop, the retry is scheduled just after 'disconnected' fires.
            onWSEvent(event, () => setTimeout(() => updateTableStatus(), 0));
        }
    }
    updateTableStatus = () => updateSyncStatus(tableStatus());
}

let tableStatusSubscribed = false;
let updateTableStatus = () => {};

/** The Live Campaign panel's view of the table connection. */
function tableStatus() {
    return { isConnected: isWSConnected(), wsStatus: getWSStatus(), campaignCode: getRoomCode(), clientId: getSocketId(), clients: getTableClients() };
}

// ============================================================
// ACCOUNT (optional login/register)
// ============================================================
// Layers on top of the existing anonymous room-code+password flow --
// core/websocket.js's handshake and joinRoom() send whatever token is
// stored under 'fates-edge-auth-token'. A client that never uses this panel keeps
// joining exactly as it always has.

/** Turn whatever's in the Server URL field (ws://, wss://, bare host, or
 *  already http(s)://) into an http(s) base for plain REST fetch()
 *  calls to the same server's /api/auth/* routes. Mirrors the inverse
 *  logic of SyncManager.buildWebSocketUrl(). */
function deriveHttpBase(serverUrl) {
    let base = (serverUrl || '').trim();
    if (!base) return '';
    if (base.startsWith('ws://')) base = 'http://' + base.slice(5);
    else if (base.startsWith('wss://')) base = 'https://' + base.slice(6);
    else if (!base.startsWith('http://') && !base.startsWith('https://')) {
        const isSecure = typeof window !== 'undefined' && window.location.protocol === 'https:';
        base = (isSecure ? 'https://' : 'http://') + base;
    }
    return base.replace(/\/+$/, '');
}

async function submitAccountAuth(mode) {
    const serverUrl = document.getElementById('sync-server-url')?.value.trim() || DEFAULT_SERVER_URL;
    const username = document.getElementById('account-username')?.value.trim();
    const password = document.getElementById('account-password')?.value;
    const resultEl = document.getElementById('account-result');

    if (!username || !password) {
        showToast(i18nText("feature.settings.enterAUsernameAndPassword", null, "Enter a username and password"), 'error');
        return;
    }

    const httpBase = deriveHttpBase(serverUrl);
    const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';

    try {
        const res = await fetch(`${httpBase}${endpoint}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
            const message = data?.error || `Request failed (${res.status})`;
            if (resultEl) {
                resultEl.style.display = 'block';
                resultEl.innerHTML = `<span style="color:var(--red);">❌ ${escHtml(message)}</span>`;
            }
            showToast(message, 'error');
            return;
        }

        localStorage.setItem('fates-edge-auth-token', data.token);
        localStorage.setItem('fates-edge-auth-username', data.user?.username || username);

        showToast(mode === 'register' ? 'Account created and logged in!' : 'Logged in!', 'success');
        render(container); // re-render to swap the form for the logged-in state
    } catch (e) {
        const message = `Could not reach ${httpBase}: ${e.message}`;
        if (resultEl) {
            resultEl.style.display = 'block';
            resultEl.innerHTML = `<span style="color:var(--red);">❌ ${escHtml(message)}</span>`;
        }
        showToast(message, 'error');
    }
}

function loginAccount() { submitAccountAuth('login'); }
function registerAccount() { submitAccountAuth('register'); }

async function logoutAccount() {
    localStorage.removeItem('fates-edge-auth-token');
    localStorage.removeItem('fates-edge-auth-username');
    showToast(i18nText("feature.settings.loggedOut", null, "Logged out"), 'info');
    render(container);
}

// ============================================================
// CONNECT TO SYNC SERVER
// ============================================================

async function connectToSyncServer() {
    const serverUrl = document.getElementById('sync-server-url')?.value.trim() || DEFAULT_SERVER_URL;
    const campaignCode = document.getElementById('sync-campaign-code')?.value.trim().toUpperCase();
    const password = document.getElementById('sync-password')?.value;
    const userName = document.getElementById('sync-user-name')?.value.trim() || 'Player';
    const userEmail = document.getElementById('sync-user-email')?.value.trim() || '';
    const userRole = document.getElementById('sync-user-role')?.value || 'player';

    if (!serverUrl || !campaignCode) {
        showToast(i18nText("feature.settings.pleaseEnterServerURLAndCampaignCode", null, "Please enter server URL and campaign code"), 'error');
        return;
    }

    const statusEl = document.getElementById('sync-status');
    if (statusEl) {
        statusEl.innerHTML = '🔄 Connecting...';
        statusEl.className = 'sync-status connecting';
    }

    try {
        localStorage.setItem('fates-edge-client-role', userRole);
        localStorage.setItem('fates-edge-server-url', serverUrl);
        // The VTT and chat read the saved name: joining as "Cal" left them
        // on the random name made up on first load ("Traveler-84").
        if (userName) localStorage.setItem('fates-edge-client-name', userName);
        if (userEmail) localStorage.setItem('fates-edge-user-email', userEmail);
        // The table connection: the VTT, chat, roles and GM checks all use
        // it. This used to open a separate sync connection they never saw.
        await joinTable({ serverUrl, room: campaignCode, name: userName, email: userEmail, role: userRole, password });
        updateTableStatus();
    } catch (e) {
        if (statusEl) {
            statusEl.textContent = i18nText("feature.settings.value", { value0: connectionFeedback(e) }, "❌ {{value0}}");
            statusEl.className = 'sync-status disconnected';
        }
        showToast(i18nText("feature.settings.connectionFailedValue", { value0: e.message }, "Connection failed: {{value0}}"), 'error');
    }
}

// ============================================================
// DISCONNECT FROM SYNC SERVER
// ============================================================

async function disconnectFromSyncServer() {
    try {
        disconnectWebSocket();
        updateTableStatus();
        showToast(i18nText("feature.settings.disconnectedFromCampaign", null, "Disconnected from campaign"), 'info');
    } catch (e) {
        showToast(i18nText("feature.settings.disconnectFailedValue", { value0: e.message }, "Disconnect failed: {{value0}}"), 'error');
    }
}

// ============================================================
// SAVE USER PROFILE
// ============================================================

function saveUserProfile() {
    const userName = document.getElementById('sync-user-name').value.trim();
    const userEmail = document.getElementById('sync-user-email').value.trim();
    
    if (userName) {
        localStorage.setItem('fates-edge-client-name', userName);
    }
    if (userEmail) {
        localStorage.setItem('fates-edge-user-email', userEmail);
    }
    
    const avatarPreview = document.getElementById('avatar-preview');
    const nameDisplay = document.getElementById('avatar-preview-name');
    const emailDisplay = document.getElementById('avatar-preview-email');
    const useGravatars = document.getElementById('sync-use-gravatars')?.checked !== false;
    
    if (avatarPreview) {
        avatarPreview.src = getUserAvatar(useGravatars ? userEmail : '', userName || 'You', 48);
    }
    if (nameDisplay) {
        nameDisplay.textContent = userName || 'You';
    }
    if (emailDisplay) {
        emailDisplay.textContent = userEmail || 'No email set';
    }
    
    // Rename at the table too, if seated (the server takes a presence name).
    if (isWSConnected()) sendWSMessage({ type: 'presence', name: userName || 'Player' });
    
    showToast(i18nText("feature.settings.profileSaved", null, "Profile saved!"), 'success');
}

// ============================================================
// TOGGLE AVATARS
// ============================================================

function toggleAvatars() {
    const showAvatars = document.getElementById('sync-show-avatars').checked;
    localStorage.setItem('fates-edge-show-avatars', String(showAvatars));
    initSyncUI();
}

function toggleGravatars() {
    const useGravatars = document.getElementById('sync-use-gravatars').checked;
    localStorage.setItem('fates-edge-use-gravatars', String(useGravatars));
    const email = document.getElementById('sync-user-email').value.trim();
    const name = document.getElementById('sync-user-name').value.trim();
    const avatarPreview = document.getElementById('avatar-preview');
    if (avatarPreview) {
        avatarPreview.src = getUserAvatar(
            useGravatars ? email : '', 
            name || 'You', 
            48
        );
    }
}

// ============================================================
// WEBSOCKET SETTINGS FUNCTIONS
// ============================================================

function getWSSettingsFromUI() {
    const wsUrl = document.getElementById('settings-ws-url')?.value || DEFAULT_WS_URL;
    const wsRoom = document.getElementById('settings-ws-room')?.value || DEFAULT_WS_ROOM;
    const wsEnabled = document.getElementById('settings-ws-enabled')?.checked !== false;
    const wsReconnect = document.getElementById('settings-ws-reconnect')?.checked !== false;
    const wsReconnectInterval = parseInt(document.getElementById('settings-ws-interval')?.value || '3000', 10);
    
    return { wsUrl, wsRoom, wsEnabled, wsReconnect, wsReconnectInterval };
}

async function testWSConnectionHandler() {
    const url = document.getElementById('settings-ws-url')?.value || DEFAULT_WS_URL;
    const resultDiv = document.getElementById('settings-ws-result');
    
    if (!url) {
        showToast(i18nText("feature.settings.pleaseEnterAWebSocketURL", null, "Please enter a WebSocket URL"), 'error');
        return;
    }
    
    if (resultDiv) {
        resultDiv.style.display = 'block';
        resultDiv.innerHTML = '<div class="text-muted">⏳ Testing connection...</div>';
    }
    
    const result = await testWSConnection(url);
    
    if (resultDiv) {
        if (result.success) {
            resultDiv.innerHTML = `
                <div style="color:var(--green);padding:0.5rem;background:var(--bg3);border-radius:4px;">
                    ✅ Connection successful! Server is reachable.
                </div>
            `;
            showToast(i18nText("feature.settings.connectionTestSuccessful", null, "Connection test successful!"), 'success');
        } else {
            resultDiv.innerHTML = `
                <div style="color:var(--red);padding:0.5rem;background:var(--bg3);border-radius:4px;">
                    ❌ Connection failed: ${result.error || 'Unknown error'}
                </div>
            `;
            showToast(i18nText("feature.settings.connectionTestFailed", null, "Connection test failed"), 'error');
        }
    }
}

function connectWSHandler() {
    const settings = getWSSettingsFromUI();
    
    const state = getAppState();
    state.settings = { ...state.settings, ...settings };
    saveState(state);
    
    localStorage.setItem('fates-edge-ws-url', settings.wsUrl);
    localStorage.setItem('fates-edge-ws-room', settings.wsRoom);
    localStorage.setItem('fates-edge-ws-enabled', String(settings.wsEnabled));
    
    if (!settings.wsEnabled) {
        showToast(i18nText("feature.settings.websocketIsDisabledInSettings", null, "WebSocket is disabled in settings"), 'warning');
        return;
    }
    
    if (!settings.wsUrl) {
        showToast(i18nText("feature.settings.pleaseEnterAWebSocketURL", null, "Please enter a WebSocket URL"), 'error');
        return;
    }
    
    connectWebSocket(settings.wsRoom);
    updateWSStatusDisplay();
    showToast(i18nText("feature.settings.connectingToWebSocket", null, "Connecting to WebSocket..."), 'info');
}

function disconnectWSHandler() {
    disconnectWebSocket();
    updateWSStatusDisplay();
    showToast(i18nText("feature.settings.websocketDisconnected", null, "WebSocket disconnected"), 'info');
}

function updateWSStatusDisplay() {
    const statusEl = document.getElementById('settings-ws-status');
    if (!statusEl) return;
    
    const connected = isWSConnected ? isWSConnected() : false;
    
    statusEl.textContent = connected ? '🟢 Connected' : '🔴 Disconnected';
    statusEl.className = `status-badge ${connected ? 'connected' : 'disconnected'}`;
    
    const connectBtn = document.getElementById('settings-ws-connect');
    const disconnectBtn = document.getElementById('settings-ws-disconnect');
    
    if (connectBtn && disconnectBtn) {
        connectBtn.style.display = connected ? 'none' : 'inline-block';
        disconnectBtn.style.display = connected ? 'inline-block' : 'none';
    }
}

function saveWSSettings() {
    const settings = getWSSettingsFromUI();
    const state = getAppState();
    state.settings = { ...state.settings, ...settings };
    saveState(state);
    
    localStorage.setItem('fates-edge-ws-url', settings.wsUrl);
    localStorage.setItem('fates-edge-ws-room', settings.wsRoom);
    localStorage.setItem('fates-edge-ws-enabled', String(settings.wsEnabled));
    localStorage.setItem('fates-edge-ws-reconnect', String(settings.wsReconnect));
    localStorage.setItem('fates-edge-ws-interval', String(settings.wsReconnectInterval));
    
    if (settings.wsEnabled) {
        disconnectWebSocket();
        connectWebSocket(settings.wsRoom);
    } else {
        disconnectWebSocket();
    }
    
    updateWSStatusDisplay();
    showToast(i18nText("feature.settings.websocketSettingsSaved", null, "WebSocket settings saved!"), 'success');
}

// ============================================================
// ATTACH EVENTS
// ============================================================

export function attachEvents() {
    // Pack management
    document.getElementById('pack-install-btn')?.addEventListener('click', handlePackInstall);
    document.getElementById('pack-refresh-btn')?.addEventListener('click', refreshPackList);

    // Adventure module library
    document.getElementById('adventure-library-browse-btn')?.addEventListener('click', () => {
        loadAdventureLibrary();
    });
    document.querySelectorAll('.adventure-install-btn').forEach(btn => {
        btn.addEventListener('click', () => handleAdventureInstall(btn.dataset.id, btn));
    });
    document.getElementById('pack-file-input')?.addEventListener('change', (e) => {
        const feedback = document.getElementById('pack-install-feedback');
        if (e.target.files && e.target.files.length > 0) {
            const file = e.target.files[0];
            feedback.innerHTML = `<span class="text-muted">📎 Selected: ${escHtml(file.name)} (${(file.size / 1024).toFixed(1)} KB)</span>`;
        }
    });
    
    document.getElementById('pack-list')?.addEventListener('click', (e) => {
        const uninstallBtn = e.target.closest('.uninstall-pack-btn');
        if (uninstallBtn) {
            handlePackUninstall(uninstallBtn.dataset.id);
        }
    });
    
    // Data management
    document.getElementById('settings-export-btn')?.addEventListener('click', exportAllData);
    document.getElementById('settings-paper-import')?.addEventListener('click', openPaperImport);
    document.getElementById('settings-import-btn')?.addEventListener('click', () => {
        document.getElementById('settings-import-file')?.click();
    });
    document.getElementById('settings-import-file')?.addEventListener('change', importAllData);
    document.getElementById('settings-clear-btn')?.addEventListener('click', clearAllDataHandler);
    
    // Password
    document.getElementById('ps-save-btn')?.addEventListener('click', savePasswordSettings);
    document.getElementById('ps-remove-btn')?.addEventListener('click', removePassword);
    
    // Base URL
    document.getElementById('ps-base-url-btn')?.addEventListener('click', saveBaseUrl);
    
    // Campaign
    document.getElementById('campaign-upload-btn')?.addEventListener('click', campaignUpload);
    document.getElementById('campaign-load-btn')?.addEventListener('click', campaignLoad);
    document.getElementById('campaign-delete-btn')?.addEventListener('click', campaignDelete);
    
    // Sync
    document.getElementById('account-login-btn')?.addEventListener('click', loginAccount);
    document.getElementById('account-register-btn')?.addEventListener('click', registerAccount);
    document.getElementById('account-logout-btn')?.addEventListener('click', logoutAccount);

    document.getElementById('managed-room-connect')?.addEventListener('click', async event => {
        const field = document.getElementById('managed-room-credential');
        const status = document.getElementById('managed-room-status');
        const input = field.value;
        field.value = '';
        event.currentTarget.disabled = true;
        const button = event.currentTarget;
        try {
            const { parseManagedConnection } = await import('@core/managed-connection.js');
            const grant = parseManagedConnection(input);
            status.textContent = i18nText("feature.settings.connectingToValue", { value0: grant.serverUrl }, "Connecting to {{value0}}…");
            const result = await connectManagedRoom(input, document.getElementById('sync-user-name')?.value.trim() || 'Player');
            status.textContent = i18nText("feature.settings.connectedToValueAsValueConnectionExpires", { value0: result.room, value1: result.role, value2: new Date(result.expiresAt).toLocaleTimeString() }, "Connected to {{value0}} as {{value1}}. Connection expires at {{value2}}.");
        } catch (error) { status.textContent = error.message; }
        finally { button.disabled = false; }
    });
    document.getElementById('managed-room-disconnect')?.addEventListener('click', () => {
        disconnectWebSocket();
        document.getElementById('managed-room-credential').value = '';
        document.getElementById('managed-room-status').textContent = i18nText("feature.settings.disconnected_k249l", null, "Disconnected.");
    });
    document.getElementById('sync-connect-btn')?.addEventListener('click', connectToSyncServer);
    document.getElementById('sync-disconnect-btn')?.addEventListener('click', disconnectFromSyncServer);
    document.getElementById('sync-refresh-btn')?.addEventListener('click', () => updateTableStatus());
    
    // Profile
    document.getElementById('sync-save-profile-btn')?.addEventListener('click', saveUserProfile);
    document.getElementById('sync-show-avatars')?.addEventListener('change', toggleAvatars);
    document.getElementById('sync-use-gravatars')?.addEventListener('change', toggleGravatars);
    
    document.getElementById('sync-user-name')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') saveUserProfile();
    });
    document.getElementById('sync-user-email')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') saveUserProfile();
    });
    
    // Session
    document.getElementById('settings-new-session')?.addEventListener('click', newSessionHandler);
    
    // Language
    document.querySelectorAll('.locale-btn').forEach(btn => {
        btn.addEventListener('click', () => pickLocale(btn.dataset.locale));
    });
    document.getElementById('locale-dev-toggle')?.addEventListener('click', (e) => {
        e.preventDefault();
        setStorage(DEV_LOCALES_KEY, !devLocalesVisible());
        // render() re-wires its own handlers at the end (see its
        // attachEvents() call), so calling it alone is the whole refresh —
        // adding a second attachEvents() here would double-bind every
        // listener in the panel.
        render(container);
    });
    // Same reasoning as the theme listener below: the language can change
    // from outside this panel (a pack registering a catalogue), and this
    // listener outlives the panel's own re-renders.
    if (!localeChangeListenerAttached) {
        localeChangeListenerAttached = true;
        document.addEventListener('locale-changed', refreshLocaleStatus);
    }

    // Theme
    document.querySelectorAll('.theme-btn').forEach(btn => {
        btn.addEventListener('click', () => setTheme(btn.dataset.theme));
    });
    // Keep the status line accurate even when the theme changes from
    // outside this panel's own buttons — a pack finishing install
    // (registerTheme() re-applies live, see theme-manager.js) or the OS
    // light/dark preference flipping while "Auto" is selected both fire
    // 'theme-changed' without going through setTheme() above. Attached
    // once (not per-render) since this panel's own re-renders replace the
    // DOM nodes but never remove this document-level listener.
    if (!themeChangeListenerAttached) {
        themeChangeListenerAttached = true;
        document.addEventListener('theme-changed', refreshThemeStatus);
    }
    
    // License
    document.getElementById('settings-license-btn')?.addEventListener('click', openLicenseModal);
    document.getElementById('settings-license-summary-btn')?.addEventListener('click', openLicenseSummaryModal);
    
    // WebSocket
    document.getElementById('settings-ws-test')?.addEventListener('click', testWSConnectionHandler);
    document.getElementById('settings-ws-connect')?.addEventListener('click', connectWSHandler);
    document.getElementById('settings-ws-disconnect')?.addEventListener('click', disconnectWSHandler);
    
    ['settings-ws-url', 'settings-ws-room', 'settings-ws-enabled', 'settings-ws-reconnect', 'settings-ws-interval'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('change', saveWSSettings);
            if (el.type !== 'checkbox' && el.type !== 'number') {
                el.addEventListener('blur', saveWSSettings);
            }
        }
    });
    
    // ─── NEW: Tours & Onboarding ──────────────────────────────────────
    document.getElementById('settings-show-product-tour')?.addEventListener('click', () => {
        import('@core/product-tour.js')
            .then(module => module.startProductTour())
            .catch(() => showToast(i18nText("feature.settings.theProductTourCouldNotBeOpened", null, "The product tour could not be opened."), 'error'));
    });

    document.getElementById('settings-show-welcome-tour')?.addEventListener('click', () => {
        const state = getAppState();
        if (!state.app) state.app = {};
        state.app.welcomeSeen = false;
        saveState();
        window.location.hash = 'home';
        setTimeout(() => {
            const homeTab = document.querySelector('#tab-home');
            if (homeTab) {
                import('@features/home/index.js').then(module => {
                    if (module.render) module.render(homeTab);
                }).catch(() => {
                    window.location.reload();
                });
            }
        }, 200);
        showToast(i18nText("feature.settings.welcomeTourReEnabledGoToThe", null, "Welcome Tour re‑enabled – go to the Home tab."), 'success');
    });

    document.getElementById('settings-show-magic-tour')?.addEventListener('click', () => {
        const state = getAppState();
        if (!state.app) state.app = {};
        state.app.magicTourSeen = false;
        saveState();
        window.location.hash = 'spellcraft';
        setTimeout(() => {
            const spellcraftTab = document.querySelector('#tab-spellcraft');
            if (spellcraftTab) {
                import('@features/spellcraft/index.js').then(module => {
                    if (module.render) module.render(spellcraftTab);
                }).catch(() => {
                    window.location.reload();
                });
            }
        }, 200);
        showToast(i18nText("feature.settings.magicPathsTourReEnabledGoTo", null, "Magic Paths Tour re‑enabled – go to the Spellcraft tab."), 'success');
    });
    
    setTimeout(updateWSStatusDisplay, 200);
}

// ============================================================
// DATA MANAGEMENT FUNCTIONS
// ============================================================

/** Download a file; Firefox only follows a link that is in the document. */
function downloadJson(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.hidden = true;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function exportAllData() {
    const state = getAppState();
    downloadJson(backupContents(state), backupFilename(state));
    showToast(i18nText("feature.settings.dataExported", null, "Data exported."), 'success');
}

export function importAllData(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    file.text().then(text => {
        let backup;
        try { backup = parseBackup(text); }
        catch (err) {
            showToast(i18nText("feature.settings.errorImportingValue", { value0: err.message }, "Error importing: {{value0}}"), 'error');
            return;
        }
        previewImport(file.name, backup);
    });
}

/**
 * Show what a backup holds, next to what is here now, before it replaces
 * anything. Importing used to apply the file the moment it was chosen.
 */
function previewImport(fileName, { data, exportedAt }) {
    const incoming = summarizeBackup(data);
    const current = getAppState();
    const now = summarizeBackup(current);
    const list = summary => summary.sections.length
        ? `<ul>${summary.sections.map(s => `<li>${s.count} ${escHtml(s.label)}</li>`).join('')}</ul>`
        : `<p class="text-muted">${escHtml(i18nText('feature.settings.backupEmpty', null, 'Nothing yet.'))}</p>`;
    const names = incoming.characterNames.length
        ? `<p class="text-muted small">${escHtml(incoming.characterNames.join(', '))}${incoming.moreCharacters ? ` +${incoming.moreCharacters}` : ''}</p>` : '';
    const made = exportedAt && !Number.isNaN(Date.parse(exportedAt)) ? new Date(exportedAt).toLocaleString() : null;
    const dialog = document.createElement('dialog');
    dialog.className = 'backup-preview';
    dialog.setAttribute('aria-labelledby', 'backup-preview-title');
    dialog.innerHTML = `
        <h2 id="backup-preview-title">${escHtml(i18nText('feature.settings.importBackupTitle', null, 'Import this backup?'))}</h2>
        <p><strong>${escHtml(fileName)}</strong>${incoming.label ? ` · ${escHtml(incoming.label)}` : ''}${made ? `<br><span class="text-muted small">${escHtml(i18nText('feature.settings.backupMade', { value0: made }, 'Made {{value0}}'))}</span>` : ''}</p>
        <div class="backup-compare">
            <section><h3>${escHtml(i18nText('feature.settings.backupInFile', null, 'In this file'))}</h3>${list(incoming)}${names}</section>
            <section><h3>${escHtml(i18nText('feature.settings.backupHereNow', null, 'In this browser now'))}</h3>${list(now)}</section>
        </div>
        <p>${escHtml(i18nText('feature.settings.backupReplaces', null, 'Each section in the file replaces the same section here. Anything the file does not have is kept.'))}</p>
        <label class="inline-check"><input type="checkbox" id="backup-keep-copy" ${hasContent(current) ? 'checked' : ''}> ${escHtml(i18nText('feature.settings.backupKeepCopy', null, 'Download a backup of what is here now first'))}</label>
        <div class="flex" style="justify-content:flex-end;gap:0.5rem;margin-top:1rem;">
            <button type="button" class="btn btn-secondary" data-backup="cancel">${escHtml(i18nText('feature.settings.cancel', null, 'Cancel'))}</button>
            <button type="button" class="btn btn-gold" data-backup="import">${escHtml(i18nText('feature.settings.importBackup', null, 'Import backup'))}</button>
        </div>`;
    document.body.appendChild(dialog);
    const opener = document.activeElement;
    const close = () => { dialog.close(); dialog.remove(); if (opener?.isConnected) opener.focus(); };
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.querySelector('[data-backup="cancel"]').addEventListener('click', close);
    dialog.querySelector('[data-backup="import"]').addEventListener('click', () => {
        if (dialog.querySelector('#backup-keep-copy').checked) downloadJson(backupContents(current), backupFilename(current).replace(/\.json$/, '-before-import.json'));
        const result = importData(data);
        close();
        if (result && result.success === false) {
            showToast(i18nText("feature.settings.errorImportingValue", { value0: result.error }, "Error importing: {{value0}}"), 'error');
            return;
        }
        showToast(i18nText("feature.settings.dataImportedSuccessfully", null, "Data imported successfully!"), 'success');
        if (container) render(container);
    });
    dialog.showModal();
    dialog.querySelector('[data-backup="cancel"]').focus();
}

function clearAllDataHandler() {
    // clearAllData() asks for confirmation itself; this used to ask first as well.
    if (!clearAllData()) return;
    showToast(i18nText("feature.settings.allDataCleared", null, "All data cleared."), 'success');
    render(container);
}

// ============================================================
// PASSWORD FUNCTIONS
// ============================================================

async function savePasswordSettings() {
    const currentPw = document.getElementById('ps-current-pw').value.trim();
    const newPw = document.getElementById('ps-new-pw').value.trim();
    const confirmPw = document.getElementById('ps-confirm-pw').value.trim();
    const feedback = document.getElementById('passwordSettingsFeedback');
    const state = getAppState();
    
    feedback.textContent = '';
    feedback.style.color = '';
    
    if (state.passwordHash) {
        if (!currentPw) {
            feedback.textContent = i18nText("feature.settings.currentPasswordIsRequiredToChangeIt", null, "❌ Current password is required to change it.");
            feedback.style.color = 'var(--red)';
            return;
        }
        const currentHash = await hashPassword(currentPw);
        if (currentHash !== state.passwordHash) {
            feedback.textContent = i18nText("feature.settings.currentPasswordIsIncorrect", null, "❌ Current password is incorrect.");
            feedback.style.color = 'var(--red)';
            return;
        }
    }
    
    if (!newPw) {
        feedback.textContent = i18nText("feature.settings.newPasswordCannotBeEmpty", null, "❌ New password cannot be empty.");
        feedback.style.color = 'var(--red)';
        return;
    }
    if (newPw.length < 4) {
        feedback.textContent = i18nText("feature.settings.passwordMustBeAtLeast4Characters", null, "❌ Password must be at least 4 characters.");
        feedback.style.color = 'var(--red)';
        return;
    }
    if (newPw !== confirmPw) {
        feedback.textContent = i18nText("feature.settings.passwordsDoNotMatch", null, "❌ Passwords do not match.");
        feedback.style.color = 'var(--red)';
        return;
    }
    
    try {
        const hash = await hashPassword(newPw);
        setPasswordHash(hash);
        feedback.textContent = i18nText("feature.settings.passwordUpdatedSuccessfully", null, "✅ Password updated successfully!");
        feedback.style.color = 'var(--green)';
        document.getElementById('ps-current-pw').value = '';
        document.getElementById('ps-new-pw').value = '';
        document.getElementById('ps-confirm-pw').value = '';
        showToast(i18nText("feature.settings.passwordUpdated", null, "Password updated."), 'success');
        render(container);
    } catch (e) {
        feedback.textContent = i18nText("feature.settings.errorHashingPassword", null, "⚠️ Error hashing password.");
        feedback.style.color = 'var(--red)';
    }
}

async function removePassword() {
    if (!confirm(i18nText("feature.settings.removePasswordProtectionAnyoneWillBeAble", null, "Remove password protection? Anyone will be able to access the toolkit."))) return;
    const state = getAppState();
    if (!state.passwordHash) {
        showToast(i18nText("feature.settings.noPasswordIsSet", null, "No password is set."), 'info');
        return;
    }
    
    const currentPw = document.getElementById('ps-current-pw').value.trim();
    if (!currentPw) {
        showToast(i18nText("feature.settings.pleaseEnterYourCurrentPasswordToRemove", null, "Please enter your current password to remove it."), 'error');
        return;
    }
    
    try {
        const currentHash = await hashPassword(currentPw);
        if (currentHash !== state.passwordHash) {
            showToast(i18nText("feature.settings.currentPasswordIncorrect", null, "Current password incorrect."), 'error');
            return;
        }
        setPasswordHash(null);
        document.getElementById('ps-current-pw').value = '';
        showToast(i18nText("feature.settings.passwordRemoved", null, "Password removed."), 'success');
        render(container);
    } catch (e) {
        showToast(i18nText("feature.settings.errorValue", { value0: e.message }, "Error: {{value0}}"), 'error');
    }
}

// ============================================================
// BASE URL FUNCTIONS
// ============================================================

function saveBaseUrl() {
    const input = document.getElementById('ps-base-url');
    const feedback = document.getElementById('baseUrlFeedback');
    let url = input.value.trim();
    if (url && !url.endsWith('/')) url += '/';
    setBaseUrl(url);
    feedback.textContent = i18nText("feature.settings.baseURLSaved", null, "✅ Base URL saved.");
    feedback.style.color = 'var(--green)';
    document.getElementById('currentBaseUrlDisplay').textContent = getBaseUrl();
    showToast(i18nText("feature.settings.baseURLUpdated", null, "Base URL updated."), 'success');
}

// ============================================================
// CAMPAIGN SHARING FUNCTIONS
// ============================================================

async function campaignUpload() {
    const serverUrl = document.getElementById('campaign-server-url').value.trim() || DEFAULT_SERVER_URL;
    const feedback = document.getElementById('campaign-feedback');
    const btn = document.getElementById('campaign-upload-btn');
    btn.disabled = true;
    feedback.textContent = i18nText("feature.settings.uploading", null, "Uploading…");
    feedback.className = 'campaign-feedback mt-1';

    try {
        const state = getAppState();
        const response = await fetch(`${serverUrl}/campaigns`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(state)
        });
        if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Server error');
        }
        const result = await response.json();
        document.getElementById('campaign-code').value = result.code;
        feedback.innerHTML = `✅ Uploaded! Share code: <strong>${result.code}</strong>`;
        feedback.className = 'campaign-feedback mt-1 success';
        showToast(i18nText("feature.settings.campaignUploadedWithCodeValue", { value0: result.code }, "Campaign uploaded with code {{value0}}"), 'success');
    } catch (err) {
        feedback.textContent = i18nText("feature.settings.value", { value0: err.message }, "❌ {{value0}}");
        feedback.className = 'campaign-feedback mt-1 error';
        showToast(i18nText("feature.settings.uploadFailedValue", { value0: err.message }, "Upload failed: {{value0}}"), 'error');
    } finally {
        btn.disabled = false;
    }
}

async function campaignLoad() {
    const serverUrl = document.getElementById('campaign-server-url').value.trim() || DEFAULT_SERVER_URL;
    const code = document.getElementById('campaign-code').value.trim().toUpperCase();
    const feedback = document.getElementById('campaign-feedback');
    const btn = document.getElementById('campaign-load-btn');
    if (!code) {
        feedback.textContent = i18nText("feature.settings.pleaseEnterACampaignCode", null, "❌ Please enter a campaign code.");
        feedback.className = 'campaign-feedback mt-1 error';
        return;
    }
    btn.disabled = true;
    feedback.textContent = i18nText("feature.settings.loading", null, "Loading…");
    feedback.className = 'campaign-feedback mt-1';

    try {
        const response = await fetch(`${serverUrl}/campaigns/${code}`);
        if (!response.ok) {
            if (response.status === 404) throw new Error('Campaign not found');
            const err = await response.json();
            throw new Error(err.error || 'Server error');
        }
        const data = await response.json();
        importData(data);
        feedback.innerHTML = `✅ Loaded campaign <strong>${code}</strong> successfully!`;
        feedback.className = 'campaign-feedback mt-1 success';
        showToast(i18nText("feature.settings.campaignLoaded", null, "Campaign loaded!"), 'success');
    } catch (err) {
        feedback.textContent = i18nText("feature.settings.value", { value0: err.message }, "❌ {{value0}}");
        feedback.className = 'campaign-feedback mt-1 error';
        showToast(i18nText("feature.settings.loadFailedValue", { value0: err.message }, "Load failed: {{value0}}"), 'error');
    } finally {
        btn.disabled = false;
    }
}

async function campaignDelete() {
    const serverUrl = document.getElementById('campaign-server-url').value.trim() || DEFAULT_SERVER_URL;
    const code = document.getElementById('campaign-code').value.trim().toUpperCase();
    const feedback = document.getElementById('campaign-feedback');
    const btn = document.getElementById('campaign-delete-btn');
    if (!code) {
        feedback.textContent = i18nText("feature.settings.pleaseEnterACampaignCodeToDelete", null, "❌ Please enter a campaign code to delete.");
        feedback.className = 'campaign-feedback mt-1 error';
        return;
    }
    if (!confirm(i18nText("feature.settings.deleteCampaignValueFromTheServer", { value0: code }, "Delete campaign {{value0}} from the server?"))) return;
    btn.disabled = true;
    feedback.textContent = i18nText("feature.settings.deleting", null, "Deleting…");
    feedback.className = 'campaign-feedback mt-1';

    try {
        const response = await fetch(`${serverUrl}/campaigns/${code}`, { method: 'DELETE' });
        if (!response.ok) {
            if (response.status === 404) throw new Error('Campaign not found');
            const err = await response.json();
            throw new Error(err.error || 'Server error');
        }
        feedback.innerHTML = `✅ Campaign <strong>${code}</strong> deleted.`;
        feedback.className = 'campaign-feedback mt-1 success';
        document.getElementById('campaign-code').value = '';
        showToast(i18nText("feature.settings.campaignDeleted", null, "Campaign deleted."), 'success');
    } catch (err) {
        feedback.textContent = i18nText("feature.settings.value", { value0: err.message }, "❌ {{value0}}");
        feedback.className = 'campaign-feedback mt-1 error';
        showToast(i18nText("feature.settings.deleteFailedValue", { value0: err.message }, "Delete failed: {{value0}}"), 'error');
    } finally {
        btn.disabled = false;
    }
}

// ============================================================
// SESSION ARCHIVES FUNCTIONS
// ============================================================

function renderSessionArchives() {
    const el = document.getElementById('session-archives');
    if (!el) return;
    const archives = getArchives();
    if (archives.length === 0) {
        el.innerHTML = '<span class="text-muted" data-i18n="feature.settings.noArchivedSessions">No archived sessions.</span>';
        return;
    }
    el.innerHTML = archives.slice().reverse().map(a => `
        <div class="session-archive-item">
            <div class="archive-info">
                <span class="name">${escHtml(a.label || 'Unnamed')}</span>
                <span class="meta">${new Date(a.timestamp).toLocaleString()} · ${a.rollHistory?.length || 0} rolls</span>
            </div>
            <div class="flex" style="gap:0.3rem;">
                <button class="btn btn-xs btn-primary view-archive-btn" data-id="${a.id}">👁️</button>
                <button class="btn btn-xs btn-danger delete-archive-btn" data-id="${a.id}">🗑️</button>
            </div>
        </div>
    `).join('');
    
    el.querySelectorAll('.view-archive-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = parseInt(btn.dataset.id);
            const archive = getArchives().find(a => a.id === id);
            if (archive) {
                showToast(i18nText("feature.settings.viewingArchiveValue", { value0: archive.label }, "Viewing archive: {{value0}}"), 'info');
            }
        });
    });
    el.querySelectorAll('.delete-archive-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            if (confirm(i18nText("feature.settings.deleteThisArchive", null, "Delete this archive?"))) {
                deleteArchive(parseInt(btn.dataset.id));
                renderSessionArchives();
                showToast(i18nText("feature.settings.archiveDeleted", null, "Archive deleted."), 'success');
            }
        });
    });
}

function newSessionHandler() {
    const state = getAppState();
    // Rolls live in diceHistory and chat in chatMessages.
    const rolls = [...(state.diceHistory || [])];
    const chat = [...(state.chatMessages || [])];
    if (rolls.length === 0 && chat.length === 0) {
        showToast(i18nText("feature.settings.noDataToArchive", null, "No data to archive."), 'info');
        return;
    }
    const label = prompt(i18nText("feature.settings.sessionLabel", null, "Session label:"), `Session ${getArchives().length + 1}`) || `Session ${getArchives().length + 1}`;
    const archive = {
        id: Date.now(),
        timestamp: Date.now(),
        rollHistory: rolls,
        chatHistory: chat,
        label
    };
    addArchive(archive);
    state.diceHistory = [];
    state.chatMessages = [];
    saveState();
    renderSessionArchives();
    showToast(i18nText("feature.settings.newSessionStartedPreviousArchived", null, "New session started; previous archived."), 'success');
}

// ============================================================
// THEME FUNCTIONS
//
// CHANGED: this used to be its own complete reimplementation of the same
// dark/light/auto toggle app.js's setupTheme() had (independently touching
// documentElement.classList and localStorage['fates-edge-theme']) — now
// both go through core/theme-manager.js, and this module's job is just
// rendering + rebinding the button row, including any pack-supplied themes.
// ============================================================

// ============================================================
// LANGUAGE
// ============================================================
//
// Mirrors the theme row below it on purpose — same button classes, same
// "Auto" meta-option, same live status line — so the two preferences look
// and behave like siblings rather than two different ideas of what a
// picker is.

const DEV_LOCALES_KEY = 'fates-edge-i18n-dev';

/** Pseudolocales are developer tools, not languages; hidden by default. */
function devLocalesVisible() {
    return !!getStorage(DEV_LOCALES_KEY, false);
}

function visibleLocales() {
    const showDev = devLocalesVisible();
    return getLocales().filter(l => showDev || !getLocaleDescriptor(l.code)?.dev);
}

function renderLocaleButtons() {
    const preference = getLocalePreference();
    const buttons = visibleLocales().map(locale => {
        const active = preference === locale.code ? ' active' : '';
        // Native name first (that is what a speaker of it scans for), with
        // the English name after it only when the two differ.
        const label = locale.nativeName && locale.nativeName !== locale.name
            ? `${escHtml(locale.nativeName)} <span class="text-muted small">(${escHtml(locale.name)})</span>`
            : escHtml(locale.name);
        return `<button class="btn btn-sm locale-btn${active}" data-locale="${escHtml(locale.code)}" lang="${escHtml(locale.code)}" dir="${locale.dir === 'rtl' ? 'rtl' : 'ltr'}">${label}</button>`;
    });
    buttons.push(
        `<button class="btn btn-sm locale-btn${preference === 'auto' || !preference ? ' active' : ''}" data-locale="auto">${escHtml(translate('settings.language.auto', null, '🔄 Match my browser'))}</button>`
    );
    return buttons.join('');
}

function renderLocaleStatusLine() {
    const preference = getLocalePreference();
    const active = getLocaleDescriptor(getLocale());
    const label = active ? escHtml(active.nativeName || active.name) : escHtml(getLocale());
    const isAuto = preference === 'auto' || !preference;

    const coverage = Math.round(getCoverage(getLocale()) * 100);
    const coverageNote = coverage >= 100
        ? ''
        : ` <span class="source-tag" title="${escHtml(translate('settings.language.coverageTitle', null, 'Untranslated text falls back to English'))}">${escHtml(translate('settings.language.coverage', { percent: coverage }, `${coverage}% translated`))}</span>`;

    const detected = detectBrowserLocale();
    const autoNote = isAuto
        ? ` <span class="text-muted small">${escHtml(detected
            ? translate('settings.language.autoNote', null, '(matching your browser)')
            : translate('settings.language.autoNoteUnsupported', null, '(matching your browser — it asked for a language we do not ship yet, so English it is)'))}</span>`
        : '';

    return `
        <span class="theme-status-badge">
            <span class="dot"></span>
            ${escHtml(translate('settings.language.status', null, 'Interface:'))} <strong>${label}</strong>${autoNote}
            ${coverageNote}
        </span>
    `;
}

function localeCountLabel() {
    const count = visibleLocales().length;
    return translate('settings.language.badge', { count }, `${count} available`);
}

function refreshLocaleStatus() {
    const badge = document.getElementById('locale-count-badge');
    if (badge) badge.textContent = localeCountLabel();
    const statusLine = document.getElementById('locale-status-line');
    if (statusLine) statusLine.innerHTML = renderLocaleStatusLine();
    document.querySelectorAll('.locale-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.locale === (getLocalePreference() || 'auto'));
    });
}

async function pickLocale(codeOrAuto) {
    if (!codeOrAuto) return;
    await setLocale(codeOrAuto);
    const active = getLocaleDescriptor(getLocale());
    // translate() is used rather than a literal so this confirmation is
    // itself shown in the language just selected.
    showToast(
        translate('settings.language.changed', { language: active?.nativeName || getLocale() },
            `Interface language set to ${active?.nativeName || getLocale()}.`),
        'success'
    );
    refreshLocaleStatus();
}

function localizedThemeLabel(theme) {
    const keys = { dark: 'settings.themeDark', light: 'settings.themeLight', 'high-contrast': 'settings.themeHighContrast' };
    return keys[theme.id] ? translate(`feature.${keys[theme.id]}`, null, theme.label) : theme.label;
}

function renderThemeButtons() {
    const current = getCurrentPreference();
    const buttons = getThemes().map(t =>
        `<button class="btn btn-sm theme-btn${current === t.id ? ' active' : ''}" data-theme="${t.id}">${t.icon || '🎨'} ${escHtml(localizedThemeLabel(t))}</button>`
    );
    buttons.push(
        `<button class="btn btn-sm theme-btn${current === 'auto' ? ' active' : ''}" data-theme="auto">🔄 ${escHtml(translate("feature.settings.themeAuto", null, "Auto"))}</button>`
    );
    return buttons.join('');
}

/** Built-in themes (dark/light) ship with theme-manager itself; anything
 *  else currently registered got there via an installed pack's pack.json
 *  `theme` block (see pack-manager.js's installPack()/reregisterPackTheme()).
 *  Cross-referencing installed packs here lets the status line say *which*
 *  pack a non-built-in theme came from, rather than just "not built-in". */
function getThemeSource(themeId) {
    if (themeId === 'dark' || themeId === 'light' || themeId === 'high-contrast') {
        return { label: translate('feature.settings.themeBuiltIn', null, 'Built-in'), pack: null };
    }
    const pack = getInstalledPacks().find(p => p.theme && p.theme.id === themeId);
    return pack
        ? { label: translate('feature.settings.themeFromPack', null, 'From Pack'), pack }
        : { label: translate('feature.settings.themeRegistered', null, 'Registered'), pack: null };
}

function renderThemeStatusLine() {
    const preference = getCurrentPreference();
    const isAuto = preference === 'auto';
    const resolvedId = getResolvedThemeId();
    const resolvedTheme = getTheme(resolvedId);
    const source = getThemeSource(resolvedId);

    const label = resolvedTheme ? `${resolvedTheme.icon || '🎨'} ${escHtml(localizedThemeLabel(resolvedTheme))}` : escHtml(resolvedId);
    const prefNote = isAuto
        ? ` <span class="text-muted small">${escHtml(translate("feature.settings.themeAutoNote", { theme: localizedThemeLabel(resolvedTheme || { id: resolvedId, label: resolvedId }) }))}</span>`
        : '';
    const sourceNote = source.pack
        ? `<span class="source-tag" title="Registered by this pack" data-i18n-attr="title:feature.settings.registeredByThisPack">${escHtml(source.pack.name)} v${escHtml(source.pack.version)}</span>`
        : `<span class="source-tag">${escHtml(source.label)}</span>`;

    return `
        <span class="theme-status-badge">
            <span class="dot"></span>
            ${escHtml(translate("feature.settings.themeActive", null, "Active:"))} <strong>${label}</strong>${prefNote}
            ${sourceNote}
        </span>
    `;
}

function refreshThemeStatus() {
    const badge = document.getElementById('theme-count-badge');
    if (badge) badge.textContent = i18nText("feature.settings.valueInstalled", { value0: getThemes().length }, "{{value0}} installed");
    const statusLine = document.getElementById('theme-status-line');
    if (statusLine) statusLine.innerHTML = renderThemeStatusLine();
}

function setTheme(mode) {
    applyTheme(mode);
    document.querySelectorAll('.theme-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.theme === mode);
    });
    refreshThemeStatus();
}

// ============================================================
// LICENSE MODALS
// ============================================================

function openLicenseModal() {
    const modal = document.getElementById('licenseModal');
    if (!modal) return;
    const content = document.getElementById('licenseContent');
    if (content) {
        content.innerHTML = `
            <div style="font-family:var(--font-code);white-space:pre-wrap;font-size:0.85rem;line-height:1.6;color:var(--text2);">
                ${LICENSE_TEXT}
            </div>
        `;
    }
    modal.classList.add('open');
}

function openLicenseSummaryModal() {
    const modal = document.getElementById('licenseModal');
    if (!modal) return;
    const content = document.getElementById('licenseContent');
    if (content) {
        content.innerHTML = `
            <div style="font-family:var(--font-code);white-space:pre-wrap;font-size:0.9rem;line-height:1.8;color:var(--text2);">
                ${LICENSE_SUMMARY}
            </div>
        `;
    }
    modal.classList.add('open');
}

// ============================================================
// PERIODIC UPDATES
// ============================================================

setInterval(updateWSStatusDisplay, 10000);

// ============================================================
// EXPORT
// ============================================================

export default { render, attachEvents };

// Registered once per module; status remains accurate after expiry or network loss.
onWSEvent('disconnected', () => {
    const status = document.getElementById('managed-room-status');
    if (status && status.textContent) status.textContent = i18nText("feature.settings.disconnectedIfYourConnectionExpiredGetA", null, "Disconnected. If your connection expired, get a new one from the manager.");
});


/** Focused setup uses the same form and handlers as Settings, not a second connection client. */
export function showConnectionSetup(host) {
    const panel = host.querySelector('#sync-panel');
    if (!panel || host.querySelector('.connection-setup-header')) return;
    const siblings = Array.from(panel.parentElement.children)
        .filter(element => element !== panel && element.tagName !== 'STYLE')
        .map(element => ({ element, hidden: element.hidden }));
    siblings.forEach(({ element }) => { element.hidden = true; });
    const header = document.createElement('section');
    header.className = 'panel connection-setup-header';
    header.innerHTML = `
        <h1 data-i18n="feature.settings.joinYourTable">Join your table</h1>
        <p>Choose the connection details your host gave you. Your local work stays in this browser.</p>
        <div class="flex" role="group" aria-label="Connection method" data-i18n-attr="aria-label:feature.settings.connectionMethod">
            <button class="btn btn-primary" data-join-method="server" aria-pressed="true" data-i18n="feature.settings.serverAndCampaignCode">Server and campaign code</button>
            <button class="btn btn-secondary" data-join-method="managed" aria-pressed="false" data-i18n="feature.settings.managedRoomConnection">Managed room connection</button>
        </div>
        <p><a href="#vtt">Return to the table</a> · <button class="btn btn-sm btn-secondary" data-all-settings data-i18n="feature.settings.showAllSettings">Show all settings</button></p>`;
    panel.before(header);
    const managed = panel.querySelector('#managed-room-panel');
    const serverFields = panel.querySelector('#sync-server-url')?.closest('.form-row');
    const serverActions = panel.querySelector('#sync-connect-btn')?.parentElement;
    const original = [managed, serverFields, serverActions].filter(Boolean)
        .map(element => ({ element, hidden: element.hidden }));
    const managedOpen = managed?.open;
    const setMethod = method => {
        if (managed) { managed.hidden = method !== 'managed'; managed.open = method === 'managed'; }
        if (serverFields) serverFields.hidden = method !== 'server';
        if (serverActions) serverActions.hidden = method !== 'server';
        header.querySelectorAll('[data-join-method]').forEach(button => {
            const selected = button.dataset.joinMethod === method;
            button.setAttribute('aria-pressed', String(selected));
            button.classList.toggle('btn-primary', selected);
            button.classList.toggle('btn-secondary', !selected);
        });
    };
    header.querySelectorAll('[data-join-method]').forEach(button => {
        button.addEventListener('click', () => setMethod(button.dataset.joinMethod));
    });
    header.querySelector('[data-all-settings]').addEventListener('click', () => {
        [...siblings, ...original].forEach(({ element, hidden }) => { element.hidden = hidden; });
        if (managed) managed.open = managedOpen;
        header.remove();
        const heading = host.querySelector('h1, h2, h3');
        if (heading) { heading.tabIndex = -1; heading.focus(); }
    });
    linkFieldLabels(panel);
    for (const id of ['sync-status', 'managed-room-status']) {
        const status = panel.querySelector('#' + id);
        if (status) { status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); }
    }
    setMethod('server');
    const heading = header.querySelector('h1');
    heading.tabIndex = -1;
    heading.focus();
}
