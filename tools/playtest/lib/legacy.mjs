// Several Crown campaigns in a row with the same party, where what one leaves behind turns up in the next.
//
// Rules used
//   The Legacy Engine (Player's Guide)  consequences persist, and a successor carries one unresolved burden
//   Legacy Conversion (GM Guide)        a surviving rival becomes a fixture, and a loyal friend stays
//
// Our own calls, where the books leave it to the table
//   - an enemy still out there comes back as the Root if it's a person, and as the Right Hand if it isn't,
//     or if the Root is taken. It's settled when that thread goes the party's way
//   - a Crown they were defeated by is the next Crown, until they win it
//   - a debt is 1 more against them at the next Crown, and winning there pays it
//   - somebody they won over is the next Left Hand, with a scene's head start. They stay as long as that
//     thread goes the party's way
//   - there are only so many places in a spread. Anything left over waits
//   - `carry`: 'all' brings back everything; 'one' brings back one burden, the worst, and the epilogue settles
//     the rest; 'none' starts clean every time. They keep a friend in both of the first two
//   - `heirs`: new characters every time, at the XP the party file starts on, as successors begin. What's
//     left behind is theirs, and what was learned isn't
//   - `build`: they also found institutions, and the next generation has them. See lib/estate.mjs
//   - there's a long rest in between: no Harm and no Obligation, and everything they've learned
import { crowned } from './crown.mjs';
import { HOUSES, found } from './estate.mjs';

export const CARRY = ['all', 'one', 'none'];
const nothing = () => ({ enemies: [], debts: [], troubles: [], allies: [] });
export const burdens = l => l.enemies.length + l.debts.length + l.troubles.length;

/** Which places in the next spread the ledger fills. */
export function places(l) {
  const out = {}, people = l.enemies.filter(c => c.suit === 'heart'), rest = l.enemies.filter(c => c.suit !== 'heart');
  if (people[0]) out.Root = people[0];
  const right = rest[0] || people[1];
  if (right) out['Right Hand'] = right;
  if (l.troubles[0]) out.Crown = l.troubles[0];
  if (l.allies[0]) out['Left Hand'] = l.allies[0];
  return out;
}

/** The ledger after a campaign: what was settled comes off, and what's new goes on. */
export function settle(l, used, result) {
  const gone = [used.Root && result.root && used.Root, used['Right Hand'] && result.right && used['Right Hand']];
  return {
    enemies: [...l.enemies.filter(c => !gone.includes(c)), ...result.enemies],
    debts: [...(result.paid ? [] : l.debts), ...result.debts],
    troubles: [...l.troubles.filter(c => !(c === used.Crown && result.paid)), ...result.troubles],
    allies: [...l.allies.filter(c => c !== used['Left Hand'] || result.left), ...result.allies],
  };
}

/** One burden and one friend. A Crown that beat them is the worst, then an enemy, then a debt. */
const lighten = l => {
  const out = { ...nothing(), allies: l.allies.slice(0, 1) };
  for (const k of ['troubles', 'enemies', 'debts']) if (l[k].length) { out[k] = l[k].slice(0, 1); break; }
  return out;
};

export function saga(party, lands, options = {}, n = 1) {
  const { campaigns = 4, carry = 'one', heirs = false, build = false, keep = Infinity, pressed = false, relief = null, log = null, ...rest } = options;
  if (!CARRY.includes(carry)) throw new Error(`--carry takes ${CARRY.join(', ')}.`);
  const estate = build ? Object.assign(found(), { press: pressed, relief }) : null;
  let ledger = nothing(), sheets = null, earned = 0;
  const out = [];
  for (let k = 0; k < campaigns; k++) {
    const used = places(ledger), land = lands[k % lands.length], s = (n - 1) * campaigns + k + 1;
    if (log) {
      log.push(`${k ? '\n' : ''}═══ Campaign ${k + 1}, ${land.id} ═══`);
      for (const [p, c] of Object.entries(used)) log.push(`${{ Root: 'An old enemy is the Root', 'Right Hand': "What's in the way was in the way last time", Crown: 'The Crown that beat them is back', 'Left Hand': 'A friend is the Left Hand' }[p]}: ${c.name}.`);
      for (const c of ledger.debts) log.push(`They still owe for ${c.name}.`);
    }
    const was = estate && { ...estate.log }, had = estate?.houses.length || 0;
    if (log && had) log.push(`They have ${estate.houses.map(h => HOUSES[h.kind]).join(', ')}.`);
    const t = crowned(party, land, { ...rest, log, ...(estate && { estate }), legacy: { cards: used, debts: ledger.debts, burdens: burdens(ledger), ...(sheets && !heirs && { sheets, earned }) } }, s);
    const before = burdens(ledger), held = Object.keys(used).filter(p => p !== 'Left Hand').length + ledger.debts.length;
    const next = settle(ledger, used, t.legacy), fresh = t.legacy.enemies.length + t.legacy.debts.length + t.legacy.troubles.length;
    out.push({ ...t, carried: held, waiting: before - held, settled: before + fresh - burdens(next), fresh, open: burdens(next), friend: Number(!!used['Left Hand']), oldRoot: Number(!!used.Root), oldCrown: Number(!!used.Crown), houses: had, ...(estate && Object.fromEntries(Object.keys(was).map(k => [k, estate.log[k] - was[k]]))) });
    if (estate) estate.houses = estate.houses.slice(0, keep);
    ledger = carry === 'all' ? next : carry === 'one' ? lighten(next) : nothing();
    ({ sheets, xp: earned } = t);
  }
  return out;
}

export function sagas(party, lands, options = {}, runs = 200) {
  const total = [];
  for (let i = 1; i <= runs; i++) saga(party, lands, { ...options, log: null }, i).forEach((t, k) => {
    const row = total[k] ??= { campaign: k + 1, grades: { clean: 0, costly: 0, terms: 0, defeat: 0 } };
    for (const [key, v] of Object.entries(t)) if (typeof v === 'number') row[key === 'campaign' ? 'timer' : key] = (row[key === 'campaign' ? 'timer' : key] || 0) + v / runs;
    row.grades[t.grade] += 1 / runs;
  });
  return total;
}
