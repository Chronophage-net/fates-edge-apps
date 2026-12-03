/**
 * Voice Chat Integration for VTT
 * Pure state manager for voice clients and WebRTC signaling.
 * UI updates are handled by the VTT module.
 * Updated for unified WebSocket module.
 */

import { t as i18nText } from '@core/i18n.js';
import { initMediaModule } from '@core/media.js';
import { getState, getStableClientId } from '@core/state.js';
import { VoiceChat } from '@components/VoiceChat.js';
import { sendVoiceOffer, sendVoiceAnswer, sendVoiceICECandidate, sendVoiceStatus, sendVoiceTable, getSocketId, isConnectedToServer, onWSEvent, offWSEvent } from '@core/websocket.js';
import { getMyStoredRole, isGmLikeRole } from '@core/feature-toggles.js';
import { fetchTurnIceServers } from '@core/turn.js';
import { showToast } from '@components/Toast.js';
import { shouldInitiate, offerCollision, displayState, CandidateQueue, voicePrefFor, writeVoicePref, isPushToTalkKey } from './voice-mesh.js';
import { mergeSeats, relativePosition, stereoPan } from './voice-table.js';

// ============================================================
// STATE
// ============================================================

let voiceChat = null;
let voiceClients = new Map(); // clientId -> { name, stream, speaking, connectionState }
let isInitialized = false;
let activityCleanup = null;
// 👇 FIX: was a single overwritable slot (`_clientChangeCallback`). Any
// second caller of onVoiceClientsChanged() (e.g. a feature other than the
// main VTT module wanting to react to who's speaking) would silently
// replace the first subscriber instead of adding a second one. It also
// never returned anything, so `voiceUnsubscribe = onVoiceClientsChanged(...)`
// always set `voiceUnsubscribe` to undefined -- the `if (voiceUnsubscribe)
// voiceUnsubscribe()` cleanup calls in vtt-connected.js/vtt-local.js were
// dead code that never actually unsubscribed anything. Now a proper set of
// subscribers, each with a real unsubscribe function.
let clientChangeCallbacks = new Set();
let _lastClientInfo = new Map();
let wsEventListeners = [];
let speakingDetectors = new Map();
let audioContexts = new Map(); // clientId -> AudioContext, so detectSpeaking()'s contexts can actually be closed
const candidateQueue = new CandidateQueue();
const retryTimers = new Map();    // clientId -> timeout for a failed/disconnected link
let pushToTalk = false;
let pttHeld = false;
let pttCleanup = null;

const myName = () => localStorage.getItem('fates-edge-client-name') || 'Player';

// ─── Positional audio ─────────────────────────────────────────────────
// Every voice plays through Web Audio: source → panner → gain → speakers,
// positioned by where its owner sits at the voice table relative to you.
// The <audio> element stays attached but muted: Chrome only feeds a remote
// WebRTC stream into Web Audio while some element is playing it.
const SPATIAL_KEY = 'fates-edge-voice-spatial';
let playbackCtx = null;
const playbackNodes = new Map();    // clientId -> { source, panner, stereo, gain }
let tableLayout = {};               // GM-set seats: clientId -> angle
const tableListeners = new Set();
let spatialOn = (() => { try { return localStorage.getItem(SPATIAL_KEY) !== 'off'; } catch { return true; } })();

const isGM = () => !isConnectedToServer() || isGmLikeRole(getMyStoredRole());
let testSelfId = null; // tests only (see _voiceTest below)
const selfId = () => testSelfId || getSocketId();

function getPlaybackCtx() {
    if (playbackCtx) return playbackCtx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try { playbackCtx = new Ctx(); } catch { playbackCtx = null; }
    return playbackCtx;
}

/** Everyone's seat, including your own (consistent on every client). */
export function getTableSeats() {
    return mergeSeats(tableLayout, [selfId(), ...voiceClients.keys()].filter(Boolean));
}
export function onTableChange(cb) { tableListeners.add(cb); return () => tableListeners.delete(cb); }
function emitTable() {
    const seats = getTableSeats();
    tableListeners.forEach(cb => { try { cb(seats); } catch (e) { console.warn('[Voice] table subscriber', e); } });
}

