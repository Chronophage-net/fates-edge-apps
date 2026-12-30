// One night in Midh-Akhaz, from one hand of four cards: a thing to be stolen, four people who'll all pay for
// it, and only one of it.
//
//   Spade    where it is            Heart    who's got it, and won't like this
//   Club     what else is going on  Diamond  what they know at the end, for next time
//
// Rules used
//   Midh-Akhaz  the four card tables, and four powers that don't get on
//   Compass     the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - four people want it: the Khatun, the Bronze Court, the Dust Market and the Serpent Pit. They can take
//     money from as many as they like, and have to take somebody's. `purses` is how many. Each comes with a
//     favor, good once, on the job: a Miss becomes a Partial, or a Partial a Success. They use one on any Miss,
//     and on a Partial when it's loud, or in the last third
//   - there are three ways to do anything. The wall (Body + Athletics, Wits + Stealth or Wits + Craft), the sword
//     (Body + Melee, Presence + Performance or Presence + Sway) and the smile (Presence + Deception, Presence
//     + Sway or Wits + Insight). They choose, but can't use a way again until they've used the other two, and
//     nobody leads twice running. DV 3/4/5
//   - a Success marks 1. A Partial marks 1, and the noise goes up 1. A Miss only makes noise. So do `beats` Story
//     Beats. At `up` noise the whole place is awake, and it's 1 DV harder, to 5, until it isn't
//   - the Club returns at each third: Body + Melee, Body + Athletics, Wits + Stealth or Spirit + Endurance, a
//     different one of them each time, at DV 4/5/5, and 1 Position worse for each 3 noise. On a Success the noise
//     halves. On a Partial there's 1 Harm. On a Miss there's 1 Harm and 1 more noise. Then each purse after the
//     first has sent somebody else in as well: 1 noise
//   - then there's the way out. Everybody who paid and isn't getting it has somebody waiting in the street: Body +
//     Melee, Body + Athletics or Presence + Deception, a different one of them each time, at DV `street`, and 1
//     more for each purse after the first, and 1 Position worse for each 3 noise. On a Partial that purse goes
//     back. On a Miss it and another do, and there's 1 Harm
//   - the ending is DV 4, and 1 Position worse for each 3 noise
//   - `clean` is a good ending with all their purses. `kept` is how many purses they still have, if they got away
//     with it. `well` is a good ending
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { purses: 2, beats: 2, up: 5, street: 2, perSession: 5, log: null };
export const NAMES = {
  spade: ['the bazaar', 'the Bronze Court', 'the oasis well', 'the rangers\' camp', 'the inner ring of wagons', 'a cairn on a hill', 'the Dust Market', 'the Silver Stall', 'the dueling ground', 'a felt mansion', 'the Khatun\'s tent', 'the tunnels', 'the Iron Well'],
  heart: ['an apprentice with a head full of routes', 'an arms-master with one ear', 'a clerk who doesn\'t smile', 'a factor with two sets of weights', 'a ranger', 'a scout who talks with her knuckles', 'an emissary', 'a Sky-Speaker\'s shadow', 'a woman with nine knots', 'the auctioneer', 'the Khatun', 'a priest with ash on his forehead', 'the keeper of the well'],
  club: ['a dry well', 'a feud', 'locusts', 'hollow silver', 'a grass fire', 'sick horses', 'an old woman dying', 'a patrol, just visiting', 'a red wind', 'a man with a game board', 'a strike', 'a duel', 'a voice from the clouds'],
  diamond: ['a branded stick', 'a warm bead', 'a pebble', 'a ranger\'s nod', 'a strip of leather', 'a stamp with a bear on it', 'a whistle', 'a burnt bone', 'a brass hoof', 'a burned mark', 'a share', 'a braid', 'a bronze seal'],
};
export const PAYERS = ['the Khatun', 'the Bronze Court', 'the Dust Market', 'the Serpent Pit'];
const FAVOR = ['The Khatun\'s horses happen to be standing there', 'There\'s a stamp for that', 'The auctioneer said there\'d be a rope', 'It\'s only a sip'];
export const WAYS = [
  { climb: ['body', 'athletics'], creep: ['wits', 'stealth'], pick: ['wits', 'craft'] },
  { fight: ['body', 'melee'], dance: ['presence', 'performance'], roar: ['presence', 'sway'] },
  { lie: ['presence', 'deception'], charm: ['presence', 'sway'], guess: ['wits', 'insight'] },
];
const TOLD = { climb: 'goes up the wall with a knife in his teeth, and regrets the knife', creep: 'isn\'t there, and then is', pick: 'has the lock open before anybody\'s finished whispering', fight: 'explains it to four guards', dance: 'has the whole room looking the wrong way', roar: 'gives an order, and three men obey it before they\'ve thought', lie: 'has come about the carpets', charm: 'is offered a seat, and some lamb', guess: 'knows which door has been painted shut' };
const STAND = [['body', 'melee'], ['body', 'athletics'], ['wits', 'stealth'], ['spirit', 'endurance']];
const OUT = [['body', 'melee'], ['body', 'athletics'], ['presence', 'deception']];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4);

