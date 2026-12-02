/**
 * Soundboard — scene ambience loop + one-shot SFX board.
 *
 * Deliberately built on the plain HTML5 Audio API (new Audio(url)) rather than
 * Tone.js or any other CDN dependency — one <audio> element loops the current
 * ambience track, and one-shot SFX just spin up a short-lived Audio() each.
 * No WebAudio graph, no external script tag to add to index.html, so this
 * can't fail to load the way a CDN-dependent library could.
 *
 * Sound entries are just {id, name, url, type: 'ambience'|'sfx', volume} — the
 * `url` can point at anything the browser can play (a hosted mp3/ogg, or a
 * user-supplied link). Saved to state.soundboard.tracks so it persists and
 * syncs like everything else in this app.
 *
 * NEW (Reactive Soundscape): playAmbience() now accepts an optional
 * `{ transitionDuration }` and crossfades into the new track instead of
 * hard-cutting, when a duration is given. This is what lets the
 * `soundboard-ambience` WS event (fired by the AI GM bot's mood ->
 * trackId profile — see ai-gm-bot's adventure-context.js and
 * process-tags.js's [MOOD "..."] tag) smoothly swap ambience mid-scene
 * instead of jarringly snapping the music. Manual UI clicks (gm-tools'
 * board) still default to an instant switch (transitionDuration
 * omitted/0) — nothing about that existing behavior changes.
 *
 * Crossfade is done with plain <audio>.volume ramping via
 * requestAnimationFrame across two overlapping Audio() elements, not a
 * WebAudio GainNode graph — consistent with the "no WebAudio graph"
 * design note above; a manual volume ramp gets the same audible result
 * for a single ambience loop without pulling in an AudioContext.
 */

import { getState, saveState } from './state.js';
import { generateId } from './utils.js';
import { DEFAULT_MIX, DEFAULT_LISTENER, effectiveVolume, normalizeMix, normalizeCue } from './mixer-rules.js';

let ambienceEl = null;       // the currently-targeted ambience element (fading in, or already steady)
let fadingOutEl = null;      // the previous ambience element, fading out (null once torn down)
let fadeHandle = null;       // requestAnimationFrame handle for an in-progress crossfade
let currentAmbienceId = null;
// The GM's mix (Master / Music / Effects), shared with the table by cue,
// and each person's own listener volume + mute (kept on this device only).
let mix = { ...DEFAULT_MIX };
const LISTENER_KEY = 'fates-edge-table-audio';
let listener = (() => { try { return { ...DEFAULT_LISTENER, ...JSON.parse(localStorage.getItem(LISTENER_KEY) || '{}') }; } catch { return { ...DEFAULT_LISTENER }; } })();
const subscribers = new Set();
let nowPlaying = null; // { id, name, url, attribution }

function emit() {
    const snapshot = getMixerState();
    subscribers.forEach(cb => { try { cb(snapshot); } catch (e) { console.warn('[Soundboard] subscriber error', e); } });
}
/** Mixer state for UIs: { mix, listener, nowPlaying }. */
export function getMixerState() { return { mix: { ...mix }, listener: { ...listener }, nowPlaying: nowPlaying ? { ...nowPlaying } : null }; }
export function onMixerChange(cb) { subscribers.add(cb); return () => subscribers.delete(cb); }

function musicVolumeFor(trackId) {
    const track = getSoundTracks().find(t => t.id === trackId);
    return effectiveVolume(track?.volume ?? 1, 'music', mix, listener);
}
function applyMusicVolume() {
    if (ambienceEl && fadeHandle === null) ambienceEl.volume = musicVolumeFor(currentAmbienceId);
}

/** GM faders (also applied when a 'mix' cue arrives). */
export function setMix(partial) {
    mix = normalizeMix(partial, mix);
    applyMusicVolume();
    emit();
    return { ...mix };
}

/** Your own table-audio volume / mute — never sent to anyone. */
export function setListener(partial) {
    listener = { ...listener, ...partial, volume: Math.max(0, Math.min(1, Number(partial.volume ?? listener.volume))) };
    try { localStorage.setItem(LISTENER_KEY, JSON.stringify(listener)); } catch { /* private mode */ }
    applyMusicVolume();
    emit();
    return { ...listener };
}

function ensureSoundboardState() {
    const state = getState();
    if (!state.soundboard || typeof state.soundboard !== 'object') {
        state.soundboard = { tracks: [] };
    }
    if (!Array.isArray(state.soundboard.tracks)) {
        state.soundboard.tracks = [];
    }
    return state.soundboard;
}

export function getSoundTracks() {
    return ensureSoundboardState().tracks;
}

