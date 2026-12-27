/**
 * Dashboard — the table at a glance.
 *
 * What needs attention now (wounds, full Fatigue, Obligation over capacity,
 * clocks about to fill, fights in progress), the party, the clocks in play,
 * the encounters in play, and the slower campaign layer (factions, patrons,
 * followers). Every button is wired here through data-action, so nothing
 * depends on another feature having been opened first.
 */

import { t as i18nText } from '@core/i18n.js';
import { getState, saveState, addArchive, clearChatHistory, clearDiceHistory, getGmState, updateGmState } from '@core/state.js';
import { endSceneBeats, openingSessionBeats } from '../gm-tools/story-beats.js';
import { resetTalentCharges } from '@core/talent-effects.js';
import { endSceneFor, announceSceneEnd } from '@core/scene-end.js';
import { escHtml } from '@core/utils.js';
import { canActAsGM } from '@core/feature-toggles.js';
import { logRecordingEvent } from '@core/media.js';
import { showToast } from '@components/Toast.js';
import { TIMER_KINDS, TIMER_LOAD, tickAmount, applyTick, fillText } from '../timers/rules.js';
import { threatLine } from '../encounters/workspace.js';
import { clocksInPlay, campaignClocks, encountersInPlay, obligationRows, allFollowers, attentionItems } from './summary.js';

// Localised labels (keys under feature.dashboard.*).
const L = (key, fallback, params = null) => i18nText(`feature.dashboard.${key}`, params, fallback);

let container = null;
let refreshInterval = null;
let clickHandler = null;

const isGM = () => canActAsGM();
const goTo = hash => { window.location.hash = hash; };
const handOff = (key, value, hash) => { try { sessionStorage.setItem(key, value); } catch {} goTo(hash); };

// ============================================================
// RENDER
// ============================================================

function panel(id, title, body, actions = '') {
    return `
        <section class="panel" id="${id}-panel">
            <div class="panel-header">
                <h3 class="panel-title">${escHtml(title)}</h3>
                <div class="panel-actions">${actions}</div>
            </div>
            <div id="${id}">${body}</div>
        </section>`;
}

const linkBtn = (action, label, style = 'btn-ghost') => `<button type="button" class="btn btn-sm ${style}" data-action="${action}">${escHtml(label)}</button>`;

function quickAction(action, icon, label, desc, gmOnly = false) {
    if (gmOnly && !isGM()) return '';
    return `
        <button type="button" class="quick-action-btn" data-action="${action}">
            <span class="qa-icon" aria-hidden="true">${icon}</span>
            <span class="qa-label">${escHtml(label)}</span>
            <span class="qa-desc">${escHtml(desc)}</span>
        </button>`;
}

export function render(el) {
    container = el;
    const loading = `<span class="text-muted">${escHtml(L('loading', 'Loading…'))}</span>`;

    container.innerHTML = `
        <div class="dashboard-modern-layout">
            <header class="dashboard-header">
                <h1 class="page-title">${escHtml(L('theTable', 'The Table'))}</h1>
                <p class="page-sub">${escHtml(L('whereTheCampaignStandsTonight', 'Where the campaign stands tonight.'))}</p>
                <div class="dashboard-status-bar">
                    <span class="status-badge">${escHtml(isGM() ? L('roleGm', 'GM view') : L('rolePlayer', 'Player view'))}</span>
                    <span class="status-badge" id="dash-timestamp"></span>
                    <button type="button" class="btn btn-xs btn-ghost" data-action="refresh" aria-label="${escHtml(L('refresh', 'Refresh'))}">🔄</button>
                </div>
            </header>

            <div class="dashboard-stats-grid" id="dash-stats"></div>

            ${panel('dash-attention', L('needsAttention', 'Needs attention'), loading)}

            <section class="panel" id="dash-actions-panel">
                <div class="panel-header"><h3 class="panel-title">${escHtml(L('toHand', 'To hand'))}</h3></div>
                <div class="quick-actions-grid">
                    ${quickAction('end-scene', '✂️', L('endScene', 'End the scene'), L('endSceneDesc', 'Boons down to 2; once-per-scene talents back'), true)}
                    ${quickAction('new-session', '&#9707;', L('newSession', 'New Session'), L('newSessionDesc', 'Archive rolls and chat; refresh talents'), true)}
                    ${quickAction('open-encounters', '&#8224;', L('encounters', 'Encounters'), L('encountersDesc', 'Prepare or run a scene'))}
                    ${quickAction('open-timers', '&#9719;', L('timers', 'Timers'), L('timersDesc', 'Progress, threat and contest clocks'))}
                    ${quickAction('open-dice', '🎲', L('diceRoller', 'Dice Roller'), L('diceRollerDesc', 'Roll with odds shown first'))}
                    ${quickAction('open-vtt', '🌐', L('vtt', 'VTT'), L('vttDesc', 'Virtual Tabletop'))}
                    ${quickAction('open-whiteboard', '✏️', L('whiteboard', 'Whiteboard'), L('whiteboardDesc', 'Maps and visual planning'))}
                </div>
            </section>

            <div class="dashboard-main-grid">
                <div class="dashboard-left">
                    ${panel('dash-chars', L('characters', 'Characters'), loading, linkBtn('new-character', L('new', '+ New'), 'btn-primary'))}
                    ${panel('dash-timers', L('clocksInPlay', 'Clocks in play'), loading, linkBtn('open-timers', L('manage', 'Manage'), 'btn-primary'))}
                    ${panel('dash-encounters', L('encountersInPlay', 'Encounters in play'), loading, linkBtn('open-encounters', L('manage', 'Manage'), 'btn-primary'))}
                </div>
                <div class="dashboard-right">
                    ${panel('dash-factions', L('factions', '🏛️ Factions'), loading, linkBtn('open-factions', L('viewAll', 'View All'), 'btn-primary'))}
                    ${panel('dash-patrons', L('obligation', '🌟 Patrons and Obligation'), loading, linkBtn('open-patrons', L('viewAll', 'View All'), 'btn-primary'))}
                    ${panel('dash-followers-assets', L('followersAndAssets', 'Followers and assets'), loading, linkBtn('open-factions', L('manage', 'Manage'), 'btn-primary'))}
                </div>
            </div>
        </div>
    `;

    injectDashboardStyles();
    attachEvents();
    update();
    startAutoRefresh();
}

