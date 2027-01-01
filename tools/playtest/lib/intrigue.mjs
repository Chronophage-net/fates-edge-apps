// Intrigue: two scenes on the core loop and timers.
//
//   Inquiry  Find out what happened. Secret [6] against Suspicion [4].
//   Hearing  Win someone over. Persuasion [6] against Opposition [4].
//
// Rules used: SRD Social Encounters (Clean Success 2 segments, Partial 1, a
// Miss may tick the other timer, and each push needs a *distinct* argument or
// lever), Psionics (depths, set-ups, blocking, Unwitnessed), the Rites named
// below, and one Story Beat a round to tick the timer against the party.
//
// Our own calls, where the books leave it to the table:
//   - a successful read is one lever, a Partial half of one;
//   - the party starts a hearing with one lever, their plain case;
//   - ten rounds, four people worth reading, and how hard each LEVEL is.
import { roll, rnd, chance, seed, pick } from './rules.mjs';

const ATTR = [0, 0, 6, 15, 27, 42], SKILL = [0, 2, 6, 12, 20, 30];
const SUITS = ['spade', 'heart', 'club', 'diamond'];

/** Eight Tier II sheets, 80 XP each. Body is 1; other skills are left out. */
export const CAST = {
  face: { name: 'Face', about: 'Sway 4', presence: 4, wits: 3, spirit: 2, sway: 4, insight: 2, talents: { 'Silver Tongue': 2, 'Long Memory': 3 }, swayDice: 1 },
  investigator: { name: 'Investigator', about: 'Insight 4, no magic', presence: 3, wits: 4, spirit: 2, sway: 2, insight: 4, talents: { 'Long Memory': 3, 'Cold Reading': 3 }, swayDice: 1, insightDice: 1 },
  telepath: { name: 'Telepath', about: 'Psionics 3, Thought Thief', presence: 3, wits: 4, spirit: 2, sway: 2, insight: 1, psionics: 3, talents: { 'Thought Thief': 4, 'Psychic Reservoir': 4, 'Silver Tongue': 2 }, swayDice: 1, strain: 4, path: 'telepath' },
  clairvoyant: { name: 'Clairvoyant', about: 'Psionics 3, deck draws', presence: 3, wits: 4, spirit: 2, sway: 2, insight: 2, psionics: 3, talents: { 'Psychic Reservoir': 4, 'Silver Tongue': 2 }, swayDice: 1, strain: 4, path: 'clairvoyant' },
  runekeeper: { name: 'Runekeeper', about: 'The Witness', presence: 3, wits: 3, spirit: 3, sway: 2, insight: 3, lore: 2, talents: { Familiar: 2, Codex: 4, 'Silver Tongue': 2 }, swayDice: 1, path: 'runekeeper' },
  invoker: { name: 'Invoker', about: 'Witness, Silent Choir, Maelstraeus', presence: 3, wits: 3, spirit: 2, sway: 2, insight: 3, lore: 2, talents: { 'three Symbols': 12, 'Borrowed Grace': 3, 'Silver Tongue': 2 }, swayDice: 1, path: 'invoker' },
  caster: { name: 'Free caster', about: '[FATE][TRUTH], DV 3', presence: 3, wits: 4, spirit: 2, sway: 2, insight: 1, arcana: 3, talents: { Spellcraft: 6, 'Silver Tongue': 2 }, swayDice: 1, path: 'caster' },
  daughter: { name: 'Daughter of the Cord', about: "Widow's Measure", presence: 3, wits: 3, spirit: 3, sway: 1, insight: 2, lore: 1, talents: { 'Body 2 and Melee 2': 12, 'Disciplined Body': 3, 'Gray Thread': 2, 'The Open Palm, Closed Cord': 8 }, path: 'daughter' },
};
export const cost = c => ['presence', 'wits', 'spirit'].reduce((s, a) => s + ATTR[c[a]], 0)
  + ['sway', 'insight', 'lore', 'psionics', 'arcana'].reduce((s, k) => s + SKILL[c[k] || 0], 0) + Object.values(c.talents).reduce((a, b) => a + b, 0);

/**
 * dv: guarded people and firm minds. position: steps from Controlled.
 * rival: someone works against the party, ticking the other timer every N rounds.
 * block: how often the GM pays to stop a telepath's read when they have Beats to spare.
 * blockPrice, blockLimit, blockTo: what-ifs for that rule (dearer, more often, or blur to a Partial). The book allows one block a scene.
 * answers: how often someone answers the Uncomfortable Question instead of flinching.
 * partial: what a Partial read is worth, in levers.
 * levers: arguments the party walks in with, past their plain case.
 * setup: set-ups they walk in with. Each is +1 Position on one roll.
 * guard: added DV against psionics (training or wards).
 */
