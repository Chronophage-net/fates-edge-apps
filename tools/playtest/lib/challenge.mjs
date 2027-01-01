// A scene that isn't a fight or a hearing: a question, a crossing or a rite. Progress against a
// Threat [4] at DV 3, as the GM Guide sizes a Crown that doesn't come down to a fight.
//
// Our own calls, where the books leave it to the table
//   - everybody takes a turn, starting with `lead`, each their own best way, and no way works twice until they've all been tried
//   - a Success fills 2 and a Partial 1. A Miss ticks the Threat, and so does every Story Beat rolled
//   - when the Threat fills, a crossing costs whoever rolled last 2 Harm, and a rite costs them 1
import { roll, missed } from './rules.mjs';

export const WAYS = {
  question: { looks: ['wits', 'insight'], asks: ['presence', 'sway'], lies: ['presence', 'deception'], sings: ['presence', 'performance'], reads: ['wits', 'lore'], fixes: ['wits', 'craft'], creeps: ['wits', 'stealth'], sits: ['spirit', 'insight'], climbs: ['body', 'athletics'] },
  crossing: { climbs: ['body', 'athletics'], hauls: ['body', 'endurance'], holds: ['spirit', 'endurance'], creeps: ['wits', 'stealth'], ropes: ['wits', 'craft'], scouts: ['wits', 'insight'], shoots: ['wits', 'ranged'], calls: ['presence', 'performance'] },
  rite: { words: ['spirit', 'lore'], weaves: ['wits', 'arcana'], sings: ['presence', 'performance'], draws: ['wits', 'craft'], sits: ['spirit', 'insight'], holds: ['spirit', 'endurance'], keeps: ['body', 'endurance'] },
};
export const TOLD = {
  question: { looks: 'looks at what nobody has moved', asks: 'asks, and waits', lies: 'says it was something else they wanted', sings: 'tells a story with a hole in it, and somebody fills the hole', reads: 'finds where it was written down', fixes: 'takes it apart to see who made it', creeps: 'goes in by the back', sits: 'sits with somebody until they talk', climbs: 'goes up and has a look' },
  crossing: { climbs: 'goes first', hauls: 'takes the weight', holds: "doesn't let go", creeps: 'finds the quiet way', ropes: 'rigs a line', scouts: 'picks the route', shoots: 'puts a rope across with a bow', calls: 'keeps them all moving' },
  rite: { words: 'has the words', weaves: 'holds the pattern', sings: 'carries the tune', draws: 'draws it, and draws it again', sits: 'listens for the answer', holds: "doesn't look away", keeps: 'stays standing' },
};
const COST = { crossing: 2, rite: 1 };

/** Harm outside a fight. It doesn't put anybody out of the story, so it stops at 2. */
export function wound(p, n) {
  const before = p.harm;
  p.harm = Math.max(before, Math.min(2, before + n));
  if (before < 2 && p.harm >= 2) p.broughtLow = true;
}

export function challenge(kind, people, { need = 4, threat = 4, start = 0, against = 0, edge = 0, lead = 0, log = null } = {}) {
  const ways = WAYS[kind], tried = new Set(), say = t => { if (log) log.push(t); };
  const t = { kind, won: false, done: start, against, rolls: 0, overflows: 0, ways: {} };
  const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) + (s === 'sway' && p.talents.has('Silver Tongue') ? 1 : 0) - (p.harm ? 1 : 0);
  let p = people[0];
  while (t.done < need && t.against < threat && t.rolls < 60) {
    if (tried.size === Object.keys(ways).length) tried.clear();
    p = people[(lead + t.rolls) % people.length];
    const [k, w] = Object.entries(ways).filter(([x]) => !tried.has(x)).sort((a, b) => pool(p, b[1]) - pool(p, a[1]))[0];
    tried.add(k); t.ways[k] = (t.ways[k] || 0) + 1;
    const r = roll(pool(p, w), (t.rolls ? 0 : edge) - p.fatigue, 3, { boonFrom: p });
    t.rolls++; t.overflows += Number(r.sb >= 3);
    if (r.outcome !== 'hit') p.boons = Math.min(5, p.boons + (r.outcome === 'miss' ? 2 : 1));
    t.done = Math.min(need, t.done + (r.outcome === 'hit' ? 2 : r.outcome === 'partial' ? 1 : 0));
    if (t.done < need) t.against = Math.min(threat, t.against + r.sb + Number(missed(r.outcome)));
    say(`    ${p.name} ${TOLD[kind][k]}: ${r.outcome}. ${t.done}/${need}, Threat ${t.against}/${threat}.`);
  }
  t.won = t.done >= need;
  if (!t.won && COST[kind]) { wound(p, COST[kind]); say(`    It goes wrong, and ${p.name} is at Harm ${p.harm}.`); }
  return t;
}
