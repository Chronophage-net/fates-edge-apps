// A Zakov run from one hand of four cards: a prize, a run on the tide with three boardings, and
// getting everybody off the pier.
//
//   Spade    where the prize is           Heart    who wants it, or has it
//   Club     who comes over the rail      Diamond  what they come away with, for next time
//
// Rules used
//   Zakov      the four card tables, the Tide Timer (Low, Flood, Slack, Ebb), "low water for killing,
//              flood water for trading, slack for negotiation", and Weight (0-3)
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//   The suite  a deck that's held is a whole fight
//   Zakov      an Event is one more deck: hold it, or swing at DV 5, which costs a rope even on a
//              Success. `pier`: 'read' holds with three fighters or 6 armor between them, else swings
//
// Our own calls, where the books leave it to the table
//   - each player names a rope, a way out that's already there. Scenes are taken in turn, each
//     character's own best way, and the tide turns after each. Work that suits the water is a DV
//     easier. A Success or a Partial marks 1. A Miss and 2 Story Beats mark Weight, and so does a
//     Partial against the water
//   - Weight 3 is called in: a rope is gone, and Weight goes back to 0
//   - each return of the Club is a boarding. `deck`: 'hold' fights it. A win keeps everything and
//     marks Weight, twice if they've held a deck before, a loss costs a rope and 2 from the timer. 'swing' is everybody away at once, one
//     of them leading, at DV 3/4/5: Body + Athletics, Wits + Stealth or Presence + Deception. A
//     Success keeps the rope and clears 1 Weight, a Partial spends it, a Miss spends it, leaves 1 from the timer behind
//     and takes 1 Harm. Nobody leads twice while there's somebody else fit to. 'read' does whichever
//     suits them: swing with a pool of the DV + 2 or more, else hold while they're fit and winning
//   - after the second boarding somebody offers a coin that tastes of brine. `coin`: taken with this
//     many ropes or fewer. It clears Weight and finds 2 ropes, and it isn't free
//   - at the end two ropes get off everybody and the prize. With one it's people or prize, and they
//     choose the people. With none the ending is 1 Position worse as well
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd } from './rules.mjs';
import { load, muster } from './data.mjs';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { deck: 'read', pier: 'read', coin: 1, tide: true, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the Salt Wharf', 'Bone-Yard Beach', "the Smuggler's Gate", 'the Shallows', 'the Dregs Quarter', 'the Iron Pier', "the Crow's Roost", 'the Black Bazaar', 'the Rigging Road', 'the Sunken Quarter', 'the Crimson Docks', 'Anchorhead', "the Serpent's Spine"],
  heart: ['a dock-rat', 'a fence', 'the Water-Grandfather', 'a corsair lieutenant', 'the dock-master', 'a smuggler captain', 'the Drowned Bride', 'an exiled admiral', 'the Pirate Queen', 'the Silent Syndicate', "the Kraken's Tongue", 'the Salt Prince', 'the Drowned Admiral'],
  club: ['the tide turning early', 'a boarding action', 'a cursed cargo', 'a storm', 'a double-cross', "the Prince's levy", 'a plague ship', "the Deathless Captain's needle", 'a kraken', 'a broken pact', 'a syndicate split', 'a naval blockade', 'half the city going under'],
  diamond: ["a smuggler's token", 'a forged manifest', 'a safe berth', "a corsair's charter", "the Drowned Bride's comb", 'the Black Roll', 'salvage rights', 'a lighthouse key', 'a weight-marker', "the Queen's blessing", "the Kraken's favor", "the Prince's coin", "the Serpent's Mark"],
};
export const TIDES = ['low water', 'flood', 'slack', 'ebb'];
export const WAYS = { // the last entry is the water it suits
  sneak: ['wits', 'stealth', 0], lift: ['body', 'melee', 0], wade: ['body', 'endurance', 0],
  trade: ['wits', 'lore', 1], forge: ['wits', 'craft', 1], bluff: ['presence', 'deception', 1],
  parley: ['presence', 'sway', 2], listen: ['wits', 'insight', 2], shanty: ['presence', 'performance', 2],
  climb: ['body', 'athletics', 3], shoot: ['wits', 'ranged', 3], omen: ['spirit', 'lore', 3], fog: ['wits', 'arcana', 3],
};
const TOLD = { sneak: 'goes in under the pilings', lift: 'takes a padlock off with a cutlass', wade: 'walks across the bottom, breathing through a reed', trade: 'knows what that crate is really worth', forge: 'makes a manifest while they wait', bluff: 'is the harbor inspector', parley: 'buys the right man a drink', listen: 'hears which crew is short a hand', shanty: 'gets the whole tavern singing, and the guards too', climb: 'goes up the ratlines with it', shoot: 'puts out a lantern from the yard', omen: 'pours the first cup for the Grandfather', fog: 'asks the fog in' };
const NEEDS = { fog: 'Spellcraft' };
const FOES = { 1: ['roadside', 'toughs', 'guards'], 2: ['bandits', 'knight', 'knights'], 3: ['knight', 'knights', 'knights'] };
// three who can fight, or plenty of armor. Below that, the last deck is lost nearly every time
const soldiers = ps => ps.filter(p => Math.max(p.body + (p.skills.melee || 0), p.wits + (p.skills.ranged || 0)) >= 6).length >= 3 || ps.reduce((a, p) => a + p.armor, 0) >= 6;
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function run(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), foes = FOES[{ I: 1, II: 2, III: 3 }[party.tier] || 2];
  const t = { need, scenes: 0, done: 0, ropes: people.length, low: people.length, weight: 0, called: 0, held: 0, won: 0, swung: 0, left: 0, falls: 0, coin: 0, away: 0, suited: 0, turns: 0, prize: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {};
  let sb = 0, beaten = false, water = 0; const led = new Set();
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const cover = parallelJobs('zakov', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const rope = (k, why) => { t.ropes = Math.max(0, t.ropes + k); t.low = Math.min(t.low, t.ropes); say(`    ${why} Ropes: ${t.ropes}.`); };
  const owe = () => { t.weight++; if (t.weight >= 3) { t.weight = 0; t.called++; rope(-1, 'Weight 3, and the Syndicate calls it in.'); } else say(`    Somebody here is owed. Weight ${t.weight}.`); };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; owe(); } };
  const deck = which => {
    for (const p of people) p.harm = Math.min(2, p.harm);
    const r = fight(people, load('scenarios', foes[which]), { banked: Math.min(4, sb), terms: true }); sb = 0; t.falls += r.falls;
    for (const p of people) p.harm = Math.min(2, p.harm);
    return r.outcome === 'won' || r.outcome === 'talked';
  };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Prize. It's at ${the('spade')}, and ${the('heart')} wants it. Everybody names a rope. Ropes: ${t.ropes}.`);
  let stage = 1, turn = 0; const todo = [];
  while (stage <= 3 && turn < 90) {
    // whoever suits the water goes next, out of those who haven't gone this round
    if (!todo.length) todo.push(...people.keys());
    const reach = i => Object.entries(WAYS).filter(([x]) => !NEEDS[x] || people[i].talents.has(NEEDS[x])).map(([k, w]) => ({ i, k, w, v: pool(people[i], w) + (o.tide && w[2] === water ? 2 : 0) })).sort((a, b) => b.v - a.v)[0];
    const go = todo.map(reach).sort((a, b) => b.v - a.v)[0], p = people[go.i], fits = go.w[2] === water && o.tide, dv = 2 + stage - (fits ? 1 : 0);
    todo.splice(todo.indexOf(go.i), 1); turn++; t.scenes++; t.turns++; if (fits) t.suited++;
    const r = test(p, go.w, dv); ways[go.k] = (ways[go.k] || 0) + 1; tries[go.i]++; if (r !== 'miss') { t.done++; share[go.i]++; }
    say(`  At ${TIDES[water]}, ${p.name} ${TOLD[go.k]}: ${r}. ${t.done}/${need}.`); water = (water + 1) % 4;
    if (r === 'miss' || (r === 'partial' && !fits)) owe(); spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; const hurt = people.reduce((a, q) => a + q.harm, 0), free = people.filter(q => !led.has(q) && q.harm < 2);
      const [q, w] = best(free.length ? free : people, [WAYS.climb, WAYS.sneak, WAYS.bluff]), fit = !beaten && hurt < people.length;
      const hold = t.ropes < 1 || o.deck === 'hold' || (o.deck === 'read' && fit && pool(q, w) < 4 + stage);
      say(`  ♣ ${cap('club')}, and they come over the rail. Boarding ${stage}.`);
      if (hold) { t.held++; const won = deck(stage - 1); beaten = !won; if (won) { t.won++; say("    You hold the deck, and somebody's cousin is in the water."); owe(); if (t.won > 1) owe(); } else { t.done = Math.max(0, t.done - 2); rope(-1, 'You lose the deck, and go over the side.'); } }
      else {
        t.swung++; led.add(q); const c = test(q, w, 2 + stage, cover(stage, q)); say(`    ${q.name} ${w[1] === 'athletics' ? 'cuts the halyard, and everybody goes' : w[1] === 'stealth' ? 'has you over the far side before the lantern swings back' : 'tells them it was the other ship'}: ${c}.`);
        if (c === 'hit') { t.weight = Math.max(0, t.weight - 1); } else if (!cover.use(stage, 'The escape crew keeps a rope open')) rope(-1, "That rope won't be there again."); if (c === 'miss') { t.done = Math.max(0, t.done - 1); t.left++; q.harm = Math.min(3, q.harm + 1); say('    Something is left behind on the deck.'); }
      }
      spill(); rest(people);
      if (stage === 2) { t.scenes++; const take = t.ropes <= o.coin; if (take) { t.coin = 1; t.weight = 0; rope(2, 'You take the coin. It tastes of brine.'); } else say("  Somebody offers a coin that tastes of brine. You let it lie."); }
      stage++;
    }
  }
  t.scenes++; let ok, position = t.ropes ? 0 : -1;
  say(`The Pier. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. Ropes: ${t.ropes}.`);
  const [leader, how] = best(people, [WAYS.climb, WAYS.sneak, WAYS.bluff]);
  const away = kind === 'club' && (o.pier === 'swing' || (o.pier === 'read' && !soldiers(people)));
  if (away) {
    t.away = 1; const r = test(leader, how, 5, position); ok = r !== 'miss'; say(`  They come over the rail once more, and ${leader.name} gets everybody away: ${r}.`);
    rope(-1, 'The last swing always costs a rope.'); if (r === 'partial') rope(-1, 'And another on the way out.');
  } else if (kind === 'club') ok = deck(2);
  else {
    const talker = best(people, [WAYS.parley])[0], others = people.filter(p => p !== talker);
    const [p, w] = kind === 'spade' ? best(people, [WAYS.climb, WAYS.sneak, WAYS.wade]) : kind === 'heart' ? best(others, [['presence', 'insight'], ['spirit', 'insight'], WAYS.shanty, WAYS.omen]) : best(people, [WAYS.parley, WAYS.bluff, WAYS.trade]);
    const r = test(p, w, 4, position); ok = r !== 'miss'; say(`  ${p.name}: ${r}.`); if (r === 'partial') rope(-1, 'It costs you one on the way out.');
  }
  t.prize = Number(ok && t.ropes >= 2); t.well = Number(ok); t.clean = Number(t.prize && !t.coin);
  say(`  ${ok ? (t.ropes >= 2 ? 'Everybody gets off, and so does the prize.' : 'Everybody gets off. The prize stays on the pier.') : 'You get off, wet through, with somebody else\'s flag over the prize.'}`);
  say(`  ${{ spade: [`The water closes over ${the('spade')}, or doesn't, and either way you've been inside.`, `${cap('spade')} keeps what it had.`], heart: [`${cap('heart')} puts a hand on the last rope, and holds it for you.`, `${cap('heart')} watches you go, and doesn't wave.`], club: ['They go home in your boat, and you go home in theirs.', 'They have the harbor tonight.'], diamond: ['By morning there is a new custom on the docks, and it has your name on it.', 'The custom of the port is what it was.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession + t.held * 0.2; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function runs(party, options = {}, count = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= count; i++) for (const [k, v] of Object.entries(run(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / count;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / count; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / count;
  }
  return sum;
}
