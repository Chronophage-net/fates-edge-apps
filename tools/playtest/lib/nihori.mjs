// A quarrel between two houses in Nihori, from one hand of four cards: three bells, one line with a marker
// on it, a storm that hasn't made up its mind, and the question of who calls the end.
//
//   Spade    where they're meeting        Heart    whose quarrel it is
//   Club     what somebody's doing about it    Diamond  what they know at the end, for next time
//
// Rules used
//   Nihori   the four card tables, and declaration, witnesses and proper closure
//   Compass  the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - a line of seven, with one house at each end. The marker is who's ahead. It starts `lead` from the
//     middle. Next to it is a count of forms broken. The storm is however far the marker is from the
//     middle, and the forms broken as well. At 0 it's gone, at 1 or 2 it's standing off, at 3 it's ashore
//     While it's ashore everything's 1 Position worse
//   - the bells keep their own time, so every scene marks 1. Each scene turns on one of three things,
//     drawn at random: the sword (Body + Melee, Body + Athletics or Spirit + Endurance), the word
//     (Presence + Performance, Presence + Sway or Presence + Insight) or the ground (Spirit + Lore, Wits +
//     Lore or Wits + Insight). They choose who goes, and nobody goes twice running. A Success mends a
//     broken form, or moves the marker 1 toward the middle. On a Miss a form is broken. For `beats` Story
//     Beats somebody says something, and the marker moves 1 away
//   - the Club returns at each third. A bell, and a contest. A different one of them each time stands for
//     the house that's behind, in whatever it names: Body + Melee, Body + Athletics, Wits + Ranged,
//     Presence + Performance, Spirit + Endurance or Wits + Lore, at DV 4/5/5. A Success moves the marker 2
//     toward the middle, and a Partial 1. A Miss moves it 1 away
//   - `rough`: instead, somebody does it without the form. The marker goes to the middle, and a form is
//     broken
//   - after any bell they can call the end. If they don't, there's the Club, and the marker moves
//     `meddle` away. `call`: `even` calls it once the storm is 0, `first` at the
//     first bell whatever's happening, `last` always waits for the third
//   - the ending is DV 5 after the first bell, 4 after the second and 3 after the third, because it has to
//     look as if they meant it. It's 1 Position worse for each point of storm
//   - `clean` is a good ending with the storm gone. `well` is a good ending with it still offshore
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { call: 'even', rough: false, lead: 2, beats: 2, meddle: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['a forge under a waterfall', 'a bamboo grove', 'the storm-shrine', 'some columns at low tide', 'a warm crater', 'the Shogun\'s castle', 'a harbor full of different flags', 'a red lake', 'a library in a cliff', 'a gate under the water', 'the lookout', 'a black rock', 'a city that isn\'t there today'],
  heart: ['a masterless sword', 'Shrine Maiden Hana', 'a captain with a hook', 'the storm-reader', 'a swordsmith', 'the Shogun\'s chamberlain', 'the Southern Serpent', 'the Northern Crane', 'a lord in a mask', 'a brewer', 'an emperor made of steam', 'something in a crater', 'the first one who drowned'],
  club: ['ash on the wind', 'a second challenge', 'pirates in the strait', 'a shadow with horns', 'a stolen charm', 'three lords in one room', 'a name nobody should say', 'a full moon', 'too much sake', 'an open gate', 'a man who won\'t speak', 'a hired sword', 'a red blade'],
  diamond: ['an iron token', 'a small bell', 'a bracelet', 'a bone charm', 'a warm shell', 'a chipped cup', 'a brass hook', 'a word', 'a wet scroll', 'a white shell', 'a flute', 'a coral key', 'a sword that chooses'],
};
export const FORMS = ['the sword', 'the word', 'the ground'];
export const WAYS = [
  { cut: ['body', 'melee'], sumo: ['body', 'athletics'], stand: ['spirit', 'endurance'] },
  { verse: ['presence', 'performance'], court: ['presence', 'sway'], tea: ['presence', 'insight'] },
  { rite: ['spirit', 'lore'], rules: ['wits', 'lore'], watch: ['wits', 'insight'] },
];
const TOLD = { cut: 'shows them the first cut, and stops it', sumo: 'bows to the wrestler with wet hair, lower than he expects', stand: 'kneels in the rain, and is seen to', verse: 'answers an insult in the same meter', court: 'finds a word both houses can say', tea: 'makes tea for the wrong house first, on purpose', rite: 'opens the ground properly', rules: 'knows the precedent, and which house it was', watch: 'sees who isn\'t casting a shadow, and offers them a seat' };
const STAND = [['body', 'melee'], ['body', 'athletics'], ['wits', 'ranged'], ['presence', 'performance'], ['spirit', 'endurance'], ['wits', 'lore']];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4), BELL = ['first', 'second', 'third'];