// ============================================================
// INJECT STYLES
// ============================================================

function injectDashboardStyles() {
    const styleId = 'dashboard-modern-styles';
    if (document.getElementById(styleId)) return;
    
    const styles = document.createElement('style');
    styles.id = styleId;
    styles.textContent = `
        /* Dashboard Modern Layout */
        .dashboard-modern-layout {
            display: flex;
            flex-direction: column;
            gap: 1rem;
            padding: 0.5rem 0;
        }
        
        .dashboard-header {
            display: flex;
            flex-wrap: wrap;
            justify-content: space-between;
            align-items: center;
            gap: 0.5rem;
            padding: 0.5rem 1rem;
            background: var(--bg2);
            border-radius: var(--radius);
            border: 1px solid var(--border);
        }
        
        .dashboard-status-bar {
            display: flex;
            gap: 0.8rem;
            font-size: 0.7rem;
            color: var(--text2);
            background: var(--bg3);
            padding: 0.2rem 0.8rem;
            border-radius: 20px;
        }
        
        .dashboard-status-bar .status-badge {
            display: inline-flex;
            align-items: center;
            gap: 0.3rem;
        }
        
        .dashboard-stats-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
            gap: 0.8rem;
        }
        
        .stat-card {
            background: var(--bg2);
            border: 1px solid var(--border);
            border-radius: var(--radius);
            padding: 0.8rem 0.6rem;
            text-align: center;
            transition: all 0.2s ease;
            position: relative;
            overflow: hidden;
        }
        
        .stat-card::after {
            content: '';
            position: absolute;
            top: 0;
            inset-inline: 0;
            height: 2px;
            background: linear-gradient(90deg, var(--gold), var(--gold), var(--gold));
            opacity: 0.3;
        }
        
        .stat-card:hover {
            transform: translateY(-2px);
            border-color: var(--gold);
            box-shadow: 0 4px 20px rgba(212,175,55,0.15);
        }
        
        .stat-icon {
            display: block;
            font-size: 1.8rem;
            margin-bottom: 0.2rem;
        }
        
        .stat-value {
            display: block;
            font-size: 1.6rem;
            font-weight: 700;
            color: var(--gold);
            line-height: 1.2;
        }
        
        .stat-label {
            display: block;
            font-size: 0.7rem;
            color: var(--text2);
            text-transform: uppercase;
            letter-spacing: 0.06em;
            margin-top: 0.15rem;
        }
        
        .stat-sub {
            display: block;
            font-size: 0.6rem;
            color: var(--text3);
            margin-top: 0.1rem;
        }
        
        .dashboard-main-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 1rem;
        }
        
        @media (max-width: 768px) {
            .dashboard-main-grid {
                grid-template-columns: 1fr;
            }
        }
        
        .panel {
            background: var(--bg2);
            border: 1px solid var(--border);
            border-radius: var(--radius);
            padding: 0.8rem 1rem;
        }
        
        .panel-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 0.5rem;
        }
        
        .panel-title {
            margin: 0;
            font-size: 1rem;
            font-weight: 600;
            color: var(--text);
        }
        
        .panel-actions {
            display: flex;
            gap: 0.3rem;
        }
        
        .quick-actions-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
            gap: 0.4rem;
            margin: 0.5rem 0 0.2rem;
        }
        
        .quick-action-btn {
            background: var(--bg3);
            border: 1px solid var(--border);
            border-radius: var(--radius);
            padding: 0.4rem 0.6rem;
            cursor: pointer;
            transition: all 0.2s ease;
            display: flex;
            flex-direction: column;
            align-items: center;
            text-align: center;
            color: var(--text);
            font-family: var(--font-ui);
        }
        
        .quick-action-btn:hover {
            border-color: var(--gold);
            background: var(--bg4);
            transform: translateY(-2px);
            box-shadow: 0 4px 12px rgba(0,0,0,0.2);
        }
        
        .qa-icon {
            font-size: 1.4rem;
            line-height: 1.2;
        }
        
        .qa-label {
            font-size: 0.75rem;
            font-weight: 600;
            margin: 0.1rem 0;
        }
        
        .qa-desc {
            font-size: 0.6rem;
            color: var(--text2);
        }
        
        /* Dashboard items */
        .dashboard-char-item, .dashboard-timer-item, .dashboard-encounter-item,
        .dashboard-faction-item, .dashboard-patron-item {
            padding: 0.3rem 0.4rem;
            border-bottom: 1px solid var(--border);
            display: flex;
            justify-content: space-between;
            align-items: center;
            flex-wrap: wrap;
            gap: 0.2rem 0.5rem;
            cursor: pointer;
            transition: background 0.15s;
        }
        
        .dashboard-char-item:hover, .dashboard-encounter-item:hover,
        .dashboard-faction-item:hover, .dashboard-patron-item:hover {
            background: var(--bg3);
        }
        
        .char-info, .encounter-info, .faction-info, .patron-info {
            display: flex;
            align-items: center;
            gap: 0.4rem;
            flex-wrap: wrap;
        }
        
        .char-name, .encounter-name, .faction-name, .patron-name {
            font-weight: 500;
            color: var(--text);
        }
        
        .char-detail, .encounter-location, .patron-domain {
            font-size: 0.7rem;
            color: var(--text2);
        }
        
        .char-stats, .encounter-detail {
            display: flex;
            gap: 0.4rem;
            align-items: center;
        }
        
        .char-stat {
            font-size: 0.7rem;
            padding: 0.05rem 0.3rem;
            border-radius: 12px;
            background: var(--bg3);
            color: var(--text2);
        }
        
        .char-stat.boon-high { color: var(--gold); }
        .char-stat.boon-mid { color: #8ac49a; }
        .char-stat.boon-low { color: var(--text3); }
        .char-stat.fatigue-high { color: var(--red); }
        .char-stat.fatigue-mid { color: var(--orange); }
        .char-stat.fatigue-low { color: var(--text3); }
        .char-stat.harm { color: var(--red); }
        .char-stat.vtt { color: var(--green); }
        
        .timer-info {
            display: flex;
            justify-content: space-between;
            width: 100%;
        }
        
        .timer-name {
            font-weight: 500;
            color: var(--text);
            font-size: 0.85rem;
        }
        
        .timer-progress-text {
            font-size: 0.7rem;
            color: var(--text2);
        }
        
        .timer-bar-track {
            width: 100%;
            height: 4px;
            background: var(--bg4);
            border-radius: 2px;
            overflow: hidden;
            margin: 0.15rem 0;
        }
        
        .timer-bar-fill {
            height: 100%;
            background: var(--gold);
            border-radius: 2px;
            transition: width 0.3s ease;
        }
        
        .timer-bar-fill.urgent {
            background: var(--red);
            animation: pulse-urgent 1s ease-in-out infinite;
        }
        
        @keyframes pulse-urgent {
            0%, 100% { opacity: 1; }
            50% { opacity: 0.5; }
        }
        
        .timer-actions {
            display: flex;
            gap: 0.2rem;
        }
        
        .encounter-status {
            font-size: 0.6rem;
            text-transform: uppercase;
            padding: 0.05rem 0.5rem;
            border-radius: 12px;
            font-weight: 600;
        }
        
        .encounter-status.active { background: var(--green); color: #fff; }
        .encounter-status.resolved { background: var(--gold); color: #1a1a2e; }
        .encounter-status.failed { background: var(--red); color: #fff; }
        
        .faction-standing {
            font-size: 0.6rem;
            text-transform: uppercase;
            padding: 0.05rem 0.5rem;
            border-radius: 12px;
            background: var(--bg4);
        }
        
        .faction-agenda {
            font-size: 0.7rem;
            color: var(--text2);
            flex: 1 1 100%;
            margin-top: 0.1rem;
        }
        
        .faction-timer-mini {
            font-size: 0.6rem;
            color: var(--text3);
            display: flex;
            align-items: center;
            gap: 0.4rem;
        }
        
        .timer-bar-track.mini {
            width: 60px;
            height: 3px;
        }
        
        .dash-followers-list, .dash-assets-list {
            display: flex;
            flex-direction: column;
            gap: 0.15rem;
        }
        
        .dash-follower-item, .dash-asset-item {
            display: flex;
            gap: 0.4rem;
            font-size: 0.8rem;
            align-items: center;
            padding: 0.1rem 0.2rem;
        }
        
        .follower-name, .asset-name {
            font-weight: 500;
        }
        
        .follower-cap, .asset-tier {
            background: var(--bg4);
            padding: 0.05rem 0.4rem;
            border-radius: 10px;
            font-size: 0.6rem;
            color: var(--text2);
        }
        
        .follower-state, .asset-status {
            font-size: 0.6rem;
        }

        /* Needs attention, rows as buttons, warnings */
        .dash-attention-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.35rem; }
        .dash-attention { display: flex; align-items: center; gap: 0.5rem; padding: 0.4rem 0.6rem; border-radius: 6px; background: var(--bg4); border-inline-start: 3px solid var(--text2); }
        .dash-attention.is-danger { border-inline-start-color: var(--red); }
        .dash-attention.is-warn { border-inline-start-color: var(--orange); }
        .dash-attention.is-info { border-inline-start-color: var(--gold); }
        .dash-attention-text { flex: 1; }
        .dash-row-main { all: unset; cursor: pointer; display: flex; flex-direction: column; flex: 1; min-width: 0; }
        .dash-row-main:focus-visible, .stat-card:focus-visible, .dashboard-faction-item:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }
        button.stat-card, button.dashboard-faction-item { font: inherit; color: inherit; text-align: inherit; cursor: pointer; width: 100%; }
        .dashboard-char-item.is-out { opacity: 0.6; }
        .char-stat.is-bad { color: var(--red); }
        .char-stat.is-warn { color: var(--orange); }
        .dash-load-warning { color: var(--orange); font-size: 0.85rem; margin: 0 0 0.4rem; }
        .dashboard-patron-item.is-over .patron-domain { color: var(--red); }
        .hc-link { all: unset; cursor: pointer; text-decoration: underline; }
    `;
    document.head.appendChild(styles);
}

