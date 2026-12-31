/**
 * Combat Tracker - Side-based turn order, obstacle tracking, and timer tracking
 * Integrated with Factions, Rivals, Followers, Assets, Patrons, and Bestiary
 * ✅ Supports TL 1-10, Class I-X, sb_spends
 * ✅ Shared GM Story Beat bank with bestiary.js
 * ✅ Keyboard shortcuts: Space = next turn, R = reset timer
 * ✅ Cleaner UI with creature-specific SB moves
 * ✅ Import from Bestiary via searchable modal
 * ✅ Armor auto‑conversion (Essentials §2.4 & §A.7)
 * ✅ Weapon range rules: melee vs ranged vs Reach-tagged weapons
 * ✅ SRD turn model: no initiative. The spotlight follows the fiction; each
 *    PC has one Action + Move and one Reaction per turn. Adversaries take no
 *    turns — they press through narrated pressure and SB moves, and a PC may
 *    spend a Reaction to roll defense at DV = the adversary's Harm.
 * ✅ Adversaries use Resilience (3 / 8 / 8 per phase / puzzle), a Fatigue
 *    track and an Armor Step, resolved by encounters/resolution.js.
 * ✅ Obstacles (terrain, traps, doors, hazards) are tracked separately from
 *    combatants — they can have Harm/status like anything else, but they
 *    never appear in turn order and are never "active".
 */

import { moveLabel } from './npc-rules.js';
import { t as i18nText } from '@core/i18n.js';
import { getState, saveState } from '@core/state.js';
import { showToast } from '@components/Toast.js';
import { escHtml, generateId } from '@core/utils.js';
import { loadBestiaryData, getCreatureDescription } from './bestiary.js';
import { isConnectedToServer, sendEvent } from '@core/websocket.js';
import { logToSession, addVTTEvent } from '@features/gm-tools/index.js';
import { canActAsGM } from '@core/feature-toggles.js';
import { resolveObjectiveType, isCombatType, DEFAULT_OBJECTIVE_TYPE } from '@core/objective-types.js';
import { logRecordingEvent } from '@core/media.js';
import { snapshotSession, canResume, parseTrackAmount } from './workspace.js';
import { fitFoe, fitFoes, fitSummary, fitsParty } from './fight-scaling.js';
import { translator, fitLines } from './labels.js';
import { TIMER_KINDS, normalizeTimer, tickAmount, applyTick, fillText } from '../timers/rules.js';
import { convertHit, adversaryTrack, characterTrack, hitAdversary, hitCharacter, fatigueAdversary, restoreResilience, armorStep, ARMOR_STEPS, HARM_LEVEL_TEXT } from './resolution.js';

// Localised labels (keys under feature.encounters.tracker.*).
const L = (key, fallback, params = null) => i18nText(`feature.encounters.tracker.${key}`, params, fallback);

// NOTE: combatant.type ('player'|'adversary') is the *role* field, pre-existing
// and unrelated to the objective type below — kept separate to avoid a naming
// collision. Each combatant/clock carries its own `objectiveType` (an
// OBJECTIVE_TYPES id), inherited from the encounter's `type` when the
// combatant is added. Missing/unrecognized objectiveType == 'combat', for
// exact back-compat with every encounter saved before this feature existed.
//
// Obstacles live in a separate array (`obstacles`, not `combatants`) — a
// wall, trap, door or hazard has Harm/status worth tracking, but it never
// takes a turn, so it was never a great fit for a list that's fundamentally
// "who's up next". Splitting them out is what lets that list mean exactly
// what it says.

// ============================================================
// ROUNDS — spotlight, not initiative (SRD 8.1 and Reactions)
// ============================================================
// There are no phases. A round is a pass of the spotlight: each PC takes a
// turn (1 Action + 1 Move) when the fiction says so, and has one Reaction to
// spend against adversary pressure. "New round" clears both marks.
// `turnPhase` stays in saved sessions as 'players' for compatibility only.
function phaseLabel() {
    return `Round ${round}`;
}
function combatantsInPhase() {
    return combatants.filter(c => c.type === 'player' && !c.acted);
}

// Keep the generic harm/maxHarm bar (read by the VTT mini tracker and the
// non-combat clocks) in step with the SRD tracks.
function syncBar(c) {
    if (c.type === 'player' && c.harmLevel !== undefined) { c.harm = c.harmLevel; c.maxHarm = 3; }
    else if (c.type === 'adversary' && c.resilienceMax !== undefined && !c.puzzle) { c.harm = c.resilienceMax - c.resilience; c.maxHarm = c.resilienceMax; }
    else if (c.puzzle) { c.harm = 0; c.maxHarm = 1; }
}

function syncEntry(c) { syncBar(c); return c; }

// Give older saved entries the SRD tracks (one-time, on load).
function migrateEntry(c) {
    if (!isCombatType(c.objectiveType)) return c;
    if (c.type === 'adversary' && c.resilienceMax === undefined) {
        const track = adversaryTrack({ ...c, armor: c.armorType });
        Object.assign(c, track, { resilience: Math.max(0, track.resilienceMax - (c.harm || 0)) || (track.puzzle ? 0 : track.resilienceMax), fatigue: Math.min(c.fatigue || 0, track.fatigueMax - 1) });
    }
    if (c.type === 'player' && c.harmLevel === undefined) {
        Object.assign(c, characterTrack({ body: 2, armor: c.armorType }), { harmLevel: Math.min(3, c.harm || 0), fatigue: c.fatigue || 0 });
    }
    syncBar(c);
    return c;
}

/**
 * Range bands are the GM's call, not a shared table anyone at the table can
 * nudge — mirrors the rest of the app's GM-only gating (see feature-toggles.js:
 * role restrictions only apply in a connected multiplayer session; solo/local
 * play has no GM/player distinction, so it's always allowed there).
 */
function canSetRange() {
    return canActAsGM();
}

let modal = null;
let trackerGeneration = 0;
let trackerHiddenSiblings = null;
let currentEncounterId = null;
let combatants = [];
let obstacles = [];
let round = 0;
let turnPhase = 'players'; // kept in saved sessions for compatibility; rounds use the spotlight
// Scene timers live in the shared Timers store (state.timers), linked to the
// encounter by encounterId — one place for every clock, on the VTT too.
function sceneTimers() {
    return (getState().timers || []).filter(tm => String(tm.encounterId ?? '') === String(currentEncounterId));
}
function primaryTimer() {
    const list = sceneTimers();
    return list.find(tm => tm.active !== false && (tm.current || 0) < (tm.segments || 1)) || list.find(tm => tm.active !== false) || null;
}
// Saved sessions keep a mirror of the main timer (older readers expect it).
function timerMirror() {
    const tm = primaryTimer();
    return tm ? { timerName: tm.name, timerSegments: tm.current || 0, timerMax: tm.segments || 1 } : { timerName: 'No timer', timerSegments: 0, timerMax: 1 };
}
function tickSceneTimer(id, result) {
    const tm = (getState().timers || []).find(x => x.id === id);
    if (!tm) return;
    Object.assign(tm, normalizeTimer(tm));
    const { justFilled } = applyTick(tm, tickAmount(result));
    saveState();
    addLog(justFilled ? 'warning' : 'info', `${tm.name}: ${tm.current}/${tm.segments}${justFilled ? ` — full: ${fillText(tm)}` : ''}`);
    if (justFilled) showToast(i18nText("feature.encounters.combat.valueIsFullValue", { value0: tm.name, value1: fillText(tm) }, "⏱️ {{value0}} is full — {{value1}}"), tm.kind === 'progress' ? 'success' : 'warning');
    renderTracker();
}
function addSceneTimer() {
    const name = prompt(i18nText("feature.encounters.combat.timerNameEGReinforcementsArriveBreak", null, "Timer name (e.g. \"Reinforcements arrive\", \"Break the door\"):"), 'Reinforcements arrive');
    if (!name) return;
    const kindAliases = { amenaza: 'threat', progreso: 'progress', contienda: 'contest', reloj: 'clock' };
    const kindRaw = (prompt(i18nText("feature.encounters.combat.kindThreatFillsDangerArrivesOrProgress", null, "Kind — threat (fills: danger arrives) or progress (fills: they succeed):"), 'threat') || 'threat').trim().toLowerCase();
    const kind = kindAliases[kindRaw] || kindRaw;
    const segments = Math.max(1, Math.min(24, parseInt(prompt(i18nText("feature.encounters.combat.segments468", null, "Segments (4, 6, 8…):"), '6'), 10) || 6));
    const consequence = prompt(i18nText("feature.encounters.combat.whenItFills", null, "When it fills…"), '') || '';
    const state = getState();
    (state.timers ||= []).push(normalizeTimer({ id: generateId('timer_'), name: name.trim().slice(0, 100), kind: TIMER_KINDS[kind] ? kind : 'threat', segments, current: 0, active: true, consequence: consequence.trim().slice(0, 200), encounterId: currentEncounterId }));
    saveState();
    addLog('info', `Timer added: ${name} [${segments}]`);
    renderTracker();
}
// One-time: an older saved session's built-in timer becomes a real timer.
function migrateSessionTimer(session, encounter) {
    if (!session || sceneTimers().length) return;
    const used = (session.timerSegments || 0) > 0 || (session.timerName && !/^(Combat Timer|Scene timer|No timer)$/.test(session.timerName));
    if (!used) return;
    const state = getState();
    (state.timers ||= []).push(normalizeTimer({ id: generateId('timer_'), name: session.timerName || `${encounter.title}: timer`, kind: 'threat', segments: session.timerMax || 6, current: session.timerSegments || 0, active: true, encounterId: encounter.id }));
    saveState();
}
let combatLog = [];
let keyHandler = null;

let rangeMap = {};
let rangeGridOpen = false;
let currentEncounterObjectiveType = DEFAULT_OBJECTIVE_TYPE;
// GM-supplied Timer/Tick label overrides for the 'custom' objective type,
// inherited from the encounter and stamped onto new combatants the same
// way currentEncounterObjectiveType is — see objective-types.js.
let currentEncounterCustomLabel = '';
let currentEncounterCustomTickLabel = '';

// ============================================================
// SHARED GM STORY BEAT BANK (same key as bestiary.js)
// ============================================================

const SB_BANK_KEY = 'fates-edge-gm-sb-bank';
let gmStoryBeats = 0;

function loadSBBank() {
    try {
        const stored = localStorage.getItem(SB_BANK_KEY);
        gmStoryBeats = stored ? Math.max(0, parseInt(stored, 10)) : 0;
    } catch (_) {
        gmStoryBeats = 0;
    }
}

function saveSBBank() {
    try { localStorage.setItem(SB_BANK_KEY, String(gmStoryBeats)); } catch (_) {}
}

function adjustSB(delta) {
    gmStoryBeats = Math.max(0, gmStoryBeats + delta);
    saveSBBank();
    const input = document.getElementById('sb-bank-input');
    if (input) input.value = gmStoryBeats;
}

function spendSB(cost, label) {
    if (gmStoryBeats < cost) {
        showToast(i18nText("feature.encounters.combat.needValueSBOnlyValueAvailable", { value0: cost, value1: gmStoryBeats }, "Need {{value0}} SB; only {{value1}} available."), 'warning');
        return false;
    }
    gmStoryBeats -= cost;
    saveSBBank();
    const input = document.getElementById('sb-bank-input');
    if (input) input.value = gmStoryBeats;
    try {
        logToSession(`💥 SB spent (${cost}): ${label}`, 'danger');
        addVTTEvent('sb_spent', { cost, label });
    } catch (e) { /* ignore */ }
    showToast(i18nText("feature.encounters.combat.spentValueSBValue", { value0: cost, value1: label }, "Spent {{value0}} SB — {{value1}}"), 'success');
    return true;
}

const DEFAULT_SB_MOVES = [
    { cost: 1, name: 'Minor complication', effect: 'Tick a timer +1, leave a trace, make a noise, or introduce a small distraction.' },
    { cost: 2, name: 'Moderate complication', effect: 'Alarm raised, worsen Position, lesser foe appears, or damage an asset.' },
    { cost: 3, name: 'Major complication', effect: 'Reinforcements arrive, the scene shifts, an asset breaks, or a bond is tested.' }
];

function formatSBMove(move, label) {
    const cost = move.follow_through ? 0 : parseInt(move.cost, 10) || 1;
    return `
        <div class="sb-move-card" style="background:var(--bg2);border:1px solid var(--border);border-radius:8px;padding:0.45rem 0.6rem;font-size:0.78rem;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;">
                <strong style="color:var(--text);">${escHtml(move.name)}</strong>
                <button class="btn btn-xs btn-danger sb-spend-btn" data-cost="${cost}" data-label="${attr(label || move.name)}" style="font-size:0.65rem;">
                    ${moveLabel(move, cost)}
                </button>
            </div>
            ${move.source ? `<div style="font-size:0.65rem;color:var(--text3);margin:0.1rem 0;">${escHtml(move.source)}</div>` : ''}
            <div style="color:var(--text2);margin-top:0.15rem;">${escHtml(move.effect)}</div>
        </div>
    `;
}

