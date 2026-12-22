import { connectionFeedback, closeCodeFeedback, isFinalCloseCode } from './connection-feedback.js';
import { createSocketIOSession } from './socketio-session.js';
import { getConnectionDefaults, toWebSocketUrl } from './connection-defaults.js';
/**
 * WebSocket Client Module
 * Handles real-time communication with the server
 * Supports both Socket.io and plain WebSocket modes with SSL compatibility
 * 
 * Server supports:
 * - Socket.io (primary, with callbacks)
 * - Plain WebSocket (fallback, with message types)
 * - Deck operations (draw, shuffle, crown spread)
 * - Module management (push, cleanup, list)
 * - Voice chat support
 * - State sync
 * - Room management
 * - Media recording broadcasts
 * - Whiteboard sync (whiteboard-update, sync-request)
 */

import { t as i18nText } from '@core/i18n.js';
import { getState, importData, updateState } from './state.js';
import { showToast } from '@components/Toast.js';
import { parseManagedConnection } from './managed-connection.js';

// ============================================================
// CONFIGURATION
// ============================================================

const CONFIG = {
    get DEFAULT_WS_URL() {
        return getConnectionDefaults(undefined, window.location).wsUrl;
    },
    get DEFAULT_SOCKET_URL() {
        return getConnectionDefaults(undefined, window.location).serverUrl;
    },
    DEFAULT_ROOM: getConnectionDefaults().room,
    MAX_RECONNECT: 5,
    RECONNECT_INTERVAL: 3000,
    CONNECTION_TIMEOUT: 10000
};

// ============================================================
// STATE
// ============================================================

let socket = null;          // Socket.io instance
let socketSession = null;

// The GM seat (server/gm-seat.js). Whoever holds it gets a private token;
// after a dropped connection, rejoining with it gets the seat back. Without
// it, a player who took GM mid-session came back as a Player: Socket.IO
// rejoined with the role first joined as, plain WebSocket with none.
// Per tab, per room.
// Kept in sessionStorage so a page reload (same tab) can reclaim the seat
// while the server still holds it; never localStorage, which other tabs share.
const SEAT_STORE = 'fates-edge-gm-seats';
const gmSeats = new Map((() => {
    try { return Object.entries(JSON.parse(globalThis.sessionStorage?.getItem(SEAT_STORE) || '{}')).filter(([, v]) => typeof v === 'string'); }
    catch { return []; }
})()); // ROOM -> token
function saveGmSeats() {
    try { globalThis.sessionStorage?.setItem(SEAT_STORE, JSON.stringify(Object.fromEntries(gmSeats))); } catch { /* storage unavailable */ }
}
const seatKey = (room) => String(room || '').trim().toUpperCase();
export function gmSeatFor(room) { return gmSeats.get(seatKey(room)) || null; }
// The code typed to join, which the server's room id may not match.
let joinCode = null;
export function rememberGmSeat(room, role, token) {
    if (!role) return;
    for (const key of new Set([seatKey(room), seatKey(joinCode)])) {
        if (!key) continue;
        if (role === 'gm' && typeof token === 'string' && token) gmSeats.set(key, token);
        else if (role !== 'gm') gmSeats.delete(key);
        saveGmSeats();
    }
}
let socketInitGeneration = 0;
let ws = null;              // Plain WebSocket instance
let roomCode = null;
let isConnected = false;
let reconnectAttempts = 0;
let socketId = null;
let connectionMode = 'websocket'; // 'socketio' or 'websocket'
let reconnectTimer = null;
let managedExpiryTimer = null;
let cancelManagedConnect = null;
let awaitingHandshakeAck = false;
let kickedFromRoom = false;    // Socket.IO: set by 'kicked', so the disconnect that follows stays quiet
let pingInterval = null;    // BUGFIX: moved here from inside ws.onopen — it
                             // used to be declared with `let` inside that
                             // closure, which meant the sibling ws.onclose
                             // closure could never see it, throwing
                             // "ReferenceError: pingInterval is not defined"
                             // the moment a connection closed. Module-level
                             // now, so onopen/onclose/connectWebSocket/
                             // disconnectWebSocket all share the same one.
let wsStatus = 'disconnected';
let pendingCallbacks = new Map(); // For request/response patterns

// Event callbacks
const eventHandlers = {
    // Core events
    'state-updated': [],
    'chat-message': [],
    'roll-result': [],
    'event': [],
    'connected': [],
    'disconnected': [],
    'error': [],
    
    // Room events
    'room-joined': [],
    'room-state': [],
    'player-joined': [],
    'player-left': [],
    'room-closed': [],
    
    // Deck events
    'deck-drawn': [],
    'deck-shuffled': [],
    'crown-spread': [],
    'deck-history': [],
    'deck-history-cleared': [],
    
    // Module events
    'module-push': [],
    'module-cleanup': [],
    
    // Voice events
    'voice-offer': [],
    'voice-answer': [],
    'voice-ice-candidate': [],
    'voice-status': [],

    // Media events
    'media_recording': [],

    // GM and VTT events
    'module-list': [],
    'region-updated': [],
    'presence': [],
    'gm_vote_request': [],
    'gm_role_update': [],
    // v4.8: Co-GM / Player / Spectator changes -- distinct from
    // 'gm_role_update' above, which stays dedicated to the single GM seat.
    'role_update': [],
    'character_claimed': [],
    'character_released': [],
    'server_announcement': [],

    // Whiteboard sync events
    'whiteboard-update': [],
    'sync-request': [],
    'sync-state': [],
    'combat-status-update': [],
    'scene-status-update': [],
    'x-card-raised': [],
    'x-card-resumed': [],
    'character-select': [],
    'adventure-timer': [],
    'adventure-log': [],
    // Server-authoritative reply to an 'adventure-timer' tick (see
    // server/adventure.js tickTimer()) — the canonical post-tick state,
    // broadcast to EVERY client in the room (including whoever sent the
    // tick), so every client's timer display converges on the same
    // numbers regardless of who drove the change. See adventure-manager/
    // index.js's applyRemoteTimerTick().
    'timer-ticked': [],
    'handshake_ack': [],

    // NEW: AI GM Bot voice narration (optional) -- base64-encoded audio
    // for the bot's own chat replies, sent by the server alongside
    // 'chat-message'. See js/features/vtt/tts-narration.js, the module
    // that actually registers a listener and plays it.
    'tts-audio': [],

    // NEW: Reactive Soundscape (optional) -- mood/trackId/transitionDuration
    // cue fired by the AI GM Bot on scene changes (or an explicit
    // [MOOD "..."] tag). See js/features/vtt/vtt-connected.js for the
    // listener that actually crossfades via core/soundboard.js.
    'soundboard-ambience': [],
    // Voice table seating set by the GM (positional voice audio).
    'voice-table': [],

    // The server refused an event because this client's role isn't
    // allowed to send it (see the socket server's security.js
    // checkEventPermission). Carries { event, requires, message }. Worth
    // surfacing rather than swallowing: the most likely reason a GM sees
    // one is that they were demoted, or reconnected before the server
    // restored their seat, and a button that used to work has gone quiet.
    'permission-denied': [],

    // An Effect callout. Effect in Fate's Edge is a narrative quantity —
    // Scale mismatch moves Effect, never DV or dice — so it is announced
    // and never stored. This event IS the whole feature: a transient
    // "+++ Effect" banner, a line in the VTT feed, and nothing written to
    // any character or campaign record. Payload: { direction: 1 | -1,
    // steps?, reason?, source?, actor? }. See DATA_SCHEMA.md.
    'effect-called': [],

};

// ============================================================
// UTILITY FUNCTIONS
// ============================================================

/**
 * Get WebSocket configuration from settings
 */
function getWSConfig() {
    const state = getState();
    const settings = state.settings || {};
    
    const defaultUrl = CONFIG.DEFAULT_WS_URL;
    
    return {
        url: settings.wsUrl || localStorage.getItem('fates-edge-ws-url') || defaultUrl,
        room: settings.wsRoom || localStorage.getItem('fates-edge-ws-room') || CONFIG.DEFAULT_ROOM,
        reconnect: settings.wsReconnect !== false && localStorage.getItem('fates-edge-ws-reconnect') !== 'false',
        reconnectInterval: settings.wsReconnectInterval || parseInt(localStorage.getItem('fates-edge-ws-interval') || String(CONFIG.RECONNECT_INTERVAL), 10),
        enabled: settings.wsEnabled !== false && localStorage.getItem('fates-edge-ws-enabled') !== 'false',
        mode: settings.wsMode || localStorage.getItem('fates-edge-ws-mode') || 'websocket'
    };
}

