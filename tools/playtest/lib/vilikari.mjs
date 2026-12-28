// A Vilikari crossing from one hand of four cards: something to take from the marble to the grass,
// or back, three places that take you for somebody else, and the table at the end.
//
//   Spade    where it's going           Heart    who it's for, or who wants it stopped
//   Club     what's wrong this season   Diamond  what they come away with, for next time
//
// Rules used
//   Vilikari   the four card tables, the Two-Law Dial from Marble to Oak, and the Treaty-Feast
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//   The suite  going through them is a whole fight
//
// Our own calls, where the books leave it to the table
//   - the load is six shares. The Dial has a middle and three steps each way. Scenes are taken in turn,
//     each character's own best way, and every way is Oak (Body or Spirit) or Marble (Wits or
//     Presence). A Success marks 1. A Partial marks 1, and they pay a share or the Dial moves a step
//     that way, their choice. A Miss moves the Dial. 2 Story Beats push it one further from the middle
//   - `lean`: with the Dial off the middle they pick the other kind of way if it's within 2 dice
//   - at an end, the other law comes for them. It costs 2 shares, and the Dial goes back to 2
//   - at each return of the Club somebody has decided who they are, and a different one of them
//     answers, at DV 5. `answer`: 'roar' gives them the barbarian: Body + Melee, Body + Endurance
//     or Spirit + Endurance. 'fox' lets them think it and goes round them: Presence + Deception or
//     Wits + Stealth. On a Success either marks 1, and the Dial moves one step their way if they
//     like. 'both' goes by both laws: Presence + Sway, Wits + Lore or Spirit + Lore, and a Success
//     brings the Dial to the middle. A Partial costs a share, and a Miss 2, whichever it was, and the
//     Dial moves a step (Oak for the barbarian, Marble for the fox, out for the law). 'raid' is a
//     fight, and it works once: win and take 2 shares, lose and drop 2, and the Dial goes one toward Oak
//   - `pair`: once, two of them answer together, one as the barbarian and one as the fox. Both roll,
//     and each Success marks 1. With either, the Dial goes to the middle, since nobody can decide what
//     they are. With neither it costs a share, or 2 if both miss
//   - each place's mistake makes one answer 1 DV easier: the barbarian at the marble end, both laws in
//     the middle, and the fox on the grass
//   - after the second one, both sides make an offer: be ours. `side`: taken, nobody asks for a share
//     again, and the Dial goes to an end and stays there
//   - `clean` is 5 shares or more, the Dial within 1 of the middle, and nobody's people
//   - the table is DV 4, 1 Position better with the Dial in the middle, 1 worse at 2 or an end
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd } from './rules.mjs';
import { load, muster } from './data.mjs';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { answer: 'read', pair: 3, lean: true, side: false, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the longhouse quarter', 'Milefort Seventeen', 'the stone ford', 'the villa granary', 'the twin court', 'the Blackwood road', 'the staple market', 'the burial field', 'the repaired bridge', 'the hill amphitheater', 'New Raivon', "the Dux's palace", 'the Foedus Stone'],
  heart: ['Hearth-Mother Vesna', 'a shield-brother', 'the march notary', 'the horse-reeve', 'the Ykrul envoy', 'an old legionary', 'a factor with two collars', 'a Kahfagian pilot', 'a marcher-lord', 'a war-maiden', 'the Queen of Marches', 'King Aldric', 'the Elder of Elders'],
  club: ['the grain is late', 'two verdicts', 'a rumor of raiders', 'a bridge levy', 'a succession feud', 'a recall', 'bad coin', 'a grave disturbed', 'a port clash', 'a warband flipping', 'a restoration preacher', 'a general levy', 'the spring melt'],
  diamond: ['a Foedus seal', 'a right under the oak', 'a stipend in salt', 'an Utaran patent', 'a stall-right', 'a hostage treaty', 'fresh horses', 'a wergild table', 'a bridge farm', 'a purple warrant', "the queen's ear", 'a commission', 'a law day'],
};
const CARGO = ['a wagon of salt', "somebody's nephew", 'forty horses', 'a chest of old oaths', 'a bride with opinions', 'nine sealed jars'];
const PLACES = [['The marble end', 'clerks', 'barbarians'], ['The middle', 'cousins', 'whoever the last ones were'], ['The grass', 'riders', 'townsfolk']];
export const OAK = { march: ['body', 'endurance'], shove: ['body', 'melee'], ride: ['body', 'athletics'], swear: ['spirit', 'lore'], sit: ['spirit', 'insight'], drink: ['spirit', 'endurance'] };
export const MARBLE = { papers: ['wits', 'lore'], bribe: ['presence', 'sway'], lie: ['presence', 'deception'], creep: ['wits', 'stealth'], count: ['wits', 'craft'], watch: ['wits', 'insight'], hunt: ['wits', 'ranged'], sing: ['presence', 'performance'], light: ['wits', 'arcana'] };
const NEEDS = { light: 'Spellcraft' };
const TOLD = { march: 'carries the wagon over the bad bit', shove: 'has a word with the men on the bridge', ride: 'swims the horses over', swear: 'swears it on the oak', sit: "sits up with somebody's grandmother", drink: 'drinks what is put in front of them', papers: 'finds the year the toll was abolished', bribe: 'asks after the reeve\'s children, by name', lie: 'has a cousin there, or says so', creep: 'goes round by the eel-cut', count: 'mends the axle and the ledger', watch: 'counts who isn\'t at the fire', hunt: "takes a deer that wasn't anybody's until now", sing: 'sings it in both languages', light: 'keeps a light in the rain' };
const FOES = { 1: ['roadside', 'toughs', 'guards'], 2: ['bandits', 'knight', 'knights'], 3: ['knight', 'knights', 'knights'] };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function crossing(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), foes = FOES[{ I: 1, II: 2, III: 3 }[party.tier] || 2], cargo = CARGO[Math.floor(rnd() * CARGO.length)];
  const t = { need, scenes: 0, done: 0, dial: 0, far: 0, claimed: 0, load: 6, roar: 0, fox: 0, both: 0, raid: 0, pair: 0, won: 0, falls: 0, side: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, spent = new Set();
  let sb = 0, beaten = false;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const cover = parallelJobs('vilikari', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, Math.max(2, dv), { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const show = () => (t.dial === 0 ? 'in the middle' : `${Math.abs(t.dial)} toward ${t.dial > 0 ? 'Oak' : 'Marble'}`);
  const pay = k => { if (t.side) return; t.load = Math.max(0, t.load - k); say(`    ${t.load} of 6 shares left.`); };
  const move = k => {
    if (t.side || !k) return; t.dial = Math.max(-3, Math.min(3, t.dial + k)); t.far = Math.max(t.far, Math.abs(t.dial)); say(`    The Dial is ${show()}.`);
    if (Math.abs(t.dial) === 3) { t.claimed = 1; say(`    ${t.dial > 0 ? 'A clerk with four soldiers would like to know whose subjects you are' : 'Six riders would like to know who your grandmother was'}.`); pay(2); t.dial = 2 * Math.sign(t.dial); }
  };
  const out = () => move(Math.sign(t.dial) || (rnd() < 0.5 ? 1 : -1));
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; out(); } };
  const top = (p, set) => Object.entries(set).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0];
  const ROAR = [OAK.shove, OAK.march, OAK.drink], FOX = [MARBLE.lie, MARBLE.creep], BOTH = [MARBLE.bribe, MARBLE.papers, OAK.swear];

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Load. ${cap('heart')} wants ${cargo} at ${the('spade')}. This season it's ${the('club')}. Six shares of it. The Dial is in the middle, and so are you.`);
  let stage = 1, go = 0; say(`${PLACES[0][0]}, where they think you're ${PLACES[0][2]}.`);
  while (stage <= 3 && go < 90) {
    const i = go++ % people.length, p = people[i], dv = 2 + stage; t.scenes++;
    const oak = top(p, OAK), marble = top(p, MARBLE), first = pool(p, oak[1]) > pool(p, marble[1]) ? oak : marble, other = first === oak ? marble : oak;
    const wrong = (t.dial > 0 && first === oak) || (t.dial < 0 && first === marble);
    const [k, w] = o.lean && wrong && pool(p, other[1]) >= pool(p, first[1]) - 2 ? other : first, way = OAK[k] ? 1 : -1, r = test(p, w, dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[k]} (${way > 0 ? 'Oak' : 'Marble'}): ${r}. ${t.done}/${need}.`); if (r === 'miss' || t.dial * way < 0) move(way); else if (r === 'partial') { if (t.dial * way >= 1 && t.load > 5) pay(1); else if (t.dial * way >= 1 && t.dial * way >= 2) pay(1); else move(way); } spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; const d = 5, hurt = people.reduce((a, q) => a + q.harm, 0), left = people.filter(q => !spent.has(q)), fresh = left.length ? left : people;
      say(`  ♣ ${cap('club')}, and somebody has decided who you are.`);
      const [a, aw] = best(fresh, ROAR), [b, bw] = best(fresh, FOX), [c, cw] = best(fresh, BOTH), steel = best(people, [OAK.shove]);
      const easy = ['roar', 'both', 'fox'][stage - 1], lift = h => (h === easy ? 1.5 : 0), score = { roar: pool(a, aw) - t.dial * 0.7 + lift('roar'), fox: pool(b, bw) + t.dial * 0.7 + lift('fox'), both: pool(c, cw) + (Math.abs(t.dial) >= 2 ? 1 : -1) + lift('both') };
      const how = o.answer !== 'read' ? o.answer : t.load <= 4 && t.dial <= 0 && !t.raid && pool(...steel) >= 7 && !beaten && hurt < people.length ? 'raid' : Object.entries(score).sort((x, y) => y[1] - x[1])[0][0];
      const two = [...left].flatMap(x => left.filter(y => y !== x).map(y => [x, y])).map(([x, y]) => [x, best([x], ROAR)[1], y, best([y], FOX)[1]]).sort((x, y) => pool(y[0], y[1]) + pool(y[2], y[3]) - pool(x[0], x[1]) - pool(x[2], x[3]))[0];
      if (two && !t.pair && o.pair === stage && (how !== 'raid' || o.answer === 'read')) {
        t.pair = 1; const [x, xw, y, yw] = two; spent.add(x); spent.add(y);
        const r2 = test(x, xw, d - (easy === 'roar' ? 1 : 0)), r3 = test(y, yw, d - (easy === 'fox' ? 1 : 0)), hits = [r2, r3].filter(z => z === 'hit').length;
        say(`    ${x.name} gives them the barbarian at the front gate, and ${y.name} is already at the back one: ${r2}, ${r3}.`); t.done += hits; if (hits) { if (t.dial) move(-t.dial); } if (!hits) pay(r2 === 'miss' && r3 === 'miss' ? 2 : 1);
      } else if (how === 'raid' && !t.raid) {
        t.raid++; for (const z of people) z.harm = Math.min(2, z.harm);
        const f = fight(people, load('scenarios', foes[stage - 1]), { banked: Math.min(4, sb), terms: true }); sb = 0; t.falls += f.falls; for (const z of people) z.harm = Math.min(2, z.harm);
        const won = f.outcome === 'won' || f.outcome === 'talked'; beaten = !won; say(`    You take it off them instead: ${won ? 'and somebody makes a song of it' : 'or you try'}.`); if (won) { t.won++; t.load = Math.min(6, t.load + 2); } else pay(2); move(1);
      } else {
        const as = how === 'raid' ? 'roar' : how, [q, v] = { roar: [a, aw], fox: [b, bw], both: [c, cw] }[as]; t[as]++; spent.add(q); const r2 = test(q, v, d - (as === easy ? 1 : 0), cover(stage, q)), way = as === 'roar' ? 1 : as === 'fox' ? -1 : 0;
        say(`    ${q.name} ${{ roar: 'gives them the barbarian they were expecting, and then some', fox: 'lets them think so, and is round the other side of it by supper', both: 'goes by both laws, one hand on the oak and one on the marble' }[as]}: ${r2}.`);
        if (r2 === 'hit') { if (!way) { if (t.dial) move(-t.dial); } else { t.done++; if (t.dial * way < 0) move(way); } } else { if (r2 === 'miss' || !cover.use(stage, 'The porters recover the dropped load')) pay(r2 === 'miss' ? 2 : 1); if (way) move(way); else out(); }
      }
      spill(); rest(people);
      if (stage === 2) { t.scenes++; if (o.side) { t.dial = -3; t.side = 1; t.far = 3; } say(`  A purple sash, from the south. A knot in a string, from the north. Be ours, they both say. ${o.side ? 'You put on the sash, and nobody asks for a share again.' : 'You say you will think about it, and they both know what that means.'}`); }
      stage++; if (stage <= 3) say(`${PLACES[stage - 1][0]}, where they think you're ${PLACES[stage - 1][2]}.`);
    }
  }
  t.scenes++; const far = Math.abs(t.dial), position = far === 0 ? 1 : far >= 2 ? -1 : 0;
  say(`The Table. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. The Dial is ${show()}, and ${t.load} of 6 shares got here.`);
  const talker = best(people, [MARBLE.bribe])[0], others = people.filter(p => p !== talker);
  const [p, w] = kind === 'spade' ? best(people, [OAK.march, OAK.ride, MARBLE.count]) : kind === 'heart' ? best(others, [OAK.sit, OAK.drink, ['presence', 'insight'], OAK.swear]) : kind === 'club' ? best(people, [OAK.shove, OAK.march, MARBLE.watch]) : best(people, BOTH);
  const r = test(p, w, 4, position), ok = r !== 'miss'; say(`  ${p.name}: ${r}.`);
  t.off = far; t.well = Number(ok); t.clean = Number(ok && !t.side && !t.claimed && far <= 1 && t.load >= 5);
  say(`  ${{ spade: [`They eat together at ${the('spade')}, off tiles and off trenchers, and nobody counts the knives.`, `They eat at ${the('spade')} in two rooms.`], heart: [`${cap('heart')} gets you wrong one last time, and laughs before you do.`, `${cap('heart')} thanks you, and gets your name wrong.`], club: ['It arrives in the middle of supper, and everybody gets up, and nobody asks whose side of the fence it\'s on.', 'It arrives in the middle of supper, and half the table stays sitting.'], diamond: ['Somebody says it in the other language, and it still means what it meant.', 'Somebody says it in the other language, and everybody laughs.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession + t.raid * 0.2; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function crossings(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(crossing(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
