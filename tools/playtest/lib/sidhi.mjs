// A Sidhi boat bringing somebody home, from one hand of four cards: six useful things aboard, three
// landings with people waiting, and a cutter that's paid by the head.
//
//   Spade    where they're bound          Heart    who they went to fetch
//   Club     what makes it urgent         Diamond  what they know at the end, for next time
//
// Rules used
//   Sidhi      the four card tables, the green lights, the list, and names given the Sidhi way
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - there are six places in the boat, besides the crew's and one for the Heart. Each starts with
//     something useful in it. A place holds a thing or a person
//   - the cutter starts `lengths` back. Scenes are taken in turn, each character's own best way. A Success
//     or a Partial marks 1. A quiet Success, anything but talk, song or blades, drops it back 1
//   - on a Partial or a Miss, or for 3 Story Beats, the cutter sees something. They use up a thing, and
//     that place is empty, or it comes up 1. They only use a thing once it's 3 back or nearer
//   - the Club returns at each third. It's a landing under a green light, with two people waiting, and a
//     different one of the crew each time gets them aboard at DV 4/5/5: Presence + Insight, Presence +
//     Sway, Wits + Stealth, Body + Athletics or Spirit + Insight. On a Success they're both aboard, if
//     there's room. On a Partial they are, and the cutter sees something. On a Miss there's time for one,
//     and the cutter sees something
//   - `room`: `make` puts a thing ashore whenever somebody needs its place. `keep` only takes people into
//     places already empty. `bare` leaves everything on the first beach
//   - somebody left behind has had their name written down
//   - the ending is DV 4, 1 Position better if the cutter is as far back as it started, or 1 worse for
//     each length it has gained
//   - `clean` is everybody who asked, home, and the cutter no nearer, so the lights can be used again
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const THINGS = ['the spare sail', 'the second water cask', 'the pepper, for show', 'the good anchor', 'the bread', 'everybody\'s baggage'];
export const DEFAULTS = { room: 'make', lengths: 3, beats: 3, waiting: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the great lighthouse', 'a shore with a list', 'the citadel gate', 'the lamp-makers\' lane', 'the archive steps', 'the green bazaar', 'a house with no windows', 'the olive groves', 'the chapel on the shore', 'the white ships\' dock', 'the bell tower', 'a sealed well', 'a door people talk about'],
  heart: ['the keeper\'s cousin', 'a lamp-maker\'s sister', 'a clerk who copied a treaty', 'a girl who was sent home once', 'a marine\'s daughter', 'a woman who says she sells spice', 'an olive-picker', 'a merchant\'s grandmother', 'somebody whose lamp is already lit', 'a man with a book', 'a freedman without his seal', 'a mother', 'somebody nobody reported missing'],
  club: ['a lamp going out', 'a name on a tablet', 'a ship that says it sells cloth', 'a shoe on the tide line', 'a bargain somebody regrets', 'a name on the wrong list', 'an empty market', 'a word from a quiet child', 'a closed harbour', 'a door standing open', 'a bell', 'a frightened crowd', 'a storm behind them'],
  diamond: ['a lamp', 'a token with a name on it', 'a key', 'a writ of passage', 'a direction', 'a small bottle', 'a piece of brass', 'an oath', 'a page of the list', 'a key nobody made', 'a slaver\'s ledger', 'a chart', 'a line that was blank'],
};
export const WAYS = { dark: ['wits', 'stealth'], stars: ['wits', 'lore'], rig: ['wits', 'craft'], row: ['body', 'athletics'], bail: ['body', 'endurance'], hail: ['presence', 'sway'], papers: ['presence', 'deception'], sing: ['presence', 'performance'], calm: ['spirit', 'insight'], hold: ['spirit', 'endurance'], watch: ['wits', 'insight'], line: ['wits', 'ranged'], board: ['body', 'melee'], mist: ['wits', 'arcana'] };
const TOLD = { dark: 'takes them along the rocks, where the water\'s black', stars: 'finds the next light by where it isn\'t', rig: 'wets the blocks, so nothing squeaks', row: 'rows', bail: 'bails', hail: 'talks to a fishing boat, about fish', papers: 'has papers, and they\'re nearly right', sing: 'hums, and the children stop asking', calm: 'sits with whoever\'s shaking', hold: 'keeps the tiller all night', watch: 'counts the lamps astern', line: 'puts a line over a rock, first try', board: 'cuts them loose from a grapnel', mist: 'asks for a little mist' };
const LOUD = new Set(['hail', 'papers', 'sing', 'board']);
const NEEDS = { mist: 'Spellcraft' };
const BEACH = [['presence', 'insight'], ['presence', 'sway'], ['wits', 'stealth'], ['body', 'athletics'], ['spirit', 'insight']];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4), LIGHT = ['first', 'second', 'third'];

