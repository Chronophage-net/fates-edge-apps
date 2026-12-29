// A Kahfagian night from one hand of four cards: a ship that has to come in dark, three lights that
// aren't where they should be, and landfall.
//
//   Spade    where she has to come in      Heart    whose ship it is, or who's waiting for it
//   Club     what the channel is doing     Diamond  what they come away with, for next time
//
// Rules used
//   Kahfagia   the four card tables, the houses that keep the lights, the Silk Vigil, and the Web's
//              Patience [6]
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - they have three signals tonight, and a signal is good once. The Web starts at 2
//   - scenes are taken in turn, each character's own best way. A Success or a Partial marks 1. A Miss
//     costs a signal, or marks the Web with none left. 2 Story Beats mark the Web
//   - `house`: once before each light, somebody goes ashore to the house that keeps it, and looks at
//     who stands at the owner's elbow. Presence + Insight, Presence + Deception, Presence +
//     Performance or Wits + Insight at the night's DV, and a different one of them goes each time. A Success finds a thread and clears 1 from the
//     Web. A Partial is only a suspicion. A Miss marks the Web
//   - at each return of the Club the light is wrong, and a different one of them deals with it.
//     `light`: 'read' works out where it ought to be: Wits + Lore, Wits + Insight or Wits + Craft at DV
//     4/5/5. A Success, and they're past, and there's a thread in it. A Partial costs a signal. A Miss
//     costs a signal and takes 1 off. 'signal' spends one and asks: no roll, and it marks the Web, because somebody else hears. 'move' puts it back by
//     hand: Body + Athletics, Wits + Stealth or Body + Melee 1 DV easier. A Success marks 1, and there's a thread in it.
//     On a Partial they're past, and somebody else was steering by it. On a Miss that too, and 1 off.
//     'mirror' lets the gray-robed advisor see to it: no roll, a signal comes back, and the Web is
//     marked twice
//   - with no signal to pay with, the Web is marked twice instead
//   - landfall is DV 4, 1 Position better with three threads, 1 worse with none, and DV 5 and 1 worse if
//     the Web has filled
//   - `clean` is the ship in, three threads or more, nobody else on the rocks, and the Web not full
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd, missed } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { light: 'read-it', house: true, signals: 3, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the mudflat planks', 'Salt-Scar Pier', 'the reedbelt creeks', 'the breakwater gap', 'the Chapel of the Drowned Saints', 'the river sluice', 'the cutter yard', 'Lantern Alley', 'Admiralty Quay', 'Red Shoal', 'the mirror tower', 'Kassamira Port', 'the Pointe'],
  heart: ['a tide-runner', "a pilot's apprentice", 'a lantern-warden', 'a factor with two flags', 'a dock-syndic', 'a lantern advocate', 'a privateer captain', 'a sergeant on shore leave', 'an Admiralty magistrate', 'a gray-robed advisor', 'a mirror-keeper', 'a commodore in a fishing smack', 'the Admiral of Red Shoal'],
  club: ['an early tide', 'a smothering fog', 'the boom chain up', 'a light shift', 'a pilot strike', 'a boarding', 'reef-runners', 'a jurisdiction flip', 'a drowned saint walking', 'a sold tide-table', 'a yellow flag', 'the fleet moving', 'a black squall'],
  diamond: ['a mooring chit', 'a pilotage token', "an admiral's blind eye", 'a safe-conduct', 'salvage rights', 'a warehouse key', 'a lantern code', "a saint's medal", 'a letter of marque', 'an Admiralty judgment', 'a mirror warrant', 'a spice share', 'a lantern license'],
};
const HOUSES = ['al-Kassam', 'Carrasco', 'Mirat', 'del Puerto', 'Henares'];
export const WAYS = { helm: ['body', 'athletics'], oars: ['body', 'endurance'], hook: ['body', 'melee'], dark: ['wits', 'stealth'], chart: ['wits', 'lore'], ears: ['wits', 'insight'], rig: ['wits', 'craft'], shot: ['wits', 'ranged'], flag: ['presence', 'deception'], hail: ['presence', 'sway'], shanty: ['presence', 'performance'], saint: ['spirit', 'lore'], feel: ['spirit', 'insight'], glow: ['wits', 'arcana'] };
const TOLD = { helm: 'holds her off the bar', oars: 'pulls, with a rag round the oar', hook: 'fends off a skiff', dark: 'puts a coat over the binnacle', chart: 'knows this channel from before they moved it', ears: 'counts the bell-buoys, and there is one too many', rig: 'gets another knot out of her', shot: 'puts out a lamp from sixty yards', flag: 'hoists somebody else\'s colors', hail: 'is hailed, and is charming', shanty: 'sings the wrong song on purpose', saint: 'promises something to a drowned saint', feel: 'feels the water go slack', glow: 'bends the light round them' };
const NEEDS = { glow: 'Spellcraft' };
const READ = [['wits', 'lore'], ['wits', 'insight'], ['wits', 'craft']], MOVE = [['body', 'athletics'], ['wits', 'stealth'], ['body', 'melee']], HOUSE = [['presence', 'insight'], ['presence', 'deception'], ['presence', 'performance'], ['wits', 'insight']];
const SIGNS = ['the steward\'s sevens look like eights', 'the heir has never lost an argument since the spring', 'a chart that shows a name when you warm it', 'a thread on the bollard, too strong to break', 'a harp somewhere, in a house with no music room', 'the same face in two mirrors'];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function run(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), h0 = Math.floor(rnd() * HOUSES.length), houses = [0, 1, 2].map(i => HOUSES[(h0 + i) % HOUSES.length]), s0 = Math.floor(rnd() * SIGNS.length);
  const t = { need, scenes: 0, done: 0, signals: o.signals, web: 2, full: 0, threads: 0, rocks: 0, read: 0, signal: 0, move: 0, mirror: 0, house: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, used = new Set(), went = new Set();
  let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const cover = parallelJobs('kahfagia', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, Math.max(2, dv), { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const web = k => { const was = t.web; if (t.full) return; t.web = Math.max(0, Math.min(6, t.web + k)); if (t.web >= 6) t.full = 1; if (t.web !== was) say(`    The Web's Patience: ${t.web}/6.${t.full ? ' Somebody sits down in the Empty Chair.' : ''}`); };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; web(1); } };
  const spend = () => { if (t.signals) { t.signals--; say(`    A signal gone. ${t.signals} left.`); } else web(2); };
  const thread = () => { t.threads++; say(`    A thread: ${SIGNS[(s0 + t.threads) % SIGNS.length]}.`); };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Ship. She has to be at ${the('spade')} before it's light, and ${the('heart')} can't be seen to want her. Three signals, good once each. Tonight it's ${the('club')}.`);
  let stage = 1, go = 0, looked = false;
  while (stage <= 3 && go < 90) {
    const i = go++ % people.length, p = people[i], dv = 2 + stage; t.scenes++;
    if (o.house && !looked) {
      const [q, how] = best(people.filter(z => !went.has(z)), HOUSE); looked = true; go--; went.add(q); t.house++; const r = test(q, how, dv); say(`  ${q.name} is at House ${houses[stage - 1]}, looking at who pours the wine: ${r}.`);
      if (r === 'hit') { thread(); web(-1); } else if (r === 'miss') web(1); else say('    You think you know. You can\'t show anybody.'); spill(); continue;
    }
    const [k, w] = Object.entries(WAYS).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0], r = test(p, w, dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${t.done}/${need}.`); if (missed(r)) spend(); spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; const d = Math.min(5, 3 + stage), left = people.filter(q => !used.has(q));
      const [a, aw] = best(left, READ), [b, bw] = best(left, MOVE);
      say(`  ♣ The ${['first', 'second', 'third'][stage - 1]} light, House ${houses[stage - 1]}'s, and it isn't where it should be.`);
      const how = o.light !== 'read-it' ? o.light : pool(b, bw) >= d + 2 && t.threads < stage && pool(b, bw) > pool(a, aw) ? 'move' : pool(a, aw) >= d ? 'read' : t.signals ? 'signal' : 'read';
      if (how === 'mirror') { t.mirror++; say('    A gray-robed stranger offers to see to it, for nothing. It is a very good adjustment.'); t.signals++; web(2); }
      else if (how === 'signal' && t.signals) { t.signal++; say('    You ask it, in the old code, and it answers.'); spend(); web(1); }
      else if (how === 'move') { t.move++; used.add(b); const r2 = test(b, bw, d - 1, cover(stage, b)); say(`    ${b.name} goes up and puts it back by hand: ${r2}.`); if (r2 === 'hit') { t.done++; thread(); } else { t.rocks++; say('    Somebody else was steering by that.'); if (r2 === 'miss') t.done = Math.max(0, t.done - 1); } }
      else { t.read++; used.add(a); const r2 = test(a, aw, d, cover(stage, a)); say(`    ${a.name} works out where it ought to be: ${r2}.`); if (r2 === 'hit') thread(); else { if (!cover.use(stage, 'The signal crew identifies the decoy light')) spend(); if (r2 === 'miss') t.done = Math.max(0, t.done - 1); } }
      spill(); rest(people); looked = false; stage++;
    }
  }
  t.scenes++; const dv = t.full ? 5 : 4, position = (t.threads >= 3 ? 1 : t.threads ? 0 : -1) - t.full;
  say(`Landfall. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${t.threads} threads, and the Web is at ${t.web}.`);
  const talker = best(people, [WAYS.hail, WAYS.flag])[0], others = people.filter(p => p !== talker);
  const [p, w] = kind === 'spade' ? best(people, [WAYS.helm, WAYS.chart, WAYS.oars]) : kind === 'heart' ? best(others, [['presence', 'insight'], WAYS.ears, WAYS.feel]) : kind === 'club' ? best(people, [WAYS.oars, WAYS.helm, WAYS.rig]) : best(people, [WAYS.hail, WAYS.flag, WAYS.chart]);
  const r = test(p, w, dv, position), ok = r !== 'miss'; say(`  ${p.name}: ${r}.`);
  t.well = Number(ok); t.clean = Number(ok && t.threads >= 3 && !t.rocks && !t.full);
  say(`  ${{ spade: [`She's alongside at ${the('spade')}, and there isn't a light on her, and somebody on the quay says good morning.`, `She's alongside at ${the('spade')}, and every lamp on the quay is lit.`], heart: [`${cap('heart')} dismisses somebody who has poured their wine for eleven years.`, `${cap('heart')} thanks you, and somebody in gray writes it down.`], club: ['There\'s a chase for the last half mile, with every lamp in the channel lit and the whole harbor watching.', 'There\'s a chase for the last half mile, and the lamps go out one at a time.'], diamond: ['There is a new code by morning, and nobody in gray was in the room.', 'There is a new code by morning, and it is in a beautiful hand.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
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
