// A caravan campaign on the Way of Silk: ten legs, two circuits of five markets.
//
// Rules used
//   SRD Travel       four cards a leg, the Club sizing the Travel Timer; Guide, Scout,
//                    Quartermaster and Watch; one thing met every 1-2 segments
//   SRD Equipment    Supply Timer [4]: low, dangerously low (Fatigue daily), empty (Harm daily)
//   GM Guide         Scrip Timer: earnings fill it, spending drains it, zero is broke
//                    a good sale 2, a Partial 1, autumn 1 more; provisions, goods, a toll or a
//                    repair 1 each; a feud settled in coin 2; a camel string adds 1 once a season
//   Way of Silk      Standing [6], Feud [4], Exposure [6], Mount Damage [4], the Season Wheel;
//                    Story Beats shared out, with one segment of Supply a leg at most
//   Player's Guide   terrestrial Patrons: one favor a leg for 1 Obligation, Assets for 2,
//                    capacity Spirit + Presence, and what happens when it fills
//
// Our own calls, where the books leave it to the table
//   - an odd-numbered Heart means harm and the rest want a toll or a talk; 7 and up is a hard fight
//   - carrying the Patron's goods is the Player's Guide's "escort a caravan": it clears 2
//     Obligation, and takes 1 off your own sale
//   - Standing falls by 1 when the season turns after a season without a promise kept, and by 1
//     when raiders take the goods; the Patron's sealed goods raise Exposure on an odd Diamond
//   - Standing rises, once a leg, when the Patron's goods arrive or a feud is settled
//   - at Feud 2 or more the speaker offers blood-silver, if the party can spare 2 scrip
//   - with `story`, as in Give the Road a Story: the rival has a scene at the end of each season
//     they haven't already had one, his people offer terms to the last one standing, a party
//     stuck at the same scrip is offered a captive's freedom for 2, and the year ends at a
//     Council Moot. Each of those that goes well is an argument to use there: Persuasion [8]
//     at DV 4 against Opposition [4], one step up at Standing 5 and one down at 1, with the
//     rival ticking Opposition every other round. A party stuck at 0 or 1 scrip is offered
//     well-paid work with a catch: 2 scrip for 1 Exposure
//   - three days at each market, two weeks when a circuit ends
import { roll, seed, rnd, pick } from './rules.mjs';
import { audit, load, ready } from './data.mjs';
import { getTierFromXp } from '../../../utilities/javascript/fates-edge-web-client/js/core/tiers.js';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { scene } from './intrigue.mjs';
import { FIGHTS, asCast, capacity, night, numeral, train } from './campaign.mjs';

export const STOPS = ['Fhara', 'the Sidhi coast', 'Pereshi', 'Kuvani', 'the Tulkani circles'];
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
export const DEFAULTS = {
  legs: 10, scrip: 6, patron: 'assets', // 'none', 'favors', or 'assets' (favors, a camel string and a guide)
  carry: 2,       // carry the Patron's goods once the party owes this much
  refill: 1,      // scrip to provision the caravan at a market
  stock: 1,       // scrip to buy the next leg's goods; without them there's little to sell
  gift: true,     // the Traveler's Gift, woken on the road each day
  xp: 8, arcXp: 10, roadBeats: 0.5, // share of the road's Story Beats the GM spends on scarcity
  story: false,   // a rival every season, and a Council Moot to finish
  moot: { need: 8, firm: true, rival: 2 }, // Persuasion's size, DV 4 whatever the Exposure, and how often the rival ticks Opposition
  kind: true,     // with story: share water with the rival, and turn down his silver
  log: null, blows: false, // tell each fight blow by blow too
};
const card = () => 2 + Math.floor(rnd() * 13);
const clubTimer = r => (r === 14 ? 10 : r >= 11 ? 8 : r >= 6 ? 6 : 4);
const pool = (p, a, s) => p[a] + (p.skills[s] || 0) - (p.harm ? 1 : 0);
const best = (people, a, s, not = []) => [...people].filter(p => p.harm < 3 && !not.includes(p)).sort((x, y) => pool(y, a, s) - pool(x, a, s))[0];

