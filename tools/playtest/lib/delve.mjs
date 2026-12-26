// A delve: down to the Heart of a dungeon and out again. There is no map. Zones are drawn as
// they're entered, and a timer says how far it still is.
//
// Rules used
//   Worldbook, Dungeons    the four 13-card tables, the Intent Dial, and the four tracks: Air [6]
//                          fills, Light [6] burns down, Noise [4] and Attention [6] fill
//   SRD                    Position, DV, Fatigue, an hour's rest after a fight
//
// Our own calls, where the book leaves it to the table
//   - Distance is the way to the Heart, as in Running a Delve: one roll a zone, Wits + Insight at DV 3, a Success or
//     a Partial marks 1. Speed marks 2 on a Success and ticks Noise. Survey takes 1 off Air or
//     puts 1 on Light. Stealth takes 1 off Noise, and marks Distance only on a Success
//   - `cards`: what a zone brings. 'two' is a Spade and one card of any other suit, 'four' is
//     one of each, 'one' is the Spade alone. A Miss on the roll adds a Club
//   - `burn`: what runs down by itself, 1 a zone, going in and coming out: 'light', 'air' in a
//     foul place, or 'none'. `spare`: full refills of oil carried. `beats`: the GM spends 2
//     Story Beats a zone on the place itself whenever that many are banked
//   - the way out is half as many zones, rounded up, with nothing new drawn unless a roll Misses
//   - the Ace of Spades met early is a way to glimpse the Heart; it shows a crack
//   - a crack, once known, gives one try to end the boss without a fight at DV 4
import { roll, seed, rnd, pick } from './rules.mjs';
import { load, muster } from './data.mjs';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { FIGHTS } from './campaign.mjs';
import { deck } from './wilds.mjs';

export const DEFAULTS = { cards: 'two', distance: 6, burn: 'light', spare: 1, beats: 2, out: true, scenes: 5, max: 30, log: null };
export const NAMES = {
  spade: ['Air-Sealed Chamber', 'Whispering Gallery', 'Flooded Vault', 'Clockwork Junction', 'Spore Garden', 'Bell-Line Corridor', 'Keystone Arch', 'Mirror Hall', 'Pressure Vent', 'Hoard Chamber', 'Ossuary Forge', 'Observatory of Scars', 'The Heart, seen from above'],
  heart: ['Cavern-Crawler', 'Pressure Guilder', 'Aeler Under-Mason', 'Silk-Warden', 'Spore-Speaker', 'Drake-Touched Thrall', 'Iron Avenger', 'Fossil Juror', 'Hoard-Wyrd', 'Ember Imp', 'Herald Gargoyle', 'Wyrm-Bound Knight', "The Dungeon's Voice"],
  club: ['Micro-Collapse', 'Lantern Sputter', 'Pocket Gas', 'Echo-Lure', 'Leech Bloom', 'Silk Strand Snaps', 'Oath-Magnet', 'Drake Whisper', 'Patrol Net Tightens', 'Lose the Bell-Wire', 'Task Loop', 'Autonomous Spasm', 'Convergence'],
  diamond: ['Pressure Map', 'Bell-Wire Spool', 'Keystone Courtesy', 'Web-Token', 'Shed-Skin Writ', 'Reed-Charm', 'Cinder Pearl', 'Gleam Reed', 'Cold Scale', 'Proof-Mote', 'Scale Draught', 'Rime Crown', 'The Egg That Will Not Hatch'],
};
const TIERS = { I: 1, II: 2, III: 3 };

