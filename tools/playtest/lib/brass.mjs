// The last hot days before the monsoon on the Brass Coast, from one hand of four cards: three powers on
// one beach, three tempers, and somebody who'll have to say it was them.
//
//   Spade    where they all have to stand     Heart    who'd be the one to do it
//   Club     what it's about                  Diamond  what they know at the end, for next time
//
// Rules used
//   Brass Coast  the four card tables, and the Admiralty, the lighthouses and the hills
//   Compass      the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - the timer is the rain, and it comes when it comes: every scene marks 1, whatever the dice say
//   - each power has a temper, from 0 to 5. All three start at `start`. At 5 somebody fires
//   - each scene one of the three has been insulted, and it's drawn at random. The crew choose who goes,
//     and nobody goes twice running. The Admiralty respects paper, rank and a good story about where you
//     were: Wits + Lore, Presence + Sway, Presence + Deception. The lighthouses respect work and the
//     truth: Wits + Craft, Spirit + Insight, Presence + Performance. The hills respect nerve and good
//     manners: Body + Athletics, Body + Melee, Presence + Insight. A Success takes 1 off that temper. On
//     a Partial it goes up 1, and on a Miss so does the hottest of the others. 2 Story Beats put 1 on the
//     hottest
//   - `blame`: when a temper would go up, somebody can say it was them, `each` times for each character.
//     It doesn't go up. They're 1 Position worse with that power after that. `take` does it when the
//     temper is at 3 or more, `none` never does, and `pass` says it was somebody else's people, which
//     keeps this one down and puts 1 on another
//   - the Club returns at each third. All three have to sit under one roof, and a different one of the
//     crew each time seats them, at DV 4/5/5: Presence + Sway, Presence + Insight, Presence +
//     Performance, Wits + Insight or Spirit + Lore. On a Success every temper drops 1. On a Partial the
//     hottest does. On a Miss the hottest rises 1
//   - the ending is DV 4, 1 Position better if nobody is over 2, or 1 worse for each that is
//   - `clean` is the rain, no shots, all three cooler than they started, and nobody blamed who didn't do it
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const POWERS = ['the Admiralty', 'the lighthouses', 'the hills'];
export const DEFAULTS = { blame: 'take', each: 1, start: 3, at: 3, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the harbor', 'a pepper warehouse', 'the lighthouse steps', 'the salt pans', 'the Admiralty\'s veranda', 'a court with a brass scale', 'the elephants\' grove', 'the reef', 'the auction floor', 'a tavern with an unlit lamp', 'the breaker\'s yard', 'the old fort', 'a cove at low tide'],
  heart: ['a raja\'s daughter', 'a keeper with one good eye', 'the port-master', 'a pepper factor', 'a shipwright', 'the admiral', 'a raja who won\'t get in a boat', 'a queen in a silver mask', 'a captain with a parrot', 'a judge with a nail for a ring', 'a widow who keeps a tavern', 'a pirate with nine wives', 'an old freedman'],
  club: ['a fire in the pepper', 'a press gang', 'a lamp nobody should have lit', 'a ship that won\'t be broken', 'a new toll', 'pirates, or somebody\'s idea of them', 'an elephant looking for its friend', 'a captain who sold somebody', 'a blockade', 'a drowned man with a question', 'a verdict nobody believes', 'a spy who\'s tired of it', 'a rockfall'],
  diamond: ['a charter', 'a lens', 'a freedman\'s seal', 'a dead man\'s wax', 'a bag of bitter salt', 'a pardon', 'a ruling', 'a tusk', 'a hook', 'a map', 'a shirt on a pole', 'a green flame', 'a ring'],
};
export const WAYS = [
  { paper: ['wits', 'lore'], rank: ['presence', 'sway'], cover: ['presence', 'deception'] },
  { work: ['wits', 'craft'], truth: ['spirit', 'insight'], tale: ['presence', 'performance'] },
  { nerve: ['body', 'athletics'], blade: ['body', 'melee'], manners: ['presence', 'insight'] },
];
const TOLD = { paper: 'finds the regulation, and the one that cancels it', rank: 'uses the right title, twice', cover: 'was here the whole time, and so was everybody', work: 'splices the rope, and says nothing about whose it was', truth: 'says what happened, and what they\'re sorry for', tale: 'tells the one about the lighthouse and the goat', nerve: 'goes in after it, with the tide running', blade: 'crosses blades, for politeness, and loses by a hair', manners: 'takes the palm wine, and asks after the grandmother' };
const TABLE = [['presence', 'sway'], ['presence', 'insight'], ['presence', 'performance'], ['wits', 'insight'], ['spirit', 'lore']];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4), MEAL = ['first', 'second', 'third'];

