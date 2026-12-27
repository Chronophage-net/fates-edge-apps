// An Aelaerem visit from one hand of four cards: supper, three days of being useful, and the hill.
//
//   Spade    where the hill is            Heart    who asks you to supper
//   Club     what comes each evening      Diamond  what they come away with, for next time
//
// Rules used
//   Worldbook, Aelaerem   the four tables, the Club sizing the main timer; Hollow Attention [8], butter
//                         at a cup-mark to clear 1, and a story, a memory or a name when it fills
//   Region data           anticipatory mourning: do something notable, and they start to miss you
//   Compass               the Club at DV 3, 4 and 5, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - scenes are taken in turn, quietly or in the open. Quiet work marks 1. Work in the open marks 2
//     on a Success, and that character is Missed. Steel, spells and songs are always in the open.
//     Asking people outright is 1 DV harder, since nobody answers
//   - `loud`: 'need' works in the open when it's 2 dice better, 'always' whenever it can, 'never' not
//   - someone who isn't Missed has to answer the evening. If everyone is, it's 1 DV harder
//   - going quiet: before the hill, each Missed character gives the credit away, for 1 segment
//   - the hill is 1 Position worse if anyone is Missed, 2 if half of them are, and 1 if the Hollow
//     has filled
//   - a Partial, a Miss and 2 Story Beats each mark Hollow Attention. Butter clears 1, once a day
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { ask: true, loud: 'need', quieten: true, butter: true, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the Willow Ford', 'the Cider-Press Barn', 'the Chalk Sheep-Downs', 'the Millpond Under Alders', 'the Bluebell Wood Path', 'Hedge-Tunnel Lane', 'the Cup-Mark Stone', 'the Barrow-by-the-Beech', 'the Market Green', 'Dovecote Hill', "Mother's Orchard", 'the Moot Oak', 'the Hollow Field'],
  heart: ['a hedge-witch midwife', 'the miller', 'the orchard reeve', 'the beekeeper', 'a shepherd', 'the lantern-warden', "the mummers' captain", 'a traveling tinker', 'the bailiff of the Moot Oak', 'the wold-wardens', 'the Apple-Matron', 'the Thresher-King', 'the Pale Shepherd'],
  club: ['an unseasonal fog', 'a scarecrow that turns', 'a soured wassail', 'a black sow in the orchard', 'a swarm at dusk', 'an old song the children have taken up', 'lanterns burning blue', 'a mumming out of season', 'mist in the chalk maze', 'a bell that rings too long', 'a harvest tithe', 'sap on the Moot Oak', 'an open barrow'],
  diamond: ['a guest-loaf and salt', 'a cider-mark', 'a hedge-pass ribbon', 'a share of the bee-queen', "a shepherd's whistle", 'a lantern-writ', "a mummers' license", 'orchard right', 'a mill token', "the Apple-Matron's blessing", 'a private moot under the Oak', "the Thresher-King's guard", "the Pale Shepherd's silence"],
};
export const WAYS = { mend: ['wits', 'craft'], sit: ['presence', 'insight'], notice: ['wits', 'insight'], chores: ['body', 'endurance'], thread: ['spirit', 'lore'], slip: ['wits', 'stealth'], ask: ['presence', 'sway'], feat: ['body', 'athletics'], steel: ['body', 'melee'], shot: ['wits', 'ranged'], spell: ['wits', 'arcana'], song: ['presence', 'performance'] };
const TOLD = { mend: 'mends something nobody had mentioned', sit: 'sits up with someone', notice: 'watches the geese', chores: 'lays hedge until dark', thread: 'ties a thread and says nothing', slip: 'looks in the barn', ask: 'asks at every door', feat: 'pulls a cart out of the ford, with half the lane watching', steel: 'drives something off the green', shot: 'brings down whatever it was on the hill', spell: 'lights every lantern at once', song: 'sings at the green' };
const LOUD = new Set(['feat', 'steel', 'shot', 'spell', 'song']), NEEDS = { spell: 'Spellcraft' };
const { mend, sit, notice, chores, thread, slip, ask, song } = WAYS;
const steady = ['spirit', 'endurance'];
const THREAT = [[notice, chores], [slip, thread], [steady, sit], [sit, thread], [notice, mend], [steady, sit], [song, thread], [steady, mend], [notice, thread], [steady, thread], [chores, song], [ask, sit], [steady, chores]];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function visit(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.hand || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), missed = new Set();
  const t = { need, scenes: 0, done: 0, open: 0, quiet: 0, missed: 0, goneQuiet: 0, hollow: 0, walks: 0, butter: 0, chair: 0, clean: 0, well: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {};
  let sb = 0, hushed = false;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const cover = parallelJobs('aelaerem', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const hollow = () => {
    t.hollow++; if (t.hollow < 8) return;
    t.hollow = 4; t.walks++; say('    Hollow Attention fills. Something at the edge of the lamplight asks for a story, and gets one.');
  };
  const miss = p => { if (missed.has(p)) return; missed.add(p); t.missed++; say(`    ${p.name} is Missed. Someone says how good ${p.name} was with the geese. Was.`); };
  const quieten = () => {
    if (!o.quieten || !missed.size) return;
    for (const p of missed) { t.goneQuiet++; t.done--; say(`  ${p.name} lets it be known that somebody else did all that. ${t.done}/${need}.`); }
    missed.clear(); hushed = true;
  };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}. ♦ ${the('diamond')}.`);
  t.scenes++; say(`Supper. ${cap('heart')} has you in out of the rain. The cake is very good. Nobody talks about ${the('spade')}.`);
  if (o.ask) { hollow(); say('  You ask about it, and everyone is kind about that too.'); }
  let turn = 0, day = 1; say('Day 1.');
  while (day <= 3 && turn < 60) {
    const i = turn++ % people.length, p = people[i], dv = 2 + day; t.scenes++;
    const can = Object.entries(WAYS).filter(([k]) => !NEEDS[k] || p.talents.has(NEEDS[k]));
    const top = list => list.sort((x, y) => pool(p, y[1]) - (y[0] === 'ask' ? 2 : 0) - pool(p, x[1]) + (x[0] === 'ask' ? 2 : 0))[0];
    const hush = top(can.filter(([k]) => !LOUD.has(k))), any = top(can);
    const loud = !hushed && (o.loud === 'always' || (o.loud === 'need' && pool(p, any[1]) >= pool(p, hush[1]) + 2));
    const [way, w] = loud ? any : hush, r = test(p, w, dv + (way === 'ask' ? 1 : 0)), got = r === 'miss' ? 0 : loud && r === 'hit' ? 2 : 1;
    ways[way] = (ways[way] || 0) + 1; tries[i]++; if (got) share[i]++; t.done += got; t[loud ? 'open' : 'quiet']++;
    say(`  ${p.name} ${TOLD[way]}${loud && !LOUD.has(way) ? ', and everyone hears about it' : ''}: ${r}. ${Math.min(need, t.done)}/${need}.`);
    if (loud && got) miss(p); if (r !== 'hit') hollow();
    if (sb >= o.beats) { sb -= o.beats; hollow(); say(`    2 Story Beats: a child points at an empty chair. Hollow Attention ${t.hollow}/8.`); }
    if (t.done >= need) quieten();
    while (day <= 3 && t.done >= day * need / 3) {
      const known = people.filter(x => !missed.has(x)), d = 2 + day + Number(!known.length), [q, v] = best(known.length ? known : people, THREAT[hand.club]), c = test(q, v, d, cover(day, q)); t.scenes++;
      say(`  Evening. ♣ ${cap('club')}, ${['a long way off', 'at the end of the lane', 'at the door'][day - 1]} (DV ${d}). ${q.name}: ${c}.`);
      if (c !== 'hit' && !cover.use(day, 'The household bars the door before the hill hears')) hollow(); if (c === 'miss') { hollow(); q.fatigue = Math.min(4, q.fatigue + 1); }
      if (day === 2) { t.scenes++; say('  A door opens, and everyone inside is kind, and there is cake. They tell you who is going up the hill this year. You have eaten with them.'); }
      if (o.butter && t.hollow > 0) { t.butter++; t.hollow--; }
      day++; rest(people); if (day <= 3) say(`Day ${day}. Butter at the cup-mark. Hollow Attention ${t.hollow}/8.`);
    }
  }
  t.scenes++; t.chair = missed.size; const position = -Number(t.chair > 0) - Number(t.chair * 2 >= people.length) - Number(t.walks > 0);
  say(`The Hill. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}.${t.chair ? ` ${t.chair} of you ${t.chair > 1 ? 'have' : 'has'} already been let go of.` : ''}`);
  const how = { spade: [steady, chores], heart: [sit, ['spirit', 'insight']], club: [thread, ask], diamond: [song, ['presence', 'lore']] }[kind];
  const [p, w] = best(people, how), r = test(p, w, 4, position); t.well = Number(r !== 'miss'); t.clean = Number(r === 'hit'); say(`  ${p.name}: ${r}.`);
  say(`  ${{ spade: ['As many come down as went up.', 'One fewer comes down than went up.'], heart: ['They come home, sit at their own table, and pour their own cup.', 'They thank you, and go up anyway.'], club: ['The rite is done, and nobody was needed for it.', 'The rite is done the way it always was.'], diamond: ['The hill is given a story, and it is enough.', 'The hill listens politely, and goes on waiting.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. In the morning they pack you a lunch. That's the next story.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function visits(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(visit(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
