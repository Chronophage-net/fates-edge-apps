// modules/ui.js
/**
 * UI Orchestrator for the Whiteboard.
 * Holds the DOM references, event bindings, and high‑level UI state.
 * Delegates all core logic to the other modules.
 */
import { cellDistance, cellsToBand, leftCloseOf, BAND_LABEL } from './range.js';
import { arrangeWorkspace, updateToolHelp, openNoteEditor } from './workspace.js';
import { t as i18nText } from '@core/i18n.js';
import { state, setContainer, setCanvas, setCtx, playerViewActive, setPlayerViewActive, getActiveSheet, setCurrentTool as setSharedTool, setTableModeActive as setSharedTableMode } from './state.js';
import { loadWhiteboardData, saveWhiteboardData, setupWebSocketSync, forceSync, onActivate, onDeactivate } from './persistence.js';
import { renderSheetTabs, addSheet, renameSheet, duplicateSheet, deleteSheet, switchToSheet } from './sheets.js';
import { renderLayersPanel, toggleLayersPanel } from './layers.js';
import { undo, redo, pushUndoSnapshot } from './undo.js';
import { drawArrow, drawPolygonShape, drawStroke, initCanvas, renderOverlay, renderPingMarker, restoreDrawings, snapToGrid, updateStats } from './renderer.js';
import { drawFogOfWar, paintFogCell } from './fog.js';
import {
    toggleGridCombat, renderGridCombat, addGridToken, clearGridTokens, toggleKonreh, importFromTracker, syncRangeFromGrid, updateTrackerLinkStatusUI,
    isGridCombatActive, isKonrehActive, canControlFog, setSpeakingNames
} from './combat.js';
import { populateRoster, toggleRosterPanel, handleRosterDrop } from './roster.js';
import { maybeShowOnboarding, showOnboardingModal, hideOnboardingModal } from './onboarding.js';
import { showToast } from '@components/Toast.js';
import { escHtml } from '@core/utils.js';
import { isConnectedToServer, sendMessage } from '@core/websocket.js';
import { onVoiceClientsChanged } from '@features/vtt/voice.js';
import { openKonrehModal } from '@features/kon-reh/index.js';
import { initKonrehVttBridge, challengeToKonreh } from '@features/kon-reh/vtt-bridge.js';
import { openTollVeilModal } from '@features/kon-reh/toll-and-veil.js';
import { initTollVeilVttBridge, openTollVeilTable } from '@features/kon-reh/toll-veil-vtt-bridge.js';

// Wire the Kon'reh <-> VTT bridge's incoming-event listener once, at
// module load, so a challenge can arrive even before the Whiteboard
// panel itself has been opened this session.
initKonrehVttBridge();
initTollVeilVttBridge();
import { logRecordingEvent } from '@core/media.js';
import { activeLayerId } from './layers.js';
import { getCharacters as getCoreCharacters } from '@core/state.js';

// ============================================================
// WHITEBOARD → VTT CHAT BRIDGE
// ============================================================
// Board-only events (pings, fog reveals/hides, scene transitions) are easy
// to miss for anyone not looking at the Whiteboard tab right now. This posts
// a short system notice into VTT chat for the events players most need to
// see (see attachEvents()/handlePing() below for call sites). Best-effort:
// if the VTT module hasn't been loaded this session, it silently no-ops
// rather than forcing a load.

function getWhiteboardSenderName() {
    try {
        const chars = getCoreCharacters() || [];
        const active = chars.find(c => c.active !== false);
        return active?.name || 'Whiteboard';
    } catch (e) {
        return 'Whiteboard';
    }
}

function postToVTTChat(text) {
    import('@features/vtt/index.js')
        .then(module => {
            if (module.addChatMessage && typeof module.addChatMessage === 'function') {
                module.addChatMessage({ text, sender: 'Whiteboard', system: true });
            } else if (module.sendMessage && typeof module.sendMessage === 'function') {
                module.sendMessage(text, 'Whiteboard', 'all', { system: true });
            }
        })
        .catch(err => {
            console.debug('[Whiteboard] VTT chat bridge skipped:', err?.message);
        });
}

// ============================================================
// UI STATE
// ============================================================

let currentTool = 'pen';
let currentColor = '#d4af37';
let currentSize = 3;
let currentOpacity = 1;
let tableModeActive = false;
let polygonSides = 6;
let polygonStarRatio = 0;

// Drawing state
let isDrawing = false;
let lastX = 0, lastY = 0;
let shapeStart = null;
let rulerStart = null, rulerEnd = null;
let fogWallStart = null;

// Drag state (tokens, lights, notes, images, character tokens)
let isDraggingToken = false;
let draggedToken = null;
let tokenStartPos = null;
let isDraggingLight = false;
let draggedLight = null;
let isDraggingObject = false;
let draggedObject = null;
let draggedObjectType = null;

// Voice & GM role
let voiceUnsub = null;
let eventController = null;

// Export UI state for other modules
export { currentTool, currentColor, currentSize, currentOpacity, tableModeActive };
export function getCurrentTool() { return currentTool; }
export function setCurrentTool(t) { currentTool = t; }
export function setCurrentColor(c) { currentColor = c; }
export function setCurrentSize(s) { currentSize = s; }
export function setCurrentOpacity(o) { currentOpacity = o; }
export function setTableModeActive(v) { tableModeActive = v; setSharedTableMode(v); }
export function getPlayerViewActive() { return playerViewActive; }

// ============================================================
// PLAYER VIEW
// ============================================================

export function togglePlayerView() {
    const newVal = !playerViewActive;
    setPlayerViewActive(newVal);
    const btn = document.getElementById('whiteboard-player-view');
    if (btn) {
        btn.textContent = newVal ? '👁️ Player View ON' : '👁️ Player View';
        btn.className = newVal ? 'btn btn-sm btn-danger' : 'btn btn-sm btn-secondary';
    }
    restoreDrawings();
    renderOverlay();
    renderLayersPanel();
    showToast(playerViewActive ? 'Previewing what players see (GM layers hidden)' : 'Player View off', 'info');
}

// ============================================================
// TABLE MODE
// ============================================================

export function toggleTableMode() {
    tableModeActive = !tableModeActive;
    setSharedTableMode(tableModeActive);
    applyTableMode();
    showToast(tableModeActive ? '🖥️ Table Mode — board maximized' : 'Table Mode off', 'info');
}

function applyTableMode() {
    document.getElementById('whiteboard-modern-layout')?.classList.toggle('wb-table-mode', tableModeActive);
    const header = document.getElementById('whiteboard-header');
    const toolbar = document.getElementById('whiteboard-toolbar');
    const sheetTabs = document.getElementById('whiteboard-sheet-tabs');
    const controlsBar = document.getElementById('whiteboard-controls-bar');
    const layersPanel = document.getElementById('whiteboard-layers-panel');
    const containerEl = document.getElementById('whiteboard-canvas-container');
    const toggleBtn = document.getElementById('whiteboard-table-mode');
    const offlineOverlay = document.getElementById('whiteboard-offline-overlay');

    if (header) header.style.display = tableModeActive ? 'none' : '';
    if (toolbar) toolbar.style.display = tableModeActive ? 'none' : '';
    if (sheetTabs) sheetTabs.style.display = tableModeActive ? 'none' : 'flex';
    if (controlsBar) controlsBar.style.display = tableModeActive ? 'none' : '';
    if (offlineOverlay) offlineOverlay.style.display = tableModeActive ? 'none' : (isConnectedToServer() ? 'none' : 'flex');
    if (layersPanel && tableModeActive) layersPanel.style.display = 'none';
    if (toggleBtn) toggleBtn.textContent = tableModeActive ? '🖥️ Exit Table Mode' : '🖥️ Table Mode';
    if (containerEl) containerEl.style.height = tableModeActive ? '92vh' : '65vh';

    const legend = document.getElementById('grid-combat-legend');
    if (legend) legend.style.fontSize = tableModeActive ? '0.95rem' : '0.65rem';

    initCanvas();
    restoreDrawings();
    renderOverlay();
}

// ============================================================
// LIGHTS PANEL
// ============================================================

function renderLightsPanel() {
    const panel = document.getElementById('whiteboard-lights-panel');
    if (!panel) return;
    const fog = state.gridCombat?.fogOfWar;
    const lights = fog?.lightSources || [];
    if (lights.length === 0) {
        panel.innerHTML = `<div class="text-muted text-sm" data-i18n="feature.whiteboard.modules.ui.noLightSourcesPlacedUseTheLight">No light sources placed. Use the 💡 Light tool to add one.</div>`;
        return;
    }
    const cellSize = state.gridCombat.cellSize || 40;
    panel.innerHTML = `
        <div class="flex-between mb-1">
            <span class="text-gold font-bold text-sm">💡 Light Sources (${lights.length})</span>
            <button class="btn btn-xs btn-ghost" id="lights-panel-close">✕</button>
        </div>
        <div style="max-height:200px;overflow-y:auto;">
            ${lights.map((light, idx) => `
                <div class="flex gap-2 flex-center" style="padding:4px 0; border-bottom:1px solid var(--border);">
                    <span style="display:inline-block;width:16px;height:16px;border-radius:50%;background:${light.color || 'rgba(255,220,150,0.25)'};border:1px solid var(--gold);"></span>
                    <label class="text-muted text-xs" title="Radius in cells" data-i18n-attr="title:feature.whiteboard.modules.ui.radiusInCells">R:</label>
                    <input type="range" min="1" max="20" step="0.5" value="${light.radius / cellSize}" 
                           data-light-idx="${idx}" data-prop="radius" style="width:60px;" aria-label="Radius in cells for light ${idx + 1}" />
                    <span class="text-xs">${(light.radius / cellSize).toFixed(1)}</span>
                    <label class="text-muted text-xs" data-i18n="feature.whiteboard.modules.ui.int">Int:</label>
                    <input type="range" min="0.1" max="1" step="0.05" value="${light.intensity ?? 1}" 
                           data-light-idx="${idx}" data-prop="intensity" style="width:50px;" aria-label="Intensity for light ${idx + 1}" />
                    <span class="text-xs">${(light.intensity ?? 1).toFixed(2)}</span>
                    <input type="color" value="${rgbToHex(light.color)}" data-light-idx="${idx}" data-prop="color" style="width:24px;height:24px;padding:0;border:none;background:none;cursor:pointer;" aria-label="Color for light ${idx + 1}" />
                    <button class="btn btn-xs btn-danger" data-light-idx="${idx}" data-action="delete-light">✕</button>
                </div>
            `).join('')}
        </div>
    `;

    panel.querySelectorAll('input[data-prop]').forEach(inp => {
        inp.addEventListener('input', (e) => {
            const idx = parseInt(e.target.dataset.lightIdx, 10);
            const prop = e.target.dataset.prop;
            const fog = state.gridCombat.fogOfWar;
            if (!fog || !fog.lightSources[idx]) return;
            let val = parseFloat(e.target.value);
            if (prop === 'radius') val = val * cellSize;
            fog.lightSources[idx][prop] = val;
            if (prop === 'color') {
                const hex = e.target.value;
                const r = parseInt(hex.slice(1,3), 16), g = parseInt(hex.slice(3,5), 16), b = parseInt(hex.slice(5,7), 16);
                fog.lightSources[idx].color = `rgba(${r},${g},${b},0.25)`;
            }
            saveWhiteboardData();
            restoreDrawings();
            renderGridCombat();
            if (prop === 'radius') {
                const label = e.target.parentElement.querySelector('span.text-xs');
                if (label) label.textContent = (val / cellSize).toFixed(1);
            }
        });
    });

    panel.querySelectorAll('[data-action="delete-light"]').forEach(btn => {
        btn.addEventListener('click', () => {
            const idx = parseInt(btn.dataset.lightIdx, 10);
            const fog = state.gridCombat.fogOfWar;
            if (!fog || !fog.lightSources[idx]) return;
            fog.lightSources.splice(idx, 1);
            saveWhiteboardData();
            renderLightsPanel();
            restoreDrawings();
            renderGridCombat();
        });
    });

    panel.querySelector('#lights-panel-close')?.addEventListener('click', () => {
        panel.style.display = 'none';
    });
}

