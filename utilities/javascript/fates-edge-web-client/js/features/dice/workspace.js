import { MAX_POOL } from '../../core/dice.js';
import { t as i18nText } from '@core/i18n.js';
import { rollPlan, rollOdds } from './odds.js';
import { addDiceCalculator } from './calculator.js';

// Localised labels (keys under feature.dice.workspace.*).
const L = (key, fallback, params = null) => i18nText(`feature.dice.workspace.${key}`, params, fallback);

// The pool cap in force (12 at every Tier).
const planContext = { maxPool: MAX_POOL };
let selectedModeId = 'fates-edge';
export function setPlanCap(maxPool) { planContext.maxPool = Number(maxPool) || MAX_POOL; }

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

function createModeField(field, mode, currentValues, onChange) {
    const wrapper = document.createElement('div');
    wrapper.className = 'field small';
    const id = `dice-mode-${mode.id.replace(/[^a-z0-9_-]/gi, '-')}-${field.key}`;
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = field.label;
    const control = document.createElement(field.type === 'select' ? 'select' : 'input');
    control.id = id;
    control.dataset.diceModeField = field.key;
    if (field.type === 'select') {
        for (const value of field.options) {
            const option = document.createElement('option');
            option.value = String(value);
            option.textContent = String(value);
            control.append(option);
        }
    } else {
        control.type = 'number';
        control.min = String(field.min);
        control.max = String(field.max);
        control.step = '1';
    }
    const value = currentValues[mode.id]?.[field.key] ?? field.value ?? mode.dice?.[field.key] ?? 0;
    control.value = String(value);
    control.addEventListener('change', () => {
        currentValues[mode.id] = { ...currentValues[mode.id], [field.key]: control.value };
        onChange?.();
    });
    wrapper.append(label, control);
    return wrapper;
}

export function arrangeDiceWorkspace(root, values, onChange, modes = []) {
    root._diceEvents?.abort();
    root._diceEvents=new AbortController();
    root.classList.add('dice-workspace');
    const title=root.querySelector('h1');
    const eyebrow=document.createElement('p'); eyebrow.className='play-eyebrow'; eyebrow.textContent=i18nText("feature.dice.workspace.fateSEDGETAKEACHANCE", null, "FATE’S EDGE / TAKE A CHANCE"); title.before(eyebrow);
    const setup=root.querySelector('#roll-attr').closest('.panel'); setup.classList.add('dice-setup');
    const heading=document.createElement('h2'); heading.textContent=i18nText("feature.dice.workspace.buildYourRoll", null, "Build your roll"); setup.prepend(heading);
    const modeValues = {};
    const modeField = document.createElement('div'); modeField.className = 'field dice-mode-picker';
    const modeLabel = document.createElement('label'); modeLabel.htmlFor = 'dice-mode-select'; modeLabel.textContent = i18nText('feature.dice.workspace.rollMode', null, 'Roll mode');
    const modeSelect = document.createElement('select'); modeSelect.id = 'dice-mode-select';
    for (const mode of modes) {
        const option = document.createElement('option'); option.value = mode.id; option.textContent = mode.name; modeSelect.append(option);
    }
    if (!modes.some(mode => mode.id === selectedModeId)) selectedModeId = modes[0]?.id || 'fates-edge';
    modeSelect.value = selectedModeId;
    modeField.append(modeLabel, modeSelect);
    heading.after(modeField);
    const modeHost = document.createElement('div'); modeHost.className = 'dice-mode-fields form-row';
    modeField.after(modeHost);
    const legacyFields = root.querySelector('.form-row:not(.dice-mode-fields)');
    const summary=document.createElement('p'); summary.id='dice-pool-preview'; summary.setAttribute('role','status');
    const odds=document.createElement('div'); odds.id='dice-odds'; odds.className='dice-odds';
    legacyFields.after(summary); summary.after(odds);
    const update=()=>{for(const key of Object.keys(values)) values[key]=root.querySelector('#roll-'+key).value;summary.textContent=poolSummary(values);odds.innerHTML=oddsHtml(values);onChange?.();};
    const presets = root.querySelector('.preset-rolls');
    const renderMode = modeId => {
        selectedModeId = modeId;
        const mode = modes.find(item => item.id === modeId) || modes[0];
        const isFatesEdge = mode?.kind === 'fates-edge';
        legacyFields.hidden = !isFatesEdge;
        presets.hidden = !isFatesEdge;
        if (presets.closest('details')) presets.closest('details').hidden = !isFatesEdge;
        modeHost.hidden = isFatesEdge;
        summary.hidden = !isFatesEdge;
        odds.hidden = !isFatesEdge;
        modeHost.replaceChildren();
        if (!isFatesEdge && mode) {
            if (mode.description) {
                const description = document.createElement('p');
                description.className = 'dice-mode-description';
                description.textContent = mode.description;
                modeHost.append(description);
            }
            for (const field of mode.fields || []) modeHost.append(createModeField(field, mode, modeValues, onChange));
        }
        onChange?.();
    };
    modeSelect.addEventListener('change', () => renderMode(modeSelect.value));
    for(const key of Object.keys(values)) {
        const field=root.querySelector('#roll-'+key); field.value=values[key];
        field.previousElementSibling?.setAttribute('for',field.id);
        field.addEventListener('change',update);
    }
    root.addEventListener('dice-preset-change',update,{signal:root._diceEvents.signal});
    update();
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
    renderMode(selectedModeId);
    root.getDiceModeValues = () => {
        const mode = modes.find(item => item.id === modeSelect.value) || modes[0];
        if (!mode || mode.kind === 'fates-edge') return null;
        const result = { ...(mode.dice || { count: 1, sides: 20 }) };
        for (const control of modeHost.querySelectorAll('[data-dice-mode-field]')) {
            result[control.dataset.diceModeField] = control.dataset.diceModeField === 'target' && control.value === '' ? '' : Number(control.value);
        }
        return { mode, values: result };
    };
    root.getSelectedDiceMode = () => modeSelect.value;
    addDiceCalculator(root);
}
