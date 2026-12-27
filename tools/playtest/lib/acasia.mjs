// An Acasian road from one hand of four cards: something to carry, a road that brings you back to the
// same crossroads three times, and what was never paid.
//
//   Spade    where the road ought to end   Heart    who sent you, or who's still waiting
//   Club     who's at the crossroads       Diamond  what they come away with, for next time
//
// Rules used
//   Acasia     the four card tables, Curse Awakening [10] and its marks at 4, 8 and 10, an oath broken
//              ticking it, and the child with no shadow from the Curse Stirrs table
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//   The suite  fighting the living is a whole fight
//
// Our own calls, where the books leave it to the table
//   - the Curse starts at 3. Scenes are taken in turn, each character's own best way. A Success or a
//     Partial marks 1. A Miss and 2 Story Beats mark the Curse. At 4 or more the road is 1 DV harder
//     (5 at most). At 8 or more each return takes 1 off the timer
//   - each return of the Club is the same crossroads, and somebody waiting. `dead`: 'rest' settles
//     what they were owed and lets them go: Spirit + Lore, Spirit + Insight or Presence + Performance
//     at DV 3/4/5, and nobody speaks to them twice while somebody else hasn't. A Success clears 1 from
//     the Curse, a Partial buys a night's quiet, a Miss marks it. 'use' puts them to work: Spirit +
//     Arcana or Presence + Sway at the same DV. A Success marks 2 on the road, a Partial 1, and the
//     Curse is marked, twice if they've done it before. 'word' takes on what they were owed: no roll,
//     clears 1, and it has to be kept. 'last' rests them twice and uses them the third time
//   - the dead answer a summoner, a witch or anybody with a Familiar: 1 DV easier, a Success at rest
//     clears 2, and a Success at using them marks 3
//   - each of them has one word to give. Before the end each word given takes a scene to keep, their
//     own best way at DV 4. A Partial half keeps it, and marks
//     the Curse. A Miss breaks it, and marks it twice
//   - six of the Clubs are living people, and `living`: 'fight' plays it. A win marks 1 and clears 1 from
//     the Curse, since somebody holds that road now; a loss takes
//     2 off and marks the Curse. 'talk' is Presence + Sway or Deception at
//     the same DV, and being a witch doesn't help. The dead are there as well, so any of the ways with
//     them will do instead
//   - after the second return a child with no shadow offers directions. `child`: followed at this much
//     Curse or more. The road marks 2, and they arrive without knowing why they came
//   - the ending is DV 4, 1 Position worse with the Curse at 8 or more, and 2 at 10
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd } from './rules.mjs';
import { load, muster } from './data.mjs';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';
import { known } from './valewood.mjs';

