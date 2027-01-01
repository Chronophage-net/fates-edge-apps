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
//   - a card whose omen has come true is done with. When they all have, there's nothing left but the Crown
//   - the Twist gets a scene of its own when it's turned, in its own kind, and it ticks nothing. TWISTS says
//     what comes of it: a person ends up with them or against them, a place is another way in or a way
//     that's shut, a pressure is dealt with or is still going at the end, and a lever works, for a price
//   - each of those scenes ticks the card's timer, and one they lose ticks it again. If it fills, the
//     second scene is about the next card
//   - a thread has gone their way if they won as many of its scenes as they lost. Asking about the Root tells
//     them what it wants, but asking about the others isn't enough. To have the Left Hand, to know the
//     ground, or to get the Right Hand out of the way, they have to win a scene of its own kind
//   - a Twist still face down turns as the last scene opens, and goes against them whatever it is. Nobody
//     has dealt with it, so it's still out there afterward
//   - `order` is the order they're followed in. The Right Hand comes first, because it's what's in the way
//   - `follow` is how the next card is picked: `order`; `shuffled`, a different order every campaign;
//     `strong`, the kind of scene they're best at; `big`, the highest card still open, Ace high; or
//     `turns`, a different card every scene, which the GM Guide warns against
//   - `decisions` plays the optional trigger: once a session, a hearing they won that didn't finish an omen
//     hands somebody a right, and marks the Campaign Timer
//   - the last session has one more scene, and a small fight on the way, and then the Crown. What they did
//     counts there. The Root their way: the GM opens with no Story Beats. The Left Hand, or a Twist that
//     helps: one lesser foe fewer, one argument more, or 1 segment already filled. The Crest, or another
//     way in: they know the ground, for 1 Position on the first roll, or 2 of the GM's Beats. The Right Hand
//     not their way, or a Twist that went against them: 2 more Beats each, or 1 on
//     the Threat, up to 2
//   - `grade` is how it ended. Clean is the Crown won with nothing owing. Costly is won with somebody badly
//     hurt in it, even if they were healed before it was over, a price to pay, or somebody who was against them still out there. Terms is the Crown
//     lost, but they know what the Root wants or they've somebody to speak for them, so they come out of
//     it owing. Defeat is the rest
//   - foes of the right Threat Level are drawn from the SRD's. Vessk stands in for any TL 7
import { seed, pick, rnd } from './rules.mjs';
import { audit, load, ready } from './data.mjs';
import { getTierFromXp } from '../../../utilities/javascript/fates-edge-web-client/js/core/tiers.js';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { scene } from './intrigue.mjs';
import { WAYS, challenge } from './challenge.mjs';
import { PLACES, band, deal, fixed, kindOf, label, nameOf, pack } from './spread.mjs';
import { HOUSES, call, downtime, has, inCrisis, press, resolved } from './estate.mjs';
import { DEFAULTS as CAMPAIGN, FIGHTS, PACES, asCast, between, corrupt, numeral, weeks } from './campaign.mjs';

export const ORDER = ['Right Hand', 'Root', 'Left Hand', 'Crest', 'Crown'];
export const DEFAULTS = { ...CAMPAIGN, pace: 'steady', size: 8, omen: 4, order: ORDER, follow: 'order', cards: null, ending: null, decisions: false, quiet: false, allOmens: true, longest: 30, log: null };
const FOES = { 2: ['bandit', 'cultist', 'lesser-spirit', 'wolf'], 3: ['guard'], 5: ['knight', 'bandit-leader', 'greater-spirit-stone-guardian', 'greater-spirit-flame-elemental', 'wraith'], 7: ['vessk-the-drowned-captain'] };
// Sizing the Last Fight, a row to each band of rank: Threat Level and how many.
const LAST = {
  1: [{ 2: 3 }, { 3: 3 }, { 5: 1, 3: 1 }, { 5: 1, 3: 2 }],
  2: [{ 5: 1, 3: 2 }, { 5: 1, 2: 4 }, { 5: 3, 3: 2 }, { 7: 1, 2: 3 }],
  3: [{ 5: 2 }, { 5: 3 }, { 5: 4 }, { 7: 1, 2: 3 }],
};
export const SEGMENTS = [4, 6, 8, 10];
/** What the Twist does at the Crown, by suit and by how its scene went. */
export const TWISTS = {
  heart: { won: { help: 1, ally: 1, say: 'is with them now' }, lost: { against: 1, enemy: 1, say: 'is against them now' } },
  spade: { won: { ground: 1, say: 'is another way in' }, lost: { against: 1, say: "is shut, and that was the way out" } },
  club: { won: { say: 'is dealt with' }, lost: { against: 1, say: "will still be going on at the end" } },
  diamond: { won: { help: 1, price: 1, say: 'is theirs, and somebody will want paying for it' }, lost: { say: 'goes to somebody else' } },
};
export const FOLLOW = ['order', 'shuffled', 'strong', 'big', 'turns'];
export const GRADES = ['clean', 'costly', 'terms', 'defeat'], WHY = ['timer', 'omens', 'limit'];

