import { t as i18nText } from '@core/i18n.js';
import { rollPlan, rollOdds } from './odds.js';
import { addDiceCalculator } from './calculator.js';

// Localised labels (keys under feature.dice.workspace.*).
const L = (key, fallback, params = null) => i18nText(`feature.dice.workspace.${key}`, params, fallback);

// The pool cap in force (10, or a Tier I-II character's lower cap).
const planContext = { maxPool: 10 };
export function setPlanCap(maxPool) { planContext.maxPool = Number(maxPool) || 10; }

export function planFor(values) {
    return rollPlan({ attr: Number(values.attr), skill: Number(values.skill), position: values.position, boons: Number(values.boons), maxPool: planContext.maxPool });
}

const POS = { desperate: ['positionDesperate', 'Desperate'], controlled: ['positionControlled', 'Controlled'], dominant: ['positionDominant', 'Dominant'] };
const posLabel = p => L(...(POS[p] || POS.controlled));

/** "5 dice · Controlled → Dominant · DV 3", in the current language. */
export function poolSummary(values) {
    const plan = planFor(values);
    const parts = [plan.pool === 1 ? L('oneDie', '1 die') : L('dice', '{{value0}} dice', { value0: plan.pool })];
    parts.push(plan.position === plan.requested ? posLabel(plan.position) : `${posLabel(plan.requested)} → ${posLabel(plan.position)}`);
    if (plan.boonDice > 0) parts.push(plan.boonDice === 1 ? L('boonDie', '+1 die from Boons past Dominant') : L('boonDice', '+{{value0}} dice from Boons past Dominant', { value0: plan.boonDice }));
    if (plan.autoSuccesses) parts.push(plan.autoSuccesses === 1 ? L('autoSuccess', '+1 automatic success (pool capped at {{value0}})', { value0: plan.cap }) : L('autoSuccesses', '+{{value0}} automatic successes (pool capped at {{value1}})', { value0: plan.autoSuccesses, value1: plan.cap }));
    parts.push(`DV ${values.dv}`);
    return parts.join(' · ');
}

const pct = n => `${Math.round(n * 100)}%`;
export function oddsHtml(values) {
    const odds = rollOdds(planFor(values), Number(values.dv));
    const seg = (cls, n, label) => n >= 0.005 ? `<span class="dice-odds-seg ${cls}" style="flex:${n}" title="${label} ${pct(n)}"></span>` : '';
    return `<div class="dice-odds-bar" aria-hidden="true">${seg('is-clean', odds.clean, 'Clean Success')}${seg('is-sb', odds.sb, 'Success with SB')}${seg('is-partial', odds.partial, 'Partial')}${seg('is-miss', odds.miss, 'Miss')}</div>
        <p class="dice-odds-text">${L('oddsLine', 'Success {{value0}} (clean {{value1}}) · Partial {{value2}} · Miss {{value3}} · at least one 1: {{value4}}', { value0: pct(odds.success), value1: pct(odds.clean), value2: pct(odds.partial), value3: pct(odds.miss), value4: pct(odds.anyBeat) })}</p>`;
}

export function arrangeDiceWorkspace(root, values, onChange) {
    root._diceEvents?.abort();
    root._diceEvents=new AbortController();
    root.classList.add('dice-workspace');
    const title=root.querySelector('h1');
    const eyebrow=document.createElement('p'); eyebrow.className='play-eyebrow'; eyebrow.textContent=i18nText("feature.dice.workspace.fateSEDGETAKEACHANCE", null, "FATE’S EDGE / TAKE A CHANCE"); title.before(eyebrow);
    const setup=root.querySelector('#roll-attr').closest('.panel'); setup.classList.add('dice-setup');
    const heading=document.createElement('h2'); heading.textContent=i18nText("feature.dice.workspace.buildYourRoll", null, "Build your roll"); setup.prepend(heading);
    const summary=document.createElement('p'); summary.id='dice-pool-preview'; summary.setAttribute('role','status');
    const odds=document.createElement('div'); odds.id='dice-odds'; odds.className='dice-odds';
    setup.querySelector('.form-row').after(summary); summary.after(odds);
    const update=()=>{for(const key of Object.keys(values)) values[key]=root.querySelector('#roll-'+key).value;summary.textContent=poolSummary(values);odds.innerHTML=oddsHtml(values);onChange?.();};
    for(const key of Object.keys(values)) {
        const field=root.querySelector('#roll-'+key); field.value=values[key];
        field.previousElementSibling?.setAttribute('for',field.id);
        field.addEventListener('change',update);
    }
    root.addEventListener('dice-preset-change',update,{signal:root._diceEvents.signal});
    update();
    const presets=root.querySelector('.preset-rolls');
    const disclosure=document.createElement('details'); disclosure.className='dice-presets';
    disclosure.innerHTML='<summary>Example setups</summary><p>Presets fill the controls. Review them, then press Roll.</p>';
    presets.before(disclosure); disclosure.append(presets);
    const history=root.querySelector('#roll-history').closest('.panel'); history.classList.add('dice-history-panel');
    const actions=document.createElement('div'); actions.className='dice-history-actions';
    actions.append(root.querySelector('#roll-export-history'),root.querySelector('#roll-clear-history')); history.append(actions);
    const seedPanel=root.querySelector('#seed-regenerate').closest('.panel');
    const replay=document.createElement('details'); replay.className='dice-replay';
    replay.innerHTML='<summary>Randomness & replay tools</summary><p>Normal play uses cryptographic randomness. A seed enables repeatable testing for this session and also affects other tools that share the dice engine.</p>';
    seedPanel.before(replay); replay.append(seedPanel); root.append(replay);
    const demo=root.querySelector('[data-roll-preset="deterministic"]');
    demo.removeAttribute('data-i18n'); demo.textContent=i18nText("feature.dice.workspace.testPool33DV41Boon", null, "Test pool (3+3, DV4, +1 Boon)");
    const result=root.querySelector('#roll-result'); result.setAttribute('aria-label','Latest roll'); result.setAttribute('role','region');
    const layout=document.createElement('div'); layout.className='dice-play-layout'; setup.before(layout);
    const resultColumn=document.createElement('div'); resultColumn.className='dice-results';
    layout.append(setup,resultColumn); resultColumn.append(result,history);
    addDiceCalculator(root);
}
