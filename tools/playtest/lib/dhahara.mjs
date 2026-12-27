// Eight kings on one road to the Well of the Nine Kings, from one hand of four cards: an order of precedence, two polite
// neighbors with private offers, and whatever got promised on the way.
//
//   Spade    what's on the road           Heart    whose idea it was, or who's hardest to seat
//   Club     what goes wrong              Diamond  what they know at the end, for next time
//
// Rules used
//   Dhahara  the lowland and highland card tables, the Pact, the Admiralty's ports and the Aeler lease
//   Compass  the Club sizing the main timer, its DVs, and the ending the highest card asks for
//
// Our own calls, where the books leave it to the table
//   - eight kings set out. Scenes are taken in turn, each character's own best way, and nobody draws steel
//     near a king. A Success or a Partial marks 1. On a Partial or a Miss, or for 2 Story Beats, some king
//     is slighted
//   - `soothe`: `promise` gives him something straight away, and he's happy, and it comes due at the end.
//     `hear` is somebody spending their scene on him, once `patience` of them are sulking: Presence +
//     Insight, Spirit + Insight, Presence + Sway or Wits + Lore at the day's DV. A Success settles two,
//     and a Partial settles one. `sulk` does nothing
//   - the Club returns at each third. It's night, and every king who's still slighted gets a visitor, from
//     the south or from the north. A different one of the crew each time goes round the tents, at DV
//     4/5/5: Presence + Insight, Presence + Sway, Wits + Insight, Spirit + Lore or Wits + Stealth. On a
//     Success they all stay, and feel better. On a Partial one goes home. On a Miss two do
//   - the ending is DV 4, 1 Position better with all eight there, 1 worse for the first who went home and
//     again for the third, and 1 worse for each two promises
//   - `clean` is the Pact, at least `enough` kings there, and no more than one promise that has to be broken
import { roll, seed, rnd } from './rules.mjs';
import { muster } from './data.mjs';
import { rest } from './day.mjs';
import { kindOf } from './hand.mjs';

export const DEFAULTS = { soothe: 'hear', patience: 1, beats: 2, enough: 7, perSession: 5, log: null };
export const NAMES = {
  spade: ['the peacock\'s hall', 'a market outside a fortress', 'a race track', 'a city without bells', 'a stepwell', 'a royal tomb', 'a mine with a face', 'a rope bridge', 'a sealed tunnel', 'the lease stone', 'the elephants\' stables', 'a toll bridge', 'the ruins of a capital'],
  heart: ['a chamberlain', 'a judge with a scale', 'a dancer', 'an old mahout', 'a king who\'s dead', 'a mine-captain', 'a rani with one arm', 'a caravan master', 'a voice from a mine', 'the queen of the iron kingdom', 'the buffalo king', 'the viceroy', 'a palanquin with the curtains drawn'],
  club: ['loose elephants', 'a voided contract', 'tomb robbers', 'a knife behind a mirror', 'a peacock\'s cry', 'a cave-in', 'an echo', 'something awake in a mine', 'a crack in the lease stone', 'a forged genealogy', 'a wedding nobody arranged', 'a survey party', 'a gunboat upriver'],
  diamond: ['a feather', 'a clay seal', 'a bottle of well water', 'a word', 'a gold circlet', 'a silver bell', 'a brass nail', 'a pardon', 'a share in a caravan', 'a page of somebody\'s family', 'a survey map', 'a copy of the lease', 'eight names on one sheet'],
};
export const WAYS = { elephants: ['spirit', 'insight'], push: ['body', 'athletics'], fodder: ['body', 'endurance'], road: ['wits', 'craft'], lineage: ['wits', 'lore'], herald: ['presence', 'performance'], manners: ['presence', 'sway'], kitchens: ['presence', 'insight'], scout: ['wits', 'stealth'], notice: ['wits', 'insight'], excuse: ['presence', 'deception'], game: ['wits', 'ranged'], shrine: ['spirit', 'lore'], dust: ['wits', 'arcana'] };
const TOLD = { elephants: 'talks an elephant out of it', push: 'gets a howdah out of a ford', fodder: 'finds the fodder, and carries it', road: 'mends a causeway before the first king reaches it', lineage: 'remembers whose grandfather went first last time', herald: 'announces everybody, at the same length', manners: 'has a word, and everyone thinks it was their idea', kitchens: 'hears it from the cooks', scout: 'goes ahead, and comes back with the bad news early', notice: 'sees who isn\'t eating', excuse: 'explains that the river did it', game: 'comes back with something for the table', shrine: 'stops at the shrine, for exactly long enough', dust: 'settles the dust' };
const NEEDS = { dust: 'Spellcraft' };
const HEAR = [['presence', 'insight'], ['spirit', 'insight'], ['presence', 'sway'], ['wits', 'lore']];
const TENTS = [['presence', 'insight'], ['presence', 'sway'], ['wits', 'insight'], ['spirit', 'lore'], ['wits', 'stealth']];
const size = r => (r === 12 ? 10 : r >= 9 ? 8 : r >= 4 ? 6 : 4), CAMP = ['first', 'second', 'third'];