// ============================================================
// PANELS
// ============================================================

function statCard(icon, value, label, sub = '', action = '') {
    const tag = action ? 'button type="button"' : 'div';
    const close = action ? 'button' : 'div';
    return `<${tag} class="stat-card"${action ? ` data-action="${action}"` : ''}>
        <span class="stat-icon" aria-hidden="true">${icon}</span>
        <span class="stat-value">${escHtml(String(value))}</span>
        <span class="stat-label">${escHtml(label)}</span>
        ${sub ? `<span class="stat-sub">${escHtml(sub)}</span>` : ''}
    </${close}>`;
}

function renderStats(state) {
    const timers = state.timers || [];
    const clocks = clocksInPlay(timers);
    const shelved = timers.filter(t => t.active === false).length;
    const encounters = encountersInPlay(state.encounters || []);
    const running = encounters.filter(e => e.trackerSession).length;
    const followers = allFollowers(state);
    const rolls = (state.diceHistory || []).length;
    return [
        statCard('&#10022;', (state.characters || []).length, L('characters', 'Characters'), '', 'open-characters'),
        statCard('&#9719;', clocks.length, L('clocksStat', 'Clocks in play'), shelved ? L('shelvedSub', 'Shelved: {{value0}}', { value0: shelved }) : '', 'open-timers'),
        statCard('&#8224;', encounters.length, L('encountersStat', 'Encounters'), running ? L('runningSub', 'Running: {{value0}}', { value0: running }) : '', 'open-encounters'),
        statCard('🏛️', (state.factions?.factions || []).length, L('factions_121cs', 'Factions'), '', 'open-factions'),
        statCard('&#10022;', followers.length, L('followers', 'Followers'), '', 'open-factions'),
        statCard('&#8801;', rolls, L('rolls', 'Rolls'), L('chatSub', 'Chat: {{value0}}', { value0: (state.chatMessages || []).length }), 'open-dice'),
    ].join('');
}

