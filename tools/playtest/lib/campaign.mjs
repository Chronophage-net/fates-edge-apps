// A campaign: one Tier I party over ten sessions, with XP, Harm, Obligation and
// Corruption carried from each session to the next.
//
// Every session is one inquiry or hearing, then two fights with an hour's rest
// between them. Sessions 3, 6 and 10 end an arc: a bigger last fight, the arc's
// XP, and a real downtime. PACES says what happens between the other sessions.
//
// From the SRD: XP awards and costs, Tiers, medical care once a night, natural
// recovery by the week, two levels of magic healing a night, Acts of Service at
// a segment a day, upkeep, Obligation capacity and Corruption's reset.
//
// Our own calls:
//   - 8 XP a session and 10 an arc; 2 less for a session whose last fight is lost;
//   - a lost fight is a capture or a rout, not the end: the fallen come back at Harm 2;
//   - a failed scene gives the GM 2 Story Beats for the last fight;
//   - foes are picked for the party's Tier, and session 10 is always Vessk.
import { roll, seed, pick } from './rules.mjs';
import { audit, ready, load, talentPrices } from './data.mjs';
import { unmet } from './talents.mjs';
import { getTierFromXp } from '../../../utilities/javascript/fates-edge-web-client/js/core/tiers.js';
import { fight } from './fight.mjs';
import { rest } from './day.mjs';
import { scene } from './intrigue.mjs';

export const PACES = {
  rush: { about: 'a night between sessions, downtime when an arc ends', nights: 1, service: 0 },
  steady: { about: 'three days between sessions, downtime when an arc ends', nights: 3, service: 3 },
  leisure: { about: 'a week of downtime after every session', weeks: 1 },
};
export const DEFAULTS = {
  pace: 'rush', sessions: 10, xp: 8, arcXp: 10, arcs: [3, 6, 10], arcWeeks: 2,
  marks: 0,       // Corruption a session from Pushes, Resonant Rites and the GM's Story Beats
  upkeep: 'tend', // 'pay' spends 1 XP a holding; 'tend' spends one main action for the lot
};
export const FIGHTS = {
  1: { warm: ['roadside'], main: ['toughs'], end: ['guards'] },
  2: { warm: ['bandits', 'guards'], main: ['knight', 'beasts', 'wraith'], end: ['knights'] },
  3: { warm: ['bandits', 'knight'], main: ['knights', 'beasts', 'wraith'], end: ['knights'] },
};
const TIER_CAPS = { 1: { attribute: 3, skill: 2 }, 2: { attribute: 4, skill: 3 }, 3: { attribute: 5, skill: 4 } };
const ATTRIBUTES = ['body', 'wits', 'spirit', 'presence'];
const SKILLS = ['melee', 'ranged', 'athletics', 'stealth', 'endurance', 'craft', 'lore', 'insight', 'arcana', 'sway', 'performance', 'deception'];
const GEAR = { 'Heavy armor': [4, c => { c.armor = 'heavy'; }], 'Heater shield': [2, c => { c.shield = true; }] };

/** The next thing on a plan: what it costs, whether the Tier allows it yet, and how to take it. */
export function step(c, want, tier) {
  const caps = TIER_CAPS[Math.min(3, tier)];
  if (ATTRIBUTES.includes(want)) { const to = c.attributes[want] + 1; return { cost: to * 3, ok: to <= caps.attribute, take: () => { c.attributes[want] = to; } }; }
  if (SKILLS.includes(want)) { const to = (c.skills[want] || 0) + 1; return { cost: to * 2, ok: to <= caps.skill, take: () => { c.skills[want] = to; } }; }
  if (GEAR[want]) return { cost: GEAR[want][0], ok: true, take: () => { GEAR[want][1](c); (c.gear ??= {})[want] = GEAR[want][0]; } };
  const cost = c.costs?.[want] ?? talentPrices().get(want.toLowerCase());
  if (cost === undefined) throw new Error(`${c.name}'s plan has "${want}", which has no price.`);
  return { cost, ok: !unmet({ ...c, talents: [...c.talents, want] }, tier, [want]).length, take: () => c.talents.push(want) };
}

/** Spend XP down the plan, in order, passing over anything the Tier doesn't allow yet. */
export function train(c, tier) {
  for (let i = 0; i < c.plan.length;) {
    const s = step(c, c.plan[i], tier);
    if (!s.ok) { i++; continue; }
    if (s.cost > c.bank) return;
    c.bank -= s.cost; s.take(); c.plan.splice(i, 1);
  }
}

