// An expedition into the Wilds: find a lost place and get home. It should feel like a classic
// hexcrawl, but there is no map and nothing to count: it runs on ordinary travel legs.
//
// Rules used
//   SRD Travel             four cards a leg, the Club sizing the Travel Timer, the road roles,
//                          and the Supply Timer [4]
//   Worldbook, The Wilds   the four 13-card tables, the Wilds Timer [6], Weather Whims, camp
//                          boons and the Manifestation table
//
// Our own calls, where the books leave it to the table
//   - finding the place is a timer, Lost Place [6]: each leg marks 1, and so does each real
//     clue. When it fills, the next leg ends there, with something keeping it
//   - `respect`: the party leaves an offering wherever a card asks for one. `forget` is how
//     often the table misses that a card wanted it
//   - a party with 3 or 4 Supply marked stops for a day to forage: Wits + Insight at DV 3
//   - when the land manifests, the Wilds Timer goes back to `after`
//   - `amends`: the camp boon of a story for a road spirit also takes 1 off the Wilds Timer
import { roll, seed, rnd, pick, chance } from './rules.mjs';
import { audit, load, ready } from './data.mjs';
import { getTierFromXp } from '../../../utilities/javascript/fates-edge-web-client/js/core/tiers.js';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { FIGHTS, night, numeral, train } from './campaign.mjs';

export const DEFAULTS = {
  draw: 'four',    // 'four': the SRD's leg. 'one': the Wilds' fast version, one roll, a place, and a Club on a Miss
  sought: false,   // with 'one': a Success also draws who or what you were looking for, a Heart or a Diamond
  respect: true, forget: 0.15, after: 0, amends: false,
  search: 6,       // size of the Lost Place timer
  ease: 20, legs: 12, xp: 8, scenes: 5, // the longest expedition, then XP and scenes a session
  log: null, blows: false,
};
const PLACES = ['Crossing Point', 'Lookout Knoll', 'Old Road', 'Shelter Hollow', 'Water Source', 'Windbreak', 'Ruined Outpost', 'Bad Ground', 'Gate Gully', 'Boundary Row', 'Worksite', 'Signal Height', 'Trail Nexus'];
const PEOPLE = ['Forager Child', 'Guide', 'Warden Patrol', 'Caravan Crew', 'Pilgrims', 'Poachers', 'Hermit-Healer', 'Prospectors', 'War-Band', 'Monster-Hunter', 'Quartermaster', 'Claimant Chief', 'The Stranger'];
const TROUBLE = ['Weather Turn', 'Doubleback', 'Prowlers Shadow', 'Route Blocked', 'Quarantine Sign', 'Territorial Beast', 'Elemental Front', 'Paper vs Spear', 'Supply Pinch', 'Pursuit', 'Bad Omen', 'General Alarm', 'Catastrophe'];
const FINDS = ['Cache Token', 'Right-of-Pass', "Warden's Favor", 'Weather Window', 'Water Deed', 'Route Song', 'Remount Hire', 'Truce Cord', 'Toll Waiver', 'Favor Owed', 'Private Audience', 'Road Commission', "Earth's Exception"];
const NAMES = { spade: PLACES, heart: PEOPLE, club: TROUBLE, diamond: FINDS };
const clubTimer = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4); // r counts from the 2

/** A shuffled deck: every card comes up once before any comes up twice. */
export function deck() {
  let cards = [];
  const fill = () => { cards = ['spade', 'heart', 'club', 'diamond'].flatMap(s => Array.from({ length: 13 }, (_, r) => [s, r])).sort(() => rnd() - 0.5); };
  return suit => {
    if (!cards.length || (suit && !cards.some(c => c[0] === suit))) fill();
    return cards.splice(suit ? cards.findIndex(c => c[0] === suit) : 0, 1)[0];
  };
}

