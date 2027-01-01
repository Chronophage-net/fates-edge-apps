import { crossing, exposed, soldier } from './footwork.mjs';
// One fight, played by simple tactics for both sides. See README.md for what
// is modeled and what is assumed.
import { roll, rnd, pick, chance, convert, halfUp } from './rules.mjs';
import { foe as loadFoe } from './data.mjs';

const MAX_EXCHANGES = 14;
const by = (list, score) => [...list].sort((a, b) => score(b) - score(a));

export const DEFAULTS = {
  storyBeats: null,     // what the GM holds when the fight starts; null follows Scaling a Fight
  scale: true,          // fit the foes to the number of players
  parley: 'refuse',     // 'accept' an offer a boss makes when his first phase ends
  terms: false,         // when one character is left standing, the foes offer terms and they take them
  talk: false,          // the party opens with an offer instead of only fighting
  talkFrom: 0,          // the speaker's Position steps from Controlled
  signatures: true,     // foes use their own follow-through and big spend; false gives them the old Shove or Disarm
  gm: { big: 0.5, control: 0.15, clockPush: 0.5, wrath: 0.35 },
};

const TOUGH = 4; // TL 4 and up is a tough foe
const PRINTED_FOR = 4; // players a stat block is written for

/** Scaling a Fight to the Party: 2 opening Story Beats for each player past three. */
export const openingBeats = players => 2 * Math.max(0, players - 3);

/** The same rule: one minor foe more or fewer for each player away from the number the fight was written for. */
export function scaleFoes(foes, players, writtenFor = PRINTED_FOR) {
  const out = { ...foes };
  const minors = Object.keys(out).filter(id => loadFoe(id).tl < TOUGH);
  for (let left = players - writtenFor; left && minors.length; left -= Math.sign(left)) {
    const most = by(minors, id => out[id])[0];
    const total = Object.values(out).reduce((a, b) => a + b, 0);
    if (left < 0 && (out[most] === 0 || total === 1)) break; // always leave a foe
    out[most] += Math.sign(left);
  }
  return out;
}

export class Fight {
  constructor(party, scenario, options = {}) {
    this.o = { ...DEFAULTS, ...scenario, ...options, gm: { ...DEFAULTS.gm, ...scenario.gm, ...options.gm } };
    this.party = party;
    this.log = options.log || null;
    this.foes = [];
    this.players = party.length;
    const foes = this.o.scale ? scaleFoes(scenario.foes, this.players, scenario.players) : scenario.foes;
    for (const [id, count] of Object.entries(foes)) for (let i = 0; i < count; i++) this.addFoe(id, count > 1 ? ` ${i + 1}` : '');
    this.topTl = Math.max(...this.foes.map(f => f.tl));
    this.mixed = this.foes.some(f => f.tl !== this.topTl);
    this.sb = (this.o.storyBeats ?? openingBeats(this.o.scale ? this.players : PRINTED_FOR)) + (this.o.banked || 0);
    this.stats = { spent: 0, falls: 0, overflows: 0, damage: {}, uses: {} };
    this.exchange = 0;
    this.offer = null;
    const captain = this.foes.find(f => f.drownedCaptain);
    this.clock = captain ? { name: 'Cast Loose', size: 8, first: 3, last: 5, filled: 0 } : null;
    this.blessings = new Set();
    this.cursed = by(this.foes.filter(f => f.tl > 3), f => f.max + f.armor)[0] || null;
    for (const p of party) this.startScene(p);
  }

  say(text) { if (this.log) this.log.push(text); }
  count(what, by_ = 1) { this.stats.uses[what] = (this.stats.uses[what] || 0) + by_; }

  addFoe(id, suffix = '') {
    const f = loadFoe(id);
    if (this.o.scale && f.tl >= TOUGH) f.resilience *= this.players / PRINTED_FOR; // 2 per player
    Object.assign(f, { name: f.name + suffix, max: f.resilience, fatigue: 0, phases: f.drownedCaptain ? 2 : 1, slipped: 0, acts: 0 });
    this.foes.push(f);
    return f;
  }

  startScene(p) {
    Object.assign(p, {
      approachMoves: 0, ground: 0, weaving: false, sceneBoons: 0, boons: Math.min(2, p.boons), used: {}, stance: null, guarding: null, hidden: p.role === 'rogue',
      set: false, smite: false, prone: false, disarmed: false, pressed: false, shaken: false, away: false, bled: false, closed: false,
      song: null, songs: {}, bonus: 0, relay: false, opening: null, aim: null, rage: 0, challenged: null, lifted: -9, leash: null, reaction: 0,
      held: 0, apart: 0, torn: 0, burning: false, signed: false, stuck: false, captor: null,
    });
  }

  // ─── Who is still in it ────────────────────────────────────────
  get up() { return this.party.filter(p => p.harm < 3); }
  get standing() { return this.foes.filter(f => f.resilience > 0); }
  get over() { return !this.up.length || !this.standing.length || this.gone || this.settled || this.yielded; }
  stage() { const c = this.clock; return !c ? 0 : c.filled >= c.last ? 2 : c.filled >= c.first ? 1 : 0; }

  // ─── Rolls ─────────────────────────────────────────────────────
  /** A character's roll: banks its Story Beats and pays its Boons. */
  test(p, pool, steps, dv, extra = {}) {
    // A compact party in Near. A hex can also help the witch herself.
    const { thread, ...options } = extra;
    const witch = thread && steps < 1 && !p.away && this.up.find(w =>
      !w.away && w.talents.has('Craft of the Hedge') && w.used.thread !== this.exchange &&
      (w !== p || thread === 'hex') &&
      (w.tactics.thread === 'always' || (w.tactics.thread === 'speaker' && extra.argument) || (w.tactics.thread === 'danger' && steps < 0)));
    if (witch) {
      witch.used.thread = this.exchange;
      this.count('Turn the Thread');
      this.say(thread === 'hex'
        ? ` ${witch.name} twists the foe's shadow around a finger for ${p.name}.`
        : ` ${witch.name} knots a strand of red wool for ${p.name}.`);
    }
    const r = roll(pool, steps + Number(!!witch), dv, { boonFrom: p, ...options });
    if (witch && r.outcome !== 'hit') this.bank(1); // the thread pulls back unless the roll is a Success
    if (r.sb && this.blessed(p, 'The Quiet Hand')) r.sb--;
    this.bank(r.sb);
    if (r.sb >= 3) this.stats.overflows++;
    if (r.outcome !== 'hit' && p.sceneBoons < 2) {
      const gain = Math.min(r.outcome === 'miss' ? 2 : 1, 2 - p.sceneBoons);
      p.sceneBoons += gain;
      p.boons = Math.min(5, p.boons + gain);
    }
    return r;
  }

  bank(n) { if (this.held) this.held.sb += n; else this.sb += n; this.rolled = (this.rolled || 0) + n; }
  /** Pay for something. Name the foe that moves, so a Burr on it can add its 1 SB. */
  pay(n, f = null) {
    if (f?.hex?.kind === 'burr' && f.hex.until >= this.exchange) { n++; if (this.sb >= n) this.count('Burr SB'); }
    if (this.sb < n) return false; this.sb -= n; this.stats.spent += n; return true; }
  wounded(p) { return p.harm > 0 ? 1 : 0; }
  weaponSkill(p) { return p.weapon === 'bow' ? p.wits + (p.skills.ranged || 0) : p.body + (p.skills.melee || 0); }
  athletics(p) { return p.body + (p.skills.athletics || 0) - Math.max(0, p.armor - 1); }
  armed(p) { return !['unarmed', 'none'].includes(p.weapon); }

  /** Position steps against a foe: both sides' Fatigue, then Observe. */
  steps(p, f, extra = 0, observe = true) {
    let s = Math.min(1, -p.fatigue + Math.min(f.fatigue, p.fatigue + 1));
    if (p.pressed) s--;
    if (p.challengePenalty?.resilience > 0 && p.challengePenalty !== f) s--;
    if (s < 0 && this.exchange - p.lifted <= 1) s++;
    if (observe && !p.moved && !p.prone && !p.stuck && s < 1) s++;
    return s + extra + (p.relay ? 1 : 0);
  }

  /** Answer an adversary's move (Shove, Disarm, a roar...). */
  answer(p, pool, f, dv = 3) {
    return this.test(p, pool - this.wounded(p), Math.min(1, -p.fatigue + Math.min(f.fatigue, p.fatigue + 1)), dv).outcome;
  }

  // ─── Harm to a character ───────────────────────────────────────
  /** Every level of Harm goes through here. `broughtLow` remembers somebody reaching Harm 2, even if they're healed later. */
  wound(p, n) {
    const before = p.harm;
    p.harm = Math.min(3, p.harm + n);
    if (before < 2 && p.harm >= 2) p.broughtLow = true;
  }

  /** Cord of Flesh ties Fatigue into Knots, up to Body. `plain` Fatigue can't become a Knot. */
  tire(p, n, plain = false) {
    for (let i = 0; i < n; i++) {
      if (!plain && p.knots < p.body && p.talents.has('Cord of Flesh')) { p.knots++; this.count('Cord of Flesh'); continue; }
      if (p.fatigue >= p.fatigueCap) { this.wound(p, 1); p.fatigue = 0; }
      p.fatigue++;
    }
  }

  hurt(p, harm, { ignoreArmor = false, melee = true, reaches = false } = {}) {
    if (this.blessed(p, 'The Borrowed Coat')) harm--;
    if (harm <= 0) return;
    let armor = Math.max(0, p.armor - p.torn);
    if (p.talents.has('Disciplined Body') && !p.armor && !p.shield && !p.closed) {
      if (p.talents.has('Iron Shirt') || p.schooled !== this.exchange) armor = 1;
      p.schooled = this.exchange;
    }
    let { harm: through, fatigue } = convert(harm, ignoreArmor ? 0 : armor);
    const absorb = (flag, ok) => { if (through && ok && !p.used[flag]) { p.used[flag] = true; through--; fatigue++; } };
    absorb('shield', p.shield && !p.tornShield && !reaches);
    absorb('ironSkin', p.talents.has('Iron Skin'));
    absorb('survival', through === 1 && melee && p.talents.has('Defensive Survival'));
    absorb('discipline', through === 1 && p.talents.has('Disciplined Body'));
    if (p.rage > 0 && through === 1 && p.shrugged !== this.exchange) { p.shrugged = this.exchange; through = 0; }
    const before = p.harm;
    if (through) { p.fatigue = 0; this.wound(p, through); p.bled = true; }
    this.tire(p, fatigue);
    if (p.harm >= 3 && before < 3) {
      const medic = this.up.find(q => q !== p && q.talents.has('Field Dressing') && !q.used.dressing);
      if (medic) {
        medic.used.dressing = true;
        p.harm = 2;
        this.say(`   ${medic.name} spends a Reaction on Field Dressing: ${p.name} stays up.`);
      } else { this.stats.falls++; this.say(`   ${p.name} goes down.`); }
    }
    this.say(`   ${p.name}: Harm ${p.harm}, Fatigue ${p.fatigue}/${p.fatigueCap}.`);
  }

