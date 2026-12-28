// A Valewood visit from one hand of four cards: over the threshold as guests, a path on which the
// forest asks three times, and the way out.
//
//   Spade    where the thing you want is  Heart    who keeps it
//   Club     how the forest asks          Diamond  what they come away with, for next time
//
// Rules used
//   Valewood   the four card tables, "what was taken, and what will be returned?", "truth, song, or
//              memory you'd miss", and never eating what you're offered
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//   The suite  cutting through is a whole fight
//
// Our own calls, where the books leave it to the table
//   - six leaves on the table, four of them green. A Success or a Partial marks 1. A Miss and 2 Story
//     Beats turn a leaf brown
//   - `path`: 'take' does it the quick way, and a leaf turns brown. A Success marks 2. 'ask' marks 1,
//     and on a Partial the forest wants something for it, which is a leaf. 'read' takes while four or
//     more are green, and otherwise asks
//   - somebody the forest can talk to (a summoner, a witch, or anyone with a Familiar) turns a leaf
//     green on a Success at asking, and doesn't lose one on a Partial. If they take, it's two leaves
//   - every time all of them have had a turn, a leaf turns brown, because lingering is taking too
//   - with two green or fewer, somebody spends a scene giving back: Wits + Craft, Spirit + Insight,
//     Presence + Performance or Body + Endurance at DV 2. A Success turns two green, a Partial one
//   - each return of the Club, the forest asks. `answer`: 'pay' gives a truth, a song or a memory
//     they'd miss, once each: a leaf turns green and there's no roll. 'speak' answers it: Spirit +
//     Lore, Presence + Performance or Presence + Sway at DV 3/4/5, 1 easier with four green, 1 harder
//     with one or none (5 at most). A Partial costs a leaf, a Miss a leaf and 1 off the timer.
//     Nobody answers twice while there's somebody who hasn't. 'cut'
//     fights through: a win marks 1 and turns two brown, a loss turns two brown and takes 2 off the
//     timer. 'read' pays once, when nobody left has a pool of the DV + 3, and speaks otherwise
//   - after the second time somebody offers supper. `supper`: eaten with this many green or fewer. All
//     six turn green, and one of them will be back in a year and a day
//   - before they go, one scene of giving back if it's needed. The ending is DV 4 with four or more
//     green, as many as they came in with, and DV 5 with fewer. None green: the forest wakes,
//     and it's 1 Position worse as well
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd } from './rules.mjs';
import { load, muster } from './data.mjs';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { path: 'read', answer: 'read', supper: 1, heard: true, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['a star-road shard', 'the rooted amphitheater', 'the moon-cistern', 'the glyphed bridge', 'the glassleaf gallery', 'the hollow aqueduct', 'the calendar grove', 'the unfound arcade', 'the breathing city', 'the Amber Ziggurat', 'the ivory observatory', 'the throne-bower', 'the Valeheart Spire'],
  heart: ['a pathweaver', 'a fox-courier', 'an owl-sister', 'an antler-hunter', 'a moss-scribe', 'a lark-keeper', 'a Green Neighbor', 'a warden-coterie', 'an echo-legionary', 'a shardwright', 'the Hazel Queen', 'the Alder King', 'the Genesis Keeper'],
  club: ['a sweet wind', 'footprints that turn round', 'an old ward', 'a promise that stuck', 'a careless word', 'streets that move', 'something that has your name', 'a ring of mushrooms', 'a mirror rain', 'redcaps', 'a courtier with an open hand', 'the boughs mustering', 'the empire waking'],
  diamond: ['a way-cord', 'a dew-mirror', 'a hazel token', 'a honey-right', 'a name-bead', 'a wind-veil', 'a city-shard', 'a truce-bough', 'oathsap', "a shardwright's favor", 'a hazel audience', 'an alder writ', 'a Valeheart clause'],
};
export const WAYS = { roots: ['spirit', 'lore'], listen: ['spirit', 'insight'], creep: ['wits', 'stealth'], ruins: ['wits', 'lore'], notice: ['wits', 'insight'], song: ['presence', 'performance'], manners: ['presence', 'sway'], climb: ['body', 'athletics'], thorns: ['body', 'melee'], walk: ['body', 'endurance'], hunt: ['wits', 'ranged'], mend: ['wits', 'craft'], glyphs: ['wits', 'arcana'] };
const ASKED = { roots: 'asks the oldest tree', listen: 'sits still until something sits beside them', creep: 'goes where the deer went', ruins: 'reads a wall that was a street', notice: 'sees which leaf is watching', song: 'sings a verse, and waits for the next', manners: 'is very polite to a badger', climb: 'climbs without breaking a twig', thorns: 'holds the thorns back for the others', walk: 'walks where it hurts', hunt: 'follows a stag, and lets it go', mend: 'props up a leaning gate', glyphs: 'reads the glyphs aloud, and says please' };
const TAKEN = { roots: 'has it out of the tree by its name', listen: 'takes the answer before it is offered', creep: 'steals past a sleeping warden', ruins: 'prizes a glyph off the wall', notice: 'catches a leaf that was listening', song: 'sings over the bird', manners: 'tells a badger a lie', climb: 'breaks a branch to see by', thorns: 'cuts a way through', walk: 'tramples a ring', hunt: 'shoots a stag', mend: 'burns a gate for light', glyphs: 'burns a glyph out' };
const NEEDS = { glyphs: 'Spellcraft' };
const GUARD = [['wits', 'craft'], ['spirit', 'insight'], ['presence', 'performance'], ['body', 'endurance']];
const FOES = { 1: ['roadside', 'toughs', 'guards'], 2: ['bandits', 'knight', 'knights'], 3: ['knight', 'knights', 'knights'] };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);
/** somebody the forest can talk to */
export const known = c => c.role === 'summoner' || /witch/i.test(c.concept || '') || (c.talents || []).some(t => t === 'Familiar' || t === 'Pact-Whisperer');

