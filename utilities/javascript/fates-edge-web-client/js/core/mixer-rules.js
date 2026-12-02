/**
 * Table audio mixer rules, pure.
 *
 * Every sound the table hears goes through one chain:
 *   track volume × channel fader (Music or Effects) × Master — set by the GM
 *   × your own listener volume (and mute) — set by each person for themselves.
 *
 * Cues travel on the existing GM-gated `soundboard-ambience` relay, so the
 * server needs no change. A cue without `action` is the AI GM bot's original
 * shape (play ambience by trackId or url) and still works.
 *   { action: 'play', url, name, attribution?, transitionDuration? }  music loop
 *   { action: 'stop', transitionDuration? }                            stop music
 *   { action: 'sfx',  url, name, volume? }                             one-shot
 *   { action: 'mix',  master?, music?, sfx? }                          GM faders
 */
export const DEFAULT_MIX = { master: 1, music: 0.5, sfx: 0.8 };
export const DEFAULT_LISTENER = { volume: 1, muted: false };

const clamp01 = v => Math.max(0, Math.min(1, Number.isFinite(Number(v)) ? Number(v) : 0));

export function effectiveVolume(trackVolume, channel, mix = DEFAULT_MIX, listener = DEFAULT_LISTENER) {
    if (listener?.muted) return 0;
    const fader = channel === 'sfx' ? mix.sfx : mix.music;
    return clamp01(clamp01(trackVolume ?? 1) * clamp01(fader) * clamp01(mix.master) * clamp01(listener?.volume ?? 1));
}

export function normalizeMix(partial = {}, base = DEFAULT_MIX) {
    const out = { ...base };
    for (const key of ['master', 'music', 'sfx']) if (partial[key] !== undefined) out[key] = clamp01(partial[key]);
    return out;
}

/** Read a cue from the wire; returns null for anything unusable. */
export function normalizeCue(data) {
    if (!data || typeof data !== 'object') return null;
    const action = data.action || 'play';
    const fade = Number.isFinite(data.transitionDuration) ? Math.max(0, Math.min(20000, data.transitionDuration)) : undefined;
    const safeUrl = typeof data.url === 'string' && /^(https?:|data:audio\/)/i.test(data.url.trim()) ? data.url.trim() : '';
    if (action === 'play') {
        if (!safeUrl && !data.trackId) return null;
        return { action, url: safeUrl, trackId: data.trackId || '', name: String(data.name || data.mood || 'Ambience').slice(0, 120), attribution: data.attribution || null, mood: data.mood || '', transitionDuration: fade };
    }
    if (action === 'stop') return { action, transitionDuration: fade };
    if (action === 'sfx') return safeUrl ? { action, url: safeUrl, name: String(data.name || 'Sound').slice(0, 120), volume: clamp01(data.volume ?? 1) } : null;
    if (action === 'mix') return { action, ...normalizeMix(data) };
    return null;
}
