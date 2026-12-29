// An evening at a table in Aelinnel, from one hand of four cards: an invitation that doesn't say to what, and
// three rules that nobody's going to tell you.
//
//   Spade    where the table is     Heart    who's at it, and has what you came for
//   Club     what the evening does  Diamond  what they leave with, for next time
//
// Rules used
//   Aelinnel  the four card tables, and courtesies nobody explains
//   Compass   the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - everybody has 3 quiet. It's what they've got before it's too loud. At 0 they can't lead, or ask
//   - each third of the evening has a rule of its own, and nobody says what it is. They can find out:
//       ask    they say they don't understand, and what's the rule? They're told. It's 1 thorn, and 1 quiet for
//              whoever asked. It's been said aloud now, so it holds for everybody
//       watch  Wits + Insight, Wits + Lore or Wits + Craft, at the DV of the third. On a Success they know. On a
//              Partial they know, and there's 1 thorn. On a Miss there's 1 thorn. It hasn't been said aloud
//   - then they get on with the evening, and nobody leads again until everybody who can has. DV 3/4/5
//       own    the thing they know too much about: Wits + Lore, Wits + Craft, Spirit + Lore or Presence +
//              Performance. If they know the rule, and have `deep` or more in the skill, a Success gives them 1
//              quiet back, and their Story Beats don't count. If they don't know the rule, it's 1 DV harder, it
//              gives nothing back, and a Partial is 1 thorn
//       copy   they do what everybody else does: Presence + Performance, Presence + Sway, Presence + Deception or
//              Wits + Insight. It doesn't matter what the rule is. It costs 1 quiet
//     A Success or a Partial marks 1. A Miss is 1 thorn. Otherwise every `beats` Story Beats cost whoever's
//     leading 1 quiet
//   - anybody can go and sit on the stairs. It's a scene, and 1 thorn, and they get all their quiet back
//   - the Club returns at each third: Spirit + Endurance, Body + Athletics or Wits + Insight, a different one of
//     them each time, DV 4/5/5. On a Success 1 thorn comes off. On a Partial they lose 1 quiet. On a Miss
//     everybody does
//   - at 6 thorns they're invited to stay, and have to run for it. That's a bad ending
//   - the ending is DV 4, or DV 5 with `per` thorns or more. If any rule was said aloud, they can point out, `use`
//     times, that it's just been broken: a Miss becomes a Partial, or a Partial a Success. On a Partial everybody
//     loses 1 quiet
//   - `well` is a good ending. `clean` is a good ending with nobody out of quiet
//   - `plan` is how they find out: `ask`, `watch`, or `mix`, which asks first and then watches. `copy` never finds
//     out, and does what everybody else does. `blunder` never finds out, and does as it likes
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { plan: 'mix', quiet: 3, beats: 1, per: 2, use: 1, thorns: 6, deep: 3, perSession: 5, log: null };
export const NAMES = {
  spade: ['the tide-rift steps', 'the moonwell', 'the dolmen stair', 'the charcoal coppice', 'the organ cliffs', 'the Stag Road', 'the quartz spring', 'the elf-causey', 'the root gallery', 'the barrow gallery', 'the Thorn Court', 'the Hall of Aelinnel', 'the Green Gate'],
  heart: ['a goat-herd', 'a charcoal-burner', 'a hedge-witch', 'a stone-singer', 'a forester-warden', 'a reed-net fisher', 'an oath-carver', 'the way-keeper', 'a green-market broker', 'the Green Knight', 'the Lady of Thorns', 'the Stone Prince', 'the Huntsman'],
  club: ['a fog', 'the wrong nails', 'a root-slide', 'the wrong tide', 'a word that catches', 'the market\'s price', 'a stone-wight, complaining', 'a lost day', 'thorn blight', 'a stag horn', 'a tithe', 'banners that were trees yesterday', 'the Gate, yawning'],
  diamond: ['a hazel token', 'a salt license', 'a carving-right', 'a guest-bough', 'a quarry allotment', 'a voucher for one truth', 'an oath-bead', 'a tide-path key', 'a leaf', 'an escort', 'an audience', 'a pebble', 'a silver bell'],
};
export const RULES = ['nobody says thank you, because it sounds as if they\'re leaving', 'if you like a thing, you praise the thing next to it', 'nobody answers till they\'ve been asked twice', 'when you\'re told to make yourself at home, you don\'t', 'the best chair\'s for somebody who isn\'t coming', 'when you\'re asked how you are, there\'s one answer', 'nobody mentions the weather indoors'];
const OWN = { facts: ['wits', 'lore'], mends: ['wits', 'craft'], moths: ['spirit', 'lore'], sings: ['presence', 'performance'] };
const COPY = { acts: ['presence', 'performance'], charms: ['presence', 'sway'], lies: ['presence', 'deception'], mirrors: ['wits', 'insight'] };
const WATCH = [['wits', 'insight'], ['wits', 'lore'], ['wits', 'craft']];
const STAND = [['spirit', 'endurance'], ['body', 'athletics'], ['wits', 'insight']];
const TOLD = { facts: 'explains it properly, from the beginning', mends: 'has the clock apart, and it needed it', moths: 'has noticed what\'s living in the curtains', sings: 'does the one song, all of it', acts: 'laughs when they laugh', charms: 'says how lovely, twice', lies: 'has been before, of course', mirrors: 'holds the cup the way they\'re all holding it' };
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function evening(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), rules = RULES.map((r, i) => [rnd(), i]).sort((a, b) => a[0] - b[0]).map(x => RULES[x[1]]);
  const t = { need, scenes: 0, done: 0, thorns: 0, said: 0, known: 0, copied: 0, stairs: 0, empty: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, stood = new Set(), led = new Set(), quiet = people.map(() => o.quiet);
  let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - Math.min(2, p.harm);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const lose = i => { quiet[i] = Math.max(0, quiet[i] - 1); }, gain = i => { quiet[i] = Math.min(o.quiet, quiet[i] + 1); };
  const thorn = () => { t.thorns++; }, state = () => `${Math.min(t.done, need)}/${need}. Thorns: ${t.thorns}. Quiet: ${quiet.join(' ')}.`;
  const spill = i => { while (sb >= o.beats) { sb -= o.beats; lose(i); say(`    It gets louder. ${state()}`); } };
  const fit = () => people.filter((p, i) => quiet[i] > 0);

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Invitation. The table's laid at ${the('spade')}, and ${the('heart')} is pouring. Nobody's said what it's for. There's ${the('club')} as well.`);
  let stage = 1, known = false, tried = 0;
  while (t.done < need && t.thorns < o.thorns && t.scenes < 90) {
    const out = quiet.findIndex(q => q === 0);
    if (out >= 0 && (t.thorns < o.thorns - 2 || !fit().length)) { t.scenes++; t.stairs++; thorn(); quiet[out] = o.quiet; say(`  ${people[out].name} goes and sits on the stairs for a bit. ${state()}`); continue; }
    if (!known && tried < 2 && !['copy', 'blunder'].includes(o.plan) && fit().length) {
      const how = o.plan === 'mix' ? (stage === 2 || tried ? 'watch' : t.thorns < 3 ? 'ask' : 'watch') : o.plan; t.scenes++; tried++;
      if (how === 'ask') {
        const i = quiet.indexOf(Math.max(...quiet)); lose(i); thorn(); known = true; t.said++;
        say(`  "I don't understand," says ${people[i].name}. "What's the rule?" There's a silence. It's that ${rules[stage - 1]}. ${state()}`);
      } else {
        const [p, w] = best(fit(), WATCH), r = test(p, w, 2 + stage); if (r !== 'miss') known = true; if (r !== 'hit') thorn();
        say(`  ${p.name} watches the cups go round: ${r}. ${known ? `It's that ${rules[stage - 1]}` : 'It isn\'t that'}. ${state()}`); spill(people.indexOf(p));
      }
      if (known) t.known++; continue;
    }
    t.scenes++; const dv = 2 + stage, opts = []; if (fit().every(p => led.has(p))) led.clear();
    people.forEach((p, i) => {
      if (quiet[i] === 0 || led.has(p)) return;
      for (const [k, w] of Object.entries(OWN)) opts.push([pool(p, w) - (known ? 0 : 3) + (3 - quiet[i]) / 2 + rnd() / 9, i, k, w, 'own']);
      if (o.plan !== 'blunder' && !(o.plan !== 'copy' && known && quiet[i] < 3)) for (const [k, w] of Object.entries(COPY)) opts.push([pool(p, w) - (o.plan === 'copy' ? -9 : 1) + quiet[i] / 2 + rnd() / 9, i, k, w, 'copy']);
    });
    const [, i, k, w, how] = opts.sort((a, b) => b[0] - a[0])[0], p = people[i]; led.add(p); tries[i]++; ways[k] = (ways[k] || 0) + 1;
    const was = sb, r = test(p, w, how === 'own' && !known ? Math.min(5, dv + 1) : dv); const deep = (p.skills[w[1]] || 0) >= o.deep; if (how === 'own' && known && deep) sb = was;
    if (how === 'copy') { lose(i); t.copied++; } else if (r === 'hit' && known && deep) gain(i);
    if (r !== 'miss') { t.done++; share[i]++; } if (r === 'miss' || (r === 'partial' && how === 'own' && !known)) thorn();
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${state()}`); spill(i);
    while (stage <= 3 && t.done >= stage * need / 3 && t.thorns < o.thorns) {
      t.scenes++; const [q, v] = best(people.filter(x => !stood.has(x)), STAND), z = test(q, v, Math.min(5, 3 + stage)), j = people.indexOf(q); stood.add(q);
      if (z === 'hit') t.thorns = Math.max(0, t.thorns - 1); else if (z === 'partial') lose(j); else people.forEach((x, m) => lose(m));
      say(`  ♣ ${cap('club')}. ${q.name} sees to it: ${z}. ${state()}`); spill(j); rest(people); stage++; known = false; tried = 0;
    }
  }
  t.scenes++;
  if (t.thorns >= o.thorns) say(`They're invited to stay. Everybody's very kind about it, and the door's a hedge. They run. ${state()}`);
  else {
    say(`The Last Cup. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${state()}`);
    const able = fit().length ? fit() : people, [p, w] = best(able, kind === 'spade' ? [OWN.mends, OWN.facts] : kind === 'heart' ? [COPY.mirrors, COPY.charms, ['spirit', 'insight']] : kind === 'club' ? STAND : [OWN.facts, OWN.sings, OWN.mends]);
    let r = test(p, w, Math.min(5, 4 + Math.floor(t.thorns / o.per))); const first = r; let used = 0;
    while (r !== 'hit' && used < Math.min(o.use, t.said)) { used++; r = r === 'miss' ? 'partial' : 'hit'; }
    const ok = r !== 'miss'; if (r === 'partial') people.forEach((x, i) => lose(i)); t.well = Number(ok); t.empty = quiet.filter(q => q === 0).length; t.clean = Number(ok && !t.empty);
    say(`  ${p.name} finishes it: ${first}.${used ? ` But that was the rule, and they've just broken it, and it was said aloud: ${r}.` : ''} ${ok ? (t.empty ? 'They\'ve got what they came for. Somebody can\'t stop being polite.' : 'They\'ve got what they came for, and they go home as themselves.') : 'It was a lovely evening. They haven\'t got it.'}`);
    say(`  You have ${the('diamond')}. That's the next one.`);
  }
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function evenings(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(evening(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
