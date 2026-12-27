// A honey harvest in Sekogo, from one hand of four cards: more pots promised than there's honey, new forest to
// go into for the rest, and somebody who ought to be told.
//
//   Spade    where the good trees are        Heart    who's waiting for theirs
//   Club     what else is in there           Diamond  what they know at the end, for next time
//
// Rules used
//   Sekogo   the four card tables, bark cords that tighten, and honey for safe passage
//   Compass  the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - the timer is how many pots have been promised, a bark cord for each, and there are as many days as
//     cords. Each day is a scene, and nobody leads two days running. DV 3/4/5, going up at each third
//   - they can go in for honey. It turns on the tree (Body + Athletics, Wits + Craft or Spirit + Endurance),
//     the bees (Presence + Performance, Spirit + Insight or Spirit + Lore) or the way in (Wits + Stealth, Wits
//     + Insight or Wits + Lore), drawn at random. A Success is a pot. A Partial is a pot, and the path closes
//     by 1. A Miss closes it by 1. At `shut` nobody can go in
//   - they can go and tell somebody it'll be short: Presence + Insight, Presence + Sway or Spirit + Insight,
//     1 DV harder for each cord that's come off this way already. A Success takes two cords off, because
//     the neighbors hear. A Partial takes off one
//   - they can open some ground: Body + Endurance, Body + Craft or Wits + Craft, always DV 3. A Success opens
//     the path all the way. A Partial opens it by 2
//   - `way`: `turn` tells two people first, and then does whichever's the better chance, opening ground when
//     it's shut or one from it. `late` tells nobody until the last third. `honey` never tells anybody. `ask`
//     only goes in when there's no asking left. `bloom` is `turn`, and takes the Waker's offer about halfway:
//     2 pots, the path closes by 1, and some of the trees won't flower next year
//   - for `beats` Story Beats the path closes by 1
//   - the Club returns at each third of the days: Body + Melee, Body + Athletics, Wits + Stealth or Wits +
//     Ranged, a different one of them each time, at DV 4/5/5, and 1 Position worse for each the path has
//     closed, to 3. A Partial closes it by 1. A Miss costs a pot
//   - the ending is DV 4, or 5 with a cord left on
//   - `clean` is a good ending with no cord left on, and the trees all right. `well` is a good ending with
//     one left on, at most
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { way: 'turn', beats: 2, shut: 4, perSession: 5, log: null };
export const NAMES = {
  spade: ['a honey-orchard', 'a ring of mossy stones', 'the far end of a silk bridge', 'the Ukwe', 'a clearing with nails in it', 'a hollow log', 'a pond that steams', 'a longhouse in the thorns', 'the red gorge', 'a cave full of pots', 'a very quiet grove', 'under the roots', 'the red falls'],
  heart: ['a honey-gatherer', 'a druid of the Council', 'a Waker', 'a silk-warden', 'a Leopard hunter', 'an Earth Society elder', 'a nganga', 'something made of bark', 'a mark-cutter', 'a voice in a tree', 'an old woman with a hammer', 'a leopard with a man\'s eyes', 'the first weaver'],
  club: ['a wall of thorns', 'a tree with a question', 'a warden on the bridge', 'a hunt', 'a hungry nkisi', 'green water', 'an elder who wants to see', 'somebody else\'s honey', 'surveyors', 'a root through a floor', 'two masks fighting', 'a fire', 'the falls, red'],
  diamond: ['a claw in red thread', 'a leaf', 'a warm shard', 'a jar with a seal', 'a strip of bark', 'a silk cord', 'a borrowed mask', 'a pouch of spores', 'a small hammer', 'an answer', 'a warden\'s mask', 'a root like a finger', 'an old nail'],
};
export const TURNS = ['the tree', 'the bees', 'the way in'];
export const WAYS = [
  { climb: ['body', 'athletics'], rope: ['wits', 'craft'], hold: ['spirit', 'endurance'] },
  { song: ['presence', 'performance'], still: ['spirit', 'insight'], old: ['spirit', 'lore'] },
  { quiet: ['wits', 'stealth'], look: ['wits', 'insight'], path: ['wits', 'lore'] },
];
const ASK = [['presence', 'insight'], ['presence', 'sway'], ['spirit', 'insight']];
const STAND = [['body', 'melee'], ['body', 'athletics'], ['wits', 'stealth'], ['wits', 'ranged']];
const DIG = [['body', 'endurance'], ['body', 'craft'], ['wits', 'craft']];
const TOLD = { climb: 'goes up, one foothold at a time', rope: 'won\'t let anybody climb until the lashing\'s been changed', hold: 'holds the rope for an hour without moving', song: 'sings to the hive, and finds the note', still: 'waits until a bee has finished with one hand', old: 'knows which comb to leave', quiet: 'goes round, and comes back without a sound', look: 'sees where the bees are going', path: 'finds the old path under the new one' };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4), num = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function harvest(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), days = need;
  const t = { need, scenes: 0, pots: 0, off: 0, dug: 0, closed: 0, shut: 0, bloom: 0, lost: 0, over: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, stood = new Set();
  let sb = 0;
  const left = () => Math.max(0, need - t.pots - t.off), state = () => `Pots: ${t.pots}. Cords still on: ${left()}. ${t.closed >= o.shut ? 'The path\'s shut.' : `Path: ${t.closed} of ${o.shut}.`}`;
  const close = () => { t.closed = Math.min(o.shut, t.closed + 1); if (t.closed === o.shut) t.shut = 1; };
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; close(); say(`    A branch has grown across. ${state()}`); } };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} cords. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Cords. It's a poor year, and ${need} pots are promised. ${cap('heart')} is waiting for one. The good trees are out by ${the('spade')}, and so is ${the('club')}. ${days} days.`);
  let stage = 1, last = -1, day = 0, asked = 0;
  while (day < days && left() > 0) {
    day++; const dv = 2 + stage;
    {
      t.scenes++;
      const free = people.filter((q, x) => x !== last), f = Math.floor(rnd() * 3), sdv = Math.min(6, Math.max(2, dv + t.off));
      const [aq, av] = best(free, ASK), [k, hw] = Object.entries(WAYS[f]).map(e => [...e, pool(best(free, [e[1]])[0], e[1])]).sort((a, b) => b[2] - a[2])[0], [hq] = best(free, [hw]), [dq, dw] = best(free, DIG);
      const shut = t.closed >= o.shut, better = pool(aq, av) - 2 * sdv >= pool(hq, hw) - 2 * dv;
      const tell = { honey: false, late: stage === 3 && (shut || better), ask: sdv < 6 }[o.way] ?? (asked < 2 || (better && sdv < 6));
      const dig = !tell && (shut || (o.way !== 'honey' && t.closed === o.shut - 1 && days - day >= left()));
      const [p, w, d] = tell ? [aq, av, sdv] : dig ? [dq, dw, 3] : [hq, hw, dv], r = test(p, w, d), i = people.indexOf(p); last = i; tries[i]++; if (r !== 'miss') share[i]++;
      const key = tell ? 'tell' : dig ? 'dig' : k; ways[key] = (ways[key] || 0) + 1;
      if (tell) { asked++; t.off += r === 'hit' ? 2 : r === 'partial' ? 1 : 0; } else if (dig) { t.dug++; t.closed = r === 'hit' ? 0 : r === 'partial' ? Math.max(0, t.closed - 2) : t.closed; } else { if (r !== 'miss') t.pots++; if (r !== 'hit') close(); }
      say(`  Day ${day}. ${tell ? `${p.name} goes and says it'll be short: ${r}. ${{ hit: 'They\'d guessed. They\'ve told next door, and there are two small jars on the step.', partial: 'There\'s a small jar behind the grain.', miss: '"You said a pot."' }[r]}` : dig ? `Somebody's wall comes down, and ${p.name} carries most of it: ${r}.` : `It turns on ${TURNS[f]}. ${p.name} ${TOLD[k]}: ${r}.`} ${state()}`);
      spill();
    }
    if (o.way === 'bloom' && !t.bloom && day >= days / 2 && left() > 1) { t.bloom = 1; t.pots += 2; close(); say(`  There's blossom by morning, thick and pale, and bees all over it. ${state()}`); }
    if (stage <= 3 && day >= stage * days / 3 && left() > 0) {
      t.scenes++; const [q, v] = best(people.filter(x => !stood.has(x)), STAND), r = test(q, v, Math.min(5, 3 + stage), -Math.min(3, t.closed)); stood.add(q);
      if (r === 'partial') close(); else if (r === 'miss' && t.pots) { t.pots--; t.lost++; }
      say(`  ♣ ${cap('club')}. ${q.name} is nearest: ${r}. ${state()}`); spill(); rest(people); stage++;
    }
  }
  t.scenes++; t.over = left(); say(`The Evening. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${state()}`);
  const [p, w] = best(people, kind === 'spade' ? [WAYS[1].old, WAYS[1].song] : kind === 'heart' ? ASK : kind === 'club' ? [STAND[0], STAND[1], WAYS[2].quiet] : [WAYS[2].path, WAYS[2].look, WAYS[0].rope]);
  const r = test(p, w, t.over ? 5 : 4), ok = r !== 'miss'; say(`  ${p.name} carries the first pot: ${r}.`);
  t.well = Number(ok && t.over < 2); t.clean = Number(ok && !t.over && !t.bloom);
  say(`  ${t.over ? `There ${t.over === 1 ? 'is' : 'are'} ${num(t.over, 'cord')} still on the post, and tight.` : 'The last cord\'s gone soft at the knot.'}`);
  say(`  You have ${the('diamond')}. That's the next one.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function harvests(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(harvest(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