  /** An adversary's announced hit, with every defense the party has ready. */
  /** One attack from a foe. A thorn in it works deeper once the attack resolves. */
  strike(f, p, ...hit) {
    this.land(f, p, ...hit);
    this.thornDigs(f);
  }
  /** The Thorn Remembers: 1 Harm, then 2, then 3, ignoring Armor, at most once an exchange. */
  thornDigs(f) {
    const t = f.thorn;
    if (!t || f.resilience <= 0 || t.last === this.exchange) return;
    t.last = this.exchange; t.depth++;
    if (t.depth >= 3) f.thorn = null;
    this.count('The Thorn Remembers');
    this.say(`   The thorn works deeper in ${f.name}: Harm ${t.depth}.`);
    this.damage(f, t.depth, { p: t.owner, noArmor: true, magic: true });
  }
  land(f, p, harm, label, { ignoreArmor = false, dirty = false } = {}) {
    const reaches = f.incorporeal; // the hand comes through a shield
    this.say(`  GM: ${f.name} ${label} ${p.name} for Harm ${harm}.`);
    const edge = Math.min(f.fatigue, 3);
    const alone = p.apart >= this.exchange;
    const guard = !alone && this.up.find(q => q !== p && q.guarding === p && !(q.apart >= this.exchange));
    if (guard) return this.protect(guard, p, f, harm, edge);
    if (!alone && harm >= 2 && p.stance !== 'defend') {
      const monk = this.up.find(q => q !== p && q.talents.has('Iron Shirt') && q.talents.has('Answering Palm') && !q.closed && q.reaction !== this.exchange && q.harm < 2 && q.fatigue < 2);
      if (monk) { this.count('Iron Shirt'); return this.strike(f, monk, harm, `is met, in place of ${p.name}, by`, { ignoreArmor }); }
    }
    if (!alone && !this.followerActed && harm >= 2) {
      const keeper = this.up.find(q => q.guardian && !q.guardian.wounds && (q.guardian.standFirm || q !== p));
      if (keeper) return this.guardianSteps(keeper, harm, edge);
    }
    if (p.stance === 'defend') {
      const pool = p.body + Math.max(p.skills.melee || 0, p.skills.endurance || 0) + (p.shield && !p.tornShield && !reaches ? 1 : 0) + (p.talents.has('Defensive Survival') ? 1 : 0) - this.wounded(p);
      const r = this.test(p, pool - Number(dirty), Math.min(2, 1 - p.fatigue + edge), harm, { thread: 'hex' });
      this.say(`   ${p.name} defends: ${r.successes} vs DV ${harm}, ${r.outcome}.`);
      if (r.outcome === 'hit') return undefined;
      this.hurt(p, r.outcome === 'partial' ? halfUp(harm) : harm - (p.talents.has('Stand Firm') ? 1 : 0), { ignoreArmor, reaches });
      return this.followThrough(p, f, r.outcome);
    }
    if (harm >= 2 && p.boons > 0 && !p.used.courtesy && p.talents.has('The Courtesy of Blades')) {
      p.used.courtesy = true; p.boons--;
      const r = this.test(p, this.sway(p), Math.min(1, -p.fatigue + edge), harm, { thread: 'hex' });
      this.count('The Courtesy of Blades');
      this.say(`   ${p.name} salutes ${f.name}: ${r.successes} vs DV ${harm}, ${r.outcome}.`);
      if (r.outcome === 'hit') { f.saluted = p; return undefined; }
      this.hurt(p, r.outcome === 'partial' ? halfUp(harm) : harm, { ignoreArmor, reaches });
      return this.followThrough(p, f, r.outcome);
    }
    if (p.talents.has('Answering Palm') && !p.closed && p.reaction !== this.exchange) {
      p.reaction = this.exchange;
      const r = this.test(p, p.body + (p.skills.melee || 0) - this.wounded(p), Math.min(1, -p.fatigue + edge), harm, { thread: 'hex' });
      this.count('Answering Palm');
      this.say(`   ${p.name}'s Answering Palm: ${r.successes} vs DV ${harm}, ${r.outcome}.`);
      if (r.outcome === 'hit') this.drop(f);
      if (r.outcome !== 'miss') harm = halfUp(harm); else if (p.talents.has('Stand Firm')) harm--;
    }
    this.hurt(p, harm, { ignoreArmor, reaches });
    this.followThrough(p, f, null);
    this.afterHit(f, p);
    return undefined;
  }

  protect(guard, p, f, harm, edge) {
    guard.guarding = null;
    const r = this.test(guard, guard.body + (guard.skills.melee || 0) + (guard.shield && !guard.tornShield && !f.incorporeal ? 1 : 0) - this.wounded(guard), Math.min(1, -guard.fatigue + edge), harm, { thread: 'hex' });
    this.count('Protect');
    this.say(`   ${guard.name} steps in: ${r.successes} vs DV ${harm}, ${r.outcome}.`);
    if (r.outcome === 'hit') {
      const rogue = this.up.find(q => q.talents.has('Exploit Opening') && !q.used.opening);
      if (rogue) { rogue.used.opening = true; this.tire(rogue, 1); rogue.opening = f; this.say(`   An opening for ${rogue.name}.`); }
      return this.swing(guard, f, { label: 'answers with a free strike' });
    }
    this.hurt(guard, r.outcome === 'partial' ? halfUp(harm) : harm - (guard.talents.has('Stand Firm') ? 1 : 0));
    return this.followThrough(guard, f, r.outcome);
  }

  guardianSteps(keeper, harm, edge) {
    this.followerActed = true;
    const g = keeper.guardian;
    const r = roll(g.cap + 1, Math.min(1, -keeper.fatigue + edge), harm);
    this.bank(r.sb);
    this.count('Guardian');
    const left = r.outcome === 'hit' ? 0 : r.outcome === 'partial' ? harm - 1 : harm - (g.standFirm ? 1 : 0);
    const { harm: through, fatigue } = convert(left, g.armor);
    if (through) { g.fatigue = 0; g.wounds += through; }
    for (let i = 0; i < fatigue; i++) { if (g.fatigue >= g.cap) { g.wounds++; g.fatigue = 0; } g.fatigue++; }
    this.say(`   ${keeper.name}'s Guardian takes it: ${r.successes} vs DV ${harm}, ${r.outcome}${g.wounds ? ', and is out of the line' : ''}.`);
  }

  /** Once per exchange, a landed hit or a failed roll lets the GM add a Shove or Disarm for free. */
  followThrough(p, f, failed) {
    if (f && this.still(f)) f = null;
    if (p.harm >= 3 || this.freeMove === this.exchange || p.prone || p.disarmed || failed === 'hit') return;
    const has = g => this.o.signatures && g.follow ? (this.canFollow(g, p) ? [g.follow] : [])
      : ['Shove', 'Disarm'].filter(m => (g.moves[m] || (!this.o.signatures && m === 'Shove' && g.id !== 'srd-wolf' && g.id !== 'srd-wraith' && g.id !== 'srd-cultist')) && (m !== 'Disarm' || this.armed(p)));
    const g = f && f.resilience > 0 && has(f).length ? f : failed ? this.standing.find(z => !z.charge && !this.still(z) && has(z).length) : null;
    if (!g) return;
    const move = pick(has(g));
    this.freeMove = this.exchange;
    this.count('Follow-through');
    this.count(`Free ${move}`);
    const spirit = p.spirit + (p.skills.endurance || 0);
    const pool = { Disarm: this.weaponSkill(p), 'Lock Blades': this.weaponSkill(p), 'Blood Sign': this.weaponSkill(p), 'Rake It Loose': this.weaponSkill(p),
      'Cheap Shot': p.body + (p.skills.endurance || 0), 'Hand Through the Floor': spirit, 'Pass Through': spirit }[move] ?? this.athletics(p);
    const result = failed || this.answer(p, pool, g);
    this.applyControl(p, move, result, g);
    this.say(`   Follow-through: ${g.name}, ${move}, on ${p.name} (${result}).`);
  }

  /** Could this foe's own follow-through do anything to this character now? */
  canFollow(g, p) {
    if (g.follow === 'Drag Down') return this.standing.filter(z => z.follow === 'Drag Down').length > 1;
    if (g.follow === 'Rake It Loose') return (p.shield && !p.tornShield) || (p.armor > 0 && !p.torn);
    if (['Catch Hold', 'Hand Through the Floor'].includes(g.follow)) return !p.held;
    return true;
  }

  applyControl(p, move, result, g) {
    const miss = result === 'miss';
    if (result === 'hit') return;
    if (move === 'Lock Blades') {
      if (this.o.mounted) { if (miss) p.prone = true; } else if (miss) p.challenged = g; else p.challengePenalty = g;
    }
    if (move === 'Cheap Shot') { if (miss) p.shaken = true; else p.pressed = true; }
    if (move === 'Blood Sign') p.signed = true;
    if (move === 'Drag Down') { if (miss) p.prone = true; else p.stuck = true; }
    if (move === 'Set in Stone') p.stuck = true;
    if (move === 'Catch Fire') { if (miss) p.burning = true; else this.tire(p, 1); }
    if (move === 'Pass Through' && miss) this.tire(p, 1);
    if (['Catch Hold', 'Hand Through the Floor'].includes(move)) { p.held = miss ? 2 : 1; p.holder = g; } // 2 lasts until broken
    if (move === 'Rake It Loose') { if (p.shield && !p.tornShield) p.tornShield = true; else p.torn = 1; p.tornUntil = miss ? Infinity : this.exchange + 1; }
    if (move === 'Shove' && result === 'miss') p.prone = true;
    if (move === 'Disarm' && result !== 'hit') p.disarmed = true;
  }

  /** Moves that ride on a hit. */
  afterHit(f, p) {
    if (p.harm >= 3) return;
    const pack = this.standing.filter(z => z.moves['Drag Down']).length;
    if (!this.o.signatures && f.moves['Drag Down'] && pack > 1 && !p.prone && chance(0.5) && this.pay(1)) {
      if (this.answer(p, this.athletics(p), f) !== 'hit') { p.prone = true; this.say(`   Drag Down: ${p.name} is prone.`); }
    }
    if (f.moves['Life Drain'] && this.pay(f.moves['Life Drain'].cost) && !this.unweave(2)) {
      this.tire(p, 1);
      f.fatigue = Math.max(0, f.fatigue - 1);
      this.say(`   Life Drain: ${p.name} marks 1 Fatigue.`);
    }
  }