export const numeral = t => ['I', 'II', 'III', 'IV', 'V'].indexOf(t) + 1;
const symbols = c => c.talents.filter(t => t.startsWith('Symbol:')).length;
const holdings = c => symbols(c) + (c.followers || []).length;
export const capacity = p => p.spirit + p.presence;
const hands = p => p.wits + (p.skills.craft || 0);

/** Mark Corruption one segment at a time. Returns the Blooms. */
export function corrupt(p, n) {
  let blooms = 0;
  for (; n > 0; n--) if (++p.corruption >= Math.max(3, p.spirit)) { blooms++; p.corruption = Math.max(0, Math.min(Math.floor((p.tier - 1) / 2), Math.max(3, p.spirit) - 3)); }
  return blooms;
}

/** An Invoker's healing Rite: the first each scene costs nothing with the Symbol shown, the next 1, then 2. */
function invokerHeals(people, sheets) {
  const i = sheets.findIndex(c => c.talents.includes('Symbol: Oath of Flame'));
  const p = people[i];
  if (!p || p.harm >= 3) return;
  for (let n = 0; n < 2; n++) {
    const worst = [...people].sort((a, b) => b.harm - a.harm)[0];
    if (!worst.harm || (n && (worst.harm < 2 || p.obligation + n > capacity(p)))) return;
    p.obligation += n;
    if (roll(Math.max(p.wits, p.spirit) + (p.skills.lore || 0), 0, 1).outcome !== 'miss') worst.harm--;
  }
}

/** A night: full rest, one go at medical care each, and magic up to two levels a patient. */
export function night(people, sheets) {
  const healed = people.map(() => 0);
  const heal = i => { if (healed[i] < 2 && people[i].harm) { people[i].harm--; healed[i]++; } };
  for (const p of people) p.fatigue = 0;
  const medic = [...people].filter(p => p.harm < 3).sort((a, b) => hands(b) - hands(a))[0];
  people.forEach((p, i) => { if (p.harm && medic && roll(hands(medic) - (medic.harm ? 1 : 0), 0, p.harm + 1).outcome === 'hit') heal(i); });
  const singer = people.find(p => p.role === 'cantor' && p.harm < 3);
  const worst = () => people.reduce((w, p, i) => (p.harm > people[w].harm && healed[i] < 2 ? i : w), 0);
  if (singer && roll(singer.presence + (singer.skills.performance || 0), 0, 2).outcome === 'hit') heal(worst());
  const before = people.map(p => p.harm);
  invokerHeals(people, sheets);
  people.forEach((p, i) => { healed[i] += before[i] - p.harm; });
}

export const asCast = (p, c) => ({
  name: p.name, presence: p.presence, wits: p.wits, spirit: p.spirit, sway: p.skills.sway || 0, insight: p.skills.insight || 0, lore: p.skills.lore || 0,
  swayDice: p.talents.has('Silver Tongue') ? 1 : 0, oblig: p.obligation,
  path: symbols(c) > 1 ? 'invoker' : p.role === 'runekeeper' && c.patron === 'The Witness' ? 'runekeeper' : undefined,
});

/**
 * The Crown Spread's timers (GM Guide): a Foreshadow Timer [4] for each card but the
 * Twist, and a Campaign Timer [8], or whatever `size` says. The Campaign Timer moves whenever an omen comes true,
 * and once a session at most for danger: three 1s on one roll, or someone brought to Harm 2. The climax is it filling, or all five omens having come true.
 * Our reading: a session gives its card 1 tick, and a lost scene or fight 1 more each.
 * `follow: 'turns'` takes the cards in turn, to show why the guide says to follow one.
 */
export class Crown {
  constructor({ follow = 'one', size = 8 } = {}) {
    this.follow = follow;
    this.size = size;
    this.timers = ['Root', 'Crest', 'Crown', 'Left Hand', 'Right Hand'].map(name => ({ name, size: 4, filled: 0 }));
    this.campaign = 0;
    this.n = 0;
  }
  get due() { return this.campaign >= this.size || this.timers.every(t => t.filled >= t.size); }
  turn(row) {
    const open = this.timers.filter(t => t.filled < t.size);
    const card = this.follow === 'one' ? open[0] : open[this.n++ % Math.max(1, open.length)];
    let omen = null;
    if (card) {
      card.filled = Math.min(card.size, card.filled + 1 + Number(!row.scene) + Number(!row.main));
      if (card.filled === card.size) omen = card.name;
    }
    this.campaign += Number(row.overflows > 0 || row.hurt) + Number(!!omen);
    return { card: card?.name, omen, timers: this.timers.map(t => `${t.name} ${t.filled}/${t.size}`), campaign: this.campaign };
  }
}

