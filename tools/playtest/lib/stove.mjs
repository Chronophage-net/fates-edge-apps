// An errand in the Ways Between, from one hand of four cards: somebody to see, three open doors on the
// way, and a list each of what's waiting at home.
//
//   Spade    where the road goes in    Heart    who they've come to see
//   Club     what the road's doing     Diamond  what they're given to take back, for next time
//
// Rules used
//   Ways Between  the four card tables, a road that was made for getting from one place to another, and what it
//                 goes through
//   Compass       the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - everybody has `list` things waiting at home. When one's lost they remember it. They've stopped minding
//   - each scene somebody goes in front, and it's whatever it is to them: a road (Wits + Survival or Wits + Insight), people
//     to ask (Presence + Sway or
//     Spirit + Lore), a job that wants doing (Body + Endurance or Wits + Craft) or holding the rope (Spirit +
//     Endurance or Body + Athletics). Nobody goes twice running, and nothing's done twice running. DV 4/5/5. A
//     Success or a Partial marks 1. On a Partial or a Miss, whoever it was loses 1
//   - at each third there's a house, and somebody one of them knew. They can stay for the afternoon. Everybody
//     loses 1, and it clears all Harm and Fatigue, and they're seen past the Club, which doesn't come. Until
//     the next house the road is 1 DV easier, and a Partial costs nothing
//   - or they go on, and then there's the Club: Spirit + Endurance, Wits + Insight, Presence + Sway or Body + Athletics, a different one of
//     them each time, DV 4/5/5. On a Partial they lose 1, and on a Miss 2
//   - somebody with nothing left can be given 1 of anybody else's who has 2 or more. If nobody has, they all go
//     home there and then, without having done what they came for. Nobody's ever left
//   - the ending is DV 4, and 1 easier if they stayed at the last house. It's 1 Position worse for each of them
//     who's going home on something they were given
//   - `stay` is how many of the houses they stop at. They stop at the early ones, or with `late` the last ones
//   - `well` is a good ending. `clean` is a good ending where everybody still has something of their own
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { stay: 1, late: false, list: 3, perSession: 5, log: null };
export const NAMES = {
  spade: ['a ford where the water runs uphill', 'a long corridor', 'an arch with nothing on either side', 'a path that comes back', 'a bridge made of letters', 'a crossroads', 'a ring of stones, with stars in it', 'a tunnel full of talking', 'a stair', 'a waystation', 'a place where two roads have run into each other', 'a very long mile', 'a warm stone'],
  heart: ['a pilgrim with a pack full of stones', 'the one who takes the toll', 'a guide who was usually right', 'a man who sold dreams', 'a child with a riddle', 'somebody who was hurt', 'a woman who draws maps', 'whoever that dog belongs to', 'somebody walking backward', 'the ferryman', 'the road\'s child', 'the one with the blue lantern', 'somebody they only ever met once'],
  club: ['a funeral', 'somebody else\'s dream', 'a signpost, lying', 'a memory that isn\'t theirs', 'a toll', 'a fork', 'getting heavier', 'getting there before they left', 'the truth', 'the road they didn\'t take', 'a bad penny of a memory', 'a way down', 'everybody arriving at once'],
  diamond: ['a compass', 'a braid of hair', 'something to hang over a bed', 'a compass with no needle', 'a river stone', 'a dry doorway', 'a blue light', 'a pair of shears', 'an old debt, let go', 'three paths', 'the knack of it', 'a bell', 'a short word'],
};
export const WAY = {
  road: [['wits', 'survival'], ['wits', 'insight']],
  ask: [['presence', 'sway'], ['spirit', 'lore']],
  job: [['body', 'endurance'], ['wits', 'craft']],
  rope: [['spirit', 'endurance'], ['body', 'athletics']],
};
const STAND = [['spirit', 'endurance'], ['wits', 'insight'], ['presence', 'sway'], ['body', 'athletics']];
const TOLD = { road: 'sees which way the light goes', ask: 'asks a man who\'s mending a wall', job: 'carries somebody\'s water up, and gets pointed on', rope: 'keeps hold of the rope' };
const HOMES = ['a stove that\'s on', 'a dog', 'a wedding on Thursday', 'a coat at the mender\'s', 'half a cheese', 'an argument they were winning', 'a sister', 'the rent', 'a tomato plant', 'a book with a marker in it', 'somebody who\'ll wait up', 'a tooth that wants seeing to'];
const HOUSES = ['a kitchen halfway up a stair', 'a gate, and an orchard behind it', 'a ferry-house with the lamps lit', 'a room over a stable', 'a mill, working', 'a long table under a tree'];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function wayfare(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), at = Math.floor(rnd() * 12), own = people.map(() => o.list), given = people.map(() => 0);
  const t = { need, scenes: 0, done: 0, stayed: 0, lost: 0, given: 0, early: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, stood = new Set();
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position, dv, { boonFrom: p });
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const state = () => `${Math.min(t.done, need)}/${need}. Waiting at home: ${people.map((p, i) => own[i] + given[i]).join(' ')}.`;
  const wait = (i, k) => HOMES[(at + i * 3 + k) % 12];
  // lose one, and if that's the last, be given somebody else's; false if nobody has one to give
  const lose = i => {
    if (given[i]) given[i]--; else if (own[i]) { own[i]--; t.lost++; say(`    ${people[i].name} has stopped minding about ${wait(i, own[i])}.`); }
    if (own[i] + given[i] > 0) return true;
    const j = own.map((x, k) => k).filter(k => k !== i && own[k] > 1).sort((a, b) => own[b] - own[a])[0];
    if (j === undefined) return false;
    own[j]--; given[i]++; t.given++; say(`    "You're coming with me," says ${people[j].name}. "There's ${wait(j, own[j])}. I can't do it by myself."`); return true;
  };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The List. The road goes in by ${the('spade')}. They've something to take to ${the('heart')}. There's ${the('club')} on the way. ${people.map((p, i) => `${p.name} has ${wait(i, 0)}, ${wait(i, 1)} and ${wait(i, 2)}`).join('. ')}.`);
  let stage = 1, last = null, lastWay = '', told = false, home = false, stayedLast = false;
  while (t.done < need && !home && t.scenes < 60) {
    t.scenes++;
    const [, p, k, w] = Object.entries(WAY).flatMap(([a, b]) => (a === lastWay ? [] : b.flatMap(c => people.filter(q => q !== last).map(q => [pool(q, c) + (own[people.indexOf(q)] > 1 ? 1 : 0) + rnd() / 9, q, a, c])))).sort((a, b) => b[0] - a[0])[0];
    last = p; lastWay = k; const i = people.indexOf(p); tries[i]++; ways[k] = (ways[k] || 0) + 1; const r = test(p, w, Math.min(5, 2 + stage + (told ? 0 : 1)));
    if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${state()}`); if (r === 'miss' || (r === 'partial' && !told)) home = !lose(i);
    while (!home && stage <= 3 && t.done >= stage * need / 3) {
      const stop = o.late ? stage > 3 - o.stay : stage <= o.stay; t.scenes++; stayedLast = stop && stage === 3;
      say(`  There's ${HOUSES[(at + stage) % 6]}, and somebody ${people[(at + stage) % 4].name} used to know. They're all right. ${stop ? 'They stay for the afternoon.' : 'They wave, and go on.'}`); told = stop;
      if (stop) { t.stayed++; people.forEach(q => { q.harm = 0; q.fatigue = 0; }); for (let j = 0; j < people.length && !home; j++) home = !lose(j); }
      if (home) break;
      if (stop) { say(`    They're walked past ${the('club')}, talking the whole way.`); stage++; continue; }
      const [q, v] = best(people.filter(x => !stood.has(x)), STAND), z = test(q, v, Math.min(5, 3 + stage)), j = people.indexOf(q); stood.add(q);
      say(`  ♣ There's ${the('club')}. ${q.name} sees them past it: ${z}. ${state()}`); for (let x = z === 'miss' ? 2 : z === 'partial' ? 1 : 0; x && !home; x--) home = !lose(j); stage++;
    }
  }
  t.scenes++;
  if (home) { t.early = 1; say(`Somebody says it's late. They all go home. They'll have to come back. ${state()}`); } else {
    say(`The Door. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${state()}`);
    const [p, w] = best(people, kind === 'spade' ? [...WAY.road, ...WAY.rope] : kind === 'heart' ? [...WAY.ask, ['wits', 'insight']] : kind === 'club' ? STAND : [['wits', 'lore'], ['spirit', 'lore'], ['wits', 'craft']]);
    const r = test(p, w, stayedLast ? 3 : 4, -own.filter(x => x === 0).length), ok = r !== 'miss'; t.well = Number(ok); t.clean = Number(ok && own.every(x => x > 0));
    say(`  ${p.name} finishes it: ${r}. ${!ok ? 'They\'re home. It\'s still in somebody\'s pocket.' : t.clean ? 'It\'s delivered, and they\'re home, and the stove\'s still on.' : 'It\'s delivered, and they\'re home. Somebody\'s sleeping on somebody else\'s floor for a bit.'}`);
    say(`  They've brought back ${the('diamond')}. That's the next one.`);
  }
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function wayfares(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(wayfare(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