function attr(val) {
    return escHtml(String(val ?? '')).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function tlToMaxHarm(tl) {
    return Math.max(1, (parseInt(tl, 10) || 2) + 2);
}

// Range bands are narrative distance between two combatants, GM-set (see
// canSetRange() above). Each band is defined by what can reach across it:
//   Close  — knife/grapple distance, well within arm's reach.
//   Near   — a step and a swing; one-handed weapons at their best.
//   Reach  — a haft away: spear, polearm, greatsword. Ranged treats it as Near.
//   Far    — beyond every melee weapon; missile distance.
//   Absent — off-screen. A state, not a distance; needs a scene change.
//
// These are SRD §8.3, not a house rule — the four-band track and the Reach
// band were backported to the book. The band label here was "Medium", which
// collided with the Medium weapon WEIGHT CLASS: "a Medium weapon at Medium
// range" is a sentence nobody should have to parse. The SRD's own word for
// that band is Near, so use it. Three vocabularies, no shared words:
//   distance  Close · Near · Reach · Far
//   weight    Light · Medium · Heavy
//   tags      Hafted · Infighting · Accurate · Brutal · …
// (The internal key stays 'near' — it always was — so saved encounters,
// rangeMap entries and setTrackerRangeByName() callers are unaffected.)
const RANGE_BANDS = [
    { key: 'close',  label: 'Close',  short: 'C', color: 'var(--red)',    desc: "Knife/grapple distance — well within arm's reach." },
    { key: 'near',   label: 'Near',   short: 'N', color: 'var(--gold)',   desc: 'A step and a swing — one-handed weapons at their best.' },
    { key: 'reach',  label: 'Reach',  short: 'R', color: 'var(--orange)', desc: 'A haft away — where a spear, polearm or greatsword still touches you and a sword does not. Ranged weapons treat this as Near.' },
    { key: 'far',    label: 'Far',    short: 'F', color: 'var(--blue)',   desc: 'Beyond every melee weapon — missile distance.' },
    { key: 'absent', label: 'Absent', short: 'A', color: 'var(--text3)',  desc: 'Off-screen — a state, not a distance; requires a scene change.' }
];
const DEFAULT_RANGE = 'near';

// ============================================================
// WEAPON RANGE RULES
// ============================================================
//
// Weapon weight class (Light/Medium/Heavy/Ranged — Player's Guide §3.12.1-
// 3.12.3, matches editor.js's WEAPON_CLASSES and core/talent-effects.js's
// RANGE_BONUS_TABLE exactly) is the single axis that determines which range
// bands a combatant can actually threaten, and at what dice bonus/penalty.
// Duplicated here (rather than imported from talent-effects.js) to avoid a
// circular import — this module is itself imported by gm-tools/index.js,
// which talent-effects.js's callers sit behind.
//   - Light:  Close +2d, Near +1d. Blocked beyond Near (fast/short weapon).
//   - Medium: Close +1d, Near +2d. Blocked beyond Near.
//   - Heavy:  Close -1d, Near +3d, Reach +0d (a halberd or greatsword can
//     reach that far; Near is still where it hits hardest). Blocked at
//     Far/Absent.
//   - Light ranged (Fast, Harm 1): Close +0d, Near +1d, Reach +1d, blocked
//     at Far. Heavy ranged (Slow, Harm 3): Close -2d, Near +1d, Reach +1d,
//     Far +3d.
//   - Ranged (Medium): Close -2d, Near +2d, Reach +2d (the book says ranged weapons
//     treat Reach as Near, which is exactly these two numbers being equal),
//     Far +1d. Blocked only at Absent.
// Close for Ranged is the one place this table knowingly diverges from the
// book: SRD §6.2 sets Position there (Controlled for Light, Desperate for
// heavier) rather than dice, because a bow is not harder to AIM at arm's
// length, it is harder to survive using. This pipeline works in dice, so
// -2d stands in for it.
// A Light or Medium weapon with the Hafted tag also threatens Reach at +0d;
// the tracker has no per-weapon tag field (a character sheet does), so a GM sets that by hand.
//
// Combatants with no weaponClass set (older saved encounters, imported
// Factions/abstract entries, etc.) are left unflagged rather than guessed at.
//
// This is a GM-facing indicator, not a hard lock on the damage button — the
// table still makes the final call — but it makes "wait, can that dagger even
// reach them?" visible at a glance.

const WEAPON_CLASS_RANGE_BONUS = {
    light:  { close:  2, near:  1, reach: -3, far: -3, absent: -3 },
    medium: { close:  1, near:  2, reach: -3, far: -3, absent: -3 },
    heavy:  { close: -1, near:  3, reach:  0, far: -3, absent: -3 },
    ranged: { close: -2, near:  2, reach:  2, far:  1, absent: -3 },
    'ranged-light': { close:  0, near:  1, reach:  1, far: -3, absent: -3 },
    'ranged-heavy': { close: -2, near:  1, reach:  1, far:  3, absent: -3 },
};
const WEAPON_CLASS_GLYPH = { light: '🗡️', medium: '⚔️', heavy: '🔨', 'ranged-light': '🔪', ranged: '🏹', 'ranged-heavy': '🎯' };
const WEAPON_CLASS_LABEL = { light: 'Light', medium: 'Medium', heavy: 'Heavy', 'ranged-light': 'Light ranged', ranged: 'Medium ranged', 'ranged-heavy': 'Heavy ranged' };

// ============================================================
// OBSTACLE DETECTION (best-effort migration for pre-existing encounters)
// ============================================================
//
// Encounters saved before obstacles existed as their own thing have every
// scenery element — a portcullis, a rope bridge, a rune-locked door — sitting
// in `adversaries` next to actual foes. There's no reliable field to key off
// of, so this is a guess from the name alone; the GM can flip any entry
// between 👾 Adversary and 🧱 Obstacle by hand afterward (see the toggle in
// the combatant/obstacle row).
const OBSTACLE_NAME_HINTS = /\b(wall|door|gate|portcullis|drawbridge|bridge|trap|snare|hazard|barrier|obstacle|obstruction|rubble|debris|pit|chasm|brazier|torch|lever|switch|mechanism|winch|block(?:ade)?|barricade|cage|altar|shrine|totem|statue|pillar|column|crate|barrel|boulder|rockslide|ledge|chandelier|bookshelf|terrain)\b/i;
function looksLikeObstacle(a) {
    return OBSTACLE_NAME_HINTS.test(a?.name || '');
}

/**
 * Best-effort migration for combatants/adversary records saved before this
 * weapon-class rework (which used a 'melee'|'ranged' weaponType + reach
 * boolean instead of Light/Medium/Heavy/Ranged). Prefers an explicit
 * weaponClass if present; otherwise guesses from the old fields so existing
 * saved encounters don't just go blank.
 */
function deriveWeaponClass(source) {
    if (!source) return undefined;
    if (WEAPON_CLASS_LABEL[source.weaponClass]) return source.weaponClass;
    if (source.weaponType === 'ranged') return 'ranged';
    if (source.weaponType === 'melee') return source.reach ? 'heavy' : 'medium';
    return undefined;
}

function getWeaponRangeStatus(combatant, bandKey) {
    const cls = combatant.weaponClass;
    const table = WEAPON_CLASS_RANGE_BONUS[cls];
    if (!table || table[bandKey] === undefined) return 'ok'; // unknown/untracked weapon class — don't flag anything
    const bonus = table[bandKey];
    if (bonus <= -3) return 'blocked';
    if (bonus < 0) return 'penalty';
    return 'ok';
}

function weaponTypeLabel(combatant) {
    const cls = combatant.weaponClass;
    return WEAPON_CLASS_LABEL[cls] ? `${WEAPON_CLASS_GLYPH[cls]} ${WEAPON_CLASS_LABEL[cls]}` : '❔ Weapon not set';
}

function weaponToggleGlyph(combatant) {
    const cls = combatant.weaponClass;
    return WEAPON_CLASS_GLYPH[cls] || '❔';
}

function weaponRangeNote(status, combatant, bandLabel) {
    if (status === 'blocked') return `${weaponTypeLabel(combatant)} can't attack at ${bandLabel} range`;
    if (status === 'penalty') return `${weaponTypeLabel(combatant)} attacks at a penalty at ${bandLabel} range`;
    return '';
}

// ============================================================
// RANGE TRACKING HELPERS
// ============================================================

function rangePairKey(idA, idB) { return [idA, idB].sort().join('::'); }

function getRangeBand(idA, idB) {
    if (idA === idB) return null;
    return rangeMap[rangePairKey(idA, idB)] || DEFAULT_RANGE;
}

function setRangeBand(idA, idB, bandKey) {
    if (idA === idB) return;
    rangeMap[rangePairKey(idA, idB)] = bandKey;
}

function cycleRangeBand(idA, idB) {
    const current = getRangeBand(idA, idB);
    const idx = RANGE_BANDS.findIndex(b => b.key === current);
    const next = RANGE_BANDS[(idx + 1) % RANGE_BANDS.length];
    setRangeBand(idA, idB, next.key);
}

function getRangeBandInfo(bandKey) {
    return RANGE_BANDS.find(b => b.key === bandKey) || RANGE_BANDS[1];
}

function initRangeForNewCombatant(newCombatant) {
    combatants.forEach(other => {
        if (other.id === newCombatant.id) return;
        if (other.type === newCombatant.type) return;
        const key = rangePairKey(newCombatant.id, other.id);
        if (!(key in rangeMap)) rangeMap[key] = DEFAULT_RANGE;
    });
}

function initRangeForAllCombatants() {
    for (let i = 0; i < combatants.length; i++) {
        for (let j = i + 1; j < combatants.length; j++) {
            const a = combatants[i], b = combatants[j];
            if (a.type === b.type) continue;
            const key = rangePairKey(a.id, b.id);
            if (!(key in rangeMap)) rangeMap[key] = DEFAULT_RANGE;
        }
    }
}

function clearRangeForCombatant(id) {
    Object.keys(rangeMap).forEach(key => {
        if (key.split('::').includes(id)) delete rangeMap[key];
    });
}

function buildRangeGridHtml() {
    const players = combatants.filter(c => c.type === 'player');
    const adversaries = combatants.filter(c => c.type === 'adversary');
    const gmOnly = !canSetRange();

    let bodyHtml;
    if (players.length === 0 || adversaries.length === 0) {
        bodyHtml = `
            <div style="color:var(--text3);padding:1rem;text-align:center;font-size:0.85rem;">
                Add at least one 👤 Player and one 👾 Adversary to track ranges between them.
            </div>`;
    } else {
        const headerCells = adversaries.map(a => `
            <th style="padding:0.4rem 0.5rem;font-size:0.75rem;color:var(--text2);font-weight:600;white-space:nowrap;">
                ${escHtml(a.name)}
            </th>`).join('');

        const rows = players.map(p => {
            const cells = adversaries.map(a => {
                const band = getRangeBand(p.id, a.id);
                const info = getRangeBandInfo(band);
                const pStatus = getWeaponRangeStatus(p, band);
                const aStatus = getWeaponRangeStatus(a, band);
                const worst = (pStatus === 'blocked' || aStatus === 'blocked') ? 'blocked'
                    : (pStatus === 'penalty' || aStatus === 'penalty') ? 'penalty' : 'ok';
                const notes = [
                    weaponRangeNote(pStatus, p, info.label),
                    weaponRangeNote(aStatus, a, info.label)
                ].filter(Boolean).join('; ');
                const glyph = worst === 'blocked' ? '🚫 ' : worst === 'penalty' ? '⚠️ ' : '';
                const border = worst === 'blocked' ? '2px dashed var(--red)'
                    : worst === 'penalty' ? '2px dashed var(--orange)' : 'none';
                const rangeTitle = `${escHtml(p.name)} ↔ ${escHtml(a.name)}: ${info.label} — ${info.desc}` +
                    (gmOnly ? ' (only the GM can change ranges)' : ' (click to cycle)') +
                    (notes ? ` — ${escHtml(notes)}` : '');
                return `
                    <td style="padding:0.3rem 0.4rem;text-align:center;">
                        <button class="range-cell" data-a="${attr(p.id)}" data-b="${attr(a.id)}" ${gmOnly ? 'disabled' : ''}
                            title="${rangeTitle}"
                            style="
                                min-width:64px; font-size:0.75rem; font-weight:700; color:white;
                                background:${info.color}; border:${border}; border-radius:8px;
                                padding:0.3rem 0.5rem; transition:transform 0.15s ease;
                                ${gmOnly ? 'cursor:default;opacity:0.7;' : 'cursor:pointer;'}
                            ">${gmOnly ? '🔒 ' : ''}${glyph}${info.label}</button>
                    </td>`;
            }).join('');
            return `
                <tr>
                    <th style="padding:0.4rem 0.6rem;text-align: end;font-size:0.8rem;color:var(--text);white-space:nowrap;">
                        ${escHtml(p.name)}
                    </th>
                    ${cells}
                </tr>`;
        }).join('');

        bodyHtml = `
            <div style="overflow-x:auto;">
                <table style="border-collapse:collapse;width:100%;">
                    <thead><tr><th></th>${headerCells}</tr></thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>`;
    }

    const legend = RANGE_BANDS.map(b => `
        <span style="display:inline-flex;align-items:center;gap:0.3rem;font-size:0.7rem;color:var(--text2);margin-inline-end:0.9rem;">
            <span style="width:10px;height:10px;border-radius:3px;background:${b.color};display:inline-block;"></span>
            <strong style="color:var(--text);">${b.label}</strong> — ${b.desc}
        </span>`).join('');

    return `
        <div style="
            background: var(--bg3); border-radius: 12px; padding: 0.9rem 1rem;
            margin-bottom: 1.25rem; border: 1px solid var(--border);
        ">
            <div style="font-size:0.7rem;color:var(--text3);text-transform:uppercase;letter-spacing:0.05em;margin-bottom:0.6rem;">
                📏 Range Grid — ${gmOnly ? 'GM sets ranges; players see them read-only' : 'click any cell to cycle'} Close → Medium → Reach → Far → Absent
            </div>
            ${bodyHtml}
            <div style="margin-top:0.7rem;padding-top:0.6rem;border-top:1px solid var(--border);">
                ${legend}
            </div>
            <div style="margin-top:0.5rem;font-size:0.7rem;color:var(--text2);">
                🚫 = a combatant's weapon can't act at that range · ⚠️ = attacks there at a penalty ·
                click a combatant's ${escHtml('⚔️/🏹')} chip in the list to change their weapon.
            </div>
        </div>`;
}

// ============================================================
// INTEGRATION HELPERS
// ============================================================

function getLinkedFaction(name) {
    const state = getState();
    if (!state.factions) return null;
    const factions = state.factions.factions || [];
    return factions.find(f =>
        f.name.toLowerCase().includes(name.toLowerCase()) ||
        name.toLowerCase().includes(f.name.toLowerCase())
    );
}

function getLinkedPatron(name) {
    const state = getState();
    if (!state.patrons) return null;
    const patrons = state.patrons.cosmic || [];
    return patrons.find(p =>
        p.name.toLowerCase().includes(name.toLowerCase()) ||
        name.toLowerCase().includes(p.name.toLowerCase())
    );
}

function getLinkedFollower(name) {
    const state = getState();
    if (!state.factions) return null;
    const followers = state.factions.followers || [];
    return followers.find(f =>
        f.name.toLowerCase().includes(name.toLowerCase()) ||
        name.toLowerCase().includes(f.name.toLowerCase())
    );
}

function getLinkedAsset(name) {
    const state = getState();
    if (!state.factions) return null;
    const assets = state.factions.assets || [];
    return assets.find(a =>
        a.name.toLowerCase().includes(name.toLowerCase()) ||
        name.toLowerCase().includes(a.name.toLowerCase())
    );
}

function getLinkedRival(name) {
    const state = getState();
    if (!state.rivals) return null;
    const rivals = state.rivals || [];
    return rivals.find(r =>
        r.name?.toLowerCase().includes(name.toLowerCase()) ||
        name.toLowerCase().includes(r.name?.toLowerCase() || '')
    );
}

// ============================================================
// MAIN FUNCTIONS
// ============================================================

const newCombatId = () => 'combat-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);

/** Say what the fit changed and hand the GM the opening Story Beats. Runs once, when a fight first opens. */
function openFittedFight(encounter, asWritten) {
    const fit = fitSummary(asWritten, encounter.partySize);
    loadSBBank();
    adjustSB(fit.openingBeats);
    const F = translator('fit');
    const title = F('heading', 'Fitted for {{value0}}', { value0: fit.players });
    const banked = fit.openingBeats ? F('banked', '{{value0}} Story Beats added to your bank.', { value0: fit.openingBeats }) : '';
    addLog('info', [`${title}.`, ...fitLines(fit).slice(0, -1), banked].filter(Boolean).join(' '));
    showToast([`${title}.`, banked].filter(Boolean).join(' '), 'info');
}

/** A foe that joins a fitted fight late: tough foes still get 2 Resilience per player. */
function fitNewcomer(foe) {
    const encounter = getState().encounters?.find(e => String(e.id) === String(currentEncounterId));
    return fitsParty(encounter) ? fitFoe(foe, encounter.partySize) : foe;
}

export async function openTracker(encounterId) {
    if (!canSetRange()) return showToast(i18nText("feature.encounters.combat.onlyTheGMCanRunEncounters", null, "Only the GM can run encounters."), 'error');
    if (modal) closeTracker();
    const opening = ++trackerGeneration;
    const state = getState();
    const encounter = state.encounters?.find(e => String(e.id) === String(encounterId));
    if (!encounter) {
        showToast(i18nText("feature.encounters.combat.encounterNotFound", null, "Encounter not found."), 'error');
        return;
    }
    if (encounter.archived || encounter.status === 'resolved') return showToast(i18nText("feature.encounters.combat.restoreOrReopenThisEncounterFromIts", null, "Restore or reopen this encounter from its workspace first."), 'info');
    if (encounter.trackerSession && !canResume(encounter.trackerSession)) return showToast(i18nText("feature.encounters.combat.thisSavedSessionCannotBeReadIt", null, "This saved session cannot be read. It has been preserved; duplicate the encounter for a fresh run."), 'warning');

    const bestiaryCreatures = await loadBestiaryData();
    if (opening !== trackerGeneration || !canSetRange()) return;
    currentEncounterId = encounterId;
    // encounter.type — the objective type picked in the Encounters panel when
    // this encounter was created/edited. Missing on any pre-existing saved
    // encounter, in which case it's treated as 'combat' (see objective-types.js).
    const encounterObjectiveType = encounter.type || DEFAULT_OBJECTIVE_TYPE;
    currentEncounterObjectiveType = encounterObjectiveType;
    currentEncounterCustomLabel = encounter.customLabel || '';
    currentEncounterCustomTickLabel = encounter.customTickLabel || '';

    const loadedAdversaries = (encounter.adversaries || []).map(a => {
        const creature = bestiaryCreatures.find(c =>
            (c.name || '').toLowerCase() === (a.name || '').toLowerCase()
        );
        const tl = a.tl !== undefined ? a.tl : (creature?.tl !== undefined ? creature.tl : 2);
        const cls = a.class || creature?.class || '';
        const category = a.category || creature?.category || '';
        const sbSpends = a.sb_spends?.length ? a.sb_spends : (creature?.sb_spends || []);
        const body = a.body || (creature ? getCreatureDescription(creature) : '');
        const stats = a.stats || creature?.stats || {};
        const weaponClass = deriveWeaponClass(a) || deriveWeaponClass(creature);
        const track = adversaryTrack({ ...(creature || {}), ...a, tl,
            resilience: a.resilience !== undefined ? a.resilience : creature?.resilience,
            armor: a.armor ?? (a.armorType && a.armorType !== 'none' ? a.armorType : creature?.armor) });

        return {
            ...track,
            id: 'combat-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9),
            name: a.name || 'Adversary',
            harm: 0,
            armorType: ARMOR_STEPS[track.armorStep],
            weaponClass,                         // 'light' | 'medium' | 'heavy' | 'ranged' | undefined (untracked)
            maxHarm: track.resilienceMax || 1,
            status: 'active',
            notes: body || '',
            type: a.type === 'obstacle' || looksLikeObstacle(a) ? 'obstacle' : 'adversary',
            objectiveType: a.objectiveType || encounterObjectiveType,
            customLabel: a.customLabel || currentEncounterCustomLabel,
            customTickLabel: a.customTickLabel || currentEncounterCustomTickLabel,
            maxMeansSuccess: a.maxMeansSuccess !== undefined ? a.maxMeansSuccess : undefined,
            tl,
            class: cls,
            category,
            sbSpends,
            stats,
            linkedFaction: getLinkedFaction(a.name),
            linkedPatron: getLinkedPatron(a.name),
            linkedFollower: getLinkedFollower(a.name),
            linkedAsset: getLinkedAsset(a.name),
            linkedRival: getLinkedRival(a.name)
        };
    });

    // Best-effort split: anything that reads like scenery rather than a foe
    // (name matches OBSTACLE_NAME_HINTS, or was explicitly saved with
    // type: 'obstacle') goes to the obstacles list instead of combatants, so
    // it never picks up a turn. This is a guess, not a rule — the 🧱/👾
    // toggle on each entry lets the GM correct it either direction.
    const fresh = !canResume(encounter.trackerSession);
    const fitted = fresh && fitsParty(encounter)
        ? fitFoes(loadedAdversaries, encounter.partySize, a => ({ ...a, id: newCombatId() }))
        : loadedAdversaries;
    combatants = fitted.filter(a => a.type !== 'obstacle').map(syncEntry);
    obstacles = loadedAdversaries.filter(a => a.type === 'obstacle');

    round = 0;
    turnPhase = 'players';
    combatLog = [];
    rangeMap = {};
    rangeGridOpen = false;
    initRangeForAllCombatants();

    const saved = encounter.trackerSession;
    if (canResume(saved)) {
        const session = snapshotSession(saved);
        combatants = session.combatants.map(migrateEntry); obstacles = session.obstacles;
        round = session.round; turnPhase = session.turnPhase;
        migrateSessionTimer(session, encounter);
        combatLog = session.combatLog || []; rangeMap = session.rangeMap || {};
    }
    encounter.status = 'active';
    if (fresh && fitsParty(encounter) && combatants.length) openFittedFight(encounter, loadedAdversaries);

    renderTracker();
    window.dispatchEvent(new Event('fe-combat-round'));
}

function persistTracker() {
    if (!canSetRange() || currentEncounterId == null) return;
    const encounter = getState().encounters?.find(e => String(e.id) === String(currentEncounterId));
    if (!encounter) return;
    encounter.trackerSession = snapshotSession({ combatants, obstacles, round, turnPhase, ...timerMirror(), combatLog, rangeMap });
    saveState();
}

// ============================================================
// VTT COMBAT STATUS BROADCAST
// ============================================================

function broadcastCombatStatus() {
    if (!isConnectedToServer()) return;
    if (!combatants.length) return;

    const activeSide = combatantsInPhase().filter(c => c.status === 'active');
    const encounter = (getState().encounters || []).find(e => String(e.id) === String(currentEncounterId));

    try {
        sendEvent({
            type: 'combat-status-update',
            combat: {
                encounterId: currentEncounterId,
                encounterTitle: encounter ? encounter.title : null,
                round,
                turnPhase,
                activeTurnText: `${phaseLabel()} · spotlight by fiction`,
                activeName: phaseLabel(),
                activeType: 'player',
                activeCombatantIds: activeSide.map(c => c.id),
                ...timerMirror(),
                activeCount: combatants.filter(c => c.status === 'active').length,
                defeatedCount: combatants.filter(c => c.status === 'defeated').length
            }
        });
    } catch (e) { /* ignore */ }
}

// ============================================================
// RENDER TRACKER
// ============================================================

function renderTracker() {
    if (!canSetRange()) return;
    persistTracker();
    if (modal && modal.parentNode) {
        modal.parentNode.removeChild(modal);
    }
    loadSBBank();

    // Inline editor screen — combat tracker takes over the view in place
    // instead of floating above it as a pop-up.
    modal = document.createElement('div');
    modal.className = 'editor-screen-host enc-tracker';
    modal.style.cssText = `width:100%;padding:1rem 0;animation:fadeIn 0.3s ease;`;

    // Side-based turns: the whole player side is "active" together during the
    // players phase, the whole adversary side together during the adversary
    // phase. Obstacles are rendered separately below and are never active —
    // see renderEntryRow's `list` param, which is 'combatants' or 'obstacles'.
    function renderEntryRow(c, i, list) {
        const isObstacle = list === 'obstacles';
        const objType = resolveObjectiveType(c.objectiveType, c);
        const isCombat = isCombatType(c.objectiveType);
        // A PC who has not yet taken this round's turn can take the spotlight.
        const isActive = !isObstacle && c.status === 'active' && c.type === 'player' && !c.acted;
        const srdAdversary = isCombat && !isObstacle && c.type === 'adversary' && c.resilienceMax !== undefined;
        const srdPlayer = isCombat && c.type === 'player' && c.harmLevel !== undefined;
        const isDefeated = c.status === 'defeated' || c.status === 'resolved';
        const harmPercent = (c.harm / c.maxHarm) * 100;
        // Non-combat clocks: whether hitting max is a good or bad outcome for
        // this particular clock is scenario-dependent (GM's call) — see
        // maxMeansSuccess toggle rendered in the actions row below.
        const maxIsSuccess = c.maxMeansSuccess === true;
        const resolvedLabel = !isCombat
            ? (maxIsSuccess ? `✅ ${objType.label} succeeded` : `❌ ${objType.label} failed`)
            : `${escHtml(c.name)} is defeated!`;

        // ─── Armor & fatigue display ──────────────────────────────
        let armorLabel = '';
        if (srdAdversary || srdPlayer) {
            armorLabel = c.armorStep ? `<span style="font-size:0.6rem;background:rgba(100,180,255,0.15);color:var(--gold);padding:0.05rem 0.35rem;border-radius:10px;flex-shrink:0;" title="Armor Step ${c.armorStep}: Harm up to ${c.armorStep} is absorbed as Fatigue">🛡️ ${escHtml(ARMOR_STEPS[c.armorStep])} (${c.armorStep})</span>` : '';
        } else if (c.armorType && c.armorType !== 'none') {
            armorLabel = `<span style="font-size:0.6rem;background:rgba(100,180,255,0.15);color:var(--gold);padding:0.05rem 0.35rem;border-radius:10px;flex-shrink:0;">🛡️ ${escHtml(c.armorType)}</span>`;
        }
        let fatigueLabel = '';
        if (srdAdversary && c.minion) {
            // TL 1-3 adversaries don't track Fatigue.
        } else if (srdAdversary || srdPlayer) {
            fatigueLabel = `<span style="font-size:0.6rem;background:rgba(255,200,0,0.15);color:var(--gold);padding:0.05rem 0.35rem;border-radius:10px;flex-shrink:0;" title="Fatigue track: when it fills, ${srdPlayer ? 'Harm +1' : '−1 Resilience'} and it clears">💤 ${c.fatigue || 0}/${c.fatigueMax}</span>`;
        } else if (c.fatigue > 0) {
            fatigueLabel = `<span style="font-size:0.6rem;background:rgba(255,200,0,0.15);color:var(--gold);padding:0.05rem 0.35rem;border-radius:10px;flex-shrink:0;">💤 ${c.fatigue}</span>`;
        }

        // ─── Weapon class toggle (Light / Medium / Heavy / Ranged) — only
        // meaningful for actual combatants, not scenery.
        const weaponLabel = isObstacle ? '' : `<button class="combat-weapon-toggle" data-list="${list}" data-index="${i}" title="${attr(weaponTypeLabel(c))} — click to change"
            style="font-size:0.6rem;background:rgba(212,175,55,0.12);color:var(--text2);border:1px solid var(--border);padding:0.05rem 0.35rem;border-radius:10px;flex-shrink:0;cursor:pointer;">${weaponToggleGlyph(c)}</button>`;

        // ─── 🧱/👾 role-switch — corrects the best-effort obstacle guess
        // made when an encounter is opened (see looksLikeObstacle above).
        // Players can't be converted; the switch only exists between
        // adversary and obstacle.
        const roleSwitch = c.type === 'player' ? '' : `<button class="combat-role-toggle" data-list="${list}" data-index="${i}"
            title="${isObstacle ? 'Not scenery — make this an adversary with a turn' : 'Not a foe — make this a passive obstacle with no turn'}"
            style="font-size:0.6rem;background:var(--bg4);color:var(--text2);border:1px solid var(--border);padding:0.05rem 0.35rem;border-radius:10px;flex-shrink:0;cursor:pointer;">
            ${isObstacle ? '🧱→👾' : '👾→🧱'}
        </button>`;

        let linkBadges = '';
        if (c.linkedFaction) linkBadges += `<span class="badge faction-badge">🏛️</span>`;
        if (c.linkedPatron) linkBadges += `<span class="badge patron-badge">🌟</span>`;
        if (c.linkedFollower) linkBadges += `<span class="badge follower-badge">👤</span>`;
        if (c.linkedAsset) linkBadges += `<span class="badge asset-badge">📦</span>`;
        if (c.linkedRival) linkBadges += `<span class="badge rival-badge">⚔️</span>`;

        return `
            <div class="combatant-entry ${isActive ? 'active' : ''} ${isDefeated ? 'defeated' : ''}" data-list="${list}" data-index="${i}"
                 style="
                display: flex; align-items: center; gap: 0.75rem;
                padding: 0.75rem 1rem;
                background: ${isActive ? 'rgba(212,175,55,0.12)' : isDefeated ? 'var(--bg3)' : 'var(--bg2)'};
                border-radius: 10px; margin-bottom: 0.5rem; font-size: 0.9rem;
                border: 2px solid ${isActive ? 'var(--gold)' : isDefeated ? 'var(--border)' : 'var(--border)'};
                transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                transform: ${isActive ? 'scale(1.02)' : 'scale(1)'};
                box-shadow: ${isActive ? '0 0 30px rgba(212,175,55,0.1)' : 'none'};
                ${isDefeated ? 'opacity: 0.6;' : ''}
            ">
                <div class="combatant-number" style="
                    width: 32px; height: 32px; border-radius: 50%;
                    background: ${c.type === 'player' ? 'var(--blue)' : c.type === 'adversary' ? 'var(--red)' : 'var(--bg4)'};
                    display: flex; align-items: center; justify-content: center;
                    font-weight: bold; font-size: 0.85rem; color: white;
                    ${isActive ? 'box-shadow: 0 0 20px rgba(212,175,55,0.3);' : ''}
                ">
                    ${isObstacle ? '🧱' : c.type === 'player' ? '👤' : '👾'}
                </div>

                <div style="flex: 1; min-width: 0;">
                    <div style="
                        display: flex; align-items: center; justify-content: space-between;
                        margin-bottom: 0.25rem; gap: 0.5rem;
                    ">
                        <div style="display:flex;align-items:center;gap:0.35rem;flex-wrap:wrap;min-width:0;">
                            <span style="
                                font-weight: 600; color: ${isActive ? 'var(--gold)' : isDefeated ? 'var(--text3)' : 'var(--text)'};
                                white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
                                transition: color 0.3s ease;
                            ">${escHtml(c.name)}</span>
                            ${c.tl !== undefined ? `<span class="creature-tag" style="font-size:0.62rem;background:rgba(255,100,100,0.15);color:var(--red);padding:0.05rem 0.35rem;border-radius:10px;flex-shrink:0;">TL${c.tl}</span>` : ''}
                            ${c.class ? `<span class="creature-tag" style="font-size:0.62rem;background:rgba(100,180,255,0.15);color:var(--gold);padding:0.05rem 0.35rem;border-radius:10px;flex-shrink:0;">Class ${escHtml(c.class)}</span>` : ''}
                            ${c.category ? `<span class="badge badge-${getCategoryBadgeColor(c.category)}" style="font-size:0.55rem;flex-shrink:0;">${escHtml(c.category)}</span>` : ''}
                            ${armorLabel}
                            ${fatigueLabel}
                            ${weaponLabel}
                            ${roleSwitch}
                        </div>
                        <div style="display: flex; align-items: center; gap: 0.3rem; flex-shrink: 0;">
                            ${linkBadges}
                        </div>
                    </div>

                    <div style="display: flex; align-items: center; gap: 0.5rem;">
                        ${!isCombat ? `<span style="font-size:0.65rem;color:var(--text3);white-space:nowrap;">${objType.icon} ${escHtml(objType.progressLabel)}</span>` : ''}
                        <div style="flex: 1; height: 6px; background: var(--bg4); border-radius: 4px; overflow: hidden;">
                            <div class="harm-bar" style="
                                width: ${harmPercent}%; height: 100%;
                                background: ${harmPercent > 66 ? 'var(--red)' : harmPercent > 33 ? 'var(--orange)' : 'var(--green)'};
                                border-radius: 4px; transition: width 0.6s cubic-bezier(0.4, 0, 0.2, 1);
                            "></div>
                        </div>
                        <span style="font-size: 0.75rem; color: var(--text2); min-width: 40px; text-align: end;">
                            ${srdAdversary ? (c.puzzle ? 'Puzzle' : `Resilience ${c.resilience}/${c.resilienceMax}${c.phases > 1 ? ` · phase ${c.phase}/${c.phases}` : ''}`) : srdPlayer ? `Harm ${c.harmLevel}/3` : `${c.harm}/${c.maxHarm}`}
                        </span>
                    </div>
                    ${srdAdversary ? `<div class="enc-track-note">${c.puzzle ? `🧩 ${escHtml(L('puzzleNote', 'No Resilience — ends by its Resolution: {{value0}}', { value0: c.resolution || L('seeEntry', 'see its entry') }))}` : escHtml(L('dealsHarmNote', 'Deals Harm {{value0}} · a defending PC rolls vs DV {{value0}}', { value0: c.dealsHarm || '—' }))}${c.status === 'defeated' ? ` · <strong>${escHtml(L('defeated', 'defeated'))}</strong>` : ''}</div>` : ''}
                    ${srdPlayer ? `<div class="enc-track-note">${escHtml(L(`harmLevel.${c.harmLevel}`, HARM_LEVEL_TEXT[c.harmLevel] || ''))}${c.acted ? ` · ${escHtml(L('actedThisRound', 'has acted this round'))}` : ''}${c.reactionUsed ? ` · ${escHtml(L('reactionSpent', 'Reaction spent'))}` : ''}</div>` : ''}
                    ${(!isCombat && c.status !== 'active') ? `<div style="font-size:0.7rem;color:${maxIsSuccess ? 'var(--green)' : 'var(--red)'};margin-top:0.15rem;">${resolvedLabel}</div>` : ''}
                </div>

                <div style="display: flex; gap: 0.25rem; flex-shrink: 0; flex-wrap: wrap; align-items:center;">
                    <input class="combat-amount" type="number" min="1" max="999" value="1" aria-label="Amount for ${attr(c.name)}" title="Amount to apply">
                    ${isCombat ? `
                    <button class="btn btn-xs btn-ghost combat-damage-btn" data-list="${list}" data-index="${i}" title="${srdAdversary || srdPlayer ? 'Apply a hit of this much Harm through Armor' : 'Deal damage'}" style="padding: 0.25rem 0.4rem; font-size: 0.8rem; color: var(--red);" ${c.puzzle ? 'disabled' : ''}>Hit</button>
                    ${srdAdversary && !c.puzzle ? `<button class="btn btn-xs btn-ghost combat-fatigue-btn" data-list="${list}" data-index="${i}" title="Mark this much Fatigue (Charge, a talent, a lost advantage)" style="padding: 0.25rem 0.4rem; font-size: 0.8rem; color: var(--gold);">Fatigue</button>` : ''}
                    <button class="btn btn-xs btn-ghost combat-heal-btn" data-list="${list}" data-index="${i}" title="${srdAdversary ? 'Give back Resilience (correction)' : srdPlayer ? 'Treat: reduce Harm by this many levels' : 'Heal'}" style="padding: 0.25rem 0.4rem; font-size: 0.8rem; color: var(--green);" ${c.puzzle ? 'disabled' : ''}>${srdAdversary ? 'Undo' : srdPlayer ? 'Treat' : 'Heal'}</button>
                    ${srdPlayer ? `<button class="btn btn-xs ${c.acted ? 'btn-secondary' : 'btn-ghost'} combat-acted-btn" data-list="${list}" data-index="${i}" aria-pressed="${!!c.acted}" title="Mark this PC's turn (Action + Move) as taken">${c.acted ? '✓ Acted' : 'Turn'}</button>
                    <button class="btn btn-xs ${c.reactionUsed ? 'btn-secondary' : 'btn-ghost'} combat-reaction-btn" data-list="${list}" data-index="${i}" aria-pressed="${!!c.reactionUsed}" title="One Reaction per turn (a second costs 1 Boon): roll defense at DV = the adversary's Harm">${c.reactionUsed ? '✓ Reaction' : 'Reaction'}</button>` : ''}
                    ${c.puzzle ? `<button class="btn btn-xs btn-ghost combat-resolve-btn" data-list="${list}" data-index="${i}" title="Its Resolution has been met">${c.status === 'defeated' ? 'Resolved' : 'Mark resolved'}</button>` : ''}
                    ` : `
                    <button class="btn btn-xs btn-ghost combat-damage-btn" data-list="${list}" data-index="${i}" title="${escHtml(objType.progressLabel)} (${objType.progressVerb})" style="padding: 0.25rem 0.4rem; font-size: 0.8rem; color: var(--orange);">${objType.icon} ${escHtml(objType.progressLabel)}</button>
                    <button class="btn btn-xs btn-ghost combat-heal-btn" data-list="${list}" data-index="${i}" title="${escHtml(objType.reliefLabel)} (${objType.reliefVerb})" style="padding: 0.25rem 0.4rem; font-size: 0.8rem; color: var(--green);">↩️ ${escHtml(objType.reliefLabel)}</button>
                    <button class="btn btn-xs btn-ghost combat-maxmeaning-btn" data-list="${list}" data-index="${i}" title="Toggle whether hitting max on this clock is success or failure"
                        style="padding: 0.25rem 0.4rem; font-size: 0.7rem; color: var(--text2); border: 1px solid var(--border); border-radius: 6px;">
                        Max = ${maxIsSuccess ? '✅ Success' : '❌ Failure'}
                    </button>
                    `}
                    <button class="btn btn-xs btn-ghost combat-toggle-btn" data-list="${list}" data-index="${i}" title="Toggle active" style="padding: 0.25rem 0.4rem; font-size: 0.8rem; color: ${c.status === 'active' ? 'var(--green)' : 'var(--text3)'};">${c.status === 'active' ? '●' : '○'}</button>
                    <button class="btn btn-xs btn-ghost combat-remove-btn" data-list="${list}" data-index="${i}" title="Remove" style="padding: 0.25rem 0.4rem; font-size: 0.8rem; color: var(--red);">✕</button>
                </div>
            </div>
        `;
    }

    const playerEntries = combatants.map((c, i) => ({ c, i })).filter(({ c }) => c.type === 'player');
    const adversaryEntries = combatants.map((c, i) => ({ c, i })).filter(({ c }) => c.type === 'adversary');

    const playersHtml = playerEntries.length
        ? playerEntries.map(({ c, i }) => renderEntryRow(c, i, 'combatants')).join('')
        : '<div style="color:var(--text3);padding:1rem;text-align:center;font-size:0.85rem;">No players yet.</div>';
    const adversariesHtml = adversaryEntries.length
        ? adversaryEntries.map(({ c, i }) => renderEntryRow(c, i, 'combatants')).join('')
        : '<div style="color:var(--text3);padding:1rem;text-align:center;font-size:0.85rem;">No adversaries yet.</div>';
    const obstaclesHtml = obstacles.length
        ? obstacles.map((c, i) => renderEntryRow(c, i, 'obstacles')).join('')
        : '';

    const logHtml = combatLog.slice(-5).reverse().map(entry => `
        <div style="
            padding: 0.25rem 0.5rem; font-size: 0.8rem;
            color: ${entry.type === 'damage' ? 'var(--red)' : entry.type === 'heal' ? 'var(--green)' : entry.type === 'turn' ? 'var(--gold)' : 'var(--text2)'};
            border-bottom: 1px solid var(--border);
        ">
            <span style="color: var(--text3);">[${entry.time}]</span> ${escHtml(entry.message)}
        </div>
    `).join('');

    const defaultMovesHtml = DEFAULT_SB_MOVES.map(m => formatSBMove(m, m.name)).join('');

    const creatureMoves = combatants
        .filter(c => c.type === 'adversary' && c.sbSpends?.length)
        .flatMap(c => (c.sbSpends || []).map(m => ({ ...m, source: c.name })));
    const creatureMovesHtml = creatureMoves.length
        ? creatureMoves.map(m => formatSBMove(m, `${m.source}: ${m.name}`)).join('')
        : '<div style="font-size:0.8rem;color:var(--text3);padding:0.3rem 0;">No creature-specific SB moves in this fight. Use the default moves above.</div>';

    modal.innerHTML = `
        <div class="combat-modal" style="
            background: var(--bg2); padding: 1.75rem; border-radius: 16px;
            max-width: 900px; width: 100%; max-height: 95vh; overflow-y: auto;
            border: 1px solid var(--border); box-shadow: 0 20px 60px rgba(0,0,0,0.5);
            animation: slideUp 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
        ">
            <!-- Header -->
            <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:1.25rem;">
                <div>
                    <h2 style="margin:0;color:var(--gold);font-size:1.7rem;display:flex;align-items:center;gap:0.5rem;">
                        ${escHtml(getState().encounters?.find(e => String(e.id) === String(currentEncounterId))?.title || 'Encounter tracker')}
                    </h2>
                    <div style="color:var(--text2);font-size:0.85rem;margin-top:0.25rem;">
                        ${combatants.length} combatants${obstacles.length ? ` · ${obstacles.length} obstacles` : ''} · Round ${round} · ${combatants.filter(c => c.status === 'active').length} active
                        <span style="margin-inline-start:0.5rem;font-size:0.7rem;color:var(--text3);">[Space: new round]</span>
                    </div>
                </div>
                <button id="combat-close" style="
                    background: var(--bg3); border: 1px solid var(--border);
                    color: var(--text2); font-size: 1.25rem; cursor: pointer;
                    width: 36px; height: 36px; border-radius: 50%;
                    display: flex; align-items: center; justify-content: center;
                " aria-label="Save and return to encounter" data-i18n-attr="aria-label:feature.encounters.combat.saveAndReturnToEncounter" data-i18n="feature.encounters.combat.saveReturn">Save & return</button>
            </div>

            <!-- Stats Grid -->
            <div style="
                display: grid; grid-template-columns: repeat(auto-fit, minmax(80px, 1fr));
                gap: 0.75rem; background: var(--bg3); padding: 1rem; border-radius: 12px;
                margin-bottom: 1.25rem; border: 1px solid var(--border);
            ">
                <div style="text-align: center;">
                    <div style="font-size: 0.7rem; color: var(--text3); text-transform: uppercase;">Round</div>
                    <div style="font-size: 2rem; font-weight: 700; color: var(--gold);">${round}</div>
                </div>
                <div style="text-align: center;">
                    <div style="font-size: 0.7rem; color: var(--text3); text-transform: uppercase;">Active</div>
                    <div style="font-size: 2rem; font-weight: 700; color: var(--green);">${combatants.filter(c => c.status === 'active').length}</div>
                </div>
                <div style="text-align: center;">
                    <div style="font-size: 0.7rem; color: var(--text3); text-transform: uppercase;">Defeated</div>
                    <div style="font-size: 2rem; font-weight: 700; color: var(--red);">${combatants.filter(c => c.status === 'defeated').length}</div>
                </div>
                <div style="text-align: center;">
                    <div style="font-size: 0.7rem; color: var(--text3); text-transform: uppercase;">Linked</div>
                    <div style="font-size: 2rem; font-weight: 700; color: var(--purple);">
                        ${combatants.filter(c => c.linkedFaction || c.linkedPatron || c.linkedFollower || c.linkedAsset || c.linkedRival).length}
                    </div>
                </div>
            </div>

            <!-- Spotlight banner: no initiative (SRD 8.1); adversaries act through pressure and SB. -->
            <div class="enc-spotlight" style="
                display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:0.5rem;
                background: rgba(100,180,255,0.10); border: 2px solid var(--blue);
                border-radius: 12px; padding: 0.85rem 1.1rem; margin-bottom: 1.25rem;
            ">
                <div style="font-size:1.1rem;font-weight:700;color:var(--blue);">
                    ${escHtml(round ? L('round', 'Round {{value0}}', { value0: round }) : L('openingExchange', 'Opening exchange'))} · ${escHtml(L('pcsYetToAct', 'PCs yet to act: {{value0}}', { value0: combatants.filter(c => c.type === 'player' && c.status === 'active' && !c.acted).length }))}
                </div>
                <div style="font-size:0.75rem;color:var(--text2);max-width:34rem;">
                    ${escHtml(L('spotlightRule', "No initiative: the spotlight follows the fiction (ambushers act first). Each PC gets 1 Action + 1 Move and one Reaction. Adversaries take no turns — narrate their pressure; a PC may spend a Reaction to roll defense at DV = that adversary's Harm. New attacks and special moves cost Story Beats."))}
                </div>
            </div>

            <!-- Scene timers (shared with the Timers page and the VTT) -->
            <div class="enc-tracker-timers" style="background: var(--bg3); padding: 1rem; border-radius: 12px; margin-bottom: 1.25rem; border: 1px solid var(--border);">
                <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.5rem;">
                    <h3 style="margin:0;" data-i18n="feature.encounters.combat.timers">⏱️ Timers</h3>
                    <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                        <button class="btn btn-sm btn-secondary" id="combat-timer-add" data-i18n="feature.encounters.combat.timer">+ Timer</button>
                        <button class="btn btn-sm btn-ghost" id="combat-timer-open" title="Shelve, edit or reset on the Timers page" data-i18n-attr="title:feature.encounters.combat.shelveEditOrResetOnTheTimers" data-i18n="feature.encounters.combat.openTimers">Open Timers</button>
                    </div>
                </div>
                ${sceneTimers().filter(tm => tm.active !== false).map(tm => {
                    const full = (tm.current || 0) >= (tm.segments || 1);
                    const kind = TIMER_KINDS[tm.kind] || TIMER_KINDS.clock;
                    return `<div class="enc-tracker-timer" data-timer-id="${attr(tm.id)}" style="padding:0.5rem 0;border-top:1px solid var(--border);">
                        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.4rem;">
                            <div><strong>${kind.icon} ${escHtml(tm.name)}</strong> <span style="color:var(--text2);font-size:0.85rem;">${tm.current || 0}/${tm.segments}</span></div>
                            <div style="display:flex;gap:0.3rem;">
                                <button class="btn btn-xs btn-primary combat-timer-tick" data-result="clean" ${full ? 'disabled' : ''} title="Clean Success">+2</button>
                                <button class="btn btn-xs btn-secondary combat-timer-tick" data-result="partial" ${full ? 'disabled' : ''} title="Partial, or a Story Beat spend">+1</button>
                                <button class="btn btn-xs btn-ghost combat-timer-tick" data-result="back" ${tm.current ? '' : 'disabled'} title="Take one back">−1</button>
                            </div>
                        </div>
                        <div style="width:100%;height:10px;background:var(--bg4);border-radius:5px;overflow:hidden;margin-top:0.35rem;">
                            <div style="width:${Math.min(100, ((tm.current || 0) / (tm.segments || 1)) * 100)}%;height:100%;background:${full ? 'var(--red)' : tm.kind === 'progress' ? 'var(--green)' : 'var(--gold)'};border-radius:5px;transition:width 0.6s ease;"></div>
                        </div>
                        <div style="font-size:0.78rem;color:${full ? 'var(--red)' : 'var(--text3)'};margin-top:0.25rem;">${escHtml(full ? L('fullLabel', 'Full:') : L('whenItFillsLabel', 'When it fills:'))} ${escHtml(fillText(tm))}</div>
                    </div>`;
                }).join('') || `<div style="font-size:0.85rem;color:var(--text3);">${escHtml(L('noSceneTimers', 'No timers for this scene. Add a Threat timer for what is coming, or a Progress timer for what the party is working toward. Tick them on outcomes: +2 Clean Success, +1 Partial or a Story Beat.'))}</div>`}
            </div>

            <!-- Combatants (turn order) -->
            <div style="margin-bottom: 1.25rem;">
                <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;margin-bottom:0.75rem;">
                    <h3 style="margin:0;color:var(--gold);" data-i18n="feature.encounters.combat.combatants">⚔️ Combatants</h3>
                    <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
                        <button class="btn btn-sm btn-primary" id="combat-add-combatant" style="padding:0.4rem 0.75rem;font-size:0.85rem;" data-i18n="feature.encounters.combat.adversary">+ Adversary</button>
                        <button class="btn btn-sm btn-ghost" id="combat-add-player" style="padding:0.4rem 0.75rem;font-size:0.85rem;" data-i18n="feature.encounters.combat.player">👤 Player</button>
                        <button class="btn btn-sm btn-ghost" id="combat-add-obstacle" style="padding:0.4rem 0.75rem;font-size:0.85rem;" data-i18n="feature.encounters.combat.obstacle">🧱 Obstacle</button>
                        <button class="btn btn-sm btn-ghost" id="combat-import-factions" style="padding:0.4rem 0.75rem;font-size:0.85rem;" data-i18n="feature.encounters.combat.import">🏛️ Import</button>
                        <button class="btn btn-sm btn-ghost" id="combat-import-bestiary" style="padding:0.4rem 0.75rem;font-size:0.85rem;" data-i18n="feature.encounters.combat.bestiary">📖 Bestiary</button>
                        <button class="btn btn-sm ${rangeGridOpen ? 'btn-gold' : 'btn-ghost'}" id="combat-toggle-ranges" style="padding:0.4rem 0.75rem;font-size:0.85rem;">📏 Ranges</button>
                    </div>
                </div>

                <div style="font-size:0.7rem;color:var(--text3);text-transform:uppercase;letter-spacing:0.05em;margin:0.5rem 0 0.35rem;">👤 Players</div>
                <div id="combatant-list-players" style="max-height: 260px; overflow-y: auto; padding-inline-end: 0.5rem;">
                    ${playersHtml}
                </div>

                <div style="font-size:0.7rem;color:var(--text3);text-transform:uppercase;letter-spacing:0.05em;margin:0.85rem 0 0.35rem;">👾 Adversaries</div>
                <div id="combatant-list-adversaries" style="max-height: 260px; overflow-y: auto; padding-inline-end: 0.5rem;">
                    ${adversariesHtml}
                </div>
            </div>

            <!-- Obstacles: terrain, traps, doors, hazards — Harm/status tracked -->
            <!-- like anything else, but never in turn order and never "active". -->
            ${obstacles.length ? `
            <div style="margin-bottom: 1.25rem;">
                <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;margin-bottom:0.75rem;">
                    <h3 style="margin:0;color:var(--text2);" data-i18n="feature.encounters.combat.obstacles">🧱 Obstacles</h3>
                    <div style="font-size:0.7rem;color:var(--text3);">Never get a turn</div>
                </div>
                <div id="obstacle-list" style="max-height: 260px; overflow-y: auto; padding-inline-end: 0.5rem;">
                    ${obstaclesHtml}
                </div>
            </div>
            ` : ''}

            <!-- Story Beats Panel -->
            <div style="background:var(--bg3);padding:1rem;border-radius:12px;margin-bottom:1.25rem;border:1px solid var(--border);">
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.6rem;">
                    <h3 style="margin:0;color:var(--red);" data-i18n="feature.encounters.combat.storyBeats">⚡ Story Beats</h3>
                    <div style="display:flex;align-items:center;gap:0.3rem;">
                        <span style="font-size:0.8rem;color:var(--text2);">Bank:</span>
                        <button class="btn btn-xs btn-ghost sb-minus" style="font-weight:bold;">−</button>
                        <input type="number" id="sb-bank-input" value="${gmStoryBeats}" min="0" style="width:55px;text-align:center;font-size:0.8rem;background:var(--bg2);border:1px solid var(--border);border-radius:4px;padding:0.15rem;" />
                        <button class="btn btn-xs btn-ghost sb-plus" style="font-weight:bold;">+</button>
                    </div>
                </div>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0.4rem;">
                    ${defaultMovesHtml}
                    ${creatureMovesHtml}
                </div>
            </div>

            <!-- Range Grid -->
            ${rangeGridOpen ? buildRangeGridHtml() : ''}

            <!-- Combat Log -->
            ${combatLog.length > 0 ? `
            <div style="background:var(--bg3);border-radius:12px;padding:0.75rem;margin-bottom:1.25rem;border:1px solid var(--border);max-height:140px;overflow-y:auto;">
                <div style="font-size:0.7rem;color:var(--text3);text-transform:uppercase;letter-spacing:0.05em;margin-bottom:0.25rem;">📜 Combat Log</div>
                ${logHtml}
            </div>
            ` : ''}

            <!-- Controls -->
            <div style="display:flex;flex-wrap:wrap;gap:0.75rem;border-top:1px solid var(--border);padding-top:1.25rem;">
                <button class="btn btn-primary" id="combat-next" style="flex:1;min-width:100px;padding:0.6rem;" title="${escHtml(L('newRoundTitle', "Clears every PC's turn and Reaction marks"))}">
                    ${escHtml(L('newRound', '⏭️ New round'))}
                </button>
                <button class="btn btn-ghost" id="combat-clear-log" style="flex:0 0 auto;padding:0.6rem;" data-i18n="feature.encounters.combat.log">🗑️ Log</button>
                <button class="btn btn-danger" id="combat-close-tracker" style="flex:1;min-width:100px;padding:0.6rem;" data-i18n="feature.encounters.combat.close">✖️ Close</button>
            </div>
        </div>

        <style>
            @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
            @keyframes slideUp { from { opacity: 0; transform: translateY(30px) scale(0.95); } to { opacity: 1; transform: translateY(0) scale(1); } }
            @keyframes pulse { 0%, 100% { opacity: 0.6; } 50% { opacity: 1; } }
            .combatant-entry { transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1); }
            .combatant-entry:hover:not(.defeated) { background: var(--bg4) !important; transform: translateX(4px); }
            [dir="rtl"] .combatant-entry:hover:not(.defeated) { transform: translateX(-4px); }
            .combatant-entry.active { border-color: var(--gold) !important; background: rgba(212,175,55,0.1) !important; }
            .combatant-entry.defeated .combatant-number { background: var(--bg4) !important; }
            #combatant-list::-webkit-scrollbar { width: 6px; }
            #combatant-list::-webkit-scrollbar-track { background: var(--bg3); border-radius: 3px; }
            #combatant-list::-webkit-scrollbar-thumb { background: var(--border); border-radius: 3px; }
            #combatant-list::-webkit-scrollbar-thumb:hover { background: var(--text3); }
            .badge { display: inline-block; padding: 0.05rem 0.35rem; border-radius: 10px; font-size: 0.62rem; font-weight: 600; color: white; line-height: 1.4; }
            .faction-badge { background: var(--gold); }
            .patron-badge { background: var(--purple); }
            .follower-badge { background: var(--green); }
            .asset-badge { background: var(--blue); }
            .rival-badge { background: var(--red); }
            .btn { transition: all 0.2s ease; }
            .btn:hover { transform: translateY(-1px); box-shadow: 0 4px 12px rgba(0,0,0,0.2); }
            .btn:active { transform: scale(0.96); }
        </style>
    `;
    const hostContainer = document.getElementById('app-content') || document.body;
    if (!trackerHiddenSiblings) {
        trackerHiddenSiblings = Array.from(hostContainer.children);
        trackerHiddenSiblings.forEach(ch => { ch.style.display = 'none'; });
    }
    hostContainer.appendChild(modal);
    const turnControls = modal.querySelector('#combat-next')?.parentElement;
    if (turnControls) {
        turnControls.classList.add('enc-turn-controls');
        modal.querySelector('.combat-modal > div')?.after(turnControls);
    }
    for (const eventName of ['click', 'change', 'keydown']) modal.addEventListener(eventName, event => {
        if (!canSetRange() && !event.target.closest('#combat-close, #combat-close-tracker')) {
            event.preventDefault(); event.stopImmediatePropagation();
            showToast(i18nText("feature.encounters.combat.onlyTheGMCanChangeTheTracker", null, "Only the GM can change the tracker."), 'warning');
        }
    }, true);
    // Retain scroll position during actions; long rosters must not jump to the top.

    // EVENT LISTENERS
    modal.querySelector('#combat-close')?.addEventListener('click', closeTracker);
    modal.querySelector('#combat-close-tracker')?.addEventListener('click', closeTracker);

    modal.querySelectorAll('.combat-timer-tick').forEach(btn => {
        btn.addEventListener('click', () => tickSceneTimer(btn.closest('[data-timer-id]')?.dataset.timerId, btn.dataset.result));
    });
    modal.querySelector('#combat-timer-add')?.addEventListener('click', addSceneTimer);
    modal.querySelector('#combat-timer-open')?.addEventListener('click', () => { closeTracker(); location.hash = 'timers'; });

    modal.querySelector('#combat-add-combatant')?.addEventListener('click', addCombatant);
    modal.querySelector('#combat-add-player')?.addEventListener('click', addPlayer);
    modal.querySelector('#combat-add-obstacle')?.addEventListener('click', addObstacle);
    modal.querySelector('#combat-import-factions')?.addEventListener('click', importFromFactions);
    modal.querySelector('#combat-import-bestiary')?.addEventListener('click', importFromBestiary);
    modal.querySelector('#combat-toggle-ranges')?.addEventListener('click', () => {
        rangeGridOpen = !rangeGridOpen;
        renderTracker();
    });

    modal.querySelectorAll('.range-cell').forEach(cell => {
        cell.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!canSetRange()) {
                showToast(i18nText("feature.encounters.combat.onlyTheGMCanChangeRanges", null, "Only the GM can change ranges."), 'warning');
                return;
            }
            cycleRangeBand(cell.dataset.a, cell.dataset.b);
            renderTracker();
        });
    });

    modal.querySelector('#combat-next')?.addEventListener('click', nextCombatant);
    modal.querySelector('#combat-clear-log')?.addEventListener('click', () => {
        combatLog = [];
        renderTracker();
        showToast(i18nText("feature.encounters.combat.combatLogCleared", null, "🧹 Combat log cleared"), 'info');
    });

    // SB bank controls
    modal.querySelector('.sb-minus')?.addEventListener('click', () => adjustSB(-1));
    modal.querySelector('.sb-plus')?.addEventListener('click', () => adjustSB(1));
    modal.querySelector('#sb-bank-input')?.addEventListener('change', (e) => {
        const val = parseInt(e.target.value, 10);
        gmStoryBeats = isNaN(val) ? 0 : Math.max(0, val);
        saveSBBank();
    });
    modal.querySelectorAll('.sb-spend-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const cost = parseInt(btn.dataset.cost, 10);
            const label = btn.dataset.label;
            spendSB(cost, label);
        });
    });

    // Entry actions — every row carries data-list ('combatants' or
    // 'obstacles') + data-index so the same handlers work for both lists.
    // There's no more click-to-focus: side-based turns don't have a single
    // "focused" combatant, so the range grid (📏 Ranges button) is the only
    // place ranges are set now.
    function listFor(el) { return el.dataset.list === 'obstacles' ? obstacles : combatants; }

    modal.querySelectorAll('.combat-damage-btn').forEach(btn => {
        btn.addEventListener('click', (e) => { e.stopPropagation(); damageEntry(listFor(btn), parseInt(btn.dataset.index)); });
    });
    modal.querySelectorAll('.combat-fatigue-btn').forEach(btn => {
        btn.addEventListener('click', (e) => { e.stopPropagation(); fatigueEntry(listFor(btn), parseInt(btn.dataset.index)); });
    });
    modal.querySelectorAll('.combat-acted-btn, .combat-reaction-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const c = listFor(btn)[parseInt(btn.dataset.index)];
            if (!c) return;
            const key = btn.classList.contains('combat-acted-btn') ? 'acted' : 'reactionUsed';
            c[key] = !c[key];
            if (c[key]) addLog('turn', key === 'acted' ? `${c.name} takes the spotlight.` : `${c.name} spends a Reaction to defend.`);
            renderTracker();
        });
    });
    modal.querySelectorAll('.combat-resolve-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const c = listFor(btn)[parseInt(btn.dataset.index)];
            if (!c) return;
            c.status = c.status === 'defeated' ? 'active' : 'defeated';
            addLog('damage', c.status === 'defeated' ? `${c.name}: its Resolution is met.` : `${c.name}: Resolution reopened.`);
            renderTracker();
        });
    });
    modal.querySelectorAll('.combat-heal-btn').forEach(btn => {
        btn.addEventListener('click', (e) => { e.stopPropagation(); healEntry(listFor(btn), parseInt(btn.dataset.index)); });
    });
    modal.querySelectorAll('.combat-toggle-btn').forEach(btn => {
        btn.addEventListener('click', (e) => { e.stopPropagation(); toggleEntry(listFor(btn), parseInt(btn.dataset.index)); });
    });
    modal.querySelectorAll('.combat-remove-btn').forEach(btn => {
        btn.addEventListener('click', (e) => { e.stopPropagation(); removeEntry(btn.dataset.list, parseInt(btn.dataset.index)); });
    });
    modal.querySelectorAll('.combat-weapon-toggle').forEach(btn => {
        btn.addEventListener('click', (e) => { e.stopPropagation(); cycleWeaponType(listFor(btn), parseInt(btn.dataset.index)); });
    });
    modal.querySelectorAll('.combat-maxmeaning-btn').forEach(btn => {
        btn.addEventListener('click', (e) => { e.stopPropagation(); toggleMaxMeaning(listFor(btn), parseInt(btn.dataset.index)); });
    });
    modal.querySelectorAll('.combat-role-toggle').forEach(btn => {
        btn.addEventListener('click', (e) => { e.stopPropagation(); toggleObstacleRole(btn.dataset.list, parseInt(btn.dataset.index)); });
    });

    // Keyboard shortcuts
    if (keyHandler) {
        document.removeEventListener('keydown', keyHandler);
        keyHandler = null;
    }
    keyHandler = (e) => {
        if (!modal || !modal.parentNode) {
            document.removeEventListener('keydown', keyHandler);
            keyHandler = null;
            return;
        }
        if (e.key === ' ' && !e.target.closest('input, textarea, select, button, [contenteditable="true"]')) {
            e.preventDefault();
            modal.querySelector('#combat-next')?.click();
        }
    };
    document.addEventListener('keydown', keyHandler);

    broadcastCombatStatus();
}

