// One night on the Inland Sea, from one hand of four cards: a spring tide, a line of places to keep it out of,
// and a drawing that says to leave some of them open.
//
//   Spade    where the line starts          Heart    who'd like to help, and has a plank
//   Club     what comes in with the tide    Diamond  what the tide leaves in somebody's kitchen, for next time
//
// Rules used
//   Inland Sea  the four card tables, and the gap that belongs in the design
//   Compass     the Club sizing the main timer, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - the line has as many places on it as the timer has segments. Each scene somebody goes to the next one, and
//     nobody goes twice running. They either hold it, or open it. `open` is how many they mean to open, as a
//     share of the line, and they do those first
//   - the push is how many places are held, less 2 for each that's open, and never less than 0. Holding, the
//     Club and the ending are 1 DV harder for each `per` push, to 5, and then 1 Position worse
//   - open: somebody's house gets the water, so they've got to be asked, and everything carried upstairs. The
//     first is whoever's turn it is, and there's no roll. After that it's Presence + Sway, Presence + Performance,
//     Spirit + Insight or Spirit + Lore, at DV 3, 4, 5. On a Partial they say yes, and it's 1 Fatigue, because
//     there's a stove. On a Miss they say that road's closed for repairs, and it has to be held instead
//   - hold: Wits + Craft, Wits + Survival, Body + Athletics or Body + Craft, at DV 3/4/5. On a Partial it holds, and
//     it's cracked. On a Miss it goes
//   - when a place goes, it's lost, and one of them runs to get everybody out: 1 Harm
//   - the Club returns at each third: Spirit + Endurance, Body + Endurance, Wits + Insight or Spirit + Lore, a
//     different one of them each time, at DV 4/5/5. On a Partial a held place cracks. On a Miss a cracked one goes, or
//     a sound one cracks. A place that cracks twice goes
//   - with `plank`, they let the Heart close one that's open. It's held now, and nobody rolled
//   - the ending is DV 4, and the push counts. On a Partial a cracked one goes, if there is one. On a Miss two do
//   - `dry` is how many are held at the end, `wet` how many are open, and `lost` how many are neither. `clean`
//     is losing nothing, and a good ending
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { open: 0.3, per: 2, plank: false, perSession: 5, log: null };
export const NAMES = {
  spade: ['the floating shrine', 'the Bridge of the Missing Plank', 'the spirit cove', 'the bell-line tower', 'the Counting School', 'the tide-watcher\'s post', 'the Shrine of the Uncounted', 'the plum orchard', 'the foundry', 'the forgotten bell', 'the drowned arch', 'the Counting Stone', 'the place where the shard came up'],
  heart: ['a bell-warden', 'a tide-counter', 'a shrine-builder', 'a spirit-negotiator', 'a copper-smith who signs', 'a tide-spirit', 'the counting teacher', 'the boy who watches the bridge', 'the offering-keeper', 'a ghost with a bell', 'the keeper of a shard', 'somebody from the drowned shrine', 'a voice from the tower'],
  club: ['a squall', 'pirates', 'a whirlpool', 'a broken bell-line', 'a miscount', 'an offering sent back', 'a fire at the foundry', 'a plank nobody asked for', 'poisoned chalk', 'a bell in a field', 'a spirit with a question', 'a thief', 'no wind at all'],
  diamond: ['a bell-charter', 'a tide-bead', 'a counting stone', 'a copper key', 'a mallet', 'a pickled plum', 'a length of bell-rope', 'a pouch of pebbles', 'an untuned bell', 'a clay cylinder', 'a shard of green glass', 'a bone flute', 'a bell that\'s only for one thing'],
};
export const HOMES = ['the school', 'the net-loft', 'the widow Tali\'s', 'the plum cellar', 'the ferry-house', 'the bathhouse', 'the bell-store', 'the noodle shop', 'the brothers who don\'t speak', 'the house with all the cats'];
const HOLD = { joins: ['wits', 'craft'], reads: ['wits', 'survival'], hauls: ['body', 'athletics'], hammers: ['body', 'craft'] };
const ASK = [['presence', 'sway'], ['presence', 'performance'], ['spirit', 'insight'], ['spirit', 'lore']];
const STAND = [['spirit', 'endurance'], ['body', 'endurance'], ['wits', 'insight'], ['spirit', 'lore']];
const TOLD = { joins: 'cuts the joint so the water tightens it', reads: 'waits for the slack, and sets it then', hauls: 'gets a shoulder under it', hammers: 'wedges it, and wedges the wedge' };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function tide(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), line = HOMES.map(h => [rnd(), h]).sort((a, b) => a[0] - b[0]).slice(0, need).map(x => ({ home: x[1], is: '', cracks: 0 }));
  const t = { need, scenes: 0, dry: 0, wet: 0, lost: 0, harm: 0, push: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, stood = new Set();
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - Math.min(2, p.harm);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const is = k => line.filter(x => x.is === k), push = () => Math.max(0, is('held').length - 2 * is('open').length);
  const test = (p, w, dv, pushed = true) => {
    const d = dv + (pushed ? Math.floor(push() / o.per) : 0), r = roll(pool(p, w), Math.min(0, 5 - d) - p.fatigue, Math.min(5, d), { boonFrom: p });
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const state = () => `Held ${is('held').length}, open ${is('open').length}, lost ${is('lost').length}. Push: ${push()}.`;
  const goes = x => {
    x.is = 'lost'; const p = [...people].sort((a, b) => a.harm - b.harm || b.body - a.body)[0]; p.harm++; t.harm++;
    say(`    It goes. ${p.name} runs for it, and gets everybody out, and the cat. ${state()}`);
  };
  const crack = x => { x.cracks++; if (x.cracks > 1) goes(x); };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Drawing. The line starts at ${the('spade')}, and there are ${need} places on it. ${cap('heart')} has a plank, and would like to help. There's ${the('club')} coming in with the tide.`);
  const mean = Math.round(o.open * need); let stage = 1, last = -1, asked = 0;
  line.forEach((x, n) => {
    const others = people.filter((p, i) => i !== last); let shut = n >= mean;
    if (!shut) {
      t.scenes++;
      if (asked === 0) { x.is = 'open'; say(`  It's the turn of ${x.home}. They aren't pleased. They've already started on the stairs. ${state()}`); } else {
        const [p, w] = best(others, ASK), r = test(p, w, Math.min(5, 2 + asked), false); last = people.indexOf(p); if (r === 'miss') shut = true; else x.is = 'open'; if (r === 'partial') p.fatigue++;
        say(`  ${p.name} asks at ${x.home}: ${r}. ${r === 'miss' ? 'That road\'s closed for repairs.' : r === 'partial' ? 'Yes, but there\'s a stove.' : 'Yes, and would they like some soup.'} ${state()}`);
      }
      asked++;
    }
    if (shut) {
      t.scenes++; const [k, i, w] = Object.entries(HOLD).flatMap(([a, b]) => people.map((p, y) => [a, y, b, y === last ? -9 : pool(p, b) + rnd() / 9])).sort((a, b) => b[3] - a[3])[0], p = people[i];
      last = i; tries[i]++; ways[k] = (ways[k] || 0) + 1; const r = test(p, w, 2 + stage); x.is = 'held'; if (r !== 'miss') share[i]++;
      say(`  ${p.name} at ${x.home}: ${TOLD[k]}: ${r}. ${state()}`); if (r === 'partial') x.cracks++; if (r === 'miss') goes(x);
    }
    if (o.plank && n === Math.floor(need / 2) && is('open').length) { const y = is('open')[0]; y.is = 'held'; say(`  ${cap('heart')} nails a plank across ${y.home}. There. That's all of them. ${state()}`); }
    while (stage <= 3 && n + 1 >= stage * need / 3) {
      t.scenes++; const [q, v] = best(people.filter(y => !stood.has(y)), STAND), z = test(q, v, Math.min(5, 3 + stage)), held = is('held').sort((a, b) => b.cracks - a.cracks); stood.add(q);
      say(`  ♣ ${cap('club')}. ${q.name} stands to it: ${z}. ${state()}`); if (held.length && z === 'partial') crack(held[held.length - 1]); if (held.length && z === 'miss') crack(held[0]); rest(people); stage++;
    }
  });
  t.scenes++; t.push = push(); say(`High Water. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${state()}`);
  const [p, w] = best(people, kind === 'spade' ? [HOLD.joins, HOLD.hauls] : kind === 'heart' ? ASK : kind === 'club' ? STAND : [['wits', 'lore'], HOLD.joins, HOLD.reads]);
  const r = test(p, w, 4), weak = () => is('held').sort((a, b) => b.cracks - a.cracks); say(`  ${p.name} finishes it: ${r}.`);
  if (r === 'partial' && weak()[0]?.cracks) goes(weak()[0]); if (r === 'miss') for (let i = 0; i < 2; i++) if (weak()[0]) goes(weak()[0]);
  t.dry = is('held').length; t.wet = is('open').length; t.lost = is('lost').length; t.well = Number(r !== 'miss'); t.clean = Number(r !== 'miss' && !t.lost);
  say(`  In the morning, ${t.dry} dry, ${t.wet} wet, ${t.lost} gone. ${t.wet ? `There's ${the('diamond')} on somebody's kitchen table, and a wet ring under it.` : `Nobody left the tide anywhere to put ${the('diamond')}.`}`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function tides(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(tide(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
