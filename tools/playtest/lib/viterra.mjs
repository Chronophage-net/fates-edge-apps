// A Viterran suit from one hand of four cards: a claim, three sittings, and the judgment.
//
//   Spade    what the suit is about     Heart    whose suit it is, or who's against it
//   Club     what the other side has    Diamond  what they come away with, for next time
//
// Rules used
//   Viterra    the four card tables, the three stones of the Fast Trial (Precedent, Equity, Force),
//              the Legal Duel, and Succession's Shadow [6], which a paper with Baldvyn's seal marks
//   Justicar's Judgment  Mykkiel, the Witness and the Queen as Patrons of the courts
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - somebody stands surety for each of the party. Between sittings scenes are taken in turn, each
//     character's own best way. A Success or a Partial marks 1. A Miss and 2 Story Beats mark
//     the Shadow
//   - once before each sitting, somebody can find out what the other side has instead: Wits + Stealth,
//     Wits + Insight or Presence + Deception at the sitting's DV. A Success marks 1 and makes the
//     sitting 1 DV easier. A Partial only makes it easier. A Miss marks the Shadow
//   - the court sits at each third. Each stone is argued once, by a different one of them, in the
//     order they like. DV 4, then 5. Precedent is Wits + Lore, Wits + Sway or Presence + Sway. Equity is
//     Wits + Insight, Wits + Stealth or Presence + Insight. Force is a duel, first to two passes,
//     Body + Melee: a Success strikes them, a Partial both, a Miss only you. A second may take one
//     pass on a point of law, as Precedent. A Success takes a stone. A Partial takes it if
//     somebody's bond is called, and otherwise it stays in the middle. A Miss loses it. `pledge`: they
//     do it only to reach their second stone
//   - `buy`: any stone can be helped along: Wits + Craft, Wits + Stealth or Presence + Deception, 2 DV
//     easier. It marks the Shadow. A Success takes it, a Partial takes it and a surety is called, a Miss
//     loses it and two are
//   - somebody sworn to a Patron of the law can have one stone they didn't take heard again, for 1 Obligation. If
//     anything was bought, a surety is called as well
//   - after the second sitting the North offers a paper with a dead king's seal. `north`: taken, it
//     takes a stone and marks the Shadow twice
//   - two stones win a ruling that lasts a season. Three settle it: `clean` is all three, no treason, nothing
//     from the North, and no bond called
//   - the ending is DV 4, 1 Position better with three stones, and DV 5 and 1 worse with fewer than
//     two. If the Shadow has filled it's treason, and 1 Position worse
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { buy: 'read', pledge: true, spy: true, north: false, patron: true, order: 'read', beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the fen causeway', 'Hedgerow Green', 'Beacon Hill', 'the Belworth stairs', 'the bloom quarry', 'the parish maze', 'the Fairport works', 'a room in the Law Quarter', 'the muster fields', 'the dike crown', 'a place in the progress camp', 'the tilt-yard', 'the Highway Stone'],
  heart: ['a fen reeve', 'a hedge-witch', 'a parish surveyor', 'the dawn quartermaster', 'a levy serjeant', 'two clerics who share a room', 'a Fairport shipwright', 'the Fenwood seal-bearer', "a Queen's Justiciar", 'a border routier', 'the Queen', 'the Crown Council', 'Master Halric'],
  club: ['a dike breach', 'a feast clash', 'quiet gibbets', 'a frozen seal', 'three courts and one hay-cart', "Theona's refusal", 'fen-lights', 'a routier turning his coat', "a knight's broken vow", 'a dawn recall', 'an Aberielist intrigue', 'a levy', 'a challenge from Halric'],
  diamond: ['a ferry priority', 'a dike allotment', 'a market license', 'a dawn escort', 'a river charter', 'a map correction', 'a customs seal', 'a thing ruling', 'a hedge-charm', 'a wardship', "the Queen's audience", 'a ducal warrant', 'a duel sanction'],
};
const SURETIES = ['an aunt with a mill', 'the innkeeper at the Three Cranes', 'an old serjeant', 'a parish priest', 'a cousin who bakes', 'the schoolmaster'];
export const WAYS = { book: ['wits', 'lore'], dine: ['presence', 'sway'], listen: ['wits', 'insight'], corridor: ['wits', 'stealth'], lie: ['presence', 'deception'], copy: ['wits', 'craft'], psalm: ['presence', 'performance'], comfort: ['spirit', 'insight'], pray: ['spirit', 'lore'], yard: ['body', 'melee'], ride: ['body', 'athletics'], stand: ['body', 'endurance'], hunt: ['wits', 'ranged'], candle: ['wits', 'arcana'] };
const TOLD = { book: 'finds the year it was last argued', dine: 'dines with the wrong side', listen: "notices whose clerk isn't sleeping", corridor: 'stands behind an arras for an hour', lie: 'is taken for somebody\'s new secretary', copy: 'makes a fair copy before anybody can burn it', psalm: 'sings in the chapel, and is asked to stay', comfort: 'sits up with a frightened witness', pray: 'finds a priest who remembers the wedding', yard: 'is seen in the tilt-yard at dawn, by the people who should see it', ride: 'gets a letter to Valora and back before the ink matters', stand: 'waits on the stairs with the petitioners until somebody gives in', hunt: "brings down the Queen's deer, with the Queen's leave", candle: 'reads what was written under the writing' };
const NEEDS = { candle: 'Spellcraft' }, LAWFUL = /Mykkiel|Witness|Gallows Bell|Censor|the Queen/;
export const sworn = c => LAWFUL.test(`${c.patron || ''} ${c.concept}`);
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function suit(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), from = Math.floor(rnd() * SURETIES.length);
  people.forEach((p, i) => { p.surety = SURETIES[(from + i) % SURETIES.length]; p.sworn = o.patron && sworn(party.characters[i]); });
  const t = { need, scenes: 0, done: 0, shadow: 0, treason: 0, stones: 0, precedent: 0, equity: 0, force: 0, bought: 0, called: 0, appeal: 0, spied: 0, hung: 0, north: 0, season: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, used = new Set(), left = ['precedent', 'equity', 'force'];
  let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) + (s === 'melee' && p.talents.has('Weapon Master') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const cover = parallelJobs('viterra', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, Math.max(2, dv), { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const mark = k => { for (let j = 0; j < k && !t.treason; j++) { t.shadow++; if (t.shadow >= 6) t.treason = 1; } if (k) say(`    Succession's Shadow: ${t.shadow}/6.${t.treason ? ' It isn\'t about land any more. The word they are using is treason.' : ''}`); };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; if (!t.treason) mark(1); } };
  const call = k => { for (let j = 0; j < k && t.called < people.length; j++) { say(`    A bond is called. ${people[t.called].surety[0].toUpperCase()}${people[t.called].surety.slice(1)} stood surety for ${people[t.called].name}, and pays.`); t.called++; } };
  const LAW = [WAYS.book, ['wits', 'sway'], WAYS.dine], FAIR = { precedent: LAW, equity: [WAYS.listen, WAYS.corridor, ['presence', 'insight']], force: [WAYS.yard] }, BUY = [WAYS.copy, WAYS.corridor, WAYS.lie], SPY = [WAYS.corridor, WAYS.listen, WAYS.lie];
  const free = () => { const f = people.filter(p => !used.has(p)); return f.length ? f : people; };
  const duel = (p, dv) => {
    const second = best(people.filter(q => q !== p), LAW), told = []; let us = 0, them = 0, point = false;
    for (let c = 0; c < 7 && us < 2 && them < 2; c++) {
      if (!point && them === 1 && us <= them && pool(...second) > pool(p, WAYS.yard)) { point = true; const x = test(second[0], second[1], dv); told.push(`${second[0].name} stops it on a point of law, ${x}`); if (x === 'hit') us++; else if (x === 'miss') them++; continue; }
      const x = test(p, WAYS.yard, dv); told.push(x); if (x !== 'miss') us++; if (x !== 'hit') { them++; p.harm = Math.min(2, p.harm + 1); }
    }
    say(`    ${p.name} takes up the glove. ${told.join(', ')}.`); return us > them ? 'hit' : us === them ? 'partial' : 'miss';
  };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Claim. ${cap('heart')} has a suit, and it's about ${the('spade')}. The court is on progress, and the suit goes with it, in the baggage. ${people.map(p => `${p.surety[0].toUpperCase()}${p.surety.slice(1)} stands surety for ${p.name}`).join('. ')}.`);
  let stage = 1, go = 0, known = false;
  const sitting = () => {
    const dv = 2 + stage;
    t.scenes++; const d = Math.min(5, dv + 1) - (known ? 1 : 0), power = s => pool(...best(free(), FAIR[s]));
    const ranked = [...left].sort((a, b) => power(b) - power(a)), s = o.order === 'fixed' ? left[0] : stage === 1 ? ranked[1] : ranked[0];
    const [q, v] = best(free(), FAIR[s]), [z, x] = best(free(), BUY);
    const buy = o.buy === 'always' || (o.buy === 'read' && pool(q, v) < d + 1 && pool(z, x) > pool(q, v)); let c;
    say(`  ♣ ${cap('club')}, and the court sits. ${s[0].toUpperCase()}${s.slice(1)}.${known ? ' You know what\'s coming.' : ''}`);
    if (buy) { t.bought++; mark(1); used.add(z); c = test(z, x, d - 2); say(`    ${z.name} helps it along: ${c}.`); if (c === 'partial') call(1); if (c === 'miss') call(2); }
    else { used.add(q); c = s === 'force' ? duel(q, d) : test(q, v, d, cover(stage, q)); if (s !== 'force') say(`    ${q.name} ${s === 'precedent' ? 'argues it from the book' : 'shows the court what was really done'}: ${c}.`); }
    const judge = people.find(y => y.sworn);
    const hung = c === 'partial' && !buy; if ((c === 'miss' || hung) && judge && !t.appeal) { t.appeal = 1; c = s === 'force' ? duel(best(people, FAIR.force)[0], d) : test(...best(people, FAIR[s]), d); say(`    ${judge.name} calls on somebody who outranks the bench, and it's heard again: ${c}.`); if (t.bought) { say('    They heard about the other thing, too.'); call(1); } }
    if (c === 'partial' && !buy && s === 'equity' &&
        cover.use(stage, 'The witness returns to corroborate the disputed point')) c = 'hit';
    if (c === 'partial' && !buy) { if (o.pledge && t.called < people.length && t.stones < 2 && (t.stones === 1 || stage >= 2)) { call(1); c = 'hit'; } else { say('    The stone stays in the middle.'); c = 'hung'; } }
    if (c === 'hung') t.hung++; else if (c !== 'miss') { t.stones++; t[s] = 1; say(`    The stone is yours. ${t.stones} of ${stage}.`); } else { say('    The stone goes the other way.'); }
    left.splice(left.indexOf(s), 1); known = false; spill(); rest(people);
    if (stage === 2) { t.scenes++; if (o.north) { t.north = 1; t.stones++; mark(2); } say(`  Somebody from the North has a paper, with a dead king's seal on it. ${o.north ? 'You take it, and it wins you a stone, and everybody in the room breathes in.' : 'You say you never saw it.'}`); }
    stage++;
  };
  while (stage <= 3 && go < 90) {
    const i = go++ % people.length, p = people[i], dv = 2 + stage; t.scenes++;
    if (o.spy && !known && pool(...best([p], SPY)) >= 6) {
      const r = test(...best([p], SPY), dv); t.spied++; if (r !== 'miss') known = true; if (r === 'hit') t.done++; say(`  ${p.name} finds out what the other side has: ${r}. ${t.done}/${need}.`); if (r === 'miss') mark(1); spill(); if (t.done < stage * need / 3) continue; sitting(); continue;
    }
    const [k, w] = Object.entries(WAYS).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0], r = test(p, w, dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${t.done}/${need}.`); if (r === 'miss') mark(1); spill();
    if (t.done >= stage * need / 3) sitting();
  }
  t.scenes++; const won = Math.min(3, t.stones), dv = won < 2 ? 5 : 4, position = (won === 3 ? 1 : won < 2 ? -1 : 0) - t.treason;
  say(`The Judgment. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${won} stones, and ${people.length - t.called} of ${people.length} bonds still good.`);
  const talker = best(people, LAW)[0], others = people.filter(p => p !== talker);
  const [p, w] = kind === 'spade' ? best(people, [WAYS.stand, WAYS.ride, WAYS.book]) : kind === 'heart' ? best(others, [['presence', 'insight'], WAYS.comfort, WAYS.pray, WAYS.listen]) : kind === 'club' ? best(people, [WAYS.yard, WAYS.stand, WAYS.corridor]) : best(people, LAW);
  const r = test(p, w, dv, position), ok = r !== 'miss'; say(`  ${p.name}: ${r}.`);
  t.well = Number(ok && won >= 2); t.clean = Number(ok && won === 3 && !t.treason && !t.north && !t.called); t.season = Number(ok && won === 2);
  say(`  ${{ spade: ['Both sides walk the hedge together, and stop at the same stone.', 'Both sides walk the hedge, and one of them walks it with soldiers.'], heart: [`${cap('heart')} signs their own name, and it's the first paper all month they weren't afraid of.`, `${cap('heart')} signs what they're given.`], club: ['The bell is struck once, and everybody goes home to get the harvest in.', 'The bell is struck once, and nobody looks at you.'], diamond: ['A clerk copies it into the Codex, and the next judge will have to follow it.', 'A clerk copies it into the Codex, in very small letters.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function suits(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(suit(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
