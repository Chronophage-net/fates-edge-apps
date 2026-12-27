// Bringing a walking city in, from one hand of four cards: a few hundred yards of soft ground, somebody tired
// lying under the stone, and work that takes two.
//
//   Spade    where in the city it's gone wrong    Heart    who's come about it
//   Club     what else goes wrong                 Diamond  what they know at the end, for next time
//
// Rules used
//   Ngomebe  the four card tables, the Weight, and a city that sinks if it stands still
//   Compass  the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - the timer is how far it is to hard ground. Each scene is a pull or a stand
//   - a pull takes two. One has the stone (Body + Endurance, Wits + Lore or Spirit + Insight) and the other has
//     the gear (Wits + Craft, Body + Athletics or Presence + Performance). Both test, at DV 3/4/5. A pair that's
//     already pulled together is 1 DV harder. If both make it, mark 2. If one does, mark 1. If neither does,
//     mark nothing
//   - for each that isn't a Success, it's 1 strain for the carrier. So are `beats` Story Beats.
//     Past `most`, each strain is a year off her life instead
//   - a stand: her strain comes off, and the city sinks by 1, which is 1 more to mark. The Root-binder will
//     hold it for one stand, so that it doesn't sink. At `deep` it's there for good
//   - `pace`: `early` stands at 2 strain. `ring` waits until she rings, at `most` - 1. `push` never stands.
//     `share` is `early`, but doesn't stand while there's somebody who hasn't had a turn under the stone beside her.
//     That takes her strain off, and they mark 1 Fatigue and miss the next pull
//   - the Club returns at each third: Body + Athletics, Wits + Craft, Spirit + Endurance or Presence + Command,
//     a different one of them each time, at DV 4/5/5. On a Partial she feels it. On a Miss the city sinks by 1
//   - the ending is DV 4, and 1 Position worse for each it's sunk
//   - `clean` is a good ending with no years lost. `well` is a good ending with one, at most
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { pace: 'early', most: 4, beats: 2, deep: 4, roots: true, perSession: 5, log: null };
export const NAMES = {
  spade: ['the leading edge', 'an old quarry', 'the Mason-Kin Hall', 'the edge of the path', 'the roller-pits', 'the keystone chamber', 'a groove in the bedrock', 'the ox-sledges', 'a grove in a dead pit', 'a city that stopped', 'the foundry', 'a flat rock', 'somewhere that isn\'t on the route'],
  heart: ['a stone-cutter who stayed behind', 'a Mason-Kin elder', 'a Root-binder', 'an Aeler engineer', 'an ox-master', 'a healer who reads cracks', 'an old woman with a pot', 'a man with lightning scars', 'an impi captain', 'a mason who died', 'an ox', 'a bearing-caster', 'a voice'],
  club: ['a cracked stone', 'acorns in the grease', 'a tremor', 'two Houses arguing', 'sick oxen', 'a seized roller', 'ground giving way', 'another city in the road', 'an old claim', 'a tokoloshe', 'lightning', 'walking trees', 'a very old city'],
  diamond: ['a chip of stone', 'a lump of wax', 'a hum', 'a spare bearing', 'a hammer', 'a whip', 'an acorn', 'a stone chart', 'a slate', 'a steel coin', 'an answer', 'a bit of obsidian', 'a living stone'],
};
export const STONE = { hold: ['body', 'endurance'], read: ['wits', 'lore'], hear: ['spirit', 'insight'] };
export const GEAR = { tune: ['wits', 'craft'], haul: ['body', 'athletics'], call: ['presence', 'performance'] };
const TOLD = { hold: 'holds the wedge', read: 'reads the tally-marks', hear: 'listens with one palm flat', tune: 'eases the screw', haul: 'takes the rope', call: 'calls the teams in' };
const STAND = [['body', 'athletics'], ['wits', 'craft'], ['spirit', 'endurance'], ['presence', 'command']];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function migration(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club);
  const t = { need, scenes: 0, done: 0, strain: 0, years: 0, sunk: 0, stands: 0, turns: 0, stuck: 0, again: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, stood = new Set(), pairs = {}, been = new Set();
  let sb = 0, away = -1, roots = o.roots ? 1 : 0;
  const asks = () => (t.strain >= o.most - 1 ? 'She rings.' : 'Somebody goes down and asks her.');
  const state = () => `${t.done}/${need + t.sunk}. Strain: ${t.strain}.${t.years ? ` Years: ${t.years}.` : ''}${t.sunk ? ` Sunk: ${t.sunk}.` : ''}`;
  const feel = x => { for (let i = 0; i < x; i++) if (t.strain < o.most) t.strain++; else t.years++; };
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; feel(1); say(`    A long low note comes up through the floor. ${state()}`); } };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Halt. The city's stopped on soft ground, and the hard ground's in sight. It's gone wrong at ${the('spade')}. ${cap('heart')} has come about it, and there's ${the('club')}. She's nineteen, and she's been under the stone for four months. She has a bowl to ring.`);
  let stage = 1;
  while (t.done < need + t.sunk && t.scenes < 90) {
    t.scenes++;
    const rings = t.strain >= { early: 2, ring: o.most - 1, push: 99, share: 2 }[o.pace];
    const next = o.pace === 'share' && rings ? people.findIndex((p, x) => !been.has(x) && !p.fatigue) : -1;
    if (next >= 0) { been.add(next); away = next; t.turns++; people[next].fatigue++; const a = asks(); t.strain = 0; say(`  ${a} ${people[next].name} goes down, and lies beside her, and takes the next one. ${state()}`); t.scenes--; } else if (rings) {
      t.stands++; const a = asks(); t.strain = 0;
      if (roots) { roots = 0; say(`  ${a} They stand. The Root-binder holds the corner, and it doesn't sink. ${state()}`); } else { t.sunk++; say(`  ${a} They stand, and she sleeps, and the city sinks a hand's breadth. ${state()}`); }
      if (t.sunk >= o.deep) { t.stuck = 1; break; }
      continue;
    }
    const dv = 2 + stage, opts = [];
    people.forEach((p, i) => people.forEach((q, j) => { if (i === j || i === away || j === away) return; const a = Object.entries(STONE).sort((x, y) => pool(p, y[1]) - pool(p, x[1]))[0], b = Object.entries(GEAR).sort((x, y) => pool(q, y[1]) - pool(q, x[1]))[0], key = [i, j].sort().join(), old = pairs[key] ? 1 : 0; opts.push([Math.min(pool(p, a[1]), pool(q, b[1])) * 2 + pool(p, a[1]) + pool(q, b[1]) - 6 * old, i, a, j, b, key, old]); }));
    const [, i, a, j, b, key, old] = opts.sort((x, y) => y[0] - x[0])[0]; away = -1; pairs[key] = 1; t.again += old;
    const r = [test(people[i], a[1], dv + old), test(people[j], b[1], dv + old)], made = r.filter(x => x !== 'miss').length;
    [[i, a, r[0]], [j, b, r[1]]].forEach(([x, w, z]) => { tries[x]++; ways[w[0]] = (ways[w[0]] || 0) + 1; if (z !== 'miss') share[x]++; });
    t.done += made; feel(r.reduce((x, z) => x + (z === 'hit' ? 0 : 1), 0));
    say(`  ${people[i].name} ${TOLD[a[0]]}, and ${people[j].name} ${TOLD[b[0]]}${old ? ', without asking each other' : ''}: ${r.join(' and ')}. ${state()}`); spill();
    while (stage <= 3 && t.done >= stage * need / 3) {
      t.scenes++; const [q, v] = best(people.filter(x => !stood.has(x)), STAND), z = test(q, v, Math.min(5, 3 + stage)); stood.add(q);
      if (z === 'partial') feel(1); else if (z === 'miss') t.sunk++;
      say(`  ♣ ${cap('club')}. ${q.name} is nearest: ${z}. ${state()}`); spill(); rest(people); stage++;
      if (t.sunk >= o.deep) t.stuck = 1;
    }
    if (t.stuck) break;
  }
  t.scenes++; say(`The Hard Ground. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${t.stuck ? 'The city isn\'t going any further.' : state()}`);
  if (!t.stuck) {
    const [p, w] = best(people, kind === 'spade' ? [STONE.read, GEAR.tune] : kind === 'heart' ? [STONE.hear, ['presence', 'insight']] : kind === 'club' ? [GEAR.haul, STONE.hold] : [['presence', 'sway'], STONE.read, GEAR.call]);
    const r = test(p, w, 4, -Math.min(3, t.sunk)), ok = r !== 'miss'; say(`  ${p.name} goes down for her: ${r}.`);
    t.well = Number(ok && t.years < 2); t.clean = Number(ok && !t.years);
  }
  say(`  You have ${the('diamond')}. That's the next one.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function migrations(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(migration(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