export const LEVELS = {
  easy: { dv: 3, position: 0, need: 6, limit: 4, rival: 0 },
  hard: { dv: 4, position: 0, need: 8, limit: 4, rival: 3 },
  hostile: { dv: 4, position: -1, need: 8, limit: 4, rival: 2 },
};
export const DEFAULTS = { ...LEVELS.hard, guard: 0, block: 0.5, blockPrice: 0, blockLimit: 1, blockTo: 'none', answers: 0.6, partial: 0.5, rounds: 10, storyBeats: 2, people: 4, prepared: false, shared: true, ownDebts: 2, sisterDebts: 0, sisterCalls: 1, draw: 'suits', formal: true };

/**
 * What a clairvoyant's card is good for. `draw`:
 *   none    no cards: a success is a lever, like any other read
 *   one     one card, whatever the DV
 *   choose  DV - 1 cards, follow one
 *   suits   DV - 1 cards of different suits, follow one
 *   all     DV - 1 cards, use every one
 * A Heart (who) or Diamond (what they want) is a lever. A Spade (where) or
 * Club (what's coming) is a set-up: +1 Position on the next roll.
 */
export function drawCards(mode, dv) {
  if (mode === 'none') return ['diamond'];
  const n = mode === 'one' ? 1 : dv - 1;
  if (mode === 'suits') return [...SUITS].sort(() => rnd() - 0.5).slice(0, n);
  return Array.from({ length: n }, () => pick(SUITS));
}