/**
 * NEW: Real local-only mode.
 *
 * `getWSConfig().enabled` already gates both the DOMContentLoaded
 * auto-connect below and every manual connect path, via the
 * `fates-edge-ws-enabled` localStorage flag (and `state.settings.wsEnabled`).
 * These two helpers just give that flag clear, discoverable, inverted-sense
 * names -- "local-only mode" reads better at a VTT-local call site than
 * "WS not enabled" -- and `setLocalOnlyMode(true)` additionally tears down
 * any in-flight connection/reconnect loop immediately, rather than only
 * taking effect on the next page load. See vtt-local.js's "Work fully
 * offline" affordance and the Settings WS-enabled checkbox for the two
 * places a user can flip this.
 */
export function isLocalOnlyMode() {
    return !getWSConfig().enabled;
}

export function setLocalOnlyMode(enabled) {
    try {
        localStorage.setItem('fates-edge-ws-enabled', enabled ? 'false' : 'true');
    } catch (e) {
        console.warn('Could not persist local-only mode to localStorage:', e.message);
    }

    const state = getState();
    state.settings = state.settings || {};
    state.settings.wsEnabled = !enabled;
    updateState(state);

    if (enabled) {
        // Fully offline: stop any in-flight connection attempt and clear
        // the reconnect-backoff loop right away -- don't wait for a page
        // reload for this to take effect.
        disconnectWebSocket();
        wsStatus = 'disabled';
    }

    return isLocalOnlyMode();
}

/**
 * Generate unique request ID for callbacks
 */
