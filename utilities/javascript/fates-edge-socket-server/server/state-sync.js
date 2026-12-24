/**
 * 'state-updated': what a client may change in the room, and what the room hears.
 *
 * Both transports used to store whatever characters arrived and then relay
 * the whole message, untouched, to everyone in the room. Three things went
 * wrong with that:
 *
 *  - The web client sent its ENTIRE local state ({ state: getState() }) on
 *    connect, and every other client deep-merged a received `state` into
 *    its own. One player opening the VTT overwrote the GM's campaign, notes
 *    and characters with theirs, and the GM's own reconnect handed players
 *    the GM's notes, threats and adventure data.
 *  - Any player could replace the whole roster, despite the permission
 *    matrix (ROLES.md): a Player may edit only their own claimed character.
 *  - The roster was rebuilt keyed by the raw name, while the rest of
 *    room.js keys characters by lower-cased name, and every record lost its
 *    claim (ownerId), so claimed characters stopped being editable by their
 *    owners after anyone synced.
 *
 * applyStateUpdate() decides what is accepted and returns the only payload
 * that should be relayed: accepted characters and (from the GM) the table's
 * scene timers. A `state` blob is never relayed.
 */

const { isGmLike, isSpectator } = require('./security');
const timers = require('./timers');

const MAX_CHARACTERS = 50;
const MAX_TABLE_TIMERS = 24;
const TIMER_KINDS = new Set(['progress', 'threat', 'contest', 'clock']);
const MAX_TEXT = 200;

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The characters a message carries, from any of the shapes clients send. */
function incomingCharacters(data) {
    if (!isPlainObject(data)) return { list: [], whole: false };
    if (isPlainObject(data.state) && Array.isArray(data.state.characters)) return { list: data.state.characters, whole: true };
    if (Array.isArray(data.characters)) return { list: data.characters, whole: true };
    if (isPlainObject(data.updates)) {
        return { list: Object.entries(data.updates).filter(([, v]) => isPlainObject(v)).map(([name, v]) => ({ ...v, name })), whole: false };
    }
    return { list: [], whole: false };
}

/**
 * A scene timer fit for the table: known fields only, sane numbers, and
 * nothing that belongs to the GM alone. Campaign clocks (scope 'campaign')
 * and shelved timers are the GM's; they are dropped, not relayed.
 */
function cleanTableTimer(t) {
    if (!isPlainObject(t)) return null;
    if (t.scope === 'campaign' || t.active === false) return null;
    const name = str(t.name, 80).trim();
    if (!name) return null;
    const segments = Math.max(1, Math.min(24, Math.trunc(Number(t.segments)) || 4));
    return {
        id: str(String(t.id ?? ''), 64) || name,
        name,
        kind: TIMER_KINDS.has(t.kind) ? t.kind : 'clock',
        segments,
        current: Math.max(0, Math.min(segments, Math.trunc(Number(t.current)) || 0)),
        consequence: str(t.consequence, MAX_TEXT),
    };
}

function cleanTableTimers(list) {
    if (!Array.isArray(list)) return [];
    return list.map(cleanTableTimer).filter(Boolean).slice(0, MAX_TABLE_TIMERS);
}

/**
 * Every timer in the room, for the table: the GM's (source 'table') and the
 * ones the AI GM or the REST API made. One store, server/timers.js.
 */
function getTableTimers(room) {
    return timers.tableView(room);
}

/**
 * Apply a 'state-updated' from `client` to `room`.
 * roomApi: { setCharacters, updateCharacter, getCharacter, getCharacters, canEditCharacter }
 * Returns { payload, accepted, denied, timersChanged }. payload is null when
 * nothing was accepted (relay nothing).
 */
function applyStateUpdate(room, client, data, roomApi) {
    const result = { payload: null, accepted: [], denied: [], timersChanged: false };
    if (!room || !client || isSpectator(client.role)) return result;
    const gm = isGmLike(client.role);
    const { list, whole } = incomingCharacters(data);
    const chars = list.filter(c => isPlainObject(c) && typeof c.name === 'string' && c.name.trim()).slice(0, MAX_CHARACTERS);

    // A client may not hand itself (or anyone) a claim by writing ownerId.
    const withoutOwner = (c) => { const { ownerId, ...rest } = c; return rest; };

    if (gm && whole && chars.length) {
        // The GM's roster replaces the room's, except that characters a
        // player has claimed or is sharing stay (the GM's local list may not
        // have them), and every surviving record keeps its claim.
        const claimed = roomApi.getCharacters(room).filter(c => c && (c.ownerId || roomApi.isSharedByPlayer(room, c.name)));
        const incomingKeys = new Set(chars.map(c => c.name.toLowerCase()));
        const next = chars.map(c => {
            const prev = roomApi.getCharacter(room, c.name);
            const rec = withoutOwner(c);
            return prev && prev.ownerId ? { ...rec, ownerId: prev.ownerId } : rec;
        });
        for (const c of claimed) if (!incomingKeys.has(String(c.name).toLowerCase())) next.push(c);
        roomApi.setCharacters(room, next);
        result.accepted = next.map(c => c.name);
    } else {
        for (const c of chars) {
            if (!roomApi.canEditCharacter(room, client, c.name)) { result.denied.push(c.name); continue; }
            const rec = roomApi.updateCharacter(room, c.name, withoutOwner(c));
            if (rec) result.accepted.push(rec.name);
        }
    }

    if (gm && isPlainObject(data) && Array.isArray(data.timers)) {
        timers.setTableTimers(room, cleanTableTimers(data.timers));
        result.timersChanged = true;
    }

    if (!result.accepted.length && !result.timersChanged) return result;
    const payload = { timestamp: Date.now() };
    if (result.accepted.length) {
        // The whole roster, as 'character-share' sends it: clients replace
        // their copy with this list.
        payload.characters = roomApi.getCharacters(room);
    }
    if (result.timersChanged) payload.timers = getTableTimers(room);
    result.payload = payload;
    room.lastActivity = Date.now();
    return result;
}

module.exports = { applyStateUpdate, cleanTableTimer, cleanTableTimers, getTableTimers, incomingCharacters, MAX_TABLE_TIMERS };
