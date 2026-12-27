// A week or so in Yatsuno, from one hand of four cards: a board with a column of jobs on it, not quite enough
// people, and something polite that would like to help.
//
//   Spade    where the work is              Heart    who's in trouble with the rota
//   Club     what happens in the evenings   Diamond  what they're given, for next time
//
// Rules used
//   Eastern Aelaerem  the four card tables, Boundary Drift [8], work-parties, and the thing that keeps the rota
//   Compass           the Club sizing the week, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - there are as many mornings as the timer has segments, and a job for each, all written up on the first
//     night: threads (Wits + Craft), salt (Body + Endurance or Body + Athletics), breakfast (Presence + Sway,
//     Spirit + Insight or Wits + Survival), the bell (Wits + Stealth or Spirit + Endurance) or the book (Wits +
//     Lore or Wits + Insight)
//   - before anything's rolled they write a name against every job. Everybody gets a fair share, give or take 1,
//     and nobody has two mornings running. Without `plan` they just go round in order
//   - DV 3/4/5. Drift starts at `drift`, and goes up 1 every morning. A Success takes 2 off, and a Partial 1
//   - the Club returns at each third, in the evening: Spirit + Endurance, Body + Athletics, Wits + Insight or
//     Presence + Insight, a different one of them each time, DV 4/5/5. On a Partial Drift goes up 1, and on a
//     Miss 2. Whoever it was can't do their next turn, and somebody else covers it.
//     Then it goes up `pull` for each Claim, because whoever keeps the line says where it is
//   - covering a turn makes you tired, and so does a third morning, and each one after. Tired is 1 Position worse
//     each. The bathhouse takes 1 off everybody at each third
//   - they can leave a job. In the morning it's been done, beautifully: 2 off Drift, and 1 Claim. `leave` is how
//     tired they have to be before they do. About halfway one's been done anyway. They can let it stand, or
//     `again`: do it over, at 1 DV harder, because there's nothing wrong with it
//   - at 3 Claim it has a column on the board. At 8 Drift something steps through: 1 Harm each, and back to 5
//   - the ending is DV 4, and 1 harder for each Claim, to 5, and then 1 Position worse. It's 1 Position worse
//     with 5 or more Drift
//   - `well` is a good ending. `clean` is a good ending with 3 Drift or less, and no column
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { plan: true, leave: 2, again: true, drift: 4, pull: 1, perSession: 5, log: null };
export const NAMES = {
  spade: ['the eight terraces', 'the mirror-paddy', 'the persimmon eaves', 'the indigo shed', 'the bathhouse', 'the thousand-step shrine', 'the whispering grove', 'the kilns', 'the pickle ground', 'the rota-house', 'the boundary-house', 'the salt road', 'a post at a crossroads'],
  heart: ['the cook', 'the rota-keeper', 'the bell-warden', 'the thread-binder of the east stretch', 'the salt-hauler', 'the surveyor', 'the dyer', 'a neighbor with a bucket', 'a guest who leaves no steam', 'a hedge-keeper with views on knots', 'one of the Chorus', 'the woman who came home twice', 'the old keeper'],
  club: ['a week nobody wrote down', 'rain', 'somebody who counted', 'a sweet crock', 'a lamp that wasn\'t lit', 'the surveyor\'s chain', 'a bell at the wrong hour', 'whistling', 'a lane with one more house', 'a guest asking for a week', 'a noise', 'two of her', 'the long rota'],
  diamond: ['a week walked in their names', 'a cord', 'a handful of salt', 'a bottle of indigo', 'the rota-keeper\'s word', 'a night at the warm end', 'a map', 'a crock of the bitter', 'a cloth', 'a place on the board', 'a list of chores', 'a silence', 'something read off a post'],
};
export const JOBS = {
  threads: [['wits', 'craft']],
  salt: [['body', 'endurance'], ['body', 'athletics']],
  breakfast: [['presence', 'sway'], ['spirit', 'insight'], ['wits', 'survival']],
  bell: [['wits', 'stealth'], ['spirit', 'endurance']],
  book: [['wits', 'lore'], ['wits', 'insight']],
};
const STAND = [['spirit', 'endurance'], ['body', 'athletics'], ['wits', 'insight'], ['presence', 'insight']];
const TOLD = { threads: 'walks the threads', salt: 'hauls the salt', breakfast: 'does breakfast', bell: 'rings it once, and gets the cloth on', book: 'reads the book against the boots by the door' };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function week(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), kinds = Object.keys(JOBS), size4 = people.length;
  const jobs = Array.from({ length: need }, () => kinds[Math.floor(rnd() * kinds.length)]);
  const t = { need, scenes: 0, drift: o.drift, claim: 0, left: 0, tired: 0, covered: 0, stepped: 0, harm: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, stood = new Set(), tired = people.map(() => 0), did = people.map(() => 0), out = new Set();
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - Math.min(2, p.harm);
  const way = (p, how) => [...how].sort((x, y) => pool(p, y) - pool(p, x))[0], good = (i, job) => pool(people[i], way(people[i], JOBS[job]));
  const test = (i, w, dv, position = 0) => {
    const p = people[i], r = roll(pool(p, w), position - tired[i], dv, { boonFrom: p });
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const drift = x => {
    t.drift = Math.max(0, t.drift + x);
    if (t.drift >= 8) { t.stepped++; t.drift = 5; people.forEach(p => { p.harm++; t.harm++; }); say(`    Something steps through. ${state()}`); }
  };
  const state = () => `Drift: ${t.drift}. Claim: ${t.claim}. Tired: ${tired.join(' ')}.`;
  const tire = i => { tired[i]++; t.tired++; };

  // the board: go round in order, then swap names about for as long as it helps
  const board = jobs.map((_, i) => i % size4);
  if (o.plan) for (let k = 0; k < 600; k++) {
    const a = Math.floor(rnd() * need), b = Math.floor(rnd() * need), was = good(board[a], jobs[a]) + good(board[b], jobs[b]);
    [board[a], board[b]] = [board[b], board[a]];
    if (good(board[a], jobs[a]) + good(board[b], jobs[b]) < was || board.some((x, i) => i && x === board[i - 1])) [board[a], board[b]] = [board[b], board[a]];
  }

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Board. It's ${the('spade')} that wants doing, and ${the('heart')} who's behind. ${cap('club')}, as well. They write it up: ${jobs.map((j, i) => `${j}, ${people[board[i]].name}`).join('; ')}. They read it back.`);
  let stage = 1, last = -1; const half = Math.floor(need / 2);
  jobs.forEach((job, m) => {
    t.scenes++; drift(1); let i = board[m];
    if (out.has(i)) {
      out.delete(i); const j = people.map((_, x) => x).filter(x => x !== i && x !== last).sort((a, b) => good(b, job) - 2 * tired[b] - good(a, job) + 2 * tired[a])[0];
      t.covered++; say(`  ${people[i].name} can't. ${people[j].name} will.`); i = j; tire(i);
    }
    const p = people[i], done = m === half; let dv = 2 + stage;
    if (!done && tired[i] >= o.leave) { t.claim++; t.left++; drift(-2); last = -1; say(`  Nobody does the ${job}. In the morning it's been done, beautifully. ${state()}`); }
    else if (done && !o.again) { t.claim++; drift(-2); last = -1; say(`  ${p.name} gets up to do the ${job}, and it's been done. ${state()}`); }
    else {
      if (done) { dv = Math.min(5, dv + 1); say(`  ${p.name} gets up to do the ${job}, and it's been done. There's nothing wrong with it. ${p.name} does it again.`); }
      if (++did[i] > 2) tire(i);
      last = i; tries[i]++; ways[job] = (ways[job] || 0) + 1; const r = test(i, way(p, JOBS[job]), dv);
      drift(r === 'hit' ? -2 : r === 'partial' ? -1 : 0); if (r !== 'miss') share[i]++;
      say(`  ${p.name} ${TOLD[job]}: ${r}. ${state()}`);
    }
    while (stage <= 3 && m + 1 >= stage * need / 3) {
      t.scenes++; const [j, w] = people.flatMap((q, x) => (stood.has(x) ? [] : STAND.map(v => [x, v]))).sort((a, b) => pool(people[b[0]], b[1]) - tired[b[0]] - pool(people[a[0]], a[1]) + tired[a[0]])[0];
      const z = test(j, w, Math.min(5, 3 + stage)); stood.add(j); if (z !== 'hit') drift(z === 'miss' ? 2 : 1); if (m + 1 < need) out.add(j);
      if (t.claim) drift(t.claim * o.pull); say(`  ♣ In the evening, ${the('club')}. ${people[j].name} sees to it: ${z}. ${state()}`); tired.forEach((x, y) => { tired[y] = Math.max(0, x - 1); }); stage++;
    }
  });
  t.scenes++; say(`Reading It Back. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${state()}`);
  const how = kind === 'spade' ? [...JOBS.threads, ...JOBS.salt] : kind === 'heart' ? JOBS.breakfast : kind === 'club' ? STAND : JOBS.book;
  const [i, w] = people.flatMap((q, x) => how.map(v => [x, v])).sort((a, b) => pool(people[b[0]], b[1]) - pool(people[a[0]], a[1]))[0], d = 4 + t.claim;
  const r = test(i, w, Math.min(5, d), Math.min(0, 5 - d) - (t.drift >= 5 ? 1 : 0)), ok = r !== 'miss'; t.well = Number(ok); t.clean = Number(ok && t.drift <= 3 && t.claim < 3);
  say(`  ${people[i].name} finishes it: ${r}. ${!ok ? 'The board says it was done. Everybody\'s very polite about that.' : t.claim > 2 ? 'It\'s all been done, and there\'s a new column, in beautiful handwriting.' : t.drift > 3 ? 'It\'ll hold, if somebody does it all again next week.' : 'It\'s done. Somebody\'s already rubbing it out, to write up the next one.'}`);
  say(`  They're given ${the('diamond')}. That's the next one.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, j) => (tries[j] ? x / tries[j] : 0)); t.ways = ways;
  return t;
}

export function weeks(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(week(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