/** Re-aim every voice at its seat, relative to your own. */
function updatePositions() {
    const seats = getTableSeats();
    const me = seats[selfId()];
    for (const [clientId, nodes] of playbackNodes) {
        const them = seats[clientId];
        if (me === undefined || them === undefined) continue;
        const pos = spatialOn ? relativePosition(me, them) : { x: 0, y: 0, z: -1 };
        try {
            if (nodes.panner?.positionX) {
                const t = playbackCtx.currentTime;
                nodes.panner.positionX.setTargetAtTime(pos.x, t, 0.1);
                nodes.panner.positionY.setTargetAtTime(0, t, 0.1);
                nodes.panner.positionZ.setTargetAtTime(pos.z, t, 0.1);
            } else if (nodes.panner?.setPosition) {
                nodes.panner.setPosition(pos.x, 0, pos.z);
            } else if (nodes.stereo) {
                nodes.stereo.pan.value = spatialOn ? stereoPan(me, them) : 0;
            }
        } catch (e) { console.debug('[Voice] position update failed', e); }
    }
    emitTable();
}

/** Route a remote stream through the panner. Returns false if Web Audio isn't available. */
function connectPlayback(clientId, stream) {
    const ctx = getPlaybackCtx();
    if (!ctx) return false;
    disconnectPlayback(clientId);
    try {
        const source = ctx.createMediaStreamSource(stream);
        const gain = ctx.createGain();
        let panner = null, stereo = null;
        if (typeof ctx.createPanner === 'function') {
            panner = ctx.createPanner();
            panner.panningModel = 'HRTF';
            panner.distanceModel = 'inverse';
            panner.refDistance = 1;
            panner.rolloffFactor = 0.35;   // gentle: everyone is at the same table
            source.connect(panner).connect(gain);
        } else if (typeof ctx.createStereoPanner === 'function') {
            stereo = ctx.createStereoPanner();
            source.connect(stereo).connect(gain);
        } else {
            source.connect(gain);
        }
        gain.connect(ctx.destination);
        playbackNodes.set(clientId, { source, panner, stereo, gain });
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        return true;
    } catch (e) {
        console.warn('[Voice] Positional playback unavailable, using plain audio:', e);
        return false;
    }
}
function disconnectPlayback(clientId) {
    const nodes = playbackNodes.get(clientId);
    if (!nodes) return;
    try { nodes.source.disconnect(); nodes.panner?.disconnect(); nodes.stereo?.disconnect(); nodes.gain.disconnect(); } catch { /* already gone */ }
    playbackNodes.delete(clientId);
}

/** Positional audio on or off for you (kept on this device). */
export function setSpatialAudio(on) {
    spatialOn = !!on;
    try { localStorage.setItem(SPATIAL_KEY, spatialOn ? 'on' : 'off'); } catch { /* private mode */ }
    updatePositions();
    return spatialOn;
}
export function isSpatialAudio() { return spatialOn; }

/** The GM seats people (angles in degrees); the layout goes to the table. */
export function setTableLayout(seats, { broadcast = true } = {}) {
    tableLayout = { ...seats };
    updatePositions();
    if (broadcast && isGM()) sendVoiceTable({ seats: tableLayout });
}

/** Remove a voice client completely: connection, audio element, detector, queued candidates. */
function removeClient(clientId) {
    voiceClients.delete(clientId);
    disconnectPlayback(clientId);
    if (voiceChat) {
        voiceChat.cleanupPeerConnection(clientId);
        const audio = voiceChat._audioElements?.get(clientId);
        if (audio) { audio.pause(); audio.srcObject = null; voiceChat._audioElements.delete(clientId); }
    }
    stopSpeakingDetector(clientId);
    candidateQueue.clear(clientId);
    clearTimeout(retryTimers.get(clientId));
    retryTimers.delete(clientId);
}

