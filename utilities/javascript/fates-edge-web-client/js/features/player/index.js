/**
 * Player view: one phone screen for a player at the table.
 *
 * The character's condition (Harm, Fatigue, Boons, their path's track,
 * Complications), the scene as the table sees it (scene tags and clocks in
 * play), one-tap rolls for every skill, the last few rolls, and what the
 * character can call on (talents, rites, spells...). Editing stays in the
 * full sheet; this page reads, and rolls.
 *
 * Rolls go through the character roller's rollForCharacter(), so history,
 * Boons, Fatigue-as-Boon, talent charges, Story Beats to the GM and the VTT
 * post all behave exactly as on the Dice page.
 */
import { t } from '../../core/i18n.js';
import { getState, getCharacters, getCharacter } from '../../core/state.js';
import { escHtml } from '../../core/utils.js';
import { isConnectedToServer, getRoomCode } from '../../core/websocket.js';
import { isReadOnlyRole } from '../../core/feature-toggles.js';
import { rollForCharacter, calculateDicePool } from '../characters/roller.js';
import { characterHeritageSummary, hasStance } from '../characters/heritage-rules.js';
import { strikeDeeperOptions, strikeDeeperHtml, payStrikeDeeper, isAttackSkill } from '../characters/strike-deeper.js';
import { characterTracks, canAct, skillRows, abilityGroups, complications, sceneSummary, recentRolls } from './summary.js';

const PICK_KEY = 'fates-edge-player-character';
const ROLL_KEY = 'fates-edge-player-roll';
const REFRESH_MS = 5000;
const POSITIONS = ['desperate', 'controlled', 'dominant'];
const DVS = [2, 3, 4, 5];
const STANCES = ['', 'with', 'against'];
const OUTCOME_ICON = { clean: '✅', success_sb: '⚡', partial: '⚠️', miss: '❌' };

let container = null;
let timer = null;
let lastRoll = null;

const P = (key, fallback, params = null) => t(`player.${key}`, params, fallback);

function readJSON(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: not remembered */ }
}

function selectedCharacter() {
    const chars = getCharacters();
    let id;
    try { id = localStorage.getItem(PICK_KEY); } catch { /* ignore */ }
    return chars.find(c => c.id === id) || chars[0] || null;
}

function rollSettings(c) {
    const s = readJSON(ROLL_KEY, {});
    return {
        position: POSITIONS.includes(s.position) ? s.position : 'controlled',
        dv: DVS.includes(Number(s.dv)) ? Number(s.dv) : 3,
        boons: Math.min(Math.max(0, Number(s.boons) || 0), Number(c?.boons) || 0),
        stance: hasStance(c) && STANCES.includes(s.stance) ? s.stance : '',
    };
}

const pips = (value, max) => Array.from({ length: max }, (_, i) =>
    `<span class="player-pip${i < value ? ' is-on' : ''}"></span>`).join('');

const PHYSICAL = new Set(['melee', 'ranged', 'athletics']);

/** The dice this roll would really get — the same inputs rollForCharacter() passes. */
function dicePool(c, row, s) {
    try {
        const shortfall = Math.max(0, s.boons - (Number(c.boons) || 0));
        return calculateDicePool(row.attrValue, row.rating, {
            fatigue: (Number(c.fatigue) || 0) + shortfall, fatigueMax: Number(c.body) || 1, harm: Number(c.harm) || 0,
            position: s.position, boonDice: s.boons, character: c, attrKey: row.attr, skillKey: row.key,
            armorType: c.armorType || null, weaponClass: c.weaponClass || null, weaponTags: c.weaponTags || null,
            shieldType: c.shieldType || null, physicalSkill: PHYSICAL.has(row.key),
            heritageStance: s.stance,
        }).pool;
    } catch {
        return row.pool;
    }
}

function outcomeLabel(outcome) {
    return P(`outcome.${outcome}`, { clean: 'Clean success', success_sb: 'Success, with a twist', partial: 'Partial', miss: 'Miss' }[outcome] || outcome);
}

// ── Sections ────────────────────────────────────────────────

