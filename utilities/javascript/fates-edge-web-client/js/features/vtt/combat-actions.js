/**
 * Combat Actions — contextual melee/ranged/tactics panel for the VTT.
 *
 * Reads the currently-selected character (via vttStore) and surfaces ONLY
 * the combat options that character actually has: attack buttons for each
 * combat skill they've bought, named maneuvers they qualify for, and their
 * own combat-flavored Talents (passive bonuses shown as chips, active/
 * reactive ones shown as one-click buttons with use-limit tracking).
 *
 * Works for both:
 *  - Narrative / theatre-of-the-mind play: a simple Close/Near/Far/Absent
 *    range picker per target, matching the same bands the GM's Combat
 *    Tracker (encounters/combat.js) already uses.
 *  - Optional grid combat: if the GM's Combat Tracker is open for the
 *    current encounter, picking a target + range here calls
 *    combat.js's setTrackerRangeByName(), so it shows up on the GM's
 *    Range Grid too. (A literal token-drag Whiteboard sync can plug into
 *    the same bridge later — see syncRangeToTracker() below — once the
 *    Whiteboard module exposes token distances.)
 *
 * This module deliberately does NOT change how dice are rolled — it just
 * populates the existing #vtt-attr / #vtt-skill / #vtt-boons roller
 * fields (see vtt-core.js renderCommonRolls for the same pattern), so
 * "Roll & Post" keeps working exactly as before.
 *
 * ── Assumptions worth knowing about (easy to retune below) ──────────────
 * 1. Attribute pairings are defaults for this panel, not fixed rules.
 *    The core twelve skills apply under different attributes when the
 *    approach supports it; change SKILL_ATTR_MAP to suit the action.
 * 2. Weapon range dice are NOT added here. Attacks set the roller's own
 *    Weapon and Range fields, and the roller applies the one shared table
 *    (core/talent-effects.js RANGE_BONUS_TABLE) — so the bonus counts once.
 * 3. The action menu is the SRD's (7.11, 8.6, 8.11) plus the Player's
 *    Guide Sidestep Strike: rolled actions fill the roller, the rest are
 *    declared to the table in chat.
 * 4. Reactions: a PC may spend one per turn to roll defense against an
 *    adversary's pressure at DV = that adversary's Harm.
 */

import { t as i18nText } from '@core/i18n.js';
import { vttStore } from '@core/vtt-store.js';
import { q, qa } from './vtt-core.js';
import { escHtml } from '@core/utils.js';
import { isReadOnlyRole } from '@core/feature-toggles.js';
import { showToast } from '@components/Toast.js';
import { getCharacter } from '@core/state.js';
import { mountStrikeDeeper } from '../characters/strike-deeper.js';
import { isRangedClass } from '@core/talent-effects.js';
import { aimStatus, consumeAim, RANGE_BANDS, SKILL_ATTRIBUTES, actionsFor as ruleActionsFor, weaponAtRange, worsenPosition, defenseDv } from './combat-rules.js';

// Localised labels (keys under feature.vtt.combatActions.*).
const L = (key, fallback, params = null) => i18nText(`feature.vtt.combatActions.${key}`, params, fallback);
/** SRD actions with their names, costs and effects in the current language. */
const actionsFor = (skills, weaponClass) => ruleActionsFor(skills, weaponClass).map(a => ({
    ...a,
    label: L(`action.${a.id}.label`, a.label),
    costs: L(`action.${a.id}.costs`, a.costs),
    effect: L(`action.${a.id}.effect`, a.effect),
}));
const bandLabel = (key) => L(`band.${key}`, (RANGE_BANDS.find(b => b.key === key) || {}).label || key);

// ============================================================
// STATE — per-scene use tracking for active/reactive talents
// ============================================================

// Map<characterId, Map<talentName, useCount>>
const sceneUseCounts = new Map();

function getUseCount(charId, talentName) {
    return sceneUseCounts.get(charId)?.get(talentName) || 0;
}

function markUsed(charId, talentName) {
    if (!sceneUseCounts.has(charId)) sceneUseCounts.set(charId, new Map());
    const m = sceneUseCounts.get(charId);
    m.set(talentName, (m.get(talentName) || 0) + 1);
}

/** Call this from the "Scene End" button so once-per-scene talents refresh. */
export function resetCombatScene() {
    sceneUseCounts.clear();
    aims.clear();
    manualTargets.clear();
    showToast(i18nText("feature.vtt.combat-actions.combatActionsPerSceneTalentUsesReset", null, "⚔️ Combat Actions: per-scene talent uses reset."), 'info');
    renderCombatActions();
}