// ============================================================
// CLOSE TRACKER
// ============================================================

export function closeTracker() {
    trackerGeneration++;
    persistTracker();
    if (keyHandler) {
        document.removeEventListener('keydown', keyHandler);
        keyHandler = null;
    }
    if (modal && modal.parentNode) {
        modal.parentNode.removeChild(modal);
    }
    modal = null;

    if (trackerHiddenSiblings) {
        trackerHiddenSiblings.forEach(ch => { ch.style.display = ''; });
        trackerHiddenSiblings = null;
    }

    if (isConnectedToServer()) {
        try { sendEvent({ type: 'combat-status-update', combat: null }); } catch (e) { /* ignore */ }
    }

    currentEncounterId = null;
    window.dispatchEvent(new Event('fe-combat-round'));
    import('./index.js').then(module => module.renderEncounters());
}

// ============================================================
// COMBATANT MANAGEMENT
// ============================================================

function addLog(type, message) {
    logRecordingEvent('encounter', message);
    const time = new Date().toLocaleTimeString();
    combatLog.push({ type, message, time });
    if (combatLog.length > 50) combatLog.shift();
}

// Called from the VTT chat bridge (see vtt-connected.js) so that rolls made
// in chat while a combat is live show up in the tracker's log too, instead
// of vanishing once the chat scrolls past. No-ops when no encounter/tracker
// is active so it's safe to call unconditionally.
export function logExternalAction(sender, message, type = 'info') {
    if (!currentEncounterId) return;
    addLog(type, `${sender}: ${message}`);
    persistTracker();
    if (modal && modal.parentNode) renderTracker();
}

