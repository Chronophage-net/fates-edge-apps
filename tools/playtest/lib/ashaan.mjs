// An Ashaani night from one hand of four cards: somebody whose name was struck from the rolls, the
// procession of the skulls, two doors that might open, and a grain barge going home empty.
//
//   Spade    where they are hiding        Heart    who asked, and has somebody to lose
//   Club     what's wrong with the night  Diamond  what they come away with, for next time
//
// Rules used
//   Ashaan     the four card tables, the Veil's Attention [6], and what happens when it fills: a Sister
//              comes, who can't be fought, and pronounces a judgment
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - there are two doors: two people in the city who'd open one. The Attention starts at 2
//   - scenes are taken in turn, each character's own best way. A Success or a Partial marks 1. A Miss
//     marks the Veil's Attention. 2 Story Beats mark it too. A fight marks 1 and draws Attention,
//     always. Anything else done with Body draws it on a Partial. So they fight only when it's 2 dice
//     better than another way, and use Body only when it's 1 better
//   - `seam`: once in each stretch, somebody finds the one in the Hand who's still a person: Presence +
//     Insight, Presence + Sway, Wits + Insight or Presence + Deception at the night's DV. A different
//     one each time. A Success takes 2 off the Attention, a Partial does nothing, and a Miss marks it
//   - at each return of the Club somebody from the Hand falls in beside them, and that marks 1.
//     `way`: they knock at a door, or keep walking
//   - to knock needs no roll, and takes 2 off the Attention. Then somebody who hasn't yet leaves the
//     house as if nobody had been there: Wits + Stealth, Wits + Craft, Presence + Deception or Wits +
//     Insight at DV 5. On a Success nobody will ever know. On a Partial they left something, and if the
//     Attention stands at 3 or more at dawn, whoever opened that door is struck from the rolls. On a
//     Miss they're struck whatever happens
//   - to keep walking, somebody who hasn't yet is good company and gives nothing away: Presence +
//     Deception, Presence + Performance, Wits + Insight or Wits + Stealth at DV 4/5/5. A Success takes 1 off, a Partial marks 1, a Miss 2
//   - at 5 Attention at any other time, they may knock at a door then and there
//   - when the Attention fills, a Sister comes, and somebody is struck. Then it stands at 3
//   - `read` knocks at 3 Attention or more, and keeps walking otherwise
//   - the ending is DV 4, 1 Position better if nobody was struck, and 1 worse for each person who was
//   - `clean` is the barge, and nobody struck. `unknown` is that with no door ever opened
import { roll, seed, rnd, missed } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { seam: true, clean: true, way: 'read', at: 3, start: 2, doors: 2, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['a salt pan with a broken cage', 'a black marble temple', 'the Brass Gate', "a Sister's sanctum", 'the slave market', 'the Hall of Names', 'a garrison with no windows', 'a Breath-less cellar', "the desert's edge", 'a shrine to a worn-out name', 'the cage foundry', 'an orphanage', 'the sleeping chamber'],
  heart: ['a terrified baker', 'a name-scribe', 'a fresh recruit of the Hand', 'a mother at the well', 'a veteran of the Hand', 'a junior magistrate', 'a household slave', 'an officer with a hostage', 'an acolyte', 'the Whisperer', 'an agent who has stopped sleeping', 'a desperate censor', 'the Veiled Sister'],
  club: ['a spirit-dust storm', 'the Gate closed', 'a bound spirit loose', 'the Veil failing', 'a sweep', 'an inquisition', 'spirit-hounds', 'a slave raid', 'a whisper in the floor', 'a dead name spoken', "a Sister's test", 'a mass haunting', 'green glass, glowing'],
  diamond: ['a true name', 'a spirit-lamp', 'a brass seal', 'a veil-clip', 'a page with a name struck through', 'a cipher', 'a hound-whistle', 'a dream', 'a Hand mask', "the cage-maker's flaw", 'the way to a library', 'a dead Sister\'s veil', "the prince's map"],
};
const DOORS = ['the baker', 'the midwife'];
const COMPANY = ['A singer falls in beside them, and asks where they learned the second verse.', 'An old friend of the family, delighted, takes somebody by the arm.', 'A woman shares her lamp. She knows one of their names, and says it nicely.'];
export const WAYS = { papers: ['presence', 'sway'], mourner: ['presence', 'performance'], lie: ['presence', 'deception'], silence: ['wits', 'insight'], rolls: ['wits', 'lore'], tags: ['wits', 'craft'], roofs: ['wits', 'stealth'], lamps: ['wits', 'ranged'], cages: ['spirit', 'lore'], steady: ['spirit', 'insight'], carry: ['body', 'endurance'], wall: ['body', 'athletics'], fight: ['body', 'melee'], glamour: ['wits', 'arcana'] };
const TOLD = { papers: 'has papers, and offers a second set, and does not mention the third', mourner: 'walks with the mourners, and knows the words', lie: 'is somebody\'s cousin, up from the delta', silence: 'hears the street go quiet, and turns left', rolls: 'knows which office is shut for the Flood', tags: 'makes a brass tag that will do until morning', roofs: 'goes by the roofs', lamps: 'puts out a lamp from across the square', cages: 'whispers to a cage, and the cage looks the other way', steady: 'keeps a hand on his arm, and talks about bread', carry: 'carries him in a grain sack', wall: 'takes the wall by the canal', fight: 'puts somebody in the canal', glamour: 'borrows a face' };
const NEEDS = { glamour: 'Spellcraft' };
const SEAM = [['presence', 'insight'], ['presence', 'sway'], ['wits', 'insight'], ['presence', 'deception']], SWEEP = [['wits', 'stealth'], ['wits', 'craft'], ['presence', 'deception'], ['wits', 'insight']], OUT = [['presence', 'deception'], ['presence', 'performance'], ['wits', 'insight'], ['wits', 'stealth']];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function walk(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club);
  const t = { need, scenes: 0, done: 0, eye: o.start, opened: 0, struck: 0, sisters: 0, fights: 0, well: 0, clean: 0, unknown: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, found = new Set(), led = new Set(), swept = new Set();
  const shaky = [];
  let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const worth = (p, [k, w]) => pool(p, w) - (k === 'fight' ? 2 : w[0] === 'body' ? 1 : 0);
  const fresh = set => { const left = people.filter(p => !set.has(p)); return left.length ? left : people; };
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const eye = (k, why) => {
    t.eye = Math.max(0, t.eye + k); say(`    ${why} Attention ${Math.min(6, t.eye)}/6.`);
    if (t.eye >= 6) { t.sisters++; t.struck++; t.eye = 3; say('    A Sister is standing where nobody was. She says a name, and nobody can tell you afterwards whose it was.'); }
  };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; eye(1, 'A bell rings, and there is no wind.'); } };
  const knock = () => {
    const who = DOORS[t.opened++]; say(`    They knock. It's ${who}, and the door opens.`); eye(-2, 'Outside, somebody goes on humming.');
    if (!o.clean) { t.struck++; say('    They leave in a hurry, and there are nine cups on the table.'); return; }
    const [q, w] = best(fresh(swept), SWEEP), r = test(q, w, 5); swept.add(q); say(`    ${q.name} leaves the house as if nobody had been there: ${r}.`);
    if (r === 'partial') { shaky.push(who); say('    There was a cup. It might not matter.'); }
    else if (r === 'miss') { t.struck++; say(`    There was a cup, and a neighbor who writes things down. By morning nobody on the street can remember ${who}.`); }
    spill();
  };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The New Flood. He was struck from the rolls this morning, and somebody has to lend him a name. He's at ${the('spade')}. ${cap('heart')} asked. The skulls go through the city tonight, all of them, and there's a grain barge going home empty.`);
  let stage = 1, go = 0, sought = false;
  while (stage <= 3 && go < 90) {
    const i = go++ % people.length, p = people[i], dv = 2 + stage; t.scenes++;
    if (o.seam && !sought) { sought = true; go--; const [q, w] = best(fresh(found), SEAM), r = test(q, w, dv); found.add(q); say(`  ${q.name} looks for the one in the Hand who is still a person: ${r}.`); if (r === 'hit') eye(-2, 'He has a daughter. He looks at the river.'); else if (r === 'partial') say('    He looks at you for a while, and goes on singing.'); else eye(1, 'It was not him.'); spill(); continue; }
    if (o.way !== 'out' && t.eye >= 5 && t.opened < o.doors) { t.scenes--; go--; say('  Too close.'); knock(); continue; }
    const [k, w] = Object.entries(WAYS).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => worth(p, b) - worth(p, a))[0], r = test(p, w, dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${t.done}/${need}.`); if (missed(r)) eye(1, 'Somebody looked up.'); else if (r === 'partial' && w[0] === 'body' && k !== 'fight') eye(1, 'That was a lot of man for one sack.'); else if (k === 'fight') { t.fights++; eye(1, 'They heard that.'); } spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; say(`  ♣ ${COMPANY[stage - 1]}`); eye(1, 'It goes in the file.');
      if (t.opened < o.doors && (o.way === 'knock' || (o.way === 'read' && t.eye >= o.at))) knock();
      else { const [q, v] = best(fresh(led), OUT), r2 = test(q, v, Math.min(5, 3 + stage)); led.add(q); say(`    They keep walking. ${q.name} is good company, and tells them nothing: ${r2}.`); if (r2 === 'hit') eye(-1, 'They are bored, and drift off to somebody else.'); else if (r2 === 'partial') eye(1, 'They laugh at something that was not a joke.'); else eye(2, 'They have what they came for, and say good night.'); spill(); }
      rest(people); sought = false; stage++;
    }
  }
  if (t.eye >= 3) for (const who of shaky) { t.struck++; say(`  Somebody reads the file again, and goes back for the cup. By morning nobody on the street can remember ${who}.`); }
  t.scenes++; const position = (t.struck ? 0 : 1) - t.struck;
  say(`Masktime, by the Brass Gate. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${t.struck ? `${t.struck} struck tonight.` : 'Nobody was struck tonight.'}`);
  const talker = best(people, [WAYS.lie, WAYS.papers])[0], others = people.filter(p => p !== talker);
  const [p, w] = kind === 'spade' ? best(people, [WAYS.roofs, WAYS.wall, WAYS.carry]) : kind === 'heart' ? best(others, [WAYS.steady, WAYS.silence, ['presence', 'insight']]) : kind === 'club' ? best(people, [WAYS.carry, WAYS.roofs, WAYS.cages]) : best(people, [WAYS.papers, WAYS.lie, WAYS.rolls]);
  const r = test(p, w, 4, Math.max(-3, position)), ok = r !== 'miss'; say(`  ${p.name}: ${r}.`);
  t.well = Number(ok); t.clean = Number(ok && !t.struck); t.unknown = Number(t.clean && !t.opened);
  say(`  ${{ spade: ['The barge is through the Gate, and the last buoy has nobody to call.', 'The barge goes without him.'], heart: [`${cap('heart')} says his name on the quay, all of it, first try.`, `${cap('heart')} gets as far as the first sound.`], club: ['It breaks over the procession, and nobody is counting barges.', 'It breaks over the river, and the Gate comes down.'], diamond: ['In Mbaro a clerk writes his name down, and asks how it is spelled.', 'In Mbaro a clerk writes down the name he was lent.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function walks(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(walk(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
