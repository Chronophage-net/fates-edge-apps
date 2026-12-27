// A late monsoon in Ayokha, from one hand of four cards: eight baskets of seed, three nights when it might
// rain, and a fifth card nobody's allowed to look at.
//
//   Spade    where they're reading the sky from   Heart    whose fields they are
//   Club     what's making it harder              Diamond  what they know at the end, for next time
//
// Rules used
//   Ayokha   the four card tables, the late rains, the palace's calendar and the people who sell corrections
//   Compass  the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - the GM puts one more card face down. 2 to 4 and it rains on the first night, 5 to 7 on the second, 8
//     to 10 on the third. On a J, Q, K or A it won't rain until they've gone
//   - scenes are taken in turn, each character's own best way. A Success marks 1, and it's a sign. A
//     Partial marks 1. On a Miss, or for `beats` Story Beats, a basket is lost, to birds or damp or a clerk
//   - the Club returns at each third, and it's night. A different one of the crew each time says what they
//     think: Wits + Lore, Spirit + Insight, Wits + Insight, Spirit + Lore or Wits + Arcana, at DV 5, less
//     1 for each sign since the last one. On a Success they know whether it's tonight. On a Partial they
//     know, and it costs a basket to somebody who was listening. On a Miss they don't know
//   - then they choose how many baskets to put out. Rain, and those grow. No rain, and those are gone
//   - `trust`: `read` puts out everything on a yes, nothing on a no, and `hedge` when they don't know.
//     `calendar` puts it all out on the palace's date, the second night. `wait` puts nothing out
//   - when it rains, whatever's left goes in by hand with the water rising. Each of them has one go: Body +
//     Endurance, Body + Athletics, Spirit + Endurance or Wits + Craft, at DV 4. A Success gets a basket
//     in, and a Partial does and marks Fatigue
//   - if it doesn't rain while they're here, the baskets they've kept are as good as a harvest
//   - the ending is DV 4, 1 Position better with 6 or more, 1 worse with fewer than 4, and 1 worse again with
//     fewer than 2. `clean` is a good ending and `enough` baskets
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { trust: 'read', hedge: 3, beats: 3, enough: 6, perSession: 5, log: null };
export const NAMES = {
  spade: ['a market on stilts', 'the temple steps', 'a bridge that isn\'t always there', 'a silk village', 'a tower with no roof', 'the river court', 'a medium\'s hut', 'a covered well', 'a palace on pontoons', 'the top terrace', 'the bell tower', 'an old crossing', 'a still pool'],
  heart: ['a merchant with a hidden deck', 'a spirit-medium', 'Lady Malai', 'an astrologer', 'a rice farmer', 'a weaver', 'the bell-ringer', 'somebody wet, by a well', 'a king nobody sees', 'a king who worries about the rain', 'a wind with eyes', 'the keeper of the top terrace', 'a shadow on the water'],
  club: ['a flood from upstream', 'a rumor about silk', 'an offended well', 'a published date', 'a cut cord', 'sick mulberries', 'a nat at the ford', 'an oath nobody meant', 'a sold calendar', 'an extra cup', 'a bridge', 'a cracked bell', 'a dry river'],
  diamond: ['a leaf with dates on it', 'a voucher with a fish on it', 'a cord', 'a scroll', 'a warm key', 'a bowl', 'a green lamp', 'a needle', 'a sound in a jar', 'a plank', 'a grain of rice', 'a broken ring', 'some very old water'],
};
export const WAYS = { almanac: ['wits', 'lore'], bowl: ['spirit', 'insight'], ants: ['wits', 'insight'], shrine: ['spirit', 'lore'], channel: ['wits', 'craft'], levee: ['body', 'endurance'], tower: ['body', 'athletics'], ask: ['presence', 'insight'], brokers: ['presence', 'sway'], song: ['presence', 'performance'], listen: ['wits', 'stealth'], bluff: ['presence', 'deception'], birds: ['wits', 'ranged'], sphere: ['wits', 'arcana'] };
const TOLD = { almanac: 'finds the last year it was this late', bowl: 'watches a bowl of water', ants: 'sees which way the ants are carrying', shrine: 'does what should have been done upstream', channel: 'clears a channel, and looks at the mud', levee: 'carries water up, and feels the air change', tower: 'climbs up to look at the south', ask: 'asks the oldest person here about her knees', brokers: 'asks a crew in from the west how wet they got', song: 'sings the planting song, and counts who joins in', listen: 'lies in the reeds, and listens to frogs', bluff: 'tells a broker it rained last night, and watches his face', birds: 'keeps the birds off, and sees where they go', sphere: 'turns the rings by hand' };
const NEEDS = { sphere: 'Spellcraft' };
const READ = [['wits', 'lore'], ['spirit', 'insight'], ['wits', 'insight'], ['spirit', 'lore']], HAND = [['body', 'endurance'], ['body', 'athletics'], ['spirit', 'endurance'], ['wits', 'craft']];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4), NIGHT = ['first', 'second', 'third'];