function rgbToHex(rgba) {
    if (!rgba) return '#d4af37';
    const match = rgba.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (!match) return '#d4af37';
    const r = parseInt(match[1], 10), g = parseInt(match[2], 10), b = parseInt(match[3], 10);
    return '#' + [r,g,b].map(c => c.toString(16).padStart(2,'0')).join('');
}

// ============================================================
// FOG TOOLBAR VISIBILITY
// ============================================================

export function renderVttCombatToolbar() {
    const fog = state.gridCombat?.fogOfWar;
    const showFog = !isKonrehActive() && canControlFog();

    const fogToggle = document.getElementById('whiteboard-fog-toggle');
    const fogMode = document.getElementById('whiteboard-fog-mode');
    const darknessSlider = document.getElementById('whiteboard-fog-darkness');
    const darknessLabel = document.getElementById('whiteboard-darkness-value');
    const manageLightsBtn = document.getElementById('whiteboard-manage-lights');

    if (fogToggle) {
        fogToggle.style.display = showFog ? 'inline-block' : 'none';
        fogToggle.textContent = fog?.enabled ? '🌫️ Fog ON' : '🌫️ Fog OFF';
        fogToggle.className = fog?.enabled ? 'btn btn-sm btn-danger' : 'btn btn-sm btn-secondary';
    }
    if (fogMode) fogMode.style.display = showFog ? 'inline-block' : 'none';
    if (darknessSlider) {
        darknessSlider.style.display = showFog ? 'inline-block' : 'none';
        if (fog) {
            darknessSlider.value = fog.darkness;
            if (darknessLabel) darknessLabel.textContent = i18nText("feature.whiteboard.modules.ui.value", { value0: Math.round(fog.darkness * 100) }, "{{value0}}%");
        }
    }
    if (manageLightsBtn) {
        // Only gated on permission, not on fog.enabled — a GM should be able
        // to pre-place light sources before flipping fog on.
        manageLightsBtn.style.display = showFog ? 'inline-block' : 'none';
    }

    // These are gated on permission alone (showFog), not on fog.enabled.
    // Requiring fog to already be on before the tools that turn fog on
    // become clickable was a dead end — clicking any of them now turns fog
    // on automatically (see the tool-button handler in attachEvents).
    const fogTools = document.querySelectorAll('[data-tool="fog-reveal"], [data-tool="fog-hide"], [data-tool="fog-wall"], [data-tool="fog-light"]');
    fogTools.forEach(btn => {
        const enabled = showFog;
        btn.disabled = !enabled;
        btn.style.opacity = enabled ? '1' : '0.4';
        btn.style.pointerEvents = enabled ? 'auto' : 'none';
        const baseTitle = (btn.title || '').replace(/ \(GM only\)$/, '');
        btn.title = enabled ? baseTitle : `${baseTitle} (GM only)`;
    });

    if (!fog?.enabled && ['fog-reveal','fog-hide','fog-wall','fog-light'].includes(currentTool)) {
        currentTool = 'pen';
        setSharedTool(currentTool);
        document.querySelectorAll('.btn[data-tool]').forEach(b => b.className = 'btn btn-sm btn-secondary');
        const penBtn = document.querySelector('.btn[data-tool="pen"]');
        if (penBtn) penBtn.className = 'btn btn-sm btn-gold';
        const canvasEl = document.getElementById('whiteboard-canvas');
        if (canvasEl) canvasEl.style.cursor = 'crosshair';
    }

    if (manageLightsBtn) {
        manageLightsBtn.onclick = () => {
            const panel = document.getElementById('whiteboard-lights-panel');
            if (!panel) return;
            const isVisible = panel.style.display !== 'none';
            panel.style.display = isVisible ? 'none' : 'block';
            if (!isVisible) renderLightsPanel();
        };
    }

    const legend = document.getElementById('fog-legend');
    if (legend) legend.style.display = (fog?.enabled && !isKonrehActive()) ? 'block' : 'none';
}

// ============================================================
// MAIN RENDER
// ============================================================

