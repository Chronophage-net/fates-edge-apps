// Something that outlasts them: an institution one generation builds and the next has to look after.
//
// Rules used
//   The Legacy Engine (Player's Guide)  a Growth [6] timer, one action a downtime: 2 on a Success, 1 on a
//                                       Partial. It delivers its benefit when it fills, and needs upkeep.
//                                       A Crisis [6] timer: 1 tick at most a downtime for a trigger, and an
//                                       action takes off 1 on a Success. The GM spends a Beat a session on
//                                       it while an old enemy or a debt is about. At six, the crisis is played
//   Downtime (SRD)                      two main actions each
//   Assets (SRD)                        tended with a scene, or it worsens a step. 1 Boon puts it to use
//
// Our own calls, where the books leave it to the table
//   - there's one kind for each kind of scene, and it helps with that kind: a company, an office, a ferry
//     house, an abbey or a school. They build one at a time, and choose what this Crown makes them wish for
//   - put to use, it's the same as any other thing they have: a segment, an argument, or a GM who opens a
//     fight with no Story Beats. Once a session, and they save it for the Crown if it suits
//   - what ticks a Crisis in downtime is trouble from an earlier campaign that isn't settled, or a Crown lost
//   - the crisis is a scene of the institution's own kind, [6] against a Threat [4]. Lose it and it's Strained,
//     and no use until an action puts it right. Lose one while it's Strained, and it's gone
//   - `keep`: how many go to the next generation. The Player's Guide lets one heir keep one. Shared ones stay
//     with the cause, so there's no limit by default
import { roll, pick } from './rules.mjs';
import { WAYS } from './challenge.mjs';

export const HOUSES = { fight: 'the company', hearing: 'the office', crossing: 'the ferry house', rite: 'the abbey', question: 'the school' };
const KINDS = Object.keys(HOUSES), GROWTH = 6, CRISIS = 6;
export const found = () => ({ houses: [], project: null, log: { built: 0, used: 0, crowned: 0, crises: 0, saved: 0, lost: 0 } });
export const house = kind => ({ kind, strained: false, crisis: 0 });

const pool = (p, [a, s]) => p[a] + (p.skills[s] || 0) - (p.harm ? 1 : 0);
const ways = Object.values(WAYS).flatMap(Object.values);
const best = p => Math.max(...ways.map(w => pool(p, w)));
const gain = r => ({ hit: 2, partial: 1 }[r] || 0);

/** One downtime. `trouble` is whether anything ticks a Crisis, and `wish` the kind they'd build next. */
export function downtime(e, people, { trouble = false, wish = null, say = () => {} } = {}) {
  const hands = people.filter(p => p.harm < 3).flatMap(p => [p, p]).sort((a, b) => best(b) - best(a)), act = () => hands.shift();
  const work = p => gain(roll(best(p), 0, 3).outcome);
  const ease = r => (e.relief || { hit: 1 })[r] || 0; // `relief` tries another size of reduction
  for (const h of [...e.houses]) {
    if (!hands.length) { if (h.strained) { e.houses = e.houses.filter(x => x !== h); e.log.lost++; } h.strained = true; continue; }
    hands.pop(); // whoever has least to offer elsewhere keeps the roof on
    if (trouble) h.crisis = Math.min(CRISIS, h.crisis + 1);
    if (h.crisis && h.crisis < CRISIS && hands.length) h.crisis = Math.max(0, h.crisis - ease(roll(best(act()), 0, 3).outcome));
    if (h.strained && hands.length) { act(); h.strained = false; say(`  They put ${HOUSES[h.kind]} right.`); }
  }
  if (!e.project) {
    const open = KINDS.filter(k => !e.houses.some(h => h.kind === k));
    if (open.length) e.project = { kind: open.includes(wish) ? wish : pick(open), growth: 0 };
  }
  if (e.project && hands.length) {
    e.project.growth += work(act());
    say(`  Work on ${HOUSES[e.project.kind]}: ${Math.min(GROWTH, e.project.growth)}/${GROWTH}.`);
    if (e.project.growth >= GROWTH) { e.houses.push(house(e.project.kind)); e.log.built++; say(`  ${HOUSES[e.project.kind][0].toUpperCase() + HOUSES[e.project.kind].slice(1)} opens its doors.`); e.project = null; }
  }
}

export const has = (e, kind) => !!e?.houses.some(x => x.kind === kind && !x.strained);

/** One of theirs that helps with this kind of scene, if somebody has a Boon to spend on it. */
export function call(e, kind, people, say = () => {}) {
  const h = e?.houses.find(x => x.kind === kind && !x.strained), p = h && [...people].sort((a, b) => b.boons - a.boons)[0];
  if (!p?.boons) return false;
  p.boons--; e.log.used++; say(`    ${p.name} calls on ${HOUSES[kind]}.`);
  return true;
}

export const press = e => { const h = e.houses.find(x => x.crisis < CRISIS); if (h) h.crisis++; return !!h; };
export const inCrisis = e => e?.houses.find(h => h.crisis >= CRISIS);
export function resolved(e, h, won) {
  e.log.crises++; h.crisis = 0;
  if (won) { e.log.saved++; return 'holds'; }
  if (h.strained) { e.houses = e.houses.filter(x => x !== h); e.log.lost++; return 'is gone'; }
  h.strained = true; return 'is in a bad way';
}