export function visit(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), foes = FOES[{ I: 1, II: 2, III: 3 }[party.tier] || 2];
  people.forEach((p, i) => { p.known = o.heard && known(party.characters[i]); });
  const t = { need, scenes: 0, done: 0, green: 4, low: 4, took: 0, asked: 0, gave: 0, paid: 0, spoke: 0, cut: 0, won: 0, falls: 0, supper: 0, woke: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, spent = new Set(), answered = new Set();
  let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const cover = parallelJobs('valewood', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const turn = k => { // leaves: up is green, down is brown
    const was = t.green; t.green = Math.max(0, Math.min(6, t.green + k)); t.low = Math.min(t.low, t.green);
    if (t.green !== was) say(`    ${Math.abs(t.green - was) > 1 ? 'Two leaves turn' : 'A leaf turns'} ${k > 0 ? 'green' : 'brown'}. ${t.green} green.`); if (!t.green && !t.woke) { t.woke = 1; say('    The forest is awake.'); }
  };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; turn(-1); } };

  const giveBack = () => {
    const [q, w] = best(people, GUARD), was = sb, r = test(q, w, 2), k = r === 'hit' ? 2 : r === 'partial' ? 1 : 0; t.gave++; sb = was;
    say(`  ${q.name} gives something back: ${w[1] === 'craft' ? 'a wall mended' : w[1] === 'performance' ? 'a song it had lost' : w[1] === 'insight' ? 'an hour of listening' : 'a day of carrying stones'}. ${r}.`); if (k) turn(k);
  };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Threshold. You want something from ${the('spade')}, and ${the('heart')} keeps it. Six leaves on the table, four of them green.`);
  let stage = 1, go = 0;
  while (stage <= 3 && go < 90) {
    if (go && go % people.length === 0) turn(-1);
    const i = go++ % people.length, p = people[i], dv = 2 + stage; t.scenes++;
    if (t.green <= 2 && !t.woke) { giveBack(); continue; }
    const [k, w] = Object.entries(WAYS).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0];
    const take = o.path === 'take' || (o.path === 'read' && t.green >= 4 && !p.known);
    if (take) t.took++; else t.asked++;
    const r = test(p, w, dv); ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done += take && r === 'hit' ? 2 : 1; share[i]++; }
    say(`  ${p.name} ${take ? TAKEN[k] : ASKED[k]}: ${r}. ${t.done}/${need}.`);
    if (take) turn(p.known ? -2 : -1); else if (r === 'hit' && p.known) turn(1); else if (r === 'partial' && !p.known) turn(-1); if (r === 'miss') turn(-1); spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; const d = Math.min(5, 2 + stage + (t.green >= 4 ? -1 : t.green <= 1 ? 1 : 0)), fresh = people.filter(x => !answered.has(x)), [q, v] = best(fresh.length ? fresh : people, [WAYS.roots, WAYS.song, WAYS.manners]), giver = people.find(x => !spent.has(x) && x !== q) || people.find(x => !spent.has(x));
      const how = o.answer !== 'read' ? o.answer : pool(q, v) >= d + 3 || !giver || t.paid ? 'speak' : 'pay';
      say(`  ♣ ${cap('club')}. The forest asks what was taken, and what will be returned.`);
      if (how === 'pay' && giver) { spent.add(giver); t.paid++; say(`    ${giver.name} gives up ${['the sound of a voice', 'the way home from school', 'a song nobody else knew', 'something they never told anyone'][t.paid - 1]}.`); turn(1); }
      else if (how === 'cut') {
        t.cut++; for (const x of people) x.harm = Math.min(2, x.harm);
        const f = fight(people, load('scenarios', foes[stage - 1]), { banked: Math.min(4, sb), terms: true }); sb = 0; t.falls += f.falls; for (const x of people) x.harm = Math.min(2, x.harm);
        const won = f.outcome === 'won' || f.outcome === 'talked'; if (won) { t.won++; t.done++; } else t.done = Math.max(0, t.done - 2); say(`    You cut through it. ${won ? "It lets you, and it won't forget" : 'It closes behind you'}.`); turn(-2);
      } else { t.spoke++; answered.add(q); const c = test(q, v, d, cover(stage, q)); say(`    ${q.name} answers it: ${c}.`); if (c !== 'hit' && !cover.use(stage, 'A guest speaks for the company')) turn(-1); if (c === 'miss') t.done = Math.max(0, t.done - 1); }
      spill(); rest(people);
      if (stage === 2) { t.scenes++; const eat = t.green <= o.supper; if (eat) { t.supper = 1; t.green = 6; } say(`  A Green Neighbor has laid a table for you. ${eat ? 'You eat. Every leaf turns green, and one of you will be back in a year and a day.' : 'You say how lovely it looks, and eat your own bread.'}`); }
      stage++;
    }
  }
  if (t.green < 4) { t.scenes++; giveBack(); }
  t.scenes++; const position = -t.woke, last = t.green >= 4 ? 4 : 5; let ok; const even = t.green >= 4;
  say(`The Way Out. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${t.green} green.`);
  const talker = best(people, [WAYS.manners])[0], others = people.filter(p => p !== talker);
  const [p, w] = kind === 'spade' ? best(people, [WAYS.creep, WAYS.walk, WAYS.climb, WAYS.ruins]) : kind === 'heart' ? best(others, [['presence', 'insight'], WAYS.listen, WAYS.roots, WAYS.song]) : kind === 'club' ? best(people, [WAYS.thorns, WAYS.walk, WAYS.roots]) : best(people, [WAYS.manners, WAYS.song, WAYS.ruins]);
  const r = test(p, w, last, position); ok = r !== 'miss'; say(`  ${p.name}: ${r}.`);
  t.well = Number(ok); t.clean = Number(ok && even && !t.supper && !t.woke && t.paid <= 1);
  say(`  ${{ spade: ['There is a gate, and it opens outward, and it is the same season.', 'There is a gate. It opens on a year you know.'], heart: [`${cap('heart')} gives it to you, and closes your hand over it.`, `${cap('heart')} says you never asked properly.`], club: ['It is at your heels all the way to the edge, and the trees let you through, and close.', 'It is at your heels all the way to the edge, and it comes out with you.'], diamond: ['The forest agrees to something it has never agreed to before.', 'The forest thinks about it. It has time.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession + t.cut * 0.2; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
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
