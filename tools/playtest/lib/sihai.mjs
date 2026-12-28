// A Sihai case from one hand of four cards: a missing name, a court by day and a court by night, and
// a verdict.
//
//   Spade    where the name should be      Heart    whose name is missing, or who struck it
//   Club     who comes for the papers      Diamond  what they come away with, for next time
//
// Rules used
//   Sihai      the four card tables, "Keep the second copy", the Censorate by day and the dead by
//              night, the fox tutor's fee, and the Censorate Inquest in its three phases
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - scenes are taken in turn, each character's own best way, by day or by night. The same court
//     twice running is 1 DV harder. A Success marks 1, with a second copy. A Partial marks 1, and
//     there's only the one slip or the one witness. A Miss and 2 Story Beats mark Red Ink [6]. They
//     make sure of a third of the timer from each court
//   - each return of the Club is somebody coming for the papers, at DV 3/4/5. A Success loses none,
//     a Partial one single copy, a Miss every single copy. A lost copy takes its mark with it, and
//     marks Red Ink, because now they've read it
//   - `copy`: with this many single copies in hand, a scene goes on copying before they come: Wits +
//     Craft or Wits + Lore at DV 2 makes them all safe, or one on a Partial. It's quiet work, and
//     its Story Beats don't count
//   - after the second return a fox offers the missing page. `fox`: taken at this much Red Ink. It
//     marks 2 for the night court, both safe, clears 2 Red Ink, and her fee comes later
//   - `kind`: the page names a relative who did something for love. 'true' reads it out: with a
//     third of the timer from each court, all in two copies, the relative is spared as well, and the
//     ending is DV 4. Without it they aren't, and it's DV 5.
//     'kind' writes a gentler page, Wits + Craft or Presence + Deception at DV 3. The relative is
//     spared and the ending is a DV easier, but it's never clean
//   - a Partial at the ending gets the name back with a line in red beside it
//   - Red Ink full: the household has a line against it, and the ending is 1 Position worse
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { copy: 1, fox: 5, page: 'true', beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the Examination Hall', 'the Grand Canal Lock', 'the Hidden Library', "the Salt Commissioner's yamen", 'the Censorate office', 'the Forbidden Garden', 'the Well of Erased Names', 'the Tea House of the Ninth Cup', "the Canal Mother's Court", "the Emperor's unfinished tomb", 'the crack under the Garden', "the Ninth Scroll's vault", 'the First Examination Hall'],
  heart: ['a provincial censor', 'a salt merchant', 'a Lethai-thora keeper', 'a canal mother', 'an examination candidate', "the Chancellor's spy", 'a salt worker', 'the Oath-Keeper', "the Emperor's Dreamer", "the First Censor's ghost", "a canal mother's ghost", "the Ninth Emperor's ghost", "Kuva's shadow"],
  club: ['a forged scroll', 'an early monsoon', "an ancestor's demand", 'a Censorate inquest', 'the salt tax doubled', 'a barge sunk at the lock', 'a cheating scandal', 'a library fire', 'an old weight called in', "the Emperor's failing health", 'an intruder in the Garden', 'the Ninth Scroll stolen', 'the Mandate falling'],
  diamond: ["a governor's pass", 'a page of the Book of Life and Death', 'a silence-token', 'a junk seal', "a canal mother's key", 'a salt waiver', 'a forged answer key', "the Chancellor's jade seal", 'an iron garden key', 'a page of nine names', "the First Censor's brush", 'a ghostly dipper', 'the Mandate itself'],
};
export const WAYS = {
  day: { read: ['wits', 'lore'], ask: ['presence', 'sway'], watch: ['wits', 'insight'], borrow: ['wits', 'stealth'], pose: ['presence', 'deception'], seal: ['wits', 'craft'], escort: ['body', 'athletics'], climb: ['wits', 'ranged'] },
  night: { shrine: ['spirit', 'lore'], listen: ['spirit', 'insight'], verse: ['presence', 'performance'], vigil: ['spirit', 'endurance'], lamp: ['wits', 'arcana'] },
};
const TOLD = { read: 'reads two rolls side by side', ask: 'talks to a clerk about his mother', watch: 'watches whose hand shakes', borrow: 'borrows a register over lunch', pose: 'is an inspector until noon', seal: 'finds the seal was cut last month', escort: 'gets a frightened porter through the crowd', climb: 'watches the office from a roof', shrine: 'asks the ancestors who was counted', listen: "hears out a ghost who wasn't asked", verse: 'answers a dead scholar in verse', vigil: 'sits up all night with the tablets', lamp: 'burns a page and reads the smoke' };
const GUARD = ['body', 'melee'];
const NEEDS = { lamp: 'Spellcraft' };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function hearing(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club);
  const t = { need, scenes: 0, single: 0, safe: 0, lost: 0, copied: 0, ink: 0, inked: 0, day: 0, night: 0, fox: 0, both: 0, kind: 0, spared: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {};
  let sb = 0;
  const slips = [], proof = { day: 0, night: 0 }; // the court each single copy came from, and what is safe
  const twice = k => { const got = slips.splice(0, k); for (const c of got) proof[c]++; t.single -= got.length; t.safe += got.length; };
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const cover = parallelJobs('sihai', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const red = () => { if (t.inked) return; t.ink++; if (t.ink >= 6) t.inked = 1; say(`    A line in red ink. ${t.ink}/6.${t.inked ? ' The household has a file now.' : ''}`); };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; red(); } };
  const done = () => t.single + t.safe;

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Missing Name. At ${the('spade')} there's a gap where a name should be. ${cap('heart')} knows it, and you have one copy of one slip.`);
  let stage = 1, turn = 0, last = null, copied = 0;
  while (stage <= 3 && turn < 80) {
    const i = turn++ % people.length, p = people[i], dv = 2 + stage; t.scenes++;
    if (t.single >= o.copy && done() + 1 >= stage * need / 3 && copied !== stage) {
      copied = stage; const [q, w] = best(people, [WAYS.day.seal, WAYS.day.read]), quiet = sb, r = test(q, w, 2), k = r === 'hit' ? t.single : r === 'partial' ? 1 : 0;
      twice(k); t.copied++; say(`  ${q.name} copies until the lamp gutters: ${r}. ${t.safe} safe, ${t.single} single.`); sb = quiet;
      t.scenes++;
    }
    const choice = Object.entries(WAYS).flatMap(([court, list]) => Object.entries(list).filter(([k]) => !NEEDS[k] || p.talents.has(NEEDS[k])).map(([k, w]) => ({ court, k, w, v: pool(p, w) - (court === last ? 2 : 0) + (t[court] < need / 3 && t[court === 'day' ? 'night' : 'day'] >= need / 3 ? 4 : 0) }))).sort((a, b) => b.v - a.v)[0];
    const r = test(p, choice.w, Math.min(5, dv + (choice.court === last ? 1 : 0))); last = choice.court;
    ways[choice.k] = (ways[choice.k] || 0) + 1; tries[i]++;
    if (r !== 'miss') { share[i]++; t[choice.court]++; if (r === 'hit') { t.safe++; proof[choice.court]++; } else { t.single++; slips.push(choice.court); } }
    say(`  By ${choice.court}, ${p.name} ${TOLD[choice.k]}: ${r}. ${done()}/${need}, ${t.single} with no second copy.`);
    if (r === 'miss') red(); spill();
    if (done() >= stage * need / 3) {
      t.scenes++; const [q, w] = best(people, [WAYS.day.borrow, WAYS.day.pose, WAYS.day.ask, GUARD]), c = test(q, w, dv, cover(stage, q));
      const atRisk = c === 'hit' ? 0 : c === 'partial' ? Math.min(1, t.single) : t.single;
      const gone = atRisk - Number(atRisk > 0 && cover.use(stage, 'A surviving duplicate saves one slip')); t.single -= gone; slips.splice(slips.length - gone, gone); t.lost += gone;
      say(`  ♣ ${cap('club')}, and somebody comes for the papers. ${q.name}: ${c}. ${gone ? `${gone} gone.` : 'Nothing they can use.'}`); for (let j = 0; j < gone; j++) red(); spill();
      if (stage === 2) {
        t.scenes++; const take = t.ink >= o.fox; if (take) { t.fox = 1; t.safe += 2; t.night += 2; proof.night += 2; t.ink = Math.max(0, t.ink - 2); }
        say(`  A lamp is lit that nobody lit, and there's the missing page in a lovely hand. ${take ? 'You thank her. She says she can wait.' : 'You leave eggs and wine, and the page.'}`);
      }
      stage++;
    }
  }
  if (t.single && o.copy < 9) {
    const [q, w] = best(people, [WAYS.day.seal, WAYS.day.read]), r = test(q, w, 2); t.scenes++; t.copied++;
    twice(r === 'hit' ? t.single : r === 'partial' ? 1 : 0); say(`  ${q.name} copies the last of it: ${r}. ${t.safe} safe, ${t.single} single.`);
  }
  t.scenes++; t.both = Number(proof.day >= need / 3 && proof.night >= need / 3);
  let dv = t.both ? 4 : 5, ok = true, sure = true, position = -t.inked;
  if (o.page === 'kind') {
    t.kind = 1; const [p, w] = best(people, [WAYS.day.seal, WAYS.day.pose]), r = test(p, w, 3); if (r === 'miss') position--; else dv--;
    say(`The Page. It names someone who did it for love. ${p.name} writes a kinder one: ${r}.`);
  } else say(`The Page. It names someone who did it for love. You read it as it is. ${t.both ? 'Both courts have heard why, and the line is struck.' : 'Only one court has heard why, and it keeps the line.'}`);
  say(`The Verdict. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}.`);
  if (kind === 'club') {
    const phases = [[WAYS.day.ask, dv], [WAYS.day.watch, dv], [['spirit', 'endurance'], 5]]; let wins = 0;
    for (const [w, d] of phases) { const [p] = best(people, [w]), r = test(p, w, d, position); if (r !== 'miss') wins++; say(`  ${p.name}: ${r}.`); }
    ok = wins >= 2; sure = wins === 3;
  } else {
    const talker = best(people, [WAYS.day.ask])[0], others = people.filter(p => p !== talker);
    const [p, w] = kind === 'spade' ? best(people, [WAYS.day.escort, WAYS.day.borrow, WAYS.night.vigil]) : kind === 'heart' ? best(others, [WAYS.night.listen, WAYS.night.shrine, WAYS.night.verse]) : best(people, [WAYS.day.ask, WAYS.day.read]);
    const r = test(p, w, dv, position); ok = r !== 'miss'; sure = r === 'hit'; say(`  ${p.name}: ${r}.`);
  }
  t.spared = Number(t.both || t.kind); t.well = Number(ok); t.clean = Number(sure && !t.fox && !t.kind && !t.inked && t.both);
  say(`  ${{ spade: [`Somebody sits down at ${the('spade')} as the bell goes, and answers to their name.`, 'The bell goes, and the place is still empty.'], heart: [`${cap('heart')} says why, and writes the name back.`, `${cap('heart')} says it was a clerical error.`], club: ['The magistrate finds for the living.', 'The magistrate finds for the file.'], diamond: ['A clerk reaches for the wrong column out of habit, and stops, and puts down the brush.', 'A clerk reaches for the wrong column out of habit.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function hearings(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(hearing(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
