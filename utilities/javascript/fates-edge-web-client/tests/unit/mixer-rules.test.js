import { describe, it, assertEqual, assert } from '../runner.js';
import { effectiveVolume, normalizeCue, normalizeMix } from '../../js/core/mixer-rules.js';

const near = (a, b) => Math.abs(a - b) < 1e-9;
describe('mixer: the volume chain', () => {
    it('multiplies track, channel, master and listener', () => {
        assert(near(effectiveVolume(0.5, 'music', { master: 0.8, music: 0.5, sfx: 1 }, { volume: 0.5 }), 0.1));
        assert(near(effectiveVolume(1, 'sfx', { master: 1, music: 0, sfx: 0.6 }), 0.6));
        assertEqual(effectiveVolume(1, 'music', undefined, { volume: 1, muted: true }), 0);
    });
    it('clamps faders', () => {
        const mix = normalizeMix({ master: 2, music: -1 });
        assertEqual(mix.master, 1); assertEqual(mix.music, 0); assertEqual(mix.sfx, 0.8);
    });
});

describe('mixer: cues on the wire', () => {
    it('keeps the bot’s original shape working', () => {
        assertEqual(normalizeCue({ trackId: 't1', mood: 'tense' }).action, 'play');
        assertEqual(normalizeCue({ url: 'https://x/a.mp3', mood: 'calm' }).name, 'calm');
    });
    it('reads play, stop, sfx and mix, and refuses unsafe or empty cues', () => {
        assertEqual(normalizeCue({ action: 'stop', transitionDuration: 1500 }).transitionDuration, 1500);
        assertEqual(normalizeCue({ action: 'sfx', url: 'https://x/clang.ogg', volume: 3 }).volume, 1);
        assertEqual(normalizeCue({ action: 'mix', music: 0.3 }).music, 0.3);
        assertEqual(normalizeCue({ action: 'sfx', url: 'javascript:alert(1)' }), null);
        assertEqual(normalizeCue({ action: 'play' }), null);
        assertEqual(normalizeCue({ action: 'dance' }), null);
    });
});

describe('mixer: cues drive the soundboard', () => {
    it('plays, reuses the track for a repeated URL, applies the mix, and stops', async () => {
        const played = [];
        globalThis.Audio = class { constructor(src) { this.src = src; this.volume = 1; played.push(this); } play() { return Promise.resolve(); } pause() {} };
        globalThis.requestAnimationFrame ||= (cb) => setTimeout(() => cb(Date.now()), 0);
        globalThis.cancelAnimationFrame ||= (h) => clearTimeout(h);
        const sb = await import('../../js/core/soundboard.js');
        const { getState } = await import('../../js/core/state.js');
        getState().soundboard = { tracks: [] };
        assertEqual(sb.applyCue({ action: 'play', url: 'https://x/tavern.mp3', name: 'Tavern', transitionDuration: 0 }), 'Tavern');
        sb.applyCue({ url: 'https://x/tavern.mp3', mood: 'calm', transitionDuration: 0 });
        assertEqual(sb.getSoundTracks().length, 1);
        sb.applyCue({ action: 'mix', master: 0.5, music: 0.5 });
        assert(near(played.at(-1).volume, 0.25));
        sb.setListener({ volume: 0.5 });
        assert(near(played.at(-1).volume, 0.125));
        sb.setListener({ volume: 1 });
        assertEqual(sb.getMixerState().nowPlaying.name, 'Tavern');
        sb.applyCue({ action: 'stop', transitionDuration: 0 });
        assertEqual(sb.getMixerState().nowPlaying, null);
        sb.applyCue({ action: 'sfx', url: 'https://x/clang.ogg' });
        assert(near(played.at(-1).volume, 0.8 * 0.5));
    });
});
