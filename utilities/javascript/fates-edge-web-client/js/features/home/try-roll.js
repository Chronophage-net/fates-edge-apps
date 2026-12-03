/**
 * "Try a roll" on the landing page: pick a pool, a DV and a Position, see
 * the exact odds of each outcome, then roll and see which row of the
 * Outcome Matrix it lands on. Pure HTML builders (no DOM), so they can be
 * tested; the roll itself comes from core/dice.js performRoll().
 */
import { t as i18nText } from '@core/i18n.js';
import { escHtml } from '@core/utils.js';
import { rollPlan, rollOdds } from '../dice/odds.js';

const L = (key, fallback, params = null) => i18nText(`feature.home.tryRoll.${key}`, params, fallback);

export const DVS = [2, 3, 4, 5];
export const POSITIONS = ['desperate', 'controlled', 'dominant'];
const POSITION_LABEL = { desperate: 'Desperate', controlled: 'Controlled', dominant: 'Dominant' };
// Outcome code from core/dice.js → the Outcome Matrix row it matches.
export const OUTCOME_ROW = { clean: 'clean', success_sb: 'sb', partial: 'partial', miss: 'miss' };

export function clampSetup({ pool = 4, dv = 3, position = 'controlled' } = {}) {
    return {
        pool: Math.max(1, Math.min(10, Math.trunc(Number(pool) || 1))),
        dv: DVS.includes(Number(dv)) ? Number(dv) : 3,
        position: POSITIONS.includes(position) ? position : 'controlled',
    };
}

/** Percent chances for the four rows of the Outcome Matrix. */
export function setupOdds(setup) {
    const { pool, dv, position } = clampSetup(setup);
    const o = rollOdds(rollPlan({ attr: pool, skill: 0, position }), dv);
    const pct = v => Math.round(v * 100);
    return { clean: pct(o.clean), sb: pct(o.sb), partial: pct(o.partial), miss: pct(o.miss), success: pct(o.success) };
}

const OUTCOME_LABEL = () => ({
    clean: L('clean', 'Clean Success'), sb: L('sb', 'Success with SB'), partial: L('partial', 'Partial'), miss: L('miss', 'Miss'),
});

function face(d) {
    const cls = d === 10 ? 'is-crit' : d >= 6 ? 'is-hit' : d === 1 ? 'is-beat' : '';
    return `<span class="tr-die ${cls}">${d}</span>`;
}

export function resultHtml(result) {
    if (!result) return `<p class="tr-hint">${escHtml(L('hint', 'Each die is a d10: 6–9 is a success, 10 is two, and each 1 gives the GM a Story Beat.'))}</p>`;
    const row = OUTCOME_ROW[result.outcomeCode] || 'miss';
    const label = OUTCOME_LABEL()[row];
    const boons = row === 'partial' ? 1 : row === 'miss' ? 2 : 0;
    const bits = [
        L('successes', 'Successes: {{value0}} of {{value1}}', { value0: result.successes, value1: result.dv }),
        L('storyBeats', 'Story Beats: {{value0}}', { value0: result.storyBeats }),
    ];
    if (boons) bits.push(L('boonsGained', 'Boons gained: {{value0}}', { value0: boons }));
    if (result.reRolls) bits.push(L('rerolled', 'Position re-rolled one die'));
    return `
        <div class="tr-dice" aria-hidden="true">${(result.dice || []).map(face).join('')}</div>
        <p class="tr-outcome tr-${row}" role="status"><strong>${escHtml(label)}</strong> · ${escHtml(bits.join(' · '))}</p>`;
}

export function tryRollHtml(setup, result = null) {
    const { pool, dv, position } = clampSetup(setup);
    const odds = setupOdds({ pool, dv, position });
    const labels = OUTCOME_LABEL();
    const seg = (key, tone) => odds[key] > 0 ? `<span class="tr-bar-seg tr-${tone}" style="flex-grow:${odds[key]}" title="${escHtml(`${labels[key]} ${odds[key]}%`)}"></span>` : '';
    return `
        <div class="tr-card">
            <div class="tr-controls">
                <div class="tr-field">
                    <span class="tr-label">${escHtml(L('pool', 'Dice'))}</span>
                    <div class="tr-stepper">
                        <button type="button" class="btn btn-sm btn-ghost" data-tr="pool" data-focus="pool-down" data-value="${pool - 1}" ${pool <= 1 ? 'disabled' : ''} aria-label="${escHtml(L('fewer', 'Fewer dice'))}">−</button>
                        <output class="tr-pool" aria-live="polite">${pool}</output>
                        <button type="button" class="btn btn-sm btn-ghost" data-tr="pool" data-focus="pool-up" data-value="${pool + 1}" ${pool >= 10 ? 'disabled' : ''} aria-label="${escHtml(L('more', 'More dice'))}">+</button>
                    </div>
                    <span class="tr-note">${escHtml(L('poolNote', 'Attribute + Skill'))}</span>
                </div>
                <div class="tr-field">
                    <span class="tr-label">DV</span>
                    <div class="tr-segmented" role="group" aria-label="DV">
                        ${DVS.map(v => `<button type="button" class="tr-opt${v === dv ? ' is-on' : ''}" data-tr="dv" data-focus="dv-${v}" data-value="${v}" aria-pressed="${v === dv}">${v}</button>`).join('')}
                    </div>
                    <span class="tr-note">${escHtml(L('dvNote', '3 is the default'))}</span>
                </div>
                <div class="tr-field">
                    <span class="tr-label">${escHtml(L('position', 'Position'))}</span>
                    <div class="tr-segmented" role="group" aria-label="${escHtml(L('position', 'Position'))}">
                        ${POSITIONS.map(p => `<button type="button" class="tr-opt${p === position ? ' is-on' : ''}" data-tr="position" data-focus="position-${p}" data-value="${p}" aria-pressed="${p === position}">${escHtml(L(`pos.${p}`, POSITION_LABEL[p]))}</button>`).join('')}
                    </div>
                    <span class="tr-note">${escHtml(L(`posNote.${position}`, { desperate: 'Re-roll one success', controlled: 'No re-roll', dominant: 'Re-roll one failure' }[position]))}</span>
                </div>
            </div>
            <div class="tr-odds">
                <div class="tr-bar" aria-hidden="true">${seg('clean', 'clean')}${seg('sb', 'sb')}${seg('partial', 'partial')}${seg('miss', 'miss')}</div>
                <ul class="tr-legend">
                    ${['clean', 'sb', 'partial', 'miss'].map(k => `<li><span class="tr-swatch tr-${k}" aria-hidden="true"></span>${escHtml(labels[k])} <strong>${odds[k]}%</strong></li>`).join('')}
                </ul>
            </div>
            <div class="tr-roll">
                <button type="button" class="btn btn-primary" data-tr="roll" data-focus="roll">${escHtml(L('roll', '🎲 Roll {{value0}} dice', { value0: pool }))}</button>
                <div class="tr-result">${resultHtml(result)}</div>
            </div>
        </div>`;
}
