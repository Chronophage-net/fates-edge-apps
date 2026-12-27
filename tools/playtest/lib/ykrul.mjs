// A Ykrul ride from one hand of four cards: a fire, a long ride with someone behind you, and
// an end to it in front of witnesses. There is no map.
//
//   Spade    where it ends                Heart    who asks, and who will ride after you
//   Club     what the steppe does         Diamond  what they come away with, for next time
//
// Rules used
//   Worldbook, Ykrul   the four tables, the Club sizing the main timer; the pursuit ladder's Near,
//                      Mid and Far; hostage strings; Kon'reh, where a deal needs a way out
//   Iron and Blood     Banked Fear: win in public, then spend it to be talked to, or to make them flinch
//   Compass            the Club at DV 3, 4 and 5, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - the party starts with 3 fresh horses. Legs are led in turn, each character's own best way.
//     Hiding and talking are 1 DV harder on open grass
//   - never one path: a way already used since the last Club is 1 DV harder
//   - a Success or a Partial marks 1. A Partial also costs a fresh horse, or a band if there are
//     none. A Miss, 2 Story Beats, and each return of the Club bring the riders a band closer
//   - at Near, a fresh horse buys back a band. With none left, everything is 1 Position worse
//   - caught, they fight, or parley at DV 4 and give up a horse. A win puts the riders back at Far
//     and banks 1 Fear. A loss costs 2 horses and 1 segment
//   - halfway, a camp offers 3 fresh horses for a hostage. `hostage`: taken when they have 1 or fewer
//   - Banked Fear is worth 1 Position at the end, where a Person's ending belongs to someone who
//     isn't the party's talker
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd } from './rules.mjs';
import { load, muster } from './data.mjs';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { horses: 3, ask: true, onePath: 1, gain: true, hostage: true, caught: 'fight', beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the Wolf Milepost', 'the Remount Station', 'the Birch Windbreak', 'the Salt Pan', 'the Reed Ford', 'the Trading Palisade', 'the Winter Camp', 'the Kurgan Field', 'the Watch Kopje', 'the Pontoon Crossing', 'the Council Hollow', "the Khagan's Station", 'the Sky Steppe'],
  heart: ['a herd-scout', 'a camp-mother', 'a banner youth', 'a salt-broker', 'a remount keeper', 'a bone-singer', 'a road-judge', 'a noyan envoy', 'a host captain', 'a falcon courier', 'the Khatun of the Ring', "the Khagan's kin", 'a sky-speaker'],
  club: ['a white squall', 'the mud season', 'a cough in the horses', 'a salt shortage', 'a hostage call', 'a feud spark', 'a grassfire', 'a foedus recall', 'a river break', 'a raid shadow', 'a kurultai call', 'a wolf muster', 'a sky omen'],
  diamond: ['a camp token', 'a salt allotment', 'a ford-right', 'a remount chit', 'an escort braid', 'a safe-hostage', 'a paiza tablet', 'a foedus seal', 'a market-green', 'a standard guard', 'a ring audience', "the Khagan's writ", "the sky's exception"],
};
export const WAYS = { ride: ['body', 'athletics'], bow: ['wits', 'ranged'], hold: ['body', 'melee'], herd: ['wits', 'craft'], endure: ['body', 'endurance'], trail: ['wits', 'lore'], watch: ['wits', 'insight'], hide: ['wits', 'stealth'], talk: ['presence', 'sway'] };
const TOLD = { ride: 'sets the pace', bow: 'drops back and shoots', hold: 'holds a ford', herd: 'keeps the horses sound', endure: 'rides through the night', trail: 'finds the old road', watch: 'reads the grass', hide: 'lays a false trail', talk: 'talks a camp into looking away' };
const OPEN = { hide: 1, talk: 1 }; // nothing to hide behind, and nobody deals without a way out
const { ride, bow, hold, herd, endure, trail, watch, talk } = WAYS;
const THREAT = [[endure, watch], [endure, herd], [herd, trail], [trail, talk], [talk, ['spirit', 'endurance']], [hold, talk], [ride, watch], [trail, hold], [ride, endure], [watch, bow], [talk, trail], [talk, hold], [['spirit', 'lore'], watch]];
const FOES = { 1: ['roadside', 'toughs'], 2: ['bandits', 'knight'], 3: ['bandits', 'knights'] };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);
const BANDS = ['Far', 'Mid', 'Near'];