function generateRequestId() {
    return `req_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
}

/**
 * Normalize WebSocket URL
 */
function normalizeWSURL(url, room) {
    let normalized = toWebSocketUrl(url);
    
    if (room) {
        const separator = normalized.includes('?') ? '&' : '?';
        normalized += `${separator}room=${room}`;
    }
    
    return normalized;
}

/**
 * Normalize Socket.io URL
 */
function normalizeSocketURL(url) {
    let normalized = url.trim();
    const isSecure = window.location.protocol === 'https:';
    
    if (!normalized.startsWith('http://') && !normalized.startsWith('https://')) {
        normalized = (isSecure ? 'https://' : 'http://') + normalized;
    }
    
    normalized = normalized.replace(/\/+$/, '');
    return normalized;
}

// ============================================================
// STATE (add these near the top)
// ============================================================

let currentServerUrl = null;   // e.g., "ws://foobar:12345" or "https://..."
// Who this client says it is when it joins (joinTable): name, email,
// requested role and room password. Kept for reconnects after a drop; the
// password stays in memory only.
let joinProfile = null;
// The joinTable() promise waiting on the server's answer.
let pendingJoin = null;
// This client's role as the server last told it.
let myRole = null;
// Everyone at the table, as of the last handshake or presence update.
let tableClients = [];

function settleJoin(error, value) {
    const join = pendingJoin;
    pendingJoin = null;
    if (!join) return;
    if (error) join.reject(error); else join.resolve(value);
}
let cachedApiBase = null;      // computed HTTP API base URL

// Helper to get API port override (from config, env, or localStorage)
function getApiPortOverride() {
    // Try environment variable, then localStorage, then fallback to null
    const port = import.meta.env?.VITE_API_PORT || localStorage.getItem('fates-edge-api-port');
    return port ? parseInt(port, 10) : null;
}

// ============================================================
// PLAIN WEBSOCKET MODE
// ============================================================

/**
 * Connect to WebSocket server (plain WebSocket mode)
 */
const storedValue = key => { try { return localStorage.getItem(key) || ''; } catch { return ''; } };

/**
 * Join a table with a server address and campaign code: the connection the
 * VTT, chat, roles, timers and GM checks all use. (Settings' "Server and
 * campaign code" used to open a separate sync connection that none of
 * those saw: the VTT stayed in local mode and players got GM controls.)
 * Remembers the server and room so a reload rejoins. Resolves with
 * { room, role } once the server seats this client; rejects, and stops
 * retrying, if it refuses, can't be reached or doesn't answer.
 */
export function joinTable({ serverUrl, room, name = '', email = '', role = '', password = '' } = {}) {
    const url = toWebSocketUrl(serverUrl || CONFIG.DEFAULT_WS_URL);
    const code = String(room || '').trim().toUpperCase();
    if (!code) return Promise.reject(new Error('Enter the campaign code your host gave you.'));
    disconnectWebSocket();
    joinProfile = { name: String(name).trim(), email: String(email).trim(), role, password };
    try {
        localStorage.setItem('fates-edge-ws-url', url);
        localStorage.setItem('fates-edge-ws-room', code);
        const state = getState();
        updateState({ ...state, settings: { ...(state.settings || {}), wsUrl: url, wsRoom: code } });
    } catch { /* storage full or blocked: still join this time */ }
    return new Promise((resolve, reject) => {
        pendingJoin = { resolve, reject };
        if (!connectWebSocket(code, url)) settleJoin(new Error('Could not open a connection to that server.'));
    });
}

/** This client's role at the table as the server last said, or null when not seated. */
export function getMyTableRole() { return isConnected ? myRole : null; }

/** Everyone at the table, as of the last handshake or presence update. */
export function getTableClients() { return isConnected ? tableClients.slice() : []; }

export function connectManagedRoom(input, name = 'Player') {
    const grant = parseManagedConnection(input);
    disconnectWebSocket();
    return new Promise((resolve, reject) => {
        const client = connectWebSocket(grant.roomCode, grant.serverUrl, {grant, name, resolve, reject});
        if (!client) reject(new Error('Could not open the managed room connection.'));
    });
}

export function connectWebSocket(room = null, url = null, managed = null) {
    if (socket || socketSession) disconnectWebSocket();
    socketInitGeneration++;
    const config = getWSConfig();
    
    // Close existing connection
    if (ws) {
        // BUGFIX: detach onclose before closing. The OLD connection's
        // onclose closure has its own auto-reconnect logic (see below) —
        // left attached, it could fire moments after this new connection
        // attempt starts (racing with it), or double-clear/re-trigger
        // state that this new attempt is already managing.
        ws.onclose = null;
        ws.close();
        ws = null;
    }
    clearInterval(pingInterval);
    pingInterval = null;
    clearTimeout(reconnectTimer);
    clearTimeout(managedExpiryTimer);
    cancelManagedConnect?.();
    cancelManagedConnect = managed ? () => managed.reject(new Error('Room connection cancelled.')) : null;
    isConnected = false;
    awaitingHandshakeAck = true;
    const roomName = room || config.room;
    joinCode = roomName;
    const wsUrl = url || config.url;
    const fullUrl = normalizeWSURL(wsUrl, roomName);
    
    try {
        ws = new WebSocket(fullUrl);
        wsStatus = 'connecting';
        connectionMode = 'websocket';
        
        const client = ws;
        let authenticated = false;
        let pendingInitialState = null;
        const timeoutId = setTimeout(() => {
            if (ws === client && (!authenticated || ws.readyState !== WebSocket.OPEN)) {
                managed?.reject(new Error('The server did not confirm room access.'));
                if (pendingJoin) {
                    settleJoin(new Error('The server did not answer. Check the server address, then try again.'));
                    disconnectWebSocket();
                    return;
                }
                if (managed) { disconnectWebSocket(); return; }
                ws.close();
                wsStatus = 'timeout';
                triggerEvent('error', { message: 'Connection timeout' });
                showToast(i18nText("feature.core.websocket.websocketConnectionTimeout", null, "WebSocket connection timeout"), 'error');
            }
        }, CONFIG.CONNECTION_TIMEOUT);
        
        const ready = () => {
            authenticated = true;
            awaitingHandshakeAck = false;
            cancelManagedConnect = null;
            clearTimeout(timeoutId);
            console.log('🔗 WebSocket connected to:', fullUrl);
            reconnectAttempts = 0;
            wsStatus = 'connected';
            isConnected = true;
            roomCode = roomName;
            currentServerUrl = ws.url;          // Store the full WebSocket URL
            cachedApiBase = null;

            // socketId comes from the server handshake acknowledgement.
            
            const state = getState();
            state.wsStatus = 'connected';
            state.wsRoom = roomName;
            state.wsSocketId = socketId;
            updateState(state);

            // Start keep‑alive pings. pingInterval is module-level (see
            // STATE block above) so ws.onclose/disconnectWebSocket() can
            // see and clear the same one this sets.
            if (pingInterval) clearInterval(pingInterval);
            pingInterval = setInterval(() => {
                if (ws && ws.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify({ type: 'ping', timestamp: Date.now() }));
                }
            }, 30000); // 30 seconds

            // Also reset any reconnect timer
            clearTimeout(reconnectTimer);
            reconnectAttempts = 0;
            
            triggerEvent('connected', { 
                socketId, 
                room: roomName,
                role: myRole,
                clients: tableClients,
                mode: 'websocket',
                url: fullUrl,
                ...(managed ? {managed:true, expiresAt:managed.grant.expiresAt} : {})
            });
            
            showToast(i18nText("feature.core.websocket.connectedToServer", null, "Connected to server"), 'success');
        };
        
        ws.onopen = () => {
            if (ws !== client) return;
            if (!managed) {
                const seat = gmSeatFor(roomName);
                const profile = joinProfile || {};
                client.send(JSON.stringify({
                    type: 'handshake',
                    campaignCode: roomName,
                    // The auto-connect used to join as "Player" whatever
                    // name was saved in Settings.
                    clientName: profile.name || storedValue('fates-edge-client-name') || 'Player',
                    clientEmail: profile.email || storedValue('fates-edge-user-email') || undefined,
                    password: profile.password || undefined,
                    ...(seat ? { role: 'gm', gmSeatToken: seat } : profile.role ? { role: profile.role } : {}),
                    authToken: localStorage.getItem('fates-edge-auth-token') || undefined
                }));
                return;
            }
            client.send(JSON.stringify({type:'handshake', roomToken:managed.grant.roomToken, clientName:managed.name}));
            managedExpiryTimer = setTimeout(() => {
                disconnectWebSocket();
                showToast(i18nText("feature.core.websocket.yourRoomConnectionExpiredGetANew", null, "Your room connection expired. Get a new connection from the manager."), 'warning');
            }, Math.max(0, managed.grant.expiresAt - Date.now()));
        };

        ws.onclose = (event) => {
            if (ws !== client) return;
            managed?.reject(new Error('The managed room connection closed.'));
            cancelManagedConnect = null;
            clearInterval(pingInterval);
            pingInterval = null;
            clearTimeout(timeoutId);
            console.log('🔌 WebSocket disconnected:', event.code, event.reason);
            wsStatus = 'disconnected';
            isConnected = false;
            
            const state = getState();
            state.wsStatus = 'disconnected';
            updateState(state);
            
            triggerEvent('disconnected', { 
                code: event.code, 
                reason: event.reason 
            });
            
            if (pendingJoin && !authenticated) {
                settleJoin(new Error(event.reason || 'Could not reach that server. Check the address, then try again.'));
                disconnectWebSocket();
                return;
            }
            // Kicked, banned, wrong password, room full...: an answer, not a dropped
            // line. Reconnecting would only repeat it (or, after a kick, undo it).
            if (isFinalCloseCode(event.code)) {
                disconnectWebSocket();
                wsStatus = 'refused';
                showToast(closeCodeFeedback(event.code, event.reason), event.code === 4001 ? 'warning' : 'error');
                return;
            }
            if (managed && (!authenticated || event.code === 1008 || managed.grant.expiresAt <= Date.now())) {
                disconnectWebSocket();
                showToast(i18nText("feature.core.websocket.getANewConnectionFromTheManager", null, "Get a new connection from the manager to rejoin this room."), 'warning');
                return;
            }
            if (config.reconnect && reconnectAttempts < CONFIG.MAX_RECONNECT) {
                reconnectAttempts++;
                const delay = config.reconnectInterval * reconnectAttempts;
                console.log(`🔄 Reconnecting in ${delay}ms (attempt ${reconnectAttempts}/${CONFIG.MAX_RECONNECT})...`);
                
                // Settings reads this to say "reconnecting", not just "disconnected".
                wsStatus = 'reconnecting';
                reconnectTimer = setTimeout(() => {
                    connectWebSocket(roomName, wsUrl, managed);
                }, delay);
            } else if (reconnectAttempts >= CONFIG.MAX_RECONNECT) {
                console.log('❌ Max reconnect attempts reached');
                wsStatus = 'failed';
                triggerEvent('error', { message: 'Max reconnect attempts reached' });
                showToast(i18nText("feature.core.websocket.websocketReconnectionFailed", null, "WebSocket reconnection failed"), 'error');
            }
        };
        
        ws.onerror = (error) => {
            if (ws !== client) return;
            managed?.reject(new Error('Could not reach the managed room server.'));
            clearTimeout(timeoutId);
            console.error('WebSocket error:', error);
            wsStatus = 'error';
            triggerEvent('error', { error });
        };
        
        ws.onmessage = (event) => {
            try {
                if (ws !== client) return;
                const data = JSON.parse(event.data);
                if (!managed && !authenticated) {
                    if (data.type === 'handshake_ack' && data.success !== false) {
                        socketId = data.clientId;
                        myRole = data.clientRole || 'player';
                        tableClients = Array.isArray(data.activeClients) ? data.activeClients : [];
                        rememberGmSeat(roomName, data.clientRole, data.gmSeatToken);
                        ready();
                        if (pendingInitialState) handleWebSocketMessage(pendingInitialState);
                        pendingInitialState = null;
                        settleJoin(null, { room: roomName, role: myRole });
                    } else if (data.type === 'error' || data.type === 'handshake_ack') {
                        handleWebSocketMessage(data);
                        if (data.code !== 'GM_CONFLICT') {
                            settleJoin(Object.assign(new Error(data.message || data.error || 'The server refused to seat you.'), { code: data.code }));
                            disconnectWebSocket();
                        }
                        return;
                    } else {
                        if (data.type === 'room-state') pendingInitialState = data;
                        return;
                    }
                }
                if (managed && !authenticated) {
                    if (data.type === 'handshake_ack') {
                        const grant = managed.grant;
                        if (!data.success || data.serverId !== grant.serverId || data.room_id !== grant.roomId || data.placementVersion !== grant.placementVersion) {
                            managed.reject(new Error('The server did not confirm the assigned room. Get a new connection.'));
                            disconnectWebSocket();
                            return;
                        }
                        socketId = data.clientId;
                        myRole = data.clientRole || 'player';
                        tableClients = Array.isArray(data.activeClients) ? data.activeClients : [];
                        if (pendingInitialState) handleWebSocketMessage(pendingInitialState);
                        pendingInitialState = null;
                        ready();
                        managed.resolve({room: grant.roomCode, role: data.clientRole, expiresAt: grant.expiresAt});
                    } else if (data.type === 'error') {
                        managed.reject(new Error('Room access was rejected. Get a new connection from the manager.'));
                        disconnectWebSocket();
                        return;
                    } else {
                        if (data.type === 'room-state') pendingInitialState = data;
                        return;
                    }
                }
                handleWebSocketMessage(data);
            } catch (e) {
                console.error('Failed to parse WebSocket message:', e);
            }
        };
        
        return ws;
    } catch (error) {
        console.error('Failed to create WebSocket connection:', error);
        wsStatus = 'error';
        triggerEvent('error', { error });
        return null;
    }
}

/**
 * Handle incoming WebSocket messages
 */
function handleWebSocketMessage(data) {
    const type = data.type || 'unknown';
    
    // Check for pending callbacks
    if (data.requestId && pendingCallbacks.has(data.requestId)) {
        const callback = pendingCallbacks.get(data.requestId);
        pendingCallbacks.delete(data.requestId);
        callback(data);
        return;
    }
    
    // Dispatch based on message type
    switch(type) {
        case 'connected':
            triggerEvent('connected', data);
            break;
            
        case 'room-state':
        case 'room-joined':
            triggerEvent(type, data);
            if (data.deckRemaining !== undefined) {
                const state = getState();
                state.deckRemaining = data.deckRemaining;
                updateState(state);
            }
            break;
            
        case 'deck-drawn':
            triggerEvent('deck-drawn', data);
            if (data.remaining !== undefined) {
                const state = getState();
                state.deckRemaining = data.remaining;
                updateState(state);
            }
            break;
            
        case 'deck-shuffled':
            triggerEvent('deck-shuffled', data);
            if (data.remaining !== undefined) {
                const state = getState();
                state.deckRemaining = data.remaining;
                updateState(state);
            }
            break;
            
        case 'crown-spread':
            triggerEvent('crown-spread', data);
            if (data.remaining !== undefined) {
                const state = getState();
                state.deckRemaining = data.remaining;
                updateState(state);
            }
            break;
            
        case 'deck-history':
            triggerEvent('deck-history', data);
            break;
            
        case 'deck-history-cleared':
            triggerEvent('deck-history-cleared', data);
            break;
            
        case 'module-push':
            triggerEvent('module-push', data);
            showToast(i18nText("feature.core.websocket.moduleValueLoaded", { value0: data.module?.manifest?.name || i18nText('common.unknown', null, 'unknown') }, "Module {{value0}} loaded"), 'success');
            break;
            
        case 'module-cleanup':
            triggerEvent('module-cleanup', data);
            showToast(i18nText("feature.core.websocket.moduleValueUnloaded", { value0: data.moduleId || i18nText('common.unknown', null, 'unknown') }, "Module {{value0}} unloaded"), 'info');
            break;
            
        case 'player-joined':
            if (Array.isArray(data.clients)) tableClients = data.clients;
            triggerEvent('player-joined', data);
            if (data.clientName) {
                showToast(i18nText("feature.core.websocket.playerValueJoined", { value0: data.clientName }, "Player {{value0}} joined"), 'success');
            }
            break;
            
        case 'player-left':
            if (Array.isArray(data.clients)) tableClients = data.clients;
            triggerEvent('player-left', data);
            if (data.clientName) {
                showToast(i18nText("feature.core.websocket.playerValueLeft", { value0: data.clientName }, "Player {{value0}} left"), 'info');
            }
            break;
            
        case 'chat-message':
            triggerEvent('chat-message', data);
            break;

        case 'tts-audio':
            triggerEvent('tts-audio', data);
            break;

        case 'soundboard-ambience':
            triggerEvent('soundboard-ambience', data);
            break;

        case 'voice-table':
            triggerEvent('voice-table', data);
            break;

        case 'assistant-suggestion-created':
        case 'assistant-suggestion-resolved':
            triggerEvent(type, data);
            break;

        // 'roll-dice' is what older Socket.IO clients emitted for a roll;
        // the server relays both names, so treat them as one event.
        case 'roll-result':
        case 'roll-dice':
            triggerEvent('roll-result', data);
            break;
            
        case 'state-updated':
            // Never merge another client's local state into ours: that is how
            // one reconnect used to overwrite everyone's data. The server no
            // longer relays a `state` blob; listeners read characters/timers.
            triggerEvent('state-updated', data);
            break;
            
        case 'event':
            triggerEvent('event', data);
            break;

        case 'media_recording':
            triggerEvent('media_recording', data);
            break;

        // ============================================================
        // GM and VTT events
        // ============================================================
        case 'module-list':
            triggerEvent('module-list', data);
            break;

        case 'region-updated':
            triggerEvent('region-updated', data);
            break;

        case 'presence':
            triggerEvent('presence', data);
            break;

        case 'gm_vote_request':
            triggerEvent('gm_vote_request', data);
            break;

        case 'gm_role_update':
            rememberGmSeat(roomCode, data.role, data.seatToken);
            if (!data.clientId || data.clientId === socketId) myRole = data.role;
            triggerEvent('gm_role_update', data);
            break;

        case 'role_update':
            if (data.targetId && data.targetId === socketId) myRole = data.role;
            triggerEvent('role_update', data);
            break;

        case 'character_claimed':
            triggerEvent('character_claimed', data);
            break;

        case 'character_released':
            triggerEvent('character_released', data);
            break;

        case 'permission-denied':
            triggerEvent('permission-denied', data);
            break;

        case 'effect-called':
            triggerEvent('effect-called', data);
            break;

        case 'server_announcement':
            triggerEvent('server_announcement', data);
            if (data.message) {
                showToast(data.message, 'info');
            }
            break;
        case 'sync-state':
            triggerEvent('sync-state', data);
            break;

        case 'combat-status-update':
            triggerEvent('combat-status-update', data);
            break;

        case 'scene-status-update':
            triggerEvent('scene-status-update', data);
            break;

        // X-Card / safety tool: broadcast so EVERY connected client (not just
        // the person who clicked it) shows the pause overlay — that's the
        // whole point of an X-Card at a shared table. See app.js's
        // setupXCard()/triggerXCard() for the sender side.
        case 'x-card-raised':
            triggerEvent('x-card-raised', data);
            break;

        case 'x-card-resumed':
            triggerEvent('x-card-resumed', data);
            break;

        case 'character-select':
            triggerEvent('character-select', data);
            break;

        case 'adventure-timer':
            triggerEvent('adventure-timer', data);
            break;

        case 'adventure-log':
            triggerEvent('adventure-log', data);
            break;

        case 'timer-ticked':
            triggerEvent('timer-ticked', data);
            break;

        case 'handshake_ack':
            triggerEvent('handshake_ack', data);
            break;

        // The server sends this just before closing with 4001; ws.onclose
        // tells the player and stops the automatic reconnect.
        case 'kicked':
            triggerEvent('kicked', data);
            break;
        // ============================================================
        // WHITEBOARD SYNC EVENTS
        // ============================================================
        case 'whiteboard-update':
            triggerEvent('whiteboard-update', data);
            break;

        case 'sync-request':
            triggerEvent('sync-request', data);
            break;
            
        case 'error':
            triggerEvent('error', data);
            if (data.message) {
                showToast(connectionFeedback(data), 'error');
            }
            break;
            
        case 'pong':
            // Keep-alive response
            break;
            
        default: {
            // For any unhandled event, dispatch a custom event and also trigger the generic 'event'
            const customEvent = new CustomEvent('ws-message', { detail: data });
            document.dispatchEvent(customEvent);
            // Subscribers listen by message type (onWSEvent('adhoc-timer-
            // ticked', ...)); before this, anything without its own case
            // only reached generic 'event' listeners and was lost to them.
            if (type !== 'event') triggerEvent(type, data);
            triggerEvent('event', data);
            // Optional debug: console.debug('Unhandled WebSocket event type:', type);
        }
    }
}

/**
 * Send a message via WebSocket with optional callback
 */
export function sendWSMessage(data, callback = null) {
    if (awaitingHandshakeAck || !ws || ws.readyState !== WebSocket.OPEN) {
        console.warn('WebSocket not connected');
        if (callback) callback({ error: 'Not connected' });
        return false;
    }
    
    try {
        // Add request ID if callback provided
        if (callback) {
            const requestId = generateRequestId();
            data.requestId = requestId;
            pendingCallbacks.set(requestId, callback);
            
            // Clean up if no response after timeout
            setTimeout(() => {
                if (pendingCallbacks.has(requestId)) {
                    pendingCallbacks.delete(requestId);
                    callback({ error: 'Request timeout' });
                }
            }, 10000);
        }
        
        const message = JSON.stringify(data);
        ws.send(message);
        return true;
    } catch (error) {
        console.error('Failed to send WebSocket message:', error);
        if (callback) callback({ error: error.message });
        return false;
    }
}

/**
 * Disconnect WebSocket (mode-aware — handles both plain WebSocket and Socket.io)
 *
 * BUGFIXES (this pass):
 * 1. Never cleared pingInterval at all — every manual disconnect left a
 *    ping timer running forever (harmless once ws is null since the guard
 *    inside it just no-ops, but it never actually stops).
 * 2. Only ever touched `ws`, never `socket` — every other shared function
 *    in this file (sendMessage, syncState, etc.) branches on
 *    connectionMode, but this one didn't. Calling it while connected via
 *    Socket.io reset all local state to "disconnected" while the actual
 *    Socket.io connection stayed alive underneath.
 * 3. Closing `ws`/`socket` without detaching their close/disconnect
 *    handlers first meant: (a) a duplicate 'disconnected' event fired
 *    when the real close event arrived asynchronously afterward, and much
 *    more importantly (b) for plain WS, onclose's own auto-reconnect logic
 *    doesn't know "user clicked Disconnect" from "connection dropped" — it
 *    would just reconnect anyway, silently undoing the user's action.
 */
export function disconnectWebSocket() {
    socketInitGeneration++;
    settleJoin(new Error('Connection cancelled.'));
    myRole = null;
    tableClients = [];
    socketSession?.dispose();
    socketSession = null;
    cancelManagedConnect?.();
    cancelManagedConnect = null;
    awaitingHandshakeAck = false;
    clearTimeout(managedExpiryTimer);
    managedExpiryTimer = null;
    clearInterval(pingInterval);
    pingInterval = null;
    clearTimeout(reconnectTimer);

    if (connectionMode === 'socketio') {
        if (socket) {
            // Remove our own 'disconnect' listener first so this
            // intentional disconnect doesn't also fire a second
            // 'disconnected' event when Socket.io's async disconnect
            // handler runs (it would otherwise still call triggerEvent
            // itself, moments after we already do below).
            socket.off('disconnect');
            socket.disconnect();
            socket = null;
        }
    } else if (ws) {
        // See note above — detach before closing.
        ws.onclose = null;
        ws.close();
        ws = null;
    }

    reconnectAttempts = 0;
    wsStatus = 'disconnected';
    isConnected = false;
    socketId = null;
    roomCode = null;
    
    const state = getState();
    state.wsStatus = 'disconnected';
    updateState(state);
    
    triggerEvent('disconnected', { reason: 'manual' });
}

/**
 * Check if WebSocket is connected
 */
export function isWSConnected() {
    return isConnected && ws && ws.readyState === WebSocket.OPEN;
}

/**
 * Get WebSocket connection status
 */
export function getWSStatus() {
    return wsStatus;
}

/**
 * Test WebSocket connection
 */
export async function testWSConnection(url, room = null) {
    return new Promise((resolve) => {
        const testUrl = normalizeWSURL(url, room);
        const testWs = new WebSocket(testUrl);
        const timeout = setTimeout(() => {
            testWs.close();
            resolve({ 
                success: false, 
                error: 'Connection timeout',
                url: testUrl
            });
        }, 5000);
        
        testWs.onopen = () => {
            clearTimeout(timeout);
            testWs.close();
            resolve({ 
                success: true, 
                url: testUrl,
                protocol: testWs.protocol || 'ws'
            });
        };
        
        testWs.onerror = (error) => {
            clearTimeout(timeout);
            resolve({ 
                success: false, 
                error: error.message || 'Connection failed',
                url: testUrl
            });
        };
    });
}

// ============================================================
// SOCKET.IO MODE
// ============================================================

/**
 * Initialize Socket.io connection
 */
export function initSocketIO(serverUrl = null, options = {}) {
    disconnectWebSocket();
    const generation = socketInitGeneration;
    return new Promise((resolve, reject) => {
        if (socket) {
            socket.disconnect();
            socket = null;
        }
        clearTimeout(reconnectTimer);
        
        const config = getWSConfig();
        const url = serverUrl || config.url || CONFIG.DEFAULT_SOCKET_URL;
        const normalizedUrl = normalizeSocketURL(url);
        
        try {
            const importSocketIO = async () => (await import('socket.io-client')).io;
            
            importSocketIO().then((io) => {
                if (generation !== socketInitGeneration) throw new Error('Connection cancelled');
                const socketOptions = {
                    transports: ['websocket', 'polling'],
                    reconnection: true,
                    reconnectionAttempts: CONFIG.MAX_RECONNECT,
                    reconnectionDelay: 1000,
                    reconnectionDelayMax: 5000,
                    timeout: CONFIG.CONNECTION_TIMEOUT,
                    ...options
                };
                
                socket = io(normalizedUrl, socketOptions);
                const client = socket;
                connectionMode = 'socketio';
                socketSession = createSocketIOSession(client, {
                    onNotReady(status = 'joining') {
                        isConnected = false;
                        socketId = null;
                        wsStatus = client.connected ? status : 'disconnected';
                        updateState({ ...getState(), wsStatus, wsSocketId: null });
                    },
                    seatFor: gmSeatFor,
                    onReady(data) {
                        rememberGmSeat(data.room, data.clientRole, data.gmSeatToken);
                        myRole = data.clientRole || 'player';
                        if (Array.isArray(data.clients)) tableClients = data.clients;
                        isConnected = true;
                        socketId = client.id;
                        roomCode = data.room;
                        wsStatus = 'connected';
                        updateState({ ...getState(), wsStatus, wsRoom: roomCode, wsSocketId: socketId });
                        triggerEvent('connected', { socketId, room: roomCode, role: myRole, clients: tableClients, mode: 'socketio', url: normalizedUrl });
                        showToast(i18nText('feature.core.websocket.connectedToServer', null, 'Connected to server'), 'success');
                    },
                    onError(error) { triggerEvent('error', { message: error.message, error }); },
                });
                
                socket.on('connect', () => {
                    console.log('🔗 Socket.io connected to:', normalizedUrl);
                    kickedFromRoom = false;
                    reconnectAttempts = 0;
                    currentServerUrl = socket.io.uri;   // e.g., "https://foobar:12345" (Socket.io uses http(s))
                    cachedApiBase = null;

                    // Resolves transport setup only. Game readiness follows room-joined.
                    resolve(socket);
                });
                
                socket.on('connect_error', (error) => {
                    console.warn('Socket.io connection error:', error);
                    reconnectAttempts++;
                    
                    if (reconnectAttempts >= CONFIG.MAX_RECONNECT) {
                        wsStatus = 'failed';
                        triggerEvent('error', { 
                            message: 'Failed to connect to server', 
                            error 
                        });
                        showToast(i18nText("feature.core.websocket.failedToConnectToServer", null, "Failed to connect to server"), 'error');
                        reject(error);
                    }
                });
                
                socket.on('disconnect', (reason) => {
                    console.log('🔌 Socket.io disconnected:', reason);
                    isConnected = false;
                    socketId = null;
                    wsStatus = 'disconnected';
                    
                    const state = getState();
                    state.wsStatus = 'disconnected';
                    updateState(state);
                    
                    triggerEvent('disconnected', { reason });
                    
                    if (reason !== 'io client disconnect' && !kickedFromRoom) {
                        showToast(i18nText("feature.core.websocket.disconnectedFromServer", null, "Disconnected from server"), 'warning');
                    }
                });
                
                socket.on('error', (error) => {
                    console.error('Socket.io error:', error);
                    triggerEvent('error', { ...error, error, message: connectionFeedback(error) });
                    showToast(connectionFeedback(error), 'error');
                });
                
                setupSocketIOListeners();
                
            }).catch(err => {
                reject(new Error('Failed to load Socket.io: ' + err.message));
            });
        } catch (err) {
            reject(err);
        }
    });
}

/**
 * Set up Socket.io event listeners
 */
function setupSocketIOListeners() {
    if (!socket) return;

    // Socket.IO drops events nobody listens for by name. Every server
    // event without an explicit listener below still reaches onWSEvent()
    // subscribers, matching the plain-WebSocket default case.
    socket.onAny((event, data) => {
        if (socket.listeners(event).length === 0) triggerEvent(event, data);
    });
    socket.on('roll-dice', (data) => triggerEvent('roll-result', data));
    
    // Room events
    socket.on('room-joined', (data) => {
        roomCode = data.room;
        triggerEvent('room-joined', data);
        if (data.deckRemaining !== undefined) {
            const state = getState();
            state.deckRemaining = data.deckRemaining;
            updateState(state);
        }
    });
    
    socket.on('room-state', (data) => {
        if (data && data.data) {
            importData(data.data);
            showToast(i18nText("feature.core.websocket.campaignStateLoadedFromServer", null, "Campaign state loaded from server"), 'success');
        }
        triggerEvent('room-state', data);
    });
    
    socket.on('state-updated', (data) => {
        // See the plain-WebSocket case: never merge another client's state into ours.
        triggerEvent('state-updated', data);
    });
    
    // Player events
    socket.on('player-joined', (data) => {
        triggerEvent('player-joined', data);
        if (data.clientName) {
            showToast(i18nText("feature.core.websocket.playerValueJoined", { value0: data.clientName }, "Player {{value0}} joined"), 'success');
        }
    });
    
    socket.on('player-left', (data) => {
        triggerEvent('player-left', data);
        if (data.clientName) {
            showToast(i18nText("feature.core.websocket.playerValueLeft", { value0: data.clientName }, "Player {{value0}} left"), 'info');
        }
    });
    
    // Deck events
    socket.on('deck-drawn', (data) => {
        triggerEvent('deck-drawn', data);
        if (data.remaining !== undefined) {
            const state = getState();
            state.deckRemaining = data.remaining;
            updateState(state);
        }
    });
    
    socket.on('deck-shuffled', (data) => {
        triggerEvent('deck-shuffled', data);
        if (data.remaining !== undefined) {
            const state = getState();
            state.deckRemaining = data.remaining;
            updateState(state);
        }
    });
    
    socket.on('crown-spread', (data) => {
        triggerEvent('crown-spread', data);
        if (data.remaining !== undefined) {
            const state = getState();
            state.deckRemaining = data.remaining;
            updateState(state);
        }
    });
    
    socket.on('deck-history', (data) => {
        triggerEvent('deck-history', data);
    });
    
    socket.on('deck-history-cleared', (data) => {
        triggerEvent('deck-history-cleared', data);
    });
    
    // Module events
    socket.on('module-push', (data) => {
        triggerEvent('module-push', data);
        showToast(i18nText("feature.core.websocket.moduleValueLoaded", { value0: data.module?.manifest?.name || i18nText('common.unknown', null, 'unknown') }, "Module {{value0}} loaded"), 'success');
    });
    
    socket.on('module-cleanup', (data) => {
        triggerEvent('module-cleanup', data);
        showToast(i18nText("feature.core.websocket.moduleValueUnloaded", { value0: data.moduleId || i18nText('common.unknown', null, 'unknown') }, "Module {{value0}} unloaded"), 'info');
    });
    
    // Chat and rolls
    socket.on('chat-message', (data) => {
        triggerEvent('chat-message', data);
    });

    socket.on('tts-audio', (data) => {
        triggerEvent('tts-audio', data);
    });

    socket.on('soundboard-ambience', (data) => {
        triggerEvent('soundboard-ambience', data);
    });

    socket.on('voice-table', (data) => {
        triggerEvent('voice-table', data);
    });

    // AI-GM proposals and live scene state must reach the same subscribers
    // on both transports; a generic 'event' does not notify named handlers.
    for (const event of ['assistant-suggestion-created', 'assistant-suggestion-resolved',
        'scene-status-update', 'combat-status-update', 'sync-state']) {
        socket.on(event, data => triggerEvent(event, data));
    }

    socket.on('roll-result', (data) => {
        triggerEvent('roll-result', data);
    });
    
    // Voice events
    socket.on('voice-offer', (data) => {
        triggerEvent('voice-offer', data);
    });
    
    socket.on('voice-answer', (data) => {
        triggerEvent('voice-answer', data);
    });
    
    socket.on('voice-ice-candidate', (data) => {
        triggerEvent('voice-ice-candidate', data);
    });
    
    socket.on('voice-status', (data) => {
        triggerEvent('voice-status', data);
    });

    // Media events
    socket.on('media_recording', (data) => {
        triggerEvent('media_recording', data);
    });

    // ============================================================
    // GM and VTT events (Socket.io)
    // ============================================================
    socket.on('module-list', (data) => {
        triggerEvent('module-list', data);
    });

    socket.on('region-updated', (data) => {
        triggerEvent('region-updated', data);
    });

    socket.on('presence', (data) => {
        triggerEvent('presence', data);
    });

    socket.on('gm_vote_request', (data) => {
        triggerEvent('gm_vote_request', data);
    });

    socket.on('gm_role_update', (data) => {
        rememberGmSeat(roomCode, data?.role, data?.seatToken);
        socketSession?.setRole?.(data?.role);
        triggerEvent('gm_role_update', data);
    });

    socket.on('role_update', (data) => {
        triggerEvent('role_update', data);
    });

    socket.on('character_claimed', (data) => {
        triggerEvent('character_claimed', data);
    });

    socket.on('character_released', (data) => {
        triggerEvent('character_released', data);
    });

    socket.on('permission-denied', (data) => {
        triggerEvent('permission-denied', data);
    });

    socket.on('effect-called', (data) => {
        triggerEvent('effect-called', data);
    });

    socket.on('server_announcement', (data) => {
        triggerEvent('server_announcement', data);
        if (data.message) {
            showToast(data.message, 'info');
        }
    });

    // ============================================================
    // WHITEBOARD SYNC EVENTS (Socket.io)
    // ============================================================
    socket.on('whiteboard-update', (data) => {
        triggerEvent('whiteboard-update', data);
    });

    socket.on('sync-request', (data) => {
        triggerEvent('sync-request', data);
    });

    // ============================================================
    // ADVENTURE ENGINE (Socket.io) — mirrors the plain-WebSocket
    // handling above so the adventure timer sync loop works on both
    // transports. See server/socketio-handlers.js's 'adventure-timer'
    // handler for the server side.
    // ============================================================
    socket.on('timer-ticked', (data) => {
        triggerEvent('timer-ticked', data);
    });

    // Other events. A nested { type } (X-card, spell cards, scene and
    // combat status) arrives over plain WebSocket under that type, since
    // the server spreads the payload over its envelope; do the same here
    // so the named handlers fire on both transports.
    socket.on('event', (data) => {
        if (data && typeof data.type === 'string' && data.type !== 'event') triggerEvent(data.type, data);
        triggerEvent('event', data);
    });
    
    // Kicked by the GM: the server disconnects this socket right after, and
    // Socket.IO does not reconnect a server-side disconnect.
    socket.on('kicked', (data) => {
        kickedFromRoom = true;
        triggerEvent('kicked', data);
        showToast(closeCodeFeedback(4001, data?.reason), 'warning');
    });

    socket.on('room-closed', () => {
        triggerEvent('room-closed');
        showToast(i18nText("feature.core.websocket.roomClosedByHost", null, "Room closed by host"), 'warning');
        isConnected = false;
        socketId = null;
        roomCode = null;
    });
}

/**
 * Join a room (Socket.io)
 */
export function joinRoom(code, clientData = {}) {
    if (!socketSession) return Promise.reject(new Error('Not connected'));
    joinCode = code;
    return socketSession.join(code, { ...clientData,
        authToken: clientData.authToken ?? localStorage.getItem('fates-edge-auth-token') ?? undefined });
}

/**
 * Leave current room (Socket.io)
 */
export function leaveRoom() {
    socketSession?.leave();
    roomCode = null;
}

// ============================================================
// SHARED FUNCTIONS
// ============================================================

/**
 * Register event handler
 */
export function onEvent(event, callback) {
    // Register on demand: a fixed list here silently dropped subscribers
    // to real server events it didn't name (adhoc timers, AI-GM
    // suggestions, whiteboard pings).
    (eventHandlers[event] ||= []).push(callback);
}

/**
 * Alias for onEvent
 */
export function onWSEvent(event, callback) {
    return onEvent(event, callback);
}

/**
 * Remove event handler
 */
export function offEvent(event, callback) {
    if (eventHandlers[event]) {
        const index = eventHandlers[event].indexOf(callback);
        if (index !== -1) {
            eventHandlers[event].splice(index, 1);
        }
    }
}

/**
 * Alias for offEvent
 */
export function offWSEvent(event, callback) {
    return offEvent(event, callback);
}

/**
 * Trigger event
 */
function triggerEvent(event, data) {
    if (eventHandlers[event]) {
        eventHandlers[event].forEach(cb => {
            try {
                cb(data);
            } catch (err) {
                console.error('Event handler error:', err);
            }
        });
    }
}

/**
 * Check if connected to server
 */
export function isConnectedToServer() {
    if (connectionMode === 'socketio') {
        return isConnected && socket?.connected;
    }
    return isWSConnected();
}

/**
 * Get current room code
 */
export function getRoomCode() {
    return roomCode;
}

/**
 * Get socket ID
 */
export function getSocketId() {
    return socketId;
}

/**
 * Get connection mode
 */
export function getConnectionMode() {
    return connectionMode;
}

/**
 * Get connected clients in room
 */
export function getConnectedClients() {
    return new Promise((resolve) => {
        if (connectionMode === 'socketio') {
            if (!isConnected || !socket || !socket.connected || !roomCode) {
                resolve([]);
                return;
            }
            socket.emit('get-clients', (clients) => {
                resolve(clients || []);
            });
            setTimeout(() => resolve([]), 2000);
        } else {
            // Plain WebSocket - send request
            sendWSMessage({ type: 'get-clients', room: roomCode }, (response) => {
                resolve(response.clients || []);
            });
            setTimeout(() => resolve([]), 2000);
        }
    });
}

/**
 * Send a message (shared)
 */
export function sendMessage(data) {
    if (connectionMode === 'socketio') {
        if (!isConnected || !socket || !socket.connected) {
            console.warn('Cannot send message: not connected to server');
            return false;
        }
        // No server handles a bare 'message' event: send under the
        // payload's own type, as the plain-WebSocket path does.
        if (!data || typeof data.type !== 'string') return false;
        const { type, ...payload } = data;
        socket.emit(type, { ...payload, room: roomCode });
        return true;
    } else {
        return sendWSMessage(data);
    }
}

/**
 * Sync state to server (shared)
 */
export function syncState(state) {
    if (connectionMode === 'socketio') {
        if (!isConnected || !socket || !socket.connected || !roomCode) {
            console.warn('Cannot sync: not connected to server');
            return false;
        }
        socket.emit('sync-state', state);
        return true;
    } else {
        return sendWSMessage({ 
            type: 'sync-state', 
            state, 
            socketId, 
            room: roomCode 
        });
    }
}

/**
 * Send chat message (shared)
 */
export function sendChatMessage(message) {
    if (connectionMode === 'socketio') {
        if (!isConnected || !socket || !socket.connected || !roomCode) {
            console.warn('Cannot send chat: not connected to server');
            return false;
        }
        socket.emit('chat-message', { message, room: roomCode });
        return true;
    } else {
        return sendWSMessage({ 
            type: 'chat-message', 
            message, 
            socketId, 
            room: roomCode 
        });
    }
}

/**
 * Send dice roll (shared)
 */
export function sendRoll(rollData) {
    if (connectionMode === 'socketio') {
        if (!isConnected || !socket || !socket.connected || !roomCode) {
            console.warn('Cannot send roll: not connected to server');
            return false;
        }
        // Same event name as the plain-WebSocket path, so every client's
        // 'roll-result' listener sees it whichever transport sent it.
        socket.emit('roll-result', { ...rollData, room: roomCode });
        return true;
    } else {
        return sendWSMessage({ 
            type: 'roll-result', 
            ...rollData, 
            socketId, 
            room: roomCode 
        });
    }
}

/**
 * Send custom event (shared)
 */
export function sendEvent(eventData) {
    if (connectionMode === 'socketio') {
        if (!isConnected || !socket || !socket.connected || !roomCode) {
            console.warn('Cannot send event: not connected to server');
            return false;
        }
        // A typed event goes out under its own name, exactly as on plain
        // WebSocket (whose { type: 'event', ...eventData } lets the nested
        // type win). Wrapped in 'event' here, ad-hoc timers never reached
        // the timer engine, state-updated never stored the roster, and
        // presence/character-select never updated the client list.
        if (typeof eventData?.type === 'string' && eventData.type !== 'event') {
            const { type, ...payload } = eventData;
            socket.emit(type, { ...payload, room: roomCode });
            return true;
        }
        socket.emit('event', { ...eventData, room: roomCode });
        return true;
    } else {
        return sendWSMessage({ 
            type: 'event', 
            ...eventData, 
            socketId, 
            room: roomCode 
        });
    }
}

/**
 * Ask the room server for its adventure (the public, player-safe view).
 * The answer arrives as an 'adventure-state' event on both transports:
 * plain WebSocket replies with a typed message; Socket.IO answers the
 * request's callback, which is re-emitted here under the same name.
 */
export function requestAdventureState() {
    if (connectionMode === 'socketio') {
        if (!isConnected || !socket || !socket.connected || !roomCode) return false;
        socket.emit('adventure-state', (data) => {
            if (data && !data.error) triggerEvent('adventure-state', data);
        });
        return true;
    }
    return sendWSMessage({ type: 'adventure-state-request' });
}

/**
 * Send media broadcast (shared)
 */
export function sendMediaBroadcast(data) {
    if (connectionMode === 'socketio') {
        if (!isConnected || !socket || !socket.connected || !roomCode) {
            return false;
        }
        socket.emit('media_recording', { ...data, room: roomCode });
        return true;
    } else {
        return sendWSMessage({ 
            type: 'media_recording', 
            ...data, 
            socketId, 
            room: roomCode 
        });
    }
}

/**
 * Returns the HTTP API base URL (e.g., "http://foobar:1000/api")
 * derived from the WebSocket/Socket.io connection URL.
 * Falls back to an empty string (relative path) if not connected.
 */
export function getApiBaseUrl() {
    if (cachedApiBase !== null) return cachedApiBase;

    if (!currentServerUrl) {
        // Not connected – fallback to relative path
        cachedApiBase = '';
        return cachedApiBase;
    }

    try {
        const url = new URL(currentServerUrl);
        
        // Convert ws(s) → http(s)
        url.protocol = url.protocol.replace('ws', 'http');
        
        // Override port if configured
        const apiPort = getApiPortOverride();
        if (apiPort !== null) {
            url.port = String(apiPort);
        }
        
        // Append '/api' (or adjust if your API uses a different path)
        url.pathname = '/api';
        
        cachedApiBase = url.toString().replace(/\/$/, '');
        return cachedApiBase;
    } catch (e) {
        console.warn('[WebSocket] Failed to derive API base URL:', e);
        cachedApiBase = '';
        return cachedApiBase;
    }
}

// ============================================================
// DECK OPERATIONS
// ============================================================

/**
 * Draw cards from deck
 */
export function drawCards(count = 1, region = 'Acasia') {
    return new Promise((resolve) => {
        const data = { count, region };
        
        if (connectionMode === 'socketio') {
            if (!isConnected || !socket || !socket.connected || !roomCode) {
                resolve({ error: 'Not connected' });
                return;
            }
            socket.emit('deck-draw', data, (response) => {
                resolve(response);
            });
            setTimeout(() => resolve({ error: 'Timeout' }), 10000);
        } else {
            sendWSMessage({ 
                type: 'deck-draw', 
                ...data, 
                socketId, 
                room: roomCode 
            }, (response) => {
                resolve(response);
            });
        }
    });
}

/**
 * Shuffle deck
 */
export function shuffleDeck() {
    return new Promise((resolve) => {
        if (connectionMode === 'socketio') {
            if (!isConnected || !socket || !socket.connected || !roomCode) {
                resolve({ error: 'Not connected' });
                return;
            }
            socket.emit('deck-shuffle', (response) => {
                resolve(response);
            });
            setTimeout(() => resolve({ error: 'Timeout' }), 10000);
        } else {
            sendWSMessage({ 
                type: 'deck-shuffle', 
                socketId, 
                room: roomCode 
            }, (response) => {
                resolve(response);
            });
        }
    });
}

/**
 * Draw crown spread
 */
export function drawCrownSpread(region = 'Acasia') {
    return new Promise((resolve) => {
        const data = { region };
        
        if (connectionMode === 'socketio') {
            if (!isConnected || !socket || !socket.connected || !roomCode) {
                resolve({ error: 'Not connected' });
                return;
            }
            socket.emit('crown-spread', data, (response) => {
                resolve(response);
            });
            setTimeout(() => resolve({ error: 'Timeout' }), 10000);
        } else {
            sendWSMessage({ 
                type: 'crown-spread', 
                ...data, 
                socketId, 
                room: roomCode 
            }, (response) => {
                resolve(response);
            });
        }
    });
}

/**
 * Get deck history
 */
export function getDeckHistory() {
    return new Promise((resolve) => {
        if (connectionMode === 'socketio') {
            if (!isConnected || !socket || !socket.connected || !roomCode) {
                resolve({ error: 'Not connected' });
                return;
            }
            socket.emit('deck-history', (response) => {
                resolve(response);
            });
            setTimeout(() => resolve({ error: 'Timeout' }), 5000);
        } else {
            sendWSMessage({ 
                type: 'deck-history', 
                socketId, 
                room: roomCode 
            }, (response) => {
                resolve(response);
            });
        }
    });
}

/**
 * Clear deck history
 */
export function clearDeckHistory() {
    return new Promise((resolve) => {
        if (connectionMode === 'socketio') {
            if (!isConnected || !socket || !socket.connected || !roomCode) {
                resolve({ error: 'Not connected' });
                return;
            }
            socket.emit('deck-history-clear', (response) => {
                resolve(response);
            });
            setTimeout(() => resolve({ error: 'Timeout' }), 5000);
        } else {
            sendWSMessage({ 
                type: 'deck-history-clear', 
                socketId, 
                room: roomCode 
            }, (response) => {
                resolve(response);
            });
        }
    });
}

// ============================================================
// MODULE OPERATIONS
// ============================================================

/**
 * Request module push
 */
export function requestModulePush(moduleId) {
    return new Promise((resolve) => {
        const data = { moduleId };
        
        if (connectionMode === 'socketio') {
            if (!isConnected || !socket || !socket.connected) {
                resolve({ error: 'Not connected' });
                return;
            }
            socket.emit('module-push-request', data, (response) => {
                resolve(response);
            });
            setTimeout(() => resolve({ error: 'Timeout' }), 10000);
        } else {
            sendWSMessage({ 
                type: 'module-push-request', 
                ...data, 
                socketId, 
                room: roomCode 
            }, (response) => {
                resolve(response);
            });
        }
    });
}

/**
 * Request module cleanup
 */
export function requestModuleCleanup(moduleId) {
    return new Promise((resolve) => {
        const data = { moduleId };
        
        if (connectionMode === 'socketio') {
            if (!isConnected || !socket || !socket.connected) {
                resolve({ error: 'Not connected' });
                return;
            }
            socket.emit('module-cleanup-request', data, (response) => {
                resolve(response);
            });
            setTimeout(() => resolve({ error: 'Timeout' }), 5000);
        } else {
            sendWSMessage({ 
                type: 'module-cleanup-request', 
                ...data, 
                socketId, 
                room: roomCode 
            }, (response) => {
                resolve(response);
            });
        }
    });
}

/**
 * List available modules
 */
export function listModules() {
    return new Promise((resolve) => {
        if (connectionMode === 'socketio') {
            if (!isConnected || !socket || !socket.connected) {
                resolve({ error: 'Not connected' });
                return;
            }
            socket.emit('module-list', (response) => {
                resolve(response);
            });
            setTimeout(() => resolve({ error: 'Timeout' }), 5000);
        } else {
            sendWSMessage({ 
                type: 'module-list', 
                socketId, 
                room: roomCode 
            }, (response) => {
                resolve(response);
            });
        }
    });
}

// ============================================================
// VOICE OPERATIONS
// ============================================================

/**
 * Send voice offer
 */
export function sendVoiceOffer(data) {
    if (connectionMode === 'socketio') {
        if (!isConnected || !socket || !socket.connected) return false;
        socket.emit('voice-offer', data);
        return true;
    } else {
        return sendWSMessage({ type: 'voice-offer', ...data, socketId, room: roomCode });
    }
}

/**
 * Send voice answer
 */
export function sendVoiceAnswer(data) {
    if (connectionMode === 'socketio') {
        if (!isConnected || !socket || !socket.connected) return false;
        socket.emit('voice-answer', data);
        return true;
    } else {
        return sendWSMessage({ type: 'voice-answer', ...data, socketId, room: roomCode });
    }
}

/**
 * Send ICE candidate
 */
export function sendVoiceICECandidate(data) {
    if (connectionMode === 'socketio') {
        if (!isConnected || !socket || !socket.connected) return false;
        socket.emit('voice-ice-candidate', data);
        return true;
    } else {
        return sendWSMessage({ type: 'voice-ice-candidate', ...data, socketId, room: roomCode });
    }
}

/**
 * Send voice status
 */
/**
 * Send a table-audio cue (music play/stop, a one-shot effect, or the GM's mix)
 * on the existing GM-gated 'soundboard-ambience' relay. The server only lets
 * GM-side roles send it; see core/mixer-rules.js for the payload shapes.
 */
/** Share the voice table seating (GM-side only; the server refuses players). */
export function sendVoiceTable(data) {
    if (connectionMode === 'socketio') {
        if (!isConnected || !socket || !socket.connected) return false;
        socket.emit('voice-table', data);
        return true;
    }
    return sendWSMessage({ type: 'voice-table', ...data, socketId, room: roomCode });
}

export function sendSoundboardCue(data) {
    if (connectionMode === 'socketio') {
        if (!isConnected || !socket || !socket.connected) return false;
        socket.emit('soundboard-ambience', data);
        return true;
    }
    return sendWSMessage({ type: 'soundboard-ambience', ...data, socketId, room: roomCode });
}

export function sendVoiceStatus(data) {
    if (connectionMode === 'socketio') {
        if (!isConnected || !socket || !socket.connected) return false;
        socket.emit('voice-status', data);
        return true;
    } else {
        return sendWSMessage({ type: 'voice-status', ...data, socketId, room: roomCode });
    }
}

/**
 * Change another client's role -- Co-GM / Assistant GM / Player /
 * Spectator (see the socket-server's ROLES.md and room.js's
 * handleRoleChangeRequest()). GM-only server-side: the server checks
 * THIS connection's own role, not anything passed here, so a non-GM
 * caller just gets rejected -- no client-side permission check needed
 * before calling this.
 *
 * `persist`: false (default) grants the role for the target's current
 * connection only; true saves it to their account so it survives
 * reconnects. Demotions (anything moving OFF co-gm/assistant-gm) always
 * persist server-side regardless of what's passed here.
 *
 * Fire-and-forget over both transports, matching kick/ban's existing
 * pattern in this file (see sendWS/sendWSMessage calls above) -- the
 * actual result arrives as a 'role_update' broadcast to the whole room
 * (see vtt-connected.js's roleUpdateHandler), not a direct response to
 * this call.
 */
export function changeRole(targetId, role, persist = false) {
    if (!targetId || !role) return false;
    if (connectionMode === 'socketio') {
        if (!isConnected || !socket || !socket.connected) return false;
        socket.emit('role_change_request', { targetId, role, persist });
        return true;
    } else {
        return sendWSMessage({ type: 'role_change_request', targetId, role, persist });
    }
}

// ============================================================
// INITIALIZATION
// ============================================================

/**
 * Initialize WebSocket with settings (auto-detect mode)
 */
export function initWebSocket(options = {}) {
    const config = getWSConfig();
    
    if (!config.enabled) {
        console.log('🔇 WebSocket disabled in settings');
        wsStatus = 'disabled';
        return null;
    }
    
    const mode = options.mode || config.mode || 'websocket';
    
    if (mode === 'socketio') {
        return initSocketIO(config.url, options).then(() =>
            joinRoom(options.room || config.room, options.clientData || {}), err => {
            console.error('Socket.io init failed, falling back to WebSocket:', err);
            return connectWebSocket(config.room, config.url);
        });
    } else {
        return connectWebSocket(config.room, config.url);
    }
}

// ============================================================
// AUTO-CONNECT ON PAGE LOAD
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
    const config = getWSConfig();
    if (config.enabled && config.mode !== 'socketio') {
        setTimeout(() => {
            initWebSocket();
        }, 1000);
    }
});

// ============================================================
// DEFAULT EXPORT
// ============================================================

export default {
    connectManagedRoom,
    joinTable,
    getMyTableRole,
    getTableClients,
    // Plain WebSocket
    connectWebSocket,
    disconnectWebSocket,
    isWSConnected,
    getWSStatus,
    testWSConnection,
    sendWSMessage,
    
    // Socket.io
    initSocketIO,
    joinRoom,
    leaveRoom,
    
    // Shared
    initWebSocket,
    isLocalOnlyMode,
    setLocalOnlyMode,
    onEvent,
    onWSEvent,
    offEvent,
    offWSEvent,
    isConnectedToServer,
    getRoomCode,
    getSocketId,
    getConnectionMode,
    sendMessage,
    syncState,
    sendChatMessage,
    sendRoll,
    sendEvent,
    requestAdventureState,
    getConnectedClients,
    getApiBaseUrl,
    sendMediaBroadcast,
    
    // Deck operations (now return Promises)
    drawCards,
    shuffleDeck,
    drawCrownSpread,
    getDeckHistory,
    clearDeckHistory,
    
    // Module operations (now return Promises)
    requestModulePush,
    requestModuleCleanup,
    listModules,
    
    // Voice operations
    sendVoiceOffer,
    sendVoiceAnswer,
    sendVoiceICECandidate,
    sendVoiceStatus,
    sendSoundboardCue,
    sendVoiceTable
};