function promptWeaponClass(defaultClass) {
    const typed = (prompt(i18nText("feature.encounters.combat.weaponClassLightMediumHeavyOrRanged", null, "Weapon class: light, medium, heavy, light ranged, ranged or heavy ranged"), defaultClass || 'medium') || defaultClass || 'medium').toLowerCase().trim();
    const typePrompt = { 'light ranged': 'ranged-light', 'heavy ranged': 'ranged-heavy', 'medium ranged': 'ranged' }[typed] || typed;
    return WEAPON_CLASS_LABEL[typePrompt] ? typePrompt : 'medium';
}

function addCombatant() {
    const name = prompt(i18nText("feature.encounters.combat.enterAdversaryName", null, "Enter adversary name:"));
    if (!name) return;
    const tl = Math.max(1, Math.min(10, parseInt(prompt(i18nText("feature.encounters.combat.threatLevel110SetsResilience3", null, "Threat Level 1–10 (sets Resilience: 3 at TL 1–3, 8 at TL 4–6, 8 per phase at TL 7–9):"), '3'), 10) || 3));
    const step = armorStep(prompt(i18nText("feature.encounters.combat.armorNoneLightMediumHeavySuperiorMythic", null, "Armor: none, light, medium, heavy, superior, mythic — or a Step 0–5:"), 'none') || 'none');
    const dealt = parseInt(prompt(i18nText("feature.encounters.combat.harmItDealsOnAHit", null, "Harm it deals on a hit:"), String([1, 1, 2, 2, 3, 3, 4, 5, 6, 8][tl - 1])), 10) || 2;
    const weaponClass = promptWeaponClass('medium');
    const track = adversaryTrack({ tl, armor: step, harm: dealt });

    const newAdversary = fitNewcomer({
        ...track,
        id: 'combat-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9),
        name,
        harm: 0,
        armorType: ARMOR_STEPS[step],
        weaponClass,
        maxHarm: track.resilienceMax || 1,
        tl,
        status: 'active',
        notes: '',
        type: 'adversary',
        objectiveType: currentEncounterObjectiveType,
        customLabel: currentEncounterCustomLabel,
        customTickLabel: currentEncounterCustomTickLabel,
        linkedFaction: getLinkedFaction(name),
        linkedPatron: getLinkedPatron(name),
        linkedFollower: getLinkedFollower(name),
        linkedAsset: getLinkedAsset(name),
        linkedRival: getLinkedRival(name)
    });
    syncBar(newAdversary);
    combatants.push(newAdversary);
    initRangeForNewCombatant(newAdversary);
    addLog('info', `Added adversary: ${name}`);
    renderTracker();
    showToast(i18nText("feature.encounters.combat.addedValue", { value0: name }, "👾 Added {{value0}}"), 'success');
}

