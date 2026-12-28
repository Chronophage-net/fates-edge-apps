// An Aeler adventure from one hand of four cards. Nothing is drawn after that: when the story
// needs trouble, a card already on the table comes back worse.
//
//   Spade    where it went wrong      Heart    who asks for help, and whose crown they serve
//   Club     what is killing the hold  Diamond  what they come away with, for next time
//
// Three acts: the Hall (find out what's true), the Dark (go there), the Reckoning (the crowns).
//
// Rules used
//   Worldbook, Aeler      the four tables, the Club sizing the main timer; Who breathes, what
//                         burns?; Two Bells to Safety; the Knock in Threes; The Pressure Wakes
//                         [8] and the Deep Drake's phases; Grain Reserves [8]
//   Worldbook, Dungeons   Light [6] burning down, one roll to find the way
//   SRD                   an inquiry and a hearing, Persuasion against Opposition [4]
//
// Our own calls, where the book leaves it to the table
//   - the Dark is a timer the Club sizes. Each beat burns 1 Light, or in the dark marks 1 on The
//     Pressure Wakes. Phases at 2 (Whisper), 4 (Knock), 6 (Invitation), 8 (Harvest)
//   - the Club comes back at each third of the way, and on a Miss, a step worse each time
//   - halfway, two bells: heed the crown that sent you and they stand by you later, or the rival
//     and they do; the other's guards wait on the stair
//   - someone the Knock takes can be won back at the place itself, or for the Diamond spent early
//   - a rest marks 1 on Grain Reserves
//   - the first answer is free. `ask`: spend 1 Light on a second, which gets them past the Club once
//   - it ends as the highest card says; only an Event goes before the crowns
//   - the crowns' hearing is Persuasion [6] at DV 4 against Opposition [4], the rival
//     crown ticking it every other round
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd, pick } from './rules.mjs';
import { load, muster } from './data.mjs';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { FIGHTS, asCast } from './campaign.mjs';
import { scene } from './intrigue.mjs';
import { ending, kindOf } from './hand.mjs';

export const DEFAULTS = { ask: true, spare: null, // a flask of oil carried when the timer is 8 or more
  moot: { need: 6, dv: 4 }, grain: 3, beats: 2, scenes: 5, log: null };
export const NAMES = {
  spade: ['a Vaultmouth Gate', 'a Crown-Crypt Porch', 'the Under-Market', 'a Smoke-Shaft Stair', 'the Gloam Cistern', "the Lamplighter's Mile", 'the Measure Vault', 'a Reliquary Arcade', 'the Twin-Throne Gate', 'the Deep Archive', "the Queen's Descent", 'the Kingsmoot Cavern', 'the Spine Underway'],
  heart: ['a lamplighter apprentice', 'an Under-Mason', 'a Vault Warden', 'a Censer-Knight', 'a Key-Sister', 'an Under-Market assessor', 'an Engineer of Underways', 'an Oath-Keeper', 'a Legate of the Under-Seal', 'a White-Ribbon courier', 'a Vault-Queen', 'the High King', 'a Lumenor'],
  club: ['bad air', 'a drip-flood', 'gas', 'a misread seal', 'under-mold quarantine', 'settling stone', 'a stolen key', 'a bell-code conflict', 'a vault-right feud', 'a cave-in', 'a heresy inquest', 'a General Under-Seal', 'the White Flood'],
  diamond: ['a lamp-priority token', 'a breath-measure allotment', 'a Key-Writ', 'an Underway Pass', 'a Stall-Right', 'Engineer Shoring', 'an Assay Mark', 'Crypt Asylum', 'a Vault Inventory License', 'an Under-Guard Commission', 'a private descent', "the High King's Sealed Writ", 'the Under-Seal Clause'],
};
// what each Club is: the test it asks for, and whether it kills (stone, air, water) or arrests
const THREAT = [['body', 'endurance'], ['body', 'athletics'], ['wits', 'craft'], ['wits', 'craft', 'law'], ['presence', 'sway', 'law'], ['body', 'athletics'], ['presence', 'sway', 'law'], ['presence', 'insight', 'law'], ['presence', 'sway', 'law'], ['body', 'athletics'], ['presence', 'insight', 'law'], ['presence', 'sway', 'law'], ['body', 'athletics']];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);
const TIERS = { I: 1, II: 2, III: 3 };