const ATTENTION_TEXT = {
    harm3: i => L('att.harm3', '{{value0}} is taken out (Harm 3).', { value0: i.name }),
    harm2: i => L('att.harm2', '{{value0}} is badly hurt (Harm 2).', { value0: i.name }),
    fatigueFull: i => L('att.fatigueFull', '{{value0}} has no Fatigue left to take.', { value0: i.name }),
    followersOver: i => L('att.followersOver', '{{value0}} keeps {{value1}} Followers; Tier + 1 allows {{value2}}. Delegated and Trust Followers do not count.', { value0: i.name, value1: i.value, value2: i.cap }),
    boonsOverScene: i => L('att.boonsOverScene', '{{value0}} holds {{value1}} Boons; the scene end trims them to 2.', { value0: i.name, value1: i.value }),
    obligationOver: i => L('att.obligationOver', '{{value0}} owes Obligation {{value1}}, over their capacity of {{value2}}.', { value0: i.name, value1: i.value, value2: i.cap }),
    clockNearFull: i => L('att.clockNearFull', '“{{value0}}” is one segment from full.', { value0: i.name }),
    clockNearDone: i => L('att.clockNearDone', '“{{value0}}” is one segment from done.', { value0: i.name }),
    tooManyClocks: i => L('att.tooManyClocks', 'Clocks in play: {{value0}}. Shelve some — no more than {{value1}} at once.', { value0: i.value, value1: i.cap }),
    encounterRunning: i => L('att.encounterRunning', '“{{value0}}” is under way (round {{value1}}).', { value0: i.name, value1: i.value }),
};
const LEVEL_ICON = { danger: '⛔', warn: '⚠️', info: 'ℹ️' };