function addPlayer() {
    const name = prompt(i18nText("feature.encounters.combat.enterPlayerName", null, "Enter player name:"));
    if (!name) return;
    // A roster character with this name supplies Body and armor.
    const roster = (getState().characters || []).find(ch => (ch.name || '').toLowerCase() === name.trim().toLowerCase());
    const body = roster ? (roster.body || 1) : (parseInt(prompt(i18nText("feature.encounters.combat.bodyTheFatigueTrackSize", null, "Body (the Fatigue track size):"), '2'), 10) || 2);
    const step = roster ? armorStep(roster.armorStep ?? roster.armorType ?? roster.armor ?? 0) : armorStep(prompt(i18nText("feature.encounters.combat.armorNoneLightMediumHeavySuperiorMythic", null, "Armor: none, light, medium, heavy, superior, mythic — or a Step 0–5:"), 'none') || 'none');
    const weaponClass = promptWeaponClass('medium');
    const track = characterTrack({ body, armor: step });

    const newPlayer = {
        ...track,
        id: 'combat-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9),
        name: `👤 ${name}`,
        harm: 0,
        harmLevel: Math.min(3, roster?.harm || 0),
        fatigue: Math.min(roster?.fatigue || 0, track.fatigueMax - 1),
        armorType: ARMOR_STEPS[step],
        weaponClass,
        maxHarm: 3,
        status: 'active',
        notes: 'Player character',
        type: 'player',
        objectiveType: currentEncounterObjectiveType,
        customLabel: currentEncounterCustomLabel,
        customTickLabel: currentEncounterCustomTickLabel
    };
    syncBar(newPlayer);
    combatants.push(newPlayer);
    initRangeForNewCombatant(newPlayer);
    addLog('info', `Added player: ${name}`);
    renderTracker();
    showToast(i18nText("feature.encounters.combat.addedPlayerValue", { value0: name }, "👤 Added player {{value0}}"), 'success');
}