function conditionHtml(c) {
    const tracks = characterTracks(c);
    const comps = complications(c);
    return `
        <dl class="player-tracks">
            ${tracks.map(tr => `
            <div class="player-track${tr.full && tr.key !== 'boons' ? ' is-full' : ''}">
                <dt>${escHtml(P(`track.${tr.key}`, tr.key))}</dt>
                <dd><span class="player-pips" aria-hidden="true">${pips(tr.value, tr.max)}</span> <span>${tr.value}/${tr.max}</span></dd>
            </div>`).join('')}
        </dl>
        ${canAct(c) ? '' : `<p class="player-alert" role="status">${escHtml(P('incapacitated', 'Harm 3: {{value0}} cannot act until treated.', { value0: c.name || P('unnamed', 'Unnamed') }))}</p>`}
        <dl class="player-stats">${['body', 'wits', 'spirit', 'presence'].map(key => `<div><dt>${escHtml(t(`player.${key}`))}</dt><dd>${escHtml(String(c[key] ?? 1))}</dd></div>`).join('')}</dl>
        ${comps.length ? `<p class="player-comps"><strong>${escHtml(P('complications', 'Complications'))}:</strong> ${comps.map(escHtml).join(' · ')}</p>` : ''}`;
}

function sceneHtml(state) {
    const { tags, clocks } = sceneSummary(state);
    if (!tags.length && !clocks.length) return `<p class="text-muted">${escHtml(P('sceneQuiet', 'No scene tags or clocks in play.'))}</p>`;
    return `
        ${tags.length ? `<ul class="player-tags">${tags.map(tag => `<li>${escHtml(tag)}</li>`).join('')}</ul>` : ''}
        ${clocks.map(k => `
        <div class="player-clock">
            <span class="player-clock-name">${escHtml(k.name)}</span>
            <span class="player-pips" role="img" aria-label="${escHtml(`${k.current}/${k.segments}`)}">${pips(k.current, k.segments)}</span>
        </div>`).join('')}`;
}