/** Weeks of downtime after a session: some when an arc ends, and whatever the pace gives. */
export const weeks = (arc, o, pace) => (arc ? o.arcWeeks : pace.weeks || 0);

/** What happens between one session and the next: nights, medicine, downtime, Acts of Service, and XP spent. */
export function between({ people, sheets, carry, row, arc, pace, o, earned }) {
  row.service = people.map(() => 0); row.unpaid = 0;
  const w = weeks(arc, o, pace);
  if (w) {
    for (let d = 0; d < 3; d++) night(people, sheets);
    people.forEach((p, i) => {
      p.harm = Math.max(0, p.harm - w);
      const days = Math.min(p.obligation, w * 7);
      p.obligation -= days; row.service[i] = days;
      if (o.upkeep === 'pay') { const due = holdings(sheets[i]); row.unpaid += due; sheets[i].bank = Math.max(0, sheets[i].bank - due); }
      train(sheets[i], numeral(getTierFromXp(earned).tier));
    });
  } else {
    for (let d = 0; d < pace.nights; d++) night(people, sheets);
    people.forEach((p, i) => { const days = Math.min(p.obligation, pace.service); p.obligation -= days; row.service[i] = days; });
  }
  people.forEach((p, i) => Object.assign(carry[i], { harm: p.harm, obligation: p.obligation, corruption: p.corruption }));
}

export function campaign(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  const pace = PACES[o.pace];
  if (!pace) throw new Error(`No pace "${o.pace}". Known: ${Object.keys(PACES).join(', ')}.`);
  seed(n);
  const sheets = structuredClone(party.characters).map(c => ({ ...c, plan: [...(c.plan || [])], bank: Math.max(0, party.budget - audit(c).xp) }));
  const carry = sheets.map(() => ({ harm: 0, obligation: 0, corruption: 0, blooms: 0 }));
  let earned = party.budget, trained = party.budget;
  const crown = o.crown ? new Crown(o.crown === true ? {} : o.crown) : null;
  const rows = [];
  for (let s = 1; s <= o.sessions; s++) {
    const tier = numeral(getTierFromXp(earned).tier);
    const people = sheets.map((c, i) => Object.assign(ready(c, tier), { harm: carry[i].harm, obligation: carry[i].obligation, corruption: carry[i].corruption, boons: 1 }));
    const foes = Math.min(3, numeral(getTierFromXp(trained).tier)); // a fair GM looks at the XP they've used
    const row = { session: s, tier, xp: earned, startHarm: people.reduce((t, p) => t + p.harm, 0), falls: 0, blooms: 0 };
    const owedAtStart = people.map(p => p.obligation);

    const kind = s % 2 ? 'inquiry' : 'hearing';
    const able = p => Math.max(kind === 'hearing' ? p.presence + (p.skills.sway || 0) : 0, p.wits + (p.skills.insight || 0), p.role === 'runekeeper' && sheets[people.indexOf(p)].patron === 'The Witness' && p.obligation < capacity(p) ? 6 : 0);
    const talkers = [...people].sort((a, b) => able(b) - able(a)).slice(0, 2); // the rest keep quiet: a Miss costs
    const cast = talkers.map(p => {
      const c = asCast(p, sheets[people.indexOf(p)]);
      if (c.path !== 'runekeeper' || !p.tactics.gift) return c;
      return { ...c, path: undefined, insightDice: 1 }; // the Witness's Gift: +1 Insight all scene, in place of a Rite each round
    });
    const talk = scene(kind, cast, { level: foes === 3 ? 'hard' : 'easy' });
    talk.party.forEach((q, i) => { talkers[i].obligation = q.oblig; });
    row.scene = talk.won;

    const set = FIGHTS[foes];
    const last = crown ? crown.due || s === o.sessions : s === o.sessions;
    const arc = last || o.arcs.includes(s);
    const warm = fight(people, load('scenarios', pick(set.warm)), {});
    row.warm = warm.outcome === 'won'; row.falls += warm.falls;
    for (const p of people) p.harm = Math.min(p.harm, 2);
    rest(people); invokerHeals(people, sheets);
    const end = last ? 'vessk' : pick(arc ? set.end : set.main);
    const main = fight(people, load('scenarios', end), { banked: warm.carry + (talk.won ? 0 : 2) });
    Object.assign(row, { arc, end, main: main.outcome === 'won', wiped: main.outcome === 'wiped' || warm.outcome === 'wiped' });
    row.falls += main.falls; row.overflows = talk.overflows + warm.overflows + main.overflows; row.last = last;
    row.hurt = people.some(p => p.broughtLow); // when it happens, not whether it lasted
    people.forEach((p, i) => {
      p.harm = Math.min(2, p.harm);
      if (p.role === 'cantor') { const extra = corrupt(p, o.marks); carry[i].blooms += extra; row.blooms += extra; }
    });
    row.blooms += (warm.uses.Bloom || 0) + (main.uses.Bloom || 0);
    row.owed = people.map(p => p.obligation);
    row.full = people.map(p => p.obligation >= capacity(p));
    row.marked = people.map((p, i) => p.obligation - owedAtStart[i]);
    row.endHarm = people.reduce((t, p) => t + p.harm, 0);

    // ─── After the session ───
    const gain = o.xp - (row.main ? 0 : 2) + (arc ? o.arcXp : 0);
    earned += gain;
    for (const c of sheets) c.bank += gain;
    if (weeks(arc, o, pace)) trained = earned;
    between({ people, sheets, carry, row, arc, pace, o, earned });
    rows.push(row);
    if (last) break;
    if (crown) row.crown = crown.turn(row);
  }
  return { rows, sheets, earned };
}

