// A day of fights on one set of wounds, with an hour's rest between them.
import { roll, seed } from './rules.mjs';
import { muster } from './data.mjs';
import { fight } from './fight.mjs';

const worstOf = party => [...party].sort((a, b) => b.harm - a.harm || b.fatigue - a.fatigue)[0];

/** Short rest, tending, and the one attempt at medical care each patient gets. */
export function rest(party) {
  const awake = party.filter(p => p.harm < 3);
  const cantor = awake.find(p => p.role === 'cantor');
  if (cantor && worstOf(party).harm && roll(cantor.presence + (cantor.skills.performance || 0), 0, 2, { boonFrom: cantor }).outcome === 'hit') worstOf(party).harm--;
  const keeper = awake.find(p => p.role === 'runekeeper');
  while (keeper && keeper.obligation < keeper.spirit + keeper.presence - 1 && worstOf(party).harm >= 2) {
    keeper.obligation++;
    if (roll(keeper.spirit + (keeper.skills.lore || 0), 0, 1, { boonFrom: keeper }).outcome !== 'miss') worstOf(party).harm--;
  }
  for (const p of party) { p.fatigue = Math.max(0, p.fatigue - 2); if (p.guardian) p.guardian.fatigue = 0; }
  const hands = p => p.wits + (p.skills.craft || 0) - (p.harm > 0 ? 1 : 0);
  const healer = awake.sort((a, b) => hands(b) - hands(a))[0];
  if (!healer) return;
  for (const p of party) {
    if (p.harm >= 2 && !p.treated) { // medical care: DV 3 for Harm 2, DV 4 for Harm 3
      p.treated = true;
      if (roll(hands(healer), 0, p.harm + 1, { boonFrom: healer }).outcome === 'hit') p.harm--;
    } else if (p.harm === 1 && roll(hands(healer), 0, 3, { boonFrom: healer }).outcome === 'hit') p.harm = 0; // tending
  }
}

export function day(party, scenarios, { runs, resting = true, options = {} }) {
  const reached = scenarios.map(() => 0);
  let harm = 0;
  let arrivals = 0;
  for (let i = 1; i <= runs; i++) {
    seed(i);
    const people = muster(party);
    let carry = 0;
    for (let n = 0; n < scenarios.length; n++) {
      if (n === scenarios.length - 1) { harm += people.reduce((s, p) => s + p.harm, 0); arrivals++; }
      const r = fight(people, scenarios[n], { ...options, storyBeats: carry + 2 });
      if (r.outcome !== 'won' && r.outcome !== 'talked') break;
      reached[n]++;
      carry = r.carry;
      if (resting) rest(people);
    }
  }
  return { reached: reached.map(v => v / runs), harmEnteringLast: arrivals ? harm / arrivals : null };
}