  /** A mage's Reaction against a magical move. True when it is countered. */
  unweave(dv) {
    const mage = this.up.find(q => q.talents.has('Unweave') && q.reaction !== this.exchange);
    if (!mage) return false;
    mage.reaction = this.exchange;
    const r = this.test(mage, mage.wits + (mage.skills.arcana || 0), -mage.fatigue, dv);
    this.count('Unweave');
    this.say(`   ${mage.name} Unweaves: ${r.successes} vs DV ${dv}, ${r.outcome}.`);
    return r.outcome === 'hit';
  }

  // ─── Harm to a foe ─────────────────────────────────────────────
  damage(target, harm, { p = null, ignore = 0, noArmor = false, margin = 0, tens = 0, magic = false } = {}) {
    let f = target;
    if (f.tl >= TOUGH && f.resilience <= 4) {
      const martyr = this.standing.find(z => z !== f && z.moves.Martyr);
      if (martyr && this.pay(martyr.moves.Martyr.cost)) { f = martyr; this.say(`  GM: ${martyr.name} throws themself in the way.`); }
    }
    if (f.incorporeal && !magic) harm = Math.floor(harm / 2);
    const step = noArmor || tens >= 2 ? 0 : Math.max(0, (f.slipped ? 1 : f.armor) - Math.max(ignore, margin >= 2 ? 1 : 0));
    const hit = convert(harm, step), through = hit.harm;
    // Resonant Impact: an unarmed hit that armor absorbs in full adds 1 Fatigue.
    const resonant = p?.weapon === 'unarmed' && !magic && hit.fatigue && !through && p.talents.has('Iron Fist Way');
    const fatigue = hit.fatigue + (resonant ? 1 : 0);
    const taken = Math.min(through, f.resilience); // overkill isn't work done
    if (through) { f.fatigue = 0; f.resilience -= through; for (const q of this.party) if (q.held === 2 && q.holder === f && (f.incorporeal || f.resilience <= 0)) q.held = 0; for (const q of this.party) if (q.captor === f) { q.captor = null; q.apart = 0; q.held = 0; this.say(`   ${f.name} lets go of ${q.name}.`); } }
    if (f.tl > 3) this.tireFoe(f, fatigue); // minions don't track Fatigue
    if (p) {
      if (tens === 1) p.boons = Math.min(5, p.boons + 1);
      this.stats.damage[p.name] = (this.stats.damage[p.name] || 0) + taken;
    }
    if (through && f.resilience > 0 && f.cowardly && !f.steeled) {
      if (this.sb >= 3) { this.pay(1); f.steeled = true; } else { f.resilience = 0; f.fled = true; }
    }
    this.say(`   ${f.name}: ${through ? `${taken} Resilience lost` : harm ? 'armor holds' : 'no effect'}${f.resilience <= 0 ? (f.fled ? ', runs' : ', finished') : `, ${f.resilience}/${f.max} left`}.`);
    this.checkPhase();
    this.checkBreak();
    if (this.o.drilled) this.checkNumbers();
    return f;
  }

  tireFoe(f, n) {
    for (let i = 0; i < n && f.resilience > 0; i++) {
      if (f.fatigue >= f.fatigueCap) { f.resilience--; f.fatigue = 0; if (f.drownedCaptain) { f.slipped = 2; f.exposed = true; } }
      f.fatigue++;
    }
  }

  checkPhase() {
    for (const f of this.foes) {
      if (f.resilience > 0 || f.phases <= 1) continue;
      f.phases--;
      Object.assign(f, { resilience: f.max, fatigue: 0, slipped: 0, exposed: false, proneCost: 0 });
      this.say(`  ${f.name}'s first phase ends.`);
      if (f.drownedCaptain && this.o.parley === 'accept') this.parleyOpen = true;
    }
  }

  checkNumbers() {
    if (this.standing.length >= this.up.length) return;
    for (const f of this.standing.filter(g => g.cowardly && !g.steeled)) {
      if (this.pay(1)) { f.steeled = true; this.count('Cowardly paid'); }
      else { f.fled = true; f.resilience = 0; this.say('  ' + f.name + ' flees when outnumbered.'); }
    }
  }

  /** Break: when the last of the strongest falls, the rest are paid for or run. */
  checkBreak() {
    if (this.broken || !this.mixed || this.foes.some(f => f.tl === this.topTl && f.resilience > 0)) return;
    this.broken = true;
    for (const f of this.standing) {
      if (f.fanatic) continue;
      if (this.pay(1)) this.say(`  Break: the GM pays 1 SB and ${f.name} holds.`);
      else { f.resilience = 0; f.fled = true; this.say(`  Break: ${f.name} runs.`); }
    }
  }

  // ─── Attacks by the party ──────────────────────────────────────
  /** Hard Hands II and III close the fist until the monk's next turn: no Palm, no Open Hand, no Disciplined Body armor. */
  closes(p) { return p.tactics.fist !== 'open' && (p.talents.has('Hard Hands II') || p.talents.has('Hard Hands III')); }
  fist(p) { return 1 + ['Hard Hands I', ...(p.closed ? ['Hard Hands II', 'Hard Hands III'] : [])].filter(t => p.talents.has(t)).length; }
  drop(f) { f.proneCost = Math.max(1, f.proneCost || 0); }

  swing(p, f, { label = null, harm = null, light = false, ignore = 0, noArmor = false } = {}) {
    if (!f || f.resilience <= 0) return null;
    const unarmed = p.weapon === 'unarmed';
    if (unarmed) p.closed = this.closes(p);
    const range = unarmed || p.weapon === 'none' ? 0 : light || p.weapon === 'light' ? 2 : p.weapon === 'heavy' ? 3 : 2;
    const training = (p.talents.has('Weapon Master') ? 2 : 0) + (unarmed && p.talents.has('Disciplined Body') ? 1 : 0)
      + (unarmed && p.talents.has('Iron Fist Way') ? 1 : 0) + p.drill + (p.used.gift ? 1 : 0) + (f.marked && !f[`marked by ${p.name}`] ? 1 : 0);
    f[`marked by ${p.name}`] = true;
    const raging = p.rage > 0;
    const pool = this.weaponSkill(p) + range + Math.min(3, training) - (raging ? 0 : this.wounded(p)) - (p.shaken ? 1 : 0) - (p.held ? 1 : 0);
    let extra = p.bonus;
    p.bonus = 0;
    if (p.talents.has('Disciplined Body') && !p.used.focus && this.steps(p, f, extra) < 1) { p.used.focus = true; extra++; }
    const steps = raging ? -1 : this.steps(p, f, extra);
    p.relay = false;
    const dv = f.exposed ? 2 : 3;
    f.exposed = false;
    // Embodied Witchcraft: one hampering Working a scene (DV 3), carried by the blow.
    const working = unarmed && p.talents.has('Embodied Witchcraft') && !p.used.embodied && p.fatigue < 1 && f.tl >= TOUGH && (this.hexOf(p) ? !f.hex : (f.proneCost || 0) < 2);
    if (working) p.used.embodied = true;
    const r = this.test(p, pool, steps, dv, { thread: 'hex', afterCap: raging ? 2 : 0 });
    this.say(` ${p.name} ${label || (p.weapon === 'bow' ? 'shoots at' : unarmed ? 'strikes' : 'swings at')} ${f.name}: [${r.first.join(' ')}]${r.auto ? ` +${r.auto}` : ''} ${r.position}, ${r.successes} vs DV ${dv}, ${r.outcome}.`);
    if (r.outcome !== 'hit') {
      p.failed = { f, outcome: r.outcome };
      const captive = this.up.find(q => q.captor === f && q !== p);
      if (captive) { this.count('Hit the captive'); this.say(`   The blow finds ${captive.name} instead.`); this.hurt(captive, 2); }
      return r;
    }
    if (working) {
      this.tire(p, 1);
      const caught = r.successes >= (['breath', 'poppet'].includes(this.hexOf(p)) ? 4 : 3);
      if (caught) this.count('Embodied Witchcraft');
      if (caught && this.hexOf(p)) this.layHex(p, f);
      else if (caught) { f.proneCost = 2; this.tireFoe(f, 1); }
      this.say(`   ${p.name} ties a Working into the blow: ${!caught ? 'it slips' : this.hexOf(p) ? 'it holds' : `${f.name} is hampered`}.`);
    }
    let total = (harm ?? (unarmed ? this.fist(p) : { light: 1, medium: 2, bow: 2, heavy: 3 }[p.weapon] || 1)) + (raging ? 1 : 0);
    if (p.talents.has('Open Hand Technique') && !p.closed && (p.talents.has('Sweeping Hand') ? p.swept !== this.exchange : !p.used.sweep)) {
      p.used.sweep = true; p.swept = this.exchange; this.drop(f);
      const second = p.talents.has('Sweeping Hand') && by(this.visible().filter(z => z !== f && !z.proneCost), z => z.attack.harm / z.attack.cost)[0];
      if (second) this.drop(second);
    }
    total += this.strikeDeeper(p, f, r, total, { ignore, noArmor });
    this.damage(f, total, { p, ignore, noArmor, margin: r.successes - dv, tens: r.tens });
    if (unarmed && f.resilience > 0 && f.tl > 3 && !f.thorn && !p.used.thorn && p.fatigue < 2 && p.talents.has('The Thorn Remembers')) {
      p.used.thorn = true; this.tire(p, 1);
      // It starts at 2 if they bear her hex, or a curse she laid before the fight (tactics.curse).
      f.thorn = { owner: p, depth: f.hex?.by === p || (p.tactics.curse && f === this.cursed) ? 1 : 0, last: 0 };
      this.count('Thorn left');
      this.say(`   ${p.name} leaves a thorn in ${f.name}.`);
    }
    if (unarmed && f.resilience > 0 && f.tl > 3 && p.talents.has('The Open Palm, Closed Cord')) this.widowsMeasure(p, f);
    return r;
  }

  /** Widow's Measure by hand (the scene's first deals its Harm too), then The Hand That Collects on later hits. */
  widowsMeasure(p, f) {
    if (f.owes !== p) {
      if (p.used.measure) return;
      p.used.measure = true; f.owes = p; this.count("Widow's Measure");
      this.say(`   ${f.name} owes ${p.name} a grief.`);
    } else if (p.talents.has('The Hand That Collects') && p.collected !== this.exchange && (p.knots || p.fatigue < 1)) {
      p.collected = this.exchange;
      if (p.knots) p.knots--; else this.tire(p, 1, true);
      this.tireFoe(f, 2); this.count('The Hand That Collects');
      this.say(`   ${p.name} collects: ${f.name} marks 2 Fatigue.`);
    }
  }

