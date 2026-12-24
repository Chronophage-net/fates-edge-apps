/**
 * Strike deeper (SRD, Spending Boons): after you hit with a weapon or unarmed
 * attack, spend 1 Boon to add +1 Harm to that hit. It is your one Boon for the
 * roll. Overreach (3 XP, once per scene) marks 1 Fatigue in place of the Boon,
 * if the track has room.
 *
 * One helper for every place that shows a roll. It pays the cost and announces
 * the bonus; the GM still applies the Harm.
 */
import { t } from '@core/i18n.js';
import { getCharacter, updateCharacter } from '@core/state.js';
import { escHtml } from '@core/utils.js';
import { hasChargeAvailable, consumeTalentCharge } from '@core/talent-effects.js';

const L = (key, fallback, params = null) => t(`feature.characters.strikeDeeper.${key}`, params, fallback);
const ATTACK_SKILLS = new Set(['melee', 'ranged']);

export const isAttackSkill = skill => ATTACK_SKILLS.has(String(skill || '').toLowerCase());

const overreachOf = char => (char?.talents || []).find(x => x && typeof x === 'object' && (x.id === 'overreach' || /^overreach$/i.test(x.name || '')));

/** Ways this character could pay right now: 'boon', 'overreach', both or none. */
export function strikeDeeperOptions(char, { result, attack = false, boonsSpent = 0 } = {}) {
    if (!char || !attack || !result || result.struckDeeper) return [];
    if (!(result.successes > 0 && result.successes >= result.dv)) return [];
    if ((Number(boonsSpent) || 0) > 0 || (Number(char.harm) || 0) >= 3) return [];
    const options = [];
    if ((Number(char.boons) || 0) >= 1) options.push('boon');
    const talent = overreachOf(char);
    const room = (Number(char.fatigue) || 0) < (Number(char.body) || 1);
    if (talent && room && hasChargeAvailable(char, talent)) options.push('overreach');
    return options;
}

/** The character changes that pay for it. */
export function strikeDeeperCost(char, how) {
    if (how === 'overreach') {
        return { fatigue: (Number(char.fatigue) || 0) + 1, talentUses: consumeTalentCharge(char, overreachOf(char)) };
    }
    return { boons: (Number(char.boons) || 0) - 1 };
}

/**
 * Pay for one roll, checking the sheet again first. Marks the result so the
 * same hit can't be deepened twice.
 * @returns {string} the note to show, or '' if it could not be paid
 */
export function payStrikeDeeper(charId, how, context) {
    const char = getCharacter(charId);
    if (!strikeDeeperOptions(char, context).includes(how)) return '';
    const updated = updateCharacter(charId, strikeDeeperCost(char, how));
    context.result.struckDeeper = true;
    return how === 'overreach'
        ? L('paidOverreach', 'Strike deeper with Overreach: +1 Harm. Fatigue is now {{fatigue}}.', { fatigue: updated.fatigue })
        : L('paidBoon', 'Strike deeper: +1 Harm. {{boons}} Boons remain.', { boons: updated.boons });
}

export function strikeDeeperHtml(options) {
    const text = {
        boon: L('withBoon', '🗡️ Strike deeper: +1 Harm (1 Boon)'),
        overreach: L('withOverreach', '🗡️ Overreach: +1 Harm (1 Fatigue)'),
    };
    return options.map(how => `<button type="button" class="btn btn-gold" data-strike-deeper="${how}">${escHtml(text[how])}</button>`).join(' ');
}

/** Show the offer inside `el` and handle the click. `onPaid(note)` runs once. */
export function mountStrikeDeeper(el, charId, context, onPaid = () => {}) {
    if (!el) return;
    const options = strikeDeeperOptions(getCharacter(charId), context);
    el.innerHTML = strikeDeeperHtml(options);
    el.querySelectorAll('[data-strike-deeper]').forEach(btn => btn.addEventListener('click', () => {
        const note = payStrikeDeeper(charId, btn.dataset.strikeDeeper, context);
        el.textContent = note || L('unavailable', 'You can no longer pay for this.');
        if (note) onPaid(note);
    }));
}
