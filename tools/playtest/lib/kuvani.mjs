// Carrying the count among the Kuvani, from one hand of four cards: a book that has to be true, a lot of
// people who'd as soon not be in it, and six uses of the word "about".
//
//   Spade    where the round ends        Heart    who's hardest to write down
//   Club     who else would like to find people    Diamond  what they know at the end, for next time
//
// Rules used
//   Kuvani   the four card tables, and a story for a fresh horse
//   Compass  the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - six abouts to start. Scenes are camps and farms. Each wants one of four things first, drawn at random:
//     a horse seen to (Body + Athletics, Wits + Craft or Spirit + Insight), a story (Presence + Performance,
//     Spirit + Lore or Presence + Insight), a day's work (Body + Endurance, Body + Craft or Wits + Craft) or
//     to be let alone (Wits + Insight, Wits + Stealth or Spirit + Endurance). They choose who goes, and
//     nobody goes twice running. DV 3/4/5
//   - a Success marks 1, and they're happy with what's written. A Partial marks 1, and they're written down
//     exactly, which leaves them easy to find. A Miss marks nothing, and somebody's easy to find because
//     people are talking. `beats` Story Beats is one more easy to find
//   - an about makes one household hard to find again, and can be written in any time before the Club gets
//     there. `write` says how many they'll use. `cover` uses whatever's needed. `save` stops at three.
//     `exact` never uses one. `skip` leaves people out instead of writing them down on a Partial
//   - the Club returns at each third, for whoever's easiest to find: Body + Athletics, Wits + Stealth or
//     Spirit + Endurance, a different one of them each time, at DV 4/5/5, and 1 Position worse for each
//     household easy to find. On anything but a Success one of those is lost. On a Miss with nobody easy to
//     find, somebody is now
//   - the ending is DV 3, or `hard` with more than `vague` abouts in the book, and then a Partial means the
//     clerk wants one of them made exact, and that household's lost too. 1 Position worse for each household
//     left out
//   - `clean` is a good ending with nobody lost and nobody left out. `well` is a good ending
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { write: 'cover', abouts: 6, beats: 3, vague: 3, hard: 5, perSession: 5, log: null };
export const NAMES = {
  spade: ['a remount station', 'a circle of saddles', 'a kurgan with a three-legged horse', 'grass taller than a rider', 'a salt pan', 'a felt village', 'a horse cemetery', 'a log over a ravine', 'a stone with notches in it', 'a corral made of swords', 'a blue cairn', 'a tent inside a tent', 'the edge of the grass'],
  heart: ['a remount master', 'a wind-singer', 'Temur and his dogs', 'Seljuk, with his string', 'the grass reader', 'a horse thief', 'an elder with a bone pipe', 'the Khagan\'s shadow', 'a child who talks to horses', 'somebody looking for his herd', 'a rock with a crack in it', 'the last Khagan', 'a very old horse'],
  club: ['a cough in the horses', 'a grass fire', 'a stampede', 'a cut string', 'mud', 'a singer who\'s stopped', 'a bad well', 'an empty village', 'a demand for a story', 'a bleeding fence', 'a fallen stone', 'riders on the salt', 'grass where there wasn\'t any'],
  diamond: ['a horse\'s tooth', 'a sheepskin', 'a bone flute', 'a borrowed string', 'a ring of felt', 'a flat stone', 'one nail', 'a blue chip', 'a whistle', 'a wet bridle', 'a tent pole', 'a saddle with no stirrups', 'a stone like a tooth'],
};
export const WANTS = ['a horse seen to', 'a story', 'a day\'s work', 'to be let alone'];
export const WAYS = [
  { ride: ['body', 'athletics'], hoof: ['wits', 'craft'], calm: ['spirit', 'insight'] },
  { song: ['presence', 'performance'], old: ['spirit', 'lore'], hear: ['presence', 'insight'] },
  { bricks: ['body', 'endurance'], cart: ['body', 'craft'], mill: ['wits', 'craft'] },
  { look: ['wits', 'insight'], quiet: ['wits', 'stealth'], wait: ['spirit', 'endurance'] },
];
const TOLD = { ride: 'takes the sour one out and brings it back sweeter', hoof: 'finds the stone in the hoof', calm: 'stands by its head until it stops shaking', song: 'tells one the horse hasn\'t heard', old: 'knows the end of a story they\'d lost', hear: 'gets told one instead, and it\'s long', bricks: 'carries bricks until dark', cart: 'has the cart off its axle and on again', mill: 'puts the mill right', look: 'counts the bowls, and doesn\'t say so', quiet: 'counts from the ridge, and leaves a rope outside', wait: 'sits by the road until somebody comes out' };
const STAND = [['body', 'athletics'], ['wits', 'stealth'], ['spirit', 'endurance']];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function census(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club);
  const t = { need, scenes: 0, done: 0, abouts: o.abouts, found: 0, lost: 0, out: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, stood = new Set();
  let sb = 0;
  const book = () => `Abouts: ${t.abouts}. Easy to find: ${t.found}.`;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; t.found++; say(`    Somebody reads over a shoulder. ${book()}`); } };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Book. A factor hands it over, with a pen. It'll finish at ${the('spade')}, and ${the('heart')} will be the hard one. There's ${the('club')} on the way. The clerk will stand for ${o.abouts} abouts. He's counted.`);
  let stage = 1, last = -1;
  while (stage <= 3 && t.scenes < 90) {
    const dv = 2 + stage, f = Math.floor(rnd() * WANTS.length); t.scenes++;
    const [i, k, w] = people.flatMap((q, x) => (x === last ? [] : Object.entries(WAYS[f]).map(([y, z]) => [x, y, z, pool(q, z)]))).sort((a, b) => b[3] - a[3])[0], p = people[i], r = test(p, w, dv); last = i;
    ways[k] = (ways[k] || 0) + 1; tries[i]++; let wrote = 'They aren\'t in, and now everybody\'s talking about it.';
    if (r === 'miss') t.found++; else {
      t.done++; share[i]++; wrote = 'Written down, and content.';
      if (r === 'partial') {
        if (o.write === 'skip') { t.out++; wrote = 'Left out.'; } else { t.found++; wrote = 'Written down, to the last child.'; }
      }
    }
    say(`  They want ${WANTS[f]}. ${p.name} ${TOLD[k]}: ${r}. ${wrote} ${t.done}/${need}. ${book()}`); spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; let c = 0; const floor = { cover: 0, save: o.abouts - o.vague, exact: 99, skip: 0 }[o.write];
      while (t.found && t.abouts > floor) { t.found--; t.abouts--; c++; }
      if (c) say(`  They go back over the page, and write "about" ${c === 1 ? 'once' : `${c} times`}. ${book()}`);
      const free = people.filter(x => !stood.has(x)), [q, v] = best(free, STAND), r2 = test(q, v, Math.min(5, 3 + stage), -Math.min(3, t.found)); stood.add(q);
      let what = 'It goes by.';
      if (r2 !== 'hit' && t.found) { t.found--; t.lost++; what = 'There\'s a household gone, and it was in the book.'; }
      else if (r2 === 'miss') { t.found++; what = 'It goes by, but it knows where to look.'; }
      say(`  ♣ ${cap('club')}. ${q.name} is there first: ${r2}. ${what} ${book()}`); spill();
      rest(people); stage++;
    }
  }
  t.scenes++; say(`The Reading. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${book()}`);
  const [p, w] = best(people, kind === 'spade' ? [WAYS[1].song, WAYS[3].wait] : kind === 'heart' ? [WAYS[1].hear, WAYS[1].old] : kind === 'club' ? [WAYS[3].look, WAYS[3].quiet, WAYS[0].ride] : [WAYS[2].mill, WAYS[3].look, ['wits', 'lore']]);
  const used = o.abouts - t.abouts, r = test(p, w, used > o.vague ? o.hard : 3, -Math.min(3, t.out)), ok = r !== 'miss'; say(`  ${p.name} reads it out: ${r}.`);
  if (r === 'partial' && used > o.vague) { t.lost++; say('    The clerk would like one of those made exact. They have to choose which.'); }
  t.well = Number(ok); t.clean = Number(ok && !t.lost && !t.out);
  say(`  ${{ spade: ['It\'s read out under the open sky, and everybody in it is there to hear.', 'It\'s read out under the open sky. There\'s a gap in the crowd.'], heart: [`${cap('heart')} names a valley, and which side of the river, and it's written down word for word.`, `${cap('heart')} names a valley. It isn't the one in the book.`], club: ['By the time it gets there everybody\'s two valleys over. They\'d been meaning to go.', 'It gets there, and it has the page with it.'], diamond: ['The clerk adds it up twice, and signs. It\'s quite true. It\'ll be four years out of date.', 'The clerk adds it up twice, and asks a question.'] }[kind][ok ? 0 : 1]}`);
  say(`  You have ${the('diamond')}. That's the next one.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function censuses(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(census(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
