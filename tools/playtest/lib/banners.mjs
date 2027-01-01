// A Black Banner season from one hand of four cards, laid over any region: a charter, a march with
// three clashes on it, and the stones.
//
//   Spade    where the season ends        Heart    who hires you
//   Club     what the country does        Diamond  what they come away with, for next time
//
// The Spade and the Club belong to whatever region the company is in, so here they're kept plain.
//
// Rules used
//   Black Banners   the Heart and Diamond tables, Cohesion [6], and Bell Dawn: bury the dead, and no
//                   ambushes
//   Myrmis          the Cold Hand and the Red Hand, and who carries the stones
//   Compass         the Club sizing the main timer, its DVs, and the ending the highest card asks for
//   The suite       every clash the party stands in is a whole fight
//
// Our own calls, where the books leave it to the table
//   - each player names two of the company. Camp and march scenes are taken in turn, each character's
//     own best way. A Success or a Partial marks 1. A Partial also costs a name or marks Cohesion,
//     their choice. A Miss and 2 Story Beats mark Cohesion
//   - each return of the Club is a clash. `hand`: 'cold' sends the company, planned with Wits + Lore
//     or Presence + Sway: a Success costs a name, a Partial two, a Miss two and 1 Cohesion. 'both'
//     is the same with the planner going too: one name fewer, and the planner takes 1 Harm on a
//     Success and 2 otherwise. 'red'
//     puts the whole party there for a fight: a win costs no names, a loss costs two and 2 Cohesion.
//     'read' fights while they're fit and winning, and goes with the plan when they aren't
//   - every clash marks 1 Cohesion, won or lost. Then the stones, for both sides: Spirit + Lore or Presence + Performance at
//     DV 2 + your own dead (5 at most) clears 1, and a Miss marks 1. A follower of Myrmis doesn't roll, and clears 2. With one along, the Bloody
//     Hand takes 1 off the planner's Harm for 1 Fatigue, and her Gift adds a die to their own Sway
//   - after the second clash the other side offers better terms. `turn`: taken at Cohesion 3 or more.
//     It clears 2, and the last field is against people who shared their fire: 2 more Story Beats
//   - Cohesion full, the company breaks: half the names left go, and the ending is 1 Position worse
import { roll, seed, rnd } from './rules.mjs';
import { load, muster } from './data.mjs';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { hand: 'read', turn: true, beats: 2, perSession: 5, log: null };
// A season takes its places and pressures from the region it's laid over. The Banners' own are for a Crown Spread.
export const NAMES = {
  spade: ['a burned village', 'a frozen ford', 'latrine row', 'a pasture full of craters', 'the supply road', 'half a siege tower', 'a cache behind the surgeon\'s tent', 'the command tent', 'a watch-tower nobody likes', 'a keep held by old soldiers', 'the bone fields', 'a fortress with one gate', 'the Singing Wastes'],
  club: ['late pay', 'orders nobody sent', 'a blizzard, and another company', 'a better offer', 'a company changing its colors', 'camp fever', 'a raid on the supply road', 'two ideas of honor', 'a captured tribune', 'the Black Colonel\'s banner on the wrong field', 'a blood-feast', 'a high chief\'s game', 'every dropped sword getting up'],
  heart: ['a young cadet', 'a veteran sergeant', 'an Ecktorian banner-captain', 'a condotta broker', 'a clan emissary', "a war-chief's second son", 'the surgeon of the Red Book', 'the quartermaster', "a tribune's aide", 'the Black Colonel', 'a clan-mother', 'a high chief', 'the Bannerless One'],
  diamond: ['an emergency requisition', 'a dual contract', 'an honor dispensation', "a rider's pass", 'a safe-conduct token', 'a war-mark', "a surgeon's note", 'a cipher ring', "a captain's seal", 'a field promotion', 'a war-braid', 'a trading charter', 'the Bannerless word'],
};
export const WAYS = { forage: ['wits', 'insight'], road: ['wits', 'craft'], scout: ['wits', 'stealth'], hunt: ['wits', 'ranged'], drill: ['body', 'melee'], haul: ['body', 'endurance'], fire: ['presence', 'sway'], maps: ['wits', 'lore'], sing: ['presence', 'performance'], spell: ['wits', 'arcana'] };
const TOLD = { forage: 'finds what the last army missed', road: 'gets the wagons through', scout: 'counts the other camp', hunt: 'feeds forty', drill: 'drills them until dark', haul: 'takes a rope with everybody else', fire: 'sits at the fire where they grumble', maps: 'finds the old road', sing: 'gets them singing', spell: 'dries the powder with a word' };
const NEEDS = { spell: 'Spellcraft' };
const FOES = { 1: ['roadside', 'toughs', 'guards'], 2: ['bandits', 'knight', 'knights'], 3: ['knight', 'knights', 'knights'] };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function season(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), foes = FOES[{ I: 1, II: 2, III: 3 }[party.tier] || 2];
  const sworn = party.characters.some(c => c.patron === 'Myrmis');
  const t = { need, scenes: 0, done: 0, roster: people.length * 2, lost: 0, cohesion: 0, peak: 0, broke: 0, cold: 0, red: 0, won: 0, falls: 0, stones: 0, turned: 0, clean: 0, well: 0, both: 0 };
  people.forEach((p, i) => { p.matron = party.characters[i].patron === 'Myrmis'; });
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {};
  let sb = 0, sour = 0, unsaid = 0, beaten = false;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && (p.talents.has('Silver Tongue') || p.matron) ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const strike = (k, why) => { k = Math.min(k, t.roster); t.roster -= k; t.lost += k; if (!/home|walking/.test(why)) unsaid += k; if (k) say(`    ${k > 1 ? `${k} names` : 'A name'} off the roster${why}. ${t.roster} left.`); };
  const doubt = (k = 1) => {
    if (t.broke) return; t.cohesion += k; t.peak = Math.max(t.peak, t.cohesion);
    if (t.cohesion >= 6) { t.broke = 1; say('    Cohesion 6/6. In the morning half the tents are gone.'); strike(Math.floor(t.roster / 2), ', walking'); } else say(`    The camp goes quiet. Cohesion ${t.cohesion}/6.`);
  };
  const stand = which => {
    t.red++; for (const p of people) p.harm = Math.min(2, p.harm);
    const r = fight(people, load('scenarios', foes[which]), { banked: Math.min(4, sb) + sour * 2, terms: true }); sb = 0; t.falls += r.falls;
    for (const p of people) p.harm = Math.min(2, p.harm);
    const won = r.outcome === 'won' || r.outcome === 'talked'; if (won) t.won++; return won;
  };
  const stones = () => {
    doubt(); const dv = Math.min(5, 2 + unsaid); t.scenes++; t.stones += unsaid; unsaid = 0;
    if (sworn) { t.cohesion = Math.max(0, t.cohesion - 2); say(`  Bell Dawn. A stone for each, theirs as well, and the names go in the roll. Cohesion ${t.cohesion}/6.`); return; }
    const [p, w] = best(people, [['spirit', 'lore'], WAYS.sing]), r = test(p, w, dv);
    if (r === 'miss') { say(`  Bell Dawn. ${p.name} can't find the words.`); doubt(); } else { t.cohesion = Math.max(0, t.cohesion - 1); say(`  Bell Dawn. ${p.name} puts a stone on each and says who they were. Cohesion ${t.cohesion}/6.`); }
  };

  say(`♠ and ♣ from the country you're in, ${need} segments. ♥ ${the('heart')}. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Charter. ${cap('heart')} hires the company until the snow goes. ${t.roster} names on the roster.`);
  let turn = 0, stage = 1; say('The March.');
  while (stage <= 3 && turn < 60) {
    const i = turn++ % people.length, p = people[i], dv = 2 + stage; t.scenes++;
    const can = Object.entries(WAYS).filter(([k]) => !NEEDS[k] || p.talents.has(NEEDS[k]));
    const [way, w] = can.sort((x, y) => pool(p, y[1]) - pool(p, x[1]))[0], r = test(p, w, dv);
    ways[way] = (ways[way] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[way]}: ${r}. ${t.done}/${need}.`);
    if (r === 'partial') { if (t.cohesion >= 3 && t.roster > 4) strike(1, ', gone home'); else doubt(); }
    if (r === 'miss') doubt(); if (sb >= o.beats) { sb -= o.beats; doubt(); }
    if (t.done >= stage * need / 3) {
      const hurt = people.reduce((a, q) => a + q.harm, 0), fit = !beaten && hurt < people.length, red = o.hand === 'red' || (o.hand === 'read' && fit), both = !red && o.hand !== 'cold';
      t.scenes++;
      if (red) {
        const won = stand(stage - 1); say(`  ♣ Clash ${stage}. The Red Hand: you stand there yourselves, and ${won ? 'they break first' : "it isn't enough"}.`);
        beaten = !won; if (!won) { strike(2, ', covering you'); doubt(2); }
      } else {
        t[both ? 'both' : 'cold']++; const [q, v] = best(people.filter(z => !both || z.harm < 2).length ? people.filter(z => !both || z.harm < 2) : people, [WAYS.maps, WAYS.fire]), c = test(q, v, dv); say(`  ♣ Clash ${stage}. ${both ? 'Both Hands' : 'The Cold Hand'}: ${q.name} says who goes to the bad place${both ? ', and goes with them' : ''}: ${c}.`);
        strike((c === 'hit' ? 1 : 2) - both, ''); if (both) { q.harm = Math.min(3, q.harm + (c === 'hit' ? 1 : 2) - (sworn ? 1 : 0)); if (sworn) q.fatigue++; } if (c === 'miss') doubt();
      }
      stones(); rest(people);
      if (stage === 2) { t.scenes++; const take = o.turn && t.cohesion >= 3 && !t.broke; if (take) { t.turned = 1; sour = 1; t.cohesion -= 2; } say(`  The other side offers better terms. ${take ? 'You take them, and the men stop muttering' : 'You keep the charter you signed'}.`); }
      stage++;
    }
  }
  t.scenes++; const position = -t.broke;
  say(`The Last Field. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${t.roster} names left.`);
  if (kind === 'club') { t.well = Number(stand(2)); if (!t.well) strike(2, ''); stones(); }
  else {
    const talker = best(people, [WAYS.fire])[0], others = people.filter(p => p !== talker);
    const [p, w] = kind === 'spade' ? best(people, [WAYS.haul, WAYS.drill, WAYS.road]) : kind === 'heart' ? best(others, [['presence', 'insight'], ['spirit', 'insight'], ['spirit', 'lore']]) : best(people, [WAYS.maps, WAYS.fire]);
    const r = test(p, w, 4, position); t.well = Number(r !== 'miss'); if (r === 'partial') strike(1, ''); say(`  ${p.name}: ${r}.`);
  }
  t.clean = Number(t.well && !t.broke && t.lost <= people.length / 2);
  say(`  ${{ spade: ['The ground is held, and the ones who held it walk off it.', 'The ground is lost, and you know what it cost.'], heart: [`${cap('heart')} says the order was theirs, and picks up a stone.`, `${cap('heart')} pays you, and doesn't ask who is missing.`], club: ['The other banner goes down, and nobody cheers for long.', 'Your banner goes down.'], diamond: ['The other side sends to ask how you did it, and the company argues about telling them.', 'The other side sends to ask how you did it. They\'re laughing.'] }[kind][1 - t.well]}`);
  say(`  The roster is read out: ${t.roster} answer, and ${t.lost} don't. You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession + t.red * 0.2; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function seasons(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(season(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