export function adventure(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.hand || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const kind = kindOf(hand), the = s => NAMES[s][hand[s]], [ta, ts, law] = THREAT[hand.club];
  const people = muster(party), foes = FIGHTS[TIERS[party.tier] || 2], way = size(hand.club);
  const w = { light: 6, spare: o.spare ?? (way >= 8 ? 1 : 0), deep: 0, phase: 0, grain: o.grain, worse: 0, lit: true, proof: [], against: 0, sided: null, helped: false };
  const t = { law: Number(!!law), way, beats: 0, scenes: 0, rolls: 0, truth: 0, fights: 0, falls: 0, dark: 0, returns: 0, worst: 0, hurtBy: 0, knocks: 0, taken: 0, left: 0, harvest: 0, rests: 0, there: 0, saved: 0, out: 0, lost: 0, early: 0, kept: 0, well: 0, grain: 0 };
  let sb = 0, over = false;
  const up = () => people.filter(p => p.harm < 3 && !p.gone);
  const best = (a, s, not) => [...up()].filter(p => p !== not).sort((x, y) => y[a] + (y.skills[s] || 0) - x[a] - (x.skills[s] || 0))[0] || up()[0] || people[0];
  const cover = parallelJobs('aeler', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (a, s, dv = 3, p = best(a, s), shift = 0) => {
    const r = roll(p[a] + (p.skills[s] || 0) - (p.harm ? 1 : 0) - (w.grain >= 4 && a === 'body' ? 1 : 0) - (w.lit && w.light <= 2 ? 1 : 0), (w.lit ? 0 : -1) - p.fatigue + shift, dv, { boonFrom: p });
    t.rolls++; sb += r.sb; if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const check = () => { if (!up().length) over = true; };
  const hurt = (p = pick(up())) => { if (p) { p.harm = Math.min(3, p.harm + 1); t.hurtBy++; } check(); };
  const mend = () => { for (const p of people) p.harm = Math.min(2, p.harm); };
  const battle = why => {
    if (over) return; mend(); t.fights++; t.scenes++; const here = up();
    const r = fight(here, load('scenarios', pick(foes.warm)), { banked: Math.min(4, sb), terms: true }); sb = 0; t.falls += r.falls; mend();
    say(`    ${why}: ${r.outcome === 'won' ? 'they give way' : 'they take your names, and let you pass'}${r.falls ? `, ${r.falls} down` : ''}.`);
    if (r.outcome !== 'won') w.against++; rest(here);
  };
  const light = k => { w.light = Math.max(0, Math.min(6, w.light + k)); if (!w.light && w.spare) { w.spare--; w.light = 6; say('    You fill the lamps from the last flask.'); } };
  const proof = (what) => { if (!w.proof.includes(what)) w.proof.push(what); };

  const knock = () => {
    const p = pick(up()); if (!p) return; t.knocks++; t.scenes++; say('    Three knocks.');
    if (test('spirit', 'endurance', 3, p) !== 'miss') { say(`    ${p.name} doesn't answer.`); return; }
    if (up().length > 1 && test('presence', 'insight', 3, best('presence', 'insight', p)) !== 'miss') { say(`    ${p.name} walks toward it. Someone catches their sleeve.`); p.fatigue = Math.min(p.fatigueCap, p.fatigue + 1); return; }
    p.gone = true; t.taken++; say(`    ${p.name} walks toward it, and the dark closes.`); check();
  };
  const deep = (k, why) => {
    if (over) return; w.deep = Math.min(8, w.deep + k); say(`    ${why}. The Pressure Wakes ${w.deep}/8.`);
    const phase = Math.floor(w.deep / 2); if (phase <= w.phase) return; w.phase = phase;
    if (phase === 1) { say('    Someone hears their own name, said kindly.'); sb++; }
    if (phase === 2 || phase === 3) { if (phase === 3) say('    It says there is a shorter way.'); knock(); }
    if (phase === 4) { t.harvest = 1; say('    The Harvest.'); for (const p of [...up()]) if (test('spirit', 'endurance', 4, p) === 'miss') { p.gone = true; t.taken++; say(`    ${p.name} is gone.`); } w.deep = 5; check(); }
  };
  const again = why => { // the Club comes back, a step worse
    if (over) return; w.worse = Math.min(3, w.worse + 1); t.returns++; t.scenes++; t.worst = w.worse;
    const dv = 2 + w.worse; say(`  ♣ ${why}: ${the('club')} again, ${['a warning', 'closer', 'all of it'][w.worse - 1]} (DV ${dv}).`);
    if (!w.helped && w.knows && w.worse >= 2) { w.helped = true; say(`    What ${the('heart')} told you gets you through.`); return; }
    if (law) { const r = test(ta, ts, dv); if (r === 'miss') { w.against++; if (w.worse >= 2) battle(`Guards, over ${the('club')}`); else say('    They write it down.'); } else if (r === 'partial') { w.grain = Math.min(8, w.grain + 1); say(`    A day lost at a sealed door. Grain Reserves ${w.grain}/8.`); } return; }
    for (const p of [...up()]) { const r = test(ta, ts, dv, p); if (r === 'miss') { hurt(p); say(`    ${p.name} is hurt.`); } }
    if (w.worse >= 2) light(-1);
  };

  // ─── The Hall ───
  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}. ♦ ${the('diamond')}.`);
  say('The Hall.');
  const able = (a, s) => [...up()].sort((x, y) => y[a] + (y.skills[s] || 0) - x[a] - (x.skills[s] || 0));
  const cast = () => { const one = able('presence', 'sway')[0], two = able('wits', 'insight').find(p => p !== one); return [one, two].filter(Boolean).map(p => asCast(p, party.characters[people.indexOf(p)])); };
  t.scenes += 2; proof(`the truth about ${the('club')}`); say(`  You learn how ${the('club')} really began.`); // the first answer is free
  if (o.ask) { w.light--; w.knows = true; say('  You stay to ask who gained by it, and burn an hour of oil.'); }

  // ─── The Dark ───
  say(`The Dark. To ${the('spade')}, a timer of ${way}.`);
  let at = 0, thirds = 0, bells = false;
  const beat = home => {
    t.beats++; w.lit = w.light > 0;
    if (w.lit) light(-1); else { t.dark++; deep(1, '  You go on with the lamps out'); }
    if (over) return 'miss';
    if (up().filter(p => p.harm >= 2).length >= 2) { t.rests++; w.grain = Math.min(8, w.grain + 1); for (const p of up()) p.harm = Math.max(0, p.harm - 1); rest(up()); say(`    You rest. Above, they ration. Grain Reserves ${w.grain}/8.`); }
    const guide = best('wits', 'insight');
    const r = test('wits', 'insight', 3, guide, home ? 0 : cover(thirds, guide)); if (r === 'miss' && !cover.use(home ? 3 : thirds, 'The lamp bearers recognize the wrong turn')) again(home ? 'On the way up' : 'A wrong turn');
    if (sb >= o.beats && !over) { sb -= 2; if (rnd() < 0.5) deep(1, '    2 Story Beats: a wall that should be cold'); else { say('    2 Story Beats: a wick drowns.'); light(-1); } }
    return r;
  };
  while (at < way && !over && t.beats < 40) {
    const r = beat(false); if (over) break; if (r !== 'miss') at++;
    say(`  ${at}/${way}. Light ${w.light}/6${w.spare ? ' and a flask' : ''}.`);
    if (at >= (thirds + 1) * way / 3 && thirds < 2) { thirds++; again(thirds === 1 ? 'Partway' : 'Nearly there'); }
    if (!bells && at >= way / 2 && !over) {
      bells = true; t.scenes++; const tired = up().some(p => p.harm >= 2) || w.light + 6 * w.spare <= 3; w.sided = tired ? 'the rival crown' : `the crown ${the('heart')} serves`;
      say(`  Two bells. One is a shelter with oil, under the rival crown. You heed ${w.sided}.`);
      if (tired) { light(3); rest(up()); w.against++; } else { proof(`the word of ${the('heart')}`); if (test('presence', 'sway', 4) === 'miss') battle("The rival crown's wardens"); else say('    You talk your way past the rival wardens.'); }
    }
  }
  if (!over) {
    t.there = 1; t.scenes += 2; w.lit = w.light > 0;
    say(`${the('spade')[0].toUpperCase()}${the('spade').slice(1)}. ${the('diamond')[0].toUpperCase()}${the('diamond').slice(1)} is here, and so are the people who stayed.`);
    const back = people.filter(p => p.gone), names = back.map(p => p.name).join(' and '), stand = `stand${back.length > 1 ? '' : 's'} up`;
    if (back.length) {
      if (test('presence', 'sway', 3) !== 'miss') { for (const p of back) p.gone = false; say(`    You tell it a true regret. ${names} ${stand}.`); }
      else { t.early = 1; for (const p of back) p.gone = false; say(`    It wants more than that. You spend ${the('diamond')} before its time, and ${names} ${stand}.`); }
    }
    const r = test('wits', 'craft', 4); t.saved = Number(r !== 'miss');
    if (t.saved) { proof('the living, walked up behind you'); if (r === 'hit') proof(`${the('spade')}, still standing`); } else say('    You cannot bring them all.');
    let left = Math.ceil(way / 2); say('Up.');
    while (left-- > 0 && !over) beat(true);
    t.out = Number(!over);
  }
  t.left = people.filter(p => p.gone).length; t.lost = Number(over); t.grain = w.grain;

  // ─── The Reckoning ───
  if (t.out) {
    t.scenes += 2; say(`The Reckoning. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. Grain Reserves ${w.grain}/8.`);
    t.well = Number(ending(kind, { test, best, hearing: () => {
      const moot = scene('hearing', cast(), { dv: o.moot.dv, position: w.against > 2 ? -1 : 0, need: o.moot.need, limit: 4, rival: 2, levers: w.proof.length, log: !!o.log });
      say(`  Before the crowns, with ${w.proof.join('; ')}.`); for (const l of moot.log) say(`    ${l}`); say(`  Opposition ${moot.against}/4.`); return moot.won;
    } }));
    say(`  ${{ spade: ['They stand in lamplight again.', 'They come out by the wrong gate, days late, and changed.'], heart: [`${the('heart')} owns up.`, `${the('heart')} can't say it.`], club: ['The crowns move together.', 'The crowns do not move.'], diamond: ['You know why it went silent, and choose who to tell.', 'You know, and it reaches the wrong ears first.'] }[kind][1 - t.well]}`);
    t.kept = Number(!t.early); if (t.kept) say(`  You still have ${the('diamond')}. That's the next story.`);
  }
  t.proof = w.proof.length; t.sessions = t.scenes / o.scenes;
  return t;
}

export function adventures(party, options = {}, runs = 1000) {
  const sum = {};
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(adventure(party, options, i))) if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
  return sum;
}
