// The Weaving in the Crimson Valley, from one hand of four cards: a whole bridge between dusk and dawn, as much
// help as they care to ask for, and all of it to be put back at exactly its weight.
//
//   Spade    where the bridge is going        Heart    who the last strand is for
//   Club     what happens in the night        Diamond  what they know at the end, for next time
//
// Rules used
//   Lethai-ar  the four card tables, and getting back what you put in, exactly
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - the timer is strands. There are half as many hours as strands, and `spare` more. Each scene is an hour,
//     and it's a strand or it's putting something back. Nobody leads two hours running
//   - a strand turns on one of three things, drawn at random: the silk (Wits + Craft, Body + Athletics or Spirit
//     + Endurance), the song (Presence + Performance, Wits + Insight or Body + Endurance) or the promise (Spirit
//     + Lore, Presence + Insight or Wits + Lore). DV 3/4/5
//   - before they roll they say how many people they'd like to help, from 0 to 3. Each is a stone. The second
//     and third make it 1 DV harder each. A Success is a strand, and one more for each helper. A Partial is one
//     strand, and somebody puts it right behind them: a stone. A Miss isn't one
//   - for `beats` Story Beats somebody's kind to them. That's a stone
//   - putting back: Body + Endurance, Presence + Performance, Wits + Craft or Spirit + Insight, at DV 3. A Success
//     takes off up to 3 stones. A Partial takes off up to 2. On a Miss they overdo it, and somebody has to bring
//     something back: 1 more
//   - the Club returns at each third: Body + Athletics, Wits + Craft, Spirit + Endurance or Presence + Command, a
//     different one of them each time, at DV 4/5/5, and 1 Position worse for each 3 stones. On a Partial somebody
//     catches them: a stone. On a Miss a strand goes
//   - `ask` is the help they ask for: a number, or `fit` for two when they're sure of themselves, and otherwise
//     one. `back` is how many stones they'll carry before they stop to put some back, when there's time. At 9
//     they leave it all until the bridge is up
//   - dawn is DV 4, and 1 Position worse for each stone left
//   - `clean` is the bridge up, a good ending, and nothing left over. `well` is one or two left over, at most
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { ask: 'fit', back: 3, spare: 5, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the central span', 'under the mark-cutter\'s cave', 'the riverside root', 'beside a broken bridge', 'the first ancestor\'s stone', 'below the watchtower', 'over the waterfall', 'the clear ford', 'the cord-house', 'the trader\'s end of the valley', 'where a bridge is only there at dawn', 'the split boulder', 'where the first one was'],
  heart: ['a silk-warden', 'a mark-cutter', 'a keeper with seven fingers', 'an elder who\'s forgotten her name', 'a trader who doesn\'t blink', 'somebody with no marks', 'a youth with undyed silk', 'somebody who never got across', 'a honey trader', 'a stone-singer', 'a voice at midnight', 'a child who never asks twice', 'a warden who cut her own'],
  club: ['a cut rope', 'a warden with a question', 'a fall', 'surveyors with a seal', 'spice merchants who aren\'t', 'a mark that\'s started to glow', 'something on the silk', 'a name nobody can remember', 'an offer from under the falls', 'the river, up', 'two wardens who disagree', 'another bridge', 'a free crossing'],
  diamond: ['a red cord', 'a mask with no eyes', 'a bit of root', 'a needle', 'a whistle', 'a knot with a name in it', 'a bolt of silk', 'a net', 'a pot of ochre', 'one strand', 'some water', 'a blessing', 'a coil'],
};
export const TURNS = ['the silk', 'the song', 'the promise'];
export const WAYS = [
  { bind: ['wits', 'craft'], climb: ['body', 'athletics'], hang: ['spirit', 'endurance'] },
  { lead: ['presence', 'performance'], match: ['wits', 'insight'], pull: ['body', 'endurance'] },
  { witness: ['spirit', 'lore'], ask: ['presence', 'insight'], recall: ['wits', 'lore'] },
];
const BACK = { carry: ['body', 'endurance'], sing: ['presence', 'performance'], mend: ['wits', 'craft'], sit: ['spirit', 'insight'] };
const STAND = [['body', 'athletics'], ['wits', 'craft'], ['spirit', 'endurance'], ['presence', 'command']];
const TOLD = { bind: 'ties it, and ties it again', climb: 'takes the line out over the drop', hang: 'holds the far end until it\'s fast', lead: 'gives the count', match: 'watches their hands instead of the song', pull: 'pulls when they pull', witness: 'names who\'s watching', ask: 'asks somebody what they\'d promise', recall: 'has the words right', carry: 'carries water up', sing: 'takes a turn at the singing', mend: 'mends a basket with plain thread', sit: 'sits with somebody\'s grandfather' };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4), num = n => `${n} stone${n === 1 ? '' : 's'}`;

