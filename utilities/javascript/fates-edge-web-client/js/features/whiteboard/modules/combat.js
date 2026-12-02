// modules/combat.js
import { t as i18nText } from '@core/i18n.js';
import { state, ctx, canvas, getLayer, isLayerVisibleNow, layersInDrawOrder, isLayerLocked, tableModeActive } from './state.js';
import { drawFogOfWar, paintFogCell } from './fog.js';
import { GRID_COLORS } from './constants.js';
import { showToast } from '@components/Toast.js';
import { logRecordingEvent } from '@core/media.js';
import { saveWhiteboardData } from './persistence.js';
import { restoreDrawings, renderOverlay, updateStats, snapToGrid } from './renderer.js';
import { pushUndoSnapshot } from './undo.js';
import { isConnectedToServer, sendMessage } from '@core/websocket.js';
import { getLiveCombatants, isTrackerOpen, setTrackerRangeByName } from '@features/encounters/combat.js';
import { getState } from '@core/state.js';
import { cellDistance, cellsToBand, columnLabel, BAND_LABEL } from './range.js';

// ── VTT Role Gating (shared) ──
// `vttRole` is an in-session override, set only if the server explicitly
// corrects it via a 'gm_role_update' message (see persistence.js, which
// listens for the real event through onWSEvent). Absent that, we fall back
// to the role the user actually declared in Settings when connecting —
// stored in localStorage under 'fates-edge-client-role' by
// js/features/settings/index.js. That's the true source of truth; there is
// no other synchronous way to know "am I the GM" the moment this feature
// mounts, which is exactly what the previous event-only approach was
// missing (the DOM event it listened for, 'gmRoleUpdate', is never actually
// dispatched anywhere in the app — the real one is 'gm_role_update' on the
// WebSocket event bus).
let vttRole = null;
export function setVttRole(role) { vttRole = role; }

function getDeclaredClientRole() {
    try { return localStorage.getItem('fates-edge-client-role'); } catch (e) { return null; }
}

export function getVttRole() { return vttRole || getDeclaredClientRole(); }
export function isVttPlayer() { return isConnectedToServer() && getVttRole() !== 'gm'; }
export function isVttGm() { return isConnectedToServer() && getVttRole() === 'gm'; }
export function canControlFog() { return !isConnectedToServer() || isVttGm(); }

let gridCombatActive = false;
let konrehActive = false;
let konrehGame = null;

// ── Exported for other modules ──
export function isGridCombatActive() { return gridCombatActive; }
export function isKonrehActive() { return konrehActive; }

// ── Grid Combat Toggle ──
export function toggleGridCombat() {
    gridCombatActive = !gridCombatActive;
    state.gridCombat.enabled = gridCombatActive;
    saveWhiteboardData();

    const btn = document.getElementById('whiteboard-grid-combat');
    const addTokenBtn = document.getElementById('whiteboard-add-token');
    const importTrackerBtn = document.getElementById('whiteboard-import-tracker');
    if (btn) {
        btn.textContent = gridCombatActive ? '⚔️ Combat ON' : '⚔️ Combat OFF';
        btn.className = gridCombatActive ? 'btn btn-sm btn-danger' : 'btn btn-sm btn-secondary';
    }
    if (addTokenBtn) addTokenBtn.style.display = gridCombatActive && !konrehActive ? 'inline-block' : 'none';
    if (importTrackerBtn) importTrackerBtn.style.display = gridCombatActive && !konrehActive ? 'inline-block' : 'none';
    for (const id of ['whiteboard-close-zones', 'whiteboard-band-cells']) {
        const el = document.getElementById(id);
        if (el) el.style.display = gridCombatActive ? 'inline-block' : 'none';
    }

    if (!gridCombatActive && konrehActive) toggleKonreh();
    showToast(gridCombatActive ? '⚔️ Grid Combat Mode enabled' : 'Grid Combat disabled', gridCombatActive ? 'success' : 'info');
    restoreDrawings();
    renderGridCombat();
    // renderVttCombatToolbar is in ui
    import('./ui.js').then(ui => ui.renderVttCombatToolbar());
}

