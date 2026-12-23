// Follower rows for the character editor and the creation wizard (SRD 14).
// One row records the Follower's name, role and Cap, the thematic skill its
// passive die helps, who keeps it (the PC, another Follower or a Player Trust),
// and in a details panel its Loyalty, Fitness, Cross-Trained second skill,
// Cap 3+ specialty, Guardian training, Armor Step and notes.
import { t as i18nText } from '@core/i18n.js';
import { escHtml } from '@core/utils.js';
import {
    SKILL_ATTRIBUTES, FOLLOWER_LOYALTY, FOLLOWER_FITNESS, FOLLOWER_KEPT_BY,
    followerCost, normalizeFollower, followerIssues, followerLimitCheck, followerPassiveActive,
} from './creation-rules.js';

const L = (key, fallback, params = null) => i18nText(`feature.characters.followers.${key}`, params, fallback);
const capitalise = s => s.charAt(0).toUpperCase() + s.slice(1);
const skillLabel = s => i18nText(`feature.home.cards.skill.${s}`, null, capitalise(s));

const LOYALTY_LABELS = () => ({
    faithful: L('loyalty.faithful', 'Faithful'),
    strained: L('loyalty.strained', 'Strained'),
    broken: L('loyalty.broken', 'Broken'),
    devoted: L('loyalty.devoted', 'Devoted (Loyalty Bond)'),
});
const FITNESS_LABELS = () => ({
    ready: L('fitness.ready', 'Ready'),
    hurt: L('fitness.hurt', 'Hurt'),
    down: L('fitness.down', 'Down'),
});
const KEPT_BY_LABELS = () => ({
    self: L('keptBy.self', 'Kept by you'),
    delegated: L('keptBy.delegated', 'Delegated'),
    trust: L('keptBy.trust', 'Held by a Trust'),
});

const options = (values, labels, selected) =>
    values.map(v => `<option value="${v}" ${v === selected ? 'selected' : ''}>${escHtml(labels[v] ?? v)}</option>`).join('');

const skillOptions = (selected, blank) =>
    `<option value="">${escHtml(blank)}</option>` +
    Object.keys(SKILL_ATTRIBUTES).map(s => `<option value="${s}" ${s === selected ? 'selected' : ''}>${escHtml(skillLabel(s))}</option>`).join('');

/** Explanations for followerIssues() codes. */
export function followerIssueText(code) {
    return {
        'no-skill': L('issue.noSkill', 'Record a thematic skill for its passive die.'),
        'specialty-cap': L('issue.specialtyCap', 'Specialties need Cap 3 or more.'),
        'guardian-cap': L('issue.guardianCap', 'Guardian training needs Cap 2 or more.'),
        'second-skill-cap': L('issue.secondSkillCap', 'Cross-Trained needs a Follower of Cap 2 or more.'),
        'second-skill-same': L('issue.secondSkillSame', 'The second skill must differ from the first.'),
    }[code] || code;
}

/**
 * One Follower row. prefix is 'ce' (editor) or 'wz' (wizard); maxCap limits the
 * Cap choices (3 at creation, 5 in the editor); removeClass is the row's ✕ class.
 */