// Obstacles — terrain, traps, doors, hazards. Deliberately no initiative,
// weapon class, or armor prompt: an obstacle never acts and never attacks,
// it just has Harm/status like anything else worth tracking on the map.
function addObstacle() {
    const name = prompt(i18nText("feature.encounters.combat.enterObstacleNameEGBarredDoor", null, "Enter obstacle name (e.g. \"Barred door\", \"Rope bridge\", \"Collapsing ceiling\"):"));
    if (!name) return;
    const harm = parseInt(prompt(i18nText("feature.encounters.combat.maxHarmStructure120", null, "Max Harm/Structure (1-20):"), '3') || '3');

    const newObstacle = {
        id: 'combat-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9),
        name,
        harm: 0,
        fatigue: 0,
        armorType: 'none',
        maxHarm: Math.min(Math.max(harm, 1), 20),
        status: 'active',
        notes: '',
        type: 'obstacle',
        objectiveType: currentEncounterObjectiveType,
        customLabel: currentEncounterCustomLabel,
        customTickLabel: currentEncounterCustomTickLabel
    };
    obstacles.push(newObstacle);
    addLog('info', `Added obstacle: ${name}`);
    renderTracker();
    showToast(i18nText("feature.encounters.combat.addedValue_1y6ov", { value0: name }, "🧱 Added {{value0}}"), 'success');
}