export function weaving(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), hours = need / 2 + o.spare;
  const t = { need, scenes: 0, done: 0, hour: 0, stones: 0, most: 0, asked: 0, backs: 0, up: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, stood = new Set();
  let sb = 0, last = -1, stage = 1;
  const state = () => `${t.done}/${need} strands, ${num(t.stones)}.`, add = x => { t.stones += x; t.most = Math.max(t.most, t.stones); };
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; add(1); say(`    Somebody's brought them a cup of something. ${state()}`); } };
  const lead = how => { const [k, w, p] = Object.entries(how).map(([a, b]) => [a, b, best(people.filter((q, x) => x !== last), [b])[0]]).sort((a, b) => pool(b[2], b[1]) - pool(a[2], a[1]))[0]; last = people.indexOf(p); ways[k] = (ways[k] || 0) + 1; tries[last]++; return [k, w, p]; };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} strands. ♦ ${the('diamond')}.`);
  t.scenes++; say(`Dusk. There's to be a bridge by morning: ${the('spade')}. The last strand's for ${the('heart')}. There's ${the('club')}. ${hours} hours.`);
  while (t.hour < hours && (t.done < need || t.stones)) {
    t.hour++; t.scenes++;
    const left = need - t.done, spare = hours - t.hour + 1 - Math.ceil(left / 2);
    if (t.done >= need || (t.stones >= o.back && spare > 0)) {
      const [k, w, p] = lead(BACK), r = test(p, w, 3); t.backs++; if (r !== 'miss') share[last]++;
      if (r === 'miss') add(1); else t.stones = Math.max(0, t.stones - (r === 'hit' ? 3 : 2));
      say(`  ${p.name} ${TOLD[k]}: ${r}.${r === 'miss' ? ' It\'s too much, and somebody has to bring something back.' : ''} ${state()}`);
    } else {
      const dv = 2 + stage, f = Math.floor(rnd() * 3), [k, w, p] = lead(WAYS[f]), chance = pool(p, w) - dv, want = o.ask === 'fit' ? (chance >= 3 ? 2 : 1) : o.ask, help = Math.max(0, Math.min(want, left - 1)), r = test(p, w, dv + Math.max(0, help - 1));
      t.asked += help; add(help); if (r !== 'miss') { t.done += r === 'hit' ? 1 + help : 1; share[last]++; } if (r === 'partial') add(1);
      say(`  It turns on ${TURNS[f]}. ${p.name} ${TOLD[k]}${help ? `, with ${help} to help` : ''}: ${r}. ${state()}`);
    }
    spill();
    if (stage <= 3 && t.done >= stage * need / 3) {
      t.scenes++; const [q, v] = best(people.filter(x => !stood.has(x)), STAND), z = test(q, v, Math.min(5, 3 + stage), -Math.min(3, Math.floor(t.stones / 3))); stood.add(q);
      if (z === 'partial') add(1); else if (z === 'miss') t.done--;
      say(`  ♣ ${cap('club')}. ${q.name} is nearest: ${z}. ${state()}`); spill(); rest(people); stage++;
    }
  }
  t.scenes++; t.up = Number(t.done >= need); say(`Dawn. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${state()}`);
  if (t.up) {
    const [p, w] = best(people, kind === 'spade' ? [WAYS[0].climb, WAYS[0].hang] : kind === 'heart' ? [WAYS[2].ask, WAYS[2].witness] : kind === 'club' ? [WAYS[1].match, WAYS[0].bind] : [WAYS[2].recall, WAYS[1].lead]);
    const r = test(p, w, 4, -Math.min(3, t.stones)), ok = r !== 'miss'; say(`  ${p.name} goes across first: ${r}.`);
    t.well = Number(ok && t.stones < 3); t.clean = Number(ok && !t.stones);
  } else say('  It doesn\'t reach.');
  say(`  You have ${the('diamond')}. That's the next one.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function weavings(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(weaving(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