/** Apply this person's remembered volume / local mute to their audio. */
function applyPlayback(clientId) {
    const client = voiceClients.get(clientId);
    const audio = voiceChat?._audioElements?.get(clientId);
    if (!client || !audio) return;
    const pref = voicePrefFor(client.name);
    const nodes = playbackNodes.get(clientId);
    if (nodes) {
        // Web Audio carries the sound; the element only keeps the stream flowing.
        audio.muted = true;
        nodes.gain.gain.value = pref.muted ? 0 : Math.max(0, Math.min(1, pref.volume));
        return;
    }
    audio.volume = Math.max(0, Math.min(1, pref.volume));
    audio.muted = !!pref.muted;
}

async function flushCandidates(clientId, pc) {
    for (const candidate of candidateQueue.take(clientId)) {
        try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch (e) { console.debug('[Voice] Late ICE candidate dropped:', e); }
    }
}

/** Call a peer if the mesh rule says we're the caller and we have no link yet. */
function connectIfCaller(clientId) {
    if (!isInitialized || !voiceChat || voiceChat.getPeerConnection(clientId)) return;
    if (shouldInitiate(getSocketId(), clientId)) initiateVoiceCall(clientId, { quiet: true });
}

/**
 * Stop a client's speaking detector AND close its AudioContext.
 * Every place that used to do speakingDetectors.delete(clientId) alone left
 * the associated AudioContext running forever -- browsers cap the number of
 * concurrently-open AudioContexts, so repeated voice connect/disconnect
 * cycles would eventually start failing silently.
 */
function stopSpeakingDetector(clientId) {
    if (speakingDetectors.has(clientId)) {
        cancelAnimationFrame(speakingDetectors.get(clientId));
        speakingDetectors.delete(clientId);
    }
    if (audioContexts.has(clientId)) {
        const ctx = audioContexts.get(clientId);
        try { ctx.close(); } catch (e) { /* ignore */ }
        audioContexts.delete(clientId);
    }
}

// ============================================================
// CLIENT CHANGE NOTIFICATION
// ============================================================

function notifyClientsChanged() {
    if (clientChangeCallbacks.size === 0) return;

    const clientsInfo = Array.from(voiceClients.entries()).map(([id, client]) => ({
        id,
        name: client.name || 'Player',
        speaking: client.speaking || false,
        connectionState: client.connectionState || 'idle',
        volume: voicePrefFor(client.name).volume,
        locallyMuted: voicePrefFor(client.name).muted
    }));

    // Check if changed to avoid unnecessary updates
    let changed = false;
    if (clientsInfo.length !== _lastClientInfo.size) {
        changed = true;
    } else {
        for (const info of clientsInfo) {
            const prev = _lastClientInfo.get(info.id);
            if (!prev || prev.speaking !== info.speaking || prev.connectionState !== info.connectionState
                || prev.name !== info.name || prev.volume !== info.volume || prev.locallyMuted !== info.locallyMuted) {
                changed = true;
                break;
            }
        }
    }

    if (changed) {
        _lastClientInfo = new Map(clientsInfo.map(info => [info.id, info]));
        clientChangeCallbacks.forEach(cb => {
            try { cb(clientsInfo); } catch (e) { console.warn('[Voice] Subscriber error:', e); }
        });
    }
}

// 👇 FIX: supports multiple independent subscribers and returns a working
// unsubscribe function (see note above `clientChangeCallbacks`).
export function onVoiceClientsChanged(callback) {
    clientChangeCallbacks.add(callback);
    return () => clientChangeCallbacks.delete(callback);
}

// ============================================================
// MEDIA MODULE INITIALIZATION
// ============================================================

async function initializeMediaModule() {
    try {
        // BUGFIX: was `state.sessionId || 'voice-' + Date.now().toString(36)`
        // — see getStableClientId() in core/state.js.
        const userId = getStableClientId();
        initMediaModule(userId);
        console.log('[Voice] Media module initialized');
    } catch (e) {
        console.warn('[Voice] Could not initialize media module:', e);
    }
}

// ============================================================
// VOICE INITIALIZATION
// ============================================================

/**
 * Initialize voice chat
 */