/** Many campaigns, averaged session by session. */
export function season(party, options = {}, runs = 500) {
  const n = options.sessions || DEFAULTS.sessions;
  const blank = () => ({ played: 0, tier: 0, startHarm: 0, scene: 0, warm: 0, main: 0, wiped: 0, falls: 0, blooms: 0, endHarm: 0, owed: party.characters.map(() => 0), full: party.characters.map(() => 0), marked: party.characters.map(() => 0), service: party.characters.map(() => 0) });
  const total = Array.from({ length: n }, blank);
  const blooms = [], ends = [];
  let earned = 0, fullAtAll = party.characters.map(() => 0), losses = 0, clean = 0, omens = 0;
  const ticks = { danger: 0, omens: 0 }, seen = { harm: 0, ones: 0 }; // what moved the Campaign Timer, and how often each danger came up
  for (let i = 1; i <= runs; i++) {
    const c = campaign(party, options, i);
    earned += c.earned; ends.push(c.rows.length);
    blooms.push(c.rows.reduce((t, r) => t + r.blooms, 0));
    const lost = c.rows.filter(r => !r.main).length; losses += lost; clean += lost === 0; omens += c.rows.filter(r => r.crown?.omen).length;
    for (const r of c.rows) if (r.crown) { seen.ones += Number(r.overflows > 0) / runs; seen.harm += Number(r.hurt) / runs; ticks.danger += Number(r.overflows > 0 || r.hurt) / runs; ticks.omens += Number(!!r.crown.omen) / runs; }
    fullAtAll = fullAtAll.map((v, k) => v + c.rows.filter(r => r.full[k]).length);
    c.rows.forEach((r, s) => {
      r.played = 1;
      for (const [k, v] of Object.entries(total[s])) total[s][k] = Array.isArray(v) ? v.map((x, j) => x + Number(r[k][j])) : v + Number(r[k]);
    });
  }
  blooms.sort((a, b) => a - b);
  return {
    // Averages over the campaigns that got that far; `played` is the share that did.
    sessions: total.filter(t => t.played).map((t, s) => ({ session: s + 1, ...Object.fromEntries(Object.entries(t).map(([k, v]) => [k, k === 'played' ? v / runs : Array.isArray(v) ? v.map(x => x / t.played) : v / t.played])) })),
    climax: [0.1, 0.5, 0.9].map(q => ends.sort((a, b) => a - b)[Math.floor(runs * q)]),
    earned: earned / runs, blooms: blooms.reduce((a, b) => a + b, 0) / runs, bloomsHigh: blooms[Math.floor(runs * 0.9)],
    fullSessions: fullAtAll.map(v => v / runs), losses: losses / runs, clean: clean / runs, omens: omens / runs, ticks, seen,
  };
}