function renderAttention(state) {
    const items = attentionItems(state);
    if (!items.length) return `<p class="text-muted dash-calm">${escHtml(L('allCalm', 'Nothing pressing. Everyone is on their feet and no clock is about to fill.'))}</p>`;
    return `<ul class="dash-attention-list">${items.map(i => `
        <li class="dash-attention is-${i.level}">
            <span aria-hidden="true">${LEVEL_ICON[i.level]}</span>
            <span class="dash-attention-text">${escHtml(ATTENTION_TEXT[i.key]?.(i) || i.key)}</span>
            ${i.action ? `<button type="button" class="btn btn-xs btn-ghost" data-action="${i.action}" data-id="${escHtml(String(i.id || ''))}">${escHtml(L('go', 'Go →'))}</button>` : ''}
        </li>`).join('')}</ul>`;
}

function renderCharacters(state) {
    const chars = state.characters || [];
    if (!chars.length) return `<p class="text-muted">${escHtml(L('noCharacters', 'No characters yet.'))} <button type="button" class="btn btn-xs btn-primary" data-action="new-character">${escHtml(L('makeOne', 'Make one'))}</button></p>`;
    return chars.map(c => {
        const id = escHtml(String(c.id || ''));
        const harm = Number(c.harm) || 0, fatigue = Number(c.fatigue) || 0, boons = Number(c.boons) || 0;
        const fmax = Math.max(1, Number(c.fatigueMax || c.body || 1));
        return `
            <div class="dashboard-char-item${harm >= 3 ? ' is-out' : ''}">
                <button type="button" class="dash-row-main" data-action="open-character" data-id="${id}">
                    <span class="char-name">${escHtml(c.name || L('unnamed', 'Unnamed'))}</span>
                    <span class="char-detail">${escHtml([c.heritage, c.region].filter(Boolean).join(' · '))}</span>
                </button>
                <div class="char-stats">
                    <span class="char-stat ${harm >= 2 ? 'is-bad' : ''}" title="${escHtml(L('harm', 'Harm'))}">❤️ ${harm}/3</span>
                    <span class="char-stat ${fatigue >= fmax ? 'is-bad' : ''}" title="${escHtml(L('fatigue', 'Fatigue'))}">&#9650; ${fatigue}/${fmax}</span>
                    <span class="char-stat ${boons > 2 ? 'is-warn' : ''}" title="${escHtml(L('boons', 'Boons'))}">🪙 ${boons}</span>
                    <button type="button" class="btn btn-xs btn-ghost" data-action="roll-as" data-id="${id}" aria-label="${escHtml(L('rollAs', 'Roll as {{value0}}', { value0: c.name || '' }))}">🎲</button>
                </div>
            </div>`;
    }).join('');
}