  /** 1 Boon (or 1 Fatigue with Overreach) for +1 Harm, when it would matter. */
  strikeDeeper(p, f, r, harm, { ignore, noArmor }) {
    if (r.boonSpent) return 0;
    const step = noArmor || r.tens >= 2 ? 0 : Math.max(0, (f.slipped ? 1 : f.armor) - Math.max(ignore, r.successes >= 5 ? 1 : 0));
    const landing = f.incorporeal ? Math.floor(harm / 2) : harm;
    if (landing - step >= f.resilience || landing + 1 <= step) return 0;
    if (p.boons > 0) p.boons--;
    else if (p.talents.has('Overreach') && !p.used.overreach && p.fatigue < p.fatigueCap) { p.used.overreach = true; this.tire(p, 1); } else return 0;
    this.count('Strike deeper');
    this.say(`   ${p.name} strikes deeper: +1 Harm.`);
    return 1;
  }

  weakest() { return by(this.visible(), f => -(f.resilience + f.armor * 3))[0]; }
  strongest() { return by(this.visible(), f => f.max + f.armor)[0]; }
  visible() { const seen = this.standing.filter(f => !f.faded); return seen.length ? seen : this.standing; }
  target(p) {
    if (!p.used.thorn && p.talents.has('The Thorn Remembers')) {
      if (p.tactics.curse && this.cursed?.resilience > 0 && !this.cursed.thorn) return this.cursed;
      const big = by(this.standing.filter(f => !f.thorn && f.tl > 3), f => f.max + f.armor)[0];
      if (big) return big;
    }
    if (p.talents.has('The Hand That Collects')) { const debtor = this.standing.find(f => f.owes === p) || this.strongest(); if (debtor.tl > 3) return debtor; }
    if (p.challenged && p.challenged.resilience > 0) return p.challenged;
    if (this.clock && this.clock.filled >= this.clock.first) { const captain = this.standing.find(f => f.drownedCaptain); if (captain) return captain; }
    return this.weakest();
  }

  // ─── The exchange ──────────────────────────────────────────────
  run() {
    if (this.o.drilled) this.checkNumbers();
    if (this.clock) this.say(' Vessk wants the ferry loose. At eight ticks it leaves with whoever is aboard.');
    if (this.clock && this.o.parley === 'offer') {
      this.parleyOpen = true;
      this.openOffer();
      this.say(' The party brings a signed release for the ferry. They ask for time to get everyone ashore first.');
    } else if (this.o.talk) this.openOffer();
    while (!this.over && this.exchange < MAX_EXCHANGES) {
      this.exchange++;
      this.say(`Exchange ${this.exchange}`);
      this.followerActed = false;
      this.linesHeld = false;
      this.linesTried = false;
      this.clockPushed = false;
      this.rolled = 0;
      for (const f of this.foes) { f.acts = 0; f.followsUp = null; if (f.slipped) f.slipped--; if (!f.slipped) f.exposed = false; }
      for (const p of this.party) {
        if (this.over) break;
        if (p.harm >= 3) continue;
        if (this.parleyOpen) { this.parley(); break; }
        this.turn(p);
        if (this.parleyOpen) break; // begin talks next exchange, with fresh actions
        this.gmSpends();
        if (this.o.terms && !this.over && this.up.length === 1 && this.players > 1) { this.yielded = true; this.say(`  They offer ${this.up[0].name} terms.`); }
      }
      this.endExchange();
    }
    return this.result();
  }

  endExchange() {
    if (this.over) return;
    if (this.clock && this.standing.some(f => f.drownedCaptain)) {
      if (this.stage() >= 1) this.together(p => { if (this.answerArea(p) !== 'hit') this.tire(p, 1); });
      if (!this.linesHeld) this.tick('end of the exchange');
    }
    // Resolve a paid warning only after everyone has had a turn to respond.
    for (const f of this.standing) {
      if (f.charge?.due !== this.exchange || this.over) continue;
      const { target } = f.charge;
      f.charge = null;
      if (target.hidden || target.away || target.harm >= 3 || f.proneCost || !this.o.lane) {
        this.say('  The charge loses its line.');
        this.count('Charge spoiled');
      } else {
        this.count('Lance impact');
        this.strike(f, target, f.moves['Lance Charge'].harm, 'charges');
      }
    }
    for (const p of [...this.up]) {
      if (p.burning) this.tire(p, 1);
      if (p.captor?.big?.name === 'Carry One Off') { this.say(`  ${p.captor.name} drags ${p.name} toward the trees.`); this.hurt(p, 1); if (p.harm >= 3) p.captor = null; }
    }
    if (this.loot && !this.over) {
      if (!this.standing.some(f => f.follow === 'Grab and Run')) this.loot = null;
      else {
        if (!this.loot.held) this.loot.filled++;
        Object.assign(this.loot, { held: false, tried: false });
        this.say(`  Gone ${this.loot.filled}/4.`);
        if (this.loot.filled >= 4) {
          this.count('Goods lost'); this.loot = null;
          for (const f of this.standing) { f.resilience = 0; f.fled = true; }
          this.say('  The goods are gone, and the bandits with them.');
        }
      }
    }
    const floor = Math.ceil(this.party.length / 2); // minimum pressure
    if (!this.over && this.rolled < floor) { this.sb += floor - this.rolled; if (!this.parleyOpen) this.gmSpends(); }
  }

  tick(why) {
    const before = this.stage();
    this.clock.filled++;
    this.say(`  ${this.clock.name} ${this.clock.filled}/${this.clock.size} (${why}).`);
    if (this.stage() > before) this.say(this.stage() === 1 ? '  The first line parts. Water comes over the rail.' : '  The stern swings out.');
    if (this.clock.filled >= this.clock.size) { this.gone = true; this.say('  The ferry is loose.'); }
  }

  /** An area test: every Story Beat it makes is held until all have rolled. */
  together(each) {
    this.held = { sb: 0 };
    for (const p of [...this.up]) each(p);
    const { sb } = this.held;
    this.held = null;
    this.sb += sb;
  }
  answerArea(p, pool = this.athletics(p)) { return this.test(p, pool, -p.fatigue, 3).outcome; }

  // ─── A character's turn ────────────────────────────────────────
  turn(p) {
    Object.assign(p, { stance: null, guarding: null, bled: false, away: false, failed: null, moved: false, closed: false });
    for (const f of this.standing) if (f.hex?.kind === 'breath' && f.hex.by === p) f.hex.broken = true;
    if (p.tornUntil < this.exchange) Object.assign(p, { torn: 0, tornShield: false, tornUntil: Infinity });
    if (p.signed || p.burning) { p.moved = true; p.signed = p.burning = false; } // a Move wipes it off or beats it out
    if (p.song) this.finishSong(p);
    if (p.rage > 0 && --p.rage === 0) { this.tire(p, 2); this.say(` ${p.name}'s rage burns out.`); }
    if (this.over) return;
    this.act(p);
    if (p.hound && !this.followerActed && !this.over) this.houndActs(p);
    Object.assign(p, { pressed: false, shaken: false, prone: false, stuck: false, challenged: null, challengePenalty: null });
    if (p.held === 1) p.held = 0;
    if (p.failed) this.followThrough(p, p.failed.f, p.failed.outcome);
  }

  act(p) {
    if (p.captor?.resilience > 0) {
      const spirit = p.captor.incorporeal;
      const r = this.test(p, (spirit ? p.spirit + (p.skills.endurance || 0) : this.athletics(p)) - 1 - this.wounded(p), Math.min(1, -p.fatigue + p.captor.fatigue), 3);
      this.count('Turns lost breaking free');
      this.say(` ${p.name} fights to get loose of ${p.captor.name}: ${r.outcome}.`);
      if (r.outcome === 'hit') Object.assign(p, { captor: null, apart: 0, held: 0 });
      return;
    }
    if (this.loot && !this.loot.tried && this.loot.filled >= 2 && ['support', 'protector', 'cantor', 'witch'].includes(p.role) && !p.prone) {
      this.loot.tried = true;
      const r = this.test(p, Math.max(this.athletics(p), p.wits + (p.skills.craft || 0)) - this.wounded(p), Math.min(1, -p.fatigue), 3);
      if (r.outcome === 'hit') this.loot.filled = Math.max(0, this.loot.filled - 1);
      if (r.outcome !== 'miss') this.loot.held = true;
      this.count('Held the goods');
      this.say(` ${p.name} hangs on to the baggage: ${r.outcome}.`);
      return;
    }
    if (this.up.some(q => q.gate && q !== p) && !p.apart && ['support', 'cantor', 'witch', 'protector'].includes(p.role)) {
      const q = this.up.find(z => z.gate);
      const r = this.test(p, Math.max(this.athletics(p), p.wits + (p.skills.craft || 0)) - this.wounded(p), Math.min(1, -p.fatigue), 3);
      this.count('Turns lost opening the way');
      this.say(` ${p.name} works at the gate: ${r.outcome}.`);
      if (r.outcome === 'hit') Object.assign(q, { gate: false, apart: 0 });
      return;
    }
    if (this.hexOf(p) && p.role !== 'witch' && !p.talents.has('Embodied Witchcraft') && this.castHex(p)) return;
    const incoming = this.standing.find(f => f.charge?.target === p && f.charge.due === this.exchange);
    if (incoming && this.o.lane && this.o.chargeResponse !== 'ignore') {
      if (this.o.cover) {
        p.moved = true;
        p.away = true;
        this.count('Take cover');
        this.say(' ' + p.name + ' ducks behind the parapet and gives up the shot.');
      } else {
        this.count('Brace for charge');
        this.say(' ' + p.name + ' Defends against the lance.');
      }
      p.stance = 'defend';
      return;
    }
    if (this.standing.every(f => f.faded)) {
      if (this.test(p, p.wits + (p.skills.insight || 0), -p.fatigue, 3).outcome === 'hit') for (const f of this.standing) f.faded = false;
      return;
    }
    if (this.offer && this.speaker() === p) { this.plead(p); return; }
    const caster = ['cantor', 'runekeeper', 'wizard', 'summoner'].includes(p.role);
    if (p.harm === 2 && !caster && chance(0.5)) { p.stance = 'defend'; this.say(` ${p.name} drops back and Defends.`); return; }
    if (this.clock && !this.linesTried && !p.prone && !p.song && this.clock.filled >= this.clock.size - 2 && ['support', 'cantor', 'protector', 'witch'].includes(p.role)) { this.haulLines(p); return; }
    if (this.armed(p) && (p.prone || p.disarmed)) {
      this.count('Turns lost to control');
      this.say(` ${p.name} ${p.disarmed ? 'recovers the weapon' : 'gets up and Defends'}.`);
      if (p.disarmed) p.disarmed = false; else p.stance = 'defend';
      p.set = false;
      return;
    }
    // One band to the fight. A slow crossing uses two successive Moves,
    // keeping the first Action for Defend. A long weapon already reaches.
    if (this.o.approach && ['striker', 'rogue', 'protector'].includes(p.role) &&
        !['heavy', 'bow'].includes(p.weapon) && !p.used.crossed) {
      p.moved = true;
      p.approachMoves++;
      // The Short Road: two bands to a Move, rough or not.
      p.ground += this.blessed(p, 'The Short Road') ? 2 : 1 / crossing(p, this.o.approach, this.o.footwork);
      if (p.ground < (this.o.bands || 1)) {
        p.stance = 'defend';
        this.count('Crossing under guard');
        this.say(` ${p.name} crosses halfway and Defends.`);
        return;
      }
      if (this.o.gate && this.o.drilled && !this.passGate(p)) return;
      p.used.crossed = true;
      this.count('Closed ground');
      this.say(` ${p.name} reaches the line with an Action left.`);
    }
    if (this.wrath && this.wrath.on === p && !this.up.some(q => q !== p && (q.role === 'protector' || (q.guardian && !q.guardian.wounds))) && p.role !== 'wizard') {
      p.stance = 'defend'; this.say(` ${p.name} braces for the chain.`); return;
    }
    if (p.challenged?.resilience > 0 && this.armed(p) && p.weapon !== 'heavy') {
      this.swing(p, p.challenged);
      return;
    }
    if (p.tactics.trip) {
      const f = by(this.visible().filter(z => !z.proneCost && !z.incorporeal), z => z.attack.harm / z.attack.cost + z.tl / 10)[0];
      if (f && f.tl >= TOUGH) {
        const r = this.test(p, p.body + Math.max(p.skills.athletics || 0, p.skills.melee || 0) - this.wounded(p), this.steps(p, f), 3);
        this.count('Trip'); this.say(` ${p.name} trips ${f.name}: ${r.outcome}.`);
        if (r.outcome === 'hit') this.drop(f);
        return;
      }
    }
    // tactics.gift: an action to imbue the weapon with the Patron's Gift, +1 Melee for the scene.
    // "ready" did it before the fight; "paid" also marks 1 Obligation (what the books used to charge).
    if (p.tactics.gift && p.talents.has('Familiar') && !p.used.gift && this.gifted(p)) return;
    if (p.talents.has('Berserker Rage') && !p.used.rage && this.standing.some(f => f.tl >= TOUGH)) { p.used.rage = true; p.rage = 3; this.say(` ${p.name} rages.`); }
    (this[`play_${p.role}`] || this.play_striker).call(this, p);
  }

