/**
 * Table audio mixer for the VTT.
 *
 * GM: what's playing (with a fading stop), Master / Music / Effects faders,
 * and the soundboard library — music loops crossfade, effects fire once.
 * Everything the GM plays or sets is sent to the table as a cue on the
 * GM-gated 'soundboard-ambience' relay (see core/mixer-rules.js).
 * Players: what's playing, plus their own volume and mute (never sent).
 * The library itself is managed (added, searched, removed) in GM Tools.
 */
import { t as i18nText } from '@core/i18n.js';
import { escHtml } from '@core/utils.js';
import { showToast } from '@components/Toast.js';
import {
    getSoundTracks, playAmbience, stopAmbience, playSfx, setMix, setListener,
    getMixerState, onMixerChange,
} from '@core/soundboard.js';
import { sendSoundboardCue } from '@core/websocket.js';
import { logRecordingEvent } from '@core/media.js';

// Localised labels (keys under feature.vtt.mixer.*).
const L = (key, fallback, params = null) => i18nText(`feature.vtt.mixer.${key}`, params, fallback);

let unsubscribe = null;
let fadeMs = 2000;

const credit = a => a ? [a.author, a.license].filter(Boolean).join(' · ') : '';

/** Play a library music track here and for the table. Returns false if only local. */
export function cuePlayTrack(id, transitionDuration = fadeMs) {
    const track = getSoundTracks().find(t => t.id === id);
    if (!track) return false;
    playAmbience(track.id, { transitionDuration });
    logRecordingEvent('music', `Now playing: ${track.name}`);
    return sendSoundboardCue({ action: 'play', url: track.url, name: track.name, attribution: track.attribution || null, transitionDuration });
}
/** Stop the music here and for the table, fading out. */
export function cueStop(transitionDuration = fadeMs || 1500) {
    stopAmbience({ transitionDuration });
    logRecordingEvent('music', 'Music stopped');
    return sendSoundboardCue({ action: 'stop', transitionDuration });
}
/** Fire an effect here and for the table. */
export function cueSfx(id) {
    const track = getSoundTracks().find(t => t.id === id);
    if (!track) return false;
    playSfx(track.id);
    return sendSoundboardCue({ action: 'sfx', url: track.url, name: track.name, volume: track.volume ?? 1 });
}

const pct = v => Math.round((v ?? 0) * 100);

function fader(id, label, value, title) {
    return `<label class="mixer-fader" title="${escHtml(title)}"><span>${label}</span>
        <input type="range" id="${id}" min="0" max="100" step="5" value="${pct(value)}" aria-label="${escHtml(label)}">
        <output for="${id}">${pct(value)}%</output></label>`;
}

function trackButtons(tracks, kind, currentId) {
    if (!tracks.length) return `<span class="text-muted text-sm">${escHtml(kind === 'music' ? L('noMusicYet', 'None yet — add ambience in GM Tools → Soundboard.') : L('noEffectsYet', 'None yet — add effects in GM Tools → Soundboard.'))}</span>`;
    return tracks.map(t => `<button class="btn btn-xs ${t.id === currentId ? 'btn-gold' : 'btn-secondary'}" data-mixer-${kind}="${escHtml(t.id)}" title="${escHtml(credit(t.attribution) || t.name)}">${kind === 'music' ? (t.id === currentId ? '▶ ' : '♪ ') : '💥 '}${escHtml(t.name)}</button>`).join('');
}

