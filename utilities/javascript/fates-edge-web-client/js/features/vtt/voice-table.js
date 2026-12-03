/**
 * Voice table geometry, pure (no Web Audio here) so it can be tested.
 *
 * Everyone sits on a round table. A seat is an angle in degrees (0 = east,
 * 90 = north, 270 = the near edge of the table on screen). Each listener
 * faces the centre, so a voice from the seat to your right is heard on your
 * right, one across the table in front of you.
 */
export const TABLE_RADIUS_M = 1.2;

const norm = a => ((Number(a) % 360) + 360) % 360;
const rad = a => (norm(a) * Math.PI) / 180;

/** Evenly spaced seats for these ids (sorted, so every client agrees), starting at the near edge. */
export function defaultSeats(ids = []) {
    const list = [...new Set(ids.filter(Boolean).map(String))].sort();
    const out = {};
    list.forEach((id, i) => { out[id] = norm(270 + (360 / Math.max(1, list.length)) * i); });
    return out;
}

/**
 * Keep the GM's seats for people still present; seat newcomers in the widest
 * gaps (deterministically, so every client computes the same table).
 */
export function mergeSeats(layout = {}, ids = []) {
    const present = [...new Set(ids.filter(Boolean).map(String))].sort();
    const seats = {};
    for (const id of present) if (Number.isFinite(Number(layout[id]))) seats[id] = norm(layout[id]);
    if (!Object.keys(seats).length) return defaultSeats(present);
    for (const id of present) {
        if (seats[id] !== undefined) continue;
        const taken = Object.values(seats).sort((a, b) => a - b);
        let bestStart = taken[0], bestGap = -1;
        taken.forEach((a, i) => {
            const next = i + 1 < taken.length ? taken[i + 1] : taken[0] + 360;
            if (next - a > bestGap) { bestGap = next - a; bestStart = a; }
        });
        seats[id] = norm(bestStart + bestGap / 2);
    }
    return seats;
}

/**
 * Where a speaker sits relative to a listener, in Web Audio terms: x to the
 * listener's right, z negative in front (the listener faces -z).
 */
export function relativePosition(listenerAngle, speakerAngle, radius = TABLE_RADIUS_M) {
    const L = { x: Math.cos(rad(listenerAngle)), y: Math.sin(rad(listenerAngle)) };
    const S = { x: Math.cos(rad(speakerAngle)), y: Math.sin(rad(speakerAngle)) };
    const v = { x: (S.x - L.x) * radius, y: (S.y - L.y) * radius };
    const f = { x: -L.x, y: -L.y };          // facing the centre
    const r = { x: f.y, y: -f.x };           // to the listener's right
    const right = v.x * r.x + v.y * r.y;
    const ahead = v.x * f.x + v.y * f.y;
    return { x: right, y: 0, z: -ahead };
}

/** Left/right balance (-1..1) for browsers without a 3-D panner. */
export function stereoPan(listenerAngle, speakerAngle) {
    const p = relativePosition(listenerAngle, speakerAngle, 1);
    const d = Math.hypot(p.x, p.z) || 1;
    return Math.max(-1, Math.min(1, p.x / d));
}

/** Snap an angle to the nearest of `n` evenly spaced seats (for dragging). */
export function snapAngle(angle, n = 12) {
    const step = 360 / n;
    return norm(Math.round(norm(angle) / step) * step);
}

/** Angle of a point relative to a centre, in this module's convention (y grows downward on screen). */
export function angleFromPoint(cx, cy, px, py) {
    return norm((Math.atan2(-(py - cy), px - cx) * 180) / Math.PI);
}