export function sowing(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const down = Math.floor(rnd() * 13), night = down < 3 ? 1 : down < 6 ? 2 : down < 9 ? 3 : 4;
  const people = muster(party), need = size(hand.club);
  const t = { need, scenes: 0, done: 0, seed: 8, grown: 0, wasted: 0, stolen: 0, signs: 0, knew: 0, rained: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, tier = new Set();
  let sb = 0, signs = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const lose = why => { if (t.seed > 0) { t.seed--; t.stolen++; say(`    ${why} ${t.seed} baskets left.`); } };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; lose('Birds.'); } };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}. And one card face down.`);
  t.scenes++; say(`Late. ${cap('spade')}, and a sky like a plate. The fields belong to ${the('heart')}, and there's ${the('club')} as well. There are eight baskets of seed, and there won't be any more. The palace says the second night.`);
  let stage = 1, go = 0;
  while (stage <= 3 && !t.rained && go < 90) {
    const i = go++ % people.length, p = people[i], dv = 2 + stage; t.scenes++;
    const [k, w] = Object.entries(WAYS).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0], r = test(p, w, dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; } if (r === 'hit') { signs++; t.signs++; }
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${t.done}/${need}.${r === 'hit' ? ' That\'s a sign.' : ''}`); if (r === 'miss') lose('Damp.'); spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; const [q, v] = best(people.filter(x => !tier.has(x)), READ), r2 = test(q, v, Math.max(2, 5 - signs)); tier.add(q);
      const tonight = night === stage, knows = r2 !== 'miss'; if (knows) t.knew++; if (r2 === 'partial') lose('Somebody was listening, and wants paying.');
      const out = Math.min(t.seed, o.trust === 'wait' ? 0 : o.trust === 'calendar' ? (stage === 2 ? 8 : 0) : knows ? (tonight ? 8 : 0) : o.hedge);
      say(`  ♣ The ${NIGHT[stage - 1]} night, on ${signs} signs. ${q.name} looks for a long time: ${r2}. ${knows ? (tonight ? '"Tonight."' : '"Not tonight."') : '"I don\'t know."'} They put out ${out}.`);
      t.seed -= out; signs = 0; spill();
      if (tonight) {
        t.rained = 1; t.grown += out; say(`    It rains. ${out} in the ground.`);
        for (const x of people) { if (!t.seed) break; const [, y] = best([x], HAND), r3 = test(x, y, 4); if (r3 !== 'miss') { t.seed--; t.grown++; } if (r3 === 'partial') x.fatigue = Math.min(3, x.fatigue + 1); say(`    ${x.name} goes in up to the knees: ${r3}. ${t.grown} in the ground.`); }
      } else if (out) { t.wasted += out; say(`    It doesn't rain. By noon there's nothing to be done for them.`); }
      rest(people); stage++;
    }
  }
  t.scenes++; const good = t.grown + (night === 4 ? t.seed : 0), position = good >= 6 ? 1 : good < 2 ? -2 : good < 4 ? -1 : 0; t.good = good;
  say(`${t.rained ? 'Water' : 'Still Late'}. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${t.rained ? `${t.grown} baskets in the ground.` : `No rain. ${t.seed} baskets kept.`}`);
  const [p, w] = best(people, kind === 'spade' ? [WAYS.levee, WAYS.channel, WAYS.shrine] : kind === 'heart' ? [WAYS.ask, WAYS.bowl, WAYS.brokers] : kind === 'club' ? [WAYS.tower, WAYS.listen, WAYS.levee] : [WAYS.almanac, WAYS.ants, WAYS.shrine]);
  const r = test(p, w, 4, position); say(`  ${p.name} does the last of it: ${r}.`);
  t.well = Number(r !== 'miss' && good >= 3); t.clean = Number(r !== 'miss' && good >= o.enough);
  say(`  ${{ spade: ['The top terrace holds, and the water goes down it one step at a time.', 'A levee goes, and it all has to be done again by people who are tired.'], heart: [`${cap('heart')} brings out betel leaf, and pours eight cups.`, `${cap('heart')} says it wasn't anybody's fault, twice.`], club: ['It passes, and the frogs start up again.', 'It passes, and it\'s very quiet.'], diamond: ['They write down what they saw, and when, and leave the palace\'s date next to it.', 'They write down what they saw, and somebody asks if they could change it a little.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next one.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function sowings(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(sowing(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