export async function initVoice() {
    if (isInitialized) {
        return true;
    }

    if (!isConnectedToServer()) {
        showToast(i18nText("feature.vtt.voice.connectToAServerFirstBeforeStarting", null, "Connect to a server first before starting voice."), 'error');
        return false;
    }

    try {
        // Initialize media module for session recording
        await initializeMediaModule();

        // Best-effort: pulls short-lived TURN credentials from the
        // connected server if it has any configured (see core/turn.js).
        // Resolves to [] instantly on any failure/absence, so this never
        // delays or blocks voice init -- it just means STUN-only ICE
        // servers, same as before this existed.
        const extraIceServers = await fetchTurnIceServers();

        voiceChat = new VoiceChat(extraIceServers);
        const success = await voiceChat.init();
        if (!success) {
            showToast(i18nText("feature.vtt.voice.failedToInitializeVoiceChat", null, "Failed to initialize voice chat."), 'error');
            return false;
        }

        isInitialized = true;

        // Set up WebSocket event handlers
        setupVoiceEvents();

        // Notify room
        // 👇 FIX: was missing `clientId`, so every receiving client's
        // statusHandler (`if (!clientId ...) return;`) bailed out
        // immediately and never learned this client had voice enabled.
        // Group auto-connect via voice-status was silently a no-op.
        // Also switched from the generic event-relay helper (which is
        // dropped server-side under Socket.io transport -- see the
        // dedicated offer/answer/ICE-candidate send calls below) to the
        // dedicated, transport-aware sendVoiceStatus().
        // Everyone already in voice answers with their own status (reply: true),
        // so a late joiner learns who is here; the mesh rule then decides who calls.
        sendVoiceStatus({
            clientId: getSocketId(),
            enabled: true,
            name: myName()
        });

        // Register activity listener (if available)
        if (voiceChat.onActivity) {
            activityCleanup = voiceChat.onActivity((activity) => {
                // Activity can be used for UI if needed
            });
        }

        showToast(i18nText("feature.vtt.voice.voiceChatReady", null, "🎤 Voice chat ready!"), 'success');
        return true;
    } catch (err) {
        console.error('[Voice] Init error:', err);
        showToast(i18nText("feature.vtt.voice.failedToInitializeVoiceValue", { value0: err.message }, "Failed to initialize voice: {{value0}}"), 'error');
        return false;
    }
}

// ============================================================
// VOICE EVENT HANDLERS
// ============================================================

/**
 * Setup voice event handlers using unified WebSocket module
 */
