// A Tulkani circle that has stayed too long, from one hand of four cards: a broken wheel, six knots on an
// old cord, somebody they're waiting for, and a visitor at the edge of the light.
//
//   Spade    where the circle is          Heart    who they're waiting for
//   Club     why the wheel isn't mended   Diamond  what they come away with, for next time
//
// Rules used
//   Tulkani    the four card tables, the seven nights and the two after them, the judge's cord, and the
//              visitor, who doesn't attack. It asks for a story it hasn't heard
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - it's the fifth night when they arrive. There are `knots` knots left on the oldest cord, each a
//     story somebody carried out of Khasurah
//   - scenes are taken in turn, each character's own best way. A Success or a Partial marks 1. On a Miss,
//     or for 2 Story Beats, a lantern dips, and there's somebody at the edge of the circle
//   - when it asks, `answer`: they let the judge untie a knot, or one of them goes to the edge and tells
//     it something: Presence + Performance, Presence + Insight, Spirit + Lore or Wits + Deception at the
//     night's DV, and nobody twice until everybody has been. On a Success it's a new
//     story, and the judge ties a new knot for it. On a Partial it goes away. On a Miss it takes two
//   - at each return of the Club the night's over, and a different one of them ties one of the three
//     strands they'll need, in any order: the place (Wits + Lore, Spirit + Lore or Wits + Craft), the
//     person (Presence + Insight, Spirit + Insight or Presence + Sway) or the thing they'd carry away
//     (Presence + Performance, Wits + Insight or Wits + Arcana), at DV 3/4/5. On a Success it's theirs
//     to tell. On a Partial it is, and it belongs to somebody by the fire as well, and that costs a
//     knot, or they leave it loose. On a Miss it's loose
//   - `tell` always goes to the edge, and always ties a Partial. `untie` never goes. `read` goes only if
//     somebody with 5 dice or more hasn't been, and ties a Partial while more than 4 knots are left
//   - the ending is DV 4, 1 Position better if all three strands are tied, 1 worse for each that isn't,
//     and 1 worse if half the knots have gone
//   - `clean` is all three tied, the cord no shorter than when they came, and the visitor satisfied
import { roll, seed, rnd, missed } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { knots: 6, answer: 'tell', brave: 5, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['a ring of nine wagons', 'a court on a carpet', 'the wagon with no wheels', "a cord-maker's stall", 'a crossroads', 'the ruts of an older circle', 'an oak hung with cords', 'a painted stone', 'a market that is only here today', 'a dry well full of paper', 'a post with eight notches', 'the wagon that is never hitched', 'a hill with a cave in it'],
  heart: ['a judge', 'a wagon-keeper', 'a story-seller', 'a man in a mask of cord', 'an exile with one knot', 'a cord-maker', 'a boy who watches the dark', 'the woman in the wagon', 'a merchant with bells', 'somebody seen at old circles', 'the first driver', 'a voice at midnight', 'a woman nobody remembers'],
  club: ['somebody who knows that cord', 'the lord at the edge of the light', 'a miscount', 'two promises that can\'t both be kept', 'a cracked hub', 'two judges', 'a stranger in the wrong wagon', 'a guard who wants a better one', 'an exile come back', 'a cut knot', 'a bribe', 'a merchant with nothing left', 'an open eye'],
  diamond: ['a bead', 'a cord for the door', 'a silk cord with a loose end', "the judge's own cord", 'a painted spoke', 'a pair of shears', 'a lantern', 'a map in knots', "a sleeper's candle", 'a mask', 'a page from the well', 'a bell', 'a road'],
};
export const WAYS = { rent: ['presence', 'sway'], fire: ['presence', 'performance'], stranger: ['presence', 'deception'], ask: ['presence', 'insight'], listen: ['wits', 'insight'], cords: ['wits', 'lore'], hub: ['wits', 'craft'], edge: ['wits', 'stealth'], pot: ['wits', 'ranged'], custom: ['spirit', 'lore'], sleeper: ['spirit', 'insight'], timber: ['body', 'endurance'], horses: ['body', 'athletics'], lantern: ['body', 'melee'], light: ['wits', 'arcana'] };
const TOLD = { rent: 'takes the lord some tea, and talks about his grandfather', fire: 'starts one everybody knows, and gets it wrong on purpose', stranger: 'says it\'s only the sixth night', ask: 'asks an old man how he met his wife', listen: 'notices who isn\'t laughing', cords: 'reads a cord, and asks before going on', hub: 'cuts a new spoke', edge: 'walks round the outside, and comes back', pot: 'brings something for the pot', custom: 'pours the first cup for whoever owns the ground', sleeper: 'sits by the wagon with no wheels, and says nothing', timber: 'drags an ash log out of the wood', horses: 'swims the horses', lantern: 'stands by the lantern', light: 'keeps the wicks burning' };
const NEEDS = { light: 'Spellcraft' };
const EDGE = [['presence', 'performance'], ['presence', 'insight'], ['spirit', 'lore'], ['wits', 'deception']];
const STRANDS = { place: [['wits', 'lore'], ['spirit', 'lore'], ['wits', 'craft']], person: [['presence', 'insight'], ['spirit', 'insight'], ['presence', 'sway']], thing: [['presence', 'performance'], ['wits', 'insight'], ['wits', 'arcana']] };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4), NIGHT = ['sixth', 'seventh', 'eighth'];