function importFromFactions() {
    const state = getState();
    if (!state.factions) {
        showToast(i18nText("feature.encounters.combat.noFactionsDataFound", null, "No factions data found."), 'warning');
        return;
    }
    const factions = state.factions.factions || [];
    if (factions.length === 0) {
        showToast(i18nText("feature.encounters.combat.noFactionsToImportFrom", null, "No factions to import from."), 'warning');
        return;
    }
    const options = factions.map((f, i) => `${i+1}. ${f.name}`).join('\n');
    const choice = prompt(i18nText("feature.encounters.combat.selectAFactionToImportAsA", { value0: options }, "Select a faction to import as a combatant:\n{{value0}}\n\nEnter number:"));
    if (!choice) return;
    const idx = parseInt(choice) - 1;
    if (idx < 0 || idx >= factions.length) {
        showToast(i18nText("feature.encounters.combat.invalidSelection", null, "Invalid selection"), 'error');
        return;
    }
    const faction = factions[idx];
    const newFactionCombatant = {
        id: 'combat-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9),
        name: faction.name,
        harm: 0,
        fatigue: 0,
        armorType: 'none',
        // weaponClass intentionally left unset — a Faction is an abstract force,
        // not a single combatant with a weapon, so we don't flag range issues for it.
        maxHarm: 4 + Math.abs(faction.standing || 0),
        status: 'active',
        notes: `Faction: ${faction.agenda || 'No agenda'}`,
        type: 'adversary',
        objectiveType: currentEncounterObjectiveType,
        customLabel: currentEncounterCustomLabel,
        customTickLabel: currentEncounterCustomTickLabel,
        linkedFaction: faction
    };
    combatants.push(newFactionCombatant);
    initRangeForNewCombatant(newFactionCombatant);
    addLog('info', `Imported faction: ${faction.name}`);
    renderTracker();
    showToast(i18nText("feature.encounters.combat.importedValue", { value0: faction.name }, "🏛️ Imported {{value0}}"), 'success');
}

async function importFromBestiary() {
    const creatures = await loadBestiaryData();
    if (!creatures || creatures.length === 0) {
        showToast(i18nText("feature.encounters.combat.bestiaryNotLoadedYet", null, "Bestiary not loaded yet."), 'error');
        return;
    }

    // Renders inline within the tracker panel itself — no floating overlay.
    const existingPanel = modal?.querySelector('#bestiary-import-panel');
    if (existingPanel) existingPanel.remove();

    const searchModal = document.createElement('div');
    searchModal.id = 'bestiary-import-panel';
    searchModal.style.cssText = `
        background: var(--bg-panel); padding: 1rem; border-radius: 10px;
        border: 1px solid var(--border); margin: 0.75rem auto 0; max-width: 520px;
    `;
    searchModal.innerHTML = `
        <h3 style="margin-top:0;" data-i18n="feature.encounters.combat.importFromBestiary">📖 Import from Bestiary</h3>
        <input type="text" id="bestiary-import-search" placeholder="Search creatures..."
               style="width:100%; padding:0.4rem; margin-bottom:0.5rem;" data-i18n-attr="placeholder:feature.encounters.combat.searchCreatures">
        <div id="bestiary-import-list" style="max-height:300px; overflow-y:auto;"></div>
        <button id="bestiary-import-close" class="btn btn-sm btn-ghost"
                style="margin-top:0.5rem;" data-i18n="feature.encounters.combat.close_q68uf">Close</button>
    `;
    modal?.appendChild(searchModal);

    const searchInput = searchModal.querySelector('#bestiary-import-search');
    const listContainer = searchModal.querySelector('#bestiary-import-list');
    const closeBtn = searchModal.querySelector('#bestiary-import-close');

    function renderList(filter = '') {
        const term = filter.toLowerCase().trim();
        const filtered = creatures.filter(c =>
            (c.name || '').toLowerCase().includes(term) ||
            (getCreatureDescription(c) || '').toLowerCase().includes(term)
        );
        if (filtered.length === 0) {
            listContainer.innerHTML = '<div style="color:var(--text3);padding:1rem;">No creatures found.</div>';
            return;
        }
        listContainer.innerHTML = filtered.map(c => `
            <div class="bestiary-import-item" data-name="${attr(c.name)}"
                 style="padding:0.5rem; border-bottom:1px solid var(--border); cursor:pointer;
                        display:flex; justify-content:space-between; align-items:center;flex-wrap:wrap;gap:0.4rem;">
                <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap;">
                    <strong style="font-size:0.9rem;">${escHtml(c.name)}</strong>
                    ${c.tl !== undefined ? `<span style="font-size:0.65rem;color:var(--red);">TL${c.tl}</span>` : ''}
                    ${c.class ? `<span style="font-size:0.65rem;color:var(--gold);">Class ${escHtml(c.class)}</span>` : ''}
                    ${c.category ? `<span class="badge badge-${getCategoryBadgeColor(c.category)}" style="font-size:0.6rem;color:white;">${escHtml(c.category)}</span>` : ''}
                </div>
                <span style="font-size:0.75rem;color:var(--text3);max-width:220px;overflow:hidden;text-overflow:ellipsis;">
                    ${escHtml((getCreatureDescription(c) || '').slice(0, 60))}${((getCreatureDescription(c) || '').length > 60 ? '…' : '')}
                </span>
            </div>
        `).join('');

        listContainer.querySelectorAll('.bestiary-import-item').forEach(item => {
            item.addEventListener('click', () => {
                const name = item.dataset.name;
                const entry = creatures.find(e => e.name === name);
                if (!entry) return;

                const state = getState();
                const encounter = state.encounters?.find(e => String(e.id) === String(currentEncounterId));
                if (encounter) {
                    if (!encounter.adversaries) encounter.adversaries = [];
                    const exists = encounter.adversaries.some(a => a.name.toLowerCase() === name.toLowerCase());
                    if (!exists) {
                        encounter.adversaries.push({
                            name: entry.name,
                            body: getCreatureDescription(entry) || '',
                            tl: entry.tl,
                            class: entry.class || '',
                            category: entry.category || '',
                            stats: entry.stats || {},
                            sb_spends: entry.sb_spends || [],
                            armor: entry.armor,
                            harm: entry.harm,
                            fatigue: entry.fatigue,
                            resilience: entry.resilience,
                            resolution: entry.resolution || '',
                            weaponClass: deriveWeaponClass(entry)
                        });
                        saveState();
                    }
                }

                const isObstacle = looksLikeObstacle(entry);
                const track = adversaryTrack(entry);
                const newCombatant = {
                    ...(isObstacle ? {} : track),
                    id: 'combat-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9),
                    name: entry.name || 'Adversary',
                    harm: 0,
                    fatigue: 0,
                    armorType: ARMOR_STEPS[track.armorStep],
                    // Only set if the bestiary entry actually specifies it — otherwise
                    // leave untracked rather than guessing a weight class for a monster.
                    weaponClass: deriveWeaponClass(entry),
                    maxHarm: isObstacle ? tlToMaxHarm(entry.tl) : (track.resilienceMax || 1),
                    status: 'active',
                    notes: getCreatureDescription(entry) || '',
                    type: isObstacle ? 'obstacle' : 'adversary',
                    objectiveType: currentEncounterObjectiveType,
                    customLabel: currentEncounterCustomLabel,
                    customTickLabel: currentEncounterCustomTickLabel,
                    tl: entry.tl,
                    class: entry.class || '',
                    category: entry.category || '',
                    sbSpends: entry.sb_spends || [],
                    stats: entry.stats || {},
                    linkedFaction: getLinkedFaction(entry.name),
                    linkedPatron: getLinkedPatron(entry.name),
                    linkedFollower: getLinkedFollower(entry.name),
                    linkedAsset: getLinkedAsset(entry.name),
                    linkedRival: getLinkedRival(entry.name)
                };
                if (isObstacle) {
                    obstacles.push(newCombatant);
                } else {
                    Object.assign(newCombatant, fitNewcomer(newCombatant));
                    syncBar(newCombatant);
                    combatants.push(newCombatant);
                    initRangeForNewCombatant(newCombatant);
                }
                addLog('info', `Imported bestiary ${isObstacle ? 'obstacle' : 'creature'}: ${entry.name}`);
                renderTracker();
                showToast(i18nText("feature.encounters.combat.importedValue_pggae", { value0: entry.name }, "📖 Imported {{value0}}"), 'success');
                searchModal.remove();
            });
        });
    }

    searchInput.addEventListener('input', (e) => renderList(e.target.value));
    closeBtn.addEventListener('click', () => searchModal.remove());

    renderList('');
    searchInput.focus();
}

// A new round: clear every PC's turn and Reaction marks. Timers do not tick
// on their own — the SRD ticks them on outcomes and SB spends (+1 Segment).
function nextCombatant() {
    endRound();
}

function endRound() {
    round++;
    window.dispatchEvent(new Event('fe-combat-round'));
    turnPhase = 'players';
    for (const c of combatants) { c.acted = false; c.reactionUsed = false; }
    addLog('info', `Round ${round} — turns and Reactions refresh`);
    renderTracker();
    showToast(i18nText("feature.encounters.combat.roundValueBegins", { value0: round }, "🔚 Round {{value0}} begins"), 'info');
}

// ─── damageEntry/healEntry etc. work on either `combatants` or `obstacles` —
// pass the list explicitly so one set of functions covers both. ──────────

function trackAmount(list, idx) {
    const name = list === obstacles ? 'obstacles' : 'combatants';
    const row = [...modal.querySelectorAll('.combatant-entry')].find(el => el.dataset.list === name && Number(el.dataset.index) === idx);
    const amount = parseTrackAmount(row?.querySelector('.combat-amount')?.value);
    if (amount === null) showToast(i18nText("feature.encounters.combat.enterAWholeNumberAmountFrom1", null, "Enter a whole-number amount from 1 to 999."), 'warning');
    return amount;
}