function setupVoiceEvents() {
    // Clean up any existing listeners
    cleanupVoiceEvents();

    // WebRTC signaling - Offer
    const offerHandler = async (data) => {
        const { from, offer } = data;
        // Signalling is broadcast to the room; only act on messages for us.
        if (from === getSocketId() || (data.to && data.to !== getSocketId())) return;
        if (!isInitialized || !voiceChat) return; // not in voice: ignore quietly

        try {
            if (!voiceClients.has(from)) {
                voiceClients.set(from, { name: data.name || 'Player', speaking: false, connectionState: 'connecting' });
                notifyClientsChanged();
            } else if (data.name) {
                voiceClients.get(from).name = data.name;
            }

            // Crossed offers ("glare"): the caller keeps its own offer; the answerer drops its own.
            const existing = voiceChat.getPeerConnection(from);
            const decision = offerCollision(getSocketId(), from, existing?.signalingState);
            if (decision === 'ignore') return;
            if (decision === 'rollback') voiceChat.cleanupPeerConnection(from);

            const pc = voiceChat.createPeerConnection(from, onRemoteTrack, onIceCandidate, onConnectionStateChange);
            await pc.setRemoteDescription(new RTCSessionDescription(offer));
            await flushCandidates(from, pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);

            sendVoiceAnswer({ from: getSocketId(), to: from, answer, name: myName() });
        } catch (err) {
            console.error('[Voice] Answer error:', err);
        }
    };
    onWSEvent('voice-offer', offerHandler);
    wsEventListeners.push({ event: 'voice-offer', handler: offerHandler });

    // WebRTC signaling - Answer
    const answerHandler = async (data) => {
        const { from, answer } = data;
        if (from === getSocketId() || (data.to && data.to !== getSocketId())) return;

        if (!isInitialized || !voiceChat) return;

        try {
            const pc = voiceChat.getPeerConnection(from);
            if (pc && pc.signalingState === 'have-local-offer') {
                await pc.setRemoteDescription(new RTCSessionDescription(answer));
                await flushCandidates(from, pc);
                const client = voiceClients.get(from);
                if (client && data.name) client.name = data.name;
                notifyClientsChanged();
            }
        } catch (err) {
            console.error('[Voice] Answer processing error:', err);
        }
    };
    onWSEvent('voice-answer', answerHandler);
    wsEventListeners.push({ event: 'voice-answer', handler: answerHandler });

    // WebRTC signaling - ICE Candidate
    const iceHandler = async (data) => {
        const { from, candidate } = data;
        if (from === getSocketId() || (data.to && data.to !== getSocketId())) return;

        if (!isInitialized || !voiceChat) return;

        try {
            const pc = voiceChat.getPeerConnection(from);
            // A candidate can beat the offer/answer here; hold it until the
            // remote description is set instead of throwing it away.
            if (!pc || !pc.remoteDescription) {
                if (candidate) candidateQueue.add(from, candidate);
                return;
            }
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
            console.error('[Voice] ICE candidate error:', err);
        }
    };
    onWSEvent('voice-ice-candidate', iceHandler);
    wsEventListeners.push({ event: 'voice-ice-candidate', handler: iceHandler });

    // Voice status updates (remote client enables/disables voice)
    const statusHandler = (data) => {
        const { clientId, enabled, name, reply } = data;
        if (!clientId || clientId === getSocketId()) return;

        if (enabled) {
            const known = voiceClients.has(clientId);
            if (!known) voiceClients.set(clientId, { name: name || 'Player', speaking: false, connectionState: 'idle' });
            else if (name) voiceClients.get(clientId).name = name;
            notifyClientsChanged();
            // A newcomer announced themselves: tell them we're here too (once).
            if (!reply && isInitialized) sendVoiceStatus({ clientId: getSocketId(), enabled: true, name: myName(), reply: true });
            // The GM's client gives a newcomer the current seating.
            if (!known && isGM() && Object.keys(tableLayout).length) sendVoiceTable({ seats: tableLayout });
            connectIfCaller(clientId);
            updatePositions();
        } else {
            removeClient(clientId);
            notifyClientsChanged();
            updatePositions();
        }
    };
    onWSEvent('voice-status', statusHandler);
    wsEventListeners.push({ event: 'voice-status', handler: statusHandler });

    // Seating from the GM: re-aim every voice.
    const tableHandler = (data) => {
        if (!data || typeof data.seats !== 'object') return;
        const clean = {};
        for (const [id, angle] of Object.entries(data.seats)) if (Number.isFinite(Number(angle))) clean[String(id)] = Number(angle);
        tableLayout = clean;
        updatePositions();
    };
    onWSEvent('voice-table', tableHandler);
    wsEventListeners.push({ event: 'voice-table', handler: tableHandler });

    // Client joined – check if they have voice enabled
    const joinedHandler = (data) => {
        // The client will send their own voice-status, so we wait for that
    };
    onWSEvent('player-joined', joinedHandler);
    wsEventListeners.push({ event: 'player-joined', handler: joinedHandler });

    // Client left – cleanup voice for that client
    // The server sends 'player-left' as { clientId, clientName, clients }.
    const leftHandler = (data) => {
        const clientId = typeof data === 'string' ? data : data?.clientId;
        if (!clientId) return;
        removeClient(clientId);
        notifyClientsChanged();
        updatePositions();
    };
    onWSEvent('player-left', leftHandler);
    wsEventListeners.push({ event: 'player-left', handler: leftHandler });

    // Disconnect – cleanup all voice
    const disconnectHandler = () => {
        cleanupVoice();
    };
    onWSEvent('disconnected', disconnectHandler);
    wsEventListeners.push({ event: 'disconnected', handler: disconnectHandler });
}