function renderTimers(state) {
    const timers = state.timers || [];
    const clocks = clocksInPlay(timers);
    const shelved = timers.filter(t => t.active === false).length;
    const full = timers.filter(t => t.active !== false && (Number(t.current) || 0) >= (Number(t.segments) || 1)).length;
    const gm = isGM();
    const foot = [shelved && L('shelvedSub', 'Shelved: {{value0}}', { value0: shelved }), full && L('fullSub', 'Full: {{value0}}', { value0: full })].filter(Boolean).join(' · ');
    const camp = campaignClocks(timers);
    const campLine = camp.length ? `<p class="text-sm dash-campaign-clocks"><strong>${escHtml(L('campaignClocks', 'Campaign:'))}</strong> ${camp.map(t => `${(TIMER_KINDS[t.kind] || TIMER_KINDS.clock).icon} ${escHtml(t.name || '')} ${Number(t.current) || 0}/${Math.max(1, Number(t.segments) || 1)}`).join(' · ')}</p>` : '';
    if (!clocks.length) return `<p class="text-muted">${escHtml(L('nothingRunningQuietSeason', 'Nothing running. Quiet season.'))}${foot ? ` ${escHtml(foot)}` : ''}</p>${campLine}`;
    return `
        ${clocks.length > TIMER_LOAD ? `<p class="dash-load-warning">⚠️ ${escHtml(L('loadWarning', 'More than {{value0}} clocks in play — shelve the ones not in this scene.', { value0: TIMER_LOAD }))}</p>` : ''}
        ${clocks.map(t => {
            const kind = TIMER_KINDS[t.kind] || TIMER_KINDS.clock;
            const segs = Math.max(1, Number(t.segments) || 1), cur = Number(t.current) || 0;
            const id = escHtml(String(t.id));
            return `
            <div class="dashboard-timer-item kind-${escHtml(t.kind || 'clock')}">
                <div class="timer-info">
                    <span class="timer-name"><span aria-hidden="true">${kind.icon}</span> ${escHtml(t.name || '')}</span>
                    <span class="timer-progress-text">${cur}/${segs}</span>
                </div>
                <div class="timer-bar-track" role="progressbar" aria-valuemin="0" aria-valuemax="${segs}" aria-valuenow="${cur}">
                    <div class="timer-bar-fill ${segs - cur <= 1 ? 'urgent' : ''}" style="width:${(cur / segs) * 100}%;"></div>
                </div>
                ${gm ? `<div class="timer-actions">
                    <button type="button" class="btn btn-xs btn-ghost" data-action="tick" data-result="clean" data-id="${id}" title="${escHtml(L('tickClean', 'Clean Success: +2'))}">+2</button>
                    <button type="button" class="btn btn-xs btn-ghost" data-action="tick" data-result="partial" data-id="${id}" title="${escHtml(L('tickPartial', 'Partial, or the GM spends Story Beats: +1'))}">+1</button>
                    <button type="button" class="btn btn-xs btn-ghost" data-action="tick" data-result="back" data-id="${id}" title="${escHtml(L('tickBack', 'Wind back one'))}">−1</button>
                    <button type="button" class="btn btn-xs btn-ghost" data-action="shelve" data-id="${id}" title="${escHtml(L('shelve', 'Shelve until it matters again'))}">⏸</button>
                </div>` : ''}
            </div>`;
        }).join('')}
        ${campLine}
        ${foot ? `<p class="text-muted text-sm">${escHtml(foot)}</p>` : ''}`;
}

function renderEncounters(state) {
    const list = encountersInPlay(state.encounters || []);
    if (!list.length) return `<p class="text-muted">${escHtml(L('noEncounters', 'Nothing in play. Open Encounters to prepare a scene.'))}</p>`;
    return list.slice(0, 5).map(e => {
        const id = escHtml(String(e.id));
        const running = !!e.trackerSession;
        const status = running ? L('statusRunning', 'Round {{value0}}', { value0: Number(e.trackerSession.round) || 1 }) : (e.status || 'draft') === 'active' ? L('statusActive', 'Active') : L('statusDraft', 'Draft');
        return `
            <div class="dashboard-encounter-item">
                <button type="button" class="dash-row-main" data-action="open-encounter" data-id="${id}">
                    <span class="encounter-name">${escHtml(e.title || e.name || L('untitled', 'Untitled'))}</span>
                    <span class="encounter-detail">${escHtml(threatLine(e.adversaries || []))}${e.location ? ` · 📍 ${escHtml(e.location)}` : ''}</span>
                </button>
                <span class="encounter-status ${running ? 'active' : ''}">${escHtml(status)}</span>
                ${isGM() ? `<button type="button" class="btn btn-xs btn-primary" data-action="run-encounter" data-id="${id}">${escHtml(running ? L('resume', 'Resume') : L('run', 'Run'))}</button>` : ''}
            </div>`;
    }).join('');
}

const STANDING = [
    [2, 'ally', 'var(--green)'], [1, 'friendly', 'var(--green)'], [0, 'neutral', 'var(--text2)'],
    [-1, 'unfriendly', 'var(--orange)'], [-Infinity, 'hostile', 'var(--red)'],
];

function renderFactions(state) {
    const factions = state.factions?.factions || [];
    if (!factions.length) return `<p class="text-muted">${escHtml(L('noFactions', 'No factions tracked. Add them under Factions & Assets.'))}</p>`;
    return factions.slice(0, 4).map(f => {
        const standing = Number(f.standing) || 0;
        const [, key, colour] = STANDING.find(([min]) => standing >= min);
        const cur = Number(f.agendaTimer?.current) || 0, segs = Math.max(1, Number(f.agendaTimer?.segments) || 6);
        return `
            <button type="button" class="dashboard-faction-item" data-action="open-faction" data-id="${escHtml(String(f.id))}">
                <span class="faction-info">
                    <span class="faction-icon" aria-hidden="true">${escHtml(f.icon || '🏛️')}</span>
                    <span class="faction-name">${escHtml(f.name || '')}</span>
                    <span class="faction-standing" style="color:${colour};">${escHtml(L(`standing.${key}`, key))}</span>
                </span>
                ${f.agenda ? `<span class="faction-agenda">${escHtml(f.agenda)}</span>` : ''}
                <span class="faction-timer-mini">&#9719; ${cur}/${segs}
                    <span class="timer-bar-track mini"><span class="timer-bar-fill" style="width:${(cur / segs) * 100}%;"></span></span>
                </span>
            </button>`;
    }).join('');
}

