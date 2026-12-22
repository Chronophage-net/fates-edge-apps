/** Shared, actionable admission feedback for both connection transports. */
const messages = {
    JOIN_IN_PROGRESS: 'A room join is already in progress. Wait for its result before retrying.',
    ROOM_JOIN_FAILED: 'The room could not be joined. Try again or contact the host.',
    ROOM_CODE_INVALID: 'Check the campaign code supplied by your host, then try again.',
    ROOM_PASSWORD_INVALID: 'That room password was not accepted. Check it with your host and try again.',
    ROOM_INVITATION_REQUIRED: 'Ask the host for an invitation to this side task, then try again.',
    MANAGED_ACCESS_REJECTED: 'Get a fresh room connection from the manager and paste it again.',
    ROOM_FULL: 'This room is full. Ask the host to free a seat before retrying.',
    ROOM_BANNED: 'Access to this room is blocked. Contact the host before trying again.',
    ROOM_KICKED: 'The GM removed you from the room. Ask the host before joining again.',
    BOT_SEAT_INVALID: 'That bot seat is not valid for this room. Ask the host for a new seat.',
};
export function connectionFeedback(error, fallback = 'Connection failed. Check the server address and your network, then try again.') {
    const detail = error?.error || error;
    return messages[detail?.code] || detail?.message || (typeof detail === 'string' ? detail : fallback);
}

/**
 * The plain-WebSocket server ends a refused or removed connection with a
 * 4000-range close code (server/ws-handlers.js, server/room.js). These are
 * answers, not network failures: reconnecting cannot change them, and a
 * kicked player who reconnected at once would undo the GM's kick.
 */
const FINAL_CLOSE_CODES = { 4000: 'ROOM_CODE_INVALID', 4001: 'ROOM_KICKED', 4002: 'ROOM_BANNED', 4004: 'BOT_SEAT_INVALID' };

export function isFinalCloseCode(code) {
    return code >= 4000 && code <= 4004;
}

/** What to tell the player when the server closes with a final code. */
export function closeCodeFeedback(code, reason = '') {
    let key = FINAL_CLOSE_CODES[code];
    if (code === 4003) {
        // One code, several refusals: the reason text says which.
        if (/password/i.test(reason)) key = 'ROOM_PASSWORD_INVALID';
        else if (/full/i.test(reason)) key = 'ROOM_FULL';
        else if (/invit/i.test(reason)) key = 'ROOM_INVITATION_REQUIRED';
        else key = 'MANAGED_ACCESS_REJECTED';
    }
    return connectionFeedback({ code: key, message: reason || undefined });
}