export function circle(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club);
  const t = { need, scenes: 0, done: 0, knots: o.knots, asked: 0, told: 0, tied: 0, loose: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, been = new Set(), tier = new Set(), open = new Set(Object.keys(STRANDS));
  let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const untie = k => { const was = t.knots; t.knots = Math.max(0, t.knots - k); if (was > t.knots) say(`    A knot comes undone, and nobody can say what it was. ${t.knots} left.`); };
  const asks = dv => {
    t.asked++; if (been.size === people.length) been.clear();
    const [q, w] = best(people.filter(p => !been.has(p)), EDGE), go = o.answer === 'tell' || (o.answer === 'read' && pool(q, w) >= o.brave);
    say('    A lantern dips. There\'s somebody at the edge of the circle.');
    if (!go) { untie(1); return; }
    been.add(q); t.told++; const r = roll(pool(q, w), -q.fatigue, dv, { boonFrom: q }).outcome; say(`    ${q.name} goes out to it, and tells it something: ${r}.`);
    if (r === 'hit') { t.knots++; say(`    The judge ties a new knot. ${t.knots} now.`); } else if (r === 'miss') untie(2);
  };
  const spill = dv => { while (sb >= o.beats) { sb -= o.beats; asks(dv); } };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Fifth Night. ${cap('spade')}, and a wagon with a broken wheel, and ${the('club')}. They should be going. They're waiting for somebody, and they won't say who. The judge lays four cards on the carpet. There are ${t.knots} knots left on the oldest cord.`);
  let stage = 1, go = 0;
  while (stage <= 3 && go < 90) {
    const i = go++ % people.length, p = people[i], dv = 2 + stage; t.scenes++;
    const [k, w] = Object.entries(WAYS).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0], r = test(p, w, dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${t.done}/${need}.`); if (missed(r)) asks(dv); spill(dv);
    if (t.done >= stage * need / 3) {
      t.scenes++; const left = people.filter(q => !tier.has(q)), [s, q, v] = [...open].map(x => [x, ...best(left, STRANDS[x])]).sort((a, b) => pool(b[1], b[2]) - pool(a[1], a[2]))[0], r2 = test(q, v, dv); tier.add(q); open.delete(s);
      say(`  ♣ The ${NIGHT[stage - 1]} night. ${q.name} ties ${{ place: 'the place', person: 'the person', thing: 'what you\'d carry away' }[s]}: ${r2}.`);
      if (r2 === 'hit') { t.tied++; say('    It holds.'); }
      else if (r2 === 'partial' && (o.answer === 'tell' || t.knots > 4)) { t.tied++; say('    It holds, and it was somebody else\'s first.'); untie(1); }
      else { t.loose++; say('    It won\'t hold.'); }
      spill(dv); rest(people); stage++;
    }
  }
  t.scenes++; const half = t.knots <= o.knots / 2, position = (t.loose ? 0 : 1) - t.loose - (half ? 1 : 0);
  say(`The Ninth Night. The wheel is mended, and nobody has hitched a horse. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${t.tied} tied, ${t.knots} knots on the cord. It asks.`);
  const [p, w] = best(people, kind === 'spade' ? [WAYS.custom, WAYS.cords, WAYS.fire] : kind === 'heart' ? [WAYS.ask, WAYS.sleeper, WAYS.fire] : kind === 'club' ? [WAYS.fire, WAYS.lantern, WAYS.edge] : [WAYS.fire, WAYS.cords, WAYS.listen]);
  const r = test(p, w, 4, Math.max(-3, position)), ok = r !== 'miss'; say(`  ${p.name} tells it: ${r}.`);
  t.well = Number(ok); t.clean = Number(ok && !t.loose && t.knots >= o.knots);
  say(`  ${{ spade: ['In the morning the grass has come up in the ruts.', 'In the morning there\'s a ring where nothing grows.'], heart: [`${cap('heart')} walks in out of the dark, and sits down, and asks what they missed.`, `${cap('heart')} doesn't come.`], club: ['It listens to the end. It laughs once, in the right place. The lanterns come up.', 'It listens to the end, and it has heard it.'], diamond: ['The judge ties a new knot, the first in a long time.', 'The judge holds the end of the cord, and can\'t think what she was going to do.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next one.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function circles(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(circle(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