function renderPatrons(state) {
    const rows = obligationRows(state);
    const ledger = state.patrons?.obligation || {};
    const all = ['cosmic', 'terrestrial', 'faiths'].flatMap(k => state.patrons?.[k] || []);
    const patronName = pid => all.find(p => p.id === pid)?.name || pid;
    if (!rows.length) return `<p class="text-muted">${escHtml(L('noObligation', 'Nobody owes a patron anything yet. Obligation shows here once it is tracked.'))}</p>`;
    return rows.map(r => {
        const debts = Object.entries(ledger[r.id] || {}).filter(([, v]) => Number(v) > 0);
        return `
            <div class="dashboard-patron-item${r.over ? ' is-over' : ''}">
                <div class="patron-info">
                    <span class="patron-name">${escHtml(r.name || '')}</span>
                    <span class="patron-domain">${escHtml(L('obligationOf', 'Obligation {{value0}} of {{value1}}', { value0: r.total, value1: r.capacity }))}</span>
                </div>
                <div class="timer-bar-track mini"><div class="timer-bar-fill ${r.over ? 'urgent' : ''}" style="width:${Math.min(100, (r.total / Math.max(1, r.capacity)) * 100)}%;"></div></div>
                ${debts.length ? `<div class="patron-detail">${debts.map(([pid, v]) => `<button type="button" class="hc-link" data-action="open-patron" data-id="${escHtml(pid)}">${escHtml(patronName(pid))} ${Number(v)}</button>`).join(' · ')}</div>` : ''}
            </div>`;
    }).join('');
}

function renderFollowersAssets(state) {
    const followers = allFollowers(state);
    const assets = state.factions?.assets || [];
    if (!followers.length && !assets.length) return `<p class="text-muted">${escHtml(L('noFollowersOrAssets', 'No followers or assets.'))}</p>`;
    const loyaltyIcon = { faithful: '💚', strained: '⚠️' };
    const fitnessIcon = { ready: '✅', hurt: '🩹' };
    const assetIcon = { maintained: '✅', neglected: '⚠️' };
    return `
        ${followers.length ? `<div class="dash-followers-list">${followers.slice(0, 6).map(f => `
            <div class="dash-follower-item">
                <span class="follower-name">${escHtml(f.name || '')}</span>
                <span class="follower-cap">${escHtml(L('cap', 'Cap {{value0}}', { value0: Number(f.cap) || 1 }))}</span>
                ${f.owner ? `<span class="follower-state">${escHtml(L('with', 'with {{value0}}', { value0: f.owner }))}</span>` : ''}
                ${f.loyalty ? `<span class="follower-state">${loyaltyIcon[f.loyalty] || '💔'} ${escHtml(f.loyalty)}</span>` : ''}
                ${f.fitness ? `<span class="follower-state">${fitnessIcon[f.fitness] || '❌'} ${escHtml(f.fitness)}</span>` : ''}
            </div>`).join('')}</div>` : ''}
        ${assets.length ? `<div class="dash-assets-list">${assets.slice(0, 4).map(a => `
            <div class="dash-asset-item">
                <span class="asset-name">${escHtml(a.name || '')}</span>
                <span class="asset-tier">${escHtml(a.tier || 'Minor')}</span>
                <span class="asset-status">${assetIcon[a.status || 'maintained'] || '❌'} ${escHtml(a.status || 'maintained')}</span>
            </div>`).join('')}</div>` : ''}`;
}

// ============================================================
// UPDATE
// ============================================================

const PANELS = [
    ['dash-stats', renderStats], ['dash-attention', renderAttention], ['dash-chars', renderCharacters],
    ['dash-timers', renderTimers], ['dash-encounters', renderEncounters], ['dash-factions', renderFactions],
    ['dash-patrons', renderPatrons], ['dash-followers-assets', renderFollowersAssets],
];

export function update() {
    if (!container) return;
    const state = getState();
    for (const [id, draw] of PANELS) {
        const el = container.querySelector(`#${id}`);
        if (el) el.innerHTML = draw(state);
    }
    const stamp = container.querySelector('#dash-timestamp');
    if (stamp) stamp.textContent = L('updatedAt', 'Updated {{value0}}', { value0: new Date().toLocaleTimeString() });
}

// ============================================================
// ACTIONS
// ============================================================

function gmOnly() {
    if (isGM()) return true;
    showToast(L('gmOnly', 'Only the GM can do that.'), 'error');
    return false;
}

function endScene() {
    if (!gmOnly()) return;
    const state = getState();
    const trimmed = endSceneFor(state.characters);
    // Story Beats: up to 4 unspent carry into the next scene; the scene's spending resets.
    const gm = getGmState();
    const { bank, added } = endSceneBeats(gm.sbBank, state.characters);
    updateGmState({ sbBank: bank, sbSpentThisScene: 0 });
    saveState();
    announceSceneEnd();
    logRecordingEvent('scene', L('sceneEnded', 'Scene ended'));
    showToast(trimmed
        ? L('sceneEndTrimmed', 'Scene ended: {{value0}} Boons trimmed; once-per-scene talents refreshed.', { value0: trimmed })
        : L('sceneEndClean', 'Scene ended: once-per-scene talents refreshed.'), 'success');
    if (added) showToast(L('complicationBeats', 'Unresolved Complications add {{value0}} SB. Bank: {{value1}}.', { value0: added, value1: bank }), 'info');
}