export function addSoundTrack({ name, url, type = 'sfx', volume = 1 }) {
    if (!name || !url) return null;
    const sb = ensureSoundboardState();
    const track = { id: generateId('sound_'), name: name.trim(), url: url.trim(), type, volume: Math.min(1, Math.max(0, volume)) };
    sb.tracks.push(track);
    saveState();
    return track;
}

export function removeSoundTrack(id) {
    const sb = ensureSoundboardState();
    sb.tracks = sb.tracks.filter(t => t.id !== id);
    if (currentAmbienceId === id) stopAmbience();
    saveState();
    return true;
}

/**
 * Attach (or clear, passing null) attribution metadata to a track --
 * used by the "Search Sounds" feature (see
 * js/features/gm-tools/sound-search.js) when a CC-licensed sound that
 * requires attribution is added, so credit can be displayed later without
 * the caller reaching into soundboard state directly.
 */
export function setTrackAttribution(id, attribution) {
    const sb = ensureSoundboardState();
    const track = sb.tracks.find(t => t.id === id);
    if (!track) return false;
    if (attribution) {
        track.attribution = attribution;
    } else {
        delete track.attribution;
    }
    saveState();
    return true;
}

function cancelFade() {
    if (fadeHandle !== null) {
        cancelAnimationFrame(fadeHandle);
        fadeHandle = null;
    }
    // A cancelled fade still needs its outgoing element torn down --
    // otherwise it's left paused-but-not-cleaned-up, silently holding a
    // decoded audio buffer for a track no client control ever stops.
    if (fadingOutEl) {
        fadingOutEl.pause();
        fadingOutEl.src = '';
        fadingOutEl = null;
    }
}

/**
 * Start looping an ambience track. Stops/replaces whatever ambience track (if
 * any) was already playing — only one ambience loop plays at a time, same as
 * every VTT's ambience layer.
 *
 * `transitionDuration` (ms) is optional. When omitted or 0 (or nothing is
 * currently playing to fade from), this is an instant hard-cut switch —
 * identical to this function's original behavior. When given a positive
 * value, the new track fades in from silence while the old one fades out
 * over that duration, then the old element is torn down.
 */
export function playAmbience(id, { transitionDuration = 0 } = {}) {
    const track = getSoundTracks().find(t => t.id === id);
    if (!track) return false;

    const targetVolume = musicVolumeFor(id);
    nowPlaying = { id, name: track.name, url: track.url, attribution: track.attribution || null };
    const newEl = new Audio(track.url);
    newEl.loop = true;

    const outgoing = ambienceEl;

    if (!transitionDuration || transitionDuration <= 0 || !outgoing) {
        // Instant switch -- same behavior as before crossfade existed.
        cancelFade();
        if (outgoing) {
            outgoing.pause();
            outgoing.src = '';
        }
        newEl.volume = targetVolume;
        currentAmbienceId = id;
        ambienceEl = newEl;
        newEl.play().catch(err => {
            console.warn('[Soundboard] Ambience playback blocked or failed:', err?.message);
            blockedPlayback(newEl);
        });
        emit();
        return true;
    }

    // Crossfade: any fade already in flight gets cut short (its outgoing
    // element torn down) so we never end up ramping three overlapping
    // tracks at once.
    cancelFade();
    fadingOutEl = outgoing;
    const outgoingStartVolume = outgoing.volume;

    newEl.volume = 0;
    currentAmbienceId = id;
    ambienceEl = newEl;
    newEl.play().catch(err => {
        console.warn('[Soundboard] Ambience playback blocked or failed:', err?.message);
    });

    const startedAt = performance.now();
    const step = (now) => {
        const elapsed = now - startedAt;
        const t = Math.min(1, elapsed / transitionDuration);
        newEl.volume = targetVolume * t;
        outgoing.volume = outgoingStartVolume * (1 - t);
        if (t < 1) {
            fadeHandle = requestAnimationFrame(step);
        } else {
            outgoing.pause();
            outgoing.src = '';
            if (fadingOutEl === outgoing) fadingOutEl = null;
            fadeHandle = null;
        }
    };
    fadeHandle = requestAnimationFrame(step);
    emit();
    return true;
}

// Browsers block audio until the page has been clicked; resume on the first click.
let blockedNotice = null;
function blockedPlayback(el) {
    if (blockedNotice) return;
    blockedNotice = () => { el.play?.().catch(() => {}); document.removeEventListener('click', blockedNotice); blockedNotice = null; };
    document.addEventListener('click', blockedNotice);
    try { document.dispatchEvent(new CustomEvent('soundboard-blocked')); } catch { /* no DOM */ }
}

