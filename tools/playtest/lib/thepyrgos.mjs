// A Thepyrgos proof from one hand of four cards: a question, three landings to defend an answer
// on, and the top of the stair.
//
//   Spade    where the answer is          Heart    who asks, and who they're afraid of
//   Club     the objection, each landing  Diamond  what they come away with, for next time
//
// Rules used
//   Worldbook, Thepyrgos  the four tables, the Club sizing the main timer; ascent by argument, and
//                         being walked back down; the Unfinished Stair [8], which a memory lowers and
//                         which answers one question at 5; Commissariat Pressure [4] and its sweep
//   Compass               the Club at DV 3, 4 and 5, and the ending the highest card asks for
//   SRD                   a hearing, Persuasion against Opposition [4], for an Event
//
// Our own calls, where the books leave it to the table
//   - scenes are taken in turn, each character's own best way. A Success or a Partial marks 1. A
//     Partial, a Miss and 2 Story Beats each mark the Unfinished Stair
//   - magic marks 2 on a Success, and always marks Commissariat Pressure. Steel is 1 DV harder and
//     marks it too
//   - at each third they defend what they've found: Lore, Sway or Insight, whoever is best, and
//     nobody defends twice running. Magic can be shown instead, and marks Pressure. A Partial is
//     carved with a "but", and two of those are 1 Position worse at the top. A Miss walks them
//     back down, 1 segment
//   - the sweep: Spirit + Endurance at DV 4, and a Boon or a memory gets each person out. Then 2
//   - at 5 on the Stair they may take the Ninth's answer: 2 segments, for a memory. `ninth`
//   - at 6 a memory is given up to lower it by 2. Full, the Coterie is there first: 1 Position worse
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd, missed } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { asCast } from './campaign.mjs';
import { scene } from './intrigue.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { ask: true, magic: true, demo: true, ninth: true, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ["the Pilgrim's Stair", 'the Tower Quarter', 'the Chain-Barbican', 'the Blue Cistern', 'the Ropeyard Terrace', 'the Storm-Wall Arcades', 'the Beacon Crown', 'the Library of Keys', 'the Siege Court', 'the Ladder Monastery', 'the Synod Hall', "the Archon's Citadel", 'the Unfinished Stair'],
  heart: ['a bell-runner', 'a master of ropes', 'an icon-smith', 'a wall strategos', 'a chain-keeper', 'an oath-examiner', 'a library sister', 'a salt-fish syndic', 'a nomophylax', 'a palikar captain', 'the Matriarch of the Ladder', 'the Archon', 'the Lighthouse-Patriarch'],
  club: ['a tremor', 'an iconoclast riot', 'a chain jam', 'a black northerly', 'a cistern taint', 'a Synod summons', 'a rope guild interdict', 'a siege drill panic', "a smuggler's ladder", 'a ropeyard fire', "an exarch's claim", 'a general watch', 'a stair that was not there'],
  diamond: ['a stair token', 'a harbor pass', 'a cistern draw-right', 'a crane allotment', 'an icon license', 'a library hour', 'a bellmark', 'a watchlight code', 'a Synod indulgence', 'a pronoia grant', 'a Synod audience', "the Archon's writ", 'the golden key'],
};
export const WAYS = { books: ['wits', 'lore'], people: ['presence', 'sway'], watching: ['wits', 'insight'], instrument: ['wits', 'craft'], window: ['wits', 'stealth'], spell: ['wits', 'arcana'], rite: ['spirit', 'lore'], song: ['presence', 'performance'], spirit: ['spirit', 'arcana'], steel: ['body', 'melee'], shot: ['wits', 'ranged'] };
const TOLD = { books: 'finds it in the stacks', people: 'gets a scholar talking', watching: 'notices what nobody mentions', instrument: 'builds something to measure it', window: 'reads what was locked away', spell: 'looks with a spell', rite: 'asks a Patron', song: 'sings until the stone answers', spirit: 'calls something old enough to remember', steel: 'makes a scholar talk', shot: 'keeps the landing clear' };
const NEEDS = { spell: ['Spellcraft'], rite: ['Codex'], song: ["Cantor's Path"], spirit: ['Greater Pactwright'] };
const magic = way => way in NEEDS, steel = way => way === 'steel' || way === 'shot';
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function proof(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.hand || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club);
  const t = { need, scenes: 0, done: 0, stair: 0, memories: 0, pressure: 0, sweeps: 0, down: 0, ninth: 0, full: 0, buts: 0, demos: 0, spells: 0, clean: 0, well: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {};
  let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const cover = parallelJobs('thepyrgos', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const forget = why => { t.memories++; say(`    ${why}`); };
  const stair = () => {
    if (t.full) return; t.stair++;
    if (t.stair === 5 && o.ninth && !t.ninth && t.done < need) { t.ninth = 1; t.done = Math.min(need, t.done + 2); forget(`There is one step more than there was. You ask, and are answered. ${t.done}/${need}. It asks something back.`); }
    else if (t.stair === 6 && t.memories < people.length) { t.stair = 4; forget('Somebody gives up a memory, and the stair goes back to its right length.'); }
    else if (t.stair >= 8) { t.full = 1; say('    The Unfinished Stair is there in daylight, and someone is already climbing it.'); }
    else say(`    The Unfinished Stair ${t.stair}/8.`);
  };
  const press = () => {
    t.pressure++; say(`    Someone saw a lantern lean toward you. Commissariat Pressure ${t.pressure}/4.`);
    if (t.pressure < 4) return; t.pressure = 2; t.sweeps++; t.scenes++; let held = 0;
    for (const p of people) if (missed(test(p, ['spirit', 'endurance'], 4))) { held++; if (p.boons > 0) p.boons--; else forget(`${p.name} is asked who their mother was, and has to leave the answer behind.`); }
    say(`    A sweep. ${held ? `${held} held, and talked out by morning` : 'Nobody is held'}.`);
  };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Question. ${cap('heart')} asks something about ${the('spade')} that the Synod can't answer.`);
  if (o.ask) { say('  You ask who else has been asking.'); stair(); }
  const shows = ps => (o.magic && o.demo ? ps.flatMap(p => Object.keys(NEEDS).filter(k => NEEDS[k].some(x => p.talents.has(x))).map(k => [p, WAYS[k]])) : []);
  const speaker = (ps, how) => { const a = best(ps, how), b = shows(ps).sort((x, y) => pool(...y) - pool(...x))[0]; return b && pool(...b) > pool(...a) ? [...b, true] : [...a, false]; };
  let turn = 0, stage = 1, last = null; say('The Climb.');
  while (stage <= 3 && turn < 60) {
    const p = people[turn++ % people.length], dv = 2 + stage; t.scenes++;
    const open = Object.entries(WAYS).filter(([k]) => !magic(k) || (o.magic && NEEDS[k].some(x => p.talents.has(x))));
    const worth = ([k, w]) => pool(p, w) + (magic(k) ? 1 : 0) - (steel(k) ? 2 : 0);
    const [way, w] = open.sort((x, y) => worth(y) - worth(x))[0], r = test(p, w, dv + (steel(way) ? 1 : 0));
    ways[way] = (ways[way] || 0) + 1; tries[people.indexOf(p)]++; const got = r === 'miss' ? 0 : r === 'hit' && magic(way) ? 2 : 1;
    t.done += got; if (got) share[people.indexOf(p)]++; say(`  ${p.name} ${TOLD[way]}: ${r}. ${t.done}/${need}.`);
    if (magic(way)) t.spells++;
    if (magic(way) || steel(way)) press(); if (r !== 'hit') stair();
    if (sb >= o.beats) { sb -= o.beats; say('    2 Story Beats: a step creaks.'); stair(); }
    while (stage <= 3 && t.done >= stage * need / 3) {
      const d = 2 + stage, [q, v, show] = speaker(people.filter(x => x !== last), [WAYS.books, ['presence', 'lore'], WAYS.people, WAYS.watching]), c = test(q, v, d, cover(stage, q)); t.scenes++; last = q;
      say(`  Landing ${stage}. ♣ ${cap('club')} (DV ${d}). ${q.name} ${show ? 'shows them' : 'defends it'}: ${c}.`);
      if (show) { t.demos++; press(); }
      if (c === 'partial' && !cover.use(stage, 'The lecturer catches the inserted qualification')) { t.buts++; say('    It is carved, with a "but" after it that someone else wrote.'); }
      if (c === 'miss') { t.down++; t.done--; stair(); say(`    You are walked back down, with witnesses. ${t.done}/${need}.`); if (t.done < stage * need / 3) break; }
      stage++; rest(people);
    }
  }
  t.scenes++; const position = -t.full - Number(t.buts >= 2);
  say(`The Top. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${t.memories} memories given.`);
  if (kind === 'club') {
    const [a] = best(people, [WAYS.people]), [b] = best(people.filter(p => p !== a), [WAYS.watching, WAYS.books]);
    const r = scene('hearing', [a, b].map(p => asCast(p, party.characters[people.indexOf(p)])), { dv: 4, position, need: 6, limit: 4, rival: 2, levers: 3 - t.buts });
    t.well = Number(r.won); t.clean = Number(r.won && r.against <= 1);
  } else {
    const talker = best(people, [WAYS.people])[0], others = people.filter(p => p !== talker);
    const [p, w] = kind === 'spade' ? best(people, [['spirit', 'endurance'], ['spirit', 'lore']]) : kind === 'heart' ? best(others, [['presence', 'insight'], ['spirit', 'insight']]) : speaker(people, [WAYS.books, ['presence', 'lore']]);
    const r = test(p, w, 4, position); t.well = Number(r !== 'miss'); t.clean = Number(r === 'hit'); say(`  ${p.name}: ${r}.`);
  }
  say(`  ${{ spade: ['You come back down, and can say how many steps there were.', 'You come back down. Nobody agrees how long you were gone.'], heart: [`${cap('heart')} decides whether it is written down.`, `${cap('heart')} lets someone else decide.`], club: ['The Synod rules, and the ruling is carved.', 'The Synod rules against you, and that is carved too.'], diamond: ['You say it in the Synod Hall, and it echoes once.', 'You say it in the Synod Hall, and it echoes twice.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function proofs(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(proof(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
