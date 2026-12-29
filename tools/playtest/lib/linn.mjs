// A Linn voyage from one hand of four cards: a boast in the hall, a crossing with three meetings on
// it, a deed, and the telling.
//
//   Spade    where the ship is bound      Heart    who comes along, and can say they saw it
//   Club     what's waiting on the water  Diamond  what they come away with, for next time
//
// Rules used
//   Linn       the four card tables, eight verses and never nine, and acting in front of witnesses
//   Linn: Mists and Iron   Doom-Naming, Declaring a Meeting, and Unsung, in a shorter form
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//   The suite  a meeting with people is a whole fight
//
// Our own calls, where the books leave it to the table
//   - scenes are taken in turn, each character's own best way. A Success or a Partial marks 1. A Miss
//     and 2 Story Beats mark Rough Water [4]
//   - before rolling, anybody may say aloud what they fear will happen to them, and do it the hard
//     way, 1 DV harder (5 at most). A Success is a plain verse about them. On a Partial it happens,
//     for 1 Harm, and that's a good verse. So is a Miss, for 2. `boast`: 'enough' boasts until
//     they've a verse, or a good one if nobody aboard can sing; 'always' and 'never' speak for
//     themselves. The saga holds eight verses, and a good one takes a plain one's place
//   - each return of the Club is a meeting. `meet`: 'out' goes to meet it, at 1 better Position. Four
//     of the Clubs are people, and that's a fight: a win is a verse for one of them, a loss is a good
//     verse for one, 2 off the timer and a mark. The rest are sea and law, and one of them stands in
//     the bow: Body + Endurance, Presence + Performance or Spirit + Lore at DV 3/4/5. A Success is a
//     verse and clears 1 Rough Water, a Partial a good verse and 1 Harm, a Miss a good verse, 2 Harm
//     and a mark. Nobody stands twice while there's somebody else fit to. 'wait' rides it out: Wits +
//     Insight, Wits + Craft or Body + Athletics. A Partial marks, a Miss marks and loses 1. 'read'
//     goes out unless they're hurt
//   - after the second meeting a priest offers to write it all down. `ink`: taken with this many left
//     out of the saga. Nothing can be lost from it then, and it's his
//   - the telling: Presence + Performance at DV 3, and 1 more for each of them who isn't in it (5 at
//     most). A Success tells it all. A Partial keeps the good verses and one plain one, and a Miss
//     only the good ones. Presence + Sway or Spirit + Lore will do, but a Success is only a Partial
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd, missed } from './rules.mjs';
import { load, muster } from './data.mjs';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { boast: 'enough', meet: 'read', ink: 2, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the Kelp-Skerry Gut', 'the tide-sheds', 'the Wave-Gate Reef', 'the Runestone Causey', 'the Herring-Stairs', 'the winter hall', 'the Mistlands maze', 'the boomed harbor', 'the Aberderrin Headland', 'the Dolmis waystation', 'the Thing-Holm', "the High Jarl's seat", 'the Whale-Road horizon'],
  heart: ['a net-wife', 'a steersman', 'a shipwright', 'an oar-master', 'a mist-pilot', 'a rival skald', 'a shield-band', 'a foster-son', 'a thing-speaker', "the Sea-Queen's Hand", 'the Sea-Queen', 'the High Jarl', 'the volva of the mist'],
  club: ['a black squall', 'fogfall', 'a lifted boom', 'a levy clash', 'a rumor of keel-rot', 'a feud token', "last winter's oath", 'channels that move', 'the Aberderrin race', 'fire-pots', 'a Thing injunction', 'a general muster', 'a ground-sea'],
  diamond: ['a harbor-mark', 'an oar-share', "a pilot's token", 'a wharf-right', 'a salvage claim', 'a Thing ruling', 'a raid-truce', 'a foster-bond', 'a herring allotment', 'an escort writ', "a queen's audience", "the High Jarl's pennon", 'a storm-oath rune'],
};
const PEOPLE = [3, 5, 9, 11]; // the Clubs with faces
export const WAYS = { row: ['body', 'endurance'], rig: ['body', 'athletics'], steer: ['wits', 'insight'], caulk: ['wits', 'craft'], stroke: ['presence', 'performance'], hearten: ['presence', 'sway'], read: ['spirit', 'lore'], chart: ['wits', 'lore'], hunt: ['wits', 'ranged'], ashore: ['wits', 'stealth'], board: ['body', 'melee'], wind: ['wits', 'arcana'] };
const TOLD = { row: 'takes the bench nobody wants', rig: 'goes up the mast in it', steer: 'takes her through the gap', caulk: 'stops a leak with somebody\'s good shirt', stroke: 'keeps the stroke', hearten: 'gets a frightened crew laughing', read: 'asks the sea what it wants', chart: 'knows whose skerry that was', hunt: 'takes a seal for the pot', ashore: 'goes in alone for water', board: 'breaks a boom-chain with an axe', wind: 'whistles up a wind' };
const NEEDS = { wind: 'Spellcraft' };
const FOES = { 1: ['roadside', 'toughs', 'guards'], 2: ['bandits', 'knight', 'knights'], 3: ['knight', 'knights', 'knights'] };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function voyage(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), foes = FOES[{ I: 1, II: 2, III: 3 }[party.tier] || 2], faces = PEOPLE.includes(hand.club);
  const t = { need, scenes: 0, done: 0, verses: 0, good: 0, unsung: 0, everybody: 0, boasts: 0, rough: 0, storm: 0, met: 0, fights: 0, won: 0, falls: 0, ink: 0, told: 0, lost: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, saga = []; // { who, good }
  let sb = 0; const stood = new Set();
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const cover = parallelJobs('linn', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const sung = p => saga.some(v => v.who === p), out = () => people.filter(p => !sung(p));
  const rough = () => { if (t.storm) return; t.rough++; if (t.rough >= 4) t.storm = 1; say(`    The water gets up. Rough Water ${t.rough}/4.`); };
  const verse = (p, good) => {
    if (saga.length >= 8) { const i = good ? saga.findIndex(v => !v.good) : -1; if (i < 0) return; saga.splice(i, 1); }
    saga.push({ who: p, good }); say(`    ${good ? 'A good verse' : 'A verse'}, and ${p.name} is in it. ${saga.length}/8.`);
  };
  const hurt = (p, k) => { p.harm = Math.min(3, p.harm + k); };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; rough(); } };
  const battle = which => {
    for (const p of people) p.harm = Math.min(2, p.harm);
    const r = fight(people, load('scenarios', foes[which]), { banked: Math.max(0, Math.min(4, sb) - 1), terms: true }); sb = 0; t.falls += r.falls; t.fights++;
    for (const p of people) p.harm = Math.min(2, p.harm);
    return r.outcome === 'won' || r.outcome === 'talked';
  };
  const singer0 = best(people, [WAYS.stroke]), skald = pool(...singer0) >= 6, firm = p => saga.some(v => v.who === p && (v.good || skald));

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Hall. The ship is bound for ${the('spade')}, and ${the('heart')} is coming along to see it. There's room in a saga for eight verses.`);
  let stage = 1, turn = 0;
  while (stage <= 3 && turn < 80) {
    const i = turn++ % people.length, p = people[i], dv = 2 + stage; t.scenes++;
    const [k, w] = Object.entries(WAYS).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0];
    const boast = o.boast !== 'never' && p.harm < 2 && (o.boast === 'always' || !firm(p)), r = test(p, w, boast ? Math.min(5, dv + 1) : dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${boast ? 'says what might go wrong, and ' : ''}${TOLD[k]}: ${r}. ${t.done}/${need}.`);
    if (boast) { t.boasts++; verse(p, r !== 'hit'); if (r !== 'hit') hurt(p, r === 'miss' ? 2 : 1); }
    if (missed(r)) rough(); spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; const sore = people.reduce((a, q) => a + q.harm, 0), go = o.meet === 'out' || (o.meet === 'read' && sore < people.length + 1);
      say(`  ♣ ${cap('club')}. Meeting ${stage}.`);
      if (go && faces) {
        t.met++; const won = battle(stage - 1), two = [...out(), ...people.filter(sung)].slice(0, 1); if (won) t.won++; say(`    You row out to meet them, and ${won ? 'they turn' : "they don't turn"}.`);
        for (const q of two) verse(q, !won); if (!won) { t.done = Math.max(0, t.done - 2); rough(); }
      } else if (go) {
        t.met++; const free = people.filter(q => !stood.has(q) && q.harm < 2), [q, v] = best(free.length ? free : people, [WAYS.row, WAYS.stroke, WAYS.read]), c = test(q, v, 2 + stage, 1 + cover(stage, q)); stood.add(q);
        say(`    ${q.name} stands in the bow${v[1] === 'performance' ? ' and sings at it' : ''}: ${c}.`); verse(q, c !== 'hit');
        if (c === 'hit') t.rough = Math.max(0, t.rough - 1); else if (c === 'miss' || !cover.use(stage, 'The landing party pulls the speaker clear')) hurt(q, c === 'miss' ? 2 : 1); if (c === 'miss') rough();
      } else {
        const [q, v] = best(people, [WAYS.steer, WAYS.caulk, WAYS.rig]), c = test(q, v, 2 + stage, cover(stage, q)); say(`    You wait it out behind a skerry, and ${q.name} keeps her off the rocks: ${c}.`);
        if (c !== 'hit') rough(); if (c === 'miss') t.done = Math.max(0, t.done - 1);
      }
      spill(); rest(people);
      if (stage === 2) { t.scenes++; const take = out().length >= o.ink; if (take) t.ink = 1; say(`  A priest of the Light has ink, and a dry book. ${take ? 'You let him write it down.' : 'You give him fish, and keep your verses.'}`); }
      stage++;
    }
  }
  t.scenes++; let ok, doer = null; const position = -t.storm;
  say(`The Deed. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}.`);
  if (kind === 'club') { ok = battle(2); doer = out()[0] || people[0]; say(`  You meet it at ${the('spade')}, in daylight: ${ok ? 'it turns' : 'it comes on'}.`); }
  else {
    const talker = best(people, [WAYS.hearten])[0], others = people.filter(p => p !== talker);
    const [p, w] = kind === 'spade' ? best(people, [WAYS.row, WAYS.steer, WAYS.rig]) : kind === 'heart' ? best(others, [['presence', 'insight'], ['spirit', 'insight'], WAYS.read, WAYS.stroke]) : best(people, [WAYS.hearten, WAYS.stroke, WAYS.chart]);
    const r = test(p, w, 4, position); ok = r !== 'miss'; doer = p; say(`  ${p.name}: ${r}.`); if (r !== 'hit') hurt(p, 1);
  }
  verse(doer, !ok);
  t.scenes++;
  const missing = out().length, [singer, a] = best(people, [WAYS.stroke]), [other, b] = best(people, [WAYS.hearten, WAYS.read]);
  const [teller, how, sings] = pool(singer, a) >= 5 ? [singer, a, true] : [other, b, false];
  const x = t.ink ? 'hit' : test(teller, how, Math.min(5, 3 + missing)), r = sings || t.ink || x === 'miss' ? x : 'partial'; t.told = Number(r === 'hit');
  if (r !== 'hit') {
    const good = saga.filter(v => v.good), plain = saga.filter(v => !v.good), keep = r === 'partial' ? plain.find(v => !good.some(g => g.who === v.who)) || plain[0] : null;
    t.lost = plain.length - (keep ? 1 : 0); saga.splice(0, saga.length, ...good, ...(keep ? [keep] : []));
  }
  t.verses = saga.length; t.good = saga.filter(v => v.good).length; t.unsung = out().length; t.everybody = Number(!t.unsung);
  say(`The Telling. ${t.ink ? 'The priest reads it, and every word is right, and nobody stamps.' : `${teller.name} stands up in the hall: ${r}.`} ${saga.length} verses. ${t.unsung ? `${out().map(p => p.name).join(' and ')} ${t.unsung > 1 ? "aren't" : "isn't"} in it.` : 'Everybody is in it.'}`);
  t.well = Number(ok); t.clean = Number(ok && !t.ink && !t.storm && !t.unsung);
  say(`  ${{ spade: [`They call ${the('spade')} something else now, and it's your name for it.`, `${cap('spade')} keeps its old name.`], heart: [`${cap('heart')} says: I was there.`, `${cap('heart')} says they were looking the other way.`], club: ['It came, and you were standing there when it did.', 'It came, and it went over you.'], diamond: ['There is a new line in the law, and it rhymes.', 'The law is as it was.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession + t.fights * 0.2; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function voyages(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(voyage(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