export function followerRowHTML(prefix, idx, item = {}, { maxCap = 5, removeClass = 'editor-remove-btn' } = {}) {
    const f = normalizeFollower({ ...item, cap: Math.min(maxCap, Number(item.cap) || 1) });
    const p = `${prefix}-follower`;
    const caps = Array.from({ length: maxCap }, (_, i) => i + 1);
    const issues = followerIssues({ ...item, cap: f.cap }).filter(code => code !== 'no-skill' || item.name);
    const passive = followerPassiveActive(f);
    return `
        <div class="dynamic-row ${p}-row" data-index="${idx}" data-original="${escHtml(JSON.stringify(item))}" style="flex-wrap:wrap;">
            <input type="text" class="${p}-name" placeholder="${escHtml(L('name', 'Name'))}" value="${escHtml(item.name || '')}" style="flex:2;min-width:100px;" />
            <input type="text" class="${p}-role" placeholder="${escHtml(L('role', 'Role (scout, healer…)'))}" value="${escHtml(item.role || '')}" style="flex:2;min-width:100px;" />
            <select class="${p}-cap" title="${escHtml(L('capTitle', 'Capability (Cap² XP)'))}">${caps.map(c => `<option value="${c}" ${c === f.cap ? 'selected' : ''}>Cap ${c} · ${followerCost(c)} XP</option>`).join('')}</select>
            <select class="${p}-skill" title="${escHtml(L('skillTitle', 'Thematic skill: +1 free die while Faithful, Ready and within Near'))}">${skillOptions(f.skill, L('skillBlank', 'Passive skill…'))}</select>
            <select class="${p}-kept-by" title="${escHtml(L('keptByTitle', 'Delegated and Trust Followers do not count toward Tier + 1'))}">${options(FOLLOWER_KEPT_BY, KEPT_BY_LABELS(), f.keptBy)}</select>
            <button class="btn btn-xs ${removeClass}">✕</button>
            <details class="${p}-details" style="flex-basis:100%;margin:0.1rem 0 0.3rem 0.5rem;font-size:0.8rem;">
                <summary>${escHtml(L('details', 'Details'))} · ${escHtml(LOYALTY_LABELS()[f.loyalty])}, ${escHtml(FITNESS_LABELS()[f.fitness])}${f.skill ? ` · ${escHtml(passive ? L('passiveOn', 'passive die active') : L('passiveOff', 'passive die inactive'))}` : ''}</summary>
                <div style="display:flex;flex-wrap:wrap;gap:0.3rem;align-items:center;margin-top:0.2rem;">
                    <label>${escHtml(L('loyalty', 'Loyalty'))} <select class="${p}-loyalty">${options(FOLLOWER_LOYALTY, LOYALTY_LABELS(), f.loyalty)}</select></label>
                    <label>${escHtml(L('fitness', 'Fitness'))} <select class="${p}-fitness">${options(FOLLOWER_FITNESS, FITNESS_LABELS(), f.fitness)}</select></label>
                    <label title="${escHtml(L('secondSkillTitle', 'Cross-Trained talent (Cap 2+)'))}">${escHtml(L('secondSkill', 'Second skill'))} <select class="${p}-second-skill">${skillOptions(item.secondSkill || '', L('none', 'None'))}</select></label>
                    <input type="text" class="${p}-specialty" placeholder="${escHtml(L('specialty', 'Specialty (Cap 3+)'))}" value="${escHtml(item.specialty || '')}" style="flex:1;min-width:120px;" />
                    <label><input type="checkbox" class="${p}-guardian" ${item.guardian ? 'checked' : ''} /> ${escHtml(L('guardian', 'Guardian (2 XP, Cap 2+)'))}</label>
                    <label>${escHtml(L('armorStep', 'Armor Step'))} <input type="number" class="${p}-armor-step" min="0" max="5" value="${Number(item.armorStep) || 0}" style="width:3.5rem;" /></label>
                    <input type="text" class="${p}-notes" placeholder="${escHtml(L('notes', 'Notes'))}" value="${escHtml(item.notes || '')}" style="flex-basis:100%;" />
                </div>
                ${issues.length ? `<div class="${p}-issues" style="color:var(--red);margin-top:0.2rem;">${issues.map(c => `⚠ ${escHtml(followerIssueText(c))}`).join('<br>')}</div>` : ''}
            </details>
        </div>
    `;
}

/** Read one row back, keeping any fields of the stored Follower this row does not edit. */
export function readFollowerRow(row, prefix, original = null) {
    const p = `${prefix}-follower`;
    if (!original) {
        try { original = JSON.parse(row.dataset?.original || '{}') || {}; } catch { original = {}; }
    }
    const val = cls => row.querySelector(`.${p}-${cls}`)?.value ?? '';
    const name = val('name').trim();
    if (!name) return null;
    return normalizeFollower({
        ...original,
        name,
        role: val('role'),
        cap: Number(val('cap')) || 1,
        skill: val('skill'),
        keptBy: val('kept-by'),
        loyalty: val('loyalty'),
        fitness: val('fitness'),
        secondSkill: val('second-skill'),
        specialty: val('specialty'),
        guardian: !!row.querySelector(`.${p}-guardian`)?.checked,
        armorStep: Number(val('armor-step')) || 0,
        notes: val('notes'),
    });
}

/** The Tier + 1 count line, with a warning when over. */
export function followerLimitHTML(followers = [], tier = 'I') {
    const { counted, limit, over } = followerLimitCheck(followers, tier);
    const excluded = followers.length - counted;
    const text = L('limit', '{{value0}} of {{value1}} Followers kept (Tier + 1){{value2}}', {
        value0: counted, value1: limit,
        value2: excluded ? L('limitExcluded', '; {{value0}} delegated or in a Trust', { value0: excluded }) : '',
    });
    return over
        ? `<span style="color:var(--red);">⚠ ${escHtml(text)}. ${escHtml(L('limitOver', 'Delegate, move to a Trust or release {{value0}}.', { value0: over }))}</span>`
        : `<span class="text-muted">${escHtml(text)}</span>`;
}

/** Short text for one Follower, for tooltips and summaries. */
export function followerSummary(item = {}) {
    const f = normalizeFollower(item);
    const bits = [`Cap ${f.cap}`];
    if (f.skill) bits.push(skillLabel(f.skill) + (f.secondSkill ? `/${skillLabel(f.secondSkill)}` : ''));
    if (f.loyalty !== 'faithful') bits.push(LOYALTY_LABELS()[f.loyalty]);
    if (f.fitness !== 'ready') bits.push(FITNESS_LABELS()[f.fitness]);
    if (f.keptBy !== 'self') bits.push(KEPT_BY_LABELS()[f.keptBy]);
    return `${f.name} (${bits.join(', ')})`;
}
