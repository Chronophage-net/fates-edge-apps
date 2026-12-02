/**
 * SRT subtitle building for session recordings, pure (see core/media.js).
 *
 * Each logged event becomes one cue:
 *   n
 *   HH:MM:SS,mmm --> HH:MM:SS,mmm
 *   [TYPE] text
 *   (blank line)
 * Cues last long enough to read (longer text, longer cue: 2-7 s), never have
 * zero length, may overlap the next cue rather than vanish before it, and
 * never contain a blank line (which would end the cue early and corrupt the
 * rest of the file).
 */
export function formatSrtTime(ms) {
    const total = Math.max(0, Math.round(Number(ms) || 0));
    const h = Math.floor(total / 3600000);
    const m = Math.floor((total % 3600000) / 60000);
    const s = Math.floor((total % 60000) / 1000);
    const mmm = total % 1000;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(mmm).padStart(3, '0')}`;
}

/** One or two lines, no blank lines, no stray control characters, reasonable length. */
export function cleanCueText(text) {
    const flat = String(text ?? '')
        .replace(/\r\n?/g, '\n')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
        .split('\n').map(l => l.trim()).filter(Boolean).join(' / ');
    return flat.length > 300 ? `${flat.slice(0, 297)}…` : flat;
}

/** Reading time: 2 s minimum, about 55 ms a character, 7 s at most. */
export function cueDuration(text) {
    return Math.max(2000, Math.min(7000, 1200 + String(text || '').length * 55));
}

export function buildSrt(events = []) {
    const list = events
        .map((e, i) => ({ ...e, timeMs: Math.max(0, Number(e.timeMs) || 0), order: i, text: cleanCueText(e.text) }))
        .filter(e => e.text)
        .sort((a, b) => a.timeMs - b.timeMs || a.order - b.order);
    return list.map((event, i) => {
        const start = event.timeMs;
        const next = list.slice(i + 1).find(n => n.timeMs > start);
        let end = start + cueDuration(event.text);
        if (next) end = Math.min(end, next.timeMs);
        end = Math.max(end, start + 1000); // never zero-length; a short overlap beats a flash
        const label = String(event.type || 'event').toUpperCase().replace(/[^A-Z0-9_]+/g, '_');
        return `${i + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n[${label}] ${event.text}\n`;
    }).join('\n');
}

/**
 * A VTT chat message as a recording event, or null to leave it out.
 * Whispers stay private (a recording is shared later); HTML is reduced to text.
 */
export function chatEventFor(msg) {
    if (!msg || msg.whisper || (msg.recipient && msg.recipient !== 'all')) return null;
    const text = String(msg.text ?? '')
        .replace(/<br\s*\/?>/gi, ' / ')
        .replace(/<[^>]*>/g, '')
        .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
        .trim();
    if (!text) return null;
    const sender = String(msg.sender || '').trim();
    if (msg.rollData || msg.metadata?.rollData || /^\[(Clean Success|Success with SB|Partial|Miss)\]/.test(text)) {
        return { type: 'roll', text: sender && !/^roll$/i.test(sender) ? `${sender}: ${text}` : text };
    }
    if (/^deck$/i.test(sender)) return { type: 'deck', text };
    if (/^system$/i.test(sender)) return { type: 'system', text };
    return { type: 'chat', text: sender ? `${sender}: ${text}` : text };
}
