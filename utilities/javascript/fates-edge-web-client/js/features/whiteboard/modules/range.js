// modules/range.js
/**
 * Grid distance → SRD range bands (8.3): Close, Near, Reach, Far, Absent.
 * A band is a narrative distance, not a measure, so how many cells each band
 * covers is a table setting (state.gridCombat.bandCells), with defaults:
 *   Close  — adjacent (1 cell)        knives, grapples
 *   Near   — up to 2 cells            a step and a swing
 *   Reach  — up to 3 cells            a haft away
 *   Far    — up to 12 cells           missile distance, same site
 *   Absent — beyond that              off-screen
 * Also: the SRD opportunity-attack cue (8.5) — leaving an enemy's Close range
 * without Disengage provokes one free melee attack.
 */
export const DEFAULT_BAND_CELLS = { close: 1, near: 2, reach: 3, far: 12 };
export const BAND_LABEL = { close: 'Close', near: 'Near', reach: 'Reach', far: 'Far', absent: 'Absent' };

export function bandCells(gridCombat) {
    return { ...DEFAULT_BAND_CELLS, ...(gridCombat?.bandCells || {}) };
}

/** Chebyshev distance in cells: a diagonal step is one cell, as on a battle map. */
export function cellDistance(a, b, cellSize = 40) {
    const dx = Math.abs((a?.x || 0) - (b?.x || 0)) / cellSize;
    const dy = Math.abs((a?.y || 0) - (b?.y || 0)) / cellSize;
    return Math.round(Math.max(dx, dy));
}

export function cellsToBand(cells, gridCombat) {
    const c = bandCells(gridCombat);
    if (cells <= c.close) return 'close';
    if (cells <= c.near) return 'near';
    if (cells <= c.reach) return 'reach';
    if (cells <= c.far) return 'far';
    return 'absent';
}

/** Enemies whose Close range the token has just left (opportunity attack cue). */
export function leftCloseOf(token, from, tokens, gridCombat, cellSize = 40) {
    const c = bandCells(gridCombat).close;
    return (tokens || []).filter(t => t.id !== token.id && t.faction !== token.faction
        && cellDistance(from, t, cellSize) <= c && cellDistance(token, t, cellSize) > c);
}

/** Spreadsheet-style column letters: A..Z, AA..AZ, ... */
export function columnLabel(index) {
    let n = index, s = '';
    do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
    return s;
}