export function caper(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club), payers = PAYERS.map((p, i) => [rnd(), i]).sort((a, b) => a[0] - b[0]).slice(0, o.purses).map(x => x[1]);
  const t = { need, scenes: 0, done: 0, noise: 0, purses: payers.length, favors: 0, harm: 0, kept: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, stood = new Set(), favors = [...payers];
  let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - Math.min(2, p.harm);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const favor = r => { if (!favors.length) return r; const f = favors.shift(); t.favors++; say(`    ${FAVOR[f]}. That's one owed to nobody.`); return r === 'miss' ? 'partial' : 'hit'; };
  const loud = () => Math.min(3, Math.floor(t.noise / 3));
  const hurt = p => { p.harm++; t.harm++; }, state = () => `${Math.min(t.done, need)}/${need}. Noise: ${t.noise}.`;
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; t.noise++; say(`    Something falls off a shelf. ${state()}`); } };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Black Goat. It's at ${the('spade')}, and ${the('heart')} has it. There's ${the('club')} as well. They take money for it from ${payers.map(x => PAYERS[x]).join(', and from ')}.`);
  let stage = 1, last = -1; const used = new Set();
  while (t.done < need && t.scenes < 90) {
    t.scenes++; const dv = Math.min(5, 2 + stage + (t.noise >= o.up ? 1 : 0)); if (used.size === 3) used.clear();
    const [, i, f, k, w] = people.flatMap((p, x) => (x === last ? [] : WAYS.flatMap((m, y) => (used.has(y) ? [] : Object.entries(m).map(([a, b]) => [pool(p, b) + rnd() / 9, x, y, a, b]))))).sort((a, b) => b[0] - a[0])[0], p = people[i];
    last = i; used.add(f); tries[i]++; ways[k] = (ways[k] || 0) + 1; let r = test(p, w, dv);
    if (r === 'miss' || (r === 'partial' && (stage === 3 || t.noise >= o.up - 1))) r = favor(r);
    if (r !== 'miss') { t.done++; share[i]++; } if (r !== 'hit') t.noise++;
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${state()}`); spill();
    while (stage <= 3 && t.done >= stage * need / 3) {
      t.scenes++; const [q, v] = best(people.filter(x => !stood.has(x)), STAND), z = test(q, v, Math.min(5, 3 + stage), -loud()); stood.add(q);
      if (z === 'hit') t.noise = Math.floor(t.noise / 2); else { hurt(q); if (z === 'miss') t.noise++; }
      say(`  ♣ ${cap('club')}. ${q.name} is nearest: ${z}. ${state()}`); spill(); rest(people); stage++;
      const more = payers.length - 1; if (more && t.done < need) { t.noise += more; say(`    Somebody else has been sent in after it, in case. ${state()}`); }
    }
  }
  t.kept = payers.length; const out = new Set();
  payers.slice(1).forEach((x, i) => {
    t.scenes++; const [q, v] = best(people.filter(y => !out.has(y)), OUT); out.add(q); const r = test(q, v, o.street + payers.length - 1, -loud());
    if (r !== 'hit') t.kept--; if (r === 'miss') { hurt(q); t.kept--; }
    say(`  In the street, on behalf of ${PAYERS[x]}. ${q.name} is in front: ${r}. ${r === 'hit' ? 'They still have the purse.' : 'That one goes back.'}`);
  });
  t.kept = Math.max(0, t.kept);
  t.scenes++; say(`The Song. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${state()}`);
  const [p, w] = best(people, kind === 'spade' ? [WAYS[0].climb, WAYS[0].pick] : kind === 'heart' ? [WAYS[2].charm, WAYS[2].guess, WAYS[2].lie] : kind === 'club' ? [WAYS[1].fight, WAYS[0].creep] : [WAYS[1].dance, WAYS[2].lie, WAYS[2].guess]);
  const r = test(p, w, 4, -loud()), ok = r !== 'miss'; say(`  ${p.name} finishes it: ${r}. ${ok ? `They have ${t.kept} purse${t.kept === 1 ? '' : 's'}, and the song's mostly wrong.` : 'It gets away from them, and so does the money.'}`);
  t.well = Number(ok); t.clean = Number(ok && t.kept === payers.length); if (!ok) t.kept = 0;
  say(`  You have ${the('diamond')}. That's the next one.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function capers(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(caper(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