export function render(el) {
    setContainer(el);
    loadWhiteboardData();

    const isConnected = isConnectedToServer();
    el.innerHTML = `
        <div id="whiteboard-modern-layout" class="whiteboard-modern-layout flex flex-col gap-2">
            <header class="flex-between" id="whiteboard-header">
                <div>
                    <h1 class="page-title" data-i18n="feature.whiteboard.modules.ui.campaignWhiteboard">Campaign Whiteboard</h1>
                    <p class="page-sub" data-i18n="feature.whiteboard.modules.ui.drawNoteAndPlanYourTacticalEncounters">Draw, note, and plan your tactical encounters visually.</p>
                </div>
                <div class="flex gap-1 flex-center">
                    <span class="status-badge badge ${isConnected ? 'badge-green' : 'badge-red'}">${isConnected ? '🟢 Live' : '📡 Local'}</span>
                    <span class="status-text text-muted text-sm">${isConnected ? 'Real-time sync' : 'Local only'}</span>
                </div>
            </header>

            <div id="whiteboard-offline-overlay" class="panel flex gap-2 flex-center" style="display:${isConnected ? 'none' : 'flex'}; border: 1px solid var(--orange);">
                <span style="font-size: 1.5rem;">📡</span>
                <div class="flex-1">
                    <div class="text-gold font-bold">Local Mode</div>
                    <div class="text-muted text-sm" data-i18n="feature.whiteboard.modules.ui.whiteboardIsSavedLocallyConnectToServer">Whiteboard is saved locally. Connect to server for real-time collaboration.</div>
                </div>
                <button class="btn btn-sm btn-primary" id="whiteboard-connect-btn" data-i18n="feature.whiteboard.modules.ui.connect">🔗 Connect</button>
            </div>

            <div class="panel flex flex-wrap gap-2 wb-toolbar" id="whiteboard-toolbar" style="padding:0.5rem;">
                <!-- Reorganized into collapsible sections (Draw / Fog & Light / Tokens & Combat /
                     View) so the toolbar doesn't sprawl into one long wrapped row. All ids/data-tool
                     attributes are unchanged — attachEvents() below still finds everything by id,
                     so opening/closing a section is purely cosmetic and doesn't affect wiring. -->

                <details class="wb-toolbar-section" open>
                    <summary data-i18n="feature.whiteboard.modules.ui.draw">✏️ Draw</summary>
                    <div class="wb-toolbar-section-body">
                        <div class="flex gap-1 flex-center">
                            <button class="btn btn-sm ${currentTool === 'pen' ? 'btn-gold' : 'btn-secondary'}" data-tool="pen" title="Freehand pen">✏️</button>
                            <button class="btn btn-sm ${currentTool === 'eraser' ? 'btn-gold' : 'btn-secondary'}" data-tool="eraser" title="Eraser">🧹</button>
                            <button class="btn btn-sm ${currentTool === 'line' ? 'btn-gold' : 'btn-secondary'}" data-tool="line" title="Line">📏</button>
                            <button class="btn btn-sm ${currentTool === 'rectangle' ? 'btn-gold' : 'btn-secondary'}" data-tool="rectangle" title="Rectangle">▭</button>
                            <button class="btn btn-sm ${currentTool === 'circle' ? 'btn-gold' : 'btn-secondary'}" data-tool="circle" title="Ellipse">◯</button>
                            <button class="btn btn-sm ${currentTool === 'arrow' ? 'btn-gold' : 'btn-secondary'}" data-tool="arrow" title="Arrow">➜</button>
                            <button class="btn btn-sm ${currentTool === 'polygon' ? 'btn-gold' : 'btn-secondary'}" data-tool="polygon" title="Polygon / Star">⬡</button>
                            <button class="btn btn-sm ${currentTool === 'ruler' ? 'btn-gold' : 'btn-secondary'}" data-tool="ruler" title="Measure (Shift+release to pin)">📐</button>
                            <button class="btn btn-sm ${currentTool === 'select' ? 'btn-gold' : 'btn-secondary'}" data-tool="select" title="Select / Drag / Edit lights">👆</button>
                            <button class="btn btn-sm ${currentTool === 'ping' ? 'btn-gold' : 'btn-secondary'}" data-tool="ping" title="Ping">📍</button>
                        </div>

                        <div class="flex gap-1 flex-center" id="whiteboard-polygon-controls" style="display:${currentTool === 'polygon' ? 'flex' : 'none'};">
                            <label class="text-muted text-sm flex gap-1 flex-center">Sides <input type="number" id="whiteboard-polygon-sides" min="3" max="12" value="${polygonSides}" style="width:44px;" /></label>
                            <label class="text-muted text-sm flex gap-1 flex-center"><input type="checkbox" id="whiteboard-polygon-star" ${polygonStarRatio > 0 ? 'checked' : ''} style="width:auto;" /> Star</label>
                        </div>

                        <div class="flex gap-1 flex-center">
                            <input type="color" id="whiteboard-color" value="${currentColor}" style="width:32px;height:32px;padding:0;border:none;background:none;cursor:pointer;" aria-label="Stroke color" />
                            <input type="range" id="whiteboard-size" min="1" max="20" value="${currentSize}" title="Stroke size" aria-label="Stroke size" style="width:70px;" />
                            <span id="whiteboard-size-value" class="text-xs" style="min-width:20px;">${currentSize}</span>
                            <input type="range" id="whiteboard-opacity" min="0.1" max="1" step="0.05" value="${currentOpacity}" title="Stroke opacity" aria-label="Stroke opacity" style="width:60px;" />
                            <span id="whiteboard-opacity-value" class="text-xs" style="min-width:28px;">${Math.round(currentOpacity * 100)}%</span>
                        </div>

                        <div class="flex gap-1 flex-center">
                            <button class="btn btn-sm btn-secondary" id="whiteboard-undo" title="Undo (Ctrl+Z)" data-i18n-attr="title:feature.whiteboard.modules.ui.undoCtrlZ">↶</button>
                            <button class="btn btn-sm btn-secondary" id="whiteboard-redo" title="Redo (Ctrl+Y)" data-i18n-attr="title:feature.whiteboard.modules.ui.redoCtrlY">↷</button>
                            <label class="text-muted text-sm flex gap-1 flex-center"><input type="checkbox" id="whiteboard-grid" ${state.settings.gridSnap ? 'checked' : ''} style="width:auto;"/> Snap</label>
                        </div>
                    </div>
                </details>

                <details class="wb-toolbar-section">
                    <summary data-i18n="feature.whiteboard.modules.ui.tokensCombat">⚔️ Tokens & Combat</summary>
                    <div class="wb-toolbar-section-body">
                        <div class="flex gap-1 flex-center">
                            <button class="btn btn-sm ${isGridCombatActive() ? 'btn-danger' : 'btn-secondary'}" id="whiteboard-grid-combat">${isGridCombatActive() ? '⚔️ Combat ON' : '⚔️ Combat OFF'}</button>
                            <select id="whiteboard-grid-type" style="${isKonrehActive() ? 'display:none;' : ''}font-size:0.8rem;padding:0.25rem 0.3rem;background:var(--bg2);color:var(--text);border:1px solid var(--border);border-radius:4px;">
                                <option value="square" ${state.gridCombat.gridType === 'square' ? 'selected' : ''}>◻️ Square</option>
                                <option value="hex" ${state.gridCombat.gridType === 'hex' ? 'selected' : ''}>⬡ Hex</option>
                                <option value="isometric" ${state.gridCombat.gridType === 'isometric' ? 'selected' : ''}>◇ Isometric</option>
                            </select>
                            <button class="btn btn-sm btn-secondary" id="whiteboard-add-token" style="${isGridCombatActive() && !isKonrehActive() ? '' : 'display:none;'}">🎯 Add Token</button>
                            <button class="btn btn-sm btn-secondary" id="whiteboard-import-tracker" style="${isGridCombatActive() && !isKonrehActive() ? '' : 'display:none;'}" title="Place the running encounter's combatants; moving a token then sets its range band in the tracker">🔗 Import Tracker</button>
                            <button class="btn btn-sm ${state.gridCombat.showZones ? 'btn-gold' : 'btn-secondary'}" id="whiteboard-close-zones" aria-pressed="${!!state.gridCombat.showZones}" style="${isGridCombatActive() ? '' : 'display:none;'}" title="Show each token's Close range — leaving it without Disengage provokes an opportunity attack">◌ Close range</button>
                            <button class="btn btn-sm btn-ghost" id="whiteboard-band-cells" style="${isGridCombatActive() ? '' : 'display:none;'}" title="How many cells each range band covers on this map">📏 Bands</button>
                            <button class="btn btn-sm ${isKonrehActive() ? 'btn-gold' : 'btn-secondary'}" id="whiteboard-konreh">🌀 Kon'reh</button>
                            <button class="btn btn-sm btn-secondary" id="whiteboard-konreh-challenge" title="Challenge another connected player to a real-time Kon'reh match" style="${isConnectedToServer() ? '' : 'display:none;'}">🌐 Challenge Player</button>
                            <button class="btn btn-sm btn-secondary" id="whiteboard-tollveil" data-i18n="feature.whiteboard.modules.ui.tollVeil">🃏 Toll & Veil</button>
                            <button class="btn btn-sm btn-secondary" id="whiteboard-tollveil-host" title="Host a Toll & Veil table for the group over the existing VTT connection" style="${isConnectedToServer() ? '' : 'display:none;'}">🌐 Host Table</button>
                            <span id="whiteboard-tracker-link-status" class="text-muted text-sm"></span>
                        </div>
                    </div>
                </details>

                <details class="wb-toolbar-section">
                    <summary data-i18n="feature.whiteboard.modules.ui.fogLight">🌫️ Fog & Light</summary>
                    <div class="wb-toolbar-section-body">
                        <div class="flex gap-1 flex-center">
                            <button class="btn btn-sm ${state.gridCombat.fogOfWar?.enabled ? 'btn-danger' : 'btn-secondary'}" id="whiteboard-fog-toggle">${state.gridCombat.fogOfWar?.enabled ? '🌫️ Fog ON' : '🌫️ Fog OFF'}</button>
                            <select id="whiteboard-fog-mode" style="font-size:0.8rem;padding:0.25rem 0.3rem;background:var(--bg2);color:var(--text);border:1px solid var(--border);border-radius:4px;">
                                <option value="manual" ${state.gridCombat.fogOfWar?.mode === 'manual' ? 'selected' : ''}>🖌️ Manual</option>
                                <option value="token-vision" ${state.gridCombat.fogOfWar?.mode === 'token-vision' ? 'selected' : ''}>👁️ Token Vision</option>
                                <option value="line-of-sight" ${state.gridCombat.fogOfWar?.mode === 'line-of-sight' ? 'selected' : ''}>📡 Line of Sight</option>
                            </select>
                            <button class="btn btn-sm btn-secondary" data-tool="fog-reveal" title="Paint revealed areas" data-i18n-attr="title:feature.whiteboard.modules.ui.paintRevealedAreas" data-i18n="feature.whiteboard.modules.ui.reveal">✨ Reveal</button>
                            <button class="btn btn-sm btn-secondary" data-tool="fog-hide" title="Hide areas" data-i18n-attr="title:feature.whiteboard.modules.ui.hideAreas" data-i18n="feature.whiteboard.modules.ui.hide">🌑 Hide</button>
                            <label class="text-muted text-sm flex gap-1 flex-center" title="Brush size for Reveal/Hide, in cells" data-i18n-attr="title:feature.whiteboard.modules.ui.brushSizeForRevealHideInCells">Brush
                                <input type="number" id="whiteboard-fog-brush" min="1" max="5" value="${state.gridCombat.fogOfWar?.fogBrushSize ?? 1}" style="width:36px;" />
                            </label>
                            <button class="btn btn-sm btn-secondary" data-tool="fog-wall" title="Draw LoS wall" data-i18n-attr="title:feature.whiteboard.modules.ui.drawLoSWall" data-i18n="feature.whiteboard.modules.ui.wall">🧱 Wall</button>
                            <button class="btn btn-sm btn-secondary" data-tool="fog-light" title="Place light source" data-i18n-attr="title:feature.whiteboard.modules.ui.placeLightSource" data-i18n="feature.whiteboard.modules.ui.light">💡 Light</button>
                            <label class="text-muted text-sm flex gap-1 flex-center" title="Remember areas tokens have seen (dimmed instead of pitch black)" data-i18n-attr="title:feature.whiteboard.modules.ui.rememberAreasTokensHaveSeenDimmedInstead">
                                <input type="checkbox" id="whiteboard-fog-remember" ${state.gridCombat.fogOfWar?.rememberExplored !== false ? 'checked' : ''} style="width:auto;" /> Remember explored
                            </label>
                            <button class="btn btn-sm btn-ghost" id="whiteboard-fog-clear" title="Clear all fog data" data-i18n-attr="title:feature.whiteboard.modules.ui.clearAllFogData" data-i18n="feature.whiteboard.modules.ui.clearFog">Clear Fog</button>
                        </div>
                        <div class="flex gap-1 flex-center">
                            <label class="text-muted text-sm flex gap-1 flex-center" title="Darkness level" data-i18n-attr="title:feature.whiteboard.modules.ui.darknessLevel">Dark <input type="range" id="whiteboard-fog-darkness" min="0" max="1" step="0.01" value="${state.gridCombat.fogOfWar?.darkness ?? 0.85}" style="width:80px;" aria-label="Fog darkness level" /><span id="whiteboard-darkness-value" class="text-xs" style="min-width:30px;">${Math.round((state.gridCombat.fogOfWar?.darkness ?? 0.85) * 100)}%</span></label>
                            <button class="btn btn-sm btn-secondary" id="whiteboard-manage-lights" data-i18n="feature.whiteboard.modules.ui.manageLights">💡 Manage Lights</button>
                        </div>
                    </div>
                </details>

                <details class="wb-toolbar-section">
                    <summary data-i18n="feature.whiteboard.modules.ui.view">🖥️ View</summary>
                    <div class="wb-toolbar-section-body">
                        <div class="flex gap-1 flex-center">
                            <button class="btn btn-sm btn-secondary" id="whiteboard-toggle-layers" data-i18n="feature.whiteboard.modules.ui.layers">🗂️ Layers</button>
                            <button class="btn btn-sm btn-secondary" id="whiteboard-player-view" data-i18n="feature.whiteboard.modules.ui.playerView">👁️ Player View</button>
                            <button class="btn btn-sm btn-secondary" id="whiteboard-toggle-roster" data-i18n="feature.whiteboard.modules.ui.roster">👥 Roster</button>
                            <button class="btn btn-sm btn-ghost" id="whiteboard-help" title="How to use the Whiteboard" data-i18n-attr="title:feature.whiteboard.modules.ui.howToUseTheWhiteboard" data-i18n="feature.whiteboard.modules.ui.help">❓ Help</button>
                        </div>
                    </div>
                </details>
            </div>

            <div id="whiteboard-lights-panel" class="panel" style="display:none; padding:0.5rem;"></div>
            <div class="panel" id="whiteboard-layers-panel" style="display:none; padding:0.5rem;"></div>
            <div id="whiteboard-roster-panel" class="panel" style="display:none; padding:0.5rem; max-height:300px; overflow-y:auto;"></div>

            <div id="whiteboard-sheet-tabs" style="display:flex; align-items:flex-end; padding-inline-start:4px; margin-bottom:-1px; position:relative; z-index:2;"></div>

            <div class="panel relative overflow-hidden" id="whiteboard-canvas-container" style="height: ${tableModeActive ? '92vh' : '65vh'}; min-height: 400px; padding: 0;">
                <canvas id="whiteboard-canvas" style="width:100%;height:100%;display:block;cursor:crosshair;"></canvas>
                <div id="whiteboard-overlay" style="position:absolute;top:0;inset-inline-start:0;width:100%;height:100%;pointer-events:none;"></div>
                ${!isConnected ? `<div class="absolute flex-center" style="top:50%;left:50%;transform:translate(-50%,-50%);/* rtl-physical: viewport centering */pointer-events:none;opacity:0.1;font-size:4rem;font-weight:bold;color:var(--text3);white-space:nowrap;">LOCAL MODE</div>` : ''}
                <button id="whiteboard-table-mode" title="Maximize board" style="position:absolute; top:10px; inset-inline-end:10px; z-index:30; padding:0.4rem 0.8rem; background:rgba(10,10,15,0.75); color:var(--text); border:1px solid var(--border); border-radius:var(--radius-sm); cursor:pointer; font-size:0.85rem;" data-i18n-attr="title:feature.whiteboard.modules.ui.maximizeBoard">${tableModeActive ? '🖥️ Exit Table Mode' : '🖥️ Table Mode'}</button>
            </div>

            <div class="panel flex gap-1 flex-center" id="whiteboard-controls-bar">
                <button class="btn btn-sm btn-primary" id="whiteboard-add-note" data-i18n="feature.whiteboard.modules.ui.addNote">📝 Add Note</button>
                <button class="btn btn-sm btn-secondary" id="whiteboard-upload-image" data-i18n="feature.whiteboard.modules.ui.uploadMap">🖼️ Upload Map</button>
                <button class="btn btn-sm btn-ghost" id="whiteboard-clear-drawings" data-i18n="feature.whiteboard.modules.ui.clearDraw">🧹 Clear Draw</button>
                <button class="btn btn-sm btn-ghost" id="whiteboard-clear" title="Clear All" data-i18n-attr="title:feature.whiteboard.modules.ui.clearAll" data-i18n="feature.whiteboard.modules.ui.clearAll_snr9n">🗑️ Clear All</button>
                <button class="btn btn-sm btn-gold" id="whiteboard-export" title="Export as Image" data-i18n-attr="title:feature.whiteboard.modules.ui.exportAsImage" data-i18n="feature.whiteboard.modules.ui.export">💾 Export</button>
                <button class="btn btn-sm btn-secondary" id="whiteboard-sync-btn" title="Force sync" data-i18n-attr="title:feature.whiteboard.modules.ui.forceSync" data-i18n="feature.whiteboard.modules.ui.sync">🔄 Sync</button>
                <span class="text-muted whiteboard-stats text-sm flex-1 text-right">${state.drawings.length} drawings, ${state.notes.length} notes, ${state.images.length} images, ${state.characterTokens.length} tokens</span>
            </div>

            <div id="grid-combat-legend" style="position:absolute;bottom:10px;inset-inline-end:10px;background:rgba(10,10,15,0.8);padding:0.3rem 0.6rem;border-radius:var(--radius-sm);font-size:0.65rem;color:var(--text3);display:${isGridCombatActive() ? 'block' : 'none'};border:1px solid var(--border);pointer-events:none;z-index:20;">
                <div>Bands: Close ≤${(state.gridCombat.bandCells?.close) ?? 1} · Near ≤${(state.gridCombat.bandCells?.near) ?? 2} · Reach ≤${(state.gridCombat.bandCells?.reach) ?? 3} · Far ≤${(state.gridCombat.bandCells?.far) ?? 12} cells</div>
                <div><span style="color:var(--red);">◌</span> Close range (leaving it provokes)</div>
                <div id="fog-legend" style="display:${state.gridCombat.fogOfWar?.enabled ? 'block' : 'none'};"><span style="color:rgba(255,220,100,0.8);">💡</span> Light | <span style="color:rgba(196,90,90,0.8);">🧱</span> LoS Wall</div>
            </div>
        </div>
    `;

    arrangeWorkspace(el, currentTool);

    // ── Initialise canvas ──
    initCanvas();
    renderOverlay();
    restoreDrawings();

    // ── Attach events ──
    attachEvents();

    // ── Set up sync ──
    setupWebSocketSync();

    // ── Render sheets, layers, etc. ──
    renderSheetTabs();
    renderLayersPanel();
    renderLightsPanel();
    renderVttCombatToolbar();
    populateRoster();

    // ── Voice speaking state ──
    if (voiceUnsub) voiceUnsub();
    voiceUnsub = onVoiceClientsChanged((clients) => {
        const names = new Set((clients || []).filter(c => c.speaking).map(c => (c.name || '').toLowerCase()));
        setSpeakingNames(names);
        if (isGridCombatActive()) { restoreDrawings(); renderGridCombat(); }
    });

    if (isGridCombatActive()) renderGridCombat();
    applyTableMode();

    // ── Save refs ──
    const canvasEl = document.getElementById('whiteboard-canvas');
    setCanvas(canvasEl);
    if (canvasEl) setCtx(canvasEl.getContext('2d'));
    setContainer(el);

    // ── First-time intro wizard ──
    maybeShowOnboarding();
}

