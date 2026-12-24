/**
 * What the socket server actually sends, read the way the web client reads
 * it. The terminal client had drifted: it never learned its own client id
 * (so it never knew its role), ignored the GM seat update sent to the new
 * GM (which carries no clientId), listened for 'client-joined'/'client-left'
 * where the server sends 'player-joined'/'player-left', and printed
 * `undefined` for chat from the web client, which nests it under `message`.
 * Pure functions only, so they can be tested without a socket.
 */
'use strict';

/** A chat payload in either shape: flat, or nested under `message` (web client). */
function chatFrom(msg) {
    const m = msg && typeof msg.message === 'object' && msg.message ? msg.message : (msg || {});
    const text = typeof m.text === 'string' ? m.text : (typeof m.message === 'string' ? m.message : '');
    return {
        sender: String(m.sender || m.senderName || 'Someone'),
        text,
        whisper: !!(m.whisper || (m.recipient && m.recipient !== 'all')),
        recipient: m.recipient || null,
        verifiedGM: m.verifiedGM === true,
        emote: m.emote === true,
        rollData: m.rollData || null,
        timestamp: m.timestamp || null,
    };
}

/**
 * Whose role a 'gm_role_update' changes. The server sends it straight to
 * the client whose seat changed, with no clientId; older servers included one.
 */
function roleUpdateTarget(msg, myClientId) {
    return msg && msg.clientId ? msg.clientId : myClientId;
}

/** A timer as the server sends it, with the shelved state spelled out. */
function timerView(t) {
    if (!t || typeof t !== 'object') return null;
    const segments = Math.max(1, Number(t.segments) || 1);
    const current = Math.max(0, Math.min(segments, Number(t.current) || 0));
    return {
        id: t.id || t.name,
        name: String(t.name || '?'),
        current,
        segments,
        full: current >= segments,
        shelved: t.active === false,
        kind: t.kind || 'clock',
        description: t.description || t.consequence || '',
        source: t.source || '',
    };
}

/**
 * Server events with nothing to show in a terminal (the shared whiteboard,
 * voice, cursor pings…). Printed only with /debug on, rather than dumped as
 * raw JSON into the log.
 */
const QUIET_EVENTS = new Set([
    'pong', 'whiteboard-update', 'whiteboard-ping', 'character-select', 'voice-offer', 'voice-answer',
    'voice-ice-candidate', 'voice-status', 'voice-table', 'media_recording', 'operation', 'operation_ack',
    'combat-status-update', 'scene-status-update', 'scene-ended', 'event', 'deck-history-cleared', 'mixer-state',
    'assistant-suggestion', 'assistant-suggestions', 'side-tasks', 'side-task-updated',
]);

/** The chat line for a Fate's Edge action roll, in the web VTT's format (slash-commands.js rollLine). */
function rollLine(r, { attr, skill, dv, pos, note = '' } = {}) {
    let line = `[${r.outcome}] ${attr}+${skill} vs DV${dv} (${pos}) → ${r.dice.join(' ')} | S:${r.successes} SB:${r.storyBeats}`;
    if (r.reRolls > 0 && Array.isArray(r.reRolledDice) && r.reRolledDice.length) {
        line += ` | Re-rolls: ${r.reRolledDice.map(x => `${x.old}→${x.new}`).join(', ')}`;
    }
    if (r.critical) line += ` | 💥 CRIT (${r.tens}×10)`;
    if (r.resultText) line += ` — ${r.resultText}`;
    if (note) line += ` — ${note}`;
    return line;
}

/** rollData as the web VTT attaches it; rollId lets GM Tools bank Story Beats once. */
function rollDataFor(r, rollId) {
    return {
        outcome: r.outcome, outcomeClass: r.outcomeClass, resultText: r.resultText, dice: r.dice,
        successes: r.successes, storyBeats: r.storyBeats, reRolls: r.reRolls, reRolledDice: r.reRolledDice,
        tens: r.tens, critical: r.critical, rollId,
    };
}

const POSITIONS = ['dominant', 'controlled', 'desperate'];
const POSITION_ALIASES = { dom: 'dominant', con: 'controlled', ctl: 'controlled', des: 'desperate', desp: 'desperate' };

/** /check attr skill dv [position] [boons] [note…] */
function parseCheckArgs(args = []) {
    const [a, s, d, ...rest] = args;
    const int = (v, f) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? n : f; };
    const attr = int(a, NaN), skill = int(s ?? 0, NaN), dv = int(d ?? 3, NaN);
    if (![attr, skill, dv].every(Number.isFinite)) return { error: 'usage' };
    let i = 0;
    const w = String(rest[0] || '').toLowerCase();
    const pos = POSITIONS.includes(w) ? w : POSITION_ALIASES[w] || (w.length >= 3 ? POSITIONS.find(p => p.startsWith(w)) : null) || null;
    if (pos) i++;
    let boons = 0;
    if (rest[i] !== undefined && /^\d+$/.test(rest[i])) { boons = int(rest[i], 0); i++; }
    return {
        attr: Math.max(0, Math.min(10, attr)), skill: Math.max(0, Math.min(10, skill)), dv: Math.max(1, Math.min(10, dv)),
        pos: pos || 'controlled', boons: Math.max(0, Math.min(5, boons)), note: rest.slice(i).join(' '),
    };
}

/**
 * "/timer add The bridge gives way 6 It collapses": the name runs up to the
 * first whole number (the segments); the rest is the description. Names
 * used to be one word, so most real timer names couldn't be made.
 */
function parseTimerAdd(words = []) {
    const i = words.findIndex(w => /^\d+$/.test(w));
    if (i < 1) return { error: 'usage' };
    return { name: words.slice(0, i).join(' '), segments: Number(words[i]), description: words.slice(i + 1).join(' ') };
}

/** "Name of timer [+N|-N|N]": a trailing number is the amount (default 1). */
function parseNameAmount(words = [], fallback = 1) {
    const w = [...words];
    let amount = fallback;
    if (w.length > 1 && /^[+-]?\d+$/.test(w[w.length - 1])) amount = Number(w.pop());
    return { name: w.join(' '), amount };
}

/**
 * Close codes after which reconnecting can't help: refused admission
 * (invalid room code, kicked, banned, wrong password, room full or not
 * invited, invalid bot seat). Retrying a wrong password five times only
 * repeated the refusal.
 */
function isFinalClose(code) { return code >= 4000 && code <= 4004; }

module.exports = { parseTimerAdd, parseNameAmount, isFinalClose, chatFrom, roleUpdateTarget, timerView, QUIET_EVENTS, rollLine, rollDataFor, parseCheckArgs };