function cleanupVoiceEvents() {
    for (const { event, handler } of wsEventListeners) {
        try {
            offWSEvent(event, handler);
        } catch (e) {
            console.debug('[Voice] Error removing listener:', e);
        }
    }
    wsEventListeners = [];
}

// ============================================================
// WEBRTC CALLBACKS
// ============================================================

/**
 * Handle remote track from peer
 */
function onRemoteTrack(clientId, stream) {
    const existing = voiceClients.get(clientId) || { name: 'Player' };
    voiceClients.set(clientId, { ...existing, stream, speaking: false, connectionState: 'connected' });
    notifyClientsChanged();

    // One audio element per person (ontrack fires per track and on renegotiation).
    try {
        if (!voiceChat._audioElements) voiceChat._audioElements = new Map();
        let audio = voiceChat._audioElements.get(clientId);
        if (!audio) {
            audio = new Audio();
            audio.autoplay = true;
            voiceChat._audioElements.set(clientId, audio);
        }
        if (audio.srcObject !== stream) {
            audio.srcObject = stream;
            connectPlayback(clientId, stream);
        }
        applyPlayback(clientId);
        updatePositions();
        const playing = audio.play?.();
        if (playing?.catch) playing.catch(() => {
            showToast(i18nText("feature.vtt.voice.yourBrowserBlockedVoicePlaybackClickAnywhere", null, "🔈 Your browser blocked voice playback — click anywhere on the page to hear the table."), 'warning');
            const resume = () => { audio.play?.().catch(() => {}); document.removeEventListener('click', resume); };
            document.addEventListener('click', resume);
        });
    } catch (err) {
        console.warn('[Voice] Audio playback error:', err);
    }

    if (!speakingDetectors.has(clientId)) detectSpeaking(clientId, stream);
}

/**
 * Detect speaking on remote stream
 */
function detectSpeaking(clientId, stream) {
    try {
        // Clean up any existing detector (and its AudioContext) for this client
        stopSpeakingDetector(clientId);

        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        audioContexts.set(clientId, audioContext);
        const source = audioContext.createMediaStreamSource(stream);
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.8;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        let lastSpeaking = false;

        function checkSpeaking() {
            if (!voiceClients.has(clientId) || !stream.active) {
                return;
            }

            analyser.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) {
                sum += dataArray[i];
            }
            const avg = sum / (dataArray.length * 255);
            const isSpeaking = avg > 0.05;

            const client = voiceClients.get(clientId);
            if (client) {
                if (client.speaking !== isSpeaking) {
                    client.speaking = isSpeaking;
                    notifyClientsChanged();
                }
            }

            const frameId = requestAnimationFrame(checkSpeaking);
            speakingDetectors.set(clientId, frameId);
        }

        const frameId = requestAnimationFrame(checkSpeaking);
        speakingDetectors.set(clientId, frameId);
    } catch (err) {
        console.warn('[Voice] Speaking detection not available:', err);
    }
}

/**
 * Handle ICE candidate from peer
 */
function onIceCandidate(clientId, candidate) {
    sendVoiceICECandidate({
        from: getSocketId(),
        to: clientId,
        candidate: candidate
    });
}

/**
 * Handle connection state change
 */
function onConnectionStateChange(clientId, state) {
    const client = voiceClients.get(clientId);
    if (!client) return;
    client.connectionState = displayState(state);
    notifyClientsChanged();
    clearTimeout(retryTimers.get(clientId));
    retryTimers.delete(clientId);

    if (state === 'failed' || state === 'disconnected') {
        // A blip usually heals itself; give it a moment. If the link is still
        // down (or failed outright), the caller builds a fresh one.
        retryTimers.set(clientId, setTimeout(() => {
            retryTimers.delete(clientId);
            const c = voiceClients.get(clientId);
            if (!c || c.connectionState === 'connected') return;
            if (voiceChat) voiceChat.cleanupPeerConnection(clientId);
            candidateQueue.clear(clientId);
            c.connectionState = 'connecting';
            notifyClientsChanged();
            connectIfCaller(clientId);
        }, state === 'failed' ? 1500 : 6000));
    }
}