// ============================================================
// EVENT BINDINGS (full, as in original)
// ============================================================

export function attachEvents() {
    eventController?.abort();
    eventController = new AbortController();
    const signal = eventController.signal;
    // ── Connect button ──
    document.getElementById('whiteboard-connect-btn')?.addEventListener('click', () => {
        import('@core/websocket.js').then(ws => ws.default.initWebSocket()).catch(() => {});
    });

    // ── Tool buttons ──
    document.querySelectorAll('.btn[data-tool]').forEach(btn => {
        btn.addEventListener('click', () => {
            const tool = btn.dataset.tool;

            if (['fog-reveal', 'fog-hide', 'fog-wall', 'fog-light'].includes(tool)) {
                if (!canControlFog()) {
                    showToast(i18nText("feature.whiteboard.modules.ui.onlyTheGMCanEditFogOf", null, "Only the GM can edit fog of war"), 'warning');
                    return;
                }
                const fog = state.gridCombat.fogOfWar;
                if (fog && !fog.enabled) {
                    fog.enabled = true;
                    saveWhiteboardData();
                    renderVttCombatToolbar();
                    restoreDrawings();
                    renderGridCombat();
                    showToast(i18nText("feature.whiteboard.modules.ui.fogOfWarEnabled", null, "🌫️ Fog of War enabled"), 'success');
                }
            }

            document.querySelectorAll('.btn[data-tool]').forEach(b => b.className = 'btn btn-sm btn-secondary');
            btn.className = 'btn btn-sm btn-gold';
            currentTool = tool;
            updateToolHelp(tool);
            setCurrentTool(currentTool);
            setSharedTool(currentTool);
            const canvasEl = document.getElementById('whiteboard-canvas');
            if (canvasEl) canvasEl.style.cursor = currentTool === 'select' ? 'grab' : 'crosshair';
            const polyControls = document.getElementById('whiteboard-polygon-controls');
            if (polyControls) polyControls.style.display = currentTool === 'polygon' ? 'flex' : 'none';
            renderOverlay();
        });
    });

    // ── Polygon controls ──
    document.getElementById('whiteboard-polygon-sides')?.addEventListener('input', (e) => {
        const n = parseInt(e.target.value, 10);
        polygonSides = isNaN(n) ? 6 : Math.max(3, Math.min(12, n));
    });
    document.getElementById('whiteboard-polygon-star')?.addEventListener('change', (e) => {
        polygonStarRatio = e.target.checked ? 0.5 : 0;
    });

    // ── Stroke options ──
    document.getElementById('whiteboard-color')?.addEventListener('input', (e) => {
        currentColor = e.target.value;
        setCurrentColor(currentColor);
    });
    document.getElementById('whiteboard-size')?.addEventListener('input', (e) => {
        currentSize = parseInt(e.target.value);
        setCurrentSize(currentSize);
        const sizeLabel = document.getElementById('whiteboard-size-value');
        if (sizeLabel) sizeLabel.textContent = String(currentSize);
    });
    document.getElementById('whiteboard-opacity')?.addEventListener('input', (e) => {
        currentOpacity = parseFloat(e.target.value);
        setCurrentOpacity(currentOpacity);
        const opacityLabel = document.getElementById('whiteboard-opacity-value');
        if (opacityLabel) opacityLabel.textContent = i18nText("feature.whiteboard.modules.ui.value", { value0: Math.round(currentOpacity * 100) }, "{{value0}}%");
    });
    document.getElementById('whiteboard-grid')?.addEventListener('change', (e) => {
        state.settings.gridSnap = e.target.checked;
        saveWhiteboardData();
    });

    // ── Grid & Combat ──
    document.getElementById('whiteboard-grid-combat')?.addEventListener('click', toggleGridCombat);
    document.getElementById('whiteboard-add-token')?.addEventListener('click', addGridToken);
    document.getElementById('whiteboard-grid-type')?.addEventListener('change', (e) => {
        state.gridCombat.gridType = e.target.value;
        state.settings.gridType = e.target.value;
        saveWhiteboardData();
        restoreDrawings();
        renderGridCombat();
        showToast(i18nText("feature.whiteboard.modules.ui.gridTypeSetToValue", { value0: e.target.value }, "Grid type set to {{value0}}"), 'info');
    });
    document.getElementById('whiteboard-import-tracker')?.addEventListener('click', importFromTracker);
    document.getElementById('whiteboard-close-zones')?.addEventListener('click', (e) => {
        state.gridCombat.showZones = !state.gridCombat.showZones;
        e.currentTarget.className = `btn btn-sm ${state.gridCombat.showZones ? 'btn-gold' : 'btn-secondary'}`;
        e.currentTarget.setAttribute('aria-pressed', String(state.gridCombat.showZones));
        saveWhiteboardData(); restoreDrawings(); renderGridCombat();
    });
    document.getElementById('whiteboard-band-cells')?.addEventListener('click', () => {
        const current = { close: 1, near: 2, reach: 3, far: 12, ...(state.gridCombat.bandCells || {}) };
        const answer = prompt('Cells each band reaches on this map — Close, Near, Reach, Far (anything beyond Far is Absent):', `${current.close}, ${current.near}, ${current.reach}, ${current.far}`);
        if (!answer) return;
        const [close, near, reach, far] = answer.split(/[,\s]+/).map(n => parseInt(n, 10));
        if (![close, near, reach, far].every(Number.isInteger) || !(close >= 0 && close < near && near < reach && reach < far)) {
            showToast('Enter four whole numbers that increase, e.g. 1, 2, 3, 12.', 'error');
            return;
        }
        state.gridCombat.bandCells = { close, near, reach, far };
        saveWhiteboardData(); restoreDrawings(); renderGridCombat();
        for (const token of state.gridCombat.tokens || []) if (token.combatantName) syncRangeFromGrid(token);
        const legend = document.getElementById('grid-combat-legend');
        if (legend?.firstElementChild) legend.firstElementChild.textContent = `Bands: Close ≤${close} · Near ≤${near} · Reach ≤${reach} · Far ≤${far} cells`;
        showToast(`Bands set: Close ≤${close}, Near ≤${near}, Reach ≤${reach}, Far ≤${far} cells.`, 'success');
    });
    updateTrackerLinkStatusUI();
    document.getElementById('whiteboard-konreh')?.addEventListener('click', () => {
        openKonrehModal();
        postToVTTChat(`🌀 ${getWhiteboardSenderName()} opened Kon'reh on the Whiteboard.`);
    });
    // NEW: real-time 2-player Kon'reh over the existing VTT connection —
    // see js/features/kon-reh/vtt-bridge.js for the pairing protocol.
    document.getElementById('whiteboard-konreh-challenge')?.addEventListener('click', () => {
        const name = getWhiteboardSenderName();
        const started = challengeToKonreh(name);
        if (started) {
            postToVTTChat(`🌀🌐 ${name} is challenging the table to a real-time game of Kon'reh! Anyone else can accept from the banner that just appeared.`);
        } else {
            showToast(i18nText("feature.whiteboard.modules.ui.canTStartAChallengeRightNow", null, "Can't start a challenge right now (not connected, or already in a match)."), 'error');
        }
    });

    // ── Toll & Veil ──
    document.getElementById('whiteboard-tollveil')?.addEventListener('click', () => {
        openTollVeilModal({});
        postToVTTChat(`🃏 ${getWhiteboardSenderName()} opened Toll & Veil on the Whiteboard.`);
    });
    // Host a real multi-seat table over the existing VTT connection —
    // see js/features/kon-reh/toll-veil-vtt-bridge.js for the lobby protocol.
    document.getElementById('whiteboard-tollveil-host')?.addEventListener('click', () => {
        const name = getWhiteboardSenderName();
        const seatsInput = window.prompt(i18nText("feature.whiteboard.modules.ui.howManySeats35", null, "How many seats (3-5)?"), '4');
        const numSeats = Math.min(5, Math.max(3, parseInt(seatsInput, 10) || 3));
        const stakeChoice = (window.prompt(i18nText("feature.whiteboard.modules.ui.stakesTypePointsDefaultXpOrString", null, "Stakes — type \"points\" (default), \"xp\", or \"string\":"), 'points') || 'points').trim().toLowerCase();
        let stakeConfig = { mode: 'points' };
        if (stakeChoice === 'xp') {
            const capInput = window.prompt(i18nText("feature.whiteboard.modules.ui.xpWagerCapPerPlayer", null, "XP wager cap per player:"), '2');
            stakeConfig = { mode: 'xp', xpCap: Math.max(1, parseInt(capInput, 10) || 1) };
        } else if (stakeChoice === 'string') {
            const risk = window.prompt('Choose the story promise: favor (one small, safe favor), rumor (a useful rumor chosen by its teller), or passage (an introduction or contact lead). Everyone can review it before joining.', 'favor');
            if (risk === null) return;
            const storyRisk = risk.trim().toLowerCase();
            if (!['favor', 'rumor', 'passage'].includes(storyRisk)) {
                showToast('Choose favor, rumor, or passage to host a story-stakes table.', 'error');
                return;
            }
            stakeConfig = { mode: 'string', storyRisk };
        }
        const started = openTollVeilTable({ hostName: name, numSeats, stakeConfig });
        if (started) {
            showToast(i18nText("feature.whiteboard.modules.ui.tollVeilTableOpenedWaitingForPlayers", null, "Toll & Veil table opened — waiting for players to join."), 'info');
        } else {
            showToast(i18nText("feature.whiteboard.modules.ui.canTHostATableRightNow", null, "Can't host a table right now (not connected, or already hosting/in one)."), 'error');
        }
    });

    // ── Clear / Export / Notes / Images ──
    document.getElementById('whiteboard-clear')?.addEventListener('click', clearWhiteboardAll);
    document.getElementById('whiteboard-export')?.addEventListener('click', exportWhiteboard);
    document.getElementById('whiteboard-add-note')?.addEventListener('click', addWhiteboardNote);
    document.getElementById('whiteboard-upload-image')?.addEventListener('click', uploadWhiteboardImage);
    document.getElementById('whiteboard-clear-drawings')?.addEventListener('click', clearWhiteboardDrawings);
    document.getElementById('whiteboard-sync-btn')?.addEventListener('click', forceSync);
    document.getElementById('whiteboard-undo')?.addEventListener('click', undo);
    document.getElementById('whiteboard-redo')?.addEventListener('click', redo);
    document.getElementById('whiteboard-toggle-layers')?.addEventListener('click', toggleLayersPanel);
    document.getElementById('whiteboard-player-view')?.addEventListener('click', togglePlayerView);
    document.getElementById('whiteboard-table-mode')?.addEventListener('click', toggleTableMode);
    document.getElementById('whiteboard-toggle-roster')?.addEventListener('click', toggleRosterPanel);
    document.getElementById('whiteboard-help')?.addEventListener('click', () => showOnboardingModal());

    // ── Fog controls ──
    document.getElementById('whiteboard-fog-toggle')?.addEventListener('click', () => {
        const fog = state.gridCombat.fogOfWar;
        if (!fog) return;
        fog.enabled = !fog.enabled;
        saveWhiteboardData();
        renderVttCombatToolbar();
        restoreDrawings();
        renderGridCombat();
        showToast(fog.enabled ? '🌫️ Fog of War enabled' : '🌫️ Fog of War disabled', fog.enabled ? 'success' : 'info');
        postToVTTChat(fog.enabled ? '🌫️ The GM enabled Fog of War on the map.' : '🌫️ The GM disabled Fog of War on the map.');
    });

    document.getElementById('whiteboard-fog-mode')?.addEventListener('change', (e) => {
        if (!state.gridCombat.fogOfWar) return;
        state.gridCombat.fogOfWar.mode = e.target.value;
        saveWhiteboardData();
        restoreDrawings();
        renderGridCombat();
        showToast(i18nText("feature.whiteboard.modules.ui.fogModeValue", { value0: e.target.value }, "Fog mode: {{value0}}"), 'info');
    });

    document.getElementById('whiteboard-fog-darkness')?.addEventListener('input', (e) => {
        if (!state.gridCombat.fogOfWar) return;
        state.gridCombat.fogOfWar.darkness = parseFloat(e.target.value);
    });
    document.getElementById('whiteboard-fog-darkness')?.addEventListener('change', (e) => {
        if (!state.gridCombat.fogOfWar) return;
        state.gridCombat.fogOfWar.darkness = parseFloat(e.target.value);
        saveWhiteboardData();
    });

    document.getElementById('whiteboard-fog-clear')?.addEventListener('click', () => {
        const fog = state.gridCombat.fogOfWar;
        if (!fog) return;
        if (!confirm(i18nText("feature.whiteboard.modules.ui.clearAllFogDataRevealedAreasLight", null, "Clear all fog data (revealed areas, light sources, walls, and explored memory)?"))) return;
        fog.revealed = [];
        fog.lightSources = [];
        fog.walls = [];
        fog.explored = [];
        saveWhiteboardData();
        restoreDrawings();
        renderGridCombat();
        showToast(i18nText("feature.whiteboard.modules.ui.fogDataCleared", null, "🌫️ Fog data cleared"), 'info');
        postToVTTChat('🌫️ The GM cleared all fog data on the map.');
    });

    document.getElementById('whiteboard-fog-brush')?.addEventListener('input', (e) => {
        if (!state.gridCombat.fogOfWar) return;
        const n = parseInt(e.target.value, 10);
        state.gridCombat.fogOfWar.fogBrushSize = isNaN(n) ? 1 : Math.max(1, Math.min(5, n));
        saveWhiteboardData();
    });

    document.getElementById('whiteboard-fog-remember')?.addEventListener('change', (e) => {
        if (!state.gridCombat.fogOfWar) return;
        state.gridCombat.fogOfWar.rememberExplored = e.target.checked;
        saveWhiteboardData();
        restoreDrawings();
        renderGridCombat();
    });

    // GM role updates now come through the real 'gm_role_update' WebSocket
    // event, handled centrally in persistence.js's setupWebSocketSync — the
    // DOM 'gmRoleUpdate' CustomEvent this used to listen for was never
    // actually dispatched anywhere in the app.

    // ── Light source double-click edit ──
    const canvasEl = document.getElementById('whiteboard-canvas');
    if (canvasEl) {
        canvasEl.addEventListener('dblclick', (e) => {
            if (currentTool !== 'select' || !canControlFog()) return;
            const fog = state.gridCombat?.fogOfWar;
            if (!fog?.enabled) return;
            const rect = canvasEl.getBoundingClientRect();
            const x = e.clientX - rect.left, y = e.clientY - rect.top;
            const idx = fog.lightSources.findIndex(ls => {
                const dx = x - ls.x, dy = y - ls.y;
                return Math.sqrt(dx*dx + dy*dy) < 20;
            });
            if (idx === -1) return;
            const panel = document.getElementById('whiteboard-lights-panel');
            if (panel) {
                panel.style.display = 'block';
                renderLightsPanel();
                const rows = panel.querySelectorAll('[data-light-idx]');
                if (rows[idx]) {
                    rows[idx].closest('div')?.scrollIntoView({ block: 'center' });
                    rows[idx].closest('div')?.style.setProperty('background', 'rgba(212,175,55,0.2)');
                }
            }
        });

        // ── Canvas drag-drop for roster tokens ──
        canvasEl.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
        });

        canvasEl.addEventListener('drop', (e) => {
            e.preventDefault();
            handleRosterDrop(e);
        });

        // ── Canvas mouse/touch events for drawing ──
        canvasEl.addEventListener('pointerdown', e => {
            if (e.button !== 0 || !e.isPrimary) return;
            e.preventDefault();
            canvasEl.setPointerCapture(e.pointerId);
            startDrawing(e);
        });
        canvasEl.addEventListener('pointermove', e => { if(e.isPrimary) draw(e); });
        const finish = e => {
            if (!e.isPrimary) return;
            endDrawing(e);
            if(canvasEl.hasPointerCapture(e.pointerId)) canvasEl.releasePointerCapture(e.pointerId);
        };
        canvasEl.addEventListener('pointerup', finish);
        canvasEl.addEventListener('pointercancel', finish);

        // ── Hover cursor for lights ──
        canvasEl.addEventListener('mousemove', (e) => {
            if (currentTool !== 'select') return;
            const rect = canvasEl.getBoundingClientRect();
            const x = e.clientX - rect.left, y = e.clientY - rect.top;
            const fog = state.gridCombat?.fogOfWar;
            if (!fog?.enabled || !canControlFog()) {
                canvasEl.style.cursor = 'grab';
                return;
            }
            const light = (fog.lightSources || []).find(ls => {
                const dx = x - ls.x, dy = y - ls.y;
                return Math.sqrt(dx*dx + dy*dy) < 20;
            });
            if (light) {
                canvasEl.style.cursor = 'pointer';
                canvasEl.title = 'Double-click to edit light';
            } else {
                canvasEl.style.cursor = 'grab';
                canvasEl.title = '';
            }
        });
    }

    // ── Window resize ──
    window.addEventListener('resize', () => {
        initCanvas();
        restoreDrawings();
        renderOverlay();
    }, { signal });

    // ── Keyboard shortcuts ──
    window.addEventListener('keydown', (e) => {
        if (e.target.closest?.('input, textarea, select, [contenteditable="true"]') || document.querySelector('dialog[open]')) return;
        const key = e.key.toLowerCase();
        if ((e.ctrlKey || e.metaKey) && key === 'z' && !e.shiftKey) {
            e.preventDefault();
            undo();
        } else if ((e.ctrlKey || e.metaKey) && (key === 'y' || (key === 'z' && e.shiftKey))) {
            e.preventDefault();
            redo();
        }
    }, { signal });

    // ── Globals for overlay drag handlers ──
    window.editWhiteboardNote = (id) => {
        const sheetId = state.activeSheetId;
        const note = state.notes.find(n => n.id === id);
        if (note) {
            if (state.layers.find(l => l.id === note.layerId)?.locked) {
                showToast(i18nText("feature.whiteboard.modules.ui.thisLayerIsLocked", null, "This layer is locked"), 'warning');
                return;
            }
            openNoteEditor(note, content => {
                if (state.activeSheetId !== sheetId || state.layers.find(l => l.id === note.layerId)?.locked) return;
                pushUndoSnapshot();
                note.content = content;
                saveWhiteboardData();
                renderOverlay();
            });
        }
    };
    window.deleteWhiteboardNote = (id) => {
        const note = state.notes.find(n => n.id === id);
        if (note && state.layers.find(l => l.id === note.layerId)?.locked) {
            showToast(i18nText("feature.whiteboard.modules.ui.thisLayerIsLocked", null, "This layer is locked"), 'warning');
            return;
        }
        pushUndoSnapshot();
        state.notes = state.notes.filter(n => n.id !== id);
        saveWhiteboardData();
        renderOverlay();
        updateStats();
    };
    window.deleteWhiteboardImage = (id) => {
        const img = state.images.find(i => i.id === id);
        if (img && state.layers.find(l => l.id === img.layerId)?.locked) {
            showToast(i18nText("feature.whiteboard.modules.ui.thisLayerIsLocked", null, "This layer is locked"), 'warning');
            return;
        }
        pushUndoSnapshot();
        state.images = state.images.filter(i => i.id !== id);
        saveWhiteboardData();
        renderOverlay();
        updateStats();
    };
    window.deleteCharacterToken = (id) => {
        const token = state.characterTokens.find(t => t.id === id);
        if (token && state.layers.find(l => l.id === token.layerId)?.locked) {
            showToast(i18nText("feature.whiteboard.modules.ui.thisLayerIsLocked", null, "This layer is locked"), 'warning');
            return;
        }
        pushUndoSnapshot();
        state.characterTokens = state.characterTokens.filter(t => t.id !== id);
        saveWhiteboardData();
        renderOverlay();
        updateStats();
    };

    // ── Drag handlers for notes, images, character tokens ──
    window.__wbStartDragNote = (id, event) => {
        const note = state.notes.find(n => n.id === id);
        if (!note) return;
        const layer = state.layers.find(l => l.id === note.layerId);
        if (layer?.locked) { showToast(i18nText("feature.whiteboard.modules.ui.thisLayerIsLocked", null, "This layer is locked"), 'warning'); return; }
        if (event.target.closest('button') || (event.button !== undefined && event.button !== 0)) return;
        event.preventDefault();
        event.stopPropagation();
        pushUndoSnapshot();
        isDraggingObject = true;
        draggedObject = note;
        draggedObjectType = 'note';
        const startX = event.clientX, startY = event.clientY;
        const originX = note.x, originY = note.y;
        const onMove = (e) => {
            note.x = originX + (e.clientX - startX);
            note.y = originY + (e.clientY - startY);
            renderOverlay();
        };
        const onUp = () => {
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', onUp);
            document.removeEventListener('pointercancel', onUp);
            isDraggingObject = false;
            draggedObject = null;
            draggedObjectType = null;
            saveWhiteboardData();
        };
        document.addEventListener('pointermove', onMove, { signal });
        document.addEventListener('pointerup', onUp, { signal });
        document.addEventListener('pointercancel', onUp, { signal });
    };
    window.__wbStartDragImage = (id, event) => {
        const img = state.images.find(i => i.id === id);
        if (!img) return;
        const layer = state.layers.find(l => l.id === img.layerId);
        if (layer?.locked) { showToast(i18nText("feature.whiteboard.modules.ui.thisLayerIsLocked", null, "This layer is locked"), 'warning'); return; }
        if (event.target.closest('button') || (event.button !== undefined && event.button !== 0)) return;
        event.preventDefault();
        event.stopPropagation();
        pushUndoSnapshot();
        isDraggingObject = true;
        draggedObject = img;
        draggedObjectType = 'image';
        const startX = event.clientX, startY = event.clientY;
        const originX = img.x, originY = img.y;
        const onMove = (e) => {
            img.x = originX + (e.clientX - startX);
            img.y = originY + (e.clientY - startY);
            renderOverlay();
        };
        const onUp = () => {
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', onUp);
            document.removeEventListener('pointercancel', onUp);
            isDraggingObject = false;
            draggedObject = null;
            draggedObjectType = null;
            saveWhiteboardData();
        };
        document.addEventListener('pointermove', onMove, { signal });
        document.addEventListener('pointerup', onUp, { signal });
        document.addEventListener('pointercancel', onUp, { signal });
    };
    window.__wbStartDragToken = (id, event) => {
        const token = state.characterTokens.find(t => t.id === id);
        if (!token) return;
        const layer = state.layers.find(l => l.id === token.layerId);
        if (layer?.locked) { showToast(i18nText("feature.whiteboard.modules.ui.thisLayerIsLocked", null, "This layer is locked"), 'warning'); return; }
        if (event.target.closest('button') || (event.button !== undefined && event.button !== 0)) return;
        event.preventDefault();
        event.stopPropagation();
        pushUndoSnapshot();
        isDraggingObject = true;
        draggedObject = token;
        draggedObjectType = 'characterToken';
        const startX = event.clientX, startY = event.clientY;
        const originX = token.x, originY = token.y;
        const onMove = (e) => {
            token.x = originX + (e.clientX - startX);
            token.y = originY + (e.clientY - startY);
            renderOverlay();
        };
        const onUp = () => {
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', onUp);
            document.removeEventListener('pointercancel', onUp);
            isDraggingObject = false;
            draggedObject = null;
            draggedObjectType = null;
            saveWhiteboardData();
        };
        document.addEventListener('pointermove', onMove, { signal });
        document.addEventListener('pointerup', onUp, { signal });
        document.addEventListener('pointercancel', onUp, { signal });
    };

    // ── Connection change ──
    document.addEventListener('connection-change', (e) => {
        const connected = e.detail?.connected || false;
        const overlay = document.getElementById('whiteboard-offline-overlay');
        if (overlay) overlay.style.display = connected ? 'none' : 'flex';
        if (connected) {
            setupWebSocketSync();
            showToast(i18nText("feature.whiteboard.modules.ui.whiteboardReconnectedAndSyncing", null, "🔄 Whiteboard reconnected and syncing"), 'success');
        } else {
            showToast(i18nText("feature.whiteboard.modules.ui.whiteboardInLocalMode", null, "📡 Whiteboard in local mode"), 'info');
        }
        renderVttCombatToolbar();
        populateRoster();
    }, { signal });
}