export function scene(kind, cast, options = {}) {
  const o = { ...DEFAULTS, ...(LEVELS[options.level] || {}), ...options };
  const hearing = kind === 'hearing';
  const party = cast.map(c => ({ ...c, boons: 1, oblig: c.oblig || 0, used: 0, reads: 0, listen: 0, gaze: 0, fatigue: 0, busy: 0, share: 0, asked: 0 }));
  const s = { won: 0, against: 0, sb: o.storyBeats, levers: hearing ? 1 + (o.levers || 0) : 0, overflows: 0, setup: o.setup || 0, tell: 0, slip: false, round: 0, spentSb: 0, blocks: 0, log: [] };
  const speaker = [...party].sort((a, b) => b.presence + b.sway - a.presence - a.sway)[0];
  const say = text => { if (o.log) s.log.push(text); };

  const gain = (p, half) => { if (half === 1) half = 2 * o.partial; // half-levers in, or segments of the Secret
    if (hearing) { s.levers += half / 2; p.share += half / 2; } else { s.won += half; p.share += half; }
  };
  const mark = r => { s.sb += r.sb; if (r.sb >= 3) s.overflows++; if (r.outcome !== 'hit') s.slip = true; };
  const boon = (p, r) => { p.boons = Math.min(5, p.boons + (r.outcome === 'partial' ? 1 : r.outcome === 'miss' ? 2 : 0)); };
  const against = n => { s.against += n; };
  const test = (p, pool, dv, { position = 0, boonOk = true, unseen = false } = {}) => {
    const r = roll(pool, position + (unseen ? 0 : o.position) - p.fatigue, dv, { boonFrom: boonOk ? p : null });
    mark(r); boon(p, r);
    return r;
  };
  const useSetup = () => { const n = Math.min(1, s.setup); s.setup -= n; return n + s.tell; };

  const helper = () => { // Assist: a friend spends 1 Boon for +1 die
    const h = party.find(x => x !== speaker && x.boons > 0);
    if (h) h.boons--;
    return !!h;
  };
  const speak = p => {
    s.levers -= 1;
    const grace = p.path === 'invoker' && !p.graced && p.boons > 0 && p.gaze;
    if (grace) { p.graced = true; p.boons--; p.oblig++; }
    const r = test(p, p.presence + p.sway + Math.min(3, (p.swayDice || 0) + (helper() ? 1 : 0)), o.dv, { position: useSetup() });
    const effect = r.outcome !== 'miss' && (grace || p.gaze === 1) ? 1 : 0;
    if (effect && !grace) p.gaze = 2;
    const n = r.outcome === 'hit' ? 2 + effect : r.outcome === 'partial' ? 1 + effect : 0;
    s.won += n; p.share += n;
    if (!n) against(1);
    say(`${p.name} makes the case: ${r.outcome}, ${s.won}/${o.need}.`);
  };
  const study = p => { // Wits + Insight
    const r = test(p, p.wits + p.insight + Math.min(3, (p.insightDice || 0) + p.listen), o.dv, { position: useSetup() });
    if (r.outcome === 'hit') gain(p, 2); else if (r.outcome === 'partial') gain(p, 1); else against(1);
    say(`${p.name} reads the room: ${r.outcome}.`);
  };
  const blocked = price => { // the GM pays to keep a mind shut, when there are Beats to spare
    price += o.blockPrice;
    if (s.sb < price + 1 || s.blocks >= o.blockLimit || !chance(o.block)) return false;
    s.blocks++; s.sb -= price; s.spentSb += price; return true;
  };
  const noticed = r => { // Unwitnessed: a watcher with reason, Wits + Insight against the successes
    if (!o.formal || !chance(0.5)) return;
    const w = roll(5, 0, Math.max(1, r.successes));
    if (w.successes >= r.successes) { s.sb++; if (!hearing && w.successes >= r.successes + 2) against(1); }
  };
  const telepathy = p => {
    const fresh = p.reads < o.people;
    const depth = fresh ? 2 : p.used < p.strain ? 3 : 2 + Math.floor(p.reads / o.people);
    if (depth >= 5) return study(p);
    if (depth === 3 && !fresh) p.used++;
    const r = test(p, p.wits + p.psionics + (depth === 2 ? 1 : 0) - (p.fatigue >= 2 ? 1 : 0), depth + o.guard, { unseen: true });
    p.reads++;
    if (r.outcome !== 'hit' && depth === 3) s.sb++;
    if (r.outcome === 'miss') { against(1); say(`${p.name} reads a mind: felt.`); return; }
    noticed(r);
    if (r.outcome === 'hit' && o.blockTo === 'partial' && blocked(depth - 1)) { gain(p, 1); say(`${p.name} reads a mind: the GM pays to blur it.`); return; }
    if (o.blockTo === 'none' && blocked(depth - 1)) { say(`${p.name} reads a mind: the GM pays to block it.`); return; }
    if (r.outcome === 'hit') { gain(p, 2); s.setup = Math.min(1, s.setup + 1); } else gain(p, 1);
    say(`${p.name} reads a mind (DV ${depth}): ${r.outcome}.`);
  };
  const clairvoyance = p => {
    const dv = p.used < p.strain && o.draw !== 'one' && o.draw !== 'none' ? 3 : 2;
    if (dv === 3) p.used++;
    const r = test(p, p.wits + p.psionics - (p.fatigue >= 2 ? 1 : 0), dv + o.guard, { unseen: true });
    s.sb++; // spying on a private moment
    if (r.outcome === 'miss') { say(`${p.name} looks elsewhere: nothing.`); return; }
    if (r.outcome === 'partial') { gain(p, 1); say(`${p.name} looks elsewhere: a glimpse.`); return; }
    let cards = drawCards(o.draw, dv);
    const lever = c => c === 'heart' || c === 'diamond';
    if (o.draw !== 'all') cards = [cards.find(lever) || cards[0]];
    for (const c of cards) {
      if (!hearing || lever(c)) gain(p, cards.length > 1 && !hearing ? 1 + 1 / cards.length : 2);
      else s.setup = Math.min(1, s.setup + 1);
    }
    say(`${p.name} looks elsewhere (DV ${dv}): ${cards.join(', ')}.`);
  };
  const capacity = p => p.spirit + p.presence;
  const owe = (p, n) => {
    const before = Math.max(0, p.oblig - capacity(p)); p.oblig += n;
    p.fatigue += Math.max(0, p.oblig - capacity(p)) - before;
  };
  const question = (p, price, dv) => { // Rite of the Uncomfortable Question
    const r = test(p, p.wits + p.lore, dv);
    owe(p, price); p.asked++;
    if (r.outcome === 'miss') { against(1); return; }
    if (chance(o.answers) || s.tell) gain(p, 2);
    else { s.tell = 1; if (!hearing) against(1); }
    say(`${p.name} asks the Uncomfortable Question: ${s.tell ? 'they flinch' : 'they answer'}.`);
  };
  const runekeeper = p => (p.oblig < capacity(p) ? question(p, 1, 1) : study(p));
  const ritual = p => { // adjusted DV + 1 rounds: two, for a Low Rite with the Symbol shown
    if (p.busy === 0) { p.busy = 1; return; }
    p.busy = 0;
    const first = !p.asked && !p.listen;
    if (!p.listen) { // Silent Choir, the Listening Quiet: +2 dice to Insight, and what they're holding back
      const r = test(p, p.wits + p.lore, 1);
      owe(p, first ? 0 : 1);
      if (r.outcome !== 'miss') { p.listen = 2; gain(p, 2); }
      say(`${p.name} listens to the quiet: ${r.outcome}.`);
    } else { // Maelstraeus, the Merchant's Gaze: +1 Effect on the first deal
      const r = test(p, p.wits + p.lore, 1);
      owe(p, 1); if (r.outcome !== 'miss') p.gaze = 1;
    }
  };
  const invoker = p => {
    if (!p.listen || p.busy) return ritual(p);
    if (hearing && !p.gaze && p.oblig < capacity(p) - 1) return ritual(p);
    return study(p);
  };
  const caster = p => { // [FATE][TRUTH], Weave then Cast
    if (p.busy === 0) { p.busy = 1; return; }
    p.busy = 0;
    const r = test(p, p.wits + p.arcana, 3);
    if (r.outcome === 'hit') gain(p, 2);
    else if (r.outcome === 'partial') { gain(p, 1); if (chance(0.4)) against(1); } else { s.sb++; against(1); }
    say(`${p.name} casts for the truth: ${r.outcome}.`);
  };
  const daughter = p => { // Widow's Measure by kindness, then a truth called in
    const tab = o.shared ? s : p; // sisters keep one tab: a person owes the Cord once
    if ((tab.marked || 0) >= o.people) return study(p); // one Promise each
    const r = test(p, p.spirit + p.insight, o.dv, { position: useSetup() });
    tab.marked = (tab.marked || 0) + 1;
    if (r.outcome === 'miss') { say(`${p.name} is thanked, and nothing's owed.`); return; } // nobody thinks worse of a nurse
    if (r.outcome === 'partial') s.sb++; // they know they owe
    if (s.sb >= 3 && chance(o.block)) { s.sb -= 2; s.spentSb += 2; p.owed = (p.owed || 0) + 1; say(`${p.name} is owed a truth. The GM pays to keep it back.`); return; }
    gain(p, 2);
    if (p.owed) { p.owed--; gain(p, 2); }
    say(`${p.name} is owed a truth, and has it: ${r.outcome}.`);
  };
  const seek = p => ({ daughter, telepath: telepathy, clairvoyant: clairvoyance, runekeeper, invoker, caster }[p.path] || study)(p);

  if (o.prepared) for (const p of party) if (p.path === 'invoker') { p.listen = 2; if (hearing) { p.gaze = 1; owe(p, 1); s.levers++; } else gain(p, 2); }
  if (o.prepared) for (const p of party) if (p.path === 'daughter') {
    // Debts from earlier scenes: her own, then what absent sisters are owed.
    const tab = o.shared ? s : p, free = () => o.people - (tab.marked || 0);
    const calls = Math.min(free(), o.ownDebts);
    const more = Math.min(free() - calls, o.sisterDebts, o.sisterCalls);
    for (let i = 0; i < calls + more; i++) {
      tab.marked = (tab.marked || 0) + 1;
      if (s.sb >= 3 && chance(o.block)) { s.sb -= 2; s.spentSb += 2; p.owed = (p.owed || 0) + 1; } else gain(p, 2);
    }
  }
  const over = () => s.won >= o.need || s.against >= o.limit;
  while (!over() && s.round < o.rounds) {
    s.round++; s.slip = false;
    for (const p of [...party].sort((a, b) => (a === speaker) - (b === speaker))) {
      if (over()) break;
      if (hearing && p === speaker && s.levers >= 1 && !p.busy) speak(p);
      else if (hearing && p !== speaker && !p.busy && s.levers * 2 >= o.need - s.won) say(`${p.name} has said enough.`);
      else seek(p);
    }
    if (!over() && o.rival && s.round % o.rival === 0) against(1);
    if (!over() && s.slip && s.sb > 0) { s.sb--; s.spentSb++; against(1); say('The GM spends a Beat: the mood turns.'); }
  }
  return { won: s.won >= o.need, lost: s.against >= o.limit, against: s.against, rounds: s.round, blocks: s.blocks, overflows: s.overflows, party, levers: s.levers, log: s.log };
}

/** Win rate, rounds, and what it cost the character in seat `who`. */
export function trial(kind, cast, runs, options = {}, who = 0) {
  const t = { won: 0, lost: 0, rounds: 0, oblig: 0, strain: 0, fatigue: 0, share: 0, against: 0, blocks: 0 };
  for (let i = 0; i < runs; i++) {
    seed(i + 1);
    const r = scene(kind, cast, options), p = r.party[who];
    t.won += r.won; t.lost += r.lost; t.rounds += r.rounds; t.oblig += p.oblig; t.strain += p.used; t.fatigue += p.fatigue; t.share += p.share; t.against += r.against; t.blocks += r.blocks;
  }
  for (const k of Object.keys(t)) t[k] /= runs;
  return t;
}
