// An Oshiiran figure from one hand of four cards: a number that doesn't add up, a counter where
// anyone may say so, and first light, when it's read out.
//
//   Spade    where the grain went         Heart    who shows you the figure
//   Club     what gets in the way         Diamond  what they come away with, for next time
//
// Rules used
//   Worldbook, Oshiira  the four tables, the Club sizing the main timer
//   Fiction             laying an information: anyone may, about a figure and never a person, and
//                       nobody can take it back
//   SRD                 the Supply Timer [4], for the district that's going short; and a hearing,
//                       Persuasion against Opposition [4], for an Event
//   Compass             the Club at DV 3, 4 and 5, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - each player names one witness who will put their mark beside theirs. Scenes are taken in turn, each character's
//     own best way. A Success or a Partial marks 1. A Partial also frightens off a witness or
//     marks Supply, their choice. A Miss marks Supply. So can 2 Story Beats, on the
//     same terms as a Partial
//   - steel marks 1 and always frightens off a witness. With 1 or none left, someone who fights
//     better than they read may stand guard instead, and a Success brings one back
//   - `lay`: the return of the Club (1, 2 or 3) after which they go to the counter. For each third
//     not followed by then, the figure also lands on somebody they never meant, so it can't end
//     clean. Supply isn't marked again once it's laid
//   - Supply full, a district goes hungry: 1 Position worse, and it can't end clean
//   - after the second Club, someone offers to make the grain good quietly. `quiet`: taken with
//     Supply at `takeAt` or more. It clears Supply and costs a witness
//   - two witnesses at the counter are worth 1 Position at the end, and none cost 1
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { asCast } from './campaign.mjs';
import { scene } from './intrigue.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { lay: 3, ask: true, quiet: true, takeAt: 2, guard: true, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the Mudflat Weigh-Station', 'the Granary Tower', 'the Canal Junction', "the Widow's Weigh-House", 'the Grain Exchange', "the Canal Mother's Court", 'the Salt Syndicate House', 'the Shoreless Bay piers', "the Narrow Captains' Mess", 'the Cold War Station', "the Mothers' Stepwell", 'the top of the Granary Tower', 'the Tally Vault'],
  heart: ['a grain-warden', 'a canal mother', 'a Vermilion Corps warden', 'a narrow captain', 'a Salt Syndicate merchant', 'a weigh-house warden', 'a tribal chief', 'a barge pilot', 'a spice merchant', "the Widow's Scribe", 'the Vermilion Hand', 'Canal-Mother Adaeze', 'the Widow'],
  club: ['desert dust', 'a locust swarm', 'a freebooter in the Narrow', "news of the Widow's health", 'a sealed weigh-house', 'a sunken barge', 'a forged mark', 'a Syndicate call', "a captain's gambit", 'a tribal feud', 'red gloves at the table', "the Widow's summons", 'the bushel nobody can find'],
  diamond: ['a share-token', 'a barge priority token', 'a weigh-house seal', 'a treaty seal', "a canal mother's favor", 'a Corps pass', 'a Syndicate waiver', 'a letter of marque', "a chief's witness", "the Widow's cipher", "the Vermilion Hand's silence", "a candidate's trust", 'a page of the Tally'],
};
export const WAYS = { read: ['wits', 'lore'], weigh: ['wits', 'craft'], count: ['wits', 'insight'], talk: ['presence', 'sway'], ride: ['body', 'athletics'], haul: ['body', 'endurance'], slip: ['wits', 'stealth'], steel: ['body', 'melee'], shot: ['wits', 'ranged'] };
const TOLD = { read: 'reads two books that should agree', weigh: 'puts a hand in the sack and weighs it again', count: 'counts barges from the bank', talk: 'buys a factor supper', ride: 'rides the barge to where it stops', haul: 'works a shift on the piers', slip: 'looks behind the sealed door', steel: 'makes a factor talk', shot: 'stops a barge from the bank' };
const steel = way => way === 'steel' || way === 'shot';
const { read, weigh, count, talk, ride, haul, slip } = WAYS;
const tell = ['presence', 'performance'];
const THREAT = [[weigh, haul], [haul, count], [talk, count], [talk, read], [read, talk], [ride, haul], [weigh, read], [tell, talk], [count, talk], [talk, read], [count, ['spirit', 'lore']], [talk, count], [tell, weigh]];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function figure(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.hand || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club);
  const t = { need, scenes: 0, done: 0, witnesses: people.length, lost: 0, guarded: 0, supply: 0, hungry: 0, quiet: 0, stage: 0, open: 0, clean: 0, well: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {};
  let sb = 0, laid = false;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const cover = parallelJobs('oshiira', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const short = () => {
    if (laid || t.hungry) return; t.supply++;
    if (t.supply >= 4) { t.hungry = 1; say("    Supply 4/4. A district goes on short measure, and it's in the book."); } else say(`    Downriver, Supply ${t.supply}/4.`);
  };
  const scare = () => { if (t.witnesses > 0) { t.witnesses--; t.lost++; say(`    A witness remembers they saw nothing. ${t.witnesses} left.`); } else short(); };

  const cost = () => (t.witnesses > 2 || t.supply >= 2 ? scare() : short()); // their choice

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Figure. ${cap('heart')} shows you two numbers that should be the same. The difference went by way of ${the('spade')}.`);
  if (o.ask) { say('  You ask who else has seen it.'); scare(); }
  let turn = 0; say('Following It.');
  while (!laid && turn < 60) {
    const i = turn++ % people.length, p = people[i], dv = 3 + t.stage; t.scenes++;
    const [way, w] = Object.entries(WAYS).sort((x, y) => pool(p, y[1]) - (steel(y[0]) ? 1 : 0) - pool(p, x[1]) + (steel(x[0]) ? 1 : 0))[0];
    const guard = Math.max(pool(p, WAYS.steel), pool(p, haul));
    if (o.guard && t.witnesses <= 1 && guard >= pool(p, read) + 2) {
      const r = test(p, pool(p, haul) > pool(p, WAYS.steel) ? haul : WAYS.steel, dv); t.guarded++;
      if (r !== 'miss') t.witnesses++; else short();
      say(`  ${p.name} sits outside a witness's door: ${r}. ${t.witnesses} willing.`);
    } else {
      const r = test(p, w, dv); ways[way] = (ways[way] || 0) + 1; tries[i]++;
      if (r !== 'miss') { t.done++; share[i]++; }
      say(`  ${p.name} ${TOLD[way]}: ${r}. ${t.done}/${need}.`);
      if (steel(way) && r !== 'miss') scare(); else if (r === 'partial') cost(); if (r === 'miss') short();
    }
    if (sb >= o.beats) { sb -= o.beats; say('    2 Story Beats: somebody is asking about you.'); cost(); }
    if (t.done >= (t.stage + 1) * need / 3) {
      const [q, v] = best(people, THREAT[hand.club]), c = test(q, v, dv, cover(t.stage, q)); t.scenes++; t.stage++;
      say(`  ♣ ${cap('club')}, ${['a delay', 'a worse one', 'and everyone is watching'][t.stage - 1]} (DV ${dv}). ${q.name}: ${c}.`);
      if (c === 'partial' && !cover.use(t.stage - 1, 'A witness supplies the missing detail')) cost(); if (c === 'miss') { scare(); short(); } rest(people);
      if (t.stage === 2 && o.lay > 2) { t.scenes++; const take = o.quiet && t.supply >= o.takeAt && !t.hungry; if (take) { t.quiet = 1; t.supply = 0; } say(`  Somebody offers to make the grain good tonight, and quietly. ${take ? 'You let them. People eat' : 'You say no'}.`); if (take) scare(); }
      if (t.stage >= o.lay) laid = true;
    }
  }
  t.open = 3 - t.stage; t.scenes++;
  say(`The Counter. You say the figure, and it's read back to you. ${t.witnesses} ${t.witnesses === 1 ? 'mark goes' : 'marks go'} beside yours. Nobody can take it back now.`);
  t.scenes++; const position = Number(t.witnesses >= 2) - Number(t.witnesses === 0) - t.hungry;
  say(`First Light. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}.${t.open ? ` It also lands on ${t.open > 1 ? 'two people' : 'someone'} you never meant.` : ''}`);
  if (kind === 'club') {
    const [a] = best(people, [talk]), [b] = best(people.filter(p => p !== a), [count, read]);
    const r = scene('hearing', [a, b].map(p => asCast(p, party.characters[people.indexOf(p)])), { dv: 4, position, need: 6, limit: 4, rival: 2, levers: Math.min(3, t.witnesses) });
    t.well = Number(r.won); t.clean = Number(r.won && r.against <= 1 && !t.hungry && !t.open);
  } else {
    const talker = best(people, [talk])[0], others = people.filter(p => p !== talker);
    const [p, w] = kind === 'spade' ? best(people, [ride, haul, count]) : kind === 'heart' ? best(others, [['presence', 'insight'], ['spirit', 'insight']]) : best(people, [read, tell]);
    const r = test(p, w, 4, position); t.well = Number(r !== 'miss'); t.clean = Number(r === 'hit' && !t.hungry && !t.open); say(`  ${p.name}: ${r}.`);
  }
  say(`  ${{ spade: ['The barge ties up where it was owed, and the count comes out.', 'The barge is found. It is empty.'], heart: [`${cap('heart')} puts their own mark beside the figure.`, `${cap('heart')} lets you stand there alone.`], club: ['It is argued in public, and the figure stands.', 'It is argued in public, and nobody will look at you afterward.'], diamond: ['It is read out in the square, and three more people come up to the counter with figures of their own.', 'It is read out in the square, and entered, and forgotten.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function figures(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(figure(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
