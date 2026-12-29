// A Mistlands adventure from one hand of four cards: hold one place through one night. Nothing
// is drawn after that; when the story needs trouble, a card on the table comes back worse.
//
//   Spade    the place to hold until dawn   Heart    who asks, and what they haven't said
//   Club     what comes out of the fog      Diamond  what they come away with, for next time
//
// Three acts: Before Dark (find out what they're hiding), the Night, and the Morning.
//
// Rules used
//   Worldbook, Mistlands   the four tables, the Club sizing the main timer; the Breath-Toll,
//                          Spirit + Endurance at DV 3 or the mist learns your name; the Ninth
//                          Bell at DV 4; the Protectorate against the bell-wardens
//   SRD                    an inquiry and a hearing, Persuasion against Opposition [4]
//
// Our own calls, where the book leaves it to the table
//   - the Night is a timer the Club sizes. Each watch someone walks the Line. They use 1 of the
//     village's Ward-Salt, a pouch of 3, or roll the Breath-Toll. Whoever is Marked stays in
//     while anyone else can go
//   - the Club comes at each third of the night, a step worse each time
//   - being Marked once is a warning, and a Position step down against the fog. A second time, you answer the fog unless a friend stops you
//   - Fog Attention [6] comes from the Mistlands expansion. A Miss on the Line, 2 Story Beats,
//     and each return of the Club mark 1. When it fills, the Ninth Bell rings: everyone rolls at
//     DV 4 or marks 1 Fatigue and is Marked. Then it goes back to 3
//   - at midnight both sides offer help: the Legate's salt, or the wardens' bells. The other
//     side remembers, and starts Opposition at 1 in the Morning
//   - the first answer is free. `ask`: spend 1 Ward-Salt on a second, which gets them past the
//     Club once. Someone the fog took is called home at dawn, or for the Diamond spent early
//   - it ends as the highest card says; only an Event looks for someone to blame
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd, pick, missed } from './rules.mjs';
import { load, muster } from './data.mjs';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { FIGHTS, asCast } from './campaign.mjs';
import { scene } from './intrigue.mjs';
import { ending, kindOf } from './hand.mjs';

export const DEFAULTS = { ask: true, press: false, salt: 3, beats: 2, scenes: 5, log: null };
export const NAMES = {
  spade: ['the Reed-Fen Causeway', 'the Bell-Line Levee', 'the Ghost-Ferry Slip', 'the Pall Watch-Tower', 'a Mist-Chapel', 'the Dead-Cut Canal', 'the Drowned Copse', 'Fogmill Ridge', 'the Salt-Pan Terraces', 'the Fort-Stair', 'Witchlight Bridge', 'the High-Mist Pass', 'the Weeping Gate'],
  heart: ['a reed-cutter', 'a salt-monk', 'a bell-warden', 'an oath-ferryman', 'a lantern acolyte', 'a mist-pilot', 'a Protectorate clerk', 'a shroud-diver', 'a Direwood refugee', 'a fog-knight', 'the Legate of Mists', 'the Lord Warden', 'a mist-seer'],
  club: ['ground-mist', 'a witchlight count', 'a shortage of ward-salt', 'a wrong bell', 'a Linn raid', 'the Direwood moan', 'the Valewood wind', 'a bell-line failure', 'a marsh-quake', 'a Protectorate interdiction', 'a rite-purge', 'a general alarm', 'the tide-mist'],
  diamond: ['ward-salt', 'a ferry token', 'a bell-key', 'a lantern writ', "an exorcist's seal", 'a codeleaf', 'a Protectorate mark', 'a wraith-pardon', 'a bone-field license', 'a refuge-right', "the Legate's audience", "a warden's commission", 'a pall indulgence'],
};
// what each Club asks for, and what a Miss costs: your name, your body, a fight, or your standing
const THREAT = [['spirit', 'endurance', 'name'], ['wits', 'insight', 'name'], ['wits', 'craft', 'salt'], ['wits', 'craft', 'bell'], ['wits', 'stealth', 'fight'], ['spirit', 'endurance', 'name'], ['wits', 'insight', 'name'], ['wits', 'craft', 'fight'], ['body', 'athletics', 'body'], ['presence', 'sway', 'law'], ['presence', 'sway', 'law'], ['presence', 'sway', 'law'], ['spirit', 'endurance', 'name']];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);
const TIERS = { I: 1, II: 2, III: 3 };