/** Stop the music, optionally fading out over `transitionDuration` ms. */
export function stopAmbience({ transitionDuration = 0 } = {}) {
    cancelFade();
    const el = ambienceEl;
    ambienceEl = null;
    currentAmbienceId = null;
    nowPlaying = null;
    emit();
    if (!el) return;
    if (!transitionDuration) { el.pause(); el.src = ''; return; }
    fadingOutEl = el;
    const start = el.volume, began = performance.now();
    const step = (now) => {
        const t = Math.min(1, (now - began) / transitionDuration);
        el.volume = start * (1 - t);
        if (t < 1) fadeHandle = requestAnimationFrame(step);
        else { el.pause(); el.src = ''; if (fadingOutEl === el) fadingOutEl = null; fadeHandle = null; }
    };
    fadeHandle = requestAnimationFrame(step);
}

/** Find a library track by URL, or add one (no duplicates for repeated cues). */
export function trackForUrl({ url, name, attribution = null, type = 'ambience' }) {
    const existing = getSoundTracks().find(t => t.url === url);
    if (existing) return existing;
    const track = addSoundTrack({ name: name || 'Sound', url, type, volume: 1 });
    if (track && attribution) setTrackAttribution(track.id, attribution);
    return track;
}

/** Play a one-shot by URL at the Effects fader. */
export function playSfxUrl(url, volume = 1) {
    try {
        const audio = new Audio(url);
        audio.volume = effectiveVolume(volume, 'sfx', mix, listener);
        audio.play().catch(() => blockedPlayback(audio));
        return true;
    } catch { return false; }
}

/**
 * Apply a cue from the GM (or the AI GM bot). Returns a short description of
 * what changed, or '' if nothing did.
 */
export function applyCue(data) {
    const cue = normalizeCue(data);
    if (!cue) return '';
    if (cue.action === 'mix') { setMix(cue); return ''; }
    if (cue.action === 'stop') { stopAmbience({ transitionDuration: cue.transitionDuration ?? 1500 }); return 'stop'; }
    if (cue.action === 'sfx') { playSfxUrl(cue.url, cue.volume); return ''; }
    const fade = cue.transitionDuration ?? 2000;
    if (cue.trackId && getSoundTracks().some(t => t.id === cue.trackId)) { playAmbience(cue.trackId, { transitionDuration: fade }); return cue.name; }
    if (!cue.url) return '';
    const track = trackForUrl(cue);
    if (track) playAmbience(track.id, { transitionDuration: fade });
    return track ? track.name : '';
}

export function getCurrentAmbienceId() {
    return currentAmbienceId;
}

export function setAmbienceVolume(vol) {
    mix = normalizeMix({ music: vol }, mix);
    emit();
    // Only rescales the steady (non-fading) element -- nudging volume
    // mid-crossfade would fight the ramp's own math and produce an
    // audible glitch, and the ramp already converges on the correct
    // ambienceVolume-scaled target by its final frame regardless.
    //
    // FIX: this used to set ambienceEl.volume = ambienceVolume directly,
    // ignoring the current track's own per-track `volume` multiplier --
    // so calling this while a track with e.g. volume: 0.5 was playing
    // would audibly jump it louder than playAmbience() had originally
    // set it to. Re-derive from the actual current track instead.
    applyMusicVolume();
}

export function setSfxVolume(vol) {
    mix = normalizeMix({ sfx: vol }, mix);
    emit();
}

/**
 * Fire a one-shot sound effect. Multiple SFX can overlap (each gets its own
 * Audio() instance) — that's normal for a soundboard (e.g. two quick sword clangs).
 */
export function playSfx(id) {
    const track = getSoundTracks().find(t => t.id === id);
    if (!track) return false;
    try {
        const audio = new Audio(track.url);
        audio.volume = effectiveVolume(track.volume ?? 1, 'sfx', mix, listener);
        audio.play().catch(err => {
            console.warn('[Soundboard] SFX playback blocked or failed:', err?.message);
        });
    } catch (err) {
        console.warn('[Soundboard] Failed to play SFX:', err?.message);
        return false;
    }
    return true;
}

export default {
    getSoundTracks,
    addSoundTrack,
    removeSoundTrack,
    setTrackAttribution,
    playAmbience,
    stopAmbience,
    getCurrentAmbienceId,
    setAmbienceVolume,
    setSfxVolume,
    playSfx,
    playSfxUrl,
    trackForUrl,
    applyCue,
    setMix,
    setListener,
    getMixerState,
    onMixerChange,
};
