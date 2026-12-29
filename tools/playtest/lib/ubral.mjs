// An Ubral drove from one hand of four cards: the price of a killing, three nights on the road with
// it, and the counting.
//
//   Spade    where it will be counted    Heart    who it's owed to, or who's owing
//   Club     what the hills are doing    Diamond  what they come away with, for next time
//
// Rules used
//   Ubral      the four card tables, the price of a clansman (21 cows and a public apology),
//              guest-right, and Feud-Smoke [4]
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//   The suite  going after the reivers is a whole fight
//
// Our own calls, where the books leave it to the table
//   - the herd is seven counters of three cows. By day, scenes are taken in turn, each character's own
//     best way. A Success or a Partial marks 1. A Miss loses a counter. 2 Story Beats mark the Smoke
//   - at each return of the Club it's night. One of them sits at somebody's table and another leads
//     with the herd, both at DV 3/4/5. The same guest can sit down every night. A different one of
//     them leads with the herd each time
//   - `table`: Presence + Sway, Presence + Performance, Spirit + Insight or Spirit + Endurance. A
//     Success, and the host sends them on with another counter. On a Partial
//     guest-right holds, and that's all. A Miss is an insult: it costs a counter and marks the Smoke
//   - `herd`: three things come, one each night, in any order: reivers (Body + Melee, Wits + Ranged, Wits + Stealth), weather (Body +
//     Endurance, Body + Athletics, Wits + Craft, Wits + Insight) or something at the ford (Spirit + Lore,
//     Spirit + Insight, Presence + Performance, or Wits + Arcana with Spellcraft). A Success, and
//     they're all there in the morning, and it clears 2 from the Smoke. A Partial loses 2
//     counters, a Miss 3
//   - `chase`: when reivers take some, going after them is a fight. A win brings them back and marks
//     the Smoke. A loss is 1 more gone. A Smoke that fills wakes the feud
//   - after the second night there's a herd on the next hill with nobody near it. `lift`: taken, 3
//     counters and 2 on the Smoke, and they're somebody else's
//   - the counting: with seven or more it's DV 4, with five or six DV 5, and with fewer it's DV 5 and 1
//     Position worse. 1 Position worse if the feud is awake
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd, missed } from './rules.mjs';
import { load, muster } from './data.mjs';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { split: true, chase: 'read', lift: false, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the sheepwalk ledge', "a warden's cairn", 'Wergild Ford', "Droppers' Bridge", 'the scree-ladder', 'Moot Hollow', "Reiver's Gate", 'the Khaz-Vurim steps', 'Gray Tor', 'Black Broom Bog', "the Bride's Causey", 'Three-Fires Ridge', 'the Pass of Ashes'],
  heart: ['a hearth-aunt', 'a hill guide', 'a feud-broker', 'a reiver band', 'a fire warden', 'the wergild keeper', 'a dwarf warden', 'an oath-singer', 'a lowland factor', 'the bride-carrier', 'the Lady of Tor', 'the Council of Cairns', 'the Stone-Speaker'],
  club: ['mist', 'a feud waking', 'a dropped bridge', 'a black-rent demand', 'silver short by a head', 'a snow-squall', 'a toll hike', 'bells going downslope', 'a false alarm', 'a bride-theft', "the Queen's reeves", 'a muster', 'a hill-fall'],
  diamond: ['a guest-token', "a guide's braid", 'a ford remission', 'a feud-charter', 'a bloom allotment', 'a watch-code', 'a pass-ring', 'a bride-escrow', 'a shelter writ', 'an oath-bracelet', "the Council's ear", 'a road commission', 'a stone-rune'],
};
export const DAY = { drive: ['body', 'athletics'], haul: ['body', 'endurance'], gate: ['body', 'melee'], scout: ['wits', 'stealth'], read: ['wits', 'insight'], bow: ['wits', 'ranged'], fence: ['wits', 'craft'], pass: ['wits', 'lore'], ask: ['presence', 'sway'], sing: ['presence', 'performance'], fib: ['presence', 'deception'], cairn: ['spirit', 'lore'], hush: ['spirit', 'insight'], light: ['wits', 'arcana'] };
const TOLD = { drive: 'gets them up the scree and only swears twice', haul: 'carries the calf', gate: 'has a word at a bridge', scout: 'finds the path the reivers use, before the reivers', read: 'watches the crows', bow: 'puts an arrow in a gatepost, politely', fence: 'mends a hurdle, and then the next one', pass: 'knows whose grazing this was', ask: 'asks leave to cross, and gets it', sing: 'sings them over the pass', fib: 'says they are sheep', cairn: 'leaves bread at a cairn', hush: 'talks the old bull down', light: 'walks ahead with a light that doesn\'t blow out' };
const TABLE = [['presence', 'sway'], ['presence', 'performance'], ['spirit', 'insight'], ['spirit', 'endurance']];
const COMES = { reivers: [['body', 'melee'], ['wits', 'ranged'], ['wits', 'stealth']], weather: [['body', 'endurance'], ['body', 'athletics'], ['wits', 'craft'], ['wits', 'insight']], ford: [['spirit', 'lore'], ['spirit', 'insight'], ['presence', 'performance'], ['wits', 'arcana']] };
const SAID = { reivers: 'somebody is laughing in the rain', weather: 'the mist comes down like a lid', ford: 'there is a woman washing something at the ford' };
const HOSTS = ["his mother's table", 'a table where nobody has asked your names yet', 'a table with a chair left empty'];
const NEEDS = { light: 'Spellcraft' };
const FOES = { 1: ['roadside', 'toughs', 'guards'], 2: ['bandits', 'knight', 'knights'], 3: ['knight', 'knights', 'knights'] };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function drove(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), foes = FOES[{ I: 1, II: 2, III: 3 }[party.tier] || 2];
  const t = { need, scenes: 0, done: 0, herd: 7, smoke: 0, awake: 0, table: 0, gifts: 0, strayed: 0, chased: 0, won: 0, falls: 0, lifted: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, led = new Set(), left = ['reivers', 'weather', 'ford'];
  let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).filter(([p, w]) => w[1] !== 'arcana' || p.talents.has('Spellcraft')).sort((x, y) => pool(...y) - pool(...x))[0];
  const cover = parallelJobs('ubral', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const cows = () => `${t.herd * 3} cows`;
  const lose = k => { t.strayed += k; t.herd = Math.max(0, t.herd - k); say(`    ${cows()}.`); };
  const smoke = k => { for (let j = 0; j < k && !t.awake; j++) { t.smoke++; say(`    Feud-Smoke ${t.smoke}/4.${t.smoke >= 4 ? ' Somebody lights the wrong fire on the ridge.' : ''}`); if (t.smoke >= 4) t.awake = 1; } };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; smoke(1); } };
  // who leads tonight, with the other nights still to come in mind
  const plan = (x, rest) => {
    const go = (i, used) => { if (i === rest.length) return 0; return Math.max(...people.filter(p => !used.includes(p)).map(p => pool(...best([p], COMES[rest[i]])) + go(i + 1, [...used, p])), -9); };
    return people.filter(p => !led.has(p)).map(b => { const [a, f] = best(people.filter(p => p !== b), TABLE), g = best([b], COMES[x])[1]; return { a, b, f, g, s: pool(a, f) + pool(b, g) + go(0, [...led, b]) }; }).sort((m, q) => q.s - m.s)[0];
  };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Price. Twenty-one cows and a public apology, to be counted at ${the('spade')}. ${cap('heart')} will be there. It's ${the('club')} up there this year.`);
  let stage = 1, go = 0;
  while (stage <= 3 && go < 90) {
    const i = go++ % people.length, p = people[i], dv = 2 + stage; t.scenes++;
    const [k, w] = Object.entries(DAY).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0], r = test(p, w, dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${t.done}/${need}.`); if (missed(r)) lose(1); spill();
    if (t.done >= stage * need / 3) {
      t.scenes += 2; const d = dv, x = left.splice(Math.floor(rnd() * left.length), 1)[0], { a, b, f, g } = plan(x, left); led.add(b);
      say(`  ♣ Night. ${cap('club')}. ${a.name} sits down at ${HOSTS[stage - 1]}. ${b.name} stays out, and ${SAID[x]}.`);
      const r1 = o.split ? test(a, f, d, cover(stage, a, b)) : 'miss', r2 = test(b, g, d);
      say(`    At the table: ${r1}.`); t.table += r1 === 'hit' ? 1 : 0;
      if (r1 === 'hit') { t.herd++; t.gifts++; say(`    In the morning there are three more than there were, and nobody mentions it. ${cows()}.`); } else if (r1 === 'miss') { if (!cover.use(stage, 'The guarded herd stays together')) lose(1); smoke(1); }
      say(`    With the herd: ${r2}.`);
      if (r2 === 'hit') { if (t.smoke && !t.awake) { t.smoke = Math.max(0, t.smoke - 2); say(`    The hills are quiet. Feud-Smoke ${t.smoke}/4.`); } } else {
        const k2 = r2 === 'miss' ? 3 : 2, steel = people.map(q => pool(q, ['body', 'melee'])).sort((m, q) => q - m)[1], hurt = people.reduce((q, z) => q + z.harm, 0);
        if (x === 'reivers' && (o.chase === 'always' || (o.chase === 'read' && steel >= 6 && t.smoke < 3 && hurt < people.length))) {
          t.chased++; for (const z of people) z.harm = Math.min(2, z.harm);
          const e = fight(people, load('scenarios', foes[stage - 1]), { banked: Math.min(4, sb), terms: true }); sb = 0; t.falls += e.falls; for (const z of people) z.harm = Math.min(2, z.harm);
          const won = e.outcome === 'won' || e.outcome === 'talked'; say(`    You go after them: ${won ? 'and bring them all home' : 'and come home without them'}.`); if (won) { t.won++; smoke(1); } else lose(k2 + 1);
        } else lose(k2);
      }
      spill(); rest(people);
      if (stage === 2) { t.scenes++; if (o.lift) { t.lifted = 1; t.herd += 3; smoke(2); } say(`  There's a herd on the next hill, and nobody near it. ${o.lift ? `It would be a shame to leave it. ${cows()}.` : 'You wish it good night.'}`); }
      stage++;
    }
  }
  t.scenes++; const dv = t.herd >= 7 ? 4 : 5, position = (t.herd < 5 ? -1 : 0) - t.awake;
  say(`The Counting. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${cows()} of twenty-one.`);
  const talker = best(people, [['presence', 'sway']])[0], others = people.filter(p => p !== talker);
  const [p, w] = kind === 'spade' ? best(people, [DAY.drive, DAY.haul, DAY.cairn]) : kind === 'heart' ? best(others, [['presence', 'insight'], DAY.hush, DAY.cairn, DAY.sing]) : kind === 'club' ? best(people, [DAY.haul, DAY.gate, DAY.read]) : best(people, [DAY.ask, DAY.sing, DAY.pass]);
  const r = test(p, w, dv, position), ok = r !== 'miss'; say(`  ${p.name}: ${r}.`);
  t.well = Number(ok); t.clean = Number(ok && t.herd >= 7 && !t.lifted && !t.awake);
  say(`  ${{ spade: [`Somebody puts a stone on the cairn at ${the('spade')}, and somebody from the other side puts one next to it.`, `Nobody puts a stone on the cairn at ${the('spade')}.`], heart: [`${cap('heart')} doesn't answer you, and then asks if you've eaten.`, `${cap('heart')} counts them twice.`], club: ['Both horns sound, and it is only to say good night.', 'One horn sounds, and nobody answers it.'], diamond: ['There is a verse about it by spring, and it has an ending.', 'There is a verse about it by spring, and your name is in it.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession + t.chased * 0.2; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function droves(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(drove(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