  haulLines(p) {
    if (this.linesTried) return;
    this.linesTried = true;
    const r = this.test(p, Math.max(this.athletics(p), p.wits + (p.skills.craft || 0)) - this.wounded(p), -p.fatigue, 3, { thread: 'bless' });
    if (r.outcome !== 'miss') this.linesHeld = true;
    if (r.outcome === 'hit') this.clock.filled = Math.max([0, this.clock.first, this.clock.last][this.stage()], this.clock.filled - 1);
    this.count('Hold the Lines');
    this.say(` ${p.name} hauls on the lines: ${r.outcome}. ${this.clock.name} ${this.clock.filled}/${this.clock.size}.`);
  }

  play_striker(p) {
    if (p.weapon === 'heavy') {
      if (!p.set) { p.set = true; this.say(` ${p.name} Sets the great weapon.`); return; }
      p.set = false;
      const big = this.strongest();
      this.swing(p, big.armor >= 2 ? big : this.target(p));
      return;
    }
    if (p.talents.has('Flowing Step') && p.weapon === 'unarmed') {
      const sweeper = p.talents.has('Sweeping Hand');
      p.moved = true;
      this.swing(p, sweeper ? by(this.visible(), f => f.attack.harm / f.attack.cost - 10 * (f.proneCost ? 1 : 0))[0] : this.target(p));
      p.away = true;
      return;
    }
    this.swing(p, this.target(p));
  }

  play_protector(p) {
    const threatened = this.wrath?.on || (this.o.screen && this.standing.find(f => f.charge?.due === this.exchange)?.charge.target);
    const weak = by(this.up.filter(q => q !== p), q => q.harm * 2 - q.armor)[0];
    const rogue = this.up.find(q => q.talents.has('Exploit Opening') && !q.used.opening);
    if (threatened && threatened !== p && threatened.harm < 3) p.guarding = threatened;
    else if (this.o.screen && this.standing.some(soldier)) {
      const ally = exposed(this.up.filter(q => q !== p && !this.up.some(g => g.guarding === q)));
      if (ally) p.guarding = ally;
    }
    else if (weak && weak.harm > 0) p.guarding = weak;
    else if (weak && rogue && this.exchange % 2) p.guarding = rogue;
    if (p.guarding) this.say(` ${p.name} Protects ${p.guarding.name}.`); else this.swing(p, this.target(p));
  }

  play_rogue(p) {
    const stab = (f, label) => { this.count('Backstab'); return this.swing(p, f, { light: true, harm: 1 + p.tier, noArmor: true, label }); };
    const hide = () => {
      const r = this.test(p, p.wits + (p.skills.stealth || 0), -p.fatigue, 3);
      const watch = this.o.drilled && this.o.gate && this.standing.some(f => f.id === 'srd-guard');
      p.hidden = r.outcome === 'hit' && !(chance(0.33) && this.pay(watch ? 1 : 2)); // the GM can pay to spot them
      this.say(` ${p.name} looks for a shadow: ${r.outcome}${r.outcome === 'hit' && !p.hidden ? ', but is spotted' : ''}.`);
      return r;
    };
    const big = this.strongest();
    if (!p.talents.has('Backstab')) { this.play_striker(p); return; }
    if (p.opening && p.opening.resilience > 0) { stab(p.opening, 'takes the opening on'); p.opening = null; return; }
    if (p.hidden) {
      p.hidden = false;
      const r = stab(big, 'stabs from hiding at');
      if (p.talents.has('Shadow Dance') && !p.used.danceLost && r?.outcome === 'hit' && !this.over) {
        this.count('Shadow Dance');
        const back = hide();
        if (back.outcome === 'hit') { if (p.fatigue) p.fatigue--; else p.bonus = 1; }
        if (back.outcome === 'miss') p.used.danceLost = true;
      }
      return;
    }
    if (p.tactics.snare && p.talents.has('Craft of the Hedge') && big.tl >= TOUGH && !big.proneCost) {
      const r = this.test(p, p.wits + (p.skills.lore || 0), 0, 3);
      if (r.outcome === 'hit') { big.proneCost = 2; this.tireFoe(big, 1); } else if (r.outcome === 'miss') this.tire(p, 1);
      this.say(` ${p.name} snares ${big.name}: ${r.outcome}.`);
      return;
    }
    hide();
  }

  play_archer(p) {
    const big = this.strongest();
    if (p.talents.has('Called Shot') && !p.used.called) {
      if (!p.aim) { p.aim = big; this.say(` ${p.name} Aims at ${big.name}.`); return; }
      const f = p.aim.resilience > 0 ? p.aim : big;
      p.aim = null;
      p.used.called = true;
      this.swing(p, f, { harm: 5, ignore: 1, label: 'calls the shot on' }); // Aim 3, Vitals +2
      return;
    }
    if (p.talents.has("Spotter's Mark") && !p.talents.has('Called Shot') && !p.used.mark) { p.used.mark = true; big.marked = true; this.say(` ${p.name} marks ${big.name}.`); return; }
    this.swing(p, this.target(p));
  }

  play_support(p) {
    if (p.talents.has('Tactical Relay') && !p.used.relay && p.boons > 0) { p.used.relay = true; p.boons--; for (const q of this.up) q.relay = true; this.say(` ${p.name} calls the line.`); }
    if (p.talents.has('Inspire') && !p.used.inspire && p.boons > 0) { p.used.inspire = true; p.boons--; for (const q of this.up) q.bonus = 1; this.say(` ${p.name} Inspires the party.`); }
    this.swing(p, this.target(p));
  }

  /** True when waking the Gift takes this turn. */
  gifted(p) {
    const how = p.tactics.gift, cost = String(how).startsWith('paid') ? 1 : 0;
    if (cost && p.obligation + 3 > p.spirit + p.presence) return false; // keep 2 back for healing
    const ready = String(how).endsWith('ready');
    if (!ready && !this.standing.some(f => f.tl >= TOUGH)) return false; // not worth a turn against bandits
    p.used.gift = true; p.obligation += cost; this.count("Patron's Gift");
    this.say(` ${p.name}'s weapon wakes with the Patron's Gift.`);
    return !ready;
  }

  play_runekeeper(p) {
    const cap = p.spirit + p.presence;
    const worst = by(this.party, q => q.harm)[0];
    const big = this.strongest();
    if (worst.harm >= 2 && p.obligation < cap) {
      p.obligation++;
      const r = this.test(p, p.spirit + (p.skills.lore || 0), -p.fatigue, 1);
      if (r.outcome !== 'miss') worst.harm--;
      this.count('Healing');
      this.say(` ${p.name} Lays on Hands: ${worst.name} at Harm ${worst.harm}. Obligation ${p.obligation}/${cap}.`);
    } else if (p.smite) { p.smite = false; this.swing(p, big, { harm: 3, noArmor: true, label: 'brings the Radiant Smite down on' }); }
    else if (p.talents.has('Radiant Smite') && big.armor >= 2 && this.standing.length <= 2 && p.obligation + 3 <= cap) { p.obligation += 3; p.smite = true; this.say(` ${p.name} readies a pushed Radiant Smite. Obligation ${p.obligation}/${cap}.`); }
    else this.swing(p, this.target(p));
  }

  play_wizard(p) {
    if (!p.talents.has('Battlemage') && !p.weaving) {
      p.weaving = true;
      this.count('Weave');
      this.say(` ${p.name} starts weaving a strike.`);
      return;
    }
    p.weaving = false;
    const f = this.target(p);
    const pierce = f.armor >= 2 || f.incorporeal; // a Fate strike ignores armor; a Fire strike hits harder
    const r = this.test(p, p.wits + (p.skills.arcana || 0) + (pierce ? 0 : 1) - (p.harm > 1 ? 1 : 0) - (p.shaken ? 1 : 0), this.steps(p, f, p.bonus - (p.slip ? 1 : 0)), 4);
    p.bonus = 0; p.slip = false;
    this.say(` ${p.name} casts at ${f.name}: ${r.successes} vs DV 4, ${r.outcome}.`);
    if (r.outcome === 'hit') this.damage(f, pierce ? 2 : 3, { p, noArmor: pierce, margin: r.successes - 4, tens: r.tens, magic: true });
    const backlash = r.outcome === 'miss' ? 2 : r.outcome === 'partial' || r.sb >= 2 ? 1 : 0;
    if (backlash === 2 || (backlash && chance(0.5))) this.tire(p, 1); else if (backlash) p.slip = true;
  }

