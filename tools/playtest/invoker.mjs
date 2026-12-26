// A timing benchmark, independent of the combat AI. Run from the apps root.
import assert from 'node:assert/strict';
import { roll, seed } from './lib/rules.mjs';

function duration(dv, efficient, mastery, symbols) {
  return Math.max(1, dv + 1 - Number(efficient) - Number(mastery && symbols >= 4));
}

// All Symbols are functioning and unrelated. Choose preservation if allowed,
// otherwise the cost option. Crack Specialist applies to each listed cost.
function crack(costs) {
  assert.ok(costs.length >= 1 && costs.length <= 3);
  const multi = costs.length > 1;
  return {
    compromised: multi ? costs.length : 0,
    debt: costs.reduce((sum, cost) => sum + Math.max(1, 2 * cost - 1 - Number(multi)), 0),
  };
}
assert.equal(duration(1, true, true, 4), 1);
assert.equal(duration(2, true, true, 3), 2);
assert.equal(duration(2, true, true, 4), 1);
assert.deepEqual(crack([2]), { compromised: 0, debt: 3 });
assert.deepEqual(crack([1, 1]), { compromised: 2, debt: 2 });
assert.deepEqual(crack([1, 1, 2]), { compromised: 3, debt: 4 });
assert.throws(() => crack([1, 1, 1, 1]));

// Rescue two witnesses before the bailiff takes them away. One Hit opens
// one route. Spend Resonance on the first Hit to cover both witnesses.
// A companion's diversion buys a second round on a Hit. One extra round
// at most. Resolve at the deadline, no rerolls. Repeat the same Patron.
const trials = 10000;
console.log('tier,build,roundsPerRite,rescuedPct,meanObligation,meanSB');
for (let tier = 1; tier <= 5; tier++) {
  const dv = tier >= 3 ? 2 : 1;
  for (const build of ['base', 'efficient', 'resonant', 'both', 'fourSymbols']) {
    const mastery = build === 'fourSymbols';
    if (mastery && tier < 3) continue;
    const efficient = mastery || ['efficient', 'both'].includes(build);
    const resonance = mastery || ['resonant', 'both'].includes(build);
    const rounds = duration(dv, efficient, mastery, mastery ? 4 : 3);
    let saved = 0, debt = 0, beats = 0;
    for (let i = 0; i < trials; i++) {
      seed(tier * trials + i);
      const diversion = roll(6, 0, 3);
      const deadline = diversion.outcome === 'hit' ? 2 : 1;
      let witnesses = 0;
      for (let j = 0; (j + 1) * rounds <= deadline && witnesses < 2; j++) {
        const rite = roll(tier + 4, 0, dv);
        beats += rite.sb;
        debt += dv - 1 + j + Number(mastery && j === 0);
        if (rite.outcome === 'hit') witnesses += resonance ? 2 : 1;
      }
      if (witnesses >= 2) saved++;
    }
    console.log([tier, build, rounds, (100 * saved / trials).toFixed(2),
      (debt / trials).toFixed(3), (beats / trials).toFixed(3)].join(','));
  }
}