function gmHtml(state) {
    const tracks = getSoundTracks();
    const music = tracks.filter(t => t.type === 'ambience');
    const sfx = tracks.filter(t => t.type !== 'ambience');
    const np = state.nowPlaying;
    return `
        <div class="mixer-now">
            <span>${np ? `🎵 <strong>${escHtml(np.name)}</strong>` : `<span class="text-muted">${escHtml(L('noMusicPlaying', 'No music playing'))}</span>`}</span>
            ${np ? `<button class="btn btn-xs btn-ghost" id="mixer-stop" title="${escHtml(L('stopTitle', 'Fade the music out for everyone'))}">${escHtml(L('stop', '■ Stop'))}</button>` : ''}
            <label class="mixer-fade">${escHtml(L('crossfade', 'Crossfade'))} <select id="mixer-fade">${[[0, L('cut', 'Cut')], [2000, '2 s'], [5000, '5 s'], [10000, '10 s']].map(([ms, l]) => `<option value="${ms}" ${ms === fadeMs ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        </div>
        <div class="mixer-faders">
            ${fader('mixer-master', L('master', 'Master'), state.mix.master, L('masterTitle', 'Everything the table hears'))}
            ${fader('mixer-music', L('music', 'Music'), state.mix.music, L('musicTitle', 'Ambience and music loops'))}
            ${fader('mixer-sfx', L('effects', 'Effects'), state.mix.sfx, L('effectsTitle', 'One-shot sound effects'))}
        </div>
        <div class="mixer-tracks"><span class="mixer-label" data-i18n="feature.vtt.mixer.music">Music</span>${trackButtons(music, 'music', np?.id)}</div>
        <div class="mixer-tracks"><span class="mixer-label" data-i18n="feature.vtt.mixer.effects">Effects</span>${trackButtons(sfx, 'sfx')}</div>
        <p class="mixer-hint text-muted text-sm" data-i18n="feature.vtt.mixer.playsForEveryoneAtTheTableEach">Plays for everyone at the table. Each player can still turn their own table audio down.</p>`;
}

function playerHtml(state) {
    const np = state.nowPlaying;
    return `
        <div class="mixer-now"><span>${np ? `🎵 <strong>${escHtml(np.name)}</strong>${credit(np.attribution) ? ` <span class="text-muted text-sm">— ${escHtml(credit(np.attribution))}</span>` : ''}` : `<span class="text-muted">${escHtml(L('gmNotPlaying', "The GM isn't playing anything"))}</span>`}</span></div>
        <div class="mixer-faders">
            ${fader('mixer-listener', L('myTableAudio', 'My table audio'), state.listener.volume, L('myTableAudioTitle', 'Only changes what you hear'))}
            <button class="btn btn-xs ${state.listener.muted ? 'btn-danger' : 'btn-ghost'}" id="mixer-listener-mute" aria-pressed="${!!state.listener.muted}">${state.listener.muted ? escHtml(L('muted', '🔇 Muted')) : escHtml(L('on', '🔊 On'))}</button>
        </div>`;
}

/** The cue that brings someone up to date (sent to late joiners). */
export function currentCues() {
    const { mix, nowPlaying } = getMixerState();
    const cues = [{ action: 'mix', ...mix }];
    if (nowPlaying?.url) cues.push({ action: 'play', url: nowPlaying.url, name: nowPlaying.name, attribution: nowPlaying.attribution, transitionDuration: 0 });
    return cues;
}

export function renderMixer(el, { isGM = false } = {}) {
    if (!el) return;
    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
    const draw = () => {
        if (!el.isConnected && el.parentNode === null) return;
        const state = getMixerState();
        el.innerHTML = isGM ? gmHtml(state) : playerHtml(state);
        bind(el, isGM);
    };
    draw();
    unsubscribe = onMixerChange(draw);
}

function bind(el, isGM) {
    // Faders: the number follows the thumb while dragging; the change applies on release.
    el.querySelectorAll('input[type="range"]').forEach(input => {
        const out = el.querySelector(`output[for="${input.id}"]`);
        input.addEventListener('input', () => { if (out) out.textContent = i18nText("feature.vtt.mixer.value", { value0: input.value }, "{{value0}}%"); });
        input.addEventListener('change', () => {
            const value = Number(input.value) / 100;
            if (input.id === 'mixer-listener') { setListener({ volume: value }); return; }
            const key = { 'mixer-master': 'master', 'mixer-music': 'music', 'mixer-sfx': 'sfx' }[input.id];
            if (!key || !isGM) return;
            const mix = setMix({ [key]: value });
            sendSoundboardCue({ action: 'mix', ...mix });
        });
    });
    el.querySelector('#mixer-listener-mute')?.addEventListener('click', () => {
        setListener({ muted: !getMixerState().listener.muted });
    });
    if (!isGM) return;
    el.querySelector('#mixer-fade')?.addEventListener('change', e => { fadeMs = Number(e.target.value) || 0; });
    el.querySelector('#mixer-stop')?.addEventListener('click', () => cueStop());
    el.querySelectorAll('[data-mixer-music]').forEach(btn => btn.addEventListener('click', () => {
        if (!cuePlayTrack(btn.dataset.mixerMusic)) showToast(i18nText("feature.vtt.mixer.playingHereOnlyNotConnectedToThe", null, "Playing here only — not connected to the table."), 'warning');
    }));
    el.querySelectorAll('[data-mixer-sfx]').forEach(btn => btn.addEventListener('click', () => cueSfx(btn.dataset.mixerSfx)));
}

export function destroyMixer() {
    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
}

export default { renderMixer, destroyMixer, currentCues, cuePlayTrack, cueStop, cueSfx };