  play_summoner(p) {
    const cap = p.talents.has('Greater Pactwright') ? 3 : 1;
    const leash = p.spirit + cap;
    let free = true;
    if (p.leash === null) { p.leash = 0; free = false; if (p.boons) p.boons--; else this.tire(p, 1); this.say(` ${p.name} calls and binds an elemental.`); }
    if (p.leash >= leash - 2 && !p.used.reaffirm) { p.used.reaffirm = true; p.leash -= 2; free = false; this.say(` ${p.name} Reaffirms the pact.`); }
    else if (p.leash < leash - 1 && !this.followerActed) {
      this.followerActed = true;
      p.leash++;
      const f = this.target(p);
      const r = roll(cap + 1, this.steps(p, f), 3);
      this.bank(r.sb);
      this.say(`  The elemental lashes ${f.name}: ${r.outcome}. Leash ${p.leash}/${leash}.`);
      if (r.outcome === 'hit') this.damage(f, cap, { margin: r.successes - 3, tens: r.tens, magic: true });
    }
    if (free && !this.over) this.swing(p, this.target(p));
  }

  play_cantor(p) {
    const worst = Math.max(...this.party.map(q => q.harm));
    let want = worst ? 'lay' : this.up.reduce((n, q) => n + q.fatigue, 0) >= 3 ? 'lull' : null;
    // tactics.sing: "wounds" repeats a Song only for Harm 2 or worse; "careful" also never takes the mark that fills the timer.
    const { sing } = p.tactics;
    if (sing && want && p.songs[want] && (worst < 2 || (sing === 'careful' && p.corruption + 1 >= Math.max(3, p.spirit)))) want = null;
    if (want) {
      if (p.songs[want]) { // singing a ticked Song marks Corruption
        p.corruption++;
        if (p.corruption >= Math.max(3, p.spirit)) { p.corruption = Math.max(0, Math.min(Math.floor((p.tier - 1) / 2), Math.max(3, p.spirit) - 3)); this.count('Bloom'); this.say(` ${p.name} Blooms.`); }
      }
      p.songs[want] = true;
      p.song = want;
      if (!p.used.chorus && this.up.filter(q => q.fatigue > 0).length >= 2) { p.used.chorus = true; for (const q of this.up) q.lifted = this.exchange; }
      this.say(` ${p.name} begins a ${want === 'lay' ? 'healing song' : 'lullaby'}.`);
      return;
    }
    const r = this.test(p, p.presence + (p.skills.performance || 0), -p.fatigue, 2);
    const friend = this.up.filter(q => q !== p);
    if (r.outcome === 'hit' && friend.length) pick(friend).bonus = 1;
  }

  finishSong(p) {
    const song = p.song;
    p.song = null;
    const r = this.test(p, p.presence + (p.skills.performance || 0) - (p.harm > 1 ? 1 : 0), -p.fatigue, 2);
    if (r.outcome !== 'hit') { this.say(` ${p.name}'s song falters.`); return; }
    if (song === 'lull') { for (const q of this.up) q.fatigue = Math.max(0, q.fatigue - 1); this.say(` ${p.name}'s lullaby clears 1 Fatigue from everyone.`); return; }
    const worst = by(this.party, q => q.harm)[0];
    if (worst.harm) { worst.harm--; this.count('Healing'); this.say(` ${p.name}'s song lands: ${worst.name} at Harm ${worst.harm}.`); }
  }

  houndActs(p) {
    if (this.up.some(q => q.guardian && !q.guardian.wounds) && this.sb >= 2) return; // save the Follower action for a Guardian
    this.followerActed = true;
    const f = this.target(p);
    const r = roll(p.hound.cap + 1, this.steps(p, f), 3);
    this.bank(r.sb);
    this.say(`  ${p.name}'s hound goes for ${f.name}: ${r.outcome}.`);
    if (r.outcome === 'hit') this.damage(f, p.hound.harm || 1, { margin: r.successes - 3, tens: r.tens });
  }

  // ─── Talking ───────────────────────────────────────────────────
  sway(p) { return p.presence + (p.skills.sway || 0) + (p.talents.has('Silver Tongue') ? 1 : 0) - this.wounded(p); }
  speaker() { return by(this.up, q => this.sway(q))[0]; }

  /** SRD, Other ways to end it: [4], [6] or [8] by TL; from TL 7 the foe pushes back. */
  openOffer() {
    const tl = this.topTl;
    this.offer = { need: tl >= 7 ? 8 : tl >= 4 ? 6 : 4, won: 0, against: 0, limit: tl >= 7 ? 6 : Infinity };
  }

  argue(p, steps) {
    const o = this.offer;
    const knot = this.knot && !this.knot.spent.has(p) && this.knot.owner !== p && !p.away;
    if (knot) { this.knot.spent.add(p); this.count('Knot of Favor'); }
    const r = this.test(p, this.sway(p) + Number(!!knot), steps, 3, { thread: 'bless', argument: true });
    o.won += r.outcome === 'hit' ? 2 : r.outcome === 'partial' ? 1 : 0;
    if (Number.isFinite(o.limit)) {
      if (r.outcome === 'miss') o.against++;
      if (r.outcome !== 'hit' && this.pay(1)) o.against++;
    }
    this.say(` ${p.name} argues: ${r.outcome}. Persuasion ${o.won}/${o.need}${Number.isFinite(o.limit) ? `, Opposition ${o.against}/${o.limit}` : ''}.`);
    if (o.won >= o.need) { this.settled = true; this.say(this.clock && this.o.parley === 'offer' ? '  Everyone goes ashore. Vessk gets the empty ferry.' : '  They take the offer.'); }
    else if (o.against >= o.limit) { this.offer = null; this.parleyOpen = false; this.o.parley = 'refuse'; this.say('  They will not hear it again this scene.'); }
  }
  plead(p) { this.argue(p, Math.min(1, this.o.talkFrom - p.fatigue)); }

  /** Vessk's parley: blows are held, one argues, one sets up, the rest hold the lines. */
  parley() {
    this.offer ||= { need: 4, won: 0, against: 0, limit: 4 };
    const speaker = this.speaker();
    const crew = this.up.filter(q => q !== speaker);
    const witch = !this.knot && crew.find(q => q.tactics.knot && q.talents.has('Craft of the Hedge') && !q.away);
    if (witch) {
      this.knot = { owner: witch, spent: new Set() };
      this.say(` ${witch.name} ties a Knot of Favor for persuasion.`);
    }
    const [helper, lineKeeper] = crew.filter(q => q !== witch);
    let steps = (this.offer.need === 8 ? -1 : 0) - speaker.fatigue;
    if (helper) {
      const best = Math.max(...['insight', 'lore', 'craft', 'stealth'].map(s => helper.wits + (helper.skills[s] || 0)), helper.presence + (helper.skills.performance || 0), helper.body + (helper.skills.athletics || 0));
      if (this.test(helper, best, -helper.fatigue, 2).outcome === 'hit') steps++;
    }
    if (this.clock && lineKeeper) this.haulLines(lineKeeper);
    if (this.clock && !this.clockPushed && chance(this.o.gm.clockPush) && this.pay(1)) {
      this.clockPushed = true;
      this.tick('Vessk eases a line while listening');
      if (this.over) return;
    }
    this.argue(speaker, steps);
  }

  // ─── The GM's Story Beats ──────────────────────────────────────
  // ─── Hexes ─────────────────────────────────────────────────────
  // The Burr: each move with the foe costs 1 SB more for three exchanges.
  // The Long Road: coming to someone out of reach costs 2 SB more for three exchanges.
  // The Caught Breath: no move until her next turn, unless the GM pays 3 SB.
  // The Poppet: for the scene, hampering that foe also deals Harm 2, ignoring Armor.
  // tactics.hex ('burr', 'road', 'breath' or 'poppet') gives one to a witch who hasn't bought it.
  hexOf(p) {
    return p.tactics.hex || (p.talents.has('The Burr') ? 'burr' : p.talents.has('The Long Road') ? 'road' : p.talents.has('The Caught Breath') ? 'breath' : p.talents.has('The Poppet') ? 'poppet' : null);
  }
  still(f) { return f.hex?.kind === 'breath' && !f.hex.broken && f.hex.until >= this.exchange; }
  road(f) { return f.hex?.kind === 'road' && f.hex.until >= this.exchange ? 2 : 0; }
  layHex(p, f) {
    const kind = this.hexOf(p);
    f.hex = { kind, by: p, until: kind === 'poppet' ? Infinity : this.exchange + (kind === 'breath' ? 1 : 2) };
    this.count('Hex laid');
    this.say(`   ${p.name} lays ${{ burr: 'the Burr', road: 'the Long Road', breath: 'the Caught Breath', poppet: 'the Poppet' }[kind]} on ${f.name}.`);
  }
  /** A Quick Working: one action, on the best of the four pools. */
  quickWorking(p, dv) {
    const s = p.skills, pool = Math.max(p.wits + (s.lore || 0), p.wits + (s.craft || 0), p.spirit + (s.insight || 0), p.presence + (s.sway || 0)) - this.wounded(p);
    const r = this.test(p, pool, Math.min(0, -p.fatigue), dv);
    if (r.outcome === 'miss') this.tire(p, 1);
    return r.outcome === 'hit';
  }
  castHex(p) {
    const f = by(this.standing.filter(z => z.tl > 3 && !z.hex), z => z.max + z.armor)[0];
    const kind = this.hexOf(p);
    // She casts most hexes once a fight. A Poppet she tries again until one foe is held.
    if (!f || (kind === 'poppet' ? this.poppet(p) : p.used.hex)) return false;
    p.used.hex = true;
    this.say(` ${p.name} says a hex under her breath.`);
    if (this.quickWorking(p, ['breath', 'poppet'].includes(kind) ? 4 : 3)) this.layHex(p, f);
    return true;
  }
  // ─── Blessings ─────────────────────────────────────────────────
  // Laid on the whole company for three exchanges, one at a time and each once a scene.
  // The Borrowed Coat: each blow deals 1 less Harm. The Quiet Hand: ignore 1 SB from each roll.
  blessed(p, name) { return !!p.bless && p.bless.until >= this.exchange && (!name || p.bless.name === name); }
  castBlessing(p, name) {
    if (!p.talents.has(name) || this.blessings.has(name) || this.up.some(q => this.blessed(q))) return false;
    this.blessings.add(name);
    const held = this.quickWorking(p, name === 'The Borrowed Coat' ? 4 : 3);
    this.say(` ${p.name} asks for ${name}: ${held ? 'it settles on everyone' : 'nothing comes'}.`);
    if (held) { this.count(name); for (const q of this.up) q.bless = { name, until: this.exchange + 2 }; }
    return true;
  }
  /** A witch who isn't a fighter: a blessing, a hex, the next blessing, then a snare every turn. */
  play_witch(p) {
    if (!this.standing.some(f => f.tl >= TOUGH)) { this.swing(p, this.target(p)); return; }
    const walking = this.o.approach && this.up.some(q => ['striker', 'rogue', 'protector'].includes(q.role) && !['heavy', 'bow'].includes(q.weapon) && !q.used.crossed);
    if ((walking && this.castBlessing(p, 'The Short Road')) || this.castBlessing(p, 'The Borrowed Coat') || (this.hexOf(p) && this.castHex(p)) || (this.poppet(p) && this.hamper(p)) || this.castBlessing(p, 'The Quiet Hand') || this.hamper(p)) return;
    this.swing(p, this.target(p));
  }
  poppet(p) { return this.standing.find(f => f.hex?.kind === 'poppet' && f.hex.by === p); }
  hamper(p) {
    const held = this.poppet(p);
    const f = held || by(this.standing.filter(z => (z.proneCost || 0) < 2 && !this.still(z)), z => z.attack.harm / z.attack.cost + z.tl / 10)[0];
    if (!f) return false;
    this.say(` ${p.name} works a snare under ${f.name}.`);
    if (this.quickWorking(p, 3)) {
      if ((f.proneCost || 0) < 2) { f.proneCost = 2; this.tireFoe(f, 1); }
      this.count('Hampered');
      if (held) { this.count('The Poppet'); this.damage(f, 2, { p, noArmor: true, magic: true }); }
    }
    return true;
  }