// ── Render Grid Combat ──
export function renderGridCombat() {
    if (!ctx || !gridCombatActive) return;
    const gc = state.gridCombat;
    const cellSize = gc.cellSize || 40;
    const tokensLayer = getLayer('tokens');

    ctx.save();
    ctx.globalAlpha = 0.3;
    if (gc.gridType === 'hex') drawHexGrid(cellSize);
    else if (gc.gridType === 'isometric') drawIsometricGrid(cellSize);
    else drawSquareGrid(cellSize);
    ctx.restore();

    if (gc.showCoordinates && !konrehActive) drawCoordinates(cellSize, gc.gridType);
    if (gc.showZones) drawZonesOfControl(cellSize, gc.gridType);

    if (!tokensLayer || isLayerVisibleNow(tokensLayer)) {
        ctx.save();
        ctx.globalAlpha = tokensLayer ? tokensLayer.opacity : 1;
        drawTokens(cellSize, gc.gridType);
        ctx.restore();
    }

    if (konrehActive) drawKonrehBoardOverlay(cellSize);
    if (!konrehActive) drawFogOfWar(cellSize);
}

// ── Drawing helpers (grid types, tokens, etc.) ──
function drawSquareGrid(cellSize) {
    if (!ctx) return;
    ctx.strokeStyle = GRID_COLORS.SQUARE;
    ctx.lineWidth = 1;
    for (let x = 0; x < canvas.width; x += cellSize) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += cellSize) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
    }
}

function drawHexGrid(cellSize) {
    if (!ctx) return;
    ctx.strokeStyle = GRID_COLORS.HEX;
    ctx.lineWidth = 1;
    const hexHeight = cellSize * Math.sqrt(3);
    const hexWidth = cellSize * 2;
    for (let row = 0; row < canvas.height / hexHeight + 2; row++) {
        for (let col = 0; col < canvas.width / hexWidth + 2; col++) {
            const x = col * hexWidth + (row % 2) * cellSize;
            const y = row * hexHeight * 0.75;
            ctx.beginPath();
            for (let i = 0; i < 6; i++) {
                const angle = Math.PI / 180 * (60 * i - 30);
                const hx = x + cellSize * Math.cos(angle);
                const hy = y + cellSize * Math.sin(angle);
                if (i === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
            }
            ctx.closePath(); ctx.stroke();
        }
    }
}

function drawIsometricGrid(cellSize) {
    if (!ctx) return;
    ctx.strokeStyle = GRID_COLORS.ISOMETRIC;
    ctx.lineWidth = 1;
    const isoWidth = cellSize * 2;
    const isoHeight = cellSize;
    for (let row = 0; row < canvas.height / isoHeight + 2; row++) {
        for (let col = 0; col < canvas.width / isoWidth + 2; col++) {
            const x = col * isoWidth + (row % 2) * cellSize;
            const y = row * isoHeight;
            ctx.beginPath();
            ctx.moveTo(x, y + isoHeight / 2);
            ctx.lineTo(x + cellSize, y);
            ctx.lineTo(x + isoWidth, y + isoHeight / 2);
            ctx.lineTo(x + cellSize, y + isoHeight);
            ctx.closePath(); ctx.stroke();
        }
    }
}

function drawCoordinates(cellSize) {
    if (!ctx) return;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.font = '8px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let col = 0;
    for (let x = cellSize/2; x < canvas.width; x += cellSize) {
        let row = 0;
        for (let y = cellSize/2; y < canvas.height; y += cellSize) {
            ctx.fillText(`${columnLabel(col)}${row + 1}`, x, y);
            row++;
        }
        col++;
    }
    ctx.restore();
}


// Close range around each token (SRD 8.5: leaving it without Disengage
// provokes an opportunity attack). Shown when "zones" is on.
function drawZonesOfControl(cellSize) {
    if (!ctx) return;
    const close = (state.gridCombat.bandCells?.close ?? 1) + 0.5;
    for (const token of state.gridCombat.tokens || []) {
        ctx.save();
        ctx.strokeStyle = token.faction === 'enemy' ? 'rgba(196, 90, 90, 0.45)' : 'rgba(90, 138, 181, 0.45)';
        ctx.fillStyle = token.faction === 'enemy' ? 'rgba(196, 90, 90, 0.05)' : 'rgba(90, 138, 181, 0.05)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.rect(token.x + cellSize / 2 - close * cellSize, token.y + cellSize / 2 - close * cellSize, close * 2 * cellSize, close * 2 * cellSize);
        ctx.fill(); ctx.stroke();
        ctx.restore();
    }
}

// ── Drawing tokens (with speaking glow) ──
let speakingNames = new Set(); // will be set by ui
export function setSpeakingNames(names) { speakingNames = names; }

function drawTokens(cellSize) {
    if (!ctx) return;
    const tokens = state.gridCombat.tokens || [];
    for (const token of tokens) {
        ctx.save();

        // Speaking glow
        const tokenName = (token.combatantName || token.label || '').toLowerCase();
        if (tokenName && speakingNames.has(tokenName)) {
            ctx.save();
            ctx.strokeStyle = '#6baa7a';
            ctx.shadowColor = '#6baa7a';
            ctx.shadowBlur = 14;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(token.x + cellSize/2, token.y + cellSize/2, cellSize * 0.52, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }

        ctx.fillStyle = token.color || '#d4af37';
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(token.x + cellSize/2, token.y + cellSize/2, cellSize * 0.4, 0, Math.PI * 2);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.fillStyle = 'white';
        ctx.font = tableModeActive ? 'bold 16px sans-serif' : 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(token.label?.substring(0, 3) || '?', token.x + cellSize/2, token.y + cellSize/2);

        if (token.harm > 0) {
            ctx.fillStyle = '#d97a7a';
            ctx.font = tableModeActive ? '12px sans-serif' : '9px sans-serif';
            ctx.fillText(`❤${token.harm}`, token.x + cellSize/2, token.y + cellSize + 8);
        }

        // Vision radius indicator
        if (token.vision > 0 && !konrehActive) {
            const fog = state.gridCombat.fogOfWar;
            if (fog?.enabled && (fog.mode === 'token-vision' || fog.mode === 'line-of-sight')) {
                ctx.strokeStyle = 'rgba(107, 170, 122, 0.2)';
                ctx.lineWidth = 1;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.arc(token.x + cellSize/2, token.y + cellSize/2, cellSize * token.vision, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
            }
        }
        ctx.restore();
    }
}

// ── Kon'reh overlay ──
function drawKonrehBoardOverlay(cellSize) {
    if (!ctx) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.8)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, cellSize * 8, cellSize * 8);
    const drawApexMarker = (x, y, label, color) => {
        ctx.fillStyle = color;
        ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x * cellSize + cellSize/2, y * cellSize + cellSize/2);
    };
    drawApexMarker(0, 0, 'H1', '#4a90d9');
    drawApexMarker(7, 7, 'H2', '#d94a4a');
    drawApexMarker(0, 7, 'S', '#d4af37');
    drawApexMarker(7, 0, 'S', '#d4af37');
    ctx.strokeStyle = 'rgba(107, 170, 122, 0.8)';
    ctx.lineWidth = 2;
    ctx.strokeRect(3 * cellSize, 3 * cellSize, cellSize * 2, cellSize * 2);
    ctx.restore();
}

