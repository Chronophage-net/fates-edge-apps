// Compare fictional constraints using the same seeds in each cell.
import { load } from './lib/data.mjs';
import { matchup } from './lib/suite.mjs';

const fields = ['GM Hold the Line','GM Raise the Alarm','Reinforcements','GM Lance Charge','Lance impact','Charge spoiled','GM Dirty Fighting','GM Pile On','GM Disarm'];
console.log(['Party','Scene','Policy','Success','Fall', ...fields].join(','));
for (const party of ['gatewrights','four-candles']) {
  for (const [scene, policy, options] of [
    ['watch-gate','bell',{}], ['watch-gate','silent',{ bell:false }],
    ['lance-road','ignore',{chargeResponse:'ignore'}], ['lance-road','defend',{}],
    ['lance-road','cover',{cover:true}], ['lance-road','blocked',{ lane:false }],
    ['bandits','road',{ drilled:true, approach:'rough' }],
    ['bandits','open',{ drilled:true, approach:'open' }],
  ]) {
    const r = matchup(load('parties',party), load('scenarios',scene), {runs:1000, options});
    console.log([party,scene,policy,r.success,r.someoneFalls,...fields.map(k => r.uses[k] || 0)].join(','));
  }
}
