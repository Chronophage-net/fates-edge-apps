// A dungeon that learns, from one hand of four cards: down as far as they dare, and out again past everything
// it's seen them do.
//
//   Spade    the way in               Heart    who else is down there
//   Club     what it does about them  Diamond  what's at the Heart, for next time
//
// Rules used
//   Dungeons  the four card tables, and a place that learns your patterns and adapts
//   Compass   the Club sizing the main timer, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - there are six ways to get past a thing (WAYS). It's DV 3 in the first third, 4 in the second and 5 in the
//     last. A way it's seen once is 1 DV harder (or 1 Position worse, at DV 5). A way it's seen twice it's learned
//     (`learned`), and that one's no good till they rub a mark off. If it's learned all six they try one anyway.
//     Nobody goes twice running.
//     With `habit` they do whatever they're best at, and never mind what it's seen. Nobody goes twice running
//   - each scene is something in the way. A Success or a Partial marks 1. On a Partial whoever it was marks 1
//     Harm. On a Miss it's 1 Harm, and it's learned that way twice over
//   - at each third they reach something worth having, and can turn round. The last third is the Heart. `deep` is
//     how many thirds they go
//   - and at each third the Club comes, in whichever way they've used most: it's DV 3, 4 or 5 by how often they've
//     used it. Body + Endurance, Wits + Insight, Spirit + Endurance or Body + Athletics, a different one of them
//     each time. On a Partial 1 Harm. On a Miss 1 Harm to two of them
//   - they've `oil` for that many stops. A stop takes 1 Harm off everybody who's still walking. And somebody can
//     put on a show for it (`bluff`), Presence + Deception, Presence + Performance or Wits + Insight, at DV 3. On a
//     Success or a Partial rub 2 marks off any one way. On a Success they walk straight past the next thing, too
//   - the way out is half as many scenes as they went down, rounded up, and it remembers. Then the ending, at DV 4,
//     or 5 by a way it's seen twice
//   - at `down` Harm somebody can't go on without a shoulder. They put down the last thing they took
//   - `haul` is how many thirds' worth they got out with. `clean` is getting out with everything they took, and
//     nobody on a shoulder
import { roll, seed, rnd, missed } from './rules.mjs';
import { muster } from './data.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { deep: 3, oil: 2, bluff: true, habit: false, wit: 1.4, learned: 2, down: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['a room with no vent', 'a gallery that whispers', 'a flooded vault', 'a junction of brass gears', 'a garden of spores', 'a corridor of bells', 'a keystone arch', 'a hall of black mirrors', 'a hot shaft', 'a chamber of warm coins', 'an ossuary with a forge in it', 'a dome with old wars in the windows', 'a stair, straight down'],
  heart: ['a crawler with a lamp', 'a guilder, counting breaths', 'an under-mason', 'a silk-warden', 'a priest of the spores', 'somebody with scales', 'an avenger with a notched stick', 'a skeleton who used to be a judge', 'a ghost with a favorite cup', 'an imp', 'a gargoyle', 'a knight who can\'t leave', 'somebody with one of their voices'],
  club: ['a ceiling', 'the lamps', 'the air', 'a voice they know', 'something growing', 'a bridge', 'a promise', 'a roar, a long way off', 'patrols', 'a cut rope', 'the same corridor', 'the machinery', 'all of it at once'],
  diamond: ['a pressure map', 'a spool of bell-wire', 'a keystone', 'a web-token', 'a writ on snakeskin', 'a reed charm', 'a cinder pearl', 'a gleaming reed', 'a cold scale', 'a proof', 'a draught', 'a crown of rime', 'an egg'],
};
export const WAYS = {
  climbs: ['body', 'athletics'], fights: ['body', 'melee'], creeps: ['wits', 'stealth'],
  picks: ['wits', 'craft'], reads: ['wits', 'lore'], talks: ['presence', 'sway'],
};
const FOOL = [['presence', 'deception'], ['presence', 'performance'], ['wits', 'insight']];
const STAND = [['body', 'endurance'], ['wits', 'insight'], ['spirit', 'endurance'], ['body', 'athletics']];
const TOLD = { climbs: 'goes over it', fights: 'goes through it', creeps: 'goes past it', picks: 'takes it to bits', reads: 'has read about these', talks: 'talks to it' };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function descent(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), seen = Object.fromEntries(Object.keys(WAYS).map(k => [k, 0]));
  const t = { need, scenes: 0, depth: 0, haul: 0, took: 0, harm: 0, carried: 0, stops: 0, most: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, stood = new Set(), hurt = people.map(() => 0), out = new Set();
  let oil = o.oil, last = null;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - Math.min(2, hurt[people.indexOf(p)]);
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position, dv, { boonFrom: p });
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const top = () => Object.entries(seen).sort((a, b) => b[1] - a[1])[0], state = m => `${m}. It's seen: ${Object.entries(seen).filter(x => x[1]).map(([k, v]) => `${k} ${v}`).join(', ') || 'nothing yet'}. Harm: ${hurt.join(' ')}.`;
  const fit = () => { const f = people.filter(p => !out.has(p)); return f.length ? f : people; };
  const hit = p => {
    const i = people.indexOf(p); hurt[i]++; t.harm++;
    if (hurt[i] >= o.down && !out.has(p)) { out.add(p); t.carried++; if (t.haul > 0) t.haul--; say(`    ${p.name} can't go on without a shoulder. They put down the last thing they took.`); }
  };
  let floor = 1, free = false;
  const past = where => {
    if (free) { free = false; t.scenes++; say(`  It's waiting for the wrong thing. They walk straight past. ${state(where)}`); return true; }
    t.scenes++; const ps = fit(), open = Object.entries(WAYS).filter(([x]) => seen[x] < o.learned), opts = (open.length ? open : Object.entries(WAYS)).flatMap(([k, w]) => ps.filter(p => p !== last || ps.length < 2).map(p => [pool(p, w) - (o.habit ? 0 : o.wit * seen[k]) - hurt[people.indexOf(p)] + rnd() / 9, p, k, w])).sort((a, b) => b[0] - a[0]);
    const [, p, k, w] = opts[0], dv = 3 + seen[k] + floor - 1, r = test(p, w, Math.min(5, dv), Math.min(0, 5 - dv)), i = people.indexOf(p); last = p; tries[i]++; ways[k] = (ways[k] || 0) + 1; seen[k] += r === 'miss' ? 2 : 1; if (r !== 'miss') share[i]++;
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${state(where)}`); if (r !== 'hit') hit(p); return r !== 'miss';
  };
  const stop = () => {
    const [k, v] = top(), sore = hurt.filter(h => h > 0).length > 1; if (oil < 1 || (!sore && v < 3)) return;
    oil--; t.stops++; t.scenes++; hurt.forEach((h, i) => { if (h < o.down) hurt[i] = Math.max(0, h - 1); });
    if (!o.bluff) { say(`  They stop, and turn the lamp low, and see to each other. ${state('Oil ' + oil)}`); return; }
    const [p, w] = fit().flatMap(q => FOOL.map(x => [q, x])).sort((a, b) => pool(...b) - pool(...a))[0], r = test(p, w, 3); seen[k] = Math.max(0, v - (r === 'miss' ? 0 : 2)); free = r === 'hit';
    say(`  They stop, and see to each other. ${p.name} makes a great show of doing something else: ${r}. ${state('Oil ' + oil)}`);
  };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Way In. It's ${the('spade')}. There's ${the('heart')} down there already. It works through ${the('club')}. Nobody's got a map.`);
  let done = 0, stage = 1;
  while (stage <= o.deep && t.scenes < 60) {
    floor = stage;
    if (past(`${Math.min(done + 1, need)}/${need} down`)) done++;
    while (stage <= o.deep && done >= stage * need / 3) {
      t.haul++; t.took++; const [k, v] = top(), ps = fit().filter(p => !stood.has(p)), [q, w] = (ps.length ? ps : fit()).flatMap(p => STAND.map(x => [p, x])).sort((a, b) => pool(...b) - pool(...a))[0], z = test(q, w, Math.max(3, Math.min(5, 2 + v))); stood.add(q);
      say(`  There's ${stage === 3 ? `the Heart, and ${the('diamond')}` : stage === 2 ? 'something with a name on it' : 'coin'}. ♣ Then it's ${the('club')}, and it ${k} just like they do. ${q.name}: ${z}.`);
      if (z !== 'hit') hit(q); if (z === 'miss') hit(fit().find(p => p !== q) || q); stage++; if (stage <= o.deep) stop();
    }
  }
  t.depth = stage - 1; t.most = top()[1]; stop(); const back = Math.ceil(done / 2); say(`They turn round. It's ${back} back, and it's had time to think.`);
  for (let m = 0; m < back && t.scenes < 60;) { floor = Math.max(1, Math.ceil(t.depth * (1 - m / back))); if (past(`${m + 1}/${back} out`)) m++;  }
  t.scenes++; const how = kind === 'spade' ? ['climbs', 'picks'] : kind === 'heart' ? ['talks', 'reads', 'creeps'] : kind === 'club' ? ['fights', 'climbs', 'creeps'] : ['reads', 'picks'];
  const [, p, k] = fit().flatMap(q => how.map(x => [pool(q, WAYS[x]) - 2 * seen[x], q, x])).sort((a, b) => b[0] - a[0])[0], d = 3 + Math.max(1, Math.min(2, seen[k])), r = test(p, WAYS[k], d);
  if (missed(r)) t.haul = Math.max(0, t.haul - 1);
  t.well = Number(t.haul > 0); t.clean = Number(r !== 'miss' && !t.carried && t.haul === t.took);
  say(`The Last Door. ${p.name} ${TOLD[k]}: ${r}. ${r === 'miss' ? 'It lets them out, and keeps something.' : 'They\'re out. It\'s raining, and it\'s lovely.'} They've ${t.haul} of the ${t.took} things they took.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function descents(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(descent(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
