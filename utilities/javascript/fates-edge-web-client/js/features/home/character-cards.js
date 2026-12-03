/**
 * Character cards for the landing page: the player's own party, or the
 * starter characters when the roster is empty. Pure HTML builders (no DOM),
 * so they can be tested.
 */
import { t as i18nText } from '@core/i18n.js';
import { escHtml } from '@core/utils.js';
import { getTierFromXp, maxBoonsForXp } from '@core/tiers.js';

const L = (key, fallback, params = null) => i18nText(`feature.home.cards.${key}`, params, fallback);

export const ATTRIBUTES = ['body', 'wits', 'spirit', 'presence'];
export const SKILL_ATTRIBUTES = {
    melee: 'body', ranged: 'wits', athletics: 'body', stealth: 'wits',
    endurance: 'body', craft: 'wits', sway: 'presence', deception: 'presence',
    performance: 'presence', insight: 'wits', lore: 'wits', arcana: 'wits',
};
const HERITAGE_LABELS = {
    human: 'Human', aelaerem: 'Aelaerem', aelinnel: 'Aelinnel', aeler: 'Aeler',
    'lethai-al': 'Lethai-al', 'lethai-thora': 'Lethai-thora', 'lethai-ar': 'Lethai-ar',
    ykrul: 'Ykrul', narethi: 'Narethi', mixed: 'Mixed heritage',
};
const PATH_LABELS = {
    witch: '🕯️ Witchcraft', 'hedge-gifts': '🕯️ Hedge Gifts', runekeeper: '📜 Runekeeper', 'familiar-only': '🐾 Familiar',
    invoker: '🔯 Invoker', cantor: '🎵 Cantor', summoner: '👁️ Summoner', 'free-caster': '✨ Free caster',
    psion: '🧠 Psion', monk: '🧘 Monk',
};
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : '');
const attrLabel = a => L(`attr.${a}`, cap(a));
const skillLabel = s => L(`skill.${s}`, cap(s));

/** The character's strongest roll: the Attribute + Skill pair with the most dice. */
export function bestPool(char = {}) {
    let best = null;
    for (const [skill, attr] of Object.entries(SKILL_ATTRIBUTES)) {
        const rank = Number(char.skills?.[skill]) || 0;
        if (!rank) continue;
        const dice = (Number(char[attr]) || 1) + rank;
        if (!best || dice > best.dice || (dice === best.dice && rank > best.rank)) best = { attr, skill, rank, dice };
    }
    if (best) return best;
    const attr = ATTRIBUTES.reduce((a, b) => ((Number(char[b]) || 1) > (Number(char[a]) || 1) ? b : a), 'body');
    return { attr, skill: null, rank: 0, dice: Number(char[attr]) || 1 };
}

/** Up to `n` skills with ranks, highest first. */
export function topSkills(char = {}, n = 3) {
    return Object.entries(char.skills || {})
        .filter(([, v]) => Number(v) > 0)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, n);
}

/** A stable accent colour from the character's name. */
export function accentFor(name = '') {
    let h = 0;
    for (const ch of String(name)) h = (h * 31 + ch.codePointAt(0)) % 360;
    return `hsl(${h} 45% 52%)`;
}

