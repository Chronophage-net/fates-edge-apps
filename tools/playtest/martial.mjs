// Run from tools/playtest with node martial.mjs. Same seeds in each cell.
import { load } from './lib/data.mjs';
import { matchup } from './lib/suite.mjs';
import { roll, seed } from './lib/rules.mjs';

const party = load('parties', 'gatewrights');
party.characters[0] = load('parties', 'even-scale').characters[1]; // Kwame
party.characters[2] = load('parties', 'four-candles').characters[1]; // Ilse
party.id = 'mixed';
const line = { drilled: true, screen: true };
console.log('Enemy,Policy,Success,Fall,Exchanges,Harm,Calls,Trips');
for (const enemy of ['guards', 'knight', 'knights']) {
  for (const [policy, options] of Object.entries({
    ordinary: {}, drilled: { drilled: true }, screen: line,
    open: { ...line, approach: 'open' },
    slow: { ...line, approach: 'rough', footwork: false },
    trained: { ...line, approach: 'rough' },
    trip: { ...line, approach: 'rough' },
    swordSlow: { ...line, approach: 'rough', footwork: false },
    sword: { ...line, approach: 'rough' },
  })) {
    const team = structuredClone(party);
    if (policy.startsWith('sword')) team.characters[1].weapon = 'medium';
    if (policy === 'trip') (team.characters[1].tactics ??= {}).trip = true;
    const r = matchup(team, load('scenarios', enemy), { runs: 1000, options });
    console.log([enemy, policy, r.success, r.someoneFalls, r.exchanges, r.harm,
      r.uses['Called target'] || 0, r.uses.Trip || 0].join(','));
  }
}
// Isolated first rolls, no Observe, armor, rerolls or follow-up effects.
function hits(pool, dv) {
  seed(17);
  let n = 0;
  for (let i = 0; i < 10000; i++) if (roll(pool, 0, dv).outcome === 'hit') n++;
  return n / 10000;
}
console.log('Tier,Attribute,Skill,Medium DV3,Fire DV4');
for (const [tier, a, s] of [['I',3,2],['II',4,3],['III',4,4],['IV',5,4],['V',5,5]]) {
  console.log([tier, a, s, hits(a+s+2, 3), hits(a+s+1, 4)].join(','));
}