function newSession() {
    if (!gmOnly()) return;
    const state = getState();
    const rolls = [...(state.diceHistory || [])];
    const chat = [...(state.chatMessages || [])];
    const label = prompt(L('sessionLabel', 'Label for the session you are closing:'), L('sessionDefault', 'Session {{value0}}', { value0: state.sessionId || 1 }));
    if (label === null) return;
    if (rolls.length || chat.length) {
        addArchive({ id: Date.now(), timestamp: Date.now(), label: label || L('sessionDefault', 'Session {{value0}}', { value0: state.sessionId || 1 }), rollHistory: rolls, chatHistory: chat });
        clearDiceHistory();
        clearChatHistory();
    }
    for (const c of getState().characters || []) {
        c.talentUses = resetTalentCharges(c, 'once-session');
        c.talentUses = resetTalentCharges(c, 'once-scene');
        c.songsThisScene = [];
        c.boons = Math.max(0, Math.min(2, Number(c.boons) || 0));
    }
    const beats = openingSessionBeats(getState().characters);
    updateGmState({ sbBank: beats, sbSpentThisScene: 0 });
    saveState();
    showToast(L('newSessionStarted', 'New session: the last one is archived, talents are refreshed, and the GM opens with {{value0}} SB.', { value0: beats }), 'success');
}

function tick(id, result) {
    if (!gmOnly()) return;
    const timer = (getState().timers || []).find(t => String(t.id) === String(id));
    if (!timer) return;
    const { justFilled } = applyTick(timer, tickAmount(result));
    saveState();
    logRecordingEvent('timer', `${timer.name}: ${timer.current}/${timer.segments}${justFilled ? ` — ${fillText(timer)}` : ''}`);
    if (justFilled) showToast(L('timerFull', '“{{value0}}” is full — {{value1}}', { value0: timer.name, value1: fillText(timer) }), timer.kind === 'progress' ? 'success' : 'warning');
}

function shelve(id) {
    if (!gmOnly()) return;
    const timer = (getState().timers || []).find(t => String(t.id) === String(id));
    if (!timer) return;
    timer.active = false;
    saveState();
    showToast(L('timerShelved', '“{{value0}}” shelved.', { value0: timer.name }), 'info');
}

const ACTIONS = {
    refresh: () => {},
    'end-scene': endScene,
    'new-session': newSession,
    tick: (id, btn) => tick(id, btn.dataset.result),
    shelve,
    'open-characters': () => goTo('characters'),
    'new-character': () => goTo('characters'),
    'open-character': id => handOff('fe-pending-character-editor', id, 'characters'),
    'roll-as': id => handOff('fe-pending-roll-for', id, 'dice'),
    'open-timers': () => goTo('timers'),
    'open-encounters': () => goTo('encounters'),
    'open-encounter': id => handOff('fe-pending-encounter-editor', id, 'encounters'),
    'run-encounter': id => handOff('fe-pending-combat-tracker', id, 'encounters'),
    'resume-encounter': id => handOff('fe-pending-combat-tracker', id, 'encounters'),
    'open-factions': () => goTo('factions'),
    'open-faction': id => handOff('fe-pending-faction-detail', id, 'factions'),
    'open-patrons': () => goTo('patrons'),
    'open-patron': id => handOff('fe-pending-patron-detail', id, 'patrons'),
    'open-dice': () => goTo('dice'),
    'open-vtt': () => goTo('vtt'),
    'open-whiteboard': () => goTo('whiteboard'),
};

export function attachEvents() {
    if (!container) return;
    if (clickHandler) container.removeEventListener('click', clickHandler);
    clickHandler = e => {
        const btn = e.target.closest('[data-action]');
        if (!btn || !container.contains(btn)) return;
        const run = ACTIONS[btn.dataset.action];
        if (!run) return;
        run(btn.dataset.id || '', btn);
        update();
    };
    container.addEventListener('click', clickHandler);
}

// ============================================================
// LIFECYCLE
// ============================================================

function startAutoRefresh() {
    stopAutoRefresh();
    refreshInterval = setInterval(update, 30000);
}

function stopAutoRefresh() {
    if (refreshInterval) clearInterval(refreshInterval);
    refreshInterval = null;
}

export function onActivate() {
    update();
    startAutoRefresh();
}

export function onDeactivate() {
    stopAutoRefresh();
}

export function refresh() {
    update();
}

export function destroy() {
    stopAutoRefresh();
    if (container && clickHandler) container.removeEventListener('click', clickHandler);
    clickHandler = null;
    container = null;
}

export default { render, destroy, onActivate, onDeactivate, refresh, update };
