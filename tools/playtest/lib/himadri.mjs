// A Himadri climb from one hand of four cards: relief for a priest who can't leave a door, a pass that's
// closing, and a voice that offers to warm your hands.
//
//   Spade    where the road goes          Heart    who sent them, or who goes with them
//   Club     what the mountain does       Diamond  what they come away with, for next time
//
// Rules used
//   Himadri    the four card tables, the thin air, the offerings at the cairn, and the voice behind the
//              Ninth Seal, whose bargains are always kept. Everything's paid in how long you can stay
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - each of them starts with as much warmth as their Body or their Spirit, whichever's higher, and 1
//     more for the Unbroken Way's Disciplined Body. At none they can't work, and somebody walks them
//   - scenes are taken in turn, each character's own best way. A Success marks 1. A Partial marks 1, and
//     costs a warmth. A Miss only costs a warmth. The mountain doesn't negotiate, so anything done with
//     Presence is 1 Position worse. 2 Story Beats, and the wind finds whoever is coldest
//   - `rope`: anybody can take a loss for somebody else. Here the warmest does, if they've 2 more to spare
//   - `camp`: once in each stretch somebody keeps everybody still: Spirit + Endurance, Spirit + Insight,
//     Body + Endurance or Wits + Craft at the day's DV. A different one each time. A Success gives back 2
//     warmth and a Partial 1, to whoever needs it most
//   - at each return of the Club there's a bad stretch, and a different one of them goes first: Body +
//     Endurance, Body + Athletics, Spirit + Endurance or Wits + Lore at DV 4/5/5. On a Success they come
//     through it. On a Partial everybody else loses a warmth, and on a Miss everybody does
//   - then the voice speaks to whoever is coldest. `voice`: they refuse it, or take it. To take it warms
//     everybody by 2, and the seal is that much thinner
//   - `read` takes it only when somebody has no warmth left, and `never` and `always` do as they say
//   - the ending is DV 4, 1 Position better if nobody took anything from it, 1 worse for each time
//     somebody did, and 2 worse for each of them with no warmth left. If nobody can go on, they go down
//   - `clean` is the relief delivered, nothing taken, and everybody still warm enough to walk down
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { rope: true, camp: true, voice: 'read', beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the mine with the crying face', 'the Ninth Seal', 'the Silent Pass', 'the bridge that echoes', 'the ice shrine', "the yak-mother's camp", 'the frozen archive', 'a watchtower', 'the miners\' cairn', 'the mine full of green glass', "a lama's hut on a rope", 'the high forge', 'the oldest gallery'],
  heart: ['a mine-captain', 'a silent lama', 'the yak-mother', 'the Seal-Keeper', 'a vent-prior who lies about the quota', 'a watcher with a mirror', 'a miner who sold a memory', 'a novice who speaks for somebody else', 'a frozen caravan master', 'a ghost that points', 'a voice', 'the first miner', 'the saint in the ice'],
  club: ['a whiteout', 'a landslide', 'an echo with a name in it', 'thin air', 'the seal cracking', 'a yak stampede', 'an inspection', 'a broken taboo', 'a miner with glass eyes', "the vent-prior's summons", 'a cold that wants a story', 'the thing awake', 'the mountain moving'],
  diamond: ['a silver bell', 'an ingot stamped with a witness', 'a prayer flag', 'a lump of seal-clay', 'a leather map', 'a wool cord', 'a frozen letter', 'an iron splinter', "a saint's tear", 'a whisper on a slate', 'a tuning fork', 'a bone needle', 'a pardon'],
};
export const WAYS = { barter: ['presence', 'sway'], song: ['presence', 'performance'], bluff: ['presence', 'deception'], signs: ['wits', 'insight'], archive: ['wits', 'lore'], cordage: ['wits', 'craft'], quiet: ['wits', 'stealth'], hunt: ['wits', 'ranged'], cairn: ['spirit', 'lore'], cold: ['spirit', 'insight'], breath: ['spirit', 'endurance'], load: ['body', 'endurance'], ice: ['body', 'athletics'], steps: ['body', 'melee'], wind: ['wits', 'arcana'] };
const TOLD = { barter: 'argues with a toll-keeper, and runs out of breath', song: 'sings, for a while', bluff: 'says it isn\'t far', signs: 'sees which slope has been let alone', archive: 'remembers which winter this road moved', cordage: 'mends the harness with cold hands', quiet: 'crosses under the cornice without a word', hunt: 'finds something to put in the pot', cairn: 'adds a stone, and says the gods have won', cold: 'notices who has stopped shivering', breath: 'counts to eight, and to eight again', load: 'takes the heavier end', ice: 'cuts across the ice and drops a rope', steps: 'cuts steps', wind: 'asks the wind to go round' };
const NEEDS = { wind: 'Spellcraft' };
const CAMP = [['spirit', 'endurance'], ['spirit', 'insight'], ['body', 'endurance'], ['wits', 'craft']], LEAD = [['body', 'endurance'], ['body', 'athletics'], ['spirit', 'endurance'], ['wits', 'lore']];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function ascent(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), full = new Map(people.map(p => [p, Math.max(p.body, p.spirit) + (p.talents.has('Disciplined Body') ? 1 : 0)])), warm = new Map(full);
  const t = { need, shared: 0, scenes: 0, done: 0, lost: 0, given: 0, taken: 0, frozen: 0, left: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, kept = new Set(), led = new Set();
  let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const worth = (p, w) => pool(p, w) - (w[0] === 'presence' ? 2 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => worth(...y) - worth(...x))[0];
  const fresh = set => { const up = people.filter(p => warm.get(p) > 0), left = up.filter(p => !set.has(p)); return left.length ? left : up.length ? up : people; };
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue - (w[0] === 'presence' ? 1 : 0), dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const byCold = () => [...people].sort((a, b) => warm.get(a) - warm.get(b)), coldest = () => byCold()[0];
  const warmest = () => byCold().at(-1);
  const chill = (p, why) => { const q = o.rope && warm.get(warmest()) > warm.get(p) + 1 ? warmest() : p; if (!warm.get(q)) return; warm.set(q, warm.get(q) - 1); t.lost++; if (q !== p) t.shared++; say(`    ${why} ${q === p ? '' : `${q.name} takes it for ${p.name}. `}${q.name} has ${warm.get(q) || 'nothing'} left.`); };
  const heat = k => { for (let i = 0; i < k; i++) { const p = byCold().find(q => warm.get(q) < full.get(q)); if (p) { warm.set(p, warm.get(p) + 1); t.given++; } } };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; const p = [...people].filter(q => warm.get(q) > 0).sort((a, b) => warm.get(a) - warm.get(b))[0]; if (p) chill(p, 'The wind gets in.'); } };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Last Warm House. There's a man at the Ninth Seal who can't leave it, and nobody has got through to him since the pass began to close. Past ${the('spade')}. ${cap('heart')} asked. Fuel, flour, and clay for the seal.`);
  let stage = 1, go = 0, camped = false;
  while (stage <= 3 && go < 120) {
    const i = go++ % people.length, p = people[i], dv = 2 + stage;
    if (o.camp && !camped && people.some(q => warm.get(q) < full.get(q))) { camped = true; go--; t.scenes++; const [q, w] = best(fresh(kept), CAMP), r = test(q, w, dv); kept.add(q); const k = r === 'hit' ? 2 : r === 'partial' ? 1 : 0; heat(k); say(`  ${q.name} makes everybody stop, and sit close, and breathe: ${r}. ${people.map(x => `${x.name} ${warm.get(x)}`).join(', ')}.`); spill(); continue; }
    if (!warm.get(p)) { if (people.every(q => !warm.get(q))) { say('  Nobody can go on. They go down.'); break; } continue; }
    t.scenes++;
    const [k, w] = Object.entries(WAYS).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => worth(p, b[1]) - worth(p, a[1]))[0], r = test(p, w, dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${t.done}/${need}.`); if (r !== 'hit') chill(p, r === 'miss' ? 'It was for nothing.' : 'It cost something.'); spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; const [q, v] = best(fresh(led), LEAD), r2 = test(q, v, Math.min(5, 3 + stage)); led.add(q);
      say(`  ♣ ${cap('club')}. ${q.name} goes first: ${r2}.`);
      if (r2 !== 'hit') for (const x of [...people].sort((a, b) => warm.get(a) - warm.get(b)).filter(x => warm.get(x) > 0 && (r2 === 'miss' || x !== q))) chill(x, 'It goes on all night.');
      spill();
      const c = coldest(), take = o.voice === 'always' || (o.voice === 'read' && !warm.get(c));
      if (take) { t.taken++; for (const x of people) warm.set(x, Math.min(full.get(x), warm.get(x) + 2)); say(`    It says ${c.name}'s name, in a voice ${c.name} hasn't heard for years. ${c.name} says yes. It's warm, all at once, for everybody.`); }
      else say(`    It says ${c.name}'s name, in a voice ${c.name} hasn't heard for years. ${c.name} pulls the hood down.`);
      rest(people); camped = false; stage++;
    }
  }
  const there = stage > 3; t.frozen = people.filter(p => !warm.get(p)).length; t.left = [...warm.values()].reduce((a, b) => a + b, 0);
  t.scenes++; const position = (t.taken ? 0 : 1) - t.taken - 2 * t.frozen;
  say(`The Seal. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${t.taken ? `They took ${t.taken === 1 ? 'one thing' : `${t.taken} things`} from it on the way up, and it hasn't forgotten.` : "They've taken nothing from it."}`);
  const [p, w] = best(people.filter(q => warm.get(q) > 0).length ? people.filter(q => warm.get(q) > 0) : people, kind === 'spade' ? [WAYS.cordage, WAYS.load, WAYS.cairn] : kind === 'heart' ? [WAYS.cold, WAYS.signs, ['presence', 'insight']] : kind === 'club' ? [WAYS.breath, WAYS.ice, WAYS.load] : [WAYS.archive, WAYS.cairn, WAYS.cold]);
  const r = there ? test(p, w, 4, Math.max(-3, position)) : 'miss', ok = r !== 'miss'; if (there) say(`  ${p.name}: ${r}.`);
  t.well = Number(ok); t.clean = Number(ok && !t.taken && !t.frozen);
  say(`  ${there ? { spade: ['The clay goes on, and it takes a thumbprint, and it holds.', 'The clay goes on, and it takes a thumbprint, and it cracks.'], heart: ['He eats something. He asks what year it is. Then he asks their names.', 'He thanks somebody who isn\'t there.'], club: ['It comes down the mountain all at once, and they hold the door shut with their backs until it\'s light.', 'It comes down the mountain all at once, and in the morning there\'s one set of tracks.'], diamond: ['He tells them what it offered him, the first winter, and why he said no.', 'He tells them what it offered him.'] }[kind][1 - t.well] : 'The mountain doesn\'t mind.'}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function ascents(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(ascent(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
