// Three Pereshi nights from one hand of four cards: a fire-house short of keepers, somebody everybody
// loves who was placed there years ago, and two bowls.
//
//   Spade    where the fire is            Heart    who is loved here, and was sent
//   Club     why nobody can leave         Diamond  what they come away with, for next time
//
// Rules used
//   Pereshi    the four card tables, the three days of hospitality, and the two flames: a person is
//              weighed by which one they hand their acts to. Consistent either way, and the Pereshi deal
//              plainly. Inconsistent, and they're perfectly polite and say nothing true
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - each of them has one thing they've never told anybody
//   - scenes are taken in turn, each character's own best way. A Success or a Partial marks 1. On a
//     Miss, or for 2 Story Beats, the fire gutters
//   - when it gutters, somebody feeds it. The first flame takes something true that hasn't been told.
//     The second takes something insisted upon: Presence + Deception or Wits + Deception at the night's
//     DV, never the same person twice running, and on a Miss the fire burns lower as well. Each goes in
//     its bowl. With nothing to give, it burns lower
//   - `listen`: once a night somebody listens: Presence + Insight, Spirit + Insight or Wits + Insight at
//     the night's DV. A different one each time. On a Success somebody else in the house says something
//     true, and the fire has two more for later. On a Partial it's the weather. On a Miss, it gutters
//   - at each return of the Club it's dawn, and somebody who hasn't yet asks one exact question. To the
//     first flame it's Presence + Insight, Presence + Performance, Spirit + Lore or Wits + Lore. To the
//     second it's Presence + Deception or Wits + Deception. DV 4/5/5, and it goes in that bowl. On a
//     Success they get an exact answer. On a Partial they do, and the fire gutters. On a Miss, bread
//   - on the last night the one who was sent goes to the box, and it gutters once more, at DV 5
//   - `flame`: `first`, `second`, `mixed` (whatever is easiest at the time) or `read`, which is the one
//     that suits them, kept to all the way
//   - at the end, if everything is in the same bowl, they've been consistent
//   - the ending is DV 4, 1 Position better if they have, and 1 worse if they haven't, for each question
//     that wasn't answered, and for each time the fire burned lower
//   - `clean` is consistent, with three answers, and the fire no lower than they found it
import { roll, seed, rnd, missed } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { listen: true, flame: 'read',  beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the fire-shrine of the Unquenched', 'the terraces of Mount Khvarena', 'the cave of severed names', 'the walled fire-city', 'the shrine below the frozen pass', 'the library of unfinished books', 'the bridge-house', 'the ruined rose garden', 'the shrine by the dry well', 'the flooded vault', "the hut on the reader's pass", 'the shrine over the vault', 'the house with a box nobody opens'],
  heart: ['the flame-keeper', 'the archivist', 'the caravan master', 'a petty king', 'the poet', 'the young fire-keeper', 'the exile with a knot in her mouth', 'the merchant without a name', 'the judge at the bridge', 'the librarian', 'somebody seen only in still water', 'the oldest keeper', 'a voice'],
  club: ['a name demanded', 'a cracked coal', 'an envoy at the door', 'a knot on the threshold', 'ash on the wind', 'a scroll for sale', 'a verse said aloud', 'a silent shrine', 'a weeping vault', 'a shadow that points', 'a burning garden', 'somebody climbing out of the well', 'riders coming out of the storm'],
  diamond: ['a copper token', 'a black rose', 'a severed name', 'a warm coal', 'the ninth verse', 'a coal from the mountain', "the archivist's seal", 'a lead scroll', 'a red roll', 'a last knot', "a merchant's true name", 'a rose that keeps', 'a mirror wrapped in lead'],
};
export const WAYS = { guests: ['presence', 'sway'], epic: ['presence', 'performance'], comfort: ['presence', 'insight'], watch: ['wits', 'insight'], scrolls: ['wits', 'lore'], housings: ['wits', 'craft'], quiet: ['wits', 'stealth'], hunt: ['wits', 'ranged'], rite: ['spirit', 'lore'], sit: ['spirit', 'insight'], wood: ['body', 'endurance'], roof: ['body', 'athletics'], gate: ['body', 'melee'], ash: ['wits', 'arcana'] };
const TOLD = { guests: 'sets up a board in the snow, and loses at it until everybody is outside', epic: 'recites through the cold hour, and gets the names right', comfort: 'sits up with the youngest keeper', watch: 'notices the draft before the flame does', scrolls: 'reads aloud until the wood-boy forgets to leave', housings: 'mends the housing', quiet: 'takes the watch nobody notices was empty', hunt: 'comes back with fat for the lamps', rite: 'does the dawn office, and is corrected once', sit: 'keeps the second flame company', wood: 'brings the wood up, three times a day', roof: 'clears the snow from the dome', gate: 'digs out the door', ash: 'reads the ash' };
const NEEDS = { ash: 'Spellcraft' };
const LIE = [['presence', 'deception'], ['wits', 'deception']];
const LISTEN = [['presence', 'insight'], ['spirit', 'insight'], ['wits', 'insight']], ASK1 = [['presence', 'insight'], ['presence', 'performance'], ['spirit', 'lore'], ['wits', 'lore']], ASK2 = LIE, INSIST = LIE;
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function watch(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club);
  const t = { need, scenes: 0, done: 0, untold: people.length, heard: 0, told: 0, first: 0, second: 0, lower: 0, answers: 0, well: 0, clean: 0, plain: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, ears = new Set(), asked = new Set();
  let last = null;
  let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const flame = o.flame === 'read' ? 'first' : o.flame;
  const gutter = (why, dv) => {
    say(`    ${why} The fire gutters.`);
    const lie = flame === 'second' || (flame === 'mixed' && (!t.untold || pool(...best(people, INSIST)) >= 6));
    if (!lie && t.untold) { t.untold--; t.told++; t.first++; say(`    Somebody tells it something they have never told anybody. First bowl. ${t.untold} left.`); return; }
    if (!lie) { t.lower++; say('    There is nothing left to say, and it burns lower.'); return; }
    const [q, w] = best(people.filter(z => z !== last), INSIST), r = roll(pool(q, w), -q.fatigue, dv, { boonFrom: q }).outcome; t.second++; last = q;
    say(`    ${q.name} insists that it's fine: ${r}. Second bowl.`); if (missed(r)) { t.lower++; say('    It burns lower.'); }
  };
  const spill = dv => { while (sb >= o.beats) { sb -= o.beats; gutter('A door bangs somewhere.', dv); } };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`Water, Bread, Salt. ${cap('spade')}, and ${the('club')}, and too few keepers. Two flames, two bowls. Everybody loves ${the('heart')}, who came here years ago with nothing, and was sent.`);
  let stage = 1, go = 0, heard = false;
  while (stage <= 3 && go < 90) {
    const i = go++ % people.length, p = people[i], dv = 2 + stage; t.scenes++;
    if (o.listen && !heard) { heard = true; go--; const [q, w] = best(people.filter(z => !ears.has(z)), LISTEN), r = test(q, w, dv); ears.add(q); say(`  ${q.name} listens: ${r}.`); if (r === 'miss') gutter('They stop talking when somebody comes in.', dv); else if (r === 'hit') { t.untold += 2; t.heard += 2; say(`    Somebody says something they have carried a long way, and then the rest of it. ${t.untold} to give.`); } else say('    Weather, mostly.'); spill(dv); continue; }
    const [k, w] = Object.entries(WAYS).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0], r = test(p, w, dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${t.done}/${need}.`); if (missed(r)) gutter('Nearly.', dv); spill(dv);
    if (t.done >= stage * need / 3) {
      t.scenes++; const left = people.filter(z => !asked.has(z)), a = best(left, ASK1), b = best(left, ASK2);
      const second = flame === 'second' || (flame === 'mixed' && pool(...b) > pool(...a)), [q, v] = second ? b : a, r2 = test(q, v, Math.min(5, 3 + stage)); asked.add(q); t[second ? 'second' : 'first']++;
      say(`  ♣ Dawn. ${q.name} asks one question, ${second ? 'and says why, and the reason is nearly true' : 'and says why'}: ${r2}. ${second ? 'Second' : 'First'} bowl.`);
      if (r2 === 'miss') say('    They bring bread.'); else { t.answers++; say('    They answer it, exactly.'); if (r2 === 'partial') gutter('And ask one back.', dv); }
      spill(dv); rest(people); heard = false; stage++;
    }
  }
  gutter(`On the last night ${the('heart')} goes down to the box, and stands there.`, 5);
  t.plain = Number(Math.min(t.first, t.second) === 0);
  t.scenes++; const position = (t.plain ? 1 : -1) - Math.max(0, 3 - t.answers) - t.lower;
  say(`The Third Night. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${t.first} in the first bowl, ${t.second} in the second. ${t.plain ? 'They know what you are, and they deal with you plainly.' : 'They could not be kinder, and none of it is true.'}`);
  const asker = best(people, ASK1)[0], others = people.filter(p => p !== asker);
  const [p, w] = kind === 'spade' ? best(people, [WAYS.housings, WAYS.wood, WAYS.rite]) : kind === 'heart' ? best(others, [WAYS.sit, WAYS.comfort, WAYS.watch]) : kind === 'club' ? best(people, [WAYS.gate, WAYS.roof, WAYS.wood]) : best(people, [WAYS.epic, WAYS.scrolls, WAYS.rite]);
  const r = test(p, w, 4, Math.max(-3, position)), ok = r !== 'miss'; say(`  ${p.name}: ${r}.`);
  t.well = Number(ok); t.clean = Number(ok && t.plain && t.answers === 3 && !t.lower);
  say(`  ${{ spade: ['In the morning there are two flames, and nine coals, and nobody has moved the box.', 'In the morning there are two flames, and the box has been moved.'], heart: [`${cap('heart')} says who sent them, and is given water, then bread, then salt.`, `${cap('heart')} is gone before the bread.`], club: ['It comes up the road and finds the lamps lit.', 'It comes up the road and somebody has left the gate open.'], diamond: ['A keeper tells them how long the house has known.', 'A keeper asks, politely, how long they have known.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession; t.liars = Number(flame === 'second'); t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

/** Which flame suits them better: the one they'd do better with, over 300 watches of each. */
export const suits = (party, options = {}) => ['first', 'second'].map(flame => [flame, watches(party, { ...options, flame }, 300).clean]).sort((a, b) => b[1] - a[1])[0][0];

export function watches(party, given = {}, runs = 1000) {
  const options = (given.flame ?? 'read') === 'read' ? { ...given, flame: suits(party, given) } : given;
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(watch(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