// ── Token Management ──
export function addGridToken() {
    if (!gridCombatActive || konrehActive) {
        showToast(i18nText("feature.whiteboard.modules.combat.disableKonRehModeToAddCustom", null, "Disable Kon'reh mode to add custom tokens"), 'error');
        return;
    }
    if (isLayerLocked('tokens')) {
        showToast(i18nText("feature.whiteboard.modules.combat.tokensGridLayerIsLocked", null, "Tokens & Grid layer is locked"), 'warning');
        return;
    }

    const name = prompt(i18nText("feature.whiteboard.modules.combat.tokenLabel", null, "Token label:"), 'Guard');
    if (!name) return;
    const faction = prompt(i18nText("feature.whiteboard.modules.combat.factionAllyOrEnemy", null, "Faction (ally or enemy):"), 'enemy')?.toLowerCase() || 'enemy';
    const bodyStr = prompt(i18nText("feature.whiteboard.modules.combat.bodyAttributeForMovement", null, "Body Attribute (for movement):"), '3');
    const body = parseInt(bodyStr) || 3;
    const visionStr = prompt(i18nText("feature.whiteboard.modules.combat.visionRadiusInCells0NoVision", null, "Vision radius in cells (0 = no vision, 3 = default for allies):"),
        faction === 'ally' ? '3' : '0');
    const vision = parseInt(visionStr) || 0;

    const containerEl = document.getElementById('whiteboard-canvas-container');
    const rect = containerEl.getBoundingClientRect();
    const cellSize = state.gridCombat.cellSize || 40;
    const x = Math.floor((rect.width / 2 - cellSize/2) / cellSize) * cellSize;
    const y = Math.floor((rect.height / 2 - cellSize/2) / cellSize) * cellSize;

    const colors = faction === 'ally' ? ['#5a8ab5', '#6baa7a', '#7aa8d0'] : ['#c45a5a', '#d48a5a', '#d97a7a'];
    if (!state.gridCombat.tokens) state.gridCombat.tokens = [];
    state.gridCombat.tokens.push({
        id: 'token-' + Date.now(),
        label: name,
        faction,
        body,
        x, y,
        color: colors[state.gridCombat.tokens.length % colors.length],
        harm: 0, fatigue: 0, tags: [], layerId: 'tokens', vision
    });
    saveWhiteboardData();
    renderGridCombat();
    logRecordingEvent('token_add', `${name} (${faction}) added.`);
    showToast(i18nText("feature.whiteboard.modules.combat.tokenValueAdded", { value0: name }, "⚔️ Token \"{{value0}}\" added"), 'success');
}