export function procession(party, options = {}, n = 1) {
  const o = { ...DEFAULTS, ...options };
  seed(n);
  const say = t => { if (o.log) o.log.push(t); };
  const hand = o.cards || Object.fromEntries(['spade', 'heart', 'club', 'diamond'].map(s => [s, Math.floor(rnd() * 13)]));
  const the = s => NAMES[s][hand[s]], cap = s => the(s)[0].toUpperCase() + the(s).slice(1), kind = kindOf(hand);
  const people = muster(party), need = size(hand.club);
  const t = { need, scenes: 0, done: 0, kings: 8, slights: 0, slighted: 0, heard: 0, promises: 0, well: 0, clean: 0 };
  const share = people.map(() => 0), tries = people.map(() => 0), ways = {}, tier = new Set();
  let sb = 0;
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  const best = (ps, how) => how.flatMap(w => ps.map(p => [p, w])).sort((x, y) => pool(...y) - pool(...x))[0];
  const test = (p, w, dv, position = 0) => {
    const r = roll(pool(p, w), position - p.fatigue, dv, { boonFrom: p }); sb += r.sb;
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1)); return r.outcome;
  };
  const slight = () => {
    if (t.slighted >= t.kings) return; t.slights++;
    if (o.soothe === 'promise') { t.promises++; say(`    A king is slighted, and somebody promises him something. ${t.promises} promised.`); return; }
    t.slighted++; say(`    A king is slighted. ${t.slighted} sulking.`);
  };
  const spill = () => { while (sb >= o.beats) { sb -= o.beats; slight(); } };

  say(`♠ ${the('spade')}. ♥ ${the('heart')}. ♣ ${the('club')}, ${need} segments. ♦ ${the('diamond')}.`);
  t.scenes++; say(`The Order of the Road. Eight kings, going to the Well to renew the Pact, by way of ${the('spade')}. ${cap('heart')} is in front, for now. There's one more elephant at the back, with nobody on it. Two visitors are waiting for a quiet word, one from the ports and one from the passes.`);
  let stage = 1, go = 0;
  while (stage <= 3 && go < 90) {
    const i = go++ % people.length, p = people[i], dv = 2 + stage; t.scenes++;
    if (o.soothe === 'hear' && t.slighted >= o.patience) {
      const [, w] = best([p], HEAR), r = test(p, w, dv), k = Math.min(t.slighted, r === 'hit' ? 2 : r === 'partial' ? 1 : 0); t.slighted -= k; t.heard += k;
      say(`  ${p.name} hears them out: ${r}. ${t.slighted} still sulking.`); spill(); continue;
    }
    const [k, w] = Object.entries(WAYS).filter(([x]) => !NEEDS[x] || p.talents.has(NEEDS[x])).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0], r = test(p, w, dv);
    ways[k] = (ways[k] || 0) + 1; tries[i]++; if (r !== 'miss') { t.done++; share[i]++; }
    say(`  ${p.name} ${TOLD[k]}: ${r}. ${t.done}/${need}.`); if (r !== 'hit') slight(); spill();
    if (t.done >= stage * need / 3) {
      t.scenes++; const [q, v] = best(people.filter(x => !tier.has(x)), TENTS), r2 = test(q, v, Math.min(5, 3 + stage)); tier.add(q);
      const gone = Math.min(t.slighted, r2 === 'hit' ? 0 : r2 === 'partial' ? 1 : 2); t.kings -= gone; t.slighted = r2 === 'hit' ? 0 : t.slighted - gone;
      say(`  ♣ The ${CAMP[stage - 1]} night. ${q.name} goes round the tents: ${r2}. ${gone ? `${gone} gone by morning, with a treaty.` : 'Everybody\'s still here.'} ${t.kings} kings.`);
      spill(); rest(people); stage++;
    }
  }
  t.scenes++; const lost = 8 - t.kings, position = (lost ? 0 : 1) - Math.floor((lost + 1) / 2) - Math.floor(t.promises / 2);
  say(`The Well. This was ${{ spade: 'a Place', heart: 'a Person', club: 'an Event', diamond: 'an Idea' }[kind]}. ${t.kings} kings, ${t.promises} promises.`);
  const [p, w] = best(people, kind === 'spade' ? [WAYS.herald, WAYS.elephants, WAYS.shrine] : kind === 'heart' ? [WAYS.kitchens, WAYS.manners, WAYS.elephants] : kind === 'club' ? [WAYS.notice, WAYS.push, WAYS.manners] : [WAYS.lineage, WAYS.notice, WAYS.herald]);
  const r = test(p, w, 4, Math.max(-3, position)); say(`  ${p.name} asks them to sit down: ${r}.`);
  t.well = Number(r !== 'miss' && t.kings >= 5); t.clean = Number(t.well && t.kings >= o.enough && t.promises <= 1);
  say(`  ${{ spade: ['Every elephant kneels at once. Nobody has ever seen that.', 'There isn\'t room for them all at the gate, and somebody goes in first.'], heart: [`${cap('heart')} moves over, and makes a space.`, `${cap('heart')} won't sit.`], club: ['It happens right in front of them, and eight kings do the same thing about it.', 'It happens right in front of them, and they all look at each other.'], diamond: ['Somebody puts the two offers side by side, and reads them out. They\'re the same offer.', 'Everybody has had an offer. Nobody mentions it.'] }[kind][1 - t.well]}`);
  say(`  You have ${the('diamond')}. That's the next one.`);
  t.sessions = t.scenes / o.perSession; t.share = share.map((x, i) => (tries[i] ? x / tries[i] : 0)); t.ways = ways;
  return t;
}

export function processions(party, options = {}, runs = 1000) {
  const sum = { share: party.characters.map(() => 0), ways: {} };
  for (let i = 1; i <= runs; i++) for (const [k, v] of Object.entries(procession(party, options, i))) {
    if (typeof v === 'number') sum[k] = (sum[k] || 0) + v / runs;
    else if (k === 'share') v.forEach((x, j) => { sum.share[j] += x / runs; });
    else for (const [w, x] of Object.entries(v)) sum.ways[w] = (sum.ways[w] || 0) + x / runs;
  }
  return sum;
}