function monogram(name = '') {
    const parts = String(name).trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

function portrait(char) {
    const src = char.avatar || char.icon || '';
    const safe = /^(https?:|data:image\/(png|jpe?g|webp|gif);)/i.test(src) ? src : '';
    return safe
        ? `<img class="hc-portrait-img" src="${escHtml(safe)}" alt="">`
        : `<span class="hc-monogram" aria-hidden="true">${escHtml(monogram(char.name))}</span>`;
}

function pips(value) {
    const v = Math.max(0, Math.min(5, Number(value) || 0));
    return Array.from({ length: 5 }, (_, i) => `<span class="hc-pip${i < v ? ' is-on' : ''}"></span>`).join('');
}

function meter(label, value, max, tone) {
    const v = Math.max(0, Number(value) || 0), m = Math.max(1, Number(max) || 1);
    return `<div class="hc-meter hc-${tone}" title="${escHtml(`${label} ${v}/${m}`)}">
        <span class="hc-meter-label">${escHtml(label)}</span>
        <span class="hc-meter-track"><span style="width:${Math.min(100, (v / m) * 100)}%"></span></span>
        <span class="hc-meter-value">${v}/${m}</span></div>`;
}

/**
 * One character card.
 * @param {object} char
 * @param {{ mode?: 'roster'|'starter' }} options
 */
export function characterCard(char = {}, { mode = 'roster' } = {}) {
    const xp = Number(char.totalXp) || 32;
    const tier = getTierFromXp(xp);
    const pool = bestPool(char);
    const heritage = char.heritage ? L(`heritage.${char.heritage}`, HERITAGE_LABELS[char.heritage] || cap(char.heritage)) : '';
    const kicker = [heritage, char.region, L('tier', 'Tier {{value0}}', { value0: tier.tier })].filter(Boolean).join(' · ');
    const concept = char.tagline || char.background || char.culturalAffinity || '';
    const path = PATH_LABELS[char.magicPath] ? L(`path.${char.magicPath}`, PATH_LABELS[char.magicPath]) : '';
    const talents = (char.talents || []).map(t => (typeof t === 'string' ? t : t?.name)).filter(Boolean).slice(0, 3);
    const followers = (char.followers || []).map(f => f.name).filter(Boolean);
    const id = escHtml(String(char.id || ''));
    const name = escHtml(char.name || L('unnamed', 'Unnamed'));
    const poolText = pool.skill
        ? L('bestRoll', '{{value0}} + {{value1}}', { value0: attrLabel(pool.attr), value1: skillLabel(pool.skill) })
        : attrLabel(pool.attr);

    const actions = mode === 'starter'
        ? `<button class="btn btn-primary btn-sm" data-action="adopt-pregen" data-id="${id}">${escHtml(L('playAs', 'Play as {{value0}}', { value0: char.name || '' }))}</button>`
        : `<button class="btn btn-primary btn-sm" data-action="open-sheet" data-id="${id}">${escHtml(L('openSheet', 'Open sheet'))}</button>
           <button class="btn btn-secondary btn-sm" data-action="roll-as" data-id="${id}">${escHtml(L('roll', '🎲 Roll'))}</button>
           <button class="btn btn-ghost btn-sm" data-action="to-table" data-id="${id}">${escHtml(L('toTable', 'To the table →'))}</button>`;

    return `
    <article class="hc-card" style="--hc-accent:${accentFor(char.name)}" aria-label="${name}">
        <div class="hc-head">
            <div class="hc-portrait">${portrait(char)}</div>
            <div class="hc-ident">
                <div class="hc-kicker">${escHtml(kicker)}</div>
                <h3 class="hc-name">${name}</h3>
                ${path ? `<span class="hc-chip hc-path">${escHtml(path)}</span>` : ''}
            </div>
        </div>
        ${concept ? `<p class="hc-concept">${escHtml(concept)}</p>` : ''}
        <div class="hc-signature" title="${escHtml(L('bestRollTitle', 'Their strongest roll'))}">
            <span class="hc-dice" aria-hidden="true">${'⬢'.repeat(Math.min(10, pool.dice))}</span>
            <span><strong>${escHtml(L('dice', '{{value0}} dice', { value0: pool.dice }))}</strong> · ${escHtml(poolText)}</span>
        </div>
        <dl class="hc-attrs">
            ${ATTRIBUTES.map(a => `<div><dt>${escHtml(attrLabel(a))}</dt><dd><span class="hc-pips" aria-label="${escHtml(`${attrLabel(a)} ${Number(char[a]) || 1}`)}">${pips(char[a] || 1)}</span></dd></div>`).join('')}
        </dl>
        <div class="hc-skills">${topSkills(char).map(([s, v]) => `<span class="hc-chip">${escHtml(skillLabel(s))} ${v}</span>`).join('')}
            ${talents.map(t => `<span class="hc-chip hc-talent">✦ ${escHtml(t)}</span>`).join('')}
            ${followers.map(f => `<span class="hc-chip hc-follower">🧑‍🤝‍🧑 ${escHtml(f)}</span>`).join('')}</div>
        ${mode === 'roster' ? `<div class="hc-meters">
            ${meter(L('harm', 'Harm'), char.harm, 3, 'harm')}
            ${meter(L('fatigue', 'Fatigue'), char.fatigue, char.fatigueMax || char.body || 1, 'fatigue')}
            ${meter(L('boons', 'Boons'), char.boons, maxBoonsForXp(xp), 'boons')}
        </div>` : ''}
        <div class="hc-actions">${actions}</div>
    </article>`;
}

export function partyHeading({ roster }) {
    return roster
        ? { title: L('yourTable', 'Your table'), lead: L('yourTableLead', 'Pick up where you left off.') }
        : { title: L('meetTheStarters', 'Meet the starters'), lead: L('meetTheStartersLead', 'Three people, one cursed barrow. Each rolls five dice at what they do best — take one and play, or make your own.') };
}