export function caravan(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const sheets = structuredClone(party.characters).map(c => ({ ...c, plan: [...(c.plan || [])], bank: Math.max(0, party.budget - audit(c).xp) }));
  const carry = sheets.map(() => ({ harm: 0, fatigue: 0, obligation: 0 }));
  const has = { camels: o.patron === 'assets', guide: o.patron === 'assets' };
  const w = { scrip: Math.floor(o.scrip / 2), supply: 0, standing: 2, feud: 0, exposure: 0, mounts: 0, goods: true, seen: true, boost: '', still: 0, met: false, witnesses: [] };
  let earned = party.budget, trained = party.budget;
  const rows = [];

  for (let leg = 1; leg <= o.legs; leg++) {
    const tier = numeral(getTierFromXp(earned).tier), foes = Math.min(3, numeral(getTierFromXp(trained).tier));
    const people = sheets.map((c, i) => Object.assign(ready(c, tier), { ...carry[i], boons: 1 }));
    const season = SEASONS[Math.floor((leg - 1) / 2.5) % 4];
    const to = STOPS[leg % 5];
    const row = { leg, tier, season, to, days: 0, fights: 0, lost: 0, falls: 0, broke: 0, flush: 0, favor: 0, acted: 0, hungry: 0, starved: 0, feuds: 0, exposed: 0, sold: 0, unpaid: 0, lowest: 0, settled: 0 };
    if (leg > 1 && season !== SEASONS[Math.floor((leg - 2) / 2.5) % 4]) { if (!w.seen) { w.standing = Math.max(0, w.standing - 1); say('  The season turns, and nobody has seen you keep a promise.'); } w.seen = false; w.met = false; }
    let sb = 0, favorLeft = o.patron !== 'none';
    const owed = () => people.reduce((t, p) => t + p.obligation, 0);
    const owe = k => { // whoever has the most room takes the debt
      const p = [...people].sort((a, b) => (capacity(b) - b.obligation) - (capacity(a) - a.obligation))[0];
      p.obligation += k;
      if (p.obligation >= capacity(p)) { row.acted++; p.obligation = Math.floor(capacity(p) / 2); say('  The Patron calls in the debt.'); }
    };
    if (leg === 1 && o.patron === 'assets') { owe(2); owe(2); }
    const favor = why => { if (!favorLeft) return false; favorLeft = false; row.favor++; owe(1); say(`  A favor from the Patron: ${why}.`); return true; };
    const test = (p, a, s, dv = 3, extra = 0, steps = 0) => { const r = roll(pool(p, a, s) + extra, steps - p.fatigue, dv, { boonFrom: p }); sb += r.sb; if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome; };
    const hungry = k => { w.supply = Math.min(4, w.supply + k); row.lowest = Math.max(row.lowest, w.supply); };
    const pay = k => { if (w.scrip < k) return false; w.scrip -= k; return true; };
    const battle = (kind, why, terms = false) => {
      const id = pick(FIGHTS[foes][kind]);
      const r = fight(people, load('scenarios', id), { banked: Math.min(4, sb), terms, log: o.blows ? o.log : null }); sb = 0;
      row.fights++; row.falls += r.falls; const won = r.outcome === 'won'; row.lost += !won;
      say(`  ${why}: ${id}, ${won ? 'won' : r.outcome === 'yielded' ? 'terms taken' : 'lost'} in ${r.exchanges} exchanges${r.falls ? `, ${r.falls} down` : ''}.`);
      for (const p of people) p.harm = Math.min(2, p.harm);
      if (!won) { w.scrip = Math.max(0, w.scrip - 1); w.mounts++; w.standing = Math.max(0, w.standing - 1); }
      rest(people);
      return won;
    };

    // ─── The road ───
    const [spade, heart, club, diamond] = [card(), card(), card(), card()];
    const size = clubTimer(club);
    say(`Leg ${leg}, ${season}: to ${to}. Timer [${size}]. Scrip ${w.scrip}/${o.scrip}, Supply ${w.supply}/4.`);
    const guide = best(people, 'wits', 'lore');
    const keeper = best(people, 'wits', 'craft', [guide]), watch = best(people, 'presence', 'insight', [guide, keeper]);
    const load_ = o.patron !== 'none' && owed() >= o.carry; // the Patron's goods ride along
    if (test(keeper, 'wits', 'craft') === 'hit') w.supply = Math.max(0, w.supply - 1); else hungry(1);
    test(watch, 'presence', 'insight');
    const meet = [['spade', spade], ['heart', heart], ['club', club], ['diamond', diamond]].sort(() => rnd() - 0.5);
    let filled = 0, met = 0, easy = 0, dry = false;
    while (filled < size && row.days < 30) {
      row.days++;
      const r = test(guide, 'wits', 'lore', 3, (o.gift && people.some(p => p.talents.has('Familiar')) ? 1 : 0) + (has.guide ? 1 : 0), easy); easy = 0;
      if (r !== 'miss') filled++;
      if (w.supply >= 4) { row.starved++; for (const p of people) p.harm = Math.min(2, p.harm + 1); } else if (w.supply === 3) { row.hungry++; for (const p of people) p.fatigue = Math.min(p.fatigueCap, p.fatigue + 1); }
      if (w.supply >= 3 && favor('full packs')) w.supply = 0;
      if (met < 4 && filled >= (met + 1) * size / 5) {
        const [suit, rank] = meet[met++];
        if (suit === 'spade') { // hard ground
          const p = best(people, 'wits', 'insight'); const out = test(p, 'wits', 'insight', rank > 10 ? 4 : 3);
          if (out === 'miss') { w.mounts++; say('  Hard ground: a camel goes lame.'); }
        } else if (suit === 'club') {
          const p = best(people, 'body', 'endurance'); const out = test(p, 'body', 'endurance', season === 'summer' ? 4 : 3);
          if (out !== 'hit') hungry(1);
          if (out === 'miss') for (const q of people) q.fatigue = Math.min(q.fatigueCap, q.fatigue + 1);
          say(`  Pressure (${season === 'summer' ? 'heat' : 'weather and thirst'}): ${out}.`);
        } else if (suit === 'heart') {
          if (rank % 2) {
            const hard = rank >= 7;
            if (hard && favor('an escort')) battle('warm', 'Raiders, with an escort at your side'); else battle(hard ? 'main' : 'warm', 'Raiders');
            if (++w.feud >= 4) { row.feuds++; w.feud = 0; say('  The feud comes due.'); w.met = true; if (!pay(2) && battle('main', 'Blood-price', o.story) && o.story) w.witnesses.push('beat him fairly'); }
          } else if (favor('past the toll')) { /* waved through */ } else if (!(w.scrip > 1 && pay(1))) {
            const out = test(best(people, 'presence', 'sway'), 'presence', 'sway');
            if (out === 'miss') { row.days++; w.exposure++; }
            say(`  A toll you can't pay: talk, ${out}.`);
          } else say('  A toll, paid.');
        } else { // leverage: a shortcut, a friendly face
          easy = 1; say('  A friendly face, or a shorter road.');
          if (load_ && rank % 2) { w.exposure++; say("  Officers take an interest in the Patron's sealed goods."); }
        }
      }
      if (Math.floor(sb * o.roadBeats) >= 2) { // share them out: water once a leg, then the animals, the rival, time
        sb -= 2;
        const on = pick(dry ? ['mounts', 'rival', 'time', 'watched'] : ['water', 'mounts', 'rival', 'time', 'watched']);
        if (on === 'water') { dry = true; hungry(1); say('  2 Story Beats: a well is dry, and water runs short.'); }
        if (on === 'mounts') { w.mounts++; say('  2 Story Beats: a camel founders.'); }
        if (on === 'rival') { if (w.feud < 3) w.feud++; say(`  2 Story Beats: the rival's work. Feud ${w.feud}/4.`); }
        if (on === 'time') { row.days++; say('  2 Story Beats: a day lost.'); }
        if (on === 'watched') { w.exposure++; say(`  2 Story Beats: a foreign caravan sees you. Exposure ${w.exposure}/6.`); }
      }
      night(people, sheets);
    }
    if (w.mounts >= 4) { w.mounts = 0; if (!pay(1)) w.standing = Math.max(0, w.standing - 1); row.lame = 1; say('  The string is spent; repairs.'); }
    if (w.exposure >= 6) { w.exposure = 3; row.exposed++; battle('main', 'A foreign power moves on you'); }

    // ─── The market ───
    const seller = best(people, 'presence', 'sway');
    const deal = test(seller, 'presence', 'sway', 3, seller.talents.has('Silver Tongue') ? 1 : 0, w.standing >= 5 ? 1 : w.standing <= 1 ? -1 : 0);
    let got = (deal === 'hit' ? 2 : deal === 'partial' ? 1 : 0) + (season === 'autumn' ? 1 : 0) + (has.camels && w.boost !== season && deal !== 'miss' ? 1 : 0) - (load_ ? 1 : 0) - (row.lame ? 1 : 0);
    if (deal !== 'miss') w.boost = season;
    if (!w.goods) got = Math.min(got, 1);
    got = Math.max(0, got);
    row.sold = got; w.scrip = Math.min(o.scrip, w.scrip + got);
    let kept = load_ && deal !== 'miss';
    if (load_) { let left = 2; for (const p of [...people].sort((a, b) => b.obligation - a.obligation)) while (left && p.obligation) { p.obligation--; left--; } say("  The Patron's goods arrive: 2 Obligation cleared."); }
    if (w.scrip >= o.scrip) row.flush = 1;
    if (w.supply) {
      if (pay(o.refill)) w.supply = 0;
      else if (favor('full packs')) w.supply = 0;
      else { row.unpaid = 1; w.scrip = Math.max(0, w.scrip + 1 - o.refill); w.supply = 0; row.days += 3; say('  Broke: three days of odd jobs to fill the packs.'); }
    }
    if (w.feud >= 2 && w.scrip >= 3) {
      pay(2); const out = test(seller, 'presence', 'sway'); w.feud = Math.max(0, w.feud - (out === 'hit' ? 2 : out === 'partial' ? 1 : 0)); row.settled++; if (out === 'hit') kept = true;
      say(`  Blood-silver offered: ${out}. Feud ${w.feud}/4.`);
    }
    if (o.story && leg < o.legs) {
      const next = SEASONS[Math.floor(leg / 2.5) % 4];
      if (next !== season && !w.met) { // the rival's scene for the season
        w.met = true; row.rival = 1;
        if (season === 'spring') {
          const out = test(seller, 'presence', 'sway'); say(`  The rival says the contract was his, in front of everyone. You answer: ${out}.`);
          if (out === 'hit') w.witnesses.push('answered him in public'); else if (out === 'miss') w.feud = Math.min(3, w.feud + 1);
        } else if (season === 'summer') {
          if (o.kind) { w.supply = 0; if (!pay(1)) row.days += 3; w.feud = Math.max(0, w.feud - 1); w.witnesses.push('shared water with him'); kept = true; say('  The rival is stranded at a dry well. You share your water.'); }
          else { w.feud = Math.min(3, w.feud + 1); say('  The rival is stranded at a dry well. You ride on.'); }
        } else if (o.kind) { w.witnesses.push('turned down his silver'); kept = true; say('  The rival offers 3 scrip for the sealed goods. You turn him down.'); }
        else { w.scrip = Math.min(o.scrip, w.scrip + 3); w.sold = true; w.standing = Math.max(0, w.standing - 1); say('  The rival offers 3 scrip for the sealed goods. You take it.'); }
      }
      if (w.still >= 2 && w.scrip >= 2 && !w.freed) { pay(2); w.freed = true; w.still = 0; w.witnesses.push('freed a captive'); kept = true; say('  A captive for sale. You spend what would have bought your goods.'); }
    }
    if (o.story && w.still >= 2 && w.scrip <= 1) { w.still = 0; w.scrip += 2; w.exposure = Math.min(5, w.exposure + 1); row.odd = 1; say('  Well-paid work with a catch: 2 scrip, and a foreign officer who knows your names.'); }
    if (kept) { w.standing = Math.min(6, w.standing + 1); w.seen = true; }
    const was = w.last; if (o.stock) w.goods = pay(o.stock);
    w.still = w.scrip === was ? w.still + 1 : 0; w.last = w.scrip;
    row.empty = Number(!w.goods);
    if (!w.scrip) row.broke = 1;
    say(`  Sold for ${got} (${deal}). Scrip ${w.scrip}/${o.scrip}, Standing ${w.standing}/6, Feud ${w.feud}/4, Exposure ${w.exposure}/6, Obligation ${owed()}.`);
    if (o.story && leg === o.legs) {
      if (!w.sold && o.patron !== 'none') w.witnesses.push("the Patron's goods, seals whole");
      for (const p of people) if (p.harm) p.harm--; // days pass before the moot sits
      const able = p => p.presence + (p.skills.sway || 0), wise = p => p.wits + (p.skills.insight || 0);
      const talkers = [seller, [...people].filter(p => p !== seller).sort((a, b) => wise(b) - wise(a) || able(b) - able(a))[0]];
      const moot = scene('hearing', talkers.map(p => asCast(p, sheets[people.indexOf(p)])), { dv: w.exposure >= 4 || o.moot.firm ? 4 : 3, position: w.standing >= 5 ? 1 : w.standing <= 1 ? -1 : 0, need: o.moot.need, limit: 4, rival: o.moot.rival, levers: w.witnesses.length, log: !!o.log });
      Object.assign(row, { moot: Number(moot.won), witnesses: w.witnesses.length, against: moot.against });
      say(`  Council Moot. You bring: ${w.witnesses.join('; ') || 'your word'}.`); for (const t of moot.log) say(`    ${t}`);
      say(`  The moot ${moot.won ? 'finds for you' : 'finds against you'} in ${moot.rounds} rounds, Opposition ${moot.against}/4.`);
    }
    const arc = leg % 5 === 0 || leg === o.legs;
    earned += o.xp + (arc ? o.arcXp : 0);
    for (const c of sheets) c.bank += o.xp + (arc ? o.arcXp : 0);
    for (let d = 0; d < 3; d++) night(people, sheets);
    if (arc) { trained = earned; people.forEach((p, i) => { p.harm = Math.max(0, p.harm - 2); p.obligation = Math.max(0, p.obligation - 3); train(sheets[i], numeral(getTierFromXp(earned).tier)); }); }
    row.owed = owed(); row.harm = people.reduce((t, p) => t + p.harm, 0); row.scrip = w.scrip; row.standing = w.standing;
    people.forEach((p, i) => Object.assign(carry[i], { harm: p.harm, fatigue: 0, obligation: p.obligation }));
    rows.push(row);
  }
  return { rows, sheets, earned, world: w };
}

export function caravans(party, options = {}, runs = 500) {
  const sum = {}, legs = [];
  for (let i = 1; i <= runs; i++) {
    const c = caravan(party, options, i);
    c.rows.forEach((r, k) => { legs[k] ??= {}; for (const [key, v] of Object.entries(r)) if (typeof v === 'number') { sum[key] = (sum[key] || 0) + v / runs; legs[k][key] = (legs[k][key] || 0) + v / runs; } });
  }
  return { total: sum, legs };
}
