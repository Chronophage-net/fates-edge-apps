// A few days between a pavilion and a palace, from one hand of four cards: something somebody oughtn't to know,
// eight people who might be telling them, and a scroll with a mistake in it.
//
//   Spade    where the scroll is      Heart    whose secret it is
//   Club     what the palace is doing Diamond  what they leave with, for next time
//
// Rules used
//   Lethai-thora  the four card tables, the spy inside the library, and what copies are worth
//   Compass       the Club sizing the main timer, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - one of `house` people is telling the palace, and the GM knows which. The timer marks 1 every scene, whatever
//     anybody rolls. It's never less than `least`
//   - each scene somebody does one of four things. Nobody goes twice running. DV 3/4/5
//       watch    Wits + Insight, Wits + Stealth or Presence + Sway. On a Success they know, for one of
//                the house, whether it's them. On a Miss, 1 Interest
//       copy     Wits + Craft, Wits + Lore or Presence + Deception. They give out copies with a mistake in, a
//                different one each: up to `each` on a Success and 1 fewer on a Partial. Each is loose till it's called in.
//                On a Miss, 1 Interest. At the next audience they hear whether one of them has come back
//       call in  Wits + Stealth, Body + Athletics or Presence + Sway. 2 on a Success, and 1 on a Partial. On a
//                Miss, 1 Interest
//       soothe   Presence + Performance, Spirit + Lore or Spirit + Insight. 2 off Interest on a Success, 1 on a
//                Partial
//   - the Club returns at each third as an audience: Spirit + Endurance, Presence + Sway, Wits + Lore or Presence
//     + Performance, a different one of them each time, DV 4/5/5. It's `notice` Interest anyway, 1 more on
//     a Partial, and 2 more on a Miss
//   - the ending is DV 4 if they know who it is, and 5 if they don't. It's 1 Position worse for each 2 Interest.
//     If they've only one person left it could be, they know
//   - `well` is a good ending. `clean` is a good ending, knowing who it was, with nothing loose
//   - `plan` is `watch`, `copy`, which copies till they know and then calls them in, or `mix`, which copies first
//     and then watches. `leave` is copy without calling any of them in
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { plan: 'copy', least: 6, house: 8, each: 3, notice: 1, perSession: 5, log: null };
export const NAMES = {
  spade: ['behind the waterfall', 'in a locked room', 'by the well', 'in the ink-maker\'s cave', 'in the scriptorium', 'in the vault of stones', 'in the teahouse', 'under the bridge', 'in the shrine', 'behind the iron door', 'in the room with the cords', 'in the emperor\'s own library', 'somewhere you have to have forgotten'],
  heart: ['the keeper who writes on water', 'a binder with no shadow', 'the ink-maker', 'the Quiet Chancellor', 'a weaver of hair', 'a very young scribe', 'nobody, on a blank scroll', 'a blind monk', 'a guard with writing on his arms', 'somebody by the well', 'the man with the scale', 'the woman who dreams for the emperor', 'a voice in the shrine'],
  club: ['checking the salt-tax', 'looking for a stone', 'asking for a witness', 'having a small fire', 'drawing up a list', 'cutting something', 'listening very hard', 'changing the ink', 'waiting for the emperor to die', 'reading a name aloud', 'admiring a door', 'fetching the scale', 'digging at the shrine'],
  diamond: ['a sealed scroll', 'a warm stone', 'a cord', 'a jar of ink', 'a brass token', 'a lamp', 'a jade seal', 'a list of names', 'a grinding stone', 'a vial', 'a key they can\'t see', 'a nightmare, written down', 'a piece of green glass'],
};
export const HOUSE = ['the apprentice who hums', 'the binder', 'the old man who brings the rice', 'the keeper\'s best friend', 'the ink-maker\'s nephew', 'a guest, since the spring', 'the one who does the lamps', 'the keeper'];
const MISTAKES = ['a wrong year', 'a cousin who never lived', 'a horse instead of a house', 'the river running north', 'one stroke too many', 'a very good line of verse', 'the wrong flower', 'two brothers, the other way round'];
export const DO = {
  watch: [['wits', 'insight'], ['wits', 'stealth'], ['presence', 'sway']],
  copy: [['wits', 'craft'], ['wits', 'lore'], ['presence', 'deception']],
  call: [['wits', 'stealth'], ['body', 'athletics'], ['presence', 'sway']],
  soothe: [['presence', 'performance'], ['spirit', 'lore'], ['spirit', 'insight']],
};
const STAND = [['spirit', 'endurance'], ['presence', 'sway'], ['wits', 'lore'], ['presence', 'performance']];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function palace(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], kind = kindOf(hand);
  const people = muster(party), need = Math.max(o.least, size(hand.club)), spy = Math.floor(rnd() * o.house), left = new Set(HOUSE.slice(0, o.house).map((_, i) => [rnd(), i]).sort((a, b) => a[0] - b[0]).map(x => x[1]));
  const t = { need, scenes: 0, interest: 0, made: 0, loose: 0, knew: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, stood = new Set(); let out = [], blunder = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p });
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const known = () => left.size === 1, state = m => `${m}/${need}. Could be: ${left.size}. Loose: ${t.loose}. Interest: ${t.interest}.`;
  const learn = x => { if (x === spy) { left.clear(); left.add(x); return `It's ${HOUSE[x]}.`; } left.delete(x); return `It isn't ${HOUSE[x]}.`; };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Quotation. The scroll's ${the('spade')}. It's about ${the('heart')}. The palace is ${the('club')}, and yesterday somebody there quoted a line of it.`);
  let stage = 1, last = null;
  for (let m = 1; m <= need; m++) {
    t.scenes++; const toCome = Math.ceil(stage * need / 3) > m - 1 && stage <= 3, waiting = out.length > 0;
    let act = 'watch';
    if (t.interest >= 5) act = 'soothe';
    else if (known()) act = t.loose && o.plan !== 'leave' ? 'call' : 'soothe';
    else if (o.plan === 'watch') act = 'watch';
    else if (t.interest >= 4 && need - m < 2) act = 'soothe';
    else if (t.loose && o.plan !== 'leave' && need - m < Math.ceil(t.loose / 1.6)) act = 'call';
    else if (waiting) act = o.plan === 'mix' ? 'watch' : t.loose > out.length && o.plan !== 'leave' ? 'call' : 'watch';
    else act = o.plan === 'mix' && t.made >= 2 ? 'watch' : toCome ? 'copy' : 'watch';
    const [p, w] = best(people.filter(q => q !== last), DO[act]), r = test(p, w, 2 + stage); last = p; const i = people.indexOf(p); tries[i]++; ways[act] = (ways[act] || 0) + 1; if (r !== 'miss') share[i]++;
    let what = '';
    if (act === 'watch') { const free = [...left].filter(x => !out.includes(x)), x = (free.length ? free : [...left])[0]; if (r === 'hit') what = learn(x); if (r === 'miss') t.interest++; what = `watches ${HOUSE[x]}: ${r}. ${what}`; }
    else if (act === 'copy') {
      const k = r === 'hit' ? o.each : r === 'partial' ? o.each - 1 : 0, to = [...left].slice(0, k); out = to; t.made += to.length; t.loose += to.length; if (r === 'miss') t.interest++;
      what = `makes a copy with a mistake in it: ${r}. ${to.map(x => `${HOUSE[x][0].toUpperCase() + HOUSE[x].slice(1)} gets ${MISTAKES[blunder++ % 8]}.`).join(' ')}`;
    } else if (act === 'call') { t.loose = Math.max(0, t.loose - (r === 'hit' ? 2 : r === 'partial' ? 1 : 0)); if (r === 'miss') t.interest++; what = `goes and gets one back: ${r}.`; }
    else { t.interest = Math.max(0, t.interest - (r === 'hit' ? 2 : r === 'partial' ? 1 : 0)); what = `pays a call, and talks about chrysanthemums: ${r}.`; }
    say(`  ${p.name} ${what} ${state(m)}`);
    while (stage <= 3 && m >= stage * need / 3) {
      t.scenes++; const [q, v] = best(people.filter(x => !stood.has(x)), STAND), z = test(q, v, Math.min(5, 3 + stage)); stood.add(q); t.interest += o.notice; t.interest += z === 'miss' ? 2 : z === 'partial' ? 1 : 0;
      let back = ''; if (out.length) { if (out.includes(spy)) back = ` And somebody says a line of it, with the mistake in. ${learn(spy)}`; else { out.forEach(x => left.delete(x)); back = ' Nobody quotes anything.'; } out = []; }
      say(`  ♣ An audience. The palace is ${the('club')}. ${q.name} kneels: ${z}.${back} ${state(m)}`); stage++;
    }
  }
  t.knew = Number(known()); t.scenes++; say(`What Goes Out by the Gate. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${state(need)}`);
  const [p, w] = best(people, kind === 'spade' ? DO.call : kind === 'heart' ? DO.watch : kind === 'club' ? STAND : DO.copy);
  const r = test(p, w, t.knew ? 4 : 5, -Math.floor(t.interest / 2)), ok = r !== 'miss'; t.well = Number(ok); t.clean = Number(ok && t.knew && !t.loose);
  say(`  ${p.name} finishes it: ${r}. ${!ok ? 'The palace has it by evening, and it\'s very sorry for your loss.' : !t.knew ? 'It\'s safe tonight. Somebody at breakfast is still telling them.' : t.loose ? `It's safe. There ${t.loose === 1 ? 'is a copy' : `are ${t.loose} copies`} out there with a mistake in, and one day somebody will believe it.` : 'It\'s safe, and there\'s only one of it, and they know who to tell things to.'}`);
  say(`  They have ${the('diamond')}. That's the next one.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function palaces(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(palace(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