export function ridden(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.hand || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), foes = FOES[{ I: 1, II: 2, III: 3 }[party.tier] || 2];
  const t = { need, scenes: 0, done: 0, horses: o.horses, swaps: 0, caught: 0, fights: 0, won: 0, talked: 0, feared: 0, hostage: 0, tired: 0, harm: 0, falls: 0, clean: 0, well: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {};
  let sb = 0, band = 0, fear = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const up = () => { const on = people.filter(p => p.harm < 3); return on.length ? on : people; };
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const tired = () => (t.horses > 0 ? 0 : 1);
  const cover = parallelJobs('ykrul', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - tired() - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const battle = which => {
    t.fights++; for (const p of people) p.harm = Math.min(2, p.harm);
    const r = fight(people, load('scenarios', which), { banked: Math.min(4, sb), terms: true }); sb = 0; t.falls += r.falls;
    for (const p of people) p.harm = Math.min(2, p.harm);
    t.harm = Math.max(t.harm, ...people.map(p => p.harm)); rest(people); return r.outcome === 'won' || r.outcome === 'talked';
  };
  const close = () => {
    band++;
    if (band === 2 && t.horses > 0) { t.horses--; t.swaps++; band = 1; say(`    They get Near. You change horses at the gallop. ${t.horses} fresh left.`); return; }
    if (band < 3) { say(`    The riders are at ${BANDS[band]}.`); return; }
    band = 0; t.caught++; t.scenes++;
    if (o.caught === 'parley' || fear) {
      const [p, w] = best(up(), [talk]), r = test(p, w, 4, fear ? 1 : 0); fear = 0;
      if (r !== 'miss') { t.talked++; t.horses = Math.max(0, t.horses - 1); say(`    Caught. ${p.name} finds them a way to go home with a horse and their pride.`); return; }
      say(`    Caught. ${p.name} offers terms, and they laugh.`);
    }
    if (battle(foes[t.fights ? 1 : 0])) { t.won++; fear = 1; t.feared++; say('    Caught, and you turn and beat them. By morning every camp has heard.'); }
    else { t.horses = Math.max(0, t.horses - 2); t.done = Math.max(0, t.done - 1); say('    Caught, and beaten. They take horses and leave you alive to say so.'); }
  };
  const spendHorse = () => { if (t.horses > 0) { t.horses--; say(`    A horse goes lame. ${t.horses} fresh left.`); } else close(); };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Fire. ${cap('heart')} needs something brought to ${the('spade')}, and somebody will ride to stop it.`);
  if (o.ask) { t.horses--; say(`  You ask who. It costs a good horse to hear. ${t.horses} fresh left.`); }
  let turn = 0, stage = 1, half = false, used = new Set(); say('The Ride.');
  while (stage <= 3 && turn < 60) {
    let p = people[turn++ % people.length]; if (p.harm >= 3) p = up()[0]; t.scenes++; t.tired += tired();
    const dv = 2 + stage, extra = k => (OPEN[k] || 0) + (used.has(k) ? o.onePath : 0);
    const [way, w] = Object.entries(WAYS).sort((x, y) => pool(p, y[1]) - 2 * extra(y[0]) - pool(p, x[1]) + 2 * extra(x[0]))[0];
    const r = test(p, w, dv + extra(way)); used.add(way); ways[way] = (ways[way] || 0) + 1; tries[people.indexOf(p)]++;
    if (r !== 'miss') { t.done++; share[people.indexOf(p)]++; }
    say(`  ${p.name} ${TOLD[way]}: ${r}. ${t.done}/${need}.`);
    if (r === 'partial') spendHorse(); if (r === 'miss') close();
    if (sb >= o.beats) { sb -= o.beats; say('    2 Story Beats: dust behind you.'); close(); }
    if (!half && t.done >= need / 2) { half = true; const take = o.hostage && t.horses <= 1; t.scenes++; if (take) { t.hostage = 1; t.horses += 3; } say(`  A camp offers three fresh horses, and wants a hostage until it's settled. ${take ? `You leave someone at their fire. ${t.horses} fresh` : 'You ride on'}.`); }
    if (t.done >= stage * need / 3) {
      const [q, v] = best(up(), THREAT[hand.club]), c = test(q, v, dv, cover(stage, q)); t.scenes++;
      say(`  ♣ ${cap('club')}, ${['a warning', 'closer', 'all of it'][stage - 1]} (DV ${dv}). ${q.name}: ${c}.`);
      if (c === 'partial' && !cover.use(stage, 'The rearguard spots a shortcut and spares a horse')) spendHorse(); if (c === 'miss') { close(); if (v[0] === 'body') q.harm = Math.min(3, q.harm + 1); }
      if (o.gain) close(); // they rode through it too
      stage++; used = new Set(); rest(people);
    }
  }
  t.scenes++; const position = fear;
  say(`${cap('spade')}. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${t.horses} fresh horses${fear ? ', and a name they know' : ''}.`);
  if (kind === 'club') { t.well = Number(battle(foes[1])); t.clean = t.well; if (!t.well && fear) { const [p, w] = best(up(), [talk]); t.well = Number(test(p, w, 4, 1) !== 'miss'); } }
  else {
    const talker = best(up(), [talk])[0], others = up().filter(p => p !== talker);
    const [p, w] = kind === 'spade' ? best(up(), [ride, endure]) : kind === 'heart' ? best(others.length ? others : up(), [['presence', 'insight'], ['spirit', 'insight']]) : best(up(), [trail, watch]);
    const r = test(p, w, 4, position); t.well = Number(r !== 'miss'); t.clean = Number(r === 'hit'); say(`  ${p.name}: ${r}.`);
  }
  say(`  ${{ spade: ['Everyone is across, and the horses with them.', 'You get across. Not all of you, and not on horseback.'], heart: [`${cap('heart')} chooses whose fire to sit at, out loud.`, `${cap('heart')} rides back the way you came.`], club: ['It is settled in front of both banners.', 'It is settled in front of both banners, and not for you.'], diamond: ['The last stone goes down on the board, and both sides can live with it.', 'The board is kicked over.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}${t.hostage ? ', and someone still sits at that other fire' : ''}. That's the next story.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function rides(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(ridden(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