export const DEFAULTS = { dead: 'read', living: 'read', child: 8, heard: true, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the broken milestone', 'the vine-terrace', 'the toll-bridge town', 'the Wolfstairs', 'Sootfall Abbey', 'the hill-motte', 'the border-stone ring', "the charcoalers' hollow", 'the salt-road ford', 'the iron mine', "the Margravine's lodge", 'the war-camp city', 'the Pale Causeway'],
  heart: ["a tithe-collector's runner", 'a roadside prior', 'a hedge-witch', 'a free company captain', 'a river reeve', 'a salt-baron', 'a Blackwood matriarch', 'a surveyor with the last good map', 'a king of three villages', 'somebody with no dowry but a claim', 'the Margravine', 'the Lame King', 'the Cursed Child'],
  club: ['peat-fog', 'a sudden levy', 'a bridge feud', 'a grain blight', 'a scree slide', 'a wedding with knives in it', "Witch's Tithe Night", 'a pox sign', 'a company changing its colors', 'a heretic preacher', 'an imperial pretender', 'the river over the levee', 'the Curse itself'],
  diamond: ['a toll-exemption plaque', 'a monastery letter', 'a wine-right', 'a condotta', 'a tithe-remission writ', 'a border-stone adjustment', 'a pass-key charm', 'a sealed chest of claims', 'a mine-share', 'a blood-peace charter', 'a marriage proxy', "the Lame King's writ", 'a curse-redemption rite'],
};
const LIVING = [1, 2, 5, 8, 9, 10];
const WAITING = ['a tithe-man who was never told to stop', 'a sentry waiting to be relieved', 'a surveyor one stake short', 'a bridge-builder who was paid in promises', 'a drummer boy with a letter', 'a legion that wants its bread'];
export const WAYS = { stones: ['wits', 'lore'], look: ['wits', 'insight'], creep: ['wits', 'stealth'], march: ['body', 'endurance'], shove: ['body', 'melee'], wade: ['body', 'athletics'], villages: ['presence', 'sway'], lie: ['presence', 'deception'], song: ['presence', 'performance'], salt: ['spirit', 'lore'], listen: ['spirit', 'insight'], hunt: ['wits', 'ranged'], mend: ['wits', 'craft'], light: ['wits', 'arcana'] };
const TOLD = { stones: 'reads a milestone cut seven times', look: 'notices the barn they passed yesterday', creep: 'goes round a village that heard them coming', march: 'keeps everybody walking', shove: 'gets a cart out of a ditch, and its owner out of the way', wade: 'finds where the ford used to be', villages: 'gets a door opened', lie: "is on the Margravine's business", song: 'sings the marching song backwards', salt: 'leaves salt at the crossroads', listen: 'listens to who else is walking', hunt: 'brings down a hare in a hungry country', mend: 'ties red thread round a bridge', light: 'keeps a light that the fog can\'t have' };
const NEEDS = { light: 'Spellcraft' };
const FOES = { 1: ['roadside', 'toughs', 'guards'], 2: ['bandits', 'knight', 'knights'], 3: ['knight', 'knights', 'knights'] };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function road(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), foes = FOES[{ I: 1, II: 2, III: 3 }[party.tier] || 2], living = LIVING.includes(hand.club);
  people.forEach((p, i) => { p.known = o.heard && known(party.characters[i]); });
  const t = { need, scenes: 0, done: 0, curse: 3, high: 3, rested: 0, used: 0, word: 0, broke: 0, fought: 0, won: 0, falls: 0, child: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, words = [], spoke = [];
  let sb = 0, beaten = false;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how, edge = 0) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) + (y[0].known ? edge : 0) - pool(...x) - (x[0].known ? edge : 0))[0];
  const cover = parallelJobs('acasia', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const curse = k => { const was = t.curse; t.curse = Math.max(0, Math.min(10, t.curse + k)); t.high = Math.max(t.high, t.curse); if (t.curse !== was) say(`    ${k > 0 ? 'The Curse stirs' : 'The Curse settles'}. ${t.curse}/10.`); };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; curse(1); } };
  const TALK = [WAYS.villages, WAYS.lie], REST = [WAYS.salt, WAYS.listen, WAYS.song], USE = [['spirit', 'arcana'], WAYS.villages];
  const ghost = WAITING[Math.floor(rnd() * WAITING.length)];

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Crossroads. ${cap('heart')} wants you at ${the('spade')}. Four roads, a post with no names on it, and ${living ? 'men in new tabards' : ghost}. The Curse is at 3.`);
  let stage = 1, go = 0;
  while (stage <= 3 && go < 90) {
    const i = go++ % people.length, p = people[i], dv = Math.min(5, 2 + stage + (t.curse >= 4 ? 1 : 0)); t.scenes++;
    const [k, w] = Object.entries(WAYS).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0], r = test(p, w, dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${t.done}/${need}.`); if (r === 'miss') curse(1); spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; say(`  ♣ The same post, and the same four roads. ${living ? cap('club') : `${ghost[0].toUpperCase()}${ghost.slice(1)}`}, still here.`);
      if (t.curse >= 8) { t.done = Math.max(0, t.done - 1); say('    You have been going the wrong way. 1 off.'); }
      const d = 2 + stage, hurt = people.reduce((a, q) => a + q.harm, 0), free = people.find(q => !words.includes(q));
      const left = people.filter(z => !spoke.includes(z)), fresh = left.length ? left : people, dead = best(fresh, REST, 2), alive = best(fresh, TALK), chat = living && pool(...alive) > pool(...dead) + (dead[0].known ? 2 : 0), [q, v] = chat ? alive : dead, [u, x] = best(people, USE, 2), ease = z => (z.known && !(chat && z === q) ? 1 : 0);
      const steel = best(people, [WAYS.shove]), war = living && (o.living === 'fight' || (o.living === 'read' && pool(...steel) >= 7 && !beaten && hurt < people.length && !(pool(q, v) >= d - ease(q) + 3)));
      const how = war ? 'fight' : o.dead === 'last' ? (stage === 3 ? 'use' : 'rest') : o.dead !== 'read' ? o.dead : pool(q, v) >= d - ease(q) + 1 || !free ? 'rest' : 'word';
      if (how === 'fight') {
        t.fought++; for (const z of people) z.harm = Math.min(2, z.harm);
        const f = fight(people, load('scenarios', foes[stage - 1]), { banked: Math.min(4, sb), terms: true }); sb = 0; t.falls += f.falls; for (const z of people) z.harm = Math.min(2, z.harm);
        const won = f.outcome === 'won' || f.outcome === 'talked'; beaten = !won; say(`    You fight for the road: ${won ? "it's yours, for now" : "it isn't yours"}.`); if (won) { t.won++; t.done++; curse(-1); } else { t.done = Math.max(0, t.done - 2); curse(1); }
      } else if (how === 'word' && free) { words.push(free); t.word++; say(`    ${free.name} gives them a word: it will be done.`); curse(-1); }
      else if (how === 'use') { const c = test(u, x, d - ease(u), cover(stage, u)); say(`    ${u.name} gives the old order, and the dead march: ${c}.`); if (c !== 'miss') t.done += c === 'hit' ? 2 + ease(u) : 1; curse(t.used ? 2 : 1); t.used++; }
      else { const c = test(q, v, d - ease(q), cover(stage, q)); t.rested++; spoke.push(q); say(`    ${q.name} ${chat ? 'talks them into going home' : 'asks what they were owed, and pays it, and tells them they can go'}: ${c}.`); curse(c === 'hit' ? -1 - ease(q) : c === 'partial' || cover.use(stage, 'The procession remembers the debt and quiets the dead') ? 0 : 1); }
      spill(); rest(people);
      if (stage === 2) { t.scenes++; const follow = t.curse >= o.child; if (follow) { t.child = 1; t.done += 2; } say(`  A child with no shadow offers you directions. ${follow ? 'You follow. You will get there, and somebody will have to tell you why.' : 'You give her some bread, and go on lost.'}`); }
      stage++;
    }
  }
  for (const p of words) {
    t.scenes++; const w = Object.entries(WAYS).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0][1], r = test(p, w, 4);
    say(`  ${p.name} keeps a word nobody living would have held them to: ${r}.`); if (r === 'miss') { t.broke++; curse(2); } else if (r === 'partial') curse(1); spill();
  }
  t.scenes++; const position = t.curse >= 10 ? -2 : t.curse >= 8 ? -1 : 0; let ok;
  say(`What Was Owed. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. The Curse is at ${t.curse}.`);
  const talker = best(people, [WAYS.villages])[0], others = people.filter(p => p !== talker);
  const [p, w] = kind === 'spade' ? best(people, [WAYS.stones, WAYS.march, WAYS.mend, WAYS.wade]) : kind === 'heart' ? best(others, [['presence', 'insight'], WAYS.listen, WAYS.salt]) : kind === 'club' ? best(people, [WAYS.shove, WAYS.salt, WAYS.march]) : best(people, [WAYS.villages, WAYS.stones, WAYS.song]);
  const r = test(p, w, 4, position); ok = r !== 'miss'; say(`  ${p.name}: ${r}.`); if (r === 'partial') curse(1);
  t.well = Number(ok); t.clean = Number(ok && !t.child && !t.broke && t.curse <= 3);
  say(`  ${{ spade: [`You come to ${the('spade')} by a road you have never seen, and it's there again in the morning.`, `You come to ${the('spade')}. There's a post outside it, with no names on.`], heart: [`${cap('heart')} puts down something the empire handed them, and doesn't pick it up again.`, `${cap('heart')} thanks you in the emperor's name.`], club: ['The drums go by in the fog, and for the first time they go west.', 'The drums go by in the fog, and one of them has your step.'], diamond: ['Somebody nails up a law in Acasian. It has one line, and people come to look at it.', 'Somebody reads you the law. It was repealed before your grandfather was born.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession + t.fought * 0.2; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function roads(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(road(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