export function homeward(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), things = o.room === 'bare' ? [] : [...THINGS];
  const t = { need, scenes: 0, done: 0, seen: 0, used: 0, ashore: o.room === 'bare' ? THINGS.length : 0, gap: o.lengths, aboard: 0, left: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, tier = new Set();
  let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const seen = () => {
    t.seen++;
    if (t.gap <= o.lengths && things.length) { t.used++; say(`    The cutter sees something. They use ${things.shift()}, and there's a place empty.`); return; }
    t.gap = Math.max(0, t.gap - 1); say(`    The cutter sees something, and comes up: ${t.gap}.`);
  };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; seen(); } };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Beach. They've come for ${the('heart')}, and the way home is ${the('spade')}. This is about ${the('club')}. There are six places in the boat, and ${things.length ? `every one has something useful in it: ${things.join(', ')}` : 'they\'ve left everything on the sand'}.`);
  let stage = 1, go = 0;
  while (stage <= 3 && go < 90) {
    const i = go++ % people.length, p = people[i], dv = 2 + stage; t.scenes++;
    const [k, w] = Object.entries(WAYS).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0], r = test(p, w, dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${t.done}/${need}.`); if (r === 'hit' && !LOUD.has(k)) { t.gap++; say(`    The cutter drops back: ${t.gap}.`); } if (r !== 'hit') seen(); spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; const left = people.filter(q => !tier.has(q)), [q, v] = best(left, BEACH), r2 = test(q, v, Math.min(5, 3 + stage)); tier.add(q);
      say(`  ♣ The ${LIGHT[stage - 1]} light. ${o.waiting} people on the beach. ${q.name} gets them aboard: ${r2}.`);
      const come = r2 === 'miss' ? 1 : o.waiting; let on = 0; if (r2 !== 'hit') seen();
      while (on < come) {
        if (THINGS.length - things.length - t.aboard <= 0) { if (o.room !== 'make' || !things.length) break; const x = things.pop(); t.ashore++; say(`    They leave ${x} on the beach.`); }
        t.aboard++; on++;
      }
      t.left += o.waiting - on; say(`    ${on ? `${on} aboard, and they give their names, and their mothers', and the town` : 'Nobody comes aboard'}.${on < o.waiting ? ` ${o.waiting - on} left. Somebody writes the name down.` : ''}`);
      spill(); rest(people); stage++;
    }
  }
  t.scenes++; const position = t.gap >= o.lengths ? 1 : t.gap - o.lengths;
  say(`The Last Light. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${t.aboard} aboard, the cutter ${t.gap} back.`);
  const [p, w] = best(people, kind === 'spade' ? [WAYS.dark, WAYS.stars, WAYS.row] : kind === 'heart' ? [WAYS.calm, WAYS.hail, WAYS.row] : kind === 'club' ? [WAYS.row, WAYS.papers, WAYS.hold] : [WAYS.stars, WAYS.watch, WAYS.hail]);
  const r = test(p, w, 4, position); say(`  ${p.name} brings them in: ${r}.`);
  t.well = Number(r !== 'miss'); t.clean = Number(t.well && !t.left && t.gap >= o.lengths);
  say(`  ${{ spade: ['The keel touches, and somebody asks if this is it, and it is.', 'It\'s the wrong beach. Everybody gets ashore, and it\'s a long walk.'], heart: [`They give ${the('heart')} the lamp that was lit for them, still burning, to take home.`, `${cap('heart')} walks up the beach without looking back. The boat is gone, and the cutter has seen their faces.`], club: ['The cutter turns for home. There\'s nothing on the water worth stopping for.', 'The cutter has the boat. It doesn\'t have anybody in it.'], diamond: ['Somebody in the boat knew one of the names. The keeper gets the book.', 'Somebody in the boat knew one of the names, and in the hurry nobody asks.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next one.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function homewards(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(homeward(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