  gmSpends() {
    for (let i = 0; i < 12 && !this.over && this.sb > 0; i++) {
      const held = this.standing.find(f => this.still(f) && this.sb >= 3 + f.attack.cost);
      if (held) { this.pay(3); held.hex = { ...held.hex, broken: true }; this.count('Caught Breath broken'); this.say(`  GM: ${held.name} tears loose.`); }
      const captain = this.standing.find(f => f.drownedCaptain);
      const others = this.standing.filter(f => f !== captain && !f.charge && !this.still(f));
      if (captain && !this.still(captain) && this.captainSpends(captain)) continue;
      if (this.o.drilled && this.o.mounted && this.o.lane && this.up.some(p => this.atFar(p) && !p.hidden && !p.away)) {
        const rider = others.find(f => f.moves['Lance Charge'] && !f.proneCost && !f.charged);
        if (rider && this.sb < rider.moves['Lance Charge'].cost) return;
      }
      // A GM who saves holds everything back until the strongest foe's big spend is affordable.
      if (this.o.gm.save && this.o.signatures && this.exchange <= 4) {
        const star = by(others.filter(z => z.big && !this.bigs?.has(z.big.name) && !z.proneCost && this.bigReady(z, others)), z => z.tl)[0];
        if (star && this.bigAt !== this.exchange) { if (this.sb < star.big.cost) return; if (this.bigSpend([star])) continue; }
      }
      if (others.length && this.specialMove(others)) continue;
      if (!others.length || !this.ordinaryAttack(others)) return;
    }
  }

  captainSpends(v) {
    const { moves } = v;
    if (!this.clockPushed) {
      this.clockPushed = true;
      if (chance(this.o.gm.clockPush) && this.pay(1)) { this.tick('the GM pays 1 SB'); return true; }
    }
    const late = this.stage() >= 2;
    if (!v.acts && this.wrath && this.wrath.from < this.exchange) {
      const { on } = this.wrath;
      this.wrath = null;
      v.acts = 1;
      if (on.harm < 3) this.strike(v, on, moves["Drowned Captain's Wrath"].harm, 'looses the chain at');
      return true;
    }
    if (v.acts === 1 && late && v.followsUp) {
      const others = this.up.filter(p => p !== v.followsUp);
      if (others.length && this.pay(moves['Relentless Assault'].cost, v)) { v.acts = 2; this.strike(v, pick(others), moves['Relentless Assault'].harm || 2, 'follows up on'); return true; }
    }
    if (late && this.flooded && !this.boarded && this.pay(moves['Hands Over the Rail'].cost, v)) {
      this.boarded = true;
      this.addFoe('bandit', ' over the rail 1'); this.addFoe('bandit', ' over the rail 2');
      this.say('  GM: drowned hands come over the rail.');
      return true;
    }
    if (v.acts) return false;
    if (!this.wrath && chance(this.o.gm.wrath) && this.pay(moves["Drowned Captain's Wrath"].cost, v)) {
      v.acts = 1; this.wrath = { on: pick(this.up), from: this.exchange };
      this.say(`  GM: the chain draws taut toward ${this.wrath.on.name}.`);
      return true;
    }
    if (late && !this.flooded && this.pay(moves.Undertow.cost, v)) {
      v.acts = 1; this.flooded = true;
      this.say('  GM: Undertow. The deck floods.');
      if (!this.unweave(4)) this.together(p => { const r = this.answerArea(p); this.hurt(p, r === 'hit' ? 0 : r === 'partial' ? 1 : 3, { melee: false }); });
      return true;
    }
    if (chance(this.o.gm.control / 2) && this.control(v)) { v.acts = 1; return true; }
    const p = pick(this.up);
    const more = (v.proneCost || 0) + (p.away ? 1 + this.road(v) : 0);
    const hook = Math.max(1, (late ? 1 : moves['Crushing Hook'].cost) + more);
    if (this.pay(hook, v)) { v.acts = 1; v.proneCost = 0; v.followsUp = p; this.strike(v, p, moves['Crushing Hook'].harm, 'swings the Crushing Hook at'); return true; }
    if (this.pay(moves.Cutlass.cost + more, v)) { v.acts = 1; v.proneCost = 0; this.strike(v, p, moves.Cutlass.harm, 'cuts at'); return true; }
    return false;
  }

  // In the causeway scenario bow users start at Far. The riders and
  // foot soldiers share a budget, but only a charge reaches that lane.
  atFar(p) { return this.o.mounted && p.weapon === 'bow' && this.up.some(q => q.weapon !== 'bow'); }

  // A gate is a specific choke point, never a general tax on movement.
  holdLine(guard) {
    this.lineAt = this.exchange;
    this.lineGuard = guard;
    this.count('GM Hold the Line');
    this.say('  ' + guard.name + ' bars the gate with a spear.');
  }

  passGate(p) {
    const guard = this.standing.find(f => f.moves['Hold the Line'] && !f.proneCost);
    if (!guard || p.hidden) return true;
    if (this.lineAt !== this.exchange || this.lineGuard !== guard) {
      if (!this.pay(guard.moves['Hold the Line'].cost, guard)) return true;
      this.holdLine(guard);
    }
    const result = this.answer(p, this.athletics(p), guard);
    if (result === 'partial') this.tire(p, 1);
    if (result === 'miss') {
      // Stopped beside the guard. The Move is gone, the Action remains.
      this.say('  ' + p.name + ' is stopped beside ' + guard.name + '.');
      this.swing(p, guard);
      return false;
    }
    return true;
  }

  martialSpend(others) {
    const guard = others.find(f => f.moves['Raise the Alarm'] && !f.proneCost);
    if (guard && this.o.gate && this.lineAt !== this.exchange &&
        this.up.some(p => !p.hidden && !p.used.crossed && ['striker', 'rogue', 'protector'].includes(p.role) &&
          !['heavy', 'bow'].includes(p.weapon)) && this.pay(guard.moves['Hold the Line'].cost, guard)) {
      this.holdLine(guard);
      return true;
    }
    if (guard && this.o.gate && this.o.bell &&
        (this.alarm || 0) < 4 && this.up.length > others.length &&
        this.pay(guard.moves['Raise the Alarm'].cost, guard)) {
      this.alarm = (this.alarm || 0) + 1;
      this.count('GM Raise the Alarm');
      this.say('  ' + guard.name + ' rings the bell (' + this.alarm + '/4).');
      if (this.alarm === 4) {
        this.count('Reinforcements');
        this.addFoe('guard', ' A');
        this.addFoe('guard', ' B');
        this.say('  Two more guards arrive.');
      }
      return true;
    }
    const reach = this.up.filter(p => !p.hidden && !p.away);
    const rider = others.find(f => f.moves['Lance Charge'] && !f.proneCost && !f.charged);
    const far = reach.find(p => this.atFar(p));
    if (rider && far && this.o.mounted && this.o.lane && this.pay(rider.moves['Lance Charge'].cost, rider)) {
      rider.charge = { target: far, due: this.exchange + 1 };
      rider.charged = true; // only one approach from Far in this scenario
      this.count('GM Lance Charge');
      this.say('  ' + rider.name + ' lowers the lance toward ' + far.name + ' across the open lane.');
      return true;
    }
    const leader = others.find(f => f.moves['Dirty Fighting'] && !f.proneCost);
    const defender = reach.find(p => p.stance === 'defend' && !this.up.some(g => g.guarding === p));
    if (leader && defender && this.dirtyAt !== this.exchange &&
        this.pay(leader.moves['Dirty Fighting'].cost + leader.attack.cost, leader)) {
      this.dirtyAt = this.exchange;
      this.count('GM Dirty Fighting');
      this.say('  ' + leader.name + ' throws grit and follows with a sword cut.');
      this.strike(leader, defender, leader.attack.harm, 'attacks', { dirty: true });
      return true;
    }
    return false;
  }

