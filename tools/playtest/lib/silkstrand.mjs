// A Silkstrand affair from one hand of four cards: three nights in the city, then the bridge.
//
//   Spade    where the thing is           Heart    who asks, and who else they've asked
//   Club     what closes in, each night   Diamond  what they come away with, for next time
//
// Rules used
//   Worldbook, Silkstrand  the four tables, the Club sizing the main timer, threads as favors owed,
//                          nine of them bringing the Ragman, and duels settling a quarrel
//   Velvet Touch           Watch Interest [6]: evidence, a witness, a body. When it fills, the Watch acts
//   Amaranthine Sea        the courtesy duel: Presence + Sway to hold them to the form, or Body + Melee
//   Compass                the Club at DV 3, 4 and 5, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - scenes are taken in turn, each character working their own best way, at the night's DV
//   - blood marks 2 on Watch Interest, except at the Salle and on Three-Queens Bridge, where it's
//     expected. When it fills, one roll at DV 4 answers the Watch, and a Miss costs 3 threads
//   - a thread owed to the party is worth 1 Position on the Club or the bridge, or cancels one
//     they owe once they owe 3
//   - a Partial at the bridge still ends well, for 3 more threads. `clean` counts the rest
//   - with 4 threads owed, whoever is worst suited to the night's work spends the scene paying back 3
//   - on the second night the other side offers to pay off 3 threads. Taken at 6 or more, and the
//     Heart is waiting at the bridge: 1 Position worse
//   - the bridge is 1 Position worse with the timer unfilled, and again with 4 threads owed
//   - a duel is the first to two of three passes, each won by blade, by form or by reading them.
//     The duelist takes the first, and a second may take one
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd, pick } from './rules.mjs';
import { load, muster } from './data.mjs';
import { fight } from './fight.mjs';
import { FIGHTS } from './campaign.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { ask: true, payback: true, payAt: 4, held: true, blood: 2, turnAt: 6, steelPrice: 1, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['Three-Queens Bridge', 'the Archivolt', 'the Silk Exchange', 'Salt Gate Quay', 'the Palazzo della Matrona', 'the Shuttered Casino', 'the Salle of the Crossed Blades', 'the Old Arsenal', 'the Exchange Coffee House', 'the Flood-Stairs', 'the Basilica of Azerin', 'the Burdened Arcade', 'the Unwritten Canal'],
  heart: ['a bobbin-runner', 'a bravo for hire', 'a courtesan-informant', 'a guildmistress', 'a bridge bailiff', 'an Archivolt seal-scribe', 'the Watch Captain', 'the Fencing Master', 'a covenant broker', 'a night-boat smuggler', 'the Matron', "the Lame King's envoy", 'the Saint of Warps'],
  club: ['a flood siren', 'a quarantine flag', 'a price on your name', 'a counterfeit seal', 'a bridge riot', 'a condottieri flip', 'a pledge fraud', 'a body in the canal', "the salt-wardens' squeeze", 'a duel challenge', 'an Exchange corner', "a saint's procession", 'a curse in the canals'],
  diamond: ['a bridge token', 'an Exchange pass', 'a watergate priority', 'a sealed indulgence', 'a warehouse seal', "a bravo's contract", 'an arsenal key', 'a blank pledge of surety', 'a condotta rider', "the Matron's audience", 'the secret thrust', 'the golden thread', 'the unwritten bond'],
};
export const WAYS = { salon: ['presence', 'sway'], window: ['wits', 'stealth'], paper: ['wits', 'craft'], watching: ['wits', 'insight'], law: ['wits', 'lore'], steel: ['body', 'melee'], shot: ['body', 'ranged'] };
const TOLD = { salon: 'works a salon', window: 'goes in by a window', paper: 'forges a paper', watching: 'watches a door all night', law: 'finds the clause', steel: 'makes someone talk', shot: 'puts a bolt through a shutter' };
const steel = way => way === 'steel' || way === 'shot';
// how each Club can be met. A duel is met on the bridge; a curse finds everyone the same way
const THREAT = [[['body', 'athletics'], ['wits', 'craft']], [['presence', 'sway'], ['wits', 'stealth']], 'duel', [['presence', 'sway'], ['wits', 'craft']], [['body', 'athletics'], ['presence', 'sway']], [['presence', 'sway'], ['body', 'melee']], [['wits', 'lore'], ['wits', 'insight']], [['wits', 'insight'], ['presence', 'sway']], [['presence', 'sway'], ['wits', 'stealth']], 'duel', [['wits', 'lore'], ['presence', 'sway']], [['presence', 'sway'], ['wits', 'stealth']], [['spirit', 'endurance'], ['wits', 'lore']]];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);
const TIERS = { I: 1, II: 2, III: 3 };

