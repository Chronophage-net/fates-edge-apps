// One cord on the river, from one hand of four cards: somebody's promise, tightening round their wrist, and two
// people who remember it differently.
//
//   Spade    where it was sworn             Heart    who's wearing it
//   Club     what the river's doing         Diamond  what they leave with, for next time
//
// Rules used
//   Lethai-ar  the four card tables, and witness cords, which tighten when a vow is broken and draw blood
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - the cord has `slack` slack. At 0 it draws blood: the Heart loses the use of the hand, and that can't be a
//     clean ending. It stays at 0 till somebody gives it some more
//   - each scene somebody asks: the silk (Wits + Craft), the river (Spirit + Lore or Presence + Performance), the
//     landing (Wits + Survival or Wits + Lore) or the people (Wits + Insight or Presence + Sway). Nobody goes
//     twice running, and nothing's asked twice running. DV 3/4/5. A Success or a Partial marks 1. A Partial or
//     a Miss costs 1 slack
//   - at each third they learn one thing: what was said, then what happened, then what was meant. Turn a card.
//     Red's for the Heart, and black's against. They've got to tell the landing
//       plain    as it was. Red gives 1 slack. Black takes `black`
//       omit     they say they can't be sure. No slack either way, and the ending's 1 DV harder. From then on it's 1
//                slack each time they tell the landing anything, for each thing they weren't sure of
//       improve  they make it a little better than it was. It gives 1 slack, and whoever said it has a strand
//                round their own wrist
//   - then the Club: Spirit + Endurance, Body + Athletics, Wits + Survival or Spirit + Lore, a different one of
//     them each time, DV 4/5/5. On a Partial it's 1 slack, and on a Miss 2
//   - anybody can put a finger under the cord, once each: 1 Harm, and 1 slack
//   - the ending is a new promise, at DV 4. It's 1 Position better if everything was told plain, and 1 worse if there's blood. Each strand on
//     somebody else's wrist tightens first: 1 Harm, and 1 Position worse
//   - `well` is a good ending. `clean` is a good ending with slack left, no blood, and nobody else's wrist in it. If they
//     weren't sure of something, it has to be a Success
//   - `tell` is what they do with the black ones: `plain`, `omit`, `improve`, or `careful`, which is plain if
//     there's slack for it, and omit if there isn't
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { slack: 3, black: 2, tell: 'plain', fingers: true, perSession: 5, log: null };
export const NAMES = {
  spade: ['the monsoon wharf', 'the step-pyramid', 'the cord-maker\'s house', 'the lamp-keeper\'s shrine', 'the floating court', 'the cave behind the waterfall', 'the silk village', 'the bridge where they sign things', 'the dry well', 'a hut on the far bank', 'the warm pool', 'the king\'s own chamber', 'the first landing'],
  heart: ['a Vigil', 'a cord-maker', 'the lamp-keeper', 'somebody with wet hair', 'a merchant who weighs short', 'a captain', 'the exile', 'the astrologer', 'the girl who tends the lamp', 'the ghost\'s widow', 'somebody who dealt with a fox', 'a very old Vigil', 'the boatman who heard a voice'],
  club: ['the river, rising', 'a rumor about silk', 'a well with its feelings hurt', 'a cord cut in good faith', 'a lamp guttering', 'bad dye', 'a messenger who wants a story', 'a king who didn\'t mean it', 'a plait of hair', 'a cup nobody should have poured', 'a very old cord, made last week', 'the river, somewhere else', 'a voice from the pool'],
  diamond: ['a green lamp', 'a crimson cord', 'a brass mirror', 'a bone needle', 'a pouch of ash', 'a vial of pool water', 'a cut cord', 'a gold seal', 'a chart on silk', 'a strand of something older', 'a shell', 'a jar with somebody in it', 'a wet scroll'],
};
export const ASK = {
  silk: [['wits', 'craft']],
  river: [['spirit', 'lore'], ['presence', 'performance']],
  landing: [['wits', 'survival'], ['wits', 'lore']],
  people: [['wits', 'insight'], ['presence', 'sway']],
};
const STAND = [['spirit', 'endurance'], ['body', 'athletics'], ['wits', 'survival'], ['spirit', 'lore']];
const TOLD = { silk: 'reads the knots', river: 'asks the river, and waits', landing: 'finds the mark the water left', people: 'has them both say it again, slower' };
const LEARN = ['what was said', 'what happened', 'what was meant'];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function cord(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club);
  const t = { need, scenes: 0, done: 0, slack: o.slack, blood: 0, holes: 0, strands: 0, harm: 0, fingers: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, stood = new Set(), under = new Set(), liars = [];
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - Math.min(2, p.harm);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p });
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const state = () => `${Math.min(t.done, need)}/${need}. Slack: ${t.slack}.`;
  const slack = x => {
    t.slack += x;
    while (t.slack < 1 && o.fingers) {
      const p = people.filter(q => !under.has(q) && q.harm < 2).sort((a, b) => a.harm - b.harm || b.body - a.body)[0]; if (!p) break;
      under.add(p); p.harm++; t.harm++; t.fingers++; t.slack++; say(`    ${p.name} gets a finger under it. ${state()}`);
    }
    if (t.slack < 1) { t.slack = 0; if (!t.blood) say(`    It draws blood, and it doesn't stop there. ${state()}`); t.blood = 1; }
  };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Wrist. It was sworn at ${the('spade')}, and ${the('heart')} is wearing it. Two people heard it, and heard two different things. There's ${the('club')} as well.`);
  let stage = 1, last = null, lastWay = '';
  while (t.done < need && t.scenes < 60) {
    t.scenes++;
    const [, p, k, w] = Object.entries(ASK).flatMap(([a, b]) => (a === lastWay ? [] : b.flatMap(c => people.filter(q => q !== last).map(q => [pool(q, c) + rnd() / 9, q, a, c])))).sort((a, b) => b[0] - a[0])[0];
    last = p; lastWay = k; const i = people.indexOf(p); tries[i]++; ways[k] = (ways[k] || 0) + 1; const r = test(p, w, 2 + stage);
    if (r !== 'miss') { t.done++; share[i]++; } if (r !== 'hit') t.slack--;
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${state()}`); slack(0);
    while (stage <= 3 && t.done >= stage * need / 3) {
      const red = rnd() < 0.5; let how = red ? 'plain' : o.tell; if (how === 'careful') how = t.slack > o.black ? 'plain' : 'omit';
      say(`    Now they know ${LEARN[stage - 1]}. It's ${red ? 'red, and it\'s for them' : 'black, and it\'s against them'}. ${how === 'plain' ? 'They tell it as it was.' : how === 'omit' ? 'They say they can\'t be sure.' : `${p.name} improves it, a little, and feels something round one wrist.`}`);
      if (t.holes) slack(-t.holes); if (how === 'plain') slack(red ? 1 : -o.black); else if (how === 'omit') t.holes++; else { t.strands++; liars.push(p); slack(1); }
      t.scenes++; const [q, v] = best(people.filter(x => !stood.has(x)), STAND), z = test(q, v, Math.min(5, 3 + stage)); stood.add(q);
      say(`  ♣ ${cap('club')}. ${q.name} sees to it: ${z}. ${state()}`); if (z !== 'hit') slack(z === 'miss' ? -2 : -1); stage++;
    }
  }
  t.scenes++; say(`The New Promise. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${state()}`);
  for (const p of liars) { p.harm++; t.harm++; say(`    There's a strand on ${p.name}'s wrist, and it tightens first.`); }
  const [p, w] = best(people, kind === 'spade' ? [...ASK.landing, ...ASK.silk] : kind === 'heart' ? ASK.people : kind === 'club' ? STAND : [['wits', 'lore'], ...ASK.river, ...ASK.silk]), d = 4 + t.holes;
  const r = test(p, w, Math.min(5, d), Math.min(0, 5 - d) + (t.holes || t.strands ? 0 : 1) - t.strands - (t.blood ? 1 : 0)), ok = r !== 'miss';
  t.well = Number(ok); t.clean = Number(ok && !t.blood && !t.strands && t.slack > 0 && !(t.holes && r !== 'hit'));
  say(`  ${p.name} finishes it: ${r}. ${!ok ? 'Nobody will swear to it. It\'s cut, in the end, and everybody looks somewhere else.' : t.blood ? 'It\'s burned. There\'s a hand that won\'t close.' : t.holes && r !== 'hit' ? 'It\'s burned, and they\'re still arguing about the part nobody could be sure of.' : t.strands ? 'It\'s burned. The other one isn\'t.' : 'They both say it, and they both mean it, and the old one burns green.'}`);
  say(`  They have ${the('diamond')}. That's the next one.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function cords(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(cord(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