// ============================================================
// PUBLIC API
// ============================================================

/**
 * Initiate voice connection to a client
 */
export async function initiateVoiceCall(targetClientId, { quiet = false } = {}) {
    if (!isInitialized || !voiceChat) {
        showToast(i18nText("feature.vtt.voice.voiceNotInitialized", null, "Voice not initialized."), 'error');
        return false;
    }

    if (!targetClientId || targetClientId === getSocketId()) {
        showToast(i18nText("feature.vtt.voice.invalidClient", null, "Invalid client."), 'error');
        return false;
    }

    try {
        // Ensure we have a client entry
        if (!voiceClients.has(targetClientId)) {
            voiceClients.set(targetClientId, {
                name: 'Player',
                speaking: false,
                connectionState: 'connecting'
            });
            notifyClientsChanged();
        }

        const pc = voiceChat.createPeerConnection(
            targetClientId,
            onRemoteTrack,
            onIceCandidate,
            onConnectionStateChange
        );
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        sendVoiceOffer({
            from: getSocketId(),
            to: targetClientId,
            offer: offer,
            name: myName()
        });

        return true;
    } catch (err) {
        console.error('[Voice] Call init error:', err);
        if (!quiet) showToast(i18nText("feature.vtt.voice.failedToStartVoiceCall", null, "Failed to start voice call."), 'error');
        return false;
    }
}

/**
 * Toggle mute
 */
export function toggleMute() {
    if (!isInitialized || !voiceChat) {
        showToast(i18nText("feature.vtt.voice.voiceNotInitialized", null, "Voice not initialized."), 'error');
        return false;
    }
    if (pushToTalk) setPushToTalk(false);
    const muted = voiceChat.toggleMute();
    showToast(muted ? '🔇 Muted' : '🎙️ Unmuted', muted ? 'warning' : 'info');
    return muted;
}

/**
 * Push-to-talk: the mic stays muted except while V is held (never while
 * typing in a field). Turning it off leaves the mic live.
 */
export function setPushToTalk(on) {
    if (!isInitialized || !voiceChat) return false;
    pushToTalk = !!on;
    if (pttCleanup) { pttCleanup(); pttCleanup = null; }
    pttHeld = false;
    voiceChat.setMuted(pushToTalk);
    if (pushToTalk) {
        const down = (e) => { if (isPushToTalkKey(e) && !pttHeld) { pttHeld = true; voiceChat?.setMuted(false); notifyTalking(); } };
        const up = (e) => { if (String(e.key || '').toLowerCase() === 'v' && pttHeld) { pttHeld = false; voiceChat?.setMuted(true); notifyTalking(); } };
        const blur = () => { if (pttHeld) { pttHeld = false; voiceChat?.setMuted(true); notifyTalking(); } };
        document.addEventListener('keydown', down);
        document.addEventListener('keyup', up);
        window.addEventListener('blur', blur);
        pttCleanup = () => { document.removeEventListener('keydown', down); document.removeEventListener('keyup', up); window.removeEventListener('blur', blur); };
    }
    notifyTalking();
    return pushToTalk;
}
export function isPushToTalk() { return pushToTalk; }

function notifyTalking() {
    try { document.dispatchEvent(new CustomEvent('voice-local-state', { detail: { pushToTalk, talking: pttHeld, muted: voiceChat?.isMutedState?.() ?? true } })); } catch { /* no DOM */ }
}

/** Per-person playback volume (0-1), remembered by their name. */
export function setClientVolume(clientId, volume) {
    const client = voiceClients.get(clientId);
    if (!client) return;
    writeVoicePref(client.name, { volume: Math.max(0, Math.min(1, Number(volume) || 0)) });
    applyPlayback(clientId);
    notifyClientsChanged();
}

