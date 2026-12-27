// A stretch of the circuit with the Lethai-al, from one hand of four cards: carts, pouches, three crossroads, and
// somebody standing at each of them with a sword.
//
//   Spade    where the road's going     Heart    who asked them to walk with it
//   Club     what's behind them         Diamond  what they're given at the shrine, for next time
//
// Rules used
//   Lethai-al  the four card tables, the names in their pouches, and duels to first blood, where the loser carries
//              the winner's burden for a season
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - each scene somebody keeps things moving: the carts (Wits + Craft, Body + Endurance or Body +
//     Athletics), the sky (Wits + Lore
//     or Wits + Survival), the pouches (Spirit + Lore or Spirit + Insight), the people whose road it is
//     (Presence + Sway or Presence + Command) or the back of the line (Body + Melee or Wits + Stealth). Nobody goes twice running, and nothing's done twice running.
//     DV 3/4/5. A Success or a Partial marks 1. On a Partial or a Miss a pouch gets wet
//   - at each third there's a crossroads, and somebody there. They drink, and say what they're carrying. Turn a
//     card. Black's `proud`, and wants them to carry it. Red's `tired`, and can't carry it much further
//   - one of them steps out: Body + Melee, Body + Athletics, Spirit + Endurance, Presence + Performance or Wits +
//     Insight, at DV 3/4/5. Anybody who's bled can't step out again
//       win     on a Success the other one bleeds, and walks with them, and carries: everybody's 1 Position
//               better on the road from then on, but only once. On a Partial both bleed, and a pouch gets wet. On
//               a Miss they bleed, and two do
//       lose    on purpose, 1 DV harder, to 5. On a Success they bleed, and nobody knows. On a Partial he
//               does, and a pouch gets wet. On a Miss
//               everybody does. They bleed, two pouches get wet, and the other one won't put it down
//   - whoever bleeds is carrying something, and is 1 Position worse at everything till the end
//   - `plan` is `win` for always, `kind` for losing to the tired ones, or `lose` for always
//   - the ending is DV 4, and 1 harder for each 2 wet pouches, to 5, and then 1 Position worse
//   - `well` is a good ending. `clean` is a good ending with fewer than `lost` wet pouches. `lifted` is how many
//     tired people put it down, and `heavier` is how many of them went on with more than they had
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { plan: 'kind', lost: 4, duel: 2, hard: 1, perSession: 5, log: null };
export const NAMES = {
  spade: ['the crossroads shrine', 'the bamboo grove', 'a gate on a cliff', 'the winter camp', 'the vault in the sea cave', 'the storm shrine', 'the foam-ford', 'the crater', 'the sake house', 'the salt pan', 'the sunken gate', 'the lookout', 'the place the city was'],
  heart: ['the elder', 'the one with the pouches', 'a tide-hunter', 'a man with no master', 'a shrine maiden', 'a cart builder', 'a woman the storm carries', 'a brewer', 'somebody who isn\'t quite alone in there', 'a scholar, drowned', 'the crater\'s priest', 'a child who points', 'somebody very old, and wet'],
  club: ['a challenge', 'pirates', 'ash', 'a storm with its feelings hurt', 'a thief', 'a city coming up for air', 'a word somebody said', 'the full moon', 'a brawl', 'something swimming', 'an elder who won\'t speak', 'a duel that wasn\'t one', 'the wave'],
  diamond: ['a carved bone', 'a broken arrow', 'a chipped cup', 'a name in a pouch', 'a wooden plaque', 'a copper bell', 'one word', 'one sandal', 'an oar', 'a white shell', 'a bone flute', 'a coral key', 'a vial of the sea'],
};
export const ROAD = {
  carts: [['wits', 'craft'], ['body', 'endurance'], ['body', 'athletics']],
  sky: [['wits', 'lore'], ['wits', 'survival']],
  pouches: [['spirit', 'lore'], ['spirit', 'insight']],
  people: [['presence', 'sway'], ['presence', 'command']],
  back: [['body', 'melee'], ['wits', 'stealth']],
};
export const DUEL = { strikes: ['body', 'melee'], leaps: ['body', 'athletics'], waits: ['spirit', 'endurance'], turns: ['presence', 'performance'], sees: ['wits', 'insight'] };
const BURDENS = { proud: ['a name he\'s very pleased with', 'his school', 'a sword with a history', 'the honor of a lord you\'ve heard of'], tired: ['his brother', 'a letter that\'s too late', 'the ones who didn\'t get out', 'a thing he said'] };
const TOLD = { carts: 'gets the second cart through', sky: 'says it\'ll hold till dusk', pouches: 'dries them, one at a time', people: 'talks to the man whose road it is', back: 'drops back a little, and is seen to' };
const MOVE = { strikes: 'draws once', leaps: 'goes up through the bamboo', waits: 'stands in the rain till the other one moves', turns: 'makes it look like a dance', sees: 'watches one wrist' };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function circuit(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club);
  const t = { need, scenes: 0, done: 0, wet: 0, bled: 0, joined: 0, tired: 0, lifted: 0, heavier: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, bled = new Set();
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0);
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - (bled.has(p) ? 1 : 0), dv, { boonFrom: p });
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const state = () => `${Math.min(t.done, need)}/${need}. Wet: ${t.wet}. Carrying: ${bled.size ? [...bled].map(p => p.name).join(', ') : 'nobody'}.`;

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Road. They're walking to ${the('spade')}, because ${the('heart')} asked. There's ${the('club')} behind them.`);
  let stage = 1, last = null, lastJob = '';
  while (t.done < need && t.scenes < 60) {
    t.scenes++;
    const [, p, k, w] = Object.entries(ROAD).flatMap(([a, b]) => (a === lastJob ? [] : b.flatMap(c => people.filter(q => q !== last).map(q => [pool(q, c) - 2 * bled.has(q) + rnd() / 9, q, a, c])))).sort((a, b) => b[0] - a[0])[0];
    last = p; lastJob = k; const i = people.indexOf(p); tries[i]++; ways[k] = (ways[k] || 0) + 1; const r = test(p, w, 2 + stage, t.joined ? 1 : 0);
    if (r !== 'miss') { t.done++; share[i]++; } if (r !== 'hit') t.wet++;
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${state()}`);
    while (stage <= 3 && t.done >= stage * need / 3) {
      t.scenes++; const who = rnd() < 0.5 ? 'proud' : 'tired', load = BURDENS[who][Math.floor(rnd() * 4)]; if (who === 'tired') t.tired++;
      const lose = o.plan === 'lose' || (o.plan === 'kind' && who === 'tired'), fresh = people.filter(q => !bled.has(q));
      if (!fresh.length) { say(`  ♣ A crossroads. There's nobody left to step out. They go round by the beach.`); t.wet++; stage++; continue; }
      const pairs = fresh.flatMap(q => Object.entries(DUEL).map(([a, b]) => [pool(q, b), q, a, b])).sort((a, b) => b[0] - a[0]);
      const ok = lose ? pairs.filter(x => x[0] >= 6) : [], [, q, m, v] = ok.length ? ok[ok.length - 1] : pairs[0], z = test(q, v, Math.min(5, o.duel + stage + (lose ? o.hard : 0)));
      say(`  ♣ A crossroads. They drink. He's carrying ${load}. ${q.name} steps out${lose ? ', and means to lose' : ''}, and ${MOVE[m]}: ${z}.`);
      if (z !== 'hit') t.wet++;
      if (lose) { bled.add(q); t.bled++; if (z === 'miss') { t.wet++; if (who === 'tired') t.heavier++; } else if (who === 'tired') t.lifted++; } else {
        if (z !== 'miss') { t.joined++; if (who === 'tired' && z === 'hit') t.heavier++; } else t.wet++; if (z !== 'hit') { bled.add(q); t.bled++; if (z === 'miss' && who === 'tired') t.lifted++; }
      }
      say(`    ${lose ? (z === 'miss' ? 'Everybody saw. The bamboo bleeds. He picks it up again, and goes.' : `First blood. It's ${q.name}'s. They're carrying ${load} now.`) : z === 'hit' ? 'First blood. It\'s his. He walks behind the last cart, and takes a corner of it.' : z === 'partial' ? 'They\'re both bleeding, so they\'ll each carry the other\'s.' : `First blood. It's ${q.name}'s.`} ${state()}`);
      stage++;
    }
  }
  t.scenes++; say(`The Shrine. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${state()}`);
  const how = kind === 'spade' ? [...ROAD.carts, ...ROAD.sky] : kind === 'heart' ? [...ROAD.people, ['presence', 'performance'], ['wits', 'insight']] : kind === 'club' ? Object.values(DUEL) : [...ROAD.pouches, ['wits', 'lore']];
  const [, p, w] = people.flatMap(q => how.map(v => [pool(q, v) - 2 * bled.has(q), q, v])).sort((a, b) => b[0] - a[0])[0], d = 4 + Math.floor(t.wet / 2);
  const r = test(p, w, Math.min(5, d), Math.min(0, 5 - d)), ok = r !== 'miss'; t.well = Number(ok); t.clean = Number(ok && t.wet < o.lost);
  say(`  ${p.name} finishes it: ${r}. ${!ok ? 'They\'re late, and the tide isn\'t.' : t.wet >= o.lost ? 'They\'re there. One of the shells has gone smooth.' : 'They\'re there, and every name\'s still on its shell.'}`);
  say(`  They're given ${the('diamond')}. That's the next one.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function circuits(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(circuit(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