/** The last fight for a Tier and a Crown, with a lesser foe fewer for each thing they have to use. */
export function lastFight(tier, rank, help = 0) {
  const foes = {}, row = LAST[Math.min(3, tier)][rank], least = Math.min(...Object.keys(row).map(Number));
  for (const [tl, n] of Object.entries(row)) for (let i = Number(tl) === least && Object.keys(row).length > 1 ? Number(help) : 0; i < n; i++) { const id = pick(FOES[tl]); foes[id] = (foes[id] || 0) + 1; }
  return { id: 'crown', name: 'The Crown', foes };
}

/** One card's timer, and how its scenes have gone. */
const thread = (place, card, land) => ({ place, card, kind: kindOf(card, land), ticks: 0, won: 0, lost: 0, deep: 0 });
/** How good they are at a kind of scene: their best talker for a hearing, and everybody's best way for the rest. */
const skill = (people, kind) => {
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0), ways = kind === 'fight' ? [['body', 'melee'], ['wits', 'ranged']] : Object.values(WAYS[kind] || {});
  if (kind === 'hearing') return Math.max(...people.map(p => pool(p, ['presence', 'sway'])));
  return people.reduce((t, p) => t + Math.max(...ways.map(w => pool(p, w))), 0) / people.length;
};
const theirs = t => t.won + t.lost > 0 && t.won >= t.lost && (t.place === 'Root' || t.deep > 0);