/** Mute one person for yourself only (they are not told). */
export function toggleClientMute(clientId) {
    const client = voiceClients.get(clientId);
    if (!client) return false;
    const muted = !voicePrefFor(client.name).muted;
    writeVoicePref(client.name, { muted });
    applyPlayback(clientId);
    notifyClientsChanged();
    return muted;
}

/**
 * Get voice status
 */
export function getVoiceStatus() {
    if (!isInitialized || !voiceChat) {
        return { enabled: false, muted: true, activity: 0 };
    }
    return {
        enabled: voiceChat.isEnabledState ? voiceChat.isEnabledState() : true,
        muted: voiceChat.isMutedState ? voiceChat.isMutedState() : false,
        activity: voiceChat.getVoiceActivity ? voiceChat.getVoiceActivity() : 0
    };
}

/**
 * Get active voice clients (list of client IDs)
 */
export function getActiveVoiceClients() {
    return Array.from(voiceClients.keys());
}

/**
 * Get voice client info
 */
export function getVoiceClient(clientId) {
    return voiceClients.get(clientId) || null;
}

/**
 * Check if voice is initialized
 */
export function isVoiceInitialized() {
    return isInitialized;
}

/**
 * Cleanup voice
 */
export function cleanupVoice() {
    // Clean up speaking detectors and their AudioContexts
    for (const clientId of speakingDetectors.keys()) {
        cancelAnimationFrame(speakingDetectors.get(clientId));
    }
    speakingDetectors.clear();
    for (const ctx of audioContexts.values()) {
        try { ctx.close(); } catch (e) { /* ignore */ }
    }
    audioContexts.clear();

    // Clean up audio elements -- must happen BEFORE voiceChat is nulled below,
    // otherwise this check is always false and the <audio> elements (and the
    // remote streams they hold onto) are never actually released.
    if (voiceChat && voiceChat._audioElements) {
        for (const audio of voiceChat._audioElements.values()) {
            audio.srcObject = null;
            audio.pause();
        }
        voiceChat._audioElements.clear();
    }

    // Clean up voice chat
    if (voiceChat) {
        voiceChat.cleanup();
        voiceChat = null;
    }

    if (activityCleanup) {
        activityCleanup();
        activityCleanup = null;
    }

    voiceClients.clear();
    for (const id of [...playbackNodes.keys()]) disconnectPlayback(id);
    if (playbackCtx) { try { playbackCtx.close(); } catch { /* ignore */ } playbackCtx = null; }
    candidateQueue.clear();
    for (const timer of retryTimers.values()) clearTimeout(timer);
    retryTimers.clear();
    if (pttCleanup) { pttCleanup(); pttCleanup = null; }
    pushToTalk = false; pttHeld = false;
    isInitialized = false;
    notifyClientsChanged();

    // Clean up event listeners
    cleanupVoiceEvents();

    // Notify room
    try {
        sendVoiceStatus({
            clientId: getSocketId(),
            enabled: false
        });
    } catch (e) { /* ignore */ }

    showToast(i18nText("feature.vtt.voice.voiceStopped", null, "Voice stopped."), 'info');
}

// ============================================================
// EXPORT
// ============================================================

export default {
    initVoice,
    toggleMute,
    getVoiceStatus,
    cleanupVoice,
    getActiveVoiceClients,
    getVoiceClient,
    initiateVoiceCall,
    onVoiceClientsChanged,
    isVoiceInitialized,
    setPushToTalk,
    isPushToTalk,
    setClientVolume,
    toggleClientMute,
    getTableSeats,
    onTableChange,
    setTableLayout,
    setSpatialAudio,
    isSpatialAudio
};

/** Test hook: drive the positional playback without a live connection. */
export const _voiceTest = {
    setSelfId(id) { testSelfId = id; },
    addClient(id, name) { voiceClients.set(id, { name, speaking: false, connectionState: 'connected' }); },
    connectPlayback, applyPlayback, updatePositions, playbackNodes,
    reset() { for (const id of [...playbackNodes.keys()]) disconnectPlayback(id); voiceClients.clear(); tableLayout = {}; testSelfId = null; playbackCtx = null; },
};
