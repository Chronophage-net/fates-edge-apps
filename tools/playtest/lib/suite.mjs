// Runs many fights and turns them into numbers worth reading.
import { seed } from './rules.mjs';
import { muster } from './data.mjs';
import { fight } from './fight.mjs';

const OUTCOMES = ['won', 'talked', 'escaped', 'wiped', 'stalled'];

export function matchup(party, scenario, { runs = 2000, options = {} } = {}) {
  const tally = Object.fromEntries(OUTCOMES.map(k => [k, 0]));
  const sum = { falls: 0, exchanges: 0, harm: 0, spent: 0 };
  const damage = {}, uses = {};
  for (let i = 1; i <= runs; i++) {
    seed(i); // the same seeds every time, so two runs of the same rules agree exactly
    const r = fight(muster(party), scenario, options);
    tally[r.outcome]++;
    sum.falls += r.falls > 0 ? 1 : 0;
    sum.exchanges += r.exchanges; sum.harm += r.harm; sum.spent += r.spent;
    for (const [k, v] of Object.entries(r.damage)) damage[k] = (damage[k] || 0) + v;
    for (const [k, v] of Object.entries(r.uses)) uses[k] = (uses[k] || 0) + v;
  }
  const per = o => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, round(v / runs, 2)]));
  const success = (tally.won + tally.talked) / runs;
  return {
    party: party.id, scenario: scenario.id, runs,
    success: round(success, 4), margin: round(1.96 * Math.sqrt((success * (1 - success)) / runs), 4),
    outcomes: Object.fromEntries(OUTCOMES.map(k => [k, round(tally[k] / runs, 4)])),
    someoneFalls: round(sum.falls / runs, 4), exchanges: round(sum.exchanges / runs, 2), harm: round(sum.harm / runs, 2),
    storyBeats: round(sum.spent / runs, 1), damage: per(damage), uses: per(uses),
  };
}

const round = (n, places) => Number(n.toFixed(places));
const pc = n => `${Math.round(n * 100)}%`;

/** Matchups that moved by more than chance and at least `points`. */
export function compare(before, now, points = 3) {
  const old = new Map(before.map(r => [`${r.party}/${r.scenario}`, r]));
  return now.flatMap(r => {
    const was = old.get(`${r.party}/${r.scenario}`);
    if (!was) return [{ party: r.party, scenario: r.scenario, was: null, is: r.success }];
    const move = r.success - was.success;
    const noise = Math.hypot(r.margin, was.margin);
    return Math.abs(move) >= points / 100 && Math.abs(move) > noise ? [{ party: r.party, scenario: r.scenario, was: was.success, is: r.success }] : [];
  });
}

export function table(rows, head) {
  const all = [head, ...rows.map(r => r.map(String))];
  const width = head.map((_, i) => Math.max(...all.map(r => r[i].length)));
  const line = r => `| ${r.map((c, i) => c.padEnd(width[i])).join(' | ')} |`;
  return [line(head), `| ${width.map(w => '-'.repeat(w)).join(' | ')} |`, ...all.slice(1).map(line)].join('\n');
}

/** Success by party and scenario, then the detail behind it. */
export function report(results, names) {
  const parties = [...new Set(results.map(r => r.party))];
  const scenarios = [...new Set(results.map(r => r.scenario))];
  const at = (p, s) => results.find(r => r.party === p && r.scenario === s);
  const worst = Math.max(...results.map(r => r.margin));
  const out = ['## Success rate', '', `How often the party wins or talks its way out. ${results[0].runs} fights each, give or take ${Math.max(1, Math.round(worst * 100))} points.`, '',
    table(parties.map(p => [names.parties[p], ...scenarios.map(s => (at(p, s) ? pc(at(p, s).success) : ''))]), ['Party', ...scenarios.map(s => names.scenarios[s])]),
    '', '## What it cost', '',
    table(results.map(r => [names.parties[r.party], names.scenarios[r.scenario], ...['won', 'talked', 'escaped', 'wiped', 'stalled'].map(k => (r.outcomes[k] ? pc(r.outcomes[k]) : '-')), pc(r.someoneFalls), r.exchanges.toFixed(1), r.harm.toFixed(1), r.storyBeats.toFixed(0)]),
      ['Party', 'Fight', 'Won', 'Talked', 'Foe got away', 'Wiped', 'Stalled', 'Someone falls', 'Exchanges', 'Harm at end', 'SB spent'])];
  return out.join('\n');
}
export { pc };
