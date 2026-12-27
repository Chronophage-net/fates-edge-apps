// Paired regional adventures. Keep seeding inside each region so the opening
// hand matches across policies even when later decisions diverge.
import { listFiles, load } from './lib/data.mjs';

const regions = {
  acasia: 'road', aelaerem: 'visit', aeler: 'adventure', ecktoria: 'masque',
  kahfagia: 'run', linn: 'voyage', mistlands: 'night', oshiira: 'figure',
  sihai: 'hearing', silkstrand: 'affair', theona: 'wake', thepyrgos: 'proof',
  ubral: 'drove', valewood: 'visit', vhasia: 'errand', vilikari: 'crossing',
  viterra: 'suit', ykrul: 'ridden', zakov: 'run',
};
const [count = '300', selected, groups, comparison = 'original'] = process.argv.slice(2);
if (!['original', 'immediate'].includes(comparison)) throw Error('Choose original or immediate');
const baseline = comparison === 'immediate' ? { followUp: false } : { cover: false };
const runs = Number(count);
if (!Number.isSafeInteger(runs) || runs < 1) throw Error('Expected a positive number of trials');
const parties = new Map();
for (const name of Object.keys(listFiles('parties'))) {
  const party = load('parties', name);
  if (party.budget === 80 && party.characters.length === 4) parties.set(name, party);
}
const pc = (name, i) => parties.get(name).characters[i];
parties.set('intro', { ...parties.get('gatewrights'), name: 'intro',
  characters: [pc('gatewrights', 0), pc('monks', 3), pc('four-candles', 3), pc('four-candles', 1)] });
for (const region of selected ? selected.split(',') : Object.keys(regions)) {
  if (!Object.hasOwn(regions, region)) throw Error('Unknown region ' + region);
  const play = (await import('./lib/' + region + '.mjs'))[regions[region]];
  for (const name of groups ? groups.split(',') : parties.keys()) {
    const party = parties.get(name);
    if (!party) throw Error('Unknown party ' + name);
    const counts = { region, name, runs, comparison, goalBefore: 0, goalAfter: 0, cleanBefore: null, cleanAfter: null,
      attempts: 0, hits: 0, misses: 0, generatedSB: 0, followUps: 0, alarms: 0, helpers: Object.create(null) };
    for (let i = 1; i <= runs; i++) {
      const before = play(party, baseline, i);
      const after = play(party, {}, i);
      counts.goalBefore += before.well;
      counts.goalAfter += after.well;
      if ('clean' in before) {
        counts.cleanBefore = (counts.cleanBefore ?? 0) + before.clean;
        counts.cleanAfter = (counts.cleanAfter ?? 0) + after.clean;
      }
      for (const job of after.contributions) {
        const person = counts.helpers[job.helper] ??= { attempts: 0, hits: 0, misses: 0, generatedSB: 0, followUps: 0, alarms: 0 };
        for (const row of [counts, person]) {
          row.attempts++;
          row.hits += Number(job.shift > 0);
          row.misses += Number(job.shift < 0);
          row.generatedSB += job.sb + job.noise;
          if (job.later) {
            if (job.noise) row.alarms++;
            else row.followUps++;
          }
        }
      }
    }
    console.log(JSON.stringify(counts));
  }
}
