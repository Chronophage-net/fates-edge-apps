// A Vhasian errand from one hand of four cards: something to carry, a road with three challenges on
// it, and the lists.
//
//   Spade    where the road ends          Heart    who sends you, or what you carry
//   Club     what the country is doing    Diamond  what they come away with, for next time
//
// Rules used
//   Vhasia     the four card tables, the Round of Five Virtues and Victory by Virtue, and Armor
//              Closes [6]
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//   The suite  a challenge met buckled is a whole fight
//
// Our own calls, where the books leave it to the table
//   - the party shares five Virtues, all whole. On the road scenes are taken in turn, each
//     character's own best way. A Success or a Partial marks 1. A Partial also bends a Virtue or
//     marks Armor Closes, their choice: they mark while it's under 3. A Miss and 2 Story Beats mark
//     Armor Closes
//   - each return of the Club is a challenge. `gorget`: 'shut' fights it, everybody, armor on. A win
//     marks Armor Closes and 1 more on the road, a loss bends two Virtues. 'open' sends one champion with the gorget undone
//     for three courses, Body + Melee or Body + Athletics at DV 4/5/5. A Success strikes them, a
//     Partial both for 1 Harm, a Miss only you for 2. More blows wins. A tie goes to
//     whoever has four Virtues whole. A win straightens a Virtue or clears 1 from Armor Closes, a
//     loss bends Prowess. 'law' argues it: Wits + Lore or Presence + Sway, and a Partial or a Miss
//     bends one. Nobody rides or argues twice on the road. 'read' picks what suits them
//   - after the second challenge a duke's officer offers his seal. `seal`: taken with this many
//     Virtues or fewer, or at 5 or more on Armor Closes. It clears 2, the road is a DV easier, Truth
//     bends, and they arrive as his people
//   - the ending is 1 Position better with four Virtues whole, 1 worse with two or fewer, and 1 worse
//     again if Armor Closes filled
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd, missed } from './rules.mjs';
import { load, muster } from './data.mjs';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { gorget: 'read', seal: 2, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the wayside shrine', 'the vine-terrace', 'Bastide Square', 'the royal forest', 'the Pont-du-Tithe', 'the Great Fair', 'the salt pans', 'the siege-château', 'the cathedral yard', 'the Parlement Hall', "the Queen's Causeway", 'the Sun Palace at Lence', "the King's High Road"],
  heart: ['a road warden', 'a vintner syndic', 'an abbess-chatelaine', 'a routier captain', 'a duchy constable', 'Cantor Alain', 'a salt-farmer', 'a trouvère', 'the Marshal-Exile', 'a heretic perfect', 'the Queen-Mother', 'the Two Crowns', 'word of the Dauphin'],
  club: ['a chevauchée', 'an interdict', 'forest law', 'the river in spate', 'bad coin', 'the parlement divided', 'a company mutiny', 'a quarrel over relics', 'a harvest blight', 'an accident at the tournament', 'sunburst badges on the doors', 'the feudal levy', 'a winter campaign'],
  diamond: ['a safe-conduct', 'a burgess charter', 'a bridge farm', 'a paréage charter', 'a wardship', 'a gabelle lease', 'letters patent', 'a remission', 'a low-justice grant', 'a confiscation writ', "a queen's audience", 'a sunburst warrant', 'a general pardon'],
};
export const VIRTUES = ['Courtesy', 'Prowess', 'Courage', 'Mercy', 'Truth']; // the order they let them bend
export const WAYS = { ride: ['body', 'athletics'], watch: ['wits', 'insight'], escort: ['body', 'melee'], table: ['presence', 'sway'], sing: ['presence', 'performance'], papers: ['wits', 'lore'], quiet: ['wits', 'stealth'], hunt: ['wits', 'ranged'], mend: ['wits', 'craft'], bear: ['body', 'endurance'], spell: ['wits', 'arcana'], shrine: ['spirit', 'lore'] };
const TOLD = { ride: 'rides ahead to the next bridge', watch: 'notices who else is asking', escort: "walks at the shield side", table: 'is good company at a bad table', sing: 'sings for supper, and not the fourth verse', papers: 'knows which seal this village bows to', quiet: 'finds the road the levy missed', hunt: "feeds them without breaking the forest law", mend: 'sees to a stranger by the road', bear: 'carries what the mule won\'t', spell: 'keeps the lamps lit in the rain', shrine: 'stops at a shrine and is told something' };
const NEEDS = { spell: 'Spellcraft' };
const FOES = { 1: ['roadside', 'toughs', 'guards'], 2: ['bandits', 'knight', 'knights'], 3: ['knight', 'knights', 'knights'] };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function errand(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), foes = FOES[{ I: 1, II: 2, III: 3 }[party.tier] || 2];
  const t = { need, scenes: 0, done: 0, whole: 5, bent: 0, armor: 0, shut: 0, low: 5, closed: 0, open: 0, law: 0, won: 0, virtue: 0, down: 0, falls: 0, sealed: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, bent = [];
  let sb = 0, beaten = false;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const cover = parallelJobs('vhasia', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const bend = (which, why) => {
    const v = which && !bent.includes(which) ? which : VIRTUES.find(x => !bent.includes(x)); if (!v) return;
    bent.push(v); t.bent++; t.whole = 5 - bent.length; t.low = Math.min(t.low, t.whole); say(`    ${v} bends${why}. ${t.whole} whole.`);
  };
  const mend = () => { const v = bent.pop(); if (v) { t.whole = 5 - bent.length; say(`    ${v} is straight again. ${t.whole} whole.`); } };
  const buckle = () => { if (t.shut) return; t.armor++; if (t.armor >= 6) t.shut = 1; say(`    A gorget is buckled. Armor Closes ${t.armor}/6.${t.shut ? ' Every gate in the canton shuts.' : ''}`); };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; buckle(); } };
  const battle = which => {
    for (const p of people) p.harm = Math.min(2, p.harm);
    const r = fight(people, load('scenarios', foes[which]), { banked: Math.min(4, sb), terms: true }); sb = 0; t.falls += r.falls;
    for (const p of people) p.harm = Math.min(2, p.harm);
    return r.outcome === 'won' || r.outcome === 'talked';
  };
  const TILT = [['body', 'melee'], ['body', 'athletics']], LAW = [WAYS.papers, WAYS.table], used = new Set();
  const fresh = () => { const f = people.filter(p => !used.has(p) && p.harm < 2); return f.length ? f : people; };
  const lists = (ps, dv, position = 0) => {
    const [p, w] = best(ps, TILT), told = []; let us = 0, them = 0;
    for (let c = 0; c < 3 && p.harm < 3; c++) { const x = test(p, w, dv, position); told.push(x); if (x !== 'miss') us++; if (x !== 'hit') { them++; p.harm = Math.min(3, p.harm + (x === 'miss' ? 2 : 1)); } }
    if (p.harm >= 3) t.down++;
    const honor = us === them && t.whole >= 4, won = us > them || honor; if (honor) t.virtue++;
    say(`    ${p.name} undoes the gorget. ${told.join(', ')}.${honor ? ' Even, and the marshal gives it to the better name.' : won ? '' : ' They lose it.'}`);
    if (won) { if (bent.length && t.armor < 5) mend(); else if (t.armor) { t.armor--; say(`    A buckle comes loose. Armor Closes ${t.armor}/6.`); } }
    return { p, won };
  };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Errand. ${cap('heart')} needs something carried to ${the('spade')}. Five Virtues go on the table, all whole.`);
  let stage = 1, turn = 0, ease = 0;
  while (stage <= 3 && turn < 80) {
    const i = turn++ % people.length, p = people[i], dv = 2 + stage - ease; t.scenes++;
    const [k, w] = Object.entries(WAYS).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0], r = test(p, w, dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${t.done}/${need}.`);
    if (r === 'partial') { if (t.armor < 3) buckle(); else bend(null, ' a little'); }
    if (missed(r)) buckle(); spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; const free = fresh(), rider = best(free, TILT), lawyer = best(free, LAW), hurt = people.reduce((a, q) => a + q.harm, 0);
      const pick = o.gorget !== 'read' ? o.gorget : pool(...rider) >= 6 ? 'open' : pool(...lawyer) >= dv + 2 ? 'law' : hurt < people.length && !beaten ? 'shut' : 'law';
      say(`  ♣ ${cap('club')}, and somebody holds the bridge. Challenge ${stage}.`);
      if (pick === 'shut') { t.closed++; const won = battle(stage - 1); beaten = !won; say(`    Gorgets shut, all of you: ${won ? 'the bridge is yours' : "it isn't"}.`); buckle(); if (won) { t.won++; t.done++; } else { bend('Prowess', ''); bend(null, ' as you run'); } }
      else if (pick === 'open') { t.open++; const x = lists(free, Math.min(5, 3 + stage)); used.add(x.p); if (x.won) t.won++; else { bend('Prowess', ''); buckle(); } }
      else { t.law++; const [q, v] = lawyer; used.add(q); const c = test(q, v, dv, cover(stage, q)); say(`    ${q.name} argues it: ${c}.`); if (c !== 'miss') t.won++; else if (!t.shut && !cover.use(stage, 'The messenger keeps the next gate from closing')) buckle(); if (c !== 'hit') bend(v[1] === 'sway' ? 'Truth' : 'Courtesy', ''); }
      spill(); rest(people);
      if (stage === 2) { t.scenes++; const take = o.seal > 0 && (t.whole <= o.seal || t.armor >= 5) && !t.shut; if (take) { t.sealed = 1; ease = 1; t.armor = Math.max(0, t.armor - 2); bend('Truth', ', and a seal goes on your papers'); } say(`  A duke's officer offers you his seal and a clear road. ${take ? 'You take it.' : 'You thank him, and go on as nobody\'s.'}`); }
      stage++;
    }
  }
  t.scenes++; const position = (t.whole >= 4 ? 1 : t.whole <= 2 ? -1 : 0) - t.shut; let ok;
  say(`The Lists. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${t.whole} Virtues whole.`);
  if (kind === 'club') { const x = lists(people.filter(q => q.harm < 2).length ? people.filter(q => q.harm < 2) : people, 4, position); ok = x.won; }
  else {
    const talker = best(people, [WAYS.table])[0], others = people.filter(p => p !== talker);
    const [p, w] = kind === 'spade' ? best(people, [WAYS.escort, WAYS.bear, WAYS.ride]) : kind === 'heart' ? best(others, [['presence', 'insight'], ['spirit', 'insight'], ['spirit', 'lore'], WAYS.mend]) : best(people, [WAYS.table, WAYS.papers, WAYS.sing]);
    const r = test(p, w, 4, position); ok = r !== 'miss'; say(`  ${p.name}: ${r}.`); if (r === 'partial') bend(null, ' at the last');
  }
  t.well = Number(ok); t.clean = Number(ok && !t.sealed && !t.shut && t.whole >= 3);
  say(`  ${{ spade: [`Both banners cross ${the('spade')} the same evening, and nobody draws.`, 'The gate stays shut, and somebody is on the wrong side of it.'], heart: [`${cap('heart')} undoes a buckle nobody has seen undone.`, `${cap('heart')} thanks you, buckled to the chin.`], club: ['The marshal lowers his baton on your side.', 'The marshal lowers his baton on the other side.'], diamond: ['Somebody with every right to strike lowers their lance, and the whole field sees why.', 'Somebody with every right to strike does.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession + t.closed * 0.2; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function errands(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(errand(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
