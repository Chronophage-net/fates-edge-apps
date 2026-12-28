// A night in Ecktoria from one hand of four cards: an invitation, three rooms, and the unmasking.
//
//   Spade    where the thing is         Heart    who asked you, or who you've come for
//   Club     what spoils the evening    Diamond  what they come away with, for next time
//
// Rules used
//   Ecktoria   the four card tables, the season's masked balls, the toast nobody refuses, the gift
//              whose price is named aloud, and the Vigil's Red List [6]
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//   The suite  drawing steel is a whole fight
//
// Our own calls, where the books leave it to the table
//   - everybody wears a mask: whole, cracked or off. Scenes are taken in turn, each character's own
//     best way. A Success marks 1. A Partial marks 1 and cracks the mask. A Miss cracks it. 2 Story
//     Beats mark the Red List. The List starts at 2. With the mask off, every scene
//     you act in marks the List as well
//   - `mend`: anybody can spend a scene covering for somebody: Presence + Deception or Performance,
//     Wits + Stealth or Wits + Craft at the room's DV, and its beats don't count. A Success makes one mask
//     whole, even one that's off, and clears 1 from the List. A Partial does one or the other. A Miss
//     cracks their own. Here they do it at 3 on the List, with 5 dice or more, and never twice running
//   - at each return somebody new is asked who they really are. `asked`: 'be' keeps the mask on:
//     Presence + Deception, Performance or Sway at DV 3/4/5, 1 harder if it's cracked (5 at most). On
//     a Success the music starts again. A Partial cracks it and marks the List. A Miss cracks it and
//     marks the List twice. 'truth' takes it off: no roll, 2 marked, and 1 on the List. 'blame' puts it on somebody else: Presence + Deception, Wits + Stealth or
//     Wits + Craft at the same DV. A Success marks 1 and clears 3 from the List, a Partial clears 3,
//     a Miss is a Miss as above. Hit or partial, somebody is taken who did nothing
//   - 'steel' plays a fight. A win marks 1, a loss takes 1 off, and the List is marked 2 either way
//   - after the second return a patrician offers a gift. `gift`: taken in silence, every mask is whole and the List is clear
//   - at 6 the Vigil comes for somebody whose mask is off, or cracked
//   - the ending is DV 4, or DV 5 with fewer than half of them still in a mask. If the Vigil has come
//     it's DV 5 and 1 Position worse. A Partial marks the List once more
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd } from './rules.mjs';
import { load, muster } from './data.mjs';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { asked: 'read', mend: true, gift: false, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the petition steps', 'the Ash-Ford ferryhouse', 'the Everflame cloister', 'the Triumph Stairs', "the Censor's Hall", 'the Coin-House floor', 'the statue gallery', 'the Amber Palace', 'the redacted crypt', 'the burning basilica', 'the Unburdened Gardens', 'the Ash Quarter', 'the Ninth Citation'],
  heart: ['a torchbearer child', "the Ash Quarter's plague-doctor", 'a censer-knight', 'a coin-house factor', 'a Vigil inquisitor', 'an unburdened patrician', 'an Everflame confessor', 'a Black Banner paymaster', 'the Decumanus guild-master', 'the Redactor', 'the mirror-keeper', 'the Emperor', 'a voice at the scales'],
  club: ['a blocked bridge', 'a boundary three feet out', 'a reclassification notice', 'the ninth step', 'a Vigil inquest', 'a procession that stops', 'a silence from the Amber Palace', 'a statue saying your name', "the Banners' blood-price", 'a forgotten word', 'mirrors that are late', 'a redaction reversed', 'laughing marble'],
  diamond: ['a procession permit', 'a golden edict', "a dead scribe's countersign", 'a welcome in the Ash Quarter', 'a struck verdict', "a patrician's favor", 'an absolution', 'a Banner safe-conduct', 'a moved stone', "the mirror-keeper's word", "the Emperor's asking", 'terms', 'a voided chain'],
};
const MASKS = ["a senator's cousin", 'the man who brings the wine', 'somebody important from Thepyrgos', 'last year\'s laurel-wearer', "a widow nobody remembers inviting", 'the second-best lute in the city'];
const ROOMS = ['On the stairs', 'In the gallery', 'In the gardens'];
export const WAYS = { sway: ['presence', 'sway'], lie: ['presence', 'deception'], perform: ['presence', 'performance'], creep: ['wits', 'stealth'], watch: ['wits', 'insight'], family: ['wits', 'lore'], paper: ['wits', 'craft'], charm: ['wits', 'arcana'], confess: ['spirit', 'insight'], pray: ['spirit', 'lore'], toast: ['body', 'endurance'], dance: ['body', 'athletics'], loom: ['body', 'melee'] };
const TOLD = { sway: 'is delightful company', lie: 'has always summered there', perform: 'is asked to play another', creep: 'takes the servants\' stair', watch: 'notices who isn\'t drinking', family: 'knows whose grandfather that was', paper: 'has an invitation, and the ink is dry', charm: 'puts out the right candle', confess: 'is told something in a doorway', pray: 'walks in behind the censers', toast: 'has never refused a toast, and is still standing', dance: 'dances with somebody\'s husband', loom: 'stands behind somebody, and lets them wonder' };
const NEEDS = { charm: 'Spellcraft' };
const FOES = { 1: ['roadside', 'toughs', 'guards'], 2: ['bandits', 'knight', 'knights'], 3: ['knight', 'knights', 'knights'] };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function masque(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), foes = FOES[{ I: 1, II: 2, III: 3 }[party.tier] || 2], from = Math.floor(rnd() * MASKS.length);
  people.forEach((p, i) => { p.mask = 2; p.as = MASKS[(from + i) % MASKS.length]; });
  const t = { need, scenes: 0, done: 0, list: 2, vigil: 0, mended: 0, kept: 0, truth: 0, blamed: 0, fought: 0, won: 0, falls: 0, gift: 0, masks: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, asked = [];
  let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const cover = parallelJobs('ecktoria', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const list = k => { const was = t.list; t.list = Math.max(0, Math.min(6, t.list + k)); if (t.list !== was) say(`    The Red List: ${t.list}/6.`); if (t.list >= 6 && !t.vigil) { t.vigil = 1; say('    Somebody in a gray coat has stopped pretending to be a statue.'); } };
  const crack = p => { if (p.mask) { p.mask--; say(`    ${p.name}'s mask ${p.mask ? 'cracks' : 'comes off'}.`); } };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; list(1); } };
  const own = p => Object.entries(WAYS).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0];
  const BE = [WAYS.lie, WAYS.perform, WAYS.sway], BLAME = [WAYS.lie, WAYS.creep, WAYS.paper], COVER = [WAYS.lie, WAYS.perform, WAYS.creep, WAYS.paper];

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Invitation. ${cap('heart')} needs something from ${the('spade')}, and tonight everybody there is in a mask. ${people.map(p => `${p.name} is ${p.as}`).join('. ')}.`);
  let stage = 1, go = 0, rested = false; say(`${ROOMS[0]}.`);
  while (stage <= 3 && go < 90) {
    const i = go++ % people.length, p = people[i], dv = 2 + stage; t.scenes++;
    const worst = [...people].sort((a, b) => a.mask - b.mask)[0];
    if (o.mend && !rested && t.list >= 3 && pool(...best([p], COVER)) >= 5) {
      const keep = sb, r = test(p, best([p], COVER)[1], dv); sb = keep; rested = true; t.mended++;
      say(`  ${p.name} covers for ${worst === p ? 'themselves' : worst.name}, behind a curtain: ${r}.`);
      if (r === 'miss') crack(p); else { if (r === 'hit') worst.mask = 2; list(-1); } continue;
    }
    rested = false;
    const known = !p.mask, [k, w] = own(p), r = test(p, w, dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${t.done}/${need}.`); if (r !== 'hit') { if (p.mask) crack(p); } if (known) list(1); spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; const d = 2 + stage, left = people.filter(q => !asked.includes(q) && q.mask), pickFrom = left.length ? left : people.filter(q => q.mask);
      say(`  ♣ ${cap('club')}. The music stops, and somebody says: and who are you, really?`);
      const [q, v] = best(pickFrom.length ? pickFrom : people, BE), hard = Math.min(5, d + (q.mask < 2 ? 1 : 0)), bare = !pickFrom.length;
      const how = o.asked !== 'read' ? o.asked : pool(q, v) >= hard + 1 ? 'be' : 'truth';
      if (how === 'steel') {
        t.fought++; for (const z of people) z.harm = Math.min(2, z.harm);
        const f = fight(people, load('scenarios', foes[stage - 1]), { banked: Math.min(4, sb), terms: true }); sb = 0; t.falls += f.falls; for (const z of people) z.harm = Math.min(2, z.harm);
        const won = f.outcome === 'won' || f.outcome === 'talked'; say(`    Steel, ${ROOMS[stage - 1].toLowerCase()}: ${won ? 'and everybody applauds, because they think it was arranged' : 'and nobody helps'}.`); if (won) { t.won++; t.done++; } else t.done = Math.max(0, t.done - 1); list(2);
      } else if (how === 'blame') {
        const [z, x] = best(people, BLAME), r2 = test(z, x, d); if (r2 !== 'miss') { t.blamed++; if (r2 === 'hit') t.done++; } say(`    ${z.name} sees to it that they're looking at somebody else: ${r2}.`); if (r2 !== 'miss') list(-3); else { crack(z); list(2); }
      } else if (how === 'be' || bare) {
        const r2 = test(q, v, hard, cover(stage, q)); asked.push(q); t.kept++; say(`    ${q.name} is ${q.as}, and is hurt that you'd ask: ${r2}.`); if (r2 !== 'hit') { if (!cover.use(stage, 'The guest vouches for the mask')) crack(q); list(r2 === 'miss' ? 2 : 1); }
      } else { const z = [...(left.length ? left : pickFrom)].sort((a, b) => a.mask - b.mask || pool(a, best([a], BE)[1]) - pool(b, best([b], BE)[1]))[0]; asked.push(z); z.mask = 0; t.truth++; t.done += 2; say(`    ${z.name} takes it off, and says their own name out loud. It's the most interesting thing that's happened all season.`); list(1); }
      spill(); rest(people);
      if (stage === 2) { t.scenes++; if (o.gift) { t.gift = 1; for (const z of people) z.mask = 2; list(-6); } say(`  A patrician would like you to have something. ${o.gift ? 'You say thank you. Every mask is whole, and nobody has a list, and you can\'t remember what you agreed to.' : 'You ask what it costs, out loud, and the whole room hears you ask.'}`); }
      stage++; if (stage <= 3) say(`${ROOMS[stage - 1]}.`);
    }
  }
  const on = people.filter(p => p.mask).length; t.masks = on; t.scenes++;
  const dv = on * 2 < people.length || t.vigil ? 5 : 4, position = t.vigil ? -1 : 0;
  say(`The Unmasking. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${on} still in a mask, and the Red List is at ${t.list}.`);
  const talker = best(people, BE)[0], others = people.filter(p => p !== talker);
  const [p, w] = kind === 'spade' ? best(people, [WAYS.creep, WAYS.paper, WAYS.dance]) : kind === 'heart' ? best(others, [WAYS.watch, WAYS.confess, ['presence', 'insight']]) : kind === 'club' ? best(people, [WAYS.toast, WAYS.loom, WAYS.pray, WAYS.family]) : best(people, [WAYS.sway, WAYS.lie, WAYS.perform]);
  const r = test(p, w, dv, position), ok = r !== 'miss'; say(`  ${p.name}: ${r}.`); if (r === 'partial') list(1);
  t.well = Number(ok); t.clean = Number(ok && !t.blamed && !t.vigil && !t.gift);
  say(`  ${{ spade: [`You leave ${the('spade')} by the front door, and somebody holds it for you.`, `You leave ${the('spade')} by the front door, and somebody writes it down.`], heart: [`${cap('heart')} tells you a name, and it's their own.`, `${cap('heart')} was wearing a mask as well.`], club: ['The bells ring for dawn, and the masks come off, and the city has a face.', 'The bells ring for dawn, and nobody takes anything off.'], diamond: ['By breakfast people are saying it as if they\'d thought of it.', 'By breakfast nobody remembers who said it, or what.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession + t.fought * 0.2; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function masques(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(masque(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
