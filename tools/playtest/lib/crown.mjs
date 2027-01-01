// A Crown campaign in a region: six cards from its own deck, followed one omen at a time, to an
// ending that the Crown's card chooses.
//
// Rules used
//   Crown Spread   the deal, a Foreshadow Timer [4] for each card but the Twist, the Twist turning when
//                  the first one fills, and a Campaign Timer [8] that moves for each omen and once a
//                  session at most for danger: three 1s on one roll, or somebody brought to Harm 2. The Crown
//                  comes when it fills, or when all five omens have come true
//   GM Guide       Sizing the Last Fight: foes by Threat Level, from the Tier and the Crown's rank, or a
//                  Progress Timer [4] to [10] at DV 3 against a Threat [4], or a hearing at Persuasion [6]
//   campaign.mjs   XP, Tiers, healing, downtime, Obligation and Corruption
//
// Our own calls, where the books leave it to the table
//   - a session is two scenes about the card they're following, with a fight between them. A card that is
//     a fight takes that fight's place. `quiet` leaves out the rest of the fights
//   - the first scene with a card asks about it. After that it's the card's own kind: a person is won over,
//     a place is got to, a lever is found, and a pressure is whatever lib/spread.mjs says its Club is
//   - each of those scenes ticks the card's timer, and one they lose ticks it again. If it fills, the
//     second scene is about the next card
//   - a thread has gone their way if they won as many of its scenes as they lost
//   - `order` is the order they're followed in. The Right Hand comes first, because it's what's in the way
//   - `decisions` plays the optional trigger: once a session, a hearing they won that didn't finish an omen
//     hands somebody a right, and marks the Campaign Timer
//   - the last session has one more scene, and a small fight on the way, and then the Crown. What they did
//     counts there. The Root their way: the GM opens with no Story Beats. The Left Hand: one lesser foe
//     fewer, one argument more, or 1 segment already filled. The Crest: they know the ground, for 1
//     Position on the first roll, or 2 of the GM's Beats. The Right Hand not their way, or a Twist that's
//     still face down: 2 more Beats each, or 1 on the Threat
//   - foes of the right Threat Level are drawn from the SRD's. Vessk stands in for any TL 7
import { seed, pick } from './rules.mjs';
import { audit, load, ready } from './data.mjs';
import { getTierFromXp } from '../../../utilities/javascript/fates-edge-web-client/js/core/tiers.js';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { scene } from './intrigue.mjs';
import { challenge } from './challenge.mjs';
import { PLACES, band, deal, fixed, kindOf, label, nameOf } from './spread.mjs';
import { DEFAULTS as CAMPAIGN, FIGHTS, PACES, asCast, between, corrupt, numeral, weeks } from './campaign.mjs';

export const ORDER = ['Right Hand', 'Root', 'Left Hand', 'Crest', 'Crown'];
export const DEFAULTS = { ...CAMPAIGN, pace: 'steady', size: 8, omen: 4, order: ORDER, cards: null, ending: null, decisions: false, quiet: false, allOmens: true, longest: 30, log: null };
const FOES = { 2: ['bandit', 'cultist', 'lesser-spirit', 'wolf'], 3: ['guard'], 5: ['knight', 'bandit-leader', 'greater-spirit-stone-guardian', 'greater-spirit-flame-elemental', 'wraith'], 7: ['vessk-the-drowned-captain'] };
// Sizing the Last Fight, a row to each band of rank: Threat Level and how many.
const LAST = {
  1: [{ 2: 3 }, { 3: 3 }, { 5: 1, 3: 1 }, { 5: 1, 3: 2 }],
  2: [{ 5: 1, 3: 2 }, { 5: 1, 2: 4 }, { 5: 3, 3: 2 }, { 7: 1, 2: 3 }],
  3: [{ 5: 2 }, { 5: 3 }, { 5: 4 }, { 7: 1, 2: 3 }],
};
export const SEGMENTS = [4, 6, 8, 10];

/** The last fight for a Tier and a Crown, with one lesser foe fewer if they have something to use. */
export function lastFight(tier, rank, lever = false) {
  const foes = {}, row = LAST[Math.min(3, tier)][rank], least = Math.min(...Object.keys(row).map(Number));
  for (const [tl, n] of Object.entries(row)) for (let i = lever && Number(tl) === least && Object.keys(row).length > 1 ? 1 : 0; i < n; i++) { const id = pick(FOES[tl]); foes[id] = (foes[id] || 0) + 1; }
  return { id: 'crown', name: 'The Crown', foes };
}

/** One card's timer, and how its scenes have gone. */
const thread = (place, card, land) => ({ place, card, kind: kindOf(card, land), ticks: 0, won: 0, lost: 0 });
const theirs = t => t.won + t.lost > 0 && t.won >= t.lost;