export function monsoon(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), temper = [o.start, o.start, o.start], shy = people.map(() => new Set()), left = people.map(() => o.each);
  const t = { need, scenes: 0, done: 0, took: 0, passed: 0, shots: 0, hottest: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, tier = new Set();
  let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const hot = not => temper.map((x, i) => [x, i]).filter(([, i]) => i !== not).sort((a, b) => b[0] - a[0])[0][1];
  const cool = i => { temper[i] = Math.max(0, temper[i] - 1); };
  const heat = i => {
    if (o.blame === 'take' && temper[i] >= o.at) {
      const j = left.findIndex((x, k) => x > 0 && !shy[k].has(i));
      if (j >= 0) { left[j]--; shy[j].add(i); t.took++; say(`    ${people[j].name} says it was them. ${POWERS[i]} won't forget it, and nobody else has to answer for it.`); return; }
    }
    if (o.blame === 'pass' && temper[i] >= o.at) { const j = [0, 1, 2].filter(x => x !== i).sort((a, b) => temper[a] - temper[b])[0]; t.passed++; say(`    They say it was ${POWERS[j]}.`); i = j; }
    temper[i] = Math.min(5, temper[i] + 1); say(`    ${POWERS[i]}: ${temper[i]}.`);
    if (temper[i] === 5) { t.shots++; temper[i] = 4; say('    Somebody fires.'); }
  };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; say('    It\'s so hot.'); heat(hot()); } };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`No Wind. ${cap('spade')}, in the last heat before the rain. It's about ${the('club')}, and everybody is watching ${the('heart')}. The Admiralty, the lighthouses and the hills are all at ${o.start}. At 5 somebody fires.`);
  let stage = 1, last = -1;
  while (stage <= 3) {
    const dv = 2 + stage, f = Math.floor(rnd() * 3); t.scenes++; t.done++;
    const who = people.flatMap((q, x) => (x === last ? [] : Object.entries(WAYS[f]).map(([y, z]) => [x, y, z, pool(q, z) - (shy[x].has(f) ? 2 : 0)]))).sort((a, b) => b[3] - a[3])[0];
    const [i, k, w] = who, p = people[i], r = test(p, w, dv, shy[i].has(f) ? -1 : 0); last = i;
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') share[i]++;
    say(`  Day ${t.done}. ${POWERS[f][0].toUpperCase() + POWERS[f].slice(1)} ${f ? 'have' : 'has'} taken offense. ${p.name} ${TOLD[k]}: ${r}.`);
    if (r === 'hit') cool(f); else { heat(f); if (r === 'miss') heat(hot(f)); }
    spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; const [q, v] = best(people.filter(x => !tier.has(x)), TABLE), r2 = test(q, v, Math.min(5, 3 + stage)); tier.add(q);
      say(`  ♣ The ${MEAL[stage - 1]} time they all sit down. ${q.name} seats them: ${r2}.`);
      if (r2 === 'hit') temper.forEach((_, x) => cool(x)); else if (r2 === 'partial') cool(hot()); else heat(hot());
      say(`    ${temper.join(', ')}.`); spill(); rest(people); stage++;
    }
  }
  t.scenes++; t.hottest = Math.max(...temper); const angry = temper.filter(x => x > 2).length, position = angry ? -angry : 1;
  say(`Clouds. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${temper.join(', ')}.`);
  const [p, w] = best(people, kind === 'spade' ? [WAYS[1].work, WAYS[0].paper, WAYS[2].manners] : kind === 'heart' ? [WAYS[2].manners, WAYS[1].truth, WAYS[0].rank] : kind === 'club' ? [WAYS[2].nerve, WAYS[0].cover, WAYS[1].tale] : [WAYS[0].paper, WAYS[1].truth, WAYS[1].tale]);
  const r = test(p, w, 4, Math.max(-3, position)); say(`  ${p.name} is standing in the middle: ${r}.`);
  t.well = Number(r !== 'miss' && !t.shots); t.clean = Number(t.well && !angry && !t.passed);
  say(`  ${{ spade: ['The first drops hit the sand, and all three flags go limp, and somebody laughs.', 'The rain comes. The beach has a line drawn across it, and a sentry.'], heart: [`${cap('heart')} puts it down, and looks at their hands, and goes in out of the wet.`, `${cap('heart')} has already done it.`], club: ['It breaks, and it\'s only weather.', 'It breaks, and under the thunder nobody can say who fired.'], diamond: ['They write down what each of them would settle for. It\'s the same three things, in a different order.', 'They write down what each of them would settle for, and nobody shows anybody.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next one.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function monsoons(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(monsoon(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
