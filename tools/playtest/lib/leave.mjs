// A journey into the Wilds, from one hand of four cards: a place nobody's sure about, a few days' walking, and five
// things in the pack that they could leave behind.
//
//   Spade    the place they're looking for   Heart    who told them, or who went before
//   Club     the weather, or worse           Diamond  what's there, for next time
//
// Rules used
//   The Wilds  the four card tables, the Wilds Timer [6], and always leaving something behind
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - there are five things in the pack (PACK), and each of them's good for something
//   - each leg they can see two places from where they are, and pick one. That says which two of the five kinds of
//     test it can be (LEG). Nobody leads twice running. DV 4/5/5, and 1 harder at 3 or more on the Wilds Timer
//     (past DV 5 it's 1 Position worse instead). A Success or a Partial marks 1. On a Partial or a Miss whoever led
//     marks 1 Fatigue, and it's 1 on the Wilds Timer
//   - then the place asks. They leave something, and the next leg is 1 DV easier. Or they don't, and it's 1 on the
//     Wilds Timer. `plan` is `never`, `always`, or `some`, which is when the timer's at 2 or more
//   - the Club returns at each third: Body + Endurance, Wits + Survival, Spirit + Endurance or Wits + Lore, a
//     different one of them each time, DV 5. It's DV 3 if the thing that would help is still in the pack. On a
//     Partial 1 Fatigue, and on a Miss 1 each, and 1 on the Wilds Timer
//   - camp at each third takes 1 Fatigue off everybody
//   - at 6 the land manifests, and the timer clears. We don't roll the table: it's 1 Harm each, and a day
//   - the ending is DV 4, and 1 harder at 3 or more on the Wilds Timer
//   - `left` is how many things they left. `clean` is finding it, with one thing left to leave there, and
//     the land never having had to say anything
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { plan: 'some', pack: 5, perSession: 5, log: null };
export const PACK = ['the good blanket', 'the rope', 'the salt', 'the lantern', 'the kettle'];
export const NAMES = {
  spade: ['a crossing', 'a knoll', 'an old road, and where it goes', 'a hollow with soot on the ceiling', 'a spring', 'a windbreak somebody built', 'an outpost', 'bad ground, and what\'s in the middle', 'a gully with names in it', 'a row of stones', 'a quarry', 'a signal height', 'a place where three trails meet'],
  heart: ['a goat-herd', 'a guide who won\'t say the price', 'a warden', 'a caravan', 'some pilgrims', 'poachers', 'a healer with geese', 'prospectors', 'a war-band', 'a hunter', 'a quartermaster', 'a chief with papers', 'a stranger with no shadow'],
  club: ['weather', 'the path doubling back', 'something following', 'a slide across the road', 'a quarantine flag', 'something with a territory', 'a front coming in', 'somebody with a claim', 'short rations', 'riders', 'a bad omen', 'horns', 'the hill coming down'],
  diamond: ['a cache', 'a right-of-pass', 'a warden\'s favor', 'three clear days', 'a water deed', 'a route-song', 'horses', 'a cord', 'a toll they needn\'t pay', 'a favor owed', 'an audience', 'a commission', 'the earth looking the other way'],
};
export const LEG = { track: ['wits', 'survival'], climb: ['body', 'athletics'], trudge: ['body', 'endurance'], ask: ['presence', 'sway'], read: ['wits', 'lore'] };
const SIGHT = [['a line of smoke', ['ask', 'track']], ['a ridge', ['climb', 'read']], ['a cairn', ['read', 'track']], ['a ford', ['trudge', 'climb']], ['a wood', ['track', 'read']], ['a roof', ['ask', 'read']], ['a long moor', ['trudge', 'track']], ['a goat path', ['climb', 'ask']], ['a dry river', ['track', 'trudge']], ['some standing stones', ['read', 'ask']]];
const STAND = [['body', 'endurance'], ['wits', 'survival'], ['spirit', 'endurance'], ['wits', 'lore']];
const TOLD = { track: 'finds the way through', climb: 'goes up and has a look', trudge: 'puts their head down', ask: 'gets talking to somebody', read: 'reads the marks' };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function trek(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), pack = PACK.slice(0, o.pack).map(x => [rnd(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const t = { need, scenes: 0, done: 0, wild: 0, left: 0, spoke: 0, tired: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, stood = new Set(), tired = people.map(() => 0);
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - Math.min(2, p.harm);
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - tired[people.indexOf(p)] + Math.min(0, 5 - dv), Math.min(5, dv), { boonFrom: p });
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const state = () => `${Math.min(t.done, need)}/${need}. Wilds: ${t.wild}. In the pack: ${pack.length}.`, tire = p => { tired[people.indexOf(p)]++; t.tired++; };
  const tick = () => { t.wild++; if (t.wild >= 6) { t.wild = 0; t.spoke++; t.scenes++; people.forEach(p => { p.harm++; }); say(`    The land says something. They lose a day. ${state()}`); } };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`Somebody Said. There's supposed to be ${the('spade')}. It was ${the('heart')} who told them. They've ${pack.join(', ')}. There's ${the('club')} about.`);
  let stage = 1, last = null, pleased = false;
  while (t.done < need && t.scenes < 60) {
    t.scenes++; const a = SIGHT[Math.floor(rnd() * 10)]; let b = a; while (b === a) b = SIGHT[Math.floor(rnd() * 10)];
    const [, p, k, sight] = [a, b].flatMap(([s, ks]) => ks.flatMap(x => people.filter(q => q !== last).map(q => [pool(q, LEG[x]) - 1.5 * tired[people.indexOf(q)] + rnd() / 9, q, x, s]))).sort((x, y) => y[0] - x[0])[0];
    last = p; const i = people.indexOf(p); tries[i]++; ways[k] = (ways[k] || 0) + 1; const r = test(p, LEG[k], Math.min(5, 3 + stage) + (t.wild >= 3 ? 1 : 0) - (pleased ? 1 : 0)); pleased = false;
    if (r !== 'miss') { t.done++; share[i]++; } if (r !== 'hit') tire(p); say(`  They can see ${a[0]}, and ${b[0]}. They go by ${sight}. ${p.name} ${TOLD[k]}: ${r}. ${state()}`); if (r !== 'hit') tick();
    if (pack.length && (o.plan === 'always' || (o.plan === 'some' && t.wild >= 2 && pack.length > 1))) { const x = pack.shift(); t.left++; pleased = true; say(`    They leave ${x}.`); } else tick();
    while (stage <= 3 && t.done >= stage * need / 3) {
      t.scenes++; const want = PACK[Math.floor(rnd() * PACK.length)], have = pack.includes(want), [, q, w] = people.filter(x => !stood.has(x)).flatMap(x => STAND.map(v => [pool(x, v) - 1.5 * tired[people.indexOf(x)], x, v])).sort((x, y) => y[0] - x[0])[0], z = test(q, w, have ? 3 : 5); stood.add(q);
      say(`  ♣ There's ${the('club')}. ${want[0].toUpperCase() + want.slice(1)} would help, and ${have ? 'they\'ve got it' : 'they haven\'t got it'}. ${q.name}: ${z}. ${state()}`); if (z === 'partial') tire(q); if (z === 'miss') { people.forEach(tire); tick(); } tired.forEach((x, j) => { tired[j] = Math.max(0, x - 1); }); stage++;
    }
  }
  t.scenes++; const how = kind === 'spade' ? ['climb', 'trudge', 'track'] : kind === 'heart' ? ['ask', 'read'] : kind === 'club' ? ['trudge', 'climb', 'track'] : ['read', 'track'], d = 4 + (t.wild >= 3 ? 1 : 0);
  const [, p, k] = people.flatMap(q => how.map(x => [pool(q, LEG[x]) - 1.5 * tired[people.indexOf(q)], q, x])).sort((a, b) => b[0] - a[0])[0], r = test(p, LEG[k], d), ok = r !== 'miss'; t.well = Number(ok); t.clean = Number(ok && !t.spoke && pack.length > 0);
  say(`There It Is. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${p.name}: ${r}. ${ok ? `They've found ${the('spade')}, and ${the('diamond')}.` : 'It\'s the next valley. It must be.'} On the way home they pass ${t.left ? `${t.left} thing${t.left > 1 ? 's' : ''} they left, and somebody\'s been glad of them` : 'nothing of theirs'}.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function treks(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(trek(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