function damageEntry(list, idx) {
    if (idx < 0 || idx >= list.length) return;
    const c = list[idx];
    const isCombat = isCombatType(c.objectiveType);
    const objType = resolveObjectiveType(c.objectiveType, c);

    const amount = trackAmount(list, idx);
    if (amount === null) return;

    if (!isCombat) {
        // Non-combat clocks are a plain current/max track — no armor
        // conversion, no Fatigue, no "defeated" status. Hitting max just
        // resolves the clock; whether that's success or failure for THIS
        // clock is the GM's own maxMeansSuccess toggle (see UI), not assumed.
        c.harm = Math.min(c.harm + amount, c.maxHarm);
        addLog('damage', `${c.name} ${objType.progressVerb}s ${amount} ${objType.progressLabel} (${c.harm}/${c.maxHarm})`);
        if (c.harm >= c.maxHarm && c.status !== 'resolved') {
            c.status = 'resolved';
            const maxIsSuccess = c.maxMeansSuccess === true;
            addLog('damage', `${c.name}'s ${objType.label} clock is full — ${maxIsSuccess ? 'succeeded' : 'failed'}!`);
            showToast(i18nText("feature.encounters.combat.valueValueSValueClockIsFull", { value0: maxIsSuccess ? '✅' : '❌', value1: c.name, value2: objType.label }, "{{value0}} {{value1}}'s {{value2}} clock is full!"), maxIsSuccess ? 'success' : 'error');
        } else {
            showToast(i18nText("feature.encounters.combat.valueValueValueValueValue", { value0: objType.icon, value1: c.name, value2: objType.progressLabel, value3: c.harm, value4: c.maxHarm }, "{{value0}} {{value1}}: {{value2}} {{value3}}/{{value4}}"), 'warning');
        }
        renderTracker();
        return;
    }

    // SRD procedures: adversaries take Armor, then Resilience; PCs take
    // Armor, then Harm levels and Fatigue (encounters/resolution.js).
    if ((c.type === 'adversary' && c.resilienceMax !== undefined) || (c.type === 'player' && c.harmLevel !== undefined)) {
        const wasDefeated = c.status === 'defeated';
        const result = c.type === 'player' ? hitCharacter(c, amount) : hitAdversary(c, amount);
        syncBar(c);
        addLog('damage', `${c.name} takes a Harm ${amount} hit: ${result.notes.join(' ')}`);
        if (!wasDefeated && c.status === 'defeated') showToast(i18nText("feature.encounters.combat.valueValue_1993z", { value0: c.name, value1: c.type === 'player' ? 'incapacitated' : 'defeated' }, "💀 {{value0}}: {{value1}}"), 'error');
        else showToast(i18nText("feature.encounters.combat.valueValue_1993z", { value0: c.name, value1: result.notes[0] }, "💥 {{value0}}: {{value1}}"), 'warning');
        renderTracker();
        return;
    }

    // Obstacles and older entries — plain Harm/Fatigue track.
    const armorType = c.armorStep ?? c.armorType ?? 'none';
    const { through, fatigue } = convertHit(amount, armorStep(armorType));
    if (through > 0) c.fatigue = 0;
    // Apply remaining harm
    if (through > 0) {
        c.harm = Math.min(c.harm + through, c.maxHarm);
        addLog('damage', `${c.name} takes ${through} harm (${c.harm}/${c.maxHarm})`);
        if (c.harm >= c.maxHarm && c.status !== 'defeated') {
            c.status = 'defeated';
            addLog('damage', `${c.name} is defeated!`);
            showToast(i18nText("feature.encounters.combat.valueIsDefeated", { value0: c.name }, "💀 {{value0}} is defeated!"), 'error');
        } else {
            showToast(i18nText("feature.encounters.combat.valueTakesValueHarmValueValue", { value0: c.name, value1: through, value2: c.harm, value3: c.maxHarm }, "💥 {{value0}} takes {{value1}} harm ({{value2}}/{{value3}})"), 'warning');
        }
    } else if (fatigue > 0) {
        showToast(i18nText("feature.encounters.combat.valueAbsorbsHarmGainsValueFatigue", { value0: c.name, value1: fatigue }, "🛡️ {{value0}} absorbs harm, gains {{value1}} Fatigue"), 'info');
    } else {
        showToast(i18nText("feature.encounters.combat.valueSArmorCompletelyAbsorbsTheDamage", { value0: c.name }, "🛡️ {{value0}}'s armor completely absorbs the damage."), 'info');
    }
    if (fatigue > 0) {
        c.fatigue = (c.fatigue || 0) + fatigue;
        addLog('damage', `${c.name} gains ${fatigue} Fatigue from armor (${armorType})`);
    }
    renderTracker();
}

function fatigueEntry(list, idx) {
    const c = list[idx];
    if (!c) return;
    const amount = trackAmount(list, idx);
    if (amount === null) return;
    const notes = fatigueAdversary(c, amount);
    syncBar(c);
    addLog('damage', `${c.name} marks ${amount} Fatigue (${c.fatigue}/${c.fatigueMax}). ${notes.join(' ')}`);
    renderTracker();
}

function healEntry(list, idx) {
    if (idx < 0 || idx >= list.length) return;
    const c = list[idx];
    const isCombat = isCombatType(c.objectiveType);
    const objType = resolveObjectiveType(c.objectiveType, c);

    const amount = trackAmount(list, idx);
    if (amount === null) return;

    if (!isCombat) {
        c.harm = Math.max(c.harm - amount, 0);
        if (c.status === 'resolved' && c.harm < c.maxHarm) {
            c.status = 'active';
            addLog('heal', `${c.name}'s ${objType.label} clock reopens — no longer resolved.`);
            showToast(i18nText("feature.encounters.combat.valueValueSClockReopens", { value0: objType.icon, value1: c.name }, "{{value0}} {{value1}}'s clock reopens"), 'success');
        } else {
            addLog('heal', `${c.name} ${objType.reliefVerb}s ${amount} ${objType.reliefLabel} (${c.harm}/${c.maxHarm})`);
            showToast(i18nText("feature.encounters.combat.valueValueValueValueValue", { value0: objType.icon, value1: c.name, value2: objType.reliefLabel, value3: c.harm, value4: c.maxHarm }, "{{value0}} {{value1}}: {{value2}} {{value3}}/{{value4}}"), 'success');
        }
        renderTracker();
        return;
    }

    if (c.type === 'adversary' && c.resilienceMax !== undefined) {
        restoreResilience(c, amount);
        syncBar(c);
        addLog('heal', `${c.name}: Resilience restored to ${c.resilience}/${c.resilienceMax} (correction)`);
        renderTracker();
        return;
    }
    if (c.type === 'player' && c.harmLevel !== undefined) {
        c.harmLevel = Math.max(0, c.harmLevel - amount);
        if (c.status === 'defeated' && c.harmLevel < 3) c.status = 'active';
        syncBar(c);
        addLog('heal', `${c.name} treated: Harm ${c.harmLevel}`);
        renderTracker();
        return;
    }

    c.harm = Math.max(c.harm - amount, 0);
    if (c.status === 'defeated' && c.harm < c.maxHarm) {
        c.status = 'active';
        addLog('heal', `${c.name} revived!`);
        showToast(i18nText("feature.encounters.combat.valueRevived", { value0: c.name }, "💚 {{value0}} revived!"), 'success');
    } else {
        addLog('heal', `${c.name} healed for ${amount} (${c.harm}/${c.maxHarm})`);
        showToast(i18nText("feature.encounters.combat.valueHealedForValue", { value0: c.name, value1: amount }, "💚 {{value0}} healed for {{value1}}"), 'success');
    }
    renderTracker();
}

/**
 * Toggle whether hitting max on a non-combat clock represents success or
 * failure for that specific clock — scenario-dependent (GM's call), e.g. a
 * "heist alarm" clock hitting max is bad; a "skill challenge progress"
 * clock hitting max is good. No-op for combat entries (defeat/revive is
 * the real mechanic there, not this toggle).
 */
function toggleMaxMeaning(list, idx) {
    if (idx < 0 || idx >= list.length) return;
    const c = list[idx];
    if (isCombatType(c.objectiveType)) return;
    c.maxMeansSuccess = !(c.maxMeansSuccess === true);
    renderTracker();
}

function toggleEntry(list, idx) {
    if (idx >= 0 && idx < list.length) {
        const c = list[idx];
        c.status = c.status === 'active' ? 'inactive' : 'active';
        addLog('info', `${c.name} ${c.status === 'active' ? 'activated' : 'deactivated'}`);
        showToast(c.status === 'active'
            ? i18nText('feature.encounters.combat.combatantActivated', { name: c.name }, '{{name}} activated')
            : i18nText('feature.encounters.combat.combatantDeactivated', { name: c.name }, '{{name}} deactivated'), 'info');
        renderTracker();
    }
}

// Cycle a combatant's weapon: unset/other → Light → Medium → Heavy → Ranged → Light → ...
const WEAPON_CLASS_CYCLE = ['light', 'medium', 'heavy', 'ranged-light', 'ranged', 'ranged-heavy'];
function cycleWeaponType(list, idx) {
    if (idx < 0 || idx >= list.length) return;
    const c = list[idx];
    const currentPos = WEAPON_CLASS_CYCLE.indexOf(c.weaponClass);
    c.weaponClass = WEAPON_CLASS_CYCLE[(currentPos + 1) % WEAPON_CLASS_CYCLE.length];
    addLog('info', `${c.name} switched to ${weaponTypeLabel(c)}`);
    renderTracker();
}

// Correct the best-effort 👾/🧱 guess by moving an entry between the
// combatants list (turn order) and the obstacles list (never a turn).
function toggleObstacleRole(listName, idx) {
    const fromList = listName === 'obstacles' ? obstacles : combatants;
    if (idx < 0 || idx >= fromList.length) return;
    const [entry] = fromList.splice(idx, 1);
    if (listName === 'obstacles') {
        entry.type = 'adversary';
        combatants.push(entry);
        initRangeForNewCombatant(entry);
        addLog('info', `${entry.name} is now an adversary — it takes a turn.`);
    } else {
        clearRangeForCombatant(entry.id);
        entry.type = 'obstacle';
        obstacles.push(entry);
        addLog('info', `${entry.name} is now an obstacle — it never takes a turn.`);
    }
    renderTracker();
}

function removeEntry(listName, idx) {
    const list = listName === 'obstacles' ? obstacles : combatants;
    if (idx >= 0 && idx < list.length) {
        if (confirm(i18nText("feature.encounters.combat.removeValue", { value0: list[idx].name }, "Remove {{value0}}?"))) {
            const name = list[idx].name;
            const removedId = list[idx].id;
            list.splice(idx, 1);
            if (listName !== 'obstacles') clearRangeForCombatant(removedId);
            addLog('info', `Removed ${name}`);
            renderTracker();
            showToast(i18nText("feature.encounters.combat.removedValue", { value0: name }, "🗑️ Removed {{value0}}"), 'info');
        }
    }
}

function getCategoryBadgeColor(category) {
    const map = {
        'beast': 'green', 'undead': 'red', 'humanoid': 'blue', 'fiend': 'purple',
        'construct': 'gold', 'plant': 'green', 'dragon': 'red', 'elemental': 'blue',
        'celestial': 'gold', 'abomination': 'purple'
    };
    return map[(category || '').toLowerCase()] || 'gold';
}

// ============================================================
// EXTERNAL API
// ============================================================

export function isTrackerOpen(encounterId) {
    return !!modal && String(currentEncounterId) === String(encounterId);
}

export function getLiveCombatants() {
    return combatants.map(c => ({
        id: c.id, name: c.name, type: c.type, status: c.status,
        harm: c.harm, maxHarm: c.maxHarm, fatigue: c.fatigue || 0, armorType: c.armorType || 'none',
        weaponClass: c.weaponClass,
        objectiveType: c.objectiveType || DEFAULT_OBJECTIVE_TYPE,
        customLabel: c.customLabel || '', customTickLabel: c.customTickLabel || '',
        maxMeansSuccess: c.maxMeansSuccess === true,
        dealsHarm: c.dealsHarm || 0,
        resilience: c.resilience, resilienceMax: c.resilienceMax, puzzle: !!c.puzzle,
        acted: !!c.acted, reactionUsed: !!c.reactionUsed
    }));
}

/**
 * Obstacles never take a turn, so they're not part of getTrackerState's
 * `combatants`/turn-order data — but a VTT map view still wants their
 * Harm/status. Exposed separately so a caller that only cares about turn
 * order doesn't have to filter them back out.
 */
export function getLiveObstacles() {
    return obstacles.map(c => ({
        id: c.id, name: c.name, status: c.status,
        harm: c.harm, maxHarm: c.maxHarm,
        objectiveType: c.objectiveType || DEFAULT_OBJECTIVE_TYPE,
        customLabel: c.customLabel || '', customTickLabel: c.customTickLabel || '',
        maxMeansSuccess: c.maxMeansSuccess === true
    }));
}

/**
 * Snapshot of the tracker's live in-memory state for read-only display
 * elsewhere (e.g. the VTT sidebar's mini combat tracker card). The tracker
 * itself is a single module-level session — as long as the SPA page hasn't
 * been reloaded, this stays queryable even after the GM closes the modal, so
 * a player can glance at whose turn it is and their range without the
 * Encounters tab open.
 *
 * No initiative: "active" means PCs who have not yet taken this round's turn. There's no single "active
 * combatant" anymore, just an active side. `activeCombatantIds` lists every
 * id on that side; `activeCombatantId` is kept (first of that list, or null)
 * for older callers that only ever expected one.
 */
export function getTrackerState() {
    const activeSide = combatantsInPhase().filter(c => c.status === 'active');
    return {
        encounterId: currentEncounterId,
        isModalOpen: !!modal,
        round,
        turnPhase,
        turnPhaseLabel: phaseLabel(),
        activeCombatantIds: activeSide.map(c => c.id),
        activeCombatantId: activeSide[0]?.id || null,
        combatants: combatants.map(c => ({
            id: c.id, name: c.name, type: c.type, status: c.status,
            harm: c.harm, maxHarm: c.maxHarm, fatigue: c.fatigue || 0, armorType: c.armorType || 'none',
            weaponClass: c.weaponClass,
            objectiveType: c.objectiveType || DEFAULT_OBJECTIVE_TYPE,
            customLabel: c.customLabel || '', customTickLabel: c.customTickLabel || '',
            maxMeansSuccess: c.maxMeansSuccess === true,
            dealsHarm: c.dealsHarm || 0,
            resilience: c.resilience, resilienceMax: c.resilienceMax, puzzle: !!c.puzzle,
            acted: !!c.acted, reactionUsed: !!c.reactionUsed
        })),
        obstacles: getLiveObstacles()
    };
}

/**
 * Range band between two combatants by id (see rangeMap/getRangeBand above).
 * Exposed read-only for the VTT mini tracker's "range to you" chip.
 */
export function getRangeBandBetween(idA, idB) {
    return getRangeBand(idA, idB);
}

// getRangeBandInfo(bandKey) — label/short/color lookup for a band key — is
// already defined above (used internally); exported here too so external
// callers (VTT mini tracker) don't need to duplicate RANGE_BANDS.
export { getRangeBandInfo };

export function setTrackerRangeByName(nameA, nameB, bandKey) {
    if (!modal) return false;
    const a = combatants.find(c => (c.name || '').toLowerCase() === (nameA || '').toLowerCase());
    const b = combatants.find(c => (c.name || '').toLowerCase() === (nameB || '').toLowerCase());
    if (!a || !b) return false;
    setRangeBand(a.id, b.id, bandKey);
    renderTracker();
    return true;
}

// ============================================================
// EXPORTS
// ============================================================

export default { openTracker };