// ============================================================
// HELPERS
// ============================================================

function isCombatTalent(t) {
    if (!t) return false;
    const cat = (t.category || '').toLowerCase();
    if (['combat', 'defense', 'movement', 'monk-unarmed', 'rogue-thief'].includes(cat)) return true;
    const text = `${t.effect || ''} ${t.description || ''}`.toLowerCase();
    return /melee|ranged|weapon|attack|defense|harm\b|damage/.test(text);
}

function setField(selector, value) {
    const el = q(selector);
    if (!el || value === undefined) return;
    if (el.tagName === 'SELECT' && ![...(el.options || [])].some(o => o.value === String(value))) return;
    el.value = String(value);
}

// The attack last sent to the roller, so an unarmed hit (no weapon class) still
// counts as an attack. Any other prepared roll clears it.
let preparedAttack = null;

/** Fill the Quick Roller. Weapon and range go in their own fields so the roller applies them once. */
function prepareRoll(char, { attr, skill, dv, position, weaponClass = '', range = '', attack = false }) {
    preparedAttack = attack ? { charId: char.id, attr: Number(char[attr]) || 1, skill: Math.max(0, Number(char.skills?.[skill]) || 0) } : null;
    setField('#vtt-attr', Number(char[attr]) || 1);
    setField('#vtt-skill', Math.max(0, Number(char.skills?.[skill]) || 0));
    setField('#vtt-boons', 0); // spending one is a choice, and one per roll
    setField('#vtt-attack-type', weaponClass);
    setField('#vtt-range', range);
    if (dv !== undefined) setField('#vtt-dv', dv);
    if (position) setField('#vtt-pos', position);
}

function scrollToRoller() {
    const rollerPanel = q('#vtt-roll-output')?.closest('.vtt-panel, .vtt-card');
    if (rollerPanel) rollerPanel.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function flashRollerNote(text) {
    const output = q('#vtt-roll-output');
    if (output) output.innerHTML = `<span style="color:var(--text2);">⚡ ${escHtml(text)}</span>`;
}

function declare(char, text) {
    if (typeof window.sendToVTT === 'function') window.sendToVTT(text, char.name || 'Player');
    else showToast(text, 'info');
}

// ============================================================
// GM TRACKER BRIDGE (optional — narrative range sync)
// ============================================================

let combatModuleCache = null;
async function getCombatModule() {
    if (combatModuleCache) return combatModuleCache;
    try {
        combatModuleCache = await import('@features/encounters/combat.js');
        return combatModuleCache;
    } catch (e) {
        return null;
    }
}

async function getLiveTargets(selfName) {
    const combat = await getCombatModule();
    if (!combat || typeof combat.isTrackerOpen !== 'function') return [];
    try {
        if (combat.getTrackerState()?.encounterId == null) return [];
        const list = typeof combat.getLiveCombatants === 'function' ? combat.getLiveCombatants() : [];
        const bare = name => String(name || '').replace(/^👤\s*/, '').trim().toLowerCase();
        return list.filter(c => c.type !== 'player' && c.status !== 'defeated' && bare(c.name) !== bare(selfName));
    } catch (e) {
        return [];
    }
}

/**
 * Push the chosen range band to the GM's open Combat Tracker, if any.
 * No-ops silently if the Tracker isn't open or either name isn't in it —
 * this panel still works fine purely narratively either way.
 *
 * EXTENSION POINT: once the Whiteboard module can report live token
 * distance, have it call this same function (or combat.js's
 * setTrackerRangeByName directly) whenever two tokens' distance crosses
 * a band boundary, so token drags update this same range state.
 */
async function syncRangeToTracker(selfName, targetName, bandKey) {
    const combat = await getCombatModule();
    if (!combat || typeof combat.setTrackerRangeByName !== 'function') return false;
    try {
        return combat.setTrackerRangeByName(selfName, targetName, bandKey);
    } catch (e) {
        return false;
    }
}

// ============================================================
// LOCAL STATE (per-selected-character, purely UI-side)
// ============================================================

let currentTargetName = '';
let currentTargetId = '';
const aims = new Map();
const manualTargets = new Map();

function aimContext(id) {
    const tracker = combatModuleCache?.getTrackerState?.();
    const encounter = tracker?.encounterId ?? null;
    const aim = aims.get(id);
    const round = encounter === null ? (aim?.turn ?? 0) : tracker.round;
    const status = aimStatus(aim, encounter, round);
    if (status === 'expired') aims.delete(id);
    return { encounter, round, status };
}

function selectedTarget() {
    const select = q('#combat-target-select');
    return select?.selectedOptions[0]?.dataset.id || q('#aim-target')?.value.trim() || '';
}

export function resolveAim(weapon, result) {
    const char = vttStore.getSelectedCharacter();
    if (!char || !aims.has(char.id)) return '';
    const { encounter, round } = aimContext(char.id);
    const aim = aims.get(char.id);
    if (!consumeAim(aims, char.id, encounter, round, selectedTarget(), weapon)) return '';
    renderCombatActions();
    return result.successes >= result.dv
        ? L('aimHit', 'Aim vs {{name}} · base Harm 2 becomes 3 (4 with Strike Deeper).', { name: aim.name })
        : L('aimUsed', 'Aim spent against {{name}}.', { name: aim.name });
}

/**
 * After a Quick Roller attack hits, offer +1 Harm for a Boon (or Overreach).
 * `attr` and `skill` are the roller's own fields before weapon dice.
 */
export function offerStrikeDeeper(slot, { result, weapon, attr, skill, boons, posted }) {
    const char = vttStore.getSelectedCharacter();
    if (!char || isReadOnlyRole()) return;
    const unarmed = preparedAttack?.charId === char.id && preparedAttack.attr === attr && preparedAttack.skill === skill;
    mountStrikeDeeper(slot, char.id, { result, attack: !!weapon || unarmed, boonsSpent: boons }, note => {
        const fresh = getCharacter(char.id);
        vttStore.updateCharacters(vttStore.state.characters.map(c => (c.id === char.id ? fresh : c)));
        renderCombatActions();
        if (posted) declare(fresh, `🗡️ ${fresh.name} — ${note}`);
    });
}

if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('fe-combat-round', () => {
        for (const id of aims.keys()) aimContext(id);
        renderCombatActions();
    });
}
let currentRangeKey = 'near';