// ============================================================
// DRAWING FUNCTIONS (copied from original)
// ============================================================

function startDrawing(e) {
    const rect = document.getElementById('whiteboard-canvas').getBoundingClientRect();
    const x = (e.clientX || e.touches?.[0]?.clientX || 0) - rect.left;
    const y = (e.clientY || e.touches?.[0]?.clientY || 0) - rect.top;
    const pos = snapToGrid(x, y);

    // ── Ping tool ──
    if (currentTool === 'ping') {
        handlePing(pos);
        return;
    }

    // ── Fog interactions ──
    const cellSize = state.gridCombat.cellSize || 40;
    const fog = state.gridCombat.fogOfWar;

    // Light source drag (select tool + fog enabled)
    if (currentTool === 'select' && fog?.enabled && canControlFog()) {
        const clickedLight = (fog.lightSources || []).find(ls => {
            const dx = pos.x - ls.x, dy = pos.y - ls.y;
            return Math.sqrt(dx * dx + dy * dy) < 20;
        });
        if (clickedLight) {
            if (e.shiftKey) {
                fog.lightSources = fog.lightSources.filter(ls => ls !== clickedLight);
                saveWhiteboardData();
                restoreDrawings();
                showToast(i18nText("feature.whiteboard.modules.ui.lightSourceRemoved", null, "💡 Light source removed"), 'info');
                return;
            }
            isDraggingLight = true;
            draggedLight = clickedLight;
            document.getElementById('whiteboard-canvas').style.cursor = 'grabbing';
            return;
        }
    }

    // Fog tools
    if (['fog-reveal','fog-hide','fog-wall','fog-light'].includes(currentTool)) {
        if (!canControlFog()) {
            showToast(i18nText("feature.whiteboard.modules.ui.onlyGMCanEditFogOfWar", null, "Only GM can edit fog of war"), 'warning');
            return;
        }
        if (!fog) return;

        if (currentTool === 'fog-light') {
            fog.lightSources.push({
                x: pos.x, y: pos.y,
                radius: cellSize * 4,
                color: 'rgba(255, 220, 150, 0.25)',
                intensity: 1,
            });
            saveWhiteboardData();
            restoreDrawings();
            showToast(i18nText("feature.whiteboard.modules.ui.lightSourcePlacedDblClickToEdit", null, "💡 Light source placed (dbl-click to edit)"), 'success');
            return;
        }

        if (currentTool === 'fog-wall') {
            isDrawing = true;
            fogWallStart = { x: pos.x, y: pos.y };
            return;
        }

        if (currentTool === 'fog-reveal' || currentTool === 'fog-hide') {
            isDrawing = true;
            paintFogCell(pos, cellSize, currentTool === 'fog-reveal', fog.fogBrushSize || 1);
            return;
        }
    }

    // ── Grid combat token dragging ──
    if (isGridCombatActive()) {
        const clickedToken = state.gridCombat.tokens.find(t =>
            pos.x >= t.x && pos.x <= t.x + cellSize &&
            pos.y >= t.y && pos.y <= t.y + cellSize
        );
        if (clickedToken) {
            if (state.layers.find(l => l.id === (clickedToken.layerId || 'tokens'))?.locked) {
                showToast(i18nText("feature.whiteboard.modules.ui.tokensGridLayerIsLocked", null, "Tokens & Grid layer is locked"), 'warning');
                return;
            }
            isDraggingToken = true;
            draggedToken = clickedToken;
            tokenStartPos = { x: clickedToken.x, y: clickedToken.y };
            document.getElementById('whiteboard-canvas').style.cursor = 'grabbing';
            return;
        }
    }

    // ── Ruler ──
    if (currentTool === 'ruler') {
        isDrawing = true;
        rulerStart = pos;
        rulerEnd = pos;
        return;
    }

    // ── Select / Text ──
    if (currentTool === 'select' || currentTool === 'text') return;

    // ── Pen / Eraser / Shapes ──
    const activeLayer = state.layers.find(l => l.id === activeLayerId);
    if (activeLayer?.locked) {
        showToast(i18nText("feature.whiteboard.modules.ui.thisLayerIsLocked", null, "This layer is locked"), 'warning');
        return;
    }

    isDrawing = true;
    lastX = pos.x; lastY = pos.y;

    if (currentTool === 'pen' || currentTool === 'eraser') {
        pushUndoSnapshot();
        const drawing = {
            id: 'draw-' + Date.now() + '-' + Math.random().toString(36).substr(2, 6),
            points: [{ x: pos.x, y: pos.y }],
            color: currentTool === 'eraser' ? '#000' : currentColor,
            size: currentTool === 'eraser' ? currentSize * 3 : currentSize,
            opacity: currentOpacity,
            tool: currentTool,
            layerId: activeLayerId,
            timestamp: Date.now()
        };
        state.drawings.push(drawing);
        drawStroke(drawing);
        saveWhiteboardData();
        updateStats();
    } else if (['line','rectangle','circle','arrow','polygon'].includes(currentTool)) {
        pushUndoSnapshot();
        shapeStart = { x: pos.x, y: pos.y };
    }
}