export function expedition(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const sheets = structuredClone(party.characters).map(c => ({ ...c, plan: [...(c.plan || [])], bank: Math.max(0, party.budget - audit(c).xp) }));
  let xp = party.budget;
  const outfit = old => sheets.map((c, i) => Object.assign(ready(c, numeral(getTierFromXp(xp).tier)), { boons: 1 }, old && { harm: old[i].harm, fatigue: 0, boons: old[i].boons }));
  let people = outfit();

  let back = false, trail = 0;
  const draw = deck();
  const w = { land: 0, supply: 0, held: [], help: 0, nav: 0, days: 0 };
  const t = { days: 0, legs: 0, cards: 0, rolls: 0, scenes: 0, fights: 0, lostFights: 0, falls: 0, clues: 0, manifest: 0, hungry: 0, starved: 0, astray: 0, high: 0, found: 0, won: 0, home: 0, sessions: 0, land: 0, spared: 0 };
  let sb = 0;

  const best = (a, s) => [...people].filter(p => p.harm < 3).sort((x, y) => y[a] + (y.skills[s] || 0) - x[a] - (x.skills[s] || 0))[0] || people[0];
  const test = (a, s, dv = 3, steps = 0, extra = 0) => {
    const p = best(a, s), r = roll(p[a] + (p.skills[s] || 0) - (p.harm ? 1 : 0) + extra, steps - p.fatigue, dv, { boonFrom: p });
    t.rolls++; sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1));
    return r.outcome;
  };
  const tick = (k, why) => {
    w.land += k; t.land += k; say(`    The land notices${why ? ` (${why})` : ''}: Wilds Timer ${Math.min(6, w.land)}/6.`);
    if (w.land >= 6) { w.land = o.after; manifest(); }
  };
  const offer = (k, why) => { if (!o.respect || chance(o.forget)) { tick(k, why); return false; } return true; };
  const hurt = k => { const p = pick(people.filter(q => q.harm < 2)) || people[0]; p.harm = Math.min(2, p.harm + k); };
  const tire = () => { const p = pick(people); p.fatigue = Math.min(p.fatigueCap, p.fatigue + 1); };
  const thirst = k => { w.supply = Math.max(0, Math.min(4, w.supply + k)); };
  const day = () => {
    w.days++; t.days++;
    if (w.supply >= 4) { t.starved++; for (const p of people) p.harm = Math.min(2, p.harm + 1); } else if (w.supply === 3) t.hungry++;
    const short = w.supply >= 3;
    night(people, sheets);
    if (short) for (const p of people) p.fatigue = Math.min(p.fatigueCap, 1);
  };
  const stray = () => { t.astray++; day(); };
  const foes = () => Math.min(3, numeral(getTierFromXp(Math.max(0, xp - o.ease)).tier)); // the GM Guide: ease into a new Tier
  const battle = (kind, why, id) => {
    t.fights++;
    const r = fight(people, load('scenarios', id || pick(FIGHTS[foes()][kind])), { banked: Math.min(4, sb), terms: true, log: o.blows ? o.log : null });
    sb = 0; t.falls += r.falls;
    const won = r.outcome === 'won'; t.lostFights += !won;
    say(`    ${why}: ${won ? 'beaten' : r.outcome === 'yielded' ? 'they take your packs and let you go' : 'lost'}${r.falls ? `, ${r.falls} down` : ''}.`);
    for (const p of people) p.harm = Math.min(2, p.harm);
    if (!won) thirst(2);
    rest(people);
    return won;
  };
  const clue = from => {
    if (back || trail >= o.search) return;
    trail++; t.clues++; say(`    A clue from ${from}: Lost Place ${trail}/${o.search}.`);
  };
  const spare = (...names) => { const i = w.held.findIndex(x => names.includes(x)); if (i < 0) return false; say(`    You use ${w.held[i]}.`); w.held.splice(i, 1); t.spared++; return true; };

  function manifest() {
    t.manifest++; t.scenes++;
    const m = 1 + Math.floor(rnd() * 6);
    say(`    The land manifests: ${['a Cairn-Wight', 'a storm that follows', 'the path shifts', 'a ghost procession', 'the land speaks', 'the ninth step'][m - 1]}.`);
    if (m === 1) { if (o.respect) w.held.push('Cache Token'); else battle('main', 'The Cairn-Wight'); }
    if (m === 2) w.nav = -1;
    if (m === 3 && test('wits', 'lore', 5) !== 'hit') { stray(); stray(); }
    if (m === 4) { if (o.respect) stray(); else if (test('spirit', 'endurance', 4) !== 'hit') hurt(1); }
    if (m === 6) { w.land = 0; stray(); }
  }

  const PLACE = [
    () => offer(1, 'a crossing unpaid'),
    () => { if (test('wits', 'lore', 3) === 'hit') clue('the knoll'); },
    () => { w.help++; sb++; offer(1, 'no story for the ghosts'); },
    () => { for (const p of people) p.fatigue = 0; offer(1, 'soot left as you found it'); },
    () => { w.supply = 0; offer(1, 'water taken'); },
    () => { thirst(-1); offer(1, 'a fire used'); },
    () => { if (test('wits', 'insight', 4) === 'hit') found(draw('diamond')); else tick(1, 'a ruin disturbed'); },
    () => { if (test('body', 'athletics', 4) === 'miss') { thirst(1); tick(1, 'bad ground'); } },
    () => { w.help++; },
    () => offer(2, 'a boundary crossed'),
    () => { if (test('wits', 'craft', 3) === 'hit') thirst(-1); offer(1, 'tools taken'); },
    () => { if (!back) { tick(1, 'a fire on the height'); resolve(draw('heart')); } },
    () => { if (!back) { if (test('spirit', 'endurance', 4) === 'miss') tick(2, "the dead's path"); else clue("the dead's path"); } },
  ];
  const guided = from => { if (offer(1, 'a kindness unpaid')) clue(from); };
  const PERSON = [
    () => guided('the child'), () => { w.help++; clue('the guide'); },
    () => { if (test('presence', 'sway', 3) === 'miss') stray(); }, () => { w.help++; thirst(-1); },
    () => { day(); for (const p of people) p.boons = Math.min(5, p.boons + 1); offer(2, "the shrine's question"); },
    () => clue('the poachers'), () => { for (const p of people) p.harm = Math.max(0, p.harm - 1); },
    () => { day(); found(draw('diamond')); },
    () => { if (test('presence', 'sway', 4) === 'miss') battle('warm', 'The war-band'); },
    () => { if (test('wits', 'lore', 4) === 'miss') tick(2, 'a blood-debt'); else { battle('warm', 'The lair', foes() > 1 ? 'beasts' : null); found(draw('diamond')); } },
    () => { w.supply = 0; }, () => { w.help++; clue('the chief'); }, () => { if (o.respect) clue('the Stranger'); },
  ];
  const TRIAL = [
    () => { if (spare('Weather Window')) return; w.nav = -1; tire(); tick(1, 'the weather turns'); },
    () => { if (spare('Route Song', 'Right-of-Pass')) return; if (test('wits', 'lore', 4) !== 'hit') { stray(); if (chance(0.5)) tick(1, 'your own prints'); } },
    () => { if (test('wits', 'stealth', 4) !== 'hit') battle('warm', 'The prowlers'); },
    () => { if (test('body', 'athletics', 4) === 'miss') { tire(); tick(1, 'the rocks shift'); } },
    () => { if (spare("Warden's Favor")) return; if (test('presence', 'sway', 4) === 'miss') stray(); },
    () => { if (w.supply <= 2) { thirst(1); say('    You leave it food.'); } else if (test('wits', 'stealth', 4) === 'miss') battle('main', 'The beast'); },
    () => { if (spare('Weather Window')) return; if (test('body', 'athletics', 4) !== 'hit') hurt(1); },
    () => { if (spare('Favor Owed')) return; const r = test('presence', 'sway', 4); if (r === 'hit') w.held.push('Favor Owed'); if (r === 'miss') tick(2, 'the wrong side'); },
    () => { if (spare('Water Deed', 'Cache Token')) { w.supply = 0; return; } if (test('wits', 'insight', 3) === 'hit') { thirst(-1); offer(1, 'no thanks given'); } else thirst(1); },
    () => { if (spare('Remount Hire', 'Truce Cord')) return; if (w.supply < 3) thirst(1); else battle('warm', 'The hunters'); },
    () => { if (o.respect && !chance(o.forget)) w.help++; else tick(2, 'an omen ignored'); },
    () => { if (spare("Warden's Favor", 'Road Commission')) return; if (test('presence', 'sway', 4) === 'miss') battle('main', 'The levy'); },
    () => { if (spare("Earth's Exception")) return; if (test('wits', 'insight', 5) !== 'hit') { for (const p of people) p.harm = Math.min(2, p.harm + 2); } },
  ];
  function found([, r]) { const name = FINDS[r]; say(`    You come away with ${name}.`); if (name === 'Private Audience') clue('the audience'); else if (name === 'Cache Token' && w.supply >= 2) w.supply -= 2; else w.held.push(name); }
  function resolve([suit, r]) {
    t.cards++; t.scenes++; say(`  ${{ spade: '♠', heart: '♥', club: '♣', diamond: '♦' }[suit]} ${NAMES[suit][r]}`);
    if (suit === 'spade') PLACE[r](); if (suit === 'heart') PERSON[r](); if (suit === 'club') TRIAL[r](); if (suit === 'diamond') found([suit, r]);
  }

  // ─── The legs ───
  while (t.legs < o.legs && !t.home) {
    t.legs++;
    const arriving = !back && trail >= o.search;
    const whim = Math.floor(rnd() * 6); // glass-clear, fog, rain, dry cold or heat, shifting wind, omen sky
    const place = draw('spade'), cards = o.draw === 'four' ? [place, draw('heart'), draw('club'), draw('diamond')] : [place];
    const size = o.draw === 'four' ? clubTimer(cards[2][1]) : 1;
    say(`Leg ${t.legs}${back ? ', homeward' : arriving ? ', to the lost place' : ''}: ${['glass-clear', 'low fog', 'trickle rain', 'dry cold', 'a shifting wind', 'an omen sky'][whim]}. Supply ${w.supply}/4, Wilds Timer ${w.land}/6, Lost Place ${trail}/${o.search}.`);
    if (whim === 0) w.help++; if (whim === 2) w.help--; if (whim === 4) sb++;
    if (test('wits', 'craft') === 'hit') thirst(-1); else thirst(1);
    if (o.draw === 'four') { cards.sort(() => rnd() - 0.5); test('presence', 'insight'); }
    let filled = 0, met = 0, spent = false;
    while (filled < size && w.days < 400) {
      const r = test('wits', 'lore', 3 + (w.land >= 3 ? 1 : 0), w.nav, Math.min(2, w.help)); w.help = 0; w.nav = 0;
      if (o.draw === 'one') { filled = 1; if (r === 'miss') cards.push(draw('club')); else if (r === 'hit' && o.sought) cards.push(draw(chance(0.5) ? 'heart' : 'diamond')); else if (r === 'partial') { if (chance(0.5)) thirst(1); else tire(); } while (met < cards.length) resolve(cards[met++]); } else {
        if (r !== 'miss') filled++;
        if (met < 4 && filled >= (met + 1) * size / 5) resolve(cards[met++]);
      }
      if (sb >= 4 && !spent) { // once a leg, 2 Beats on the country, which also ticks the Wilds Timer
        spent = true; sb -= 2; const on = pick(['water', 'time', 'weather']);
        say(`    2 Story Beats: ${{ water: 'a dry spring', time: 'a lost day', weather: 'the sky closes' }[on]}.`);
        if (on === 'water') thirst(1); if (on === 'time') stray(); if (on === 'weather') w.nav = -1;
        tick(1, 'the country is spent against you');
      }
      day();
      if (w.supply >= 3) { const out = test('wits', 'insight'); thirst(out === 'hit' ? -2 : out === 'partial' ? -1 : 0); say(`    You stop to forage: ${out}. Supply ${w.supply}/4.`); if (out !== 'miss') offer(1, 'nothing left for the land'); day(); }
    }
    while (met < cards.length) resolve(cards[met++]);
    if (whim === 3) thirst(1);
    if (o.amends && o.respect && w.land) { w.land--; say(`    At camp you tell the road a story: Wilds Timer ${w.land}/6.`); }
    if (w.land >= 3) t.high++;
    if (back) t.home = 1;
    else if (arriving) { t.found = 1; t.scenes++; back = true; say('  You find it.'); t.won = Number(battle('main', 'What keeps it')); } else { trail = Math.min(o.search, trail + 1); if (trail >= o.search) say('  You know where it is.'); }
    if (Math.floor(t.scenes / o.scenes) > t.sessions) { const n_ = Math.floor(t.scenes / o.scenes) - t.sessions; t.sessions += n_; xp += o.xp * n_; for (const c of sheets) { c.bank += o.xp * n_; train(c, numeral(getTierFromXp(xp).tier)); } people = outfit(people); }
  }
  return { ...t, xp, sheets };
}

export function expeditions(party, options = {}, runs = 500) {
  const sum = {};
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(expedition(party, options, i))) if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
  return sum;
}
