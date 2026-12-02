/**
 * Voice mesh rules, pure (no WebRTC here) so they can be tested.
 *
 * Every pair of voice clients needs exactly one peer connection. To avoid
 * "glare" (both sides sending an offer at once), the client whose id sorts
 * first always places the call; the other side only answers. If offers do
 * cross anyway, the caller ignores the incoming offer and the answerer drops
 * its own and answers instead.
 */
export function shouldInitiate(myId, theirId) {
    return !!myId && !!theirId && String(myId) < String(theirId);
}

/** What to do with an incoming offer, given our own state for that peer. */
export function offerCollision(myId, theirId, signalingState) {
    const colliding = signalingState === 'have-local-offer';
    if (!colliding) return 'accept';
    return shouldInitiate(myId, theirId) ? 'ignore' : 'rollback';
}

/** ICE connection state → roster state. 'disconnected' is often momentary. */
export function displayState(iceState) {
    return {
        new: 'connecting', checking: 'connecting',
        connected: 'connected', completed: 'connected',
        disconnected: 'reconnecting', failed: 'failed', closed: 'idle',
    }[iceState] || 'idle';
}

/** Candidates that arrive before the remote description is set wait here. */
export class CandidateQueue {
    constructor() { this.pending = new Map(); }
    add(peerId, candidate) {
        if (!this.pending.has(peerId)) this.pending.set(peerId, []);
        this.pending.get(peerId).push(candidate);
    }
    take(peerId) {
        const list = this.pending.get(peerId) || [];
        this.pending.delete(peerId);
        return list;
    }
    clear(peerId) { if (peerId === undefined) this.pending.clear(); else this.pending.delete(peerId); }
}

/** Per-person playback settings, remembered by name across sessions. */
const PREFS_KEY = 'fates-edge-voice-prefs';
export function readVoicePrefs(storage = globalThis.localStorage) {
    try { return JSON.parse(storage?.getItem(PREFS_KEY) || '{}') || {}; } catch { return {}; }
}
export function writeVoicePref(name, patch, storage = globalThis.localStorage) {
    const prefs = readVoicePrefs(storage);
    const key = String(name || 'Player').toLowerCase();
    prefs[key] = { volume: 0.8, muted: false, ...(prefs[key] || {}), ...patch };
    try { storage?.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* private mode */ }
    return prefs[key];
}
export function voicePrefFor(name, storage = globalThis.localStorage) {
    return { volume: 0.8, muted: false, ...(readVoicePrefs(storage)[String(name || 'Player').toLowerCase()] || {}) };
}

/** Push-to-talk: never while typing in a field. */
export function isPushToTalkKey(event, key = 'v') {
    if (!event || event.repeat) return false;
    const target = event.target;
    const typing = target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName || ''));
    return !typing && String(event.key || '').toLowerCase() === key;
}