function draw(e) {
    if (!isDrawing && !isDraggingToken && !isDraggingLight) return;
    const rect = document.getElementById('whiteboard-canvas').getBoundingClientRect();
    const x = (e.clientX || e.touches?.[0]?.clientX || 0) - rect.left;
    const y = (e.clientY || e.touches?.[0]?.clientY || 0) - rect.top;
    const pos = snapToGrid(x, y);

    // Light drag
    if (isDraggingLight && draggedLight) {
        draggedLight.x = pos.x;
        draggedLight.y = pos.y;
        restoreDrawings();
        renderGridCombat();
        return;
    }

    // Token drag
    if (isDraggingToken && draggedToken) {
        const cellSize = state.gridCombat.cellSize || 40;
        if (isKonrehActive() && window.konrehGame) {
            const targetX = Math.floor(pos.x / cellSize);
            const targetY = Math.floor(pos.y / cellSize);
            if (targetX >= 0 && targetX < 8 && targetY >= 0 && targetY < 8) {
                draggedToken.x = targetX * cellSize;
                draggedToken.y = targetY * cellSize;
            }
        } else {
            draggedToken.x = pos.x;
            draggedToken.y = pos.y;
        }
        restoreDrawings();
        renderGridCombat();
        return;
    }

    // Ruler preview
    if (currentTool === 'ruler' && rulerStart) {
        rulerEnd = pos;
        restoreDrawings();
        renderGridCombat();
        const cellSize = state.gridCombat.cellSize || 40;
        const cells = gridCellDistance(rulerStart, rulerEnd, cellSize);
        const bandLabel = BAND_LABEL[cellsToBand(cells, state.gridCombat)];
        const ctx = document.getElementById('whiteboard-canvas').getContext('2d');
        ctx.save();
        ctx.strokeStyle = '#6baa7a';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(rulerStart.x, rulerStart.y);
        ctx.lineTo(rulerEnd.x, rulerEnd.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(10,10,15,0.9)';
        ctx.fillRect(rulerEnd.x + 10, rulerEnd.y - 20, 118, 22);
        ctx.fillStyle = '#fff';
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`${cells} cell${cells === 1 ? '' : 's'} · ${bandLabel}`, rulerEnd.x + 15, rulerEnd.y - 5);
        ctx.restore();
        return;
    }

    // Fog wall preview
    if (currentTool === 'fog-wall' && isDrawing && fogWallStart) {
        restoreDrawings();
        renderGridCombat();
        const ctx = document.getElementById('whiteboard-canvas').getContext('2d');
        ctx.save();
        ctx.strokeStyle = 'rgba(196, 90, 90, 0.8)';
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(fogWallStart.x, fogWallStart.y);
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();
        ctx.restore();
        return;
    }

    // Fog painting
    if ((currentTool === 'fog-reveal' || currentTool === 'fog-hide') && isDrawing) {
        const cellSize = state.gridCombat.cellSize || 40;
        const brush = state.gridCombat.fogOfWar?.fogBrushSize || 1;
        paintFogCell(pos, cellSize, currentTool === 'fog-reveal', brush);
        return;
    }

    // Pen / Eraser
    if (currentTool === 'pen' || currentTool === 'eraser') {
        const drawing = state.drawings[state.drawings.length - 1];
        if (drawing) {
            drawing.points.push({ x: pos.x, y: pos.y });
            restoreDrawings();
        }
        return;
    }

    // Shape preview
    if (['line','rectangle','circle','arrow','polygon'].includes(currentTool) && shapeStart) {
        restoreDrawings();
        const ctx = document.getElementById('whiteboard-canvas').getContext('2d');
        ctx.save();
        ctx.strokeStyle = currentColor;
        ctx.lineWidth = currentSize;
        ctx.globalAlpha = currentOpacity;
        const start = shapeStart;
        if (currentTool === 'line') {
            ctx.beginPath(); ctx.moveTo(start.x, start.y); ctx.lineTo(pos.x, pos.y); ctx.stroke();
        } else if (currentTool === 'rectangle') {
            ctx.strokeRect(start.x, start.y, pos.x - start.x, pos.y - start.y);
        } else if (currentTool === 'circle') {
            const rx = Math.abs(pos.x - start.x) / 2, ry = Math.abs(pos.y - start.y) / 2;
            const cx = (start.x + pos.x) / 2, cy = (start.y + pos.y) / 2;
            ctx.beginPath();
            ctx.ellipse(cx, cy, Math.max(rx, 0.01), Math.max(ry, 0.01), 0, 0, Math.PI * 2);
            ctx.stroke();
        } else if (currentTool === 'arrow') {
            drawArrow(start, pos);
        } else if (currentTool === 'polygon') {
            const cx = (start.x + pos.x) / 2, cy = (start.y + pos.y) / 2;
            const radius = Math.hypot(pos.x - start.x, pos.y - start.y) / 2;
            drawPolygonShape(cx, cy, Math.max(radius, 0.01), polygonSides, polygonStarRatio);
        }
        ctx.restore();
    }
}

