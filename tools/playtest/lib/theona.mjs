// A Theonan wake from one hand of four cards: somebody is dead, three nights with him in the house,
// and the burying.
//
//   Spade    where he was found, and where he'll lie    Heart    who he was to them
//   Club     what's outside                             Diamond  what they come away with, for next time
//
// Rules used
//   Theona     the four card tables, the three faiths, the Silent Count, and Green Host Rising, played
//              as a count of eight
//   Compass    the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - three candles stand by him: the Flame's, the Well's and the Gray one. Each is burning, low or out
//   - by day scenes are taken in turn, each character's own best way. A Success or a Partial marks 1. A
//     Miss and 2 Story Beats mark the Count
//   - `hush`: anybody can spend a scene on the old courtesies instead, bread to the bog or a ribbon at
//     the well: Spirit + Lore, Spirit + Insight, Presence + Performance or Wits + Craft at the day's
//     DV, and its beats don't count. A Success takes 2 off the Count, a Partial 1. A Miss marks it.
//     Here they do it at 4 or more, with 5 dice or better, and never twice running
//   - each night one of the three faiths comes to the door and says he's theirs, and by then the party
//     knows one true thing about how they failed him. A different one of the party answers each time
//   - `answer`: 'room' makes room for them, on their own terms, at DV 4/5/5. The Flame: Presence +
//     Sway, Wits + Lore or Presence + Performance. The Well: Spirit + Lore, Wits + Craft or Wits +
//     Insight. The Gray: Spirit + Insight, Presence + Performance or Spirit + Endurance. A Success, and
//     their candle burns up. A Partial, and somebody else's burns down. A Miss, and theirs does and
//     somebody else's does, and it marks the Count. 'night' gives them the night: no roll, theirs burns
//     up and both the others burn down. 'say' says the true thing out loud: no roll, they go home,
//     their candle burns down and the Count is marked twice
//   - a true thing left unsaid marks the Count, and is carried by one of them, a different one each time. At the grave they
//     hold it: Spirit + Endurance, Spirit + Insight or Presence + Deception at DV 3. A Partial
//     holds. On a Miss it comes out, and that faith's candle burns down
//   - after the second night a neighbor in borrowed boots says that isn't him, and they can have him
//     back. `back`: taken, he walks in at the door in the morning, and there's nothing to bury
//   - `clean` is at least two burning and none out, a count under eight, nothing slipped, and it's him
//   - the burying is DV 4, 1 Position better with all three burning, 1 worse for each one that's out,
//     and 1 worse at a count of eight
import { parallelJobs } from './cover.mjs';
import { roll, seed, rnd, missed } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { answer: 'read', hush: true, back: false, beats: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the tide-stairs', "the saint's well", 'the fog-wick tower', 'the black bog causeway', 'the cliff ringfort', 'the barrow field', 'the sea-cave harp', 'the uncounted bridge', 'the ogham grove', 'the coracle harbor', 'the moot hill', 'the high hall', 'the lookout cliff'],
  heart: ['a peat-cutter', 'a well-keeper', 'a kelp-netter', 'a harp-satirist', 'a wick-warden', 'a taboo-witness', 'an island abbot', 'a green neighbor', 'a coracle-captain', 'a peacemaker', 'Matron Eithne', 'King Conall', 'the Lady Beneath'],
  club: ['ground-mist', 'bog-lights', 'a word nobody will say', 'salt-rot', 'two processions', 'a wave they stop counting at', 'a ringfort waking', 'something that can\'t be counted', 'kelp on the harbor stairs', 'a bride-theft', 'an exile with papers', 'hooves', 'the great fog'],
  diamond: ['a well-blessing', 'a moot token', 'a harbor-green', 'a hawthorn pass', 'a bell-right', 'a coracle share', 'an ogham ruling', 'an unnumbered right', 'a salt-cure license', 'a bride-charter', 'a private moot', 'a whale-escort', 'a green favor'],
};
export const DAY = { doors: ['presence', 'sway'], tell: ['presence', 'performance'], fib: ['presence', 'deception'], kitchen: ['wits', 'insight'], book: ['wits', 'lore'], hands: ['wits', 'craft'], quiet: ['wits', 'stealth'], shore: ['wits', 'ranged'], mind: ['wits', 'arcana'], sit: ['spirit', 'insight'], well: ['spirit', 'lore'], vigil: ['spirit', 'endurance'], dig: ['body', 'endurance'], climb: ['body', 'athletics'], stand: ['body', 'melee'] };
const TOLD = { doors: 'goes to every door with the news, and stays for tea', tell: 'tells the one about him and the bull', fib: 'says he spoke well of them', kitchen: 'notices who is washing cups that are clean', book: "reads the parish book, and the page that isn't in it", hands: 'washes him, and sees his hands', quiet: 'walks where he walked, and is not seen', shore: "brings in enough for the house", mind: 'minds the lamps', sit: 'sits with his mother, and says nothing', well: 'counts the ribbons, as far as you count them', vigil: 'stays up with him', dig: 'starts the digging', climb: 'goes down for his boat', stand: 'stands in the lane until two brothers go home' };
const NEEDS = { mind: 'Spellcraft' };
export const TERMS = { flame: [['presence', 'sway'], ['wits', 'lore'], ['presence', 'performance']], well: [['spirit', 'lore'], ['wits', 'craft'], ['wits', 'insight']], gray: [['spirit', 'insight'], ['presence', 'performance'], ['spirit', 'endurance']] };
const WHO = { flame: 'The Abbess\'s people', well: 'The women from the well', gray: 'A man with a gray lantern' }, HOLD = [['spirit', 'endurance'], ['spirit', 'insight'], ['presence', 'deception']];
const TRUE = { flame: 'he asked them to bury his child, and they asked what it was baptized', well: 'he came to the well the night he died, and they sent him home', gray: 'he told them what he was going to do, and they kept it, because they keep things' };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function wake(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), candle = { flame: 2, well: 2, gray: 2 }, order = ['flame', 'well', 'gray'];
  for (let i = 2; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const t = { need, scenes: 0, done: 0, count: 0, host: 0, hushed: 0, room: 0, night: 0, said: 0, held: 0, slipped: 0, back: 0, out: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, spoke = new Set(), carried = [];
  const HUSH = [['spirit', 'lore'], ['spirit', 'insight'], ['presence', 'performance'], ['wits', 'craft']]; let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const cover = parallelJobs('theona', people, t, o, say, () => sb, beats => { sb += beats; });
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const NAME = { flame: "The Flame's candle", well: "The Well's candle", gray: 'The gray candle' }, HOW = ['is out', 'burns low', 'burns up'];
  const burn = (f, k) => { const was = candle[f]; candle[f] = Math.max(0, Math.min(2, was + k)); if (candle[f] !== was) say(`    ${NAME[f]} ${HOW[candle[f]]}.`); };
  const mark = k => { for (let j = 0; j < k && !t.host; j++) { t.count++; if (t.count >= 8) t.host = 1; } say(`    ${['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'][t.count]}.${t.host ? ' Nobody says anything. There are hooves on the strand.' : ''}`); };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; if (!t.host) mark(1); } };
  const other = f => Object.keys(candle).filter(x => x !== f).sort((a, b) => candle[b] - candle[a])[0];

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The House. They found him at ${the('spade')}. ${cap('heart')} has the best chair. Three candles by him, all burning. Outside it's ${the('club')}.`);
  let stage = 1, go = 0, quiet = false;
  while (stage <= 3 && go < 90) {
    const i = go++ % people.length, p = people[i], dv = 2 + stage; t.scenes++;
    const h = best([p], HUSH);
    if (o.hush && !quiet && !t.host && t.count >= 4 && pool(...h) >= 5) {
      const keep = sb, r = test(p, h[1], dv); sb = keep; quiet = true; t.hushed++; say(`  ${p.name} leaves bread out, and doesn't say what for: ${r}.`);
      if (r === 'miss') mark(1); else { t.count = Math.max(0, t.count - (r === 'hit' ? 2 : 1)); say(`    ${['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'][t.count]}.`); } continue;
    }
    quiet = false;
    const [k, w] = Object.entries(DAY).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0], r = test(p, w, dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${t.done}/${need}.`); if (missed(r)) mark(1); spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; const f = order[stage - 1], d = Math.min(5, 3 + stage), left = people.filter(q => !spoke.has(q));
      // the best answer tonight, with the other nights in mind
      const plan = (i2, used) => (i2 > 2 ? 0 : Math.max(...people.filter(q => !used.includes(q)).map(q => pool(...best([q], TERMS[order[i2]])) + plan(i2 + 1, [...used, q])), -9));
      const q = left.map(z => [z, pool(...best([z], TERMS[f])) + (left.length > 1 ? plan(stage, [...spoke, z]) : 0)]).sort((a, b) => b[1] - a[1])[0][0], v = best([q], TERMS[f])[1]; spoke.add(q);
      say(`  ♣ ${['First', 'Second', 'Third'][stage - 1]} night. ${WHO[f]}: he's ours. And you know that ${TRUE[f]}.`);
      const how = o.answer !== 'read' ? o.answer : pool(q, v) >= d ? 'room' : t.count <= 3 && candle[f] === 2 ? 'say' : 'room';
      if (how === 'say') { t.said++; say(`    ${q.name} says so. Out loud, in front of everybody. They go home.`); burn(f, -1); mark(2); }
      else {
        if (how === 'night') { t.night++; say(`    ${q.name} gives them the night.`); burn(f, 1); for (const x of Object.keys(candle)) if (x !== f) burn(x, -1); }
        else { t.room++; const r2 = test(q, v, d, cover(stage, q)); say(`    ${q.name} makes room for them: ${r2}.`); if (r2 === 'hit') burn(f, 1); else if (r2 === 'partial') {
          if (!cover.use(stage, 'A mourner shields the other candle')) burn(other(f), -1);
        } else { burn(f, -1); burn(other(f), -1); mark(1); } }
        const free = people.filter(z => !carried.some(c => c.p === z)), c = best(free, HOLD); carried.push({ p: c[0], w: c[1], f }); say(`    ${c[0].name} knows, and says nothing.`); mark(1);
      }
      spill(); rest(people);
      if (stage === 2) { t.scenes++; if (o.back) t.back = 1; say(`  There's a neighbor at the door in borrowed boots. That's not him, he says, very politely. We have him. Would you like him back? ${o.back ? 'You would.' : 'You close the door, and put the bolt over, and nobody looks at the bed.'}`); }
      stage++;
    }
  }
  for (const c of carried) { const r = test(c.p, c.w, 3); if (r === 'miss') { t.slipped++; say(`  At the grave it comes out of ${c.p.name} before they can stop it.`); burn(c.f, -1); } else { t.held++; say(`  ${c.p.name} holds it: ${r}.`); } }
  spill();
  t.scenes++; const out = Object.values(candle).filter(x => !x).length, all = Object.values(candle).every(x => x === 2), position = (all ? 1 : 0) - out - t.host; t.out = out;
  say(`The Burying. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${3 - out} candles.`);
  const talker = best(people, [DAY.doors])[0], others = people.filter(p => p !== talker);
  const [p, w] = kind === 'spade' ? best(people, [DAY.dig, DAY.well, DAY.hands]) : kind === 'heart' ? best(others, [DAY.sit, DAY.kitchen, ['presence', 'insight']]) : kind === 'club' ? best(people, [DAY.stand, DAY.vigil, DAY.dig]) : best(people, [DAY.doors, DAY.tell, DAY.book]);
  const r = test(p, w, 4, position), ok = r !== 'miss'; say(`  ${p.name}: ${r}.`);
  t.well = Number(ok); t.clean = Number(ok && Object.values(candle).filter(x => x < 2).length <= 1 && !out && !t.host && !t.back && !t.slipped);
  say(`  ${{ spade: ['The ground takes him, and it closes, and in the spring it is as green as the rest.', 'The ground takes him. Somebody puts a stone on it, and then another.'], heart: [`${cap('heart')} says his name, and nobody looks at the window.`, `${cap('heart')} says his name, and somebody outside says it too.`], club: ['The hooves go by. They were never coming here.', 'The hooves go by, and there is one more of them than there was.'], diamond: ['They sing three things at once, and it turns out they go together.', 'They sing three things, one after another, and go home by different roads.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next story.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function wakes(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(wake(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