// ============================================================
// RENDER
// ============================================================

let unsubscribe = null;

export function renderCombatActions() {
    const container = q('#vtt-combat-actions');
    if (!container) return;

    if (unsubscribe) unsubscribe();
    unsubscribe = vttStore.subscribe('selectedCharacterId', async (id) => {
        const char = id ? vttStore.getSelectedCharacter() : null;
        if (!char) {
            container.innerHTML = `<span style="color:var(--text3);font-size:0.9rem;">Select a character to see their combat options.</span>`;
            return;
        }
        await renderForCharacter(container, char);
    });
}

const label = text => `<div style="font-size:0.7rem;color:var(--text3);text-transform:uppercase;letter-spacing:0.05em;margin-bottom:0.25rem;">${text}</div>`;

async function renderForCharacter(container, char) {
    const skills = char.skills || {};
    const talents = char.talents || [];
    const combatTalents = talents.filter(isCombatTalent);
    const passiveTalents = combatTalents.filter(t => (t.activation || 'passive') === 'passive');
    const activeTalents = combatTalents.filter(t => (t.activation || 'passive') !== 'passive');

    const targets = await getLiveTargets(char.name);
    const target = targets.find(t => String(t.id) === currentTargetId) || targets[0];
    currentTargetId = target ? String(target.id) : '';
    currentTargetName = target?.name || '';
    const { encounter, status } = aimContext(char.id);
    const aim = aims.get(char.id);
    const manual = encounter === null;
    const aimPanel = aim ? `<div role="status">🎯 ${escHtml(aim.name)} · ${escHtml(status === 'ready'
        ? L('aimReady', 'Ready this turn · base Harm 2 becomes 3')
        : L('aimWait', 'Ready next turn'))}
        ${manual ? `<button class="btn btn-sm" id="aim-advance">${escHtml(status === 'ready' ? L('aimEnd', 'End turn') : L('aimNext', 'Start next turn'))}</button>` : ''}
        </div>` : '';

    const targetOptions = targets.length
        ? targets.map(t => `<option data-id="${escHtml(String(t.id))}" value="${escHtml(t.name)}" ${t === target ? 'selected' : ''}>${escHtml(t.name)}${t.dealsHarm ? ` · Harm ${t.dealsHarm}` : ''}${t.status === 'defeated' ? ' · down' : ''}</option>`).join('')
        : `<option value="" data-i18n="feature.vtt.combat-actions.noLiveTargetsTheGMSTracker">No live targets (the GM's tracker isn't open)</option>`;

    const rangeChips = RANGE_BANDS.map(b => `
        <button class="btn btn-xs combat-range-btn" data-range="${b.key}" aria-pressed="${b.key === currentRangeKey}"
            style="background:${b.key === currentRangeKey ? b.color : 'var(--bg4)'};color:${b.key === currentRangeKey ? 'white' : 'var(--text2)'};border:none;">
            ${escHtml(bandLabel(b.key))}
        </button>`).join('');

    // Attacks: melee uses the character's melee class; ranged uses their ranged class (Medium if none).
    const rangedClass = isRangedClass(char.weaponClass) ? char.weaponClass : 'ranged';
    const attacks = [
        { skill: 'melee', icon: '⚔️', label: 'Melee', weapon: char.weaponClass && !isRangedClass(char.weaponClass) ? char.weaponClass : '' },
        { skill: 'ranged', icon: '🏹', label: 'Ranged', weapon: rangedClass },
    ].filter(a => (skills[a.skill] || 0) > 0);
    const attackButtons = attacks.map(a => {
        const at = a.weapon ? weaponAtRange(a.weapon, currentRangeKey, char.weaponTags) : null;
        const note = at ? (at.blocked ? ` — ${L('outOfReach', 'out of reach')}` : ` ${at.bonus >= 0 ? '+' : ''}${at.bonus}d`) : '';
        return `<button class="btn btn-sm ${at?.blocked ? 'btn-ghost' : 'btn-primary'} combat-attack-btn" data-skill="${a.skill}" data-weapon="${a.weapon}" style="font-size:0.85rem;"
            title="${escHtml(`${SKILL_ATTRIBUTES[a.skill]} + ${a.label} at ${currentRangeKey}${a.weapon ? ` with a ${a.weapon} weapon` : ''}`)}">
            ${a.icon} ${escHtml(a.skill === 'melee' ? L('meleeAttack', 'Melee attack') : L('rangedAttack', 'Ranged attack'))} (${skills[a.skill]})${note}</button>`;
    }).join('');

    const actions = actionsFor(skills, char.weaponClass);
    const actionButtons = actions.map(a => `
        <button class="btn btn-sm ${a.roll ? 'btn-secondary' : 'btn-ghost'} combat-action-btn" data-action="${a.id}" title="${escHtml(`${a.costs}. ${a.effect}`)}" style="font-size:0.8rem;">
            ${a.icon} ${escHtml(a.label)}${a.roll ? ' 🎲' : ''}
        </button>`).join('');

    const harm = target?.dealsHarm || 0;
    const defenseHtml = `
        <div>
            ${label(escHtml(L('reactionHeading', '🛡️ Reaction — defend against a hit')))}
            <div style="font-size:0.75rem;color:var(--text2);margin-bottom:0.3rem;">${escHtml(L('reactionRule', "One Reaction per turn (a second costs 1 Boon). Roll against DV = the adversary's Harm"))}${harm ? ` — <strong>DV ${defenseDv(harm)}</strong> for ${escHtml(target.name)}` : ''}. Success avoids the Harm, a Partial halves it, a Miss takes it.</div>
            <div style="display:flex;gap:0.3rem;flex-wrap:wrap;align-items:center;">
                <label style="font-size:0.75rem;color:var(--text2);">${escHtml(L('harm', 'Harm'))} <input type="number" id="combat-defense-harm" min="1" max="8" value="${harm || 2}" style="width:3.5rem;"></label>
                <button class="btn btn-sm btn-secondary combat-defend-btn" data-skill="athletics" data-i18n="feature.vtt.combat-actions.dodgeBodyAthletics">🏃 Dodge (Body + Athletics)</button>
                <button class="btn btn-sm btn-secondary combat-defend-btn" data-skill="melee" data-i18n="feature.vtt.combat-actions.parryBodyMelee">⚔️ Parry (Body + Melee)</button>
                <button class="btn btn-sm btn-secondary combat-defend-btn" data-skill="endurance" data-i18n="feature.vtt.combat-actions.endureBodyEndurance">🪨 Endure (Body + Endurance)</button>
            </div>
        </div>`;

    const activeButtons = activeTalents.map(t => {
        const uses = getUseCount(char.id, t.name);
        const oncePerScene = (t.useLimit || 'custom') === 'once-scene';
        const usedUp = oncePerScene && uses >= 1;
        return `<button class="btn btn-sm ${usedUp ? '' : 'btn-gold'} combat-talent-btn" data-talent="${escHtml(t.name)}"
            ${usedUp ? 'disabled' : ''} title="${escHtml(t.effect || t.description || '')}" style="font-size:0.8rem;${usedUp ? 'opacity:0.5;' : ''}">
            ⚡ ${escHtml(t.name)} ${oncePerScene ? (usedUp ? '(used)' : '(1/scene)') : ''}</button>`;
    }).join('');
    const passiveChips = passiveTalents.map(t => `
        <span class="badge" title="${escHtml(t.effect || t.description || '')}"
            style="background:var(--bg4);color:var(--text2);font-size:0.7rem;padding:0.15rem 0.5rem;border-radius:10px;border:1px solid var(--border);">🔄 ${escHtml(t.name)}</span>`).join(' ');

    container.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:0.7rem;">
            <div style="font-size:0.75rem;color:var(--text2);">${escHtml(L('turnRule', 'Each turn: 1 Action + 1 Move. No initiative — take the spotlight when the fiction offers it.'))}</div>
            <div>
                ${label(escHtml(L('targetAndRange', '📏 Target and range')))}
                <div style="display:flex;gap:0.3rem;flex-wrap:wrap;align-items:center;">
                    <select id="combat-target-select" style="font-size:0.8rem;padding:0.15rem 0.4rem;" aria-label="Target" data-i18n-attr="aria-label:feature.vtt.combat-actions.target">${targetOptions}</select>
                    ${manual && skills.ranged > 0 ? `<input id="aim-target" maxlength="80" aria-label="Aim target" placeholder="Visible target" value="${escHtml(manualTargets.get(char.id) || '')}">` : ''}
                    ${rangeChips}
                </div>
            </div>
            ${aimPanel}
            ${attackButtons ? `<div>${label(escHtml(L('attack', '⚔️ Attack')))}<div style="display:flex;gap:0.3rem;flex-wrap:wrap;">${attackButtons}</div></div>` : `<div style="color:var(--text3);font-size:0.8rem;">${escHtml(L('noCombatSkills', 'No Melee or Ranged rating yet.'))}</div>`}
            <div>${label(escHtml(L('actions', '🎯 Actions — 🎲 fills the roller, the rest are declared in chat')))}<div style="display:flex;gap:0.3rem;flex-wrap:wrap;">${actionButtons}</div></div>
            ${defenseHtml}
            ${activeButtons ? `<div>${label(escHtml(L('talentsActive', '✨ Talents (active)')))}<div style="display:flex;gap:0.3rem;flex-wrap:wrap;">${activeButtons}</div></div>` : ''}
            ${passiveChips ? `<div>${label(escHtml(L('talentsPassive', '🔄 Talents (passive — apply them when they fit)')))}<div style="display:flex;gap:0.3rem;flex-wrap:wrap;">${passiveChips}</div></div>` : ''}
        </div>
    `;

    attachActionEvents(container, char);
}

// ============================================================
// EVENTS
// ============================================================

function attachActionEvents(container, char) {
    const combatTalents = (char.talents || []).filter(isCombatTalent);

    container.querySelector('#aim-target')?.addEventListener('input', e => manualTargets.set(char.id, e.target.value));
    container.querySelector('#aim-advance')?.addEventListener('click', () => {
        const aim = aims.get(char.id);
        if (aim && aim.encounter === null) aim.turn++;
        renderForCharacter(container, char);
    });
    container.querySelector('#combat-target-select')?.addEventListener('change', (e) => {
        currentTargetId = e.target.selectedOptions[0].dataset.id;
        currentTargetName = e.target.value;
        renderForCharacter(container, char);
    });

    container.querySelectorAll('.combat-range-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            currentRangeKey = btn.dataset.range;
            setField('#vtt-range', currentRangeKey);
            if (currentTargetName) {
                const synced = await syncRangeToTracker(char.name, currentTargetName, currentRangeKey);
                showToast(synced
                    ? L('rangeSynced', "📏 Range to {{value0}}: {{value1}} (synced to the GM's tracker).", { value0: currentTargetName, value1: bandLabel(currentRangeKey) })
                    : L('rangeNarrative', "📏 Range to {{value0}}: {{value1}} (narrative — the GM's tracker isn't linked).", { value0: currentTargetName, value1: bandLabel(currentRangeKey) }), 'info');
            }
            await renderForCharacter(container, char);
        });
    });

    container.querySelectorAll('.combat-attack-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const skill = btn.dataset.skill;
            const weapon = btn.dataset.weapon || '';
            const at = weapon ? weaponAtRange(weapon, currentRangeKey, char.weaponTags) : null;
            prepareRoll(char, { attr: SKILL_ATTRIBUTES[skill], skill, weaponClass: weapon, range: weapon ? currentRangeKey : '', attack: true });
            flashRollerNote(`${skill} attack prepared${currentTargetName ? ` vs ${currentTargetName}` : ''} at ${currentRangeKey}${at ? (at.blocked ? ' — your weapon cannot reach that band' : ` (${at.bonus >= 0 ? '+' : ''}${at.bonus}d applied by the roller)`) : ''}. The GM sets DV and Position.`);
            scrollToRoller();
        });
    });

    container.querySelectorAll('.combat-action-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const action = actionsFor(char.skills || {}, char.weaponClass).find(a => a.id === btn.dataset.action);
            if (!action) return;
            if (action.id === 'aim') {
                const { encounter, round } = aimContext(char.id);
                const target = selectedTarget();
                const name = currentTargetName || target;
                if (!target) return showToast(L('aimChoose', 'Choose a visible target first.'), 'warning');
                if (aims.has(char.id)) return showToast(L('aimOnce', 'Aim is already pending.'), 'info');
                aims.set(char.id, { target, name, encounter, round, turn: round });
                declare(char, `🎯 ${char.name} — ${action.label} → ${name} (${action.costs}). ${action.effect}`);
                renderForCharacter(container, char);
                return;
            }
            if (!action.roll) {
                declare(char, `${action.icon} ${char.name || L('aCharacter', 'A character')} — ${action.label} (${action.costs}): ${action.effect}`);
                return;
            }
            const isAttack = ['charge', 'skirmish', 'sidestep'].includes(action.id);
            const weapon = !isAttack ? '' : action.id === 'skirmish' ? (isRangedClass(char.weaponClass) ? char.weaponClass : 'ranged') : (char.weaponClass && !isRangedClass(char.weaponClass) ? char.weaponClass : '');
            const position = action.worsens ? worsenPosition(q('#vtt-pos')?.value || 'controlled') : undefined;
            prepareRoll(char, { ...action.roll, position, weaponClass: weapon, range: weapon ? currentRangeKey : '', attack: isAttack });
            flashRollerNote(`${action.label} (${action.costs}): ${action.effect}`);
            declare(char, `${action.icon} ${char.name || L('aCharacter', 'A character')} — ${action.label} (${action.costs})${currentTargetName ? ` → ${currentTargetName}` : ''}.`);
            scrollToRoller();
        });
    });

    container.querySelectorAll('.combat-defend-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const harm = Number(container.querySelector('#combat-defense-harm')?.value) || 1;
            const skill = btn.dataset.skill;
            prepareRoll(char, { attr: 'body', skill, dv: defenseDv(harm) });
            flashRollerNote(L('reactionPrepared', 'Reaction prepared: Body + {{value0}} vs DV {{value1}} (Harm {{value2}}). Success avoids it, a Partial halves it (round up), a Miss takes it — then Armor converts.', { value0: skill, value1: defenseDv(harm), value2: harm }));
            scrollToRoller();
        });
    });

    container.querySelectorAll('.combat-talent-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const name = btn.dataset.talent;
            const talent = combatTalents.find(t => t.name === name);
            if (!talent) return;
            if ((talent.useLimit || 'custom') === 'once-scene' && getUseCount(char.id, name) >= 1) {
                showToast(i18nText("feature.vtt.combat-actions.valueHasAlreadyBeenUsedThisScene", { value0: name }, "{{value0}} has already been used this scene."), 'warning');
                return;
            }
            markUsed(char.id, name);
            showToast(i18nText("feature.vtt.combat-actions.valueValue", { value0: name, value1: talent.effect || talent.description || i18nText('common.activated', null, 'Activated.') }, "⚡ {{value0}}: {{value1}}"), 'success');
            renderForCharacter(container, char);
        });
    });
}

export default { renderCombatActions, resetCombatScene };