function endDrawing(e) {
    // Light drag end
    if (isDraggingLight) {
        isDraggingLight = false;
        draggedLight = null;
        document.getElementById('whiteboard-canvas').style.cursor = 'grab';
        saveWhiteboardData();
        return;
    }

    // Token drag end
    if (isDraggingToken) {
        if (draggedToken && tokenStartPos) {
            const cellSize = state.gridCombat.cellSize || 40;
            if (isKonrehActive() && window.konrehGame) {
                const fromX = Math.floor(tokenStartPos.x / cellSize);
                const fromY = Math.floor(tokenStartPos.y / cellSize);
                const toX = Math.floor(draggedToken.x / cellSize);
                const toY = Math.floor(draggedToken.y / cellSize);
                const validMoves = window.konrehGame.getValidMoves(draggedToken.id);
                const validMove = validMoves.find(m => m.x === toX && m.y === toY);
                if (validMove) {
                    window.konrehGame.makeMove(draggedToken.id, validMove);
                    if (validMove.capture) {
                        state.gridCombat.tokens = state.gridCombat.tokens.filter(t => t.id !== validMove.targetId);
                    }
                    if (validMove.slideEnd) {
                        draggedToken.x = validMove.slideEnd.x * cellSize;
                        draggedToken.y = validMove.slideEnd.y * cellSize;
                    } else {
                        draggedToken.x = toX * cellSize;
                        draggedToken.y = toY * cellSize;
                    }
                    logRecordingEvent('konreh_move', `Moved ${draggedToken.label} to (${toX}, ${toY}).`);
                    showToast(i18nText("feature.whiteboard.modules.ui.validKonRehMove", null, "Valid Kon'reh Move"), 'success');
                } else {
                    draggedToken.x = tokenStartPos.x;
                    draggedToken.y = tokenStartPos.y;
                    showToast(i18nText("feature.whiteboard.modules.ui.invalidKonRehMove", null, "Invalid Kon'reh move!"), 'error');
                }
                saveWhiteboardData();
                restoreDrawings();
                renderGridCombat();
                isDraggingToken = false;
                draggedToken = null;
                tokenStartPos = null;
                document.getElementById('whiteboard-canvas').style.cursor = 'grab';
                return;
            }

            const cellsMoved = gridCellDistance(draggedToken, tokenStartPos, cellSize);
            if (cellsMoved > 0) {
                logRecordingEvent('token_move', `${draggedToken.label} moved ${cellsMoved} cell${cellsMoved === 1 ? '' : 's'}.`);
                // SRD 8.5: leaving an enemy's Close range without Disengage
                // provokes one free melee attack from that enemy.
                const left = leftCloseOf(draggedToken, tokenStartPos, state.gridCombat.tokens, state.gridCombat, cellSize);
                if (left.length) {
                    const names = left.map(t => t.label).join(', ');
                    logRecordingEvent('tactical_event', `${draggedToken.label} left Close range of ${names}.`);
                    showToast(`${draggedToken.label} left Close range of ${names}: that provokes an opportunity attack unless they took Disengage.`, 'warning');
                }
                saveWhiteboardData();
            }
            syncRangeFromGrid(draggedToken);
        }
        isDraggingToken = false;
        draggedToken = null;
        tokenStartPos = null;
        document.getElementById('whiteboard-canvas').style.cursor = 'grab';
        return;
    }

    // Ruler end
    if (currentTool === 'ruler' && rulerStart && rulerEnd) {
        const cellSize = state.gridCombat.cellSize || 40;
        const cells = gridCellDistance(rulerStart, rulerEnd, cellSize);
        const bandLabel = BAND_LABEL[cellsToBand(cells, state.gridCombat)];
        logRecordingEvent('measurement', `Measured ${cells} cells: ${bandLabel}.`);
        if (e?.shiftKey) {
            const activeLayer = state.layers.find(l => l.id === activeLayerId);
            if (activeLayer?.locked) {
                showToast(i18nText("feature.whiteboard.modules.ui.thisLayerIsLockedMeasurementNotPinned", null, "This layer is locked — measurement not pinned"), 'warning');
            } else {
                pushUndoSnapshot();
                state.drawings.push({
                    id: 'draw-' + Date.now() + '-' + Math.random().toString(36).substr(2, 6),
                    points: [{ x: rulerStart.x, y: rulerStart.y }, { x: rulerEnd.x, y: rulerEnd.y }],
                    color: '#6baa7a',
                    size: 2,
                    opacity: 1,
                    tool: 'measure',
                    label: `${cells} cells · ${bandLabel}`,
                    layerId: activeLayerId,
                    timestamp: Date.now()
                });
                saveWhiteboardData();
                updateStats();
                showToast(i18nText("feature.whiteboard.modules.ui.measurementPinnedToTheMap", null, "📌 Measurement pinned to the map"), 'success');
            }
        }
        isDrawing = false;
        rulerStart = null;
        rulerEnd = null;
        restoreDrawings();
        renderGridCombat();
        return;
    }

    // Fog wall end
    if (currentTool === 'fog-wall' && isDrawing && fogWallStart) {
        const rect = document.getElementById('whiteboard-canvas').getBoundingClientRect();
        const x = (e.clientX || e.changedTouches?.[0]?.clientX || 0) - rect.left;
        const y = (e.clientY || e.changedTouches?.[0]?.clientY || 0) - rect.top;
        const pos = snapToGrid(x, y);
        const dist = Math.sqrt((pos.x - fogWallStart.x) ** 2 + (pos.y - fogWallStart.y) ** 2);
        if (dist >= 5) {
            state.gridCombat.fogOfWar.walls.push({
                x1: fogWallStart.x, y1: fogWallStart.y,
                x2: pos.x, y2: pos.y
            });
            saveWhiteboardData();
            showToast(i18nText("feature.whiteboard.modules.ui.losWallAdded", null, "🧱 LoS wall added"), 'success');
        }
        isDrawing = false;
        fogWallStart = null;
        restoreDrawings();
        renderGridCombat();
        return;
    }

    // Fog painting end
    if ((currentTool === 'fog-reveal' || currentTool === 'fog-hide') && isDrawing) {
        isDrawing = false;
        saveWhiteboardData();
        return;
    }

    if (!isDrawing) return;
    isDrawing = false;
    if (currentTool === 'pen' || currentTool === 'eraser') {
        saveWhiteboardData();
        restoreDrawings();
        updateStats();
        return;
    }

    // Shape end
    if (['line','rectangle','circle','arrow','polygon'].includes(currentTool) && shapeStart) {
        const rect = document.getElementById('whiteboard-canvas').getBoundingClientRect();
        const x = (e.clientX || e.changedTouches?.[0]?.clientX || 0) - rect.left;
        const y = (e.clientY || e.changedTouches?.[0]?.clientY || 0) - rect.top;
        const pos = snapToGrid(x, y);
        const newDrawing = {
            id: 'draw-' + Date.now() + '-' + Math.random().toString(36).substr(2, 6),
            points: [{ x: shapeStart.x, y: shapeStart.y }, { x: pos.x, y: pos.y }],
            color: currentColor,
            size: currentSize,
            opacity: currentOpacity,
            tool: currentTool,
            layerId: activeLayerId,
            timestamp: Date.now()
        };
        if (currentTool === 'polygon') {
            newDrawing.sides = polygonSides;
            newDrawing.starRatio = polygonStarRatio;
        }
        state.drawings.push(newDrawing);
        saveWhiteboardData();
        restoreDrawings();
        updateStats();
        shapeStart = null;
    }
}