function rollHtml(c) {
    const s = rollSettings(c);
    // Spectators watch; they don't roll for anyone (isReadOnlyRole).
    const spectator = isReadOnlyRole();
    const able = canAct(c) && !spectator;
    const opt = (list, cur, label) => list.map(v => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${escHtml(label(v))}</option>`).join('');
    return `
        <div class="player-roll-controls">
            <label>${escHtml(P('position', 'Position'))}
                <select data-roll-setting="position">${opt(POSITIONS, s.position, p => P(`positions.${p}`, p[0].toUpperCase() + p.slice(1)))}</select></label>
            <label>${escHtml(P('dv', 'DV'))}
                <select data-roll-setting="dv">${opt(DVS, s.dv, v => String(v))}</select></label>
            <label>${escHtml(P('spendBoons', 'Boons to spend'))}
                <select data-roll-setting="boons">${opt(Array.from({ length: (Number(c.boons) || 0) + 1 }, (_, i) => i), s.boons, v => String(v))}</select></label>
            ${hasStance(c) ? `<label>${escHtml(P('stance', 'How you go about it'))}
                <select data-roll-setting="stance">${opt(STANCES, s.stance, v => P(`stances.${v || 'neither'}`, { with: "Your people's way: +1 Position", against: 'Against the grain: −1 Position' }[v] || 'Neither (most rolls)'))}</select></label>` : ''}
        </div>
        ${hasStance(c) ? `<p class="text-muted text-sm">${escHtml(characterHeritageSummary(c))}</p>` : ''}
        <div class="player-skill-grid">
            ${skillRows(c).map(r => ({ ...r, pool: dicePool(c, r, s) })).map(r => `
            <button type="button" class="btn player-skill" data-roll-skill="${r.key}" ${able ? '' : 'disabled'}
                aria-label="${escHtml(P('rollSkill', 'Roll {{value0}}: {{value1}} dice', { value0: P(`skills.${r.key}`, r.key), value1: r.pool }))}">
                <span class="player-skill-name">${escHtml(P(`skills.${r.key}`, r.key[0].toUpperCase() + r.key.slice(1)))}</span>
                <span class="player-skill-pool">${r.pool}d</span>
            </button>`).join('')}
        </div>
        ${spectator ? `<p class="text-muted text-sm">${escHtml(P('spectatorNoRoll', 'Spectators can watch the table but not roll.'))}</p>` : ''}
        <div id="player-last-roll" aria-live="polite">${lastRollHtml()}</div>`;
}

/** After a hit, the offer to pay for +1 Harm, or what was paid. */
function strikeHtml(r) {
    if (r.strikeNote) return `<span class="text-sm">🗡️ ${escHtml(r.strikeNote)}</span>`;
    if (isReadOnlyRole()) return '';
    return strikeDeeperHtml(strikeDeeperOptions(getCharacter(r.characterId), r.strike));
}

function lastRollHtml() {
    if (!lastRoll) return '';
    const r = lastRoll;
    const dice = Array.isArray(r.dice) ? r.dice.join(' ') : '';
    return `<div class="player-result outcome-${escHtml(r.outcome || '')}">
        <strong>${OUTCOME_ICON[r.outcome] || ''} ${escHtml(outcomeLabel(r.outcome))}</strong>
        <span>${escHtml(P('resultLine', '{{value0}} successes against DV {{value1}}', { value0: r.successes ?? 0, value1: r.dv ?? '' }))}</span>
        ${dice ? `<span class="text-muted text-sm">${escHtml(dice)}</span>` : ''}
        ${r.storyBeats > 0 ? `<span class="text-sm">${escHtml(P('sbToGm', '{{value0}} Story Beats to the GM', { value0: r.storyBeats }))}</span>` : ''}
        ${strikeHtml(r)}
    </div>`;
}

function historyHtml(state) {
    const rows = recentRolls(state, 5);
    if (!rows.length) return `<p class="text-muted">${escHtml(P('noRolls', 'No rolls yet.'))}</p>`;
    return `<ol class="player-history">${rows.map(r => `
        <li><span>${OUTCOME_ICON[r.outcome] || ''} <strong>${escHtml(r.who)}</strong> ${escHtml(r.skill)}</span>
        <span class="text-muted">${escHtml(outcomeLabel(r.outcome))} · ${r.successes}/${r.dv}</span></li>`).join('')}</ol>`;
}

function abilitiesHtml(c) {
    const groups = abilityGroups(c);
    if (!groups.length) return `<p class="text-muted">${escHtml(P('noAbilities', 'No talents or magic on the sheet yet.'))}</p>`;
    return groups.map(g => `
        <details class="player-abilities" ${g.key === 'talents' ? '' : 'open'}>
            <summary>${escHtml(P(`abilities.${g.key}`, g.key))} <span class="text-muted">(${g.items.length})</span></summary>
            <ul>${g.items.map(i => `<li>${escHtml(i)}</li>`).join('')}</ul>
        </details>`).join('');
}

// ── Render ──────────────────────────────────────────────────

function liveSections() {
    const state = getState();
    const c = selectedCharacter();
    const set = (sel, html) => { const el = container?.querySelector(sel); if (el) el.innerHTML = html; };
    set('#player-scene', sceneHtml(state));
    set('#player-history', historyHtml(state));
    if (c) set('#player-condition', conditionHtml(c));
}

function characterSections(c) {
    if (!c) return '';
    return `
        <section class="panel" aria-labelledby="player-condition-title">
            <h2 id="player-condition-title">${escHtml(c.name || P('unnamed', 'Unnamed'))}</h2>
            <div id="player-condition">${conditionHtml(c)}</div>
            <button type="button" class="btn btn-gold" id="player-edit">${escHtml(t('player.openSheet'))}</button>
        </section>
        <section class="panel" aria-labelledby="player-roll-title">
            <h2 id="player-roll-title">${escHtml(P('rollTitle', 'Roll'))}</h2>
            <div id="player-roll">${rollHtml(c)}</div>
        </section>
        <section class="panel" aria-labelledby="player-abilities-title">
            <h2 id="player-abilities-title">${escHtml(P('abilitiesTitle', 'Talents and magic'))}</h2>
            ${abilitiesHtml(c)}
        </section>`;
}

export function render(el) {
    container = el;
    const chars = getCharacters();
    const char = selectedCharacter();
    const state = getState();
    el.innerHTML = `<div class="player-home">
        <p class="player-eyebrow">FATE’S EDGE · ${escHtml(t('player.edition'))}</p>
        <h1>${escHtml(t('player.ready'))}</h1>
        <section class="panel player-connection">
            <p>${escHtml(isConnectedToServer() ? `${t('player.connected')} · ${getRoomCode() || ''}` : t('player.offline'))}</p>
            ${isConnectedToServer() ? '' : `<a class="btn" href="#settings">${escHtml(t('player.join'))}</a>`}
        </section>
        ${chars.length ? `<section class="panel">
            <label for="player-character">${escHtml(t('player.choose'))}</label>
            <select id="player-character">${chars.map(c => `<option value="${escHtml(c.id)}" ${c.id === char?.id ? 'selected' : ''}>${escHtml(c.name || t('player.unnamed'))}</option>`).join('')}</select>
        </section>` : `<section class="panel"><p>${escHtml(t('player.empty'))}</p><a class="btn" href="#characters">${escHtml(t('player.manage'))}</a></section>`}
        ${characterSections(char)}
        <section class="panel" aria-labelledby="player-scene-title">
            <h2 id="player-scene-title">${escHtml(P('sceneTitle', 'The scene'))}</h2>
            <div id="player-scene">${sceneHtml(state)}</div>
        </section>
        <section class="panel" aria-labelledby="player-history-title">
            <h2 id="player-history-title">${escHtml(P('historyTitle', 'Recent rolls'))}</h2>
            <div id="player-history">${historyHtml(state)}</div>
        </section>
        <div class="player-shortcuts">
        ${[['dice', 'roll'], ['vtt', 'table'], ['docs', 'rules'], ['characters', 'manage']].map(([route, key]) => `<a class="panel" href="#${route}">${escHtml(t(`player.${key}`))} <span aria-hidden="true">→</span></a>`).join('')}
        </div>
        <a href="?view=full#home">${escHtml(t('player.full'))}</a>
        </div>`;
    attachEvents();
    // A phone opens here, not on Home, so a first visit gets the intro here.
    if (!chars.length && !state.app?.welcomeSeen) import('../home/index.js').then(home => home.checkWelcomeOverlay()).catch(() => {});
}

function attachEvents() {
    const el = container;
    if (!el || el.dataset.playerBound === '1') return;
    el.dataset.playerBound = '1';
    el.addEventListener('change', e => {
        if (e.target.id === 'player-character') {
            try { localStorage.setItem(PICK_KEY, e.target.value); } catch { /* ignore */ }
            lastRoll = null;
            render(el);
            return;
        }
        const setting = e.target.dataset.rollSetting;
        if (setting) {
            writeJSON(ROLL_KEY, { ...readJSON(ROLL_KEY, {}), [setting]: e.target.value });
            // Position and Boons change the dice; redraw the buttons, keep focus on the control.
            const c = selectedCharacter();
            const roll = el.querySelector('#player-roll');
            if (c && roll) {
                roll.innerHTML = rollHtml(c);
                roll.querySelector(`[data-roll-setting="${setting}"]`)?.focus();
            }
        }
    });
    el.addEventListener('click', async e => {
        if (e.target.closest('#player-edit')) {
            const c = selectedCharacter();
            if (!c) return;
            const { openEditor } = await import('../characters/editor.js');
            await openEditor(c.id);
            return;
        }
        const strike = e.target.closest('[data-strike-deeper]');
        if (strike && lastRoll) {
            if (isReadOnlyRole()) return;
            const note = payStrikeDeeper(lastRoll.characterId, strike.dataset.strikeDeeper, lastRoll.strike);
            if (note) {
                lastRoll = { ...lastRoll, strikeNote: note };
                window.sendToVTT?.(`🗡️ ${lastRoll.characterName} — ${note}`, lastRoll.characterName);
            }
            render(el);
            return;
        }
        const btn = e.target.closest('[data-roll-skill]');
        if (!btn) return;
        const c = selectedCharacter();
        if (!c || isReadOnlyRole()) return;
        const s = rollSettings(c);
        const result = rollForCharacter(c.id, { skillKeyName: btn.dataset.rollSkill, dv: s.dv, position: s.position, boons: s.boons, heritageStance: s.stance });
        if (!result) return;
        lastRoll = { ...result, strike: { result: { successes: result.successes, dv: result.dv }, attack: isAttackSkill(btn.dataset.rollSkill), boonsSpent: s.boons } };
        // Boons spent are gone, and how they went about it was for this roll only.
        if (s.boons || s.stance) writeJSON(ROLL_KEY, { ...readJSON(ROLL_KEY, {}), boons: 0, stance: '' });
        const fresh = getCharacter(c.id);
        const roll = el.querySelector('#player-roll');
        if (roll && fresh) roll.innerHTML = rollHtml(fresh);
        liveSections();
    });
}

export function onActivate() {
    stopRefresh();
    // Other players' rolls, the GM's clocks and tags arrive by sync; keep
    // the read-only sections current without touching the roll controls.
    timer = setInterval(() => { if (container?.isConnected) liveSections(); }, REFRESH_MS);
}

function stopRefresh() {
    if (timer) clearInterval(timer);
    timer = null;
}

export function onDeactivate() { stopRefresh(); }
export function refresh() { if (container) render(container); }
export function destroy() { stopRefresh(); container = null; lastRoll = null; }

export default { render, onActivate, onDeactivate, refresh, destroy };