export function clearGridTokens() {
    if (!gridCombatActive) return;
    if (!confirm(i18nText("feature.whiteboard.modules.combat.removeAllTokens", null, "Remove all tokens?"))) return;
    state.gridCombat.tokens = [];
    saveWhiteboardData();
    renderGridCombat();
    showToast(i18nText("feature.whiteboard.modules.combat.allTokensRemoved", null, "🗑️ All tokens removed"), 'info');
}

// ── Kon'reh Toggle ──
class KonrehGame {
    constructor() {
        // minimal mock – you can replace with actual implementation
        this.pieces = {
            'p1': { id: 'p1', type: 'blue', player: 1, x: 0, y: 0, isAlive: true },
            'p2': { id: 'p2', type: 'red', player: 2, x: 7, y: 7, isAlive: true }
        };
    }
    getValidMoves(pieceId) { return [{ x: 1, y: 0, capture: false }]; }
    makeMove(pieceId, move) { /* stub */ }
}

export function toggleKonreh() {
    if (!gridCombatActive) toggleGridCombat();

    if (konrehActive) {
        konrehActive = false;
        konrehGame = null;
        showToast(i18nText("feature.whiteboard.modules.combat.konRehModeDisabled", null, "Kon'reh mode disabled"), 'info');
        const btn = document.getElementById('whiteboard-konreh');
        if (btn) btn.className = 'btn btn-sm btn-secondary';
        document.getElementById('whiteboard-add-token').style.display = 'inline-block';
        document.getElementById('whiteboard-import-tracker').style.display = 'inline-block';
        document.getElementById('whiteboard-grid-type').style.display = '';
        import('./ui.js').then(ui => ui.renderVttCombatToolbar());
        return;
    }

    konrehGame = new KonrehGame();
    konrehActive = true;
    state.gridCombat.cellSize = 64;
    state.gridCombat.gridType = 'square';

    const btn = document.getElementById('whiteboard-konreh');
    if (btn) btn.className = 'btn btn-sm btn-gold';
    document.getElementById('whiteboard-add-token').style.display = 'none';
    document.getElementById('whiteboard-import-tracker').style.display = 'none';
    document.getElementById('whiteboard-grid-type').style.display = 'none';

    state.gridCombat.tokens = [];
    const cellSize = state.gridCombat.cellSize;
    for (const id in konrehGame.pieces) {
        const p = konrehGame.pieces[id];
        if (p.isAlive) {
            let color = '#d4af37';
            if (p.type === 'blue') color = p.player === 1 ? '#4a90d9' : '#d94a4a';
            if (p.type === 'red') color = '#d94a4a';
            if (p.type === 'orange') color = '#d9a54a';
            if (p.type === 'green') color = '#4ad97a';
            state.gridCombat.tokens.push({
                id: p.id,
                label: p.type.charAt(0).toUpperCase(),
                faction: p.player === 1 ? 'ally' : 'enemy',
                x: p.x * cellSize, y: p.y * cellSize,
                color, harm: 0, fatigue: 0, tags: [], layerId: 'tokens', vision: 0
            });
        }
    }
    saveWhiteboardData();
    restoreDrawings();
    renderGridCombat();
    import('./ui.js').then(ui => ui.renderVttCombatToolbar());
    showToast(i18nText("feature.whiteboard.modules.combat.konRehModeEnabledDragPiecesTo", null, "🌀 Kon'reh Mode enabled! Drag pieces to play."), 'success');
}