export function delve(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const people = muster(party), foes = FIGHTS[TIERS[party.tier] || 2];
  const draw = deck();
  const w = { air: 0, light: 6, noise: 0, eye: 0, way: 0, spare: o.spare, held: [], crack: false, help: 0, steps: 0, sure: false };
  const t = { zones: 0, scenes: 0, rolls: 0, fights: 0, falls: 0, dark: 0, stifled: 0, patrols: 0, early: 0, lampHeart: 0, airHeart: 0, crack: 0, boss: 0, talked: 0, treasure: 0, out: 0, lost: 0, light: 0, air: 0, noise: 0, eye: 0 };
  let sb = 0, down = true, over = false;

  const up = () => people.filter(p => p.harm < 3);
  const best = (a, s) => [...up()].sort((x, y) => y[a] + (y.skills[s] || 0) - x[a] - (x.skills[s] || 0))[0] || people[0];
  const test = (a, s, dv = 3, steps = 0, extra = 0) => {
    const p = best(a, s);
    if (w.light <= 0) steps--; else if (w.light <= 2) extra--;
    if (w.air >= 4 && a === 'body') steps--;
    const r = roll(p[a] + (p.skills[s] || 0) - (p.harm ? 1 : 0) + extra, steps - p.fatigue, dv, { boonFrom: p });
    t.rolls++; sb += r.sb; if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1));
    return r.outcome;
  };
  const show = () => `Air ${w.air}/6, Light ${w.light}/6, Noise ${w.noise}/4, Attention ${w.eye}/6`;
  const hurt = (k, all) => { for (const p of all ? up() : [pick(up()) || people[0]]) p.harm = Math.min(3, p.harm + k); if (!up().length) over = true; };
  const tire = () => { const p = pick(up()); if (p) p.fatigue = Math.min(p.fatigueCap, p.fatigue + 1); };
  const mend = () => { for (const p of people) p.harm = Math.min(2, p.harm); };
  const battle = (list, why) => {
    if (over) return false;
    t.fights++; mend();
    const r = fight(people, load('scenarios', pick(list)), { banked: Math.min(4, sb) }); sb = 0; t.falls += r.falls;
    const won = r.outcome === 'won';
    say(`    ${why}: ${won ? 'beaten' : 'lost'}${r.falls ? `, ${r.falls} down` : ''}.`);
    if (!won) { over = true; return false; }
    mend(); rest(people); return true;
  };
  const light = k => { w.light = Math.max(0, Math.min(6, w.light + k)); if (k < 0) t.light -= k; if (!w.light && w.spare) { w.spare--; w.light = 6; say('    You fill the lamp from the spare oil.'); } };
  const air = k => {
    if (k > 0) t.air += k; w.air = Math.max(0, w.air + k);
    if (w.air >= 6) { t.stifled++; w.air = 6; say('    The air is gone.'); for (const p of up()) if (roll(p.body + (p.skills.endurance || 0), 0, 4, { boonFrom: p }).outcome === 'miss') p.harm = Math.min(3, p.harm + 1); if (!up().length) over = true; }
  };
  const noise = k => { w.noise = Math.max(0, w.noise + k); if (k > 0) t.noise += k; if (w.noise >= 4 && !over) { w.noise = 0; t.patrols++; t.scenes++; battle(foes.warm, 'Something heard you'); } };
  const eye = k => {
    t.eye += k; w.eye += k; say(`    The dungeon notices: Attention ${Math.min(6, w.eye)}/6.`);
    if (w.eye >= 6 && !over) { w.eye = 0; if (down) { t.early++; t.scenes++; battle(foes.main, 'The dungeon sends its answer'); } else if (test('body', 'athletics', 4) !== 'hit') hurt(1, true); }
  };
  const far = k => { w.way = Math.max(0, Math.min(o.distance, w.way + k)); };
  const crack = from => { if (!w.crack) { w.crack = true; t.crack = 1; say(`    ${from} shows you how the Heart can be undone.`); } };
  const use = (...names) => { const i = w.held.findIndex(x => names.includes(x)); if (i < 0) return false; say(`    You use the ${w.held[i]}.`); w.held.splice(i, 1); return true; };

  const ZONE = [
    () => { if (test('body', 'endurance', 3) !== 'hit') air(1); },
    () => { noise(1); if (test('wits', 'craft', 4) === 'miss') eye(1); },
    () => { if (use('Reed-Charm')) return; if (test('body', 'athletics', 4) !== 'hit') light(-1); if (test('wits', 'lore', 3) === 'hit') { far(1); tire(); } },
    () => { const r = test('wits', 'craft', 3); if (r === 'hit') { if (w.light <= 3) light(1); else if (w.air > 1) air(-1); else w.eye = Math.max(0, w.eye - 1); } else if (r === 'miss') noise(1); },
    () => { if (test('wits', 'lore', 2) === 'hit') { light(1); up().forEach(p => { p.fatigue = Math.max(0, p.fatigue - 1); }); } else tire(); },
    () => { if (use('Bell-Wire Spool')) return; if (test('wits', 'craft', 4) !== 'hit' && test('wits', 'stealth', 3, -1) !== 'hit') noise(2); },
    () => { if (use('Keystone Courtesy')) return; const p = up().find(q => q.boons > 0); if (p) p.boons--; else { eye(1); if (test('body', 'athletics', 5) === 'miss') { hurt(1, true); noise(2); } } },
    () => { tire(); },
    () => { if (test('wits', 'lore', 4) === 'miss') { hurt(1); noise(1); } },
    () => { t.treasure++; if (test('presence', 'insight', 3) === 'miss') battle(foes.warm, "The hoard's guardian"); else found(draw('diamond')); },
    () => { if (test('wits', 'insight', 3) !== 'hit') tire(); w.help++; },
    () => { crack('The Observatory'); eye(1); },
    () => { crack('The glimpse'); eye(1); },
  ];
  const PERSON = [
    () => far(1), () => { w.held.push('Pressure Map'); }, () => { w.sure = true; }, () => { w.sure = true; }, () => { if (w.light <= 4) light(1); else air(-1); },
    () => { eye(1); }, () => { w.help++; }, () => { if (test('wits', 'lore', 3) === 'miss') tire(); }, () => { t.treasure++; }, () => { light(1); tire(); },
    () => { if (test('presence', 'sway', 3) === 'miss') eye(1); }, () => { crack('The knight'); }, () => { if (down) far(1); crack('The Voice'); },
  ];
  const TROUBLE = [
    () => { for (const p of up()) if (roll(p.body + (p.skills.athletics || 0), -p.fatigue, 3, { boonFrom: p }).outcome === 'miss') p.harm = Math.min(3, p.harm + 1); if (!up().length) over = true; noise(1); },
    () => { light(-1); }, () => { air(1); if (test('body', 'endurance', 3) === 'miss') tire(); },
    () => { if (use('Bell-Wire Spool')) return; if (test('wits', 'endurance', 4) === 'miss') { eye(1); tire(); } },
    () => { if (test('wits', 'stealth', 3) === 'miss') battle(foes.warm, 'The bloom'); },
    () => { if (down) far(-1); if (test('body', 'athletics', 3) === 'miss') hurt(1); },
    () => {}, () => { eye(1); if (test('wits', 'stealth', 4) === 'miss') tire(); }, () => { if (test('wits', 'stealth', 3, -1) === 'miss') noise(2); },
    () => { if (use('Pressure Map')) return; if (test('wits', 'lore', 4) === 'hit') found(draw('diamond')); else if (down) far(-2); else w.steps++; },
    () => { tire(); if (test('wits', 'insight', 3) === 'miss' && down) far(-1); },
    () => { if (test('wits', 'craft', 4) !== 'hit') noise(1); },
    () => { eye(6 - w.eye); },
  ];
  function found([, r]) { const name = NAMES.diamond[r]; t.treasure++; say(`    You come away with ${name.startsWith('The ') ? name : `the ${name}`}.`); if (name === 'Gleam Reed') light(1); if (name === 'Proof-Mote' || r === 12) crack(`The ${name}`); if (r === 6 || r === 8 || r === 10) eye(1); w.held.push(name); }
  function resolve([suit, r]) {
    if (over) return;
    t.scenes++; say(`  ${{ spade: '♠', heart: '♥', club: '♣', diamond: '♦' }[suit]} ${NAMES[suit][r]}`);
    if (suit === 'spade') ZONE[r](); if (suit === 'heart') PERSON[r](); if (suit === 'diamond') found([suit, r]);
    if (suit === 'club') { if (w.sure) { w.sure = false; say('    Your guide sees you past it.'); } else TROUBLE[r](); }
  }
  const beats = () => { // the environment first: one spend a zone
    if (sb < o.beats || over) return; sb -= 2;
    const on = pick(['light', 'air', 'noise', 'eye']); say(`    2 Story Beats: ${{ light: 'the lamp sputters', air: 'a stale pocket', noise: 'loose stone', eye: 'a chime in the walls' }[on]}.`);
    if (on === 'light') light(-1); if (on === 'air') air(1); if (on === 'noise') noise(1); if (on === 'eye') eye(1);
  };
  const step = () => {
    if (o.burn === 'light') light(-1); if (o.burn === 'air') air(1);
    if (w.light <= 0) { t.dark++; if (!w.hunted) { w.hunted = true; t.scenes++; battle(foes.warm, 'Something finds you in the dark'); } } else w.hunted = false; // once each time the light goes
    if (w.air >= 6 && o.burn !== 'air') air(0);
    const intent = w.light <= 2 && !w.spare || w.air >= 4 ? 'survey' : w.noise >= 3 ? 'stealth' : w.noise === 0 && w.light > 2 ? 'speed' : 'plain';
    const r = test('wits', 'insight', 3 + (w.eye >= 3 ? 1 : 0), 0, Math.min(2, w.help)); w.help = 0;
    if (intent === 'survey' && r === 'hit') { if (w.light <= 2) light(1); else air(-1); }
    if (intent === 'stealth' && r === 'hit') noise(-1);
    if (intent === 'speed') noise(1);
    return [r, r === 'miss' || (intent === 'stealth' && r !== 'hit') ? 0 : intent === 'speed' && r === 'hit' ? 2 : 1, intent];
  };

  while (!over && w.way < o.distance && t.zones < o.max) {
    t.zones++;
    const at = `Zone ${t.zones}. ${show()}. Distance ${w.way}/${o.distance}.`;
    const [r, moved, intent] = step();
    say(`${at} ${intent === 'plain' ? '' : `${intent[0].toUpperCase()}${intent.slice(1)}: `}${r}.`);
    far(moved);
    const cards = [draw('spade')];
    if (o.cards === 'four') cards.push(...['heart', 'club', 'diamond'].sort(() => rnd() - 0.5).map(s => draw(s)));
    if (o.cards === 'two') cards.push(draw(pick(['heart', 'club', 'diamond'])));
    if (r === 'miss') cards.push(draw('club'));
    for (const c of cards) resolve(c);
    beats();
  }
  if (!over && w.way >= o.distance) {
    t.scenes += 2; t.lampHeart = w.light + 6 * w.spare; t.airHeart = w.air; t.heart = 1;
    say(`The Heart. ${show()}.`);
    if (w.crack && test('presence', 'sway', 4) === 'hit') { t.talked = 1; t.boss = 1; say('    You use what you know, and it comes undone.'); } else t.boss = Number(battle(foes.end, 'The Heart'));
  }
  down = false;
  if (t.boss && !over) {
    w.steps = o.out ? Math.ceil(t.zones / 2) : 0;
    while (w.steps-- > 0 && !over) { const at = `Out, ${w.steps + 1} to go. ${show()}.`; const [r, , intent] = step(); say(`${at} ${intent === 'plain' ? '' : `${intent}: `}${r}.`); if (r === 'miss') resolve(draw('club')); beats(); }
    t.out = Number(!over); if (t.out) say('Daylight.');
  }
  t.lost = Number(over); t.sessions = t.scenes / o.scenes; t.hurt = people.reduce((s, p) => s + p.harm, 0);
  return { ...t, held: w.held };
}

export function delves(party, options = {}, runs = 1000) {
  const sum = {};
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(delve(party, options, i))) if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
  return sum;
}