  /** Named moves worth buying ahead of a plain attack. */
  specialMove(others) {
    if (this.o.signatures && this.bigSpend(others)) return true;
    if (this.o.drilled && this.martialSpend(others)) return true;
    const having = name => others.find(f => f.moves[name]);
    const once = (f, name) => { if (f[name]) return false; f[name] = this.exchange; return true; };
    for (const area of ['Tremor', 'Burst']) {
      const f = having(area);
      if (f && f.area !== this.exchange && chance(0.6) && this.pay(f.moves[area].cost, f)) {
        f.area = this.exchange;
        this.say(`  GM: ${f.name} uses ${area}.`);
        this.together(p => { const r = this.answerArea(p); if (area === 'Tremor') { if (r === 'miss') p.prone = true; } else this.hurt(p, r === 'hit' ? 0 : r === 'partial' ? 1 : 2, { melee: false }); });
        return true;
      }
    }
    const chanters = others.filter(f => f.moves['Ritual Chant']);
    if (chanters.length >= 3 && this.chanted !== this.exchange && this.pay(chanters[0].moves['Ritual Chant'].cost - (this.up.some(p => p.signed) ? 1 : 0), chanters[0])) {
      this.chanted = this.exchange;
      if (!this.unweave(3)) this.strike(chanters[0], this.up.find(p => p.signed) || pick(this.up), chanters[0].moves['Ritual Chant'].harm || 2, 'leads a chant that sears', { ignoreArmor: true });
      return true;
    }
    const pile = others.filter(f => f.moves['Pile On']);
    const isolated = this.o.drilled && exposed(this.up.filter(p => !this.up.some(q => q.guarding === p)));
    if (pile.length >= 2 && (!this.o.drilled || isolated) && chance(0.4) && this.pay(pile[0].moves['Pile On'].cost, pile[0])) { this.count('GM Pile On'); this.strike(pile[0], isolated || pick(this.up), pile[0].moves['Pile On'].harm || 2, 'and a friend pile on'); return true; }
    const chill = having('Grave Chill');
    if (chill && !chill['Grave Chill'] && chance(0.3) && this.pay(chill.moves['Grave Chill'].cost, chill)) { once(chill, 'Grave Chill'); this.dread(chill, 'Grave Chill'); return true; }
    const leader = having('Rally');
    const fallen = this.foes.find(f => f.moves['Pile On'] && (f.fled || (f.resilience > 0 && f.resilience < f.max)));
    if (leader && fallen && !leader.Rally && !this.broken && this.pay(leader.moves.Rally.cost, leader)) {
      once(leader, 'Rally'); fallen.resilience = Math.min(fallen.max, Math.max(0, fallen.resilience) + 2); fallen.fled = false;
      this.say(`  GM: Rally! ${fallen.name} is back at ${fallen.resilience}.`);
      return true;
    }
    const wraith = having('Fade');
    if (wraith && !wraith.Fade && wraith.struck === this.exchange && chance(0.3) && this.pay(wraith.moves.Fade.cost, wraith)) { once(wraith, 'Fade'); wraith.faded = true; this.say(`  GM: ${wraith.name} fades.`); return true; }
    return chance(this.o.gm.control) && this.control(pick(others));
  }

  /** The one thing each kind of foe is remembered for, once a scene. */
  bigSpend(others) {
    this.bigs ||= new Set();
    const f = others.find(z => z.big && !this.bigs.has(z.big.name) && !z.proneCost && this.sb >= z.big.cost && this.bigReady(z, others));
    if (!f || this.bigAt === this.exchange || !chance(this.o.gm.save ? 1 : this.o.gm.big)) return false;
    const { name, cost } = f.big;
    const free = this.up.filter(p => !p.captor && !(p.apart >= this.exchange));
    const p = pick(name === 'Carry One Off' ? free.filter(q => q.prone || q.harm) : free);
    if (!p || !this.pay(cost, f)) return false;
    this.bigs.add(name); this.bigAt = this.exchange;
    this.count(`Big: ${name}`);
    this.say(`  GM, big spend: ${f.name}, ${name}${['Open the Door', 'Make Off with It', 'Fill the Room'].includes(name) ? '' : `, on ${p.name}`}.`);
    const spirit = p.spirit + (p.skills.endurance || 0);
    const seize = (until, pool, partial) => {
      const r = this.answer(p, pool, f);
      this.say(`   ${p.name}: ${r}.`);
      if (r === 'partial') partial(); else if (r === 'miss') { p.apart = until; p.held = 0; return true; }
      return false;
    };
    switch (name) {
      case 'Make Off with It': this.loot = { filled: 0 }; break;
      case 'Shut the Gate': if (seize(Infinity, this.athletics(p), () => this.tire(p, 1))) p.gate = true; break;
      case 'Cut One Out': seize(this.exchange + 1, this.athletics(p), () => {}); break;
      case 'Drag Them Through': seize(this.exchange + 1, spirit, () => { p.held = 1; }); break;
      case 'Blade at the Throat': if (seize(Infinity, this.athletics(p), () => { p.held = 1; })) p.captor = f; break;
      case 'Carry One Off': if (seize(Infinity, this.athletics(p), () => { p.prone = true; })) p.captor = f; break;
      case 'Open the Door': {
        f.resilience = 0;
        this.together(q => { const r = this.answerArea(q, q.spirit + (q.skills.endurance || 0)); if (r === 'partial') this.tire(q, 1); if (r === 'miss') q.shaken = true; });
        this.addFoe('lesser-spirit');
        break;
      }
      case 'The Full Weight': {
        if (this.o.mounted) { this.together(q => { const r = this.answerArea(q); this.hurt(q, r === 'hit' ? 0 : r === 'partial' ? 1 : 3); if (r === 'miss' && q.harm < 3) q.prone = true; }); break; }
        const before = p.harm + p.fatigue;
        this.strike(f, p, 3, 'drives back');
        const next = pick(this.up.filter(q => q !== p));
        if (p.harm + p.fatigue !== before) for (const q of [p, next]) if (q && q.harm < 3 && this.answer(q, this.athletics(q), f) !== 'hit') q.prone = true;
        break;
      }
      case 'Everything Burns': this.together(q => { const r = this.answerArea(q); this.hurt(q, r === 'hit' ? 0 : r === 'partial' ? 1 : 2, { melee: false }); }); break;
      case 'Bring It Down': this.together(q => { if (chance(0.2)) { const r = this.answerArea(q); this.hurt(q, r === 'hit' ? 0 : r === 'partial' ? 1 : 3, { melee: false }); } else q.stuck = true; }); break; // most walk out in time and lose their footing
      default: break;
    }
    return true;
  }
  bigReady(f, others) {
    const kin = others.filter(z => z.id === f.id).length;
    if (f.big.name === 'Cut One Out') return kin >= 3 && this.up.length > 1;
    if (f.big.name === 'Carry One Off') return this.up.some(p => p.prone || p.harm);
    if (f.big.name === 'Make Off with It') return this.exchange > 1;
    if (f.big.name === 'Open the Door') return kin < 3 || f.resilience < f.max;
    return this.up.length > 1;
  }

  dread(f, name) {
    this.say(`  GM: ${f.name}, ${name}.`);
    this.together(p => { const r = this.answerArea(p, p.spirit + (p.skills.endurance || 0)); if (r === 'partial') this.tire(p, 1); if (r === 'miss') p.shaken = true; });
  }

  /** Buy a control move. The GM aims it where it hurts. */
  control(f) {
    const m = f.moves;
    const reach = this.up.filter(p => !p.away && !this.atFar(p) && !(this.o.drilled && (soldier(f) || f.cowardly || f.moves.Rally) && p.hidden));
    const options = [];
    const add = (name, targets, act) => { if (m[name] && this.sb >= m[name].cost && targets.length) options.push({ name, targets, act }); };
    const clumsy = by(reach.filter(p => !p.prone && this.armed(p) && this.athletics(p) <= 4), p => -this.athletics(p)).slice(0, 1);
    add('Shove', clumsy, p => this.applyControl(p, 'Shove', this.answer(p, this.athletics(p), f)));
    add('Disarm', by(reach.filter(p => this.armed(p) && !p.disarmed), p => (p.set ? 10 : 0) - this.weaponSkill(p)).slice(0, 1), p => this.applyControl(p, 'Disarm', this.answer(p, this.weaponSkill(p), f)));
    add('Terrifying Roar', this.up.slice(0, 1), () => this.dread(f, 'Terrifying Roar'));
    add('Rearing Charge', clumsy, p => { this.strike(f, p, m['Rearing Charge'].harm, 'rears and drops on'); if (p.harm < 3 && this.answer(p, this.athletics(p), f) !== 'hit') p.prone = true; });
    if (!f.challenged) add('Challenge', reach.filter(p => p.role === 'rogue' || p.weapon === 'unarmed' ||
      (this.o.drilled && p.role === 'striker' && p.weapon === 'medium')).slice(0, 1), p => {
      f.challenged = true;
      const answer = this.answer(p, p.spirit + (p.skills.endurance || 0), f, 4);
      if (answer === 'miss') p.challenged = f;
      else if (answer === 'partial') p.challengePenalty = f;
    });
    if (!options.length) return false;
    const ready = reach.find(p => p.set && !p.disarmed);
    const disarm = this.o.drilled && ready && options.find(o => o.name === 'Disarm');
    const { name, targets, act } = disarm || pick(options);
    const p = disarm ? ready : pick(targets);
    this.pay(m[name].cost, f);
    this.count(`GM ${name}`);
    this.say(`  GM: ${f.name} buys ${name}${name === 'Terrifying Roar' ? '' : ` on ${p.name}`}.`);
    act(p);
    return true;
  }

  ordinaryAttack(others) {
    const ready_ = others.filter(f => this.sb >= f.attack.cost);
    if (!ready_.length) return false;
    const best = by(ready_, f => f.attack.harm / f.attack.cost + rnd() * 0.01)[0];
    const f = chance(0.6) ? best : pick(ready_);
    const open = this.up.filter(p => p.bled);
    if (f.moves.Maul && open.length && chance(0.6) && this.pay(f.moves.Maul.cost, f)) { this.strike(f, pick(open), f.moves.Maul.harm, 'mauls'); return true; }
    const base = f.attack.cost + (f.proneCost || 0);
    // One called target per exchange. The unit must still afford the
    // printed attack, and it cannot see through hiding or bypass Protect.
    const drilled = this.o.drilled && soldier(f) && this.calledAt !== this.exchange &&
      others.some(g => g !== f && soldier(g));
    const called = drilled && exposed(this.up.filter(p => !this.atFar(p)));
    const visible = this.o.drilled && (soldier(f) || f.cowardly || f.moves.Rally) ? this.up.filter(q => !q.hidden && !this.atFar(q)) : this.up;
    if (!visible.length) return false;
    let p = called || pick(visible);
    const more = q => (q.away ? 1 + this.road(f) : 0) + Number(f.saluted === q); // out of reach, or an opponent she has saluted
    if (more(p) && this.sb < base + more(p)) { const near = visible.filter(q => !more(q)); if (!near.length) return false; p = pick(near); }
    if (!this.pay(base + more(p), f)) return false;
    if (f.saluted === p) f.saluted = null;
    if (called) {
      this.calledAt = this.exchange;
      this.count('Called target');
      this.say(`  The line calls out ${p.name}.`);
    }
    Object.assign(f, { proneCost: 0, faded: false, struck: this.exchange });
    p.away = false;
    this.strike(f, p, f.attack.harm, 'attacks');
    return true;
  }

  result() {
    const force = !this.standing.length && !this.gone;
    return {
      outcome: this.settled ? 'talked' : this.yielded ? 'yielded' : this.gone ? 'escaped' : force ? 'won' : !this.up.length ? 'wiped' : 'stalled',
      exchanges: this.exchange, falls: this.stats.falls, overflows: this.stats.overflows, out: this.party.filter(p => p.harm >= 3).length,
      harm: this.party.reduce((n, p) => n + p.harm, 0), spent: this.stats.spent, carry: Math.min(4, this.sb),
      damage: this.stats.damage, uses: this.stats.uses,
    };
  }
}

export const fight = (party, scenario, options) => new Fight(party, scenario, options).run();
