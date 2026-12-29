// A Fharan well from one hand of four cards: eight cups of water, three guests who want nine between
// them, and three pots of coffee.
//
//   Spade    where the well is            Heart    whose well it is, or who's asking
//   Club     what's wrong with the day    Diamond  what they come away with, for next time
//
// Rules used
//   Fhara      the four card tables, and the three cups: the first is owed to everybody, the second is
//              the talking, the third is the contract. The cushion nobody takes
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - there are eight cups in the well until morning. The dying want 2, the thirsty 3 and the man with
//     beasts 4, in any order. One of the three doesn't keep the third cup, and nobody knows which
//   - scenes are taken in turn, each character's own best way. A Success or a Partial marks 1. A Miss
//     spills a cup. 2 Story Beats, and somebody else comes in from the sun, and is owed one
//   - `look`: once before each pot, somebody looks for water: Wits + Lore, Spirit + Lore, Wits + Craft or
//     Body + Endurance at the day's DV. A Success finds 2 cups, a Partial 1. A Miss spills one
//     A different one of them each time
//   - `watch`: once before each pot, somebody watches the guest: Wits + Insight, Presence + Insight or
//     Wits + Lore. A different one each time. On a Success they know if this
//     one keeps the third cup, and once they've found the one who doesn't they know about the others
//   - at each return of the Club a pot is made for one guest, and a different one of them pours. The
//     talking is Presence + Sway, Presence + Performance, Presence + Insight or Spirit + Insight at DV
//     4/5/5. A Success, and the guest asks for two less, though never less than one. On a Partial they ask for what they asked. A
//     Miss, and it's one more
//   - `third`: then they stop at two or pour the third. At two, the guest drinks and goes, and nothing
//     holds, and by morning they want one more, unless they know they've been seen through. With the
//     third it holds, and somebody who keeps it sends back a cup. Somebody who doesn't comes back in the night for 2
//   - in the morning the claims are paid in turn. Anybody the water doesn't reach goes without
//   - the ending is DV 4, 1 Position better if there's a cup left for the cushion, and 1 worse for each
//     guest who went without, for a broken third cup, and for two or more left at the second
//   - `clean` is everybody watered, a cup for the cushion, and no third cup broken. `settled` is that
//     with both the others bound
import { roll, seed, rnd, missed } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { look: true, watch: true, third: 'known', cups: 8, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['a well-court', 'the coffee bazaar', 'a date grove', 'the dry riverbed', 'a tent court', 'the Three Wells', 'the salt pan', 'the unlit lighthouse', 'the ninth palm', "a well-keeper's hut", 'the coffee warehouse', "the judge's archive", 'the First Well'],
  heart: ['a well-judge', 'a coffee-house poet', 'a caravan master', 'a water-scribe', 'a date merchant', 'a sheikh', 'a neighbor in the well', 'a camel-breeder', 'a salt carrier', "a drowned keeper's ghost", 'a coffee-roaster', 'a hooded guardian', 'the first keeper'],
  club: ['a dead keeper', 'a refused cup', 'two claims on one spring', 'date blight', 'the khamsin', 'a forged seal', 'stray elephants', 'a mirage', 'a knot somebody recognizes', 'an offended neighbor', 'a fire in the coffee house', 'a forged verdict', 'a well that was not there yesterday'],
  diamond: ['a water-share', 'a caravan court writ', "a judge's dipper", 'a chipped cup', 'a date-palm seed', "a sheikh's key", 'a cup-book', 'a rope collar', "a neighbor's boon", "a drowned keeper's cup", "a roaster's drum", "the ninth palm's date", "the First Well's water"],
};
const GUESTS = { dying: 2, thirsty: 3, beasts: 4 }, WHO = { dying: 'the dying man, and the son who carried him', thirsty: 'the thirsty, eleven of them', beasts: 'the man with beasts' };
export const WAYS = { host: ['presence', 'sway'], verse: ['presence', 'performance'], bluff: ['presence', 'deception'], listen: ['wits', 'insight'], tablets: ['wits', 'lore'], rope: ['wits', 'craft'], still: ['wits', 'stealth'], hunt: ['wits', 'ranged'], neighbors: ['spirit', 'lore'], sit: ['spirit', 'insight'], shade: ['body', 'endurance'], beasts: ['body', 'athletics'], gate: ['body', 'melee'], mirage: ['wits', 'arcana'] };
const TOLD = { host: 'asks after everybody\'s mother', verse: 'recites, and the price of the verse is quiet', bluff: 'says the well is deeper than it is', listen: 'notices who has not looked at the water', tablets: 'reads out whose well this was', rope: 'mends the rope before it goes', still: 'sees who fills a skin behind the wall', hunt: 'brings something back for the pot', neighbors: 'says by your leave, and waits for it', sit: 'sits with the one who is dying', shade: 'rigs the canvas and holds the pole', beasts: 'walks forty camels away from the smell of it', gate: 'stands by the bucket', mirage: 'makes the light behave' };
const NEEDS = { mirage: 'Spellcraft' };
const LOOK = [['wits', 'lore'], ['spirit', 'lore'], ['wits', 'craft'], ['body', 'endurance']], WATCH = [['wits', 'insight'], ['presence', 'insight'], ['wits', 'lore']], TALK = [['presence', 'sway'], ['presence', 'performance'], ['presence', 'insight'], ['spirit', 'insight']];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function well(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), order = Object.keys(GUESTS);
  for (let i = 2; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const false3 = order[Math.floor(rnd() * 3)], claims = [];
  const t = { need, scenes: 0, done: 0, cups: o.cups, found: 0, spilled: 0, knew: 0, thirds: 0, broken: 0, seconds: 0, dry: 0, left: 0, settled: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, poured = new Set(), sought = new Set(), seen = new Set();
  let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const water = (k, why) => { t.cups = Math.max(0, t.cups + k); if (k > 0) t.found += k; else t.spilled -= k; say(`    ${why} ${t.cups} cups.`); };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; water(-1, 'Somebody else comes in from the sun, and is owed a cup.'); } };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`Three Guests. ${cap('spade')}, and ${the('heart')}, and ${the('club')}. There are eight cups in the well until morning. The dying want two, the thirsty three, and the man with beasts four.`);
  let stage = 1, go = 0, looked = false, watched = false, known = null, caught = false;
  while (stage <= 3 && go < 90) {
    const i = go++ % people.length, p = people[i], dv = 2 + stage, g = order[stage - 1]; t.scenes++;
    if (o.look && !looked) { looked = true; go--; const [q, w] = best(people.filter(z => !sought.has(z)), LOOK), r = test(q, w, dv); sought.add(q); say(`  ${q.name} goes looking for water: ${r}.`); if (r === 'hit') water(2, 'There is some.'); else if (r === 'partial') water(1, 'There is a little.'); else water(-1, 'And drops the jar.'); spill(); continue; }
    if (o.watch && !watched) { watched = true; go--; const [q, w] = best(people.filter(z => !seen.has(z)), WATCH), r = test(q, w, dv); seen.add(q); say(`  ${q.name} watches ${WHO[g]}: ${r}.`); if (r === 'hit') { known = g !== false3; if (!known) caught = true; t.knew++; say(`    ${known ? 'This one keeps the cup.' : 'This one has lifted a third cup before, and put it down, and gone home and slept.'}`); } spill(); continue; }
    const [k, w] = Object.entries(WAYS).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0], r = test(p, w, dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${t.done}/${need}.`); if (missed(r)) water(-1, 'A cup goes on the sand.'); spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; const d = Math.min(5, 3 + stage), left = people.filter(q => !poured.has(q)), [q, v] = best(left, TALK), r2 = test(q, v, d); poured.add(q);
      let ask = Math.max(1, GUESTS[g] + (r2 === 'hit' ? -2 : r2 === 'miss' ? 1 : 0));
      say(`  ♣ ${q.name} makes a pot for ${WHO[g]}. One cup. Then the second, and the talking: ${r2}. They'll take ${ask}.`);
      if (caught && g !== false3) known = true;
      const pour = o.third === 'always' || (o.third === 'known' && known === true) || (o.third === 'trust' && known !== false);
      if (pour) { t.thirds++; if (g === false3) { t.broken++; say('    The third cup, and it is lifted.'); } else { ask--; say('    The third cup, and it is meant. They send a cup back.'); } }
      else { t.seconds++; if (g !== false3 || known !== false) ask++; say(`    Two cups. Not today, friend.${known === false ? ' They both know why.' : ' Nothing holds, and they will want one more by morning.'}`); }
      claims.push({ g, ask, broke: pour && g === false3 }); spill(); rest(people); looked = watched = false; known = null; stage++;
    }
  }
  for (const c of claims) if (c.broke) water(-2, 'In the night somebody comes back with skins, quietly, because it was only coffee.');
  for (const c of claims) { if (t.cups >= c.ask) t.cups -= c.ask; else { t.dry++; say(`  The water doesn't reach ${WHO[c.g]}.`); t.cups = 0; } }
  t.scenes++; t.left = t.cups; const position = (t.left ? 1 : 0) - t.dry - t.broken - (t.seconds >= 2 ? 1 : 0);
  say(`The Morning. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${t.left ? `${t.left} left, and one of them is for the cushion.` : 'Nothing left for the cushion.'}`);
  const talker = best(people, [WAYS.host])[0], others = people.filter(p => p !== talker);
  const [p, w] = kind === 'spade' ? best(people, [WAYS.neighbors, WAYS.shade, WAYS.rope]) : kind === 'heart' ? best(others, [WAYS.sit, WAYS.listen, ['presence', 'insight']]) : kind === 'club' ? best(people, [WAYS.shade, WAYS.gate, WAYS.beasts]) : best(people, [WAYS.host, WAYS.verse, WAYS.tablets]);
  const r = test(p, w, 4, Math.max(-3, position)), ok = r !== 'miss'; say(`  ${p.name}: ${r}.`);
  t.well = Number(ok); t.clean = Number(ok && !t.dry && t.left > 0 && !t.broken); t.settled = Number(t.clean && t.thirds === 2);
  say(`  ${{ spade: ['By the afternoon the water is up to the old mark, and nobody has drawn that high in years.', 'By the afternoon the water is up, and it is bitter.'], heart: [`${cap('heart')} pours for you, and it's three.`, `${cap('heart')} pours for you, and stops at two.`], club: ['It hits the canvas after midnight, and all three guests are hauling on the same rope.', 'It hits the canvas after midnight, and there aren\'t enough hands on the rope.'], diamond: ['Somebody writes down how it was divided, beside the water-rights, on the same page.', 'Somebody writes down how it was divided, and leaves out a name.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function wells(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(well(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
