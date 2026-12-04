/**
 * Dice: free-form NdM rolls, and the Fate's Edge rules loaded from the
 * web client (js/core/dice.js) for /check.
 */
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { ROOT_DIR } = require('./config');
const S = require('./state');

// ─── Fate's Edge dice ─────────────────────────────────────────
// The web client's rules module, loaded on first /check. EDGE_DICE_PATH
// overrides where to find it (a standalone copy of this folder).

function loadFatesEdgeDice() {
    if (S.fatesEdgeDice) return Promise.resolve(S.fatesEdgeDice);
    const file = process.env.EDGE_DICE_PATH || path.join(ROOT_DIR, '..', 'fates-edge-web-client', 'js', 'core', 'dice.js');
    if (!fs.existsSync(file)) return Promise.reject(new Error(`not found at ${file}`));
    return import(pathToFileURL(file).href).then(m => (S.fatesEdgeDice = m.performRoll ? m : m.default));
}

// ─── Dice roller ──────────────────────────────────────────────
function rollOnce(formula) {
    const parts = formula.match(/^(\d+)d(\d+)([+-]\d+)?$/i);
    if (!parts) {
        const num = parseInt(formula);
        if (!isNaN(num)) return { formula, total: num, rolls: [num] };
        return { formula, total: 0, rolls: [], error: 'Invalid dice expression' };
    }
    const count = parseInt(parts[1]);
    const sides = parseInt(parts[2]);
    const mod = parseInt(parts[3]) || 0;
    const rolls = [];
    let total = 0;
    for (let i = 0; i < count; i++) {
        const r = Math.floor(Math.random() * sides) + 1;
        rolls.push(r);
        total += r;
    }
    total += mod;
    return { formula, total, rolls, count, sides, mod };
}

function rollDice(formula, mode = 'normal') {
    const first = rollOnce(formula);
    if (first.error || mode === 'normal') return first;
    const second = rollOnce(formula);
    const [better, worse] = mode === 'adv'
        ? (first.total >= second.total ? [first, second] : [second, first])
        : (first.total <= second.total ? [first, second] : [second, first]);
    return { ...better, alternateTotal: worse.total, mode };
}

module.exports = { loadFatesEdgeDice, rollDice };