export function contest(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club);
  const t = { need, scenes: 0, done: 0, lead: o.lead, broken: 0, bells: 0, ashore: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, tier = new Set();
  let sb = 0;
  const storm = () => t.lead + t.broken, sky = () => (storm() === 0 ? 'The sky\'s clear.' : storm() < 3 ? `The storm's standing off: ${storm()}.` : `It's ashore: ${storm()}.`);
  const note = () => { if (storm() >= 3) t.ashore = 1; };
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue - (storm() >= 3 ? 1 : 0), dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const apart = () => { t.lead = Math.min(3, t.lead + 1); note(); };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; apart(); say(`    Somebody says something. ${sky()}`); } };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Challenge. ${cap('spade')}, and two houses, and ${the('heart')} in the middle of it. One side is ${o.lead} ahead, and there's ${the('club')} besides. There's a storm offshore. It isn't coming in, and it isn't going away.`);
  let stage = 1, last = -1, called = 0;
  while (!called) {
    const dv = 2 + stage, f = Math.floor(rnd() * 3); t.scenes++; t.done++;
    const [i, k, w] = people.flatMap((q, x) => (x === last ? [] : Object.entries(WAYS[f]).map(([y, z]) => [x, y, z, pool(q, z)]))).sort((a, b) => b[3] - a[3])[0], p = people[i], r = test(p, w, dv); last = i;
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') share[i]++;
    if (r === 'hit') { if (t.broken) t.broken--; else if (t.lead) t.lead--; } else if (r === 'miss') { t.broken++; note(); }
    say(`  It turns on ${FORMS[f]}. ${p.name} ${TOLD[k]}: ${r}. ${t.done}/${need}. ${sky()}`); spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; t.bells++;
      if (o.rough) { t.lead = 0; t.broken++; note(); say(`  ♣ The ${BELL[stage - 1]} bell. Somebody doesn't wait to be announced. It's settled in one cut. ${sky()}`); } else {
        const [q, v] = best(people.filter(x => !tier.has(x)), STAND), r2 = test(q, v, Math.min(5, 3 + stage)); tier.add(q);
        if (r2 === 'miss') apart(); else t.lead = Math.max(0, t.lead - (r2 === 'hit' ? 2 : 1));
        say(`  ♣ The ${BELL[stage - 1]} bell. ${q.name} stands for the house that's behind: ${r2}. ${sky()}`); spill();
      }
      rest(people);
      if (stage === 3 || o.call === 'first' || (o.call === 'even' && storm() === 0)) called = stage; else { stage++; for (let x = 0; x < o.meddle; x++) apart(); if (o.meddle) say(`    Then ${the('club')}. ${sky()}`); }
    }
  }
  t.scenes++; const at = storm(), dv = 6 - called;
  say(`The End, called at the ${BELL[called - 1]} bell. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${sky()}`);
  const [p, w] = best(people, kind === 'spade' ? [WAYS[2].rite, WAYS[0].stand, WAYS[2].rules] : kind === 'heart' ? [WAYS[1].tea, WAYS[1].court, WAYS[0].cut] : kind === 'club' ? [WAYS[2].watch, WAYS[0].sumo, WAYS[1].court] : [WAYS[2].rules, WAYS[1].verse, WAYS[2].watch]);
  const r = test(p, w, dv, Math.max(-3, at >= 3 ? 1 - at : -at)), ok = r !== 'miss'; say(`  ${p.name} calls it: ${r}.`);
  t.well = Number(ok && at < 3); t.clean = Number(ok && at === 0);
  say(`  ${{ spade: ['The ground is closed, and swept. By evening somebody\'s children are playing on it.', 'The ground is closed. There\'s a mark on it that doesn\'t come out.'], heart: [`${cap('heart')} puts it down, and bows, and it's returned at the same depth.`, `${cap('heart')} bows. It isn't returned.`], club: ['It happens after the end was called, so it doesn\'t count, and everybody knows it.', 'It happens while they\'re still arguing about whether the end was called.'], diamond: ['That evening the youngest fighters of both houses are out on the ground, trying what you did.', 'That evening the ground is empty, and both houses are sharpening something.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next one.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function contests(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(contest(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