export function affair(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.hand || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), open = hand.spade === 0 || hand.spade === 6;
  const t = { need, scenes: 0, done: 0, known: 0, threads: 0, owed: 0, watch: 0, raids: 0, duels: 0, duelsWon: 0, bodies: 0, fights: 0, paid: 0, held: 0, spent: 0, clean: 0, turned: 0, ragman: 0, harm: 0, well: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {};
  let lost = 0, sb = 0, quiet = false, held = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const up = () => { const on = people.filter(p => p.harm < 3); return on.length ? on : people; };
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const cover = parallelJobs('silkstrand', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (p, way, dv, position = 0) => {
    const r = roll(pool(p, way), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb; quiet = r.outcome === 'hit' && !r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const owe = (k = 1) => { t.owed = Math.max(0, t.owed + k); if (k > 0) t.threads += k; if (t.owed >= 9 && !t.ragman) { t.ragman = 1; say('    The ninth thread. The Ragman comes to talk about it himself.'); } };
  const favor = () => { if (held < 1) return 0; held--; t.spent++; say('    Someone who owes you opens a door.'); return 1; };
  const watch = (k = 1) => {
    t.watch += k; if (t.watch < 6) return; t.watch = 3; t.raids++; t.scenes++;
    const [p, w] = best(up(), [WAYS.salon, WAYS.window]); const r = test(p, w, 4);
    say(`    Watch Interest fills, and they come through the door. ${p.name} ${r === 'miss' ? 'gets everyone out, and it costs three threads' : 'has an answer ready'}.`); if (r === 'miss') owe(3); else if (r === 'partial') owe(1);
  };
  const duel = (dv, position = 0) => {
    t.duels++; t.scenes++; let us = 0, them = 0, last = null;
    const passes = [['blade', WAYS.steel], ['form', WAYS.salon], ['read', WAYS.watching]];
    const lead = best(up(), [WAYS.steel, WAYS.salon])[0];
    while (us < 2 && them < 2 && us + them < 3) {
      const can = passes.filter(([name]) => name !== last), who = us + them === 1 ? up() : [lead]; // the second takes the middle pass
      const [p, w] = best(who, can.map(([, w]) => w)), name = passes.find(x => x[1] === w)[0]; last = name;
      const r = test(p, w, dv, position); if (r === 'miss' || (r === 'partial' && rnd() < 0.5)) them++; else us++;
      if (r === 'miss' && name === 'blade') p.harm = Math.min(3, p.harm + 1);
      say(`    ${p.name}, ${{ blade: 'by the blade', form: 'by the form', read: 'reading them' }[name]}: ${r}. ${us}-${them}.`);
    }
    lost = them; if (us > them) t.duelsWon++; return us > them;
  };

  const club = (nightNo, dv) => {
    const how = THREAT[hand.club]; t.scenes++;
    say(`  ♣ ${cap('club')}, ${['a warning', 'closer', 'all of it'][nightNo - 1]} (DV ${dv}).`);
    if (how === 'duel') {
      if (nightNo === 1) { const [p, w] = best(up(), [WAYS.watching, WAYS.salon]); if (test(p, w, dv, cover(nightNo, p)) === 'miss') owe(1); } // first it's only a name on a door
      else if (nightNo === 2) { t.scenes--; if (!duel(dv)) owe(2); }
      else {
        const [p, w] = best(up(), [WAYS.window, WAYS.salon]);
        if (test(p, w, dv, cover(nightNo, p)) === 'miss') knives();
      }
    } else {
      const [p, w] = best(up(), how), r = test(p, w, dv, (nightNo > 1 ? favor() : 0) + cover(nightNo, p));
      say(`    ${p.name}: ${r}.`); if (r === 'partial' && !cover.use(nightNo, 'The informant names the employer and cancels the favor')) owe(1); if (r === 'miss') { owe(1); watch(1); if (w[0] === 'body') p.harm = Math.min(3, p.harm + 1); }
    }
    if (nightNo === 2) { t.scenes++; const take = t.owed >= o.turnAt; say(`  A mask offers to pay off three threads if you change sides. ${take ? 'You take it' : 'You say no'}.`); if (take) { t.turned = 1; owe(-3); sour = 1; } }
    rest(people); t.harm = Math.max(t.harm, ...people.map(p => p.harm));
  };
  const knives = () => {
    t.fights++; for (const q of people) q.harm = Math.min(2, q.harm);
    const r = fight(people, load('scenarios', pick(FIGHTS[TIERS[party.tier] || 2].warm)), { banked: Math.min(4, sb), terms: true }); sb = 0;
    if (r.outcome !== 'won') owe(2); watch(2); for (const q of people) q.harm = Math.min(2, q.harm);
    say(`    Knives in the alley: ${r.outcome === 'won' ? 'yours were better' : 'they leave you a message'}.`);
  };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Asking. ${cap('heart')} wants something out of ${the('spade')}, and has already asked somebody else.`);
  if (o.ask) { t.known = 1; owe(1); say('  You ask who. It costs a thread to hear.'); }
  let turn = 0, sour = 0, nightNo = 1; say('Night 1.');
  while (nightNo <= 3 && turn < 40) {
    let p = people[turn++ % people.length]; if (p.harm >= 3) p = up()[0]; t.scenes++;
    if (o.payback && t.owed >= o.payAt) { t.paid++; owe(-3); say(`  ${p.name} spends the evening repaying people. ${t.owed} owed.`); continue; }
    const dv = 2 + nightNo, price = k => (steel(k) && !open ? o.steelPrice : 0);
    const [way, w] = Object.entries(WAYS).sort((x, y) => pool(p, y[1]) - price(y[0]) - pool(p, x[1]) + price(x[0]))[0];
    const r = test(p, w, dv); ways[way] = (ways[way] || 0) + 1; tries[people.indexOf(p)]++;
    say(`  ${p.name} ${TOLD[way]}: ${r}. ${t.done + Number(r !== 'miss')}/${need}.`);
    if (o.held && quiet && !steel(way)) { t.held++; if (t.owed >= 3) owe(-1); else held++; say('    Clean work. Now somebody owes you.'); }
    if (r !== 'miss') { t.done++; share[people.indexOf(p)]++; }
    if (r === 'partial') owe(1); if (r === 'miss') watch(1);
    if (steel(way) && !open) { t.bodies++; watch(o.blood); say(`    Somebody has to be explained. Watch Interest ${t.watch}/6.`); }
    if (sb >= o.beats) { sb -= o.beats; watch(1); say(`    2 Story Beats: someone saw. Watch Interest ${t.watch}/6.`); }
    if (t.done >= nightNo * need / 3) { club(nightNo, dv); nightNo++; if (nightNo <= 3) say(`Night ${nightNo}.`); }
  }
  const position = favor() - sour - Number(t.owed >= 4);
  say(`The Bridge. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. You owe ${t.owed}.`);
  t.scenes++;
  if (kind === 'club') { t.well = Number(duel(4, position)); t.clean = Number(t.well && lost === 0); }
  else {
    const talker = best(up(), [WAYS.salon])[0], others = up().filter(p => p !== talker);
    const [p, w] = kind === 'spade' ? best(up(), [WAYS.window, WAYS.paper]) : kind === 'heart' ? best(others.length ? others : up(), [['presence', 'insight']]) : best(up(), [WAYS.salon, ['presence', 'performance']]);
    const r = test(p, w, 4, position); t.well = Number(r !== 'miss'); t.clean = Number(r === 'hit'); say(`  ${p.name}: ${r}.`); if (r === 'partial') owe(3);
  }
  if (t.ragman) t.well = t.clean = 0; // it ends the way the Ragman says
  say(`  ${{ spade: ['Out over the water with it, and nobody saw a face.', 'Out over the water, with bells behind you.'], heart: [`${cap('heart')} chooses, and cuts the thread themselves.`, `${cap('heart')} goes back to whoever held the other end.`], club: ['The quarrel is over, and the whole bridge saw it end.', 'The quarrel is over. You lost it.'], diamond: ['It gets said aloud on the Exchange floor, and nobody can buy it back.', 'It gets sold before anyone can say it.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}, and you owe ${t.owed}. That's the next story.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function affairs(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(affair(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