// ── Tracker link ──
export function updateTrackerLinkStatusUI() {
    const el = document.getElementById('whiteboard-tracker-link-status');
    if (!el) return;
    const encId = state.gridCombat?.linkedEncounterId;
    const enc = encId ? (getState().encounters || []).find(e => String(e.id) === String(encId)) : null;
    el.textContent = enc ? `🔗 Linked: ${enc.title}${isTrackerOpen(enc.id) ? '' : ' (tracker closed)'}` : '';
}

/**
 * After a token moves, set the range band between it and every opposing
 * linked token in the GM's tracker (SRD bands; see range.js).
 * @returns {number} how many pairs were synced
 */
export function syncRangeFromGrid(movedToken) {
    if (!movedToken?.combatantName) return 0;
    const cellSize = state.gridCombat.cellSize || 40;
    let synced = 0;
    for (const other of state.gridCombat.tokens || []) {
        if (other.id === movedToken.id || !other.combatantName || other.faction === movedToken.faction) continue;
        const band = cellsToBand(cellDistance(movedToken, other, cellSize), state.gridCombat);
        if (setTrackerRangeByName(movedToken.combatantName, other.combatantName, band)) synced++;
    }
    if (synced) updateTrackerLinkStatusUI();
    return synced;
}

// ── Tracker Import ──
// Restored: the modular refactor left this as an empty stub, so the
// "Import Tracker" button did nothing.
export function importFromTracker() {
    if (!gridCombatActive) return showToast('Turn on Combat first.', 'warning');
    if (isLayerLocked('tokens')) return showToast(i18nText("feature.whiteboard.modules.combat.tokensGridLayerIsLocked", null, "Tokens & Grid layer is locked"), 'warning');

    const encounters = (getState().encounters || []).filter(e => !e.archived);
    if (!encounters.length) return showToast('No encounters yet — create one in Encounters first.', 'warning');
    const open = encounters.find(e => isTrackerOpen(e.id));
    let encounter = open;
    if (!encounter) {
        const choice = prompt(`Import combatants from which encounter?\n${encounters.map((e, i) => `${i + 1}. ${e.title}`).join('\n')}\n\nEnter a number:`);
        if (!choice) return;
        encounter = encounters[parseInt(choice, 10) - 1];
        if (!encounter) return showToast('No encounter with that number.', 'error');
    }

    const source = isTrackerOpen(encounter.id)
        ? getLiveCombatants().map(c => ({ name: c.name, type: c.type }))
        : (encounter.adversaries || []).filter(a => a.type !== 'obstacle').map(a => ({ name: a.name, type: 'adversary' }));
    if (!source.length) return showToast('That encounter has no combatants to place.', 'warning');
    if (!isTrackerOpen(encounter.id)) showToast("Its tracker isn't open, so only adversaries were placed. Run the encounter to link players and ranges.", 'info');

    pushUndoSnapshot();
    const cellSize = state.gridCombat.cellSize || 40;
    const have = new Set((state.gridCombat.tokens || []).map(t => (t.combatantName || '').toLowerCase()));
    let allies = 0, enemies = 0, added = 0;
    for (const c of source) {
        if (!c.name || have.has(c.name.toLowerCase())) continue;
        const ally = c.type === 'player';
        // Allies line up on the left, adversaries on the right, a few cells apart.
        const slot = ally ? allies++ : enemies++;
        (state.gridCombat.tokens ||= []).push({
            id: 'token-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
            label: c.name.replace(/^👤\s*/, ''),
            faction: ally ? 'ally' : 'enemy',
            x: (ally ? 1 : 8) * cellSize,
            y: (2 + slot) * cellSize,
            color: ally ? '#5a8ab5' : '#c45a5a',
            harm: 0, fatigue: 0, tags: [], layerId: 'tokens',
            combatantName: c.name, combatantType: c.type,
            vision: ally ? 3 : 0,
        });
        added++;
    }
    if (!added) return showToast('Everyone from that encounter is already on the board.', 'info');
    state.gridCombat.linkedEncounterId = encounter.id;
    for (const token of state.gridCombat.tokens) if (token.combatantName) syncRangeFromGrid(token);
    saveWhiteboardData();
    restoreDrawings();
    renderGridCombat();
    updateTrackerLinkStatusUI();
    showToast(`🔗 Placed ${added} combatant${added === 1 ? '' : 's'} from "${encounter.title}". Moving a token sets its range band in the tracker.`, 'success');
}

export { BAND_LABEL };
