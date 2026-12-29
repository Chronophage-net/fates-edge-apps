// Dice and armor for the playtest engine.
//
// The Position ladder, the pool cap, success counting and outcomes come from
// the web client's own dice module, so a rules change there reaches the
// playtests by itself. Only the random numbers are ours: the client's seeded
// generator is exact but too slow for tens of thousands of fights.
import {
  shiftPosition, capPool, countSuccesses, getRollOutcomeCode, OUTCOME_CODES,
} from '../../../utilities/javascript/fates-edge-web-client/js/core/dice.js';

let state = 1;

export function rnd() {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function seed(n) {
  state = (n * 2654435761 + 12345) >>> 0;
  for (let i = 0; i < 5; i++) rnd();
}

export const pick = list => list[Math.floor(rnd() * list.length)];
export const chance = p => rnd() < p;
const d10 = () => 1 + Math.floor(rnd() * 10);

/** The lowest die that the test accepts, as performRoll() picks its re-rolls. */
function lowest(dice, accepts) {
  let best = -1;
  dice.forEach((die, i) => {
    if (accepts(die) && (best < 0 || die < dice[best])) best = i;
  });
  return best;
}

/**
 * One roll.
 * @param {number} pool dice before Position overflow
 * @param {number} steps net Position steps from Controlled
 * @param {number} dv
 * @param {object} [o]
 * @param {object} [o.boonFrom] a character who may spend 1 Boon to re-roll a failure
 * @param {number} [o.afterCap] dice that ignore the 12-die cap (Rage)
 */
export function roll(pool, steps, dv, { boonFrom = null, afterCap = 0 } = {}) {
  const { position, diceDelta } = shiftPosition('controlled', steps);
  const capped = capPool(Math.max(1, pool + diceDelta));
  const auto = capped.autoSuccesses;
  const dice = Array.from({ length: capped.pool + afterCap }, d10);
  const first = [...dice];
  let sb = dice.filter(die => die === 1).length;
  const reroll = i => {
    if (i < 0) return;
    dice[i] = d10();
    if (dice[i] === 1) sb++; // a re-rolled 1 keeps the beat it already earned
  };
  if (position === 'dominant') reroll(lowest(dice, die => die <= 5));
  if (position === 'desperate') reroll(lowest(dice, die => die >= 6 && die < 10));
  let successes = countSuccesses(dice) + auto;
  let boonSpent = false;
  if (boonFrom && boonFrom.boons > 0 && successes < dv && dv - successes <= 2) {
    const i = lowest(dice, die => die <= 5);
    if (i >= 0) {
      boonFrom.boons--;
      boonSpent = true;
      reroll(i);
      successes = countSuccesses(dice) + auto;
    }
  }
  const code = getRollOutcomeCode(successes, dv, sb);
  const outcome = code === OUTCOME_CODES.PARTIAL ? 'partial' : code === OUTCOME_CODES.MISS ? 'miss' : 'hit';
  slipped = outcome === 'partial' && position === 'desperate';
  return { successes, sb, auto, dice, first, position, outcome, boonSpent, tens: dice.filter(die => die === 10).length };
}

// At Desperate, a Partial also sets off whatever the rules only say happens "on a Miss".
// missed() asks about the last roll made, so ask before anybody rolls again. Where the book
// says what a Partial does, or a Partial gets them through, test for 'miss' and not this.
let slipped = false;
export const missed = outcome => outcome === 'miss' || (outcome === 'partial' && slipped);

/** Armor conversion (SRD): Harm above the Step gets through; the rest tires. */
export function convert(harm, armorStep) {
  if (harm <= 0) return { harm: 0, fatigue: 0 };
  return { harm: Math.max(0, harm - armorStep), fatigue: Math.max(1, Math.min(harm, armorStep) - 1) };
}

export const halfUp = n => Math.ceil(n / 2);
