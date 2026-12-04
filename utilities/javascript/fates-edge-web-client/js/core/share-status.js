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
 *
 * This device's copy is kept whatever happens, so a failure loses nothing:
 * the next change, or Retry, sends the whole roster again.
 */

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

/** The reason to show for a refused push, from the HTTP status. */
export function shareFailureReason(httpStatus) {
    if (httpStatus === 401 || httpStatus === 403) return 'The server refused the API key. Press Retry to enter it again.';
    if (httpStatus === 404) return 'The server does not know this room.';
    if (httpStatus >= 500) return 'The server had a problem. Try again shortly.';
    return `The server refused the update (${httpStatus}).`;
}

/**
 * The roster as the server's character-update endpoint takes it. Attributes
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
            obligation: c.obligation || 0,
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