export function night(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.hand || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], kind = kindOf(hand), cap = s => the(s)[0].toUpperCase() + the(s).slice(1), [ta, ts, cost] = THREAT[hand.club];
  const people = muster(party), foes = FIGHTS[TIERS[party.tier] || 2], long = size(hand.club);
  const w = { salt: o.salt, fog: 0, worse: 0, proof: [], against: 0, helped: false };
  const t = { long, watches: 0, scenes: 0, truth: 0, fights: 0, falls: 0, bare: 0, marked: 0, called: 0, taken: 0, left: 0, ninth: 0, returns: 0, dawn: 0, lost: 0, early: 0, kept: 0, well: 0, proof: 0 };
  let sb = 0, over = false;
  const up = () => people.filter(p => p.harm < 3 && !p.gone);
  const best = (a, s, not) => [...up()].filter(p => p !== not).sort((x, y) => y[a] + (y.skills[s] || 0) - x[a] - (x.skills[s] || 0))[0] || up()[0] || people[0];
  // `press`: the GM spends 1 Story Beat to worsen Position for whoever's on the Line
  const press = () => { if (!o.press || !sb) return 0; sb--; return -1; };
  const cover = parallelJobs('mistlands', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (a, s, dv = 3, p = best(a, s), shift = 0) => {
    const r = roll(p[a] + (p.skills[s] || 0) - (p.harm ? 1 : 0), shift - p.fatigue - (p.marked && a === 'spirit' ? 1 : 0), dv, { boonFrom: p });
    sb += r.sb; if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const check = () => { if (!up().length) over = true; };
  const proof = what => { if (!w.proof.includes(what)) w.proof.push(what); };
  const mark = p => {
    if (!p || p.gone) return;
    if (!p.marked) { p.marked = true; t.marked++; say(`    The mist learns ${p.name}'s name.`); return; }
    t.called++; t.scenes++;
    if (up().length > 1 && test('presence', 'insight', 3, best('presence', 'insight', p)) !== 'miss') { say(`    The fog calls ${p.name}. Someone covers their ears in time.`); return; }
    p.gone = true; t.taken++; say(`    The fog calls ${p.name}, and ${p.name} answers.`); check();
  };
  const fog = k => {
    if (over) return; w.fog = Math.max(0, w.fog + k); say(`    Fog Attention ${Math.min(6, w.fog)}/6.`);
    if (w.fog >= 6) { w.fog = 3; t.ninth++; t.scenes++; say('    The Ninth Bell rings.'); for (const p of [...up()]) if (missed(test('spirit', 'endurance', 4, p))) { p.fatigue = Math.min(p.fatigueCap, p.fatigue + 1); mark(p); } }
  };
  const battle = why => {
    if (over) return; for (const p of people) p.harm = Math.min(2, p.harm); t.fights++; const here = up();
    const r = fight(here, load('scenarios', pick(foes.warm)), { banked: Math.min(4, sb), terms: true }); sb = 0; t.falls += r.falls; for (const p of people) p.harm = Math.min(2, p.harm);
    say(`    ${why}: ${r.outcome === 'won' ? 'driven off' : 'they take what they came for'}${r.falls ? `, ${r.falls} down` : ''}.`); if (r.outcome !== 'won') { w.salt = Math.max(0, w.salt - 2); fog(1); } rest(here);
  };
  const again = why => {
    if (over) return; w.worse = Math.min(3, w.worse + 1); t.returns++; t.scenes++; const dv = 2 + w.worse;
    say(`  ♣ ${why}: ${the('club')}, ${['a warning', 'closer', 'all of it'][w.worse - 1]} (DV ${dv}).`); fog(1); if (over) return;
    if (!w.helped && w.worse >= 2 && t.truth) { w.helped = true; say(`    You know what ${the('heart')} did, so you know what to do.`); return; }
    if (cost === 'name') { for (const p of [...up()]) if (missed(test(ta, ts, dv, p))) mark(p); return; }
    const r = test(ta, ts, dv); if (r === 'hit') return;
    if (cost === 'salt') { w.salt = Math.max(0, w.salt - (r === 'miss' ? 2 : 1)); say(`    The salt is spoiling. ${w.salt} left.`); }
    if (cost === 'bell') fog(r === 'miss' ? 2 : 1);
    if (cost === 'fight') { if (r === 'miss' || w.worse === 3) battle(cap('club')); else fog(1); }
    if (cost === 'body') for (const p of [...up()]) if (missed(r)) { p.harm = Math.min(3, p.harm + 1); check(); }
    if (cost === 'law') { if (r === 'miss') w.against++; w.salt = Math.max(0, w.salt - 1); say(`    They take a share of the salt, by law. ${w.salt} left.`); }
  };
  const able = (a, s) => [...up()].sort((x, y) => y[a] + (y.skills[s] || 0) - x[a] - (x.skills[s] || 0));
  const cast = () => { const one = able('presence', 'sway')[0], two = able('wits', 'insight').find(p => p !== one); return [one, two].filter(Boolean).map(p => asCast(p, party.characters[people.indexOf(p)])); };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}. ♦ ${the('diamond')}.`);
  say('Before Dark.');
  t.scenes += 2; proof(`what ${the('heart')} hadn't said`); say(`  Someone here was promised to the fog, and ${the('heart')} knows who.`); // the first answer is free
  if (o.ask && w.salt) { w.salt--; t.truth = 1; say('  You ask how to stop it. It costs a handful of salt to hear.'); }

  say(`The Night, at ${the('spade')}. ${long} watches.`);
  let at = 0, thirds = 0, midnight = false;
  while (at < long && !over && t.watches < 40) {
    t.watches++;
    const free = up().filter(p => !p.marked), p = pick(free.length ? free : up()); // someone walks the Line
    if (w.salt > 0) w.salt--; else { t.bare++; say(`    ${p.name} walks the Line with no salt.`); if (missed(test('spirit', 'endurance', 3, p, press()))) mark(p); }
    if (over) break;
    const r = test('wits', 'craft', 3, p, cover(thirds, p) + press()); if (missed(r) && !cover.use(thirds, 'The salt carrier repairs the gap before the fog enters')) fog(1); at++; // the night passes either way
    if (sb >= o.beats && !over) { sb -= 2; if (rnd() < 0.5 && w.salt) { w.salt--; say(`    2 Story Beats: damp in the salt. ${w.salt} left.`); } else fog(1); }
    say(`  Watch ${at}/${long}. Ward-Salt ${w.salt}, Fog Attention ${w.fog}/6.`);
    if (at >= (thirds + 1) * long / 3 && thirds < 3) { thirds++; again(['Out of the fog', 'After midnight', 'Just before dawn'][thirds - 1]); }
    if (!midnight && at >= long / 2 && !over) { midnight = true; t.scenes++; const legate = rnd() < 0.5; say(`  Midnight. ${legate ? "You take the Legate's salt, and the wardens see it" : "You ring the wardens' code, and the Legate's clerk writes it down"}.`); if (legate) w.salt = Math.min(6, w.salt + 3); else fog(-2); w.against++; proof(legate ? "the Legate's word" : "the wardens' word"); }
  }
  if (!over) {
    t.dawn = 1; t.scenes += 2; const back = people.filter(p => p.gone);
    say(`The Morning. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}.`);
    if (back.length) {
      const names = back.map(p => p.name).join(' and ');
      if (test('presence', 'sway', 3) !== 'miss') { for (const p of back) p.gone = false; say(`    They say the names until ${names} answer${back.length > 1 ? '' : 's'}.`); }
      else { t.early = 1; for (const p of back) p.gone = false; say(`    Nothing answers. You spend ${the('diamond')} before its time, and ${names} come${back.length > 1 ? '' : 's'} home.`); }
    }
    proof('a name, given back'); // the one who was promised is still here, whoever else was called
    t.well = Number(ending(kind, { test, best, hearing: () => {
      const moot = scene('hearing', cast(), { dv: 4, position: w.against > 1 ? -1 : 0, need: 6, limit: 3, rival: 2, levers: w.proof.length, log: !!o.log }); // the slighted side has marked 1
      say(`  Someone has to be blamed. You have ${w.proof.join('; ')}.`); for (const l of moot.log) say(`    ${l}`); say(`  Opposition ${moot.against + 1}/4.`); return moot.won;
    } }));
    say(`  ${{ spade: ['The fog lifts, and they can leave.', 'The fog lifts, but not off everyone.'], heart: [`${cap('heart')} takes back the promise.`, `${cap('heart')} keeps the promise.`], club: ['They mend the Line together.', 'They blame each other, and the Line stays broken.'], diamond: ['Someone says aloud what the village never would.', 'It is said, and the village will not hear it.'] }[kind][1 - t.well]}`);
    t.kept = Number(!t.early); if (t.kept) say(`  You still have ${the('diamond')}. That's the next story.`);
  }
  t.left = people.filter(p => p.gone).length; t.lost = Number(over); t.proof = w.proof.length; t.sessions = t.scenes / o.scenes;
  return t;
}

export function nights(party, options = {}, runs = 1000) {
  const sum = {};
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(night(party, options, i))) if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
  return sum;
}