export function crowned(party, land, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options }, pace = PACES[o.pace];
  if (!pace) throw new Error(`No pace "${o.pace}". Known: ${Object.keys(PACES).join(', ')}.`);
  if ([...o.order].sort().join() !== [...ORDER].sort().join()) throw new Error(`An order needs each of ${ORDER.join(', ')}, once.`);
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const cards = o.cards ? fixed(o.cards) : deal();
  const spread = Object.fromEntries(PLACES.map((p, i) => [p, cards[i]])), crown = spread.Crown;
  const threads = o.order.map(p => thread(p, spread[p], land));
  const ending = o.ending || kindOf(crown, land), grows = party.characters.every(c => c.plan);
  const sheets = structuredClone(party.characters).map(c => ({ ...c, plan: [...(c.plan || [])], bank: grows ? Math.max(0, party.budget - audit(c).xp) : 0 }));
  const carry = sheets.map(() => ({ harm: 0, obligation: 0, corruption: 0, blooms: 0 }));
  const own = Math.max(...sheets.map(c => audit(c).xp));
  const t = { ending, rank: band(crown), sessions: 0, campaign: 0, omens: 0, danger: 0, decisions: 0, harm: 0, ones: 0, scenes: 0, scenesWon: 0, fights: 0, fightsLost: 0, falls: 0, twist: 0, won: 0, root: 0, lever: 0, crest: 0, rival: 0, xp: 0 };
  let turn = 0; // whose go it is carries over from scene to scene
  const mark = why => { t.campaign = Math.min(o.size, t.campaign + 1); say(`${why} Campaign ${t.campaign}/${o.size}.`); };
  let earned = grows ? party.budget : own, trained = earned;

  say(`${PLACES.map(p => `  ${p.padEnd(10)} ${p === 'Twist' ? 'face down' : label(spread[p], land)}`).join('\n')}\n`);
  for (let s = 1; s <= o.longest; s++) {
    const last = t.campaign >= o.size || (o.allOmens && t.omens === threads.length) || s === o.longest, arc = last || s % 3 === 0;
    const tier = grows ? numeral(getTierFromXp(earned).tier) : Math.max(1, numeral(String(party.tier))), foes = Math.min(3, grows ? numeral(getTierFromXp(trained).tier) : tier);
    const people = sheets.map((c, i) => Object.assign(ready(c, tier), { harm: carry[i].harm, obligation: carry[i].obligation, corruption: carry[i].corruption, boons: 1 }));
    const row = { ones: 0, lost: 0 };
    let banked = 0, fought = false, omen = false, gave = false;
    t.sessions = s; say(`Session ${s}${last ? ', the last' : ''}.`);

    const brawl = (where, set, why) => {
      const r = fight(people, set, {}); fought = true; t.fights++; t.falls += r.falls; row.ones += r.overflows; banked += r.carry;
      const won = r.outcome === 'won' || r.outcome === 'talked'; t.fightsLost += Number(!won); row.lost += Number(!won);
      for (const p of people) p.harm = Math.min(p.harm, 2);
      say(`  ${why}: ${set.name}. ${won ? 'Won' : 'Lost'}, in ${r.exchanges} exchanges${r.falls ? `, and ${r.falls === 1 ? 'somebody goes' : `${r.falls} of them go`} down` : ''}.`);
      rest(people); return won;
    };
    const hear = (need, extra) => {
      const talkers = [...people].sort((a, b) => Math.max(b.presence + (b.skills.sway || 0), b.wits + (b.skills.insight || 0)) - Math.max(a.presence + (a.skills.sway || 0), a.wits + (a.skills.insight || 0))).slice(0, 2);
      const r = scene('hearing', talkers.map(p => asCast(p, sheets[people.indexOf(p)])), { level: 'easy', need, log: !!o.log, ...extra });
      r.party.forEach((q, i) => { talkers[i].obligation = q.oblig; }); row.ones += r.overflows; for (const l of r.log) say(`    ${l}`); return r.won;
    };
    const play = d => { // one scene about one card
      const first = !d.ticks, kind = first ? 'question' : d.kind, name = nameOf(d.card, land); t.scenes++;
      say(`  ${d.place}, ${name}. ${first ? 'What is it about?' : { hearing: 'Winning them over.', crossing: 'Getting there.', question: 'Finding it.', rite: 'Doing it properly.', fight: 'It comes to blows.' }[kind]}`);
      let won;
      if (kind === 'fight') won = brawl(d.place, load('scenarios', pick(FIGHTS[foes].main)), 'They fight');
      else if (kind === 'hearing') won = hear(6);
      else { const r = challenge(kind, people, { lead: turn, log: o.log }); turn += r.rolls; row.ones += r.overflows; won = r.won; }
      if (won) { d.won++; t.scenesWon++; } else { d.lost++; if (kind !== 'fight') banked += 2; }
      const before = d.ticks; d.ticks = Math.min(o.omen, d.ticks + 1 + Number(!won));
      say(`    ${won ? 'It goes their way' : "It doesn't"}. ${d.place} ${d.ticks}/${o.omen}.`);
      if (d.ticks === o.omen && before < o.omen) {
        omen = true; t.omens++; mark(`    The omen comes true: ${name}.`);
        if (!t.twist) { t.twist = 1; say(`    They turn the Twist: ${label(spread.Twist, land)}.`); }
      } else if (kind === 'hearing' && won) gave = true;
    };
    const next = () => threads.find(d => d.ticks < o.omen) || threads.at(-1);

    play(next());
    if (!o.quiet && !fought) brawl('', load('scenarios', pick(FIGHTS[foes][last ? 'warm' : arc ? 'end' : 'main'])), 'Trouble on the way');
    if (!last) play(next());
    if (last) {
      const by = p => theirs(threads.find(d => d.place === p));
      const [root, lever, crest] = ['Root', 'Left Hand', 'Crest'].map(by), rival = !by('Right Hand'), dark = !t.twist;
      Object.assign(t, { root: Number(root), lever: Number(lever), crest: Number(crest), rival: Number(rival) });
      say(`  The Crown, ${nameOf(crown, land)}. ${{ fight: 'A fight', hearing: 'A hearing', crossing: 'A crossing', rite: 'A rite', question: 'A question' }[ending]}.${root ? " They know what the Root wants." : ''}${lever ? ` They have ${nameOf(spread['Left Hand'], land)}.` : ''}${crest ? ' They know the ground.' : ''}${rival ? ` And ${nameOf(spread['Right Hand'], land)} is still in the way.` : ''}${dark ? ' Nobody ever turned the last card.' : ''}`);
      if (ending === 'fight') {
        const beats = Math.max(0, banked + 2 * Number(rival) + 2 * Number(dark) - 2 * Number(crest));
        const set = lastFight(foes, t.rank, lever), r = fight(people, set, { banked: beats, ...(root && { storyBeats: 0 }) });
        t.won = Number(r.outcome === 'won' || r.outcome === 'talked'); t.falls += r.falls; row.ones += r.overflows;
        say(`    ${Object.entries(set.foes).map(([id, k]) => `${k} ${id.replace(/-the-drowned-captain$/, '').replace(/-/g, ' ')}`).join(', ')}, and ${beats} Beats in the GM's hand.`);
      } else if (ending === 'hearing') t.won = Number(hear(6, { levers: Number(lever), position: Number(crest), storyBeats: root ? 0 : 2 + 2 * Number(rival) + 2 * Number(dark) }));
      else {
        const r = challenge(ending, people, { need: SEGMENTS[t.rank], start: Number(lever), lead: turn, edge: Number(crest), against: Math.max(0, Number(rival) + Number(dark) - Number(root)), log: o.log });
        t.won = Number(r.won); row.ones += r.overflows;
      }
      say(`  ${t.won ? 'They do it.' : "They don't."}`);
    }
    for (const p of people) p.harm = Math.min(2, p.harm);
    people.forEach((p, i) => { if (p.role === 'cantor') carry[i].blooms += corrupt(p, o.marks); });
    const hurt = people.some(p => p.broughtLow);
    if (!last) {
      t.harm += Number(hurt); t.ones += Number(row.ones > 0);
      if (hurt || row.ones) { t.danger++; mark(`  Somebody ${hurt ? 'got badly hurt' : 'rolled three 1s'}.`); }
      if (o.decisions && gave && !omen) { t.decisions++; mark("  Somebody has a right tonight that they didn't have this morning."); }
    }
    if (grows) {
      const gain = o.xp - (row.lost ? 2 : 0) + (arc ? o.arcXp : 0);
      earned += gain; for (const c of sheets) c.bank += gain;
      if (weeks(arc, o, pace)) trained = earned;
    }
    between({ people, sheets, carry, row, arc, pace, o, earned });
    if (last) break;
  }
  t.xp = earned;
  return t;
}

/** Many campaigns. A random spread each, unless `cards` fixes one. */
export function crownedMany(party, land, options = {}, runs = 500) {
  const sum = {}, ends = [], endings = {};
  for (let i = 1; i <= runs; i++) {
    const t = crowned(party, land, { ...options, log: null }, i);
    for (const [k, v] of Object.entries(t)) if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    ends.push(t.sessions);
    const e = endings[t.ending] ??= { played: 0, won: 0 }; e.played++; e.won += t.won;
  }
  ends.sort((a, b) => a - b);
  for (const e of Object.values(endings)) { e.won /= e.played; e.played /= runs; }
  return { ...sum, climax: [0.1, 0.5, 0.9].map(q => ends[Math.floor(runs * q)]), endings };
}
