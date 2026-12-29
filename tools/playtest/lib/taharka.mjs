// A Taharkan climb from one hand of four cards: a guest off the last ship, three old houses that were
// guests once themselves, and the Council, before the monsoon turns and the ship has to go.
//
//   Spade    where they ask to stay       Heart    who has come ashore, or who vouches for them
//   Club     what's wrong with the road   Diamond  what they come away with, for next time
//
// Rules used
//   Taharka    the four card tables, the horse riddles, the cairns, the signal towers, and the old
//              houses on granted ground that keep words their homelands have revised
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - the wind holds for as many days as the timer has segments. The guest has three things they'd
//     rather not give up: a name, a song and a day they keep
//   - scenes are taken in turn, each character's own best way. A Success or a Partial marks 1. A Miss
//     loses a day. 2 Story Beats lose a day too
//   - `horse`: once before each house, somebody answers a horse's riddle: Wits + Insight, Wits + Lore or
//     Spirit + Insight at the road's DV. A Success saves 2 days, a Partial 1, and a Miss loses one. A
//     different one of them each time
//   - `ask`: once before each house, somebody asks how its founder came here: Wits + Lore, Presence +
//     Insight or Spirit + Lore. A different one each time. On a Success they know the story
//   - at each return of the Club there's a house, and they come in as a guest or as family (`way`)
//   - as a guest, a different one of them speaks each time: Presence + Sway, Presence + Performance,
//     Spirit + Lore or Wits + Lore at DV 4/5/5. On a Success the house will speak for the guest, and it
//     takes a day. On a Partial it will if they know its founder's story, and it takes 2 days. Without
//     the story a Partial is a Miss: a day, and the house won't, unless they come in as family after all
//   - as family there's no roll and no day, and one of the three things is crossed out
//   - `read` goes as a guest while there are more days than houses still to see, and comes in as family
//     at one house at most
//   - the ending is DV 4, 1 Position better if all three houses speak, and 1 worse for each that won't,
//     for two or more things left behind, and if the wind has gone
//   - `clean` is three houses speaking, at least two things kept, and the ship not gone. `whole` is that
//     with all three kept
import { roll, seed, rnd, missed } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { horse: true, ask: true, way: 'read', beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['a coffee terrace', 'a rock-chapel', 'the high pass', "the king's stable", 'a spice warehouse', 'the monsoon wharf', 'the Council hall', 'the horse cemetery', 'a signal tower', 'the coastal tongue school', "the spirit-healer's observatory", 'the pass where an army froze', "the king's tomb"],
  heart: ['a horse trader', 'a Ridge-Watcher captain', 'a spice merchant', 'a Council envoy', 'a coffee farmer', 'a monsoon captain', 'a pass guide', 'a Covenant judge', 'a horse lord', 'the spirit-healer', 'the pass spirit', 'the king, offstage', 'an heir who trades horses'],
  club: ['a landslide', 'horse sickness', 'a dead king', 'merchants who are not merchants', 'coffee blight', 'a late monsoon', 'a warehouse fire', 'a word that means two things', 'a pass schedule sold', "the pass spirit's warning", 'a split Council', 'the end of a horse line', 'the ancestors awake'],
  diamond: ['a horse-bond', 'a pass-stone', 'a coffee measure', "a Ridge-Watcher's horn", 'a letter of credit', 'a Council verdict', 'the monsoon schedule', 'a phrasebook in knots', "a horse lord's favor", 'a route in frost', "the spirit-healer's drum", 'a bone seal', "the king's blessing"],
};
const HOUSES = ['the Everflame house', 'the house of the Pereshi Fire', 'the Covenant house'], THINGS = ['the name', 'the song', 'the day they keep'];
export const WAYS = { toll: ['presence', 'sway'], chant: ['presence', 'performance'], coast: ['presence', 'deception'], tower: ['wits', 'insight'], graves: ['wits', 'lore'], harness: ['wits', 'craft'], goats: ['wits', 'stealth'], hunt: ['wits', 'ranged'], cairn: ['spirit', 'lore'], sick: ['spirit', 'insight'], mules: ['body', 'endurance'], scree: ['body', 'athletics'], raiders: ['body', 'melee'], snow: ['wits', 'arcana'] };
const TOLD = { toll: "drinks a toll-keeper's second cup", chant: 'sings the mules up in somebody else\'s language', coast: 'is from the next valley, naturally', tower: 'reads the fires on the next ridge', graves: 'knows whose cairn that is', harness: 'mends the harness', goats: 'takes the goat walk around', hunt: 'brings down something for the pot', cairn: 'leaves tobacco at the cairn, and a story', sick: 'slows down for the one who can\'t breathe', mules: 'walks at the head of the mules', scree: 'crosses the slide with a rope', raiders: 'stands in the narrow part', snow: 'asks the snow to wait' };
const NEEDS = { snow: 'Spellcraft' };
const HORSE = [['wits', 'insight'], ['wits', 'lore'], ['spirit', 'insight']], ASK = [['wits', 'lore'], ['presence', 'insight'], ['spirit', 'lore']], SPEAK = [['presence', 'sway'], ['presence', 'performance'], ['spirit', 'lore'], ['wits', 'lore']];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function climb(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club);
  const t = { need, scenes: 0, done: 0, days: need, saved: 0, lost: 0, asked: 0, speak: 0, taken: 0, gone: 0, well: 0, clean: 0, whole: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, spoke = new Set(), rode = new Set(), heard = new Set();
  let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const wind = (k, why) => { t.days = Math.max(0, t.days + k); if (k > 0) t.saved += k; else t.lost -= k; say(`    ${why} ${t.days} days of wind.`); };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; wind(-1, 'The road closes until morning.'); } };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Wharf. Somebody has come in on the last ship, with a faith nobody here has heard of, asking for a piece of ground. ${cap('spade')}, if it can be had. ${cap('heart')} will put in a word. There are ${t.days} days of wind.`);
  let stage = 1, go = 0, rodeNow = false, askedNow = false, easier = 0;
  while (stage <= 3 && go < 90) {
    const i = go++ % people.length, p = people[i], dv = 2 + stage; t.scenes++;
    if (o.horse && !rodeNow) { rodeNow = true; go--; const [q, w] = best(people.filter(z => !rode.has(z)), HORSE), r = test(q, w, dv); rode.add(q); say(`  ${q.name} answers a horse: ${r}.`); if (r === 'hit') wind(2, 'It will carry them.'); else if (r === 'partial') wind(1, 'It will carry the baggage.'); else wind(-1, 'It was not the answer.'); spill(); continue; }
    if (o.ask && !askedNow) { askedNow = true; go--; const [q, w] = best(people.filter(z => !heard.has(z)), ASK), r = test(q, w, dv); heard.add(q); say(`  ${q.name} asks how the founder of ${HOUSES[stage - 1]} came here: ${r}.`); if (r === 'hit') { easier = 1; t.asked++; say('    On foot, and at night, and somebody opened the door.'); } spill(); continue; }
    const [k, w] = Object.entries(WAYS).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0], r = test(p, w, dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${t.done}/${need}.`); if (missed(r)) wind(-1, 'That was a day.'); spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; const house = HOUSES[stage - 1], take = why => { say(`    ${why} ${THINGS[t.taken][0].toUpperCase() + THINGS[t.taken].slice(1)} stays here.`); t.taken++; t.speak++; };
      say(`  ♣ ${house[0].toUpperCase() + house.slice(1)}.`);
      if (o.way === 'family' || (o.way === 'read' && !t.taken && t.days <= 4 - stage)) take('They take the words of the house for their own, and the house will speak for them by supper.');
      else {
        const [q, v] = best(people.filter(z => !spoke.has(z)), SPEAK), r2 = test(q, v, Math.min(5, 3 + stage)); spoke.add(q);
        say(`    ${q.name} speaks for the guest, as a guest: ${r2}.`);
        if (r2 === 'hit') { t.speak++; wind(-1, 'They will speak for them.'); }
        else if (r2 === 'partial' && easier) { t.speak++; wind(-2, 'They hesitate, and are told their own story back, and they will.'); }
        else { wind(-1, r2 === 'partial' ? 'Not as a stranger, they won\'t.' : 'They won\'t.'); if (o.way === 'read' && !t.taken) take('Unless they come in as family.'); }
      }
      spill(); rest(people); rodeNow = askedNow = false; easier = 0; stage++;
    }
  }
  t.scenes++; t.gone = Number(!t.days); const shut = 3 - t.speak, position = (shut ? 0 : 1) - shut - (t.taken >= 2 ? 1 : 0) - t.gone;
  say(`Adur-Gah. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${t.speak} of three houses will speak.${t.gone ? ' The wind has turned, and the ship went with it.' : ''}`);
  const talker = best(people, [WAYS.toll])[0], others = people.filter(p => p !== talker);
  const [p, w] = kind === 'spade' ? best(people, [WAYS.mules, WAYS.harness, WAYS.cairn]) : kind === 'heart' ? best(others, [WAYS.sick, WAYS.tower, ['presence', 'insight']]) : kind === 'club' ? best(people, [WAYS.mules, WAYS.raiders, WAYS.scree]) : best(people, [WAYS.toll, WAYS.chant, WAYS.graves]);
  const r = test(p, w, 4, Math.max(-3, position)), ok = r !== 'miss'; say(`  ${p.name}: ${r}.`);
  t.well = Number(ok); t.clean = Number(ok && !shut && t.taken < 2 && !t.gone); t.whole = Number(t.clean && !t.taken);
  say(`  ${{ spade: ['Somebody paces out the ground, and the first stone is a neighbor\'s.', 'They get the ground. It floods.'], heart: [`${cap('heart')} drinks a second cup with them, and does not get up.`, `${cap('heart')} is sorry, and means it.`], club: ['It comes, and the new house is where people go.', 'It comes, and the new house is who people blame.'], diamond: ['The grant is read aloud, and it has the old words in it.', 'The grant is read aloud, in the corrected version.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function climbs(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(climb(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