export function crowned(party, land, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options }, pace = PACES[o.pace];
  if (!pace) throw new Error(`No pace "${o.pace}". Known: ${Object.keys(PACES).join(', ')}.`);
  if ([...o.order].sort().join() !== [...ORDER].sort().join()) throw new Error(`An order needs each of ${ORDER.join(', ')}, once.`);
  if (!FOLLOW.includes(o.follow)) throw new Error(`No way to follow cards called "${o.follow}". Known: ${FOLLOW.join(', ')}.`);
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  // What an earlier campaign left behind (lib/legacy.mjs) takes its places first, and the rest is dealt around it.
  const old = o.legacy || {}, cards = o.cards ? fixed(o.cards) : deal(Object.values(old.cards || {}));
  PLACES.forEach((p, i) => { if (old.cards?.[p]) cards[i] = old.cards[p]; });
  const spread = Object.fromEntries(PLACES.map((p, i) => [p, cards[i]])), crown = spread.Crown;
  const threads = o.order.map(p => thread(p, spread[p], land));
  const ending = o.ending || kindOf(crown, land), grows = party.characters.every(c => c.plan);
  const sheets = old.sheets ? structuredClone(old.sheets) : structuredClone(party.characters).map(c => ({ ...c, plan: [...(c.plan || [])], bank: grows ? Math.max(0, party.budget - audit(c).xp) : 0 }));
  if (old.cards?.['Left Hand']) { const d = threads.find(x => x.place === 'Left Hand'); d.ticks = 1; d.won = 1; d.deep = 1; } // they know each other already
  const carry = sheets.map(() => ({ harm: 0, obligation: 0, corruption: 0, blooms: 0 }));
  const own = Math.max(...sheets.map(c => audit(c).xp));
  const t = { ending, rank: band(crown), sessions: 0, campaign: 0, omens: 0, danger: 0, decisions: 0, harm: 0, ones: 0, scenes: 0, scenesWon: 0, fights: 0, fightsLost: 0, falls: 0, twist: 0, late: 0, won: 0, root: 0, lever: 0, crest: 0, rival: 0, xp: 0, twistWon: 0, hurt: 0, after: 0, price: 0, enemy: 0, why: '', grade: '', done: [] };
  if (o.follow === 'shuffled') for (let i = threads.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [threads[i], threads[j]] = [threads[j], threads[i]]; }
  let now = null, round = 0; // the card they're on
  let twist = {}; // what came of the Twist
  let turn = 0; // whose go it is carries over from scene to scene
  const mark = why => { t.campaign = Math.min(o.size, t.campaign + 1); say(`${why} Campaign ${t.campaign}/${o.size}.`); };
  let earned = old.earned || (grows ? party.budget : own), trained = earned;

  say(`${PLACES.map(p => `  ${p.padEnd(10)} ${p === 'Twist' ? 'face down' : label(spread[p], land)}`).join('\n')}\n`);
  for (let s = 1; s <= o.longest; s++) {
    const last = t.campaign >= o.size || (o.allOmens && t.omens === threads.length) || s === o.longest, arc = last || s % 3 === 0;
    const tier = grows ? numeral(getTierFromXp(earned).tier) : Math.max(1, numeral(String(party.tier))), foes = Math.min(3, grows ? numeral(getTierFromXp(trained).tier) : tier);
    const people = sheets.map((c, i) => Object.assign(ready(c, tier), { harm: carry[i].harm, obligation: carry[i].obligation, corruption: carry[i].corruption, boons: 1 }));
    const row = { ones: 0, lost: 0 };
    let banked = 0, fought = false, omen = false, gave = false;
    if (last) t.why = t.campaign >= o.size ? 'timer' : o.allOmens && t.omens === threads.length ? 'omens' : 'limit';
    t.sessions = s; say(`Session ${s}${last ? ', the last' : ''}.`);

    let called = false; // their institutions help once a session
    const ask = kind => !called && (called = call(o.estate, kind, people, say));
    const brawl = (set, why, ready) => {
      const r = fight(people, set, ready ? { storyBeats: 0 } : {}); fought = true; t.fights++; t.falls += r.falls; row.ones += r.overflows; banked += r.carry;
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
    const stage = (kind, title, need = 4) => { // one scene, whatever it's for
      say(`  ${title} ${{ hearing: 'Winning them over.', crossing: 'Getting there.', question: 'Finding it.', rite: 'Doing it properly.', fight: 'It comes to blows.' }[kind]}`);
      const aid = Number(!(last && has(o.estate, ending)) && ask(kind)); // saved for the Crown if it suits
      if (kind === 'fight') return brawl(load('scenarios', pick(FIGHTS[foes].main)), 'They fight', aid);
      if (kind === 'hearing') return hear(6, { levers: aid });
      const r = challenge(kind, people, { need, start: aid, lead: turn, log: o.log }); turn += r.rolls; row.ones += r.overflows; return r.won;
    };
    const reveal = () => {
      const c = spread.Twist, name = nameOf(c, land); t.twist = 1;
      say(`  They turn the Twist: ${label(c, land)}.`);
      const won = stage(kindOf(c, land), `The Twist, ${name}.`); t.twistWon = Number(won); twist = TWISTS[c.suit][won ? 'won' : 'lost'];
      say(`    ${name[0].toUpperCase() + name.slice(1)} ${twist.say}.`);
    };
    const play = d => { // one scene about one card
      if (!d) return;
      const asking = !d.ticks, kind = asking ? 'question' : d.kind, name = nameOf(d.card, land); t.scenes++;
      const won = stage(kind, `${d.place}, ${name}.`);
      if (won) { d.won++; d.deep += Number(!asking); t.scenesWon++; } else { d.lost++; if (kind !== 'fight') banked += 2; }
      d.ticks = Math.min(o.omen, d.ticks + 1 + Number(!won));
      say(`    ${won ? 'It goes their way' : "It doesn't"}. ${d.place} ${d.ticks}/${o.omen}.`);
      if (d.ticks === o.omen) {
        omen = true; t.omens++; t.done.push(d.place); mark(`    The omen comes true: ${name}.`);
        if (!t.twist) reveal();
      } else if (kind === 'hearing' && won) gave = true;
    };
    const next = () => { // nobody, once they've all come true
      const open = threads.filter(d => d.ticks < o.omen);
      if (o.follow === 'turns') return open[round++ % Math.max(1, open.length)];
      if (now && open.includes(now)) return now;
      if (o.follow === 'strong') open.sort((a, b) => skill(people, b.kind) - skill(people, a.kind));
      if (o.follow === 'big') open.sort((a, b) => b.card.rank - a.card.rank);
      return (now = open[0]);
    };

    const trouble = o.estate && inCrisis(o.estate);
    if (trouble) { called = true; const won = stage(trouble.kind, `Trouble at ${HOUSES[trouble.kind]}.`, 6); say(`    ${HOUSES[trouble.kind][0].toUpperCase() + HOUSES[trouble.kind].slice(1)} ${resolved(o.estate, trouble, won)}.`); called = false; }
    play(next());
    if (!o.quiet && !fought) brawl(load('scenarios', pick(FIGHTS[foes][last ? 'warm' : arc ? 'end' : 'main'])), 'Trouble on the way');
    if (!last) play(next());
    if (last) {
      const by = p => theirs(threads.find(d => d.place === p));
      const [root, lever, crest] = ['Root', 'Left Hand', 'Crest'].map(by), rival = !by('Right Hand'), dark = !t.twist;
      Object.assign(t, { root: Number(root), lever: Number(lever), crest: Number(crest), rival: Number(rival) });
      if (dark) { twist = { against: 1, enemy: 1, say: 'was in it all along' }; say(`  They turn the Twist, too late: ${label(spread.Twist, land)}.`); }
      say(`  The Crown, ${nameOf(crown, land)}. ${{ fight: 'A fight', hearing: 'A hearing', crossing: 'A crossing', rite: 'A rite', question: 'A question' }[ending]}.${root ? " They know what the Root wants." : ''}${lever ? ` They have ${nameOf(spread['Left Hand'], land)}.` : ''}${crest ? ' They know the ground.' : ''}${rival ? ` And ${nameOf(spread['Right Hand'], land)} is still in the way.` : ''} ${nameOf(spread.Twist, land)[0].toUpperCase() + nameOf(spread.Twist, land).slice(1)} ${twist.say}.`);
      const aid = ask(ending); if (aid) o.estate.log.crowned++;
      const help = Number(lever) + (twist.help || 0) + Number(aid), ground = Number(crest) + (twist.ground || 0), owed = old.debts?.length || 0, against = Number(rival) + (twist.against || 0) + owed;
      if (owed) say(`  And there's ${old.debts.map(c => c.name).join(', and ')}, still owing.`);
      const low = people.map(p => !!p.broughtLow); let fell = 0;
      for (const p of people) p.broughtLow = false; // the Crown's own wounds

      if (ending === 'fight') {
        const beats = Math.max(0, banked + 2 * against - 2 * ground);
        const set = lastFight(foes, t.rank, help), r = fight(people, set, { banked: beats, ...(root && { storyBeats: 0 }) });
        t.won = Number(r.outcome === 'won' || r.outcome === 'talked'); t.falls += r.falls; fell = r.falls; row.ones += r.overflows;
        say(`    ${Object.entries(set.foes).map(([id, k]) => `${k} ${id.replace(/-the-drowned-captain$/, '').replace(/-/g, ' ')}`).join(', ')}, and ${beats} Beats in the GM's hand.`);
      } else if (ending === 'hearing') t.won = Number(hear(6, { levers: help, setup: Math.min(1, ground), storyBeats: (root ? 0 : 2) + 2 * against }));
      else {
        const r = challenge(ending, people, { need: SEGMENTS[t.rank], start: help, lead: turn, edge: Math.min(1, ground), against: Math.min(2, Math.max(0, against - Number(root))), log: o.log });
        t.won = Number(r.won); row.ones += r.overflows;
      }
      t.hurt = Number(fell > 0 || people.some(p => p.broughtLow)); t.after = Number(people.some(p => p.harm >= 2)); t.late = Number(dark);
      people.forEach((p, i) => { p.broughtLow ||= low[i]; });
      t.price = twist.price || 0; t.enemy = Number(rival || !!twist.enemy);
      t.grade = t.won ? (t.hurt || t.price || t.enemy ? 'costly' : 'clean') : root || twist.ally ? 'terms' : 'defeat';
      t.legacy = {
        root, right: !rival, left: lever, paid: !!t.won, // what became of the cards they started with
        enemies: [rival && !old.cards?.['Right Hand'] && spread['Right Hand'], twist.enemy && spread.Twist].filter(Boolean).map(c => pack(c, land)),
        debts: [twist.price && spread.Twist, t.grade === 'terms' && (twist.ally ? spread.Twist : spread.Root)].filter(Boolean).map(c => pack(c, land)),
        troubles: t.grade === 'defeat' && !old.cards?.Crown ? [pack(crown, land)] : [],
        allies: twist.ally ? [pack(spread.Twist, land)] : [],
      };
      const owing = [t.hurt && (t.after ? 'somebody is badly hurt' : 'somebody was badly hurt'), t.price && 'there is a price to pay', t.enemy && 'somebody who was against them is still out there'].filter(Boolean).join(', and ');
      say(`  ${{ clean: 'They do it, and nobody is owed anything.', costly: `They do it, but ${owing}.`, terms: "They don't, but there's somebody who'll hear them, and they come out of it owing.", defeat: "They don't." }[t.grade]}`);
    }
    for (const p of people) p.harm = Math.min(2, p.harm);
    people.forEach((p, i) => { if (p.role === 'cantor') carry[i].blooms += corrupt(p, o.marks); });
    const hurt = people.some(p => p.broughtLow);
    if (!last) {
      t.harm += Number(hurt); t.ones += Number(row.ones > 0);
      if (hurt || row.ones) { t.danger++; mark(`  Somebody ${hurt ? 'got badly hurt' : 'rolled three 1s'}.`); }
      if (o.decisions && gave && !omen) { t.decisions++; mark("  Somebody has a right tonight that they didn't have this morning."); }
    }
    if (o.estate?.press && old.burdens && !last && banked > 0 && press(o.estate)) banked--;
    if (grows) {
      const gain = o.xp - (row.lost ? 2 : 0) + (arc ? o.arcXp : 0);
      earned += gain; for (const c of sheets) c.bank += gain;
      if (weeks(arc, o, pace)) trained = earned;
    }
    between({ people, sheets, carry, row, arc, pace, o, earned });
    if (o.estate && weeks(arc, o, pace)) downtime(o.estate, people, { trouble: !!old.burdens || (last && !t.won), wish: ending, say });
    if (last) break;
  }
  t.xp = earned; t.sheets = sheets;
  return t;
}

/** Many campaigns. A random spread each, unless `cards` fixes one. */
export function crownedMany(party, land, options = {}, runs = 500) {
  const sum = {}, ends = [], endings = {}, zero = keys => Object.fromEntries(keys.map(k => [k, 0]));
  const grades = zero(GRADES), why = zero(WHY), done = zero(ORDER);
  for (let i = 1; i <= runs; i++) {
    const t = crowned(party, land, { ...options, log: null }, i);
    for (const [k, v] of Object.entries(t)) if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    ends.push(t.sessions); grades[t.grade] += 1 / runs; why[t.why] += 1 / runs; for (const p of t.done) done[p] += 1 / runs;
    const e = endings[t.ending] ??= { played: 0, won: 0 }; e.played++; e.won += t.won;
  }
  ends.sort((a, b) => a - b);
  for (const e of Object.values(endings)) { e.won /= e.played; e.played /= runs; }
  return { ...sum, climax: [0.1, 0.5, 0.9].map(q => ends[Math.floor(runs * q)]), endings, grades, why, done };
}