// ── Helper: gridCellDistance (needed for ruler and range) ──
function gridCellDistance(a, b, cellSize) {
    return cellDistance(a, b, cellSize);
}



// ── Ping handler ──
function handlePing(pos) {
    renderPingMarker(pos.x, pos.y);
    if (isConnectedToServer()) {
        try {
            sendMessage({ type: 'whiteboard-ping', sheetId: state.activeSheetId, x: pos.x, y: pos.y });
        } catch (e) {}
    }
    postToVTTChat(`📍 ${getWhiteboardSenderName()} pinged the map — check the Whiteboard.`);
}

// ============================================================
// ACTIONS (Add Note, Upload Image, Clear, Export, etc.)
// ============================================================

export function addWhiteboardNote() {
    const activeLayer = state.layers.find(l => l.id === activeLayerId);
    if (activeLayer?.locked) {
        showToast(i18nText("feature.whiteboard.modules.ui.thisLayerIsLocked", null, "This layer is locked"), 'warning');
        return;
    }
    const sheetId = state.activeSheetId;
    const layerId = activeLayerId;
    openNoteEditor(null, content => {
        if(state.activeSheetId !== sheetId || state.layers.find(l=>l.id===layerId)?.locked) return;
        const rect = document.getElementById('whiteboard-canvas-container')?.getBoundingClientRect();
        if(!rect) return;
        pushUndoSnapshot();
        state.notes.push({id:'note-'+crypto.randomUUID(),x:Math.max(8,rect.width/2-90),y:80,content,layerId});
        saveWhiteboardData(); renderOverlay(); updateStats();
    });
}

export function uploadWhiteboardImage() {
    const sheetId = state.activeSheetId;
    const layerId = activeLayerId;
    const activeLayer = state.layers.find(l => l.id === activeLayerId);
    if (activeLayer?.locked) {
        showToast(i18nText("feature.whiteboard.modules.ui.thisLayerIsLocked", null, "This layer is locked"), 'warning');
        return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        // SECURITY: block SVG uploads
        if (!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)) {
            showToast('Choose a PNG, JPEG, WebP, or GIF image. SVG uploads are not supported.', 'error');
            return;
        }
        if (file.size > 5_000_000) {
            showToast('Choose an image under 5 MB to keep board saves manageable.', 'error');
            return;
        }
        const reader = new FileReader();
        reader.onload = (ev) => {
            if (state.activeSheetId !== sheetId || state.layers.find(l => l.id === layerId)?.locked) return;
            const containerEl = document.getElementById('whiteboard-canvas-container');
            if (!containerEl) return;
            const rect = containerEl.getBoundingClientRect();
            pushUndoSnapshot();
            state.images.push({
                id: 'img-' + Date.now(),
                x: rect.width / 2 - 100,
                y: rect.height / 2 - 100,
                data: ev.target.result,
                layerId
            });
            saveWhiteboardData();
            renderOverlay();
            updateStats();
            showToast(i18nText("feature.whiteboard.modules.ui.imageUploaded", null, "🖼️ Image uploaded"), 'success');
        };
        reader.readAsDataURL(file);
    };
    input.click();
}

export function clearWhiteboardDrawings() {
    if (!confirm(i18nText("feature.whiteboard.modules.ui.clearAllDrawingsOnly", null, "Clear all drawings only?"))) return;
    pushUndoSnapshot();
    state.drawings = [];
    saveWhiteboardData();
    restoreDrawings();
    updateStats();
}

export function clearWhiteboardAll() {
    if (!confirm(i18nText("feature.whiteboard.modules.ui.deleteEverythingDrawingsNotesImagesTokensCharacter", null, "Delete everything (drawings, notes, images, tokens, character tokens) on this sheet?"))) return;
    pushUndoSnapshot();
    state.drawings = [];
    state.notes = [];
    state.images = [];
    state.characterTokens = [];
    state.gridCombat.tokens = [];
    if (state.gridCombat.fogOfWar) {
        state.gridCombat.fogOfWar.revealed = [];
        state.gridCombat.fogOfWar.lightSources = [];
        state.gridCombat.fogOfWar.walls = [];
    }
    if (isKonrehActive()) toggleKonreh();
    saveWhiteboardData();
    restoreDrawings();
    renderOverlay();
    updateStats();
    renderVttCombatToolbar();
    showToast(i18nText("feature.whiteboard.modules.ui.whiteboardCleared", null, "🗑️ Whiteboard cleared"), 'info');
}

export function exportWhiteboard() {
    const canvasEl = document.getElementById('whiteboard-canvas');
    if (!canvasEl) return;
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = canvasEl.width;
    tempCanvas.height = canvasEl.height;
    const tempCtx = tempCanvas.getContext('2d');
    tempCtx.fillStyle = '#12121a';
    tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
    tempCtx.drawImage(canvasEl, 0, 0);
    const link = document.createElement('a');
    link.download = 'whiteboard-' + Date.now() + '.png';
    link.href = tempCanvas.toDataURL('image/png');
    link.click();
    showToast(i18nText("feature.whiteboard.modules.ui.whiteboardExported", null, "💾 Whiteboard exported"), 'success');
}

export function pinNoteToBoard(content) {
    if (!content) return;
    const activeSheet = getActiveSheet();
    if (!activeSheet) return;
    const layer = state.layers.find(l => l.id === 'notes');
    if (layer?.locked) {
        showToast(i18nText("feature.whiteboard.modules.ui.notesLayerIsLocked", null, "Notes layer is locked"), 'warning');
        return;
    }
    let x = 60, y = 60;
    const containerEl = document.getElementById('whiteboard-canvas-container');
    if (containerEl) {
        const rect = containerEl.getBoundingClientRect();
        x = rect.width / 2 - 60 + (Math.random() * 40 - 20);
        y = rect.height / 2 - 40 + (Math.random() * 40 - 20);
    }
    pushUndoSnapshot();
    state.notes.push({
        id: 'note-' + Date.now(),
        x, y,
        content: `🃏 ${content}`,
        layerId: 'notes'
    });
    saveWhiteboardData();
    renderOverlay();
    updateStats();
    showToast(i18nText("feature.whiteboard.modules.ui.pinnedToWhiteboard", null, "📌 Pinned to Whiteboard"), 'success');
}

// ============================================================
// REFRESH / LIFECYCLE
// ============================================================

export function refresh() {
    loadWhiteboardData();
    initCanvas();
    restoreDrawings();
    renderOverlay();
    updateStats();
    setupWebSocketSync();
    renderSheetTabs();
    renderLayersPanel();
    renderVttCombatToolbar();
    populateRoster();
}

export function destroy() {
    eventController?.abort();
    eventController = null;
    document.getElementById('wb-note-editor')?.close();
    isDrawing = false; isDraggingToken = false; isDraggingLight = false; isDraggingObject = false;
    shapeStart = null; rulerStart = null; rulerEnd = null; fogWallStart = null;
    hideOnboardingModal(false);
    const container = document.getElementById('whiteboard-modern-layout');
    if (container) container.innerHTML = '';
    saveWhiteboardData();
    if (voiceUnsub) voiceUnsub();
    voiceUnsub = null;
    setCanvas(null); setCtx(null); setContainer(null);
    // Clean up WS listeners (including gm_role_update) done in persistence.js's onDeactivate
}

// ============================================================
// Re-export everything needed by index.js
// ============================================================

export { loadWhiteboardData, saveWhiteboardData, forceSync, onActivate, onDeactivate } from './persistence.js';
export { toggleGridCombat, addGridToken, clearGridTokens, toggleKonreh, importFromTracker } from './combat.js';
export { addSheet, renameSheet, duplicateSheet, deleteSheet } from './sheets.js';
export { undo, redo } from './undo.js';

/** Open the Kon'reh board game (its own modal; the map and tokens are untouched). */
export function openKonrehGame() {
    openKonrehModal();
}
