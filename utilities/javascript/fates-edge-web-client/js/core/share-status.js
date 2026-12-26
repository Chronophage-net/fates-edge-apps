/**
 * Whether this device's characters have reached the table.
 *
 * Every change is saved on this device first (core/state.js); that is the
 * footer's "Saved". When seated at a table, character changes are also sent
 * to the server, and only the server's answer marks them shared:
 *
 *   idle     not at a table; nothing to share
 *   queued   a change is waiting to be sent (edits are batched)
 *   sending  sent, no answer yet
 *   shared   the server accepted it (`at` is when)
 *   failed   not shared (`reason` says why); Retry sends it again
 *   choose   a player with several characters hasn't said who they play
 *
 * This device's copy is kept whatever happens, so a failure loses nothing:
 * the next change, or Retry, sends the whole roster again.
 */
import { totalObligation } from './obligation.js';

let status = { state: 'idle', at: null, reason: '' };
const listeners = new Set();

export function getShareStatus() {
    return { ...status };
}

export function setShareStatus(state, { reason = '', at = null } = {}) {
    const next = {
        state,
        at: state === 'shared' ? (at ?? Date.now()) : status.at,
        reason: state === 'failed' ? reason : '',
    };
    if (next.state === status.state && next.reason === status.reason && next.at === status.at) return;
    status = next;
    for (const listener of listeners) {
        try { listener(getShareStatus()); } catch (e) { console.warn('[share-status] listener failed', e); }
    }
}

export function onShareStatus(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

const SHARE_KEY = 'fates-edge-share-key';

/**
 * This browser's random share key. The server lets a player overwrite only
 * characters they shared first; a guest has no account, so this key is how
 * it knows the same browser came back. It is sent only to the table's
 * server, which keeps a hash of it.
 */
export function getShareKey(storage = globalThis.localStorage) {
    let key = storage?.getItem(SHARE_KEY);
    if (!key || key.length < 16) {
        const bytes = new Uint8Array(24);
        globalThis.crypto.getRandomValues(bytes);
        key = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
        storage?.setItem(SHARE_KEY, key);
    }
    return key;
}

/**
 * The status a 'character-share' answer means: shared only when the server
 * accepted every character; otherwise failed, saying which and why.
 */
export function shareOutcome(response) {
    if (!response || response.error === 'Request timeout') {
        return { state: 'failed', reason: 'The server did not answer. Your characters are safe on this device.' };
    }
    if (response.error === 'Not connected') return { state: 'idle' };
    if (response.type === 'permission-denied') return { state: 'failed', reason: response.message || 'The server refused.' };
    if (!response.ok) return { state: 'failed', reason: response.error || 'The server refused.' };
    const refused = Object.entries(response.refused || {});
    if (refused.length === 0) return { state: 'shared' };
    const [[name, why]] = refused;
    const more = refused.length > 1 ? ` (and ${refused.length - 1} more)` : '';
    return { state: 'failed', reason: `${name}${more}: ${why}` };
}

/**
 * The roster as the server's 'character-share' takes it. Attributes
 * are flat (char.body, ...) in the client; this used to read
 * char.attributes.Body, which the client never sets (its mirror is
 * lowercase), so every character reached the server with 2 in everything.
 */
export function characterUpdates(characters, playerName) {
    const updates = {};
    for (const c of characters || []) {
        if (!c?.name) continue;
        const attr = key => Number(c[key] ?? c.attributes?.[key] ?? c.attributes?.[key[0].toUpperCase() + key.slice(1)]) || 2;
        updates[c.name] = {
            // Capitalized to match the server's DEFAULT_ATTRIBUTES.
            attributes: { Body: attr('body'), Wits: attr('wits'), Spirit: attr('spirit'), Presence: attr('presence') },
            harm: c.harm || 0,
            fatigue: c.fatigue || 0,
            obligation: totalObligation(c),
            boons: c.boons || 0,
            leash: c.leash || 0,
            corruption: c.corruption || 0,
            skills: c.skills || {},
            avatar: c.avatar || null,
            playerName,
            // Which Patron a character's Obligation is owed to.
            patron: c.patron || null,
        };
    }
    return updates;
}

/**
 * Which characters this browser shares. A GM shares the whole roster. A
 * player shares who they are playing (chosen at the table, or the starter
 * Quick Start handed them), or their only character; with several and none
 * chosen, nothing -- the starter roster gives every player the same three,
 * and the server lets the first to share a name keep it.
 */
export function charactersToShare(characters, { gm = false, playingIds = [] } = {}) {
    const roster = (characters || []).filter(c => c?.name);
    if (gm) return roster;
    const chosen = new Set((playingIds || []).map(String));
    const playing = roster.filter(c => chosen.has(String(c.id)));
    if (playing.length) return playing;
    return roster.length === 1 ? roster : [];
}

const nameKey = name => String(name || '').trim().toLowerCase();

/**
 * A character record from the server, in the client's shape: flat attributes
 * (the server's are capitalized) and an id that stays the same between
 * updates, since a shared record carries none.
 */
export function fromRoom(record) {
    const attrs = record.attributes || {};
    const flat = {};
    for (const key of ['body', 'wits', 'spirit', 'presence']) {
        const value = Number(record[key] ?? attrs[key] ?? attrs[key[0].toUpperCase() + key.slice(1)]);
        if (Number.isFinite(value)) flat[key] = value;
    }
    return { ...record, ...flat, id: record.id ?? `room:${nameKey(record.name)}` };
}

/**
 * Who is at the table: the room's characters, plus this device's own. For a
 * character this browser shares, its own sheet is the fuller copy, so that
 * one is shown; for any other, the room's copy is. `room` is null in local
 * play or before the server has answered.
 */
export function tableRoster(room, local, sharedNames = []) {
    const mine = (local || []).filter(Boolean);
    if (!room) return mine;
    const shared = new Set([...sharedNames].map(nameKey));
    const byName = new Map(mine.map(c => [nameKey(c.name), c]));
    const seen = new Set();
    const table = room.filter(c => c?.name).map(c => {
        const key = nameKey(c.name);
        seen.add(key);
        const own = byName.get(key);
        if (!own) return c;
        return shared.has(key) ? own : { ...c, id: own.id };
    });
    return [...table, ...mine.filter(c => !seen.has(nameKey(c.name)))];
}

/** The tracks a GM (or the AI GM) changes on the table's copy during play. */
export const TABLE_TRACKS = ['harm', 'fatigue', 'obligation', 'boons', 'leash', 'corruption'];

/**
 * Changes someone else made at the table to a character this browser
 * shares. `sent` is what this browser last shared for it. A track the
 * server holds differently from what was sent was changed by the GM or the
 * AI GM, so the sheet takes it. Without this the sheet never learned of it,
 * and the player's next share put the old value back (Harm undone by
 * editing a note). Returns the fields to apply, or null.
 */
export function tableChanges(local, server, sent) {
    if (!local || !server || !sent) return null;
    const patch = {};
    for (const track of TABLE_TRACKS) {
        const theirs = Number(server[track]);
        if (!Number.isFinite(theirs)) continue;
        if (theirs !== Number(sent[track] || 0) && theirs !== Number(local[track] || 0)) patch[track] = theirs;
    }
    return Object.keys(patch).length ? patch : null;
}
