/**
 * The GM seat survives a dropped connection.
 *
 * A player who took the GM seat mid-session lost it whenever their
 * connection dropped:
 *  - the web client rejoined with the role it first joined with (Socket.IO)
 *    or with no role at all (plain WebSocket), so it came back a Player;
 *  - while they were away anyone could take the empty seat;
 *  - if the server had not yet noticed the old connection die, the returning
 *    GM was told "A GM is already hosting this room" and demoted.
 *
 * Whoever becomes GM is given a private seat token (never in presence or
 * any broadcast). When the GM's connection drops, the seat is held for them
 * for GM_SEAT_HOLD_MS. A join that presents the token gets the seat back,
 * and a stale connection still holding it is dropped. Nobody else can take
 * the seat while it is held. A handoff, or the GM leaving on purpose, ends it.
 *
 * Kept in a WeakMap, not on the room, so no room serialisation can leak it.
 */
const crypto = require('crypto');

const HOLD_MS = Math.max(0, Number(process.env.GM_SEAT_HOLD_MS) || 60000);
const seats = new WeakMap(); // room -> { token, clientId, heldUntil }

const same = (a, b) => {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
};

/** Give the seat to clientId; returns the token to send only to them. */
function issue(room, clientId) {
    const token = crypto.randomBytes(18).toString('base64url');
    seats.set(room, { token, clientId, heldUntil: 0 });
    return token;
}

/** The GM left on purpose or handed the seat on: no hold. */
function clear(room) { seats.delete(room); }

/** The GM's connection dropped: hold the seat for them. */
function release(room, clientId) {
    const seat = seats.get(room);
    if (!seat || seat.clientId !== clientId) return;
    if (HOLD_MS === 0) { seats.delete(room); return; }
    seat.heldUntil = Date.now() + HOLD_MS;
}

/** Seconds left on a hold for a disconnected GM, or 0. */
function heldSeconds(room) {
    const seat = seats.get(room);
    if (!seat || !seat.heldUntil) return 0;
    const left = seat.heldUntil - Date.now();
    if (left <= 0) { seats.delete(room); return 0; }
    return Math.ceil(left / 1000);
}

/**
 * The role a joining client gets, given the role resolved so far.
 * trusted: the joiner presented the server's API key (the AI GM bot).
 * Returns { role, evict, conflict }: evict is a stale client entry (the same
 * GM's dead connection) to drop; conflict is a message to send when a
 * requested GM seat was refused.
 */
function admit(room, role, token, existingGm, { trusted = false } = {}) {
    const seat = seats.get(room);
    if (seat && token && same(token, seat.token)) {
        if (!existingGm) return { role: 'gm', evict: null, conflict: null };
        if (existingGm.id === seat.clientId) return { role: 'gm', evict: existingGm, conflict: null };
    }
    if (role !== 'gm') return { role, evict: null, conflict: null };
    if (existingGm) return { role: 'player', evict: null, conflict: 'A GM is already hosting this room. You have joined as a Player.' };
    // The server's own API key (the AI GM bot's seat) is admin authority: the hold doesn't apply.
    const held = trusted ? 0 : heldSeconds(room);
    if (held) return { role: 'player', evict: null, conflict: `The GM's connection dropped; their seat is held for them for ${held}s. You have joined as a Player.` };
    return { role: 'gm', evict: null, conflict: null };
}

/** Drop a stale connection that still holds the seat (its owner is back). */
function evict(roomObj, client) {
    roomObj.clients.delete(client.id);
    // Close it after the returning GM is seated: closing now could run its
    // disconnect handler against an empty room and delete the room.
    setImmediate(() => {
        try {
            if (client.socket) client.socket.disconnect(true);
            else if (client.ws) client.ws.terminate();
        } catch { /* already gone */ }
    });
}

module.exports = { issue, clear, release, heldSeconds, admit, evict, HOLD_MS };
