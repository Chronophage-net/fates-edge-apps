import { arrangeDiceWorkspace, setPlanCap } from './workspace.js';
import { OUTCOME_MEANING } from './odds.js';
import { getDiceModes } from './modes.js';
/**
 * Dice feature - Roll dice and view history
 * UI for the Fate's Edge resolution system
 * Uses the core dice engine for all rolling logic
 * Supports explicitly selected deterministic replay for testing
 * Supports WebSocket sync for multiplayer
 */

// Import from core modules
import { t as i18nText, tn as i18nPlural } from '@core/i18n.js';
import { logToSession, addVTTEvent } from '@features/gm-tools/index.js';
import { escHtml, safeParseInt, maxBoonsForXp, getTierFromXp } from '@core/utils.js';
import { addRoll, getState, saveState, updateCharacter } from '@core/state.js';
// Import the core dice engine
import { performRoll, MAX_POOL, TIER_MAX_POOL, rollDie, Xorshift128, getSeed, setSeed, generateSeed as createSeed, getRandom, getRandomInt, getRandomIntInclusive } from '@core/dice.js';
// Import WebSocket for sync
import { isConnectedToServer, onEvent, offEvent, sendMessage as sendWSMessage } from '@core/websocket.js';
// NEW: a11y -- remote rolls already get a showToast() (aria-live via
// #toast-container) in the rollHandler below, but the LOCAL roller's own
// result previously only ever landed in the visible #roll-result DOM node,
// with no screen-reader announcement of what just happened. See
// core/a11y-announce.js's file header for why this is a separate,
// screen-reader-only channel from Toast.js.
import { announce } from '@core/a11y-announce.js';
import { logRecordingEvent } from '@core/media.js';
import { mountStrikeDeeper, isAttackSkill } from '@features/characters/strike-deeper.js';

// Localised labels (keys under feature.dice.roller.*).
const L = (key, fallback, params = null) => i18nText(`feature.dice.roller.${key}`, params, fallback);

let container = null;
let wsListeners = new Map();
const rollSetup = {attr:'2',skill:'1',dv:'3',position:'controlled',boons:'0'};
let lastResult = null;
let rollFor = { id: '', attr: '', skill: '', apply: true };

const ATTRIBUTES = ['body', 'wits', 'spirit', 'presence'];
const SKILLS = ['melee', 'ranged', 'athletics', 'stealth', 'endurance', 'craft', 'sway', 'deception', 'performance', 'insight', 'lore', 'arcana'];
const cap = s => s[0].toUpperCase() + s.slice(1);
const rosterChar = () => (getState().characters || []).find(c => String(c.id) === String(rollFor.id)) || null;
const tierCap = char => (char ? (TIER_MAX_POOL[getTierFromXp(char.totalXp || 0).tier] || MAX_POOL) : MAX_POOL);

function rollForHtml() {
    const chars = getState().characters || [];
    const char = rosterChar();
    return `
        <div class="dice-roll-for">
            <div class="field"><label for="roll-character" data-i18n="feature.dice.rollFor">Roll for</label>
                <select id="roll-character"><option value="" data-i18n="feature.dice.anyoneEnterNumbers">Anyone — enter numbers</option>${chars.map(c => `<option value="${escHtml(String(c.id))}" ${String(c.id) === String(rollFor.id) ? 'selected' : ''}>${escHtml(c.name || 'Unnamed')}</option>`).join('')}</select></div>
            ${char ? `
            <div class="field"><label for="roll-attr-name" data-i18n="feature.dice.attributeFromSheet">Attribute from sheet</label>
                <select id="roll-attr-name"><option value="">—</option>${ATTRIBUTES.map(a => `<option value="${a}" ${a === rollFor.attr ? 'selected' : ''}>${cap(a)} ${char[a] ?? 1}</option>`).join('')}</select></div>
            <div class="field"><label for="roll-skill-name" data-i18n="feature.dice.skillFromSheet">Skill from sheet</label>
                <select id="roll-skill-name"><option value="">—</option>${SKILLS.map(s => `<option value="${s}" ${s === rollFor.skill ? 'selected' : ''}>${cap(s)} ${char.skills?.[s] ?? 0}</option>`).join('')}</select></div>
            <p class="dice-roll-for-note">${escHtml(L('rollForNote', '{{value0}} — Boons: {{value1}} · Tier {{value2}} pool cap {{value3}} dice.', { value0: char.name || L('thisCharacter', 'This character'), value1: char.boons || 0, value2: getTierFromXp(char.totalXp || 0).tier, value3: tierCap(char) }))}
                <label class="inline-check"><input type="checkbox" id="roll-apply-boons" ${rollFor.apply ? 'checked' : ''}> ${escHtml(L('applyBoons', 'Spend and gain Boons on the sheet'))}</label>
                <br><span class="text-muted" data-i18n="feature.dice.fatigueHarmTalentsAndGearApplyWhen">Fatigue, Harm, talents and gear apply when you roll from the character sheet.</span></p>` : ''}
        </div>`;
}

// Seed controls and rolls share the same engine. Replay mode is explicit and session-only.
async function generateSeed() {
    const seed = createSeed();
    setSeed(seed);
    return seed;
}

// ============================================================
// TOAST NOTIFICATION
// ============================================================

function showToast(message, type = 'info') {
    if (window.showToast) {
        window.showToast(message, type);
        return;
    }
    
    const colors = {
        info: 'var(--text)',
        success: 'var(--green)',
        error: 'var(--red)',
        warning: 'var(--orange)'
    };
    
    const toast = document.createElement('div');
    toast.style.cssText = `
        position: fixed;
        bottom: 20px;
        left: 50%; /* rtl-physical: viewport centering */
        transform: translateX(-50%);
        background: var(--bg2);
        color: ${colors[type] || colors.info};
        padding: 0.8rem 1.5rem;
        border-radius: var(--radius);
        border: 1px solid var(--border);
        box-shadow: 0 4px 12px rgba(0,0,0,0.3);
        z-index: 9999;
        font-size: 0.9rem;
        max-width: 90%;
        animation: slideUp 0.3s ease;
    `;
    toast.textContent = message;
    document.body.appendChild(toast);
    
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transition = 'opacity 0.3s ease';
        setTimeout(() => {
            if (toast.parentNode) toast.parentNode.removeChild(toast);
        }, 300);
    }, 3000);
}

// ============================================================
// RENDER
// ============================================================

export function render(el) {
    // The landing page's "Roll" button hands over a character to roll for.
    try {
        const pending = sessionStorage.getItem('fe-pending-roll-for');
        if (pending) { sessionStorage.removeItem('fe-pending-roll-for'); rollFor = { ...rollFor, id: pending, attr: '', skill: '' }; }
    } catch { /* storage unavailable */ }
    
    container = el;
    const seed = getSeed();
    const isDeterministic = !!seed;
    const isConnected = isConnectedToServer();
    
    container.innerHTML = `
        <h1 class="page-title" data-i18n="feature.dice.diceRoller">🎲 Dice Roller</h1>
        <p class="page-sub" data-i18n="feature.dice.rollDiceWithTheFateSEdge">Roll dice with the Fate's Edge resolution system.</p>
        
        <!-- Connection & Seed Status -->
        <div class="panel" style="padding:0.3rem 0.8rem;margin-bottom:0.5rem;background:var(--bg3);border-inline-start:3px solid ${isConnected ? 'var(--green)' : 'var(--text3)'};">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.3rem;">
                <span style="font-size:0.8rem;color:var(--text2);">
                    ${isConnected ? '🟢 Connected to server' : '📡 Local mode'}
                    ${isDeterministic ? ` 🎲 Deterministic (seed: ${escHtml(String(seed).substring(0, 8))}...)` : ' 🔀 Cryptographic RNG'}
                </span>
                <div style="display:flex;gap:0.3rem;flex-wrap:wrap;">
                    <button class="btn btn-xs btn-ghost" id="seed-regenerate" title="Regenerate seed" data-i18n-attr="title:feature.dice.regenerateSeed" data-i18n="feature.dice.newSeed">🔄 New Seed</button>
                    <button class="btn btn-xs btn-ghost" id="seed-clear" title="Clear seed (use crypto)" data-i18n-attr="title:feature.dice.clearSeedUseCrypto" data-i18n="feature.dice.clearSeed">🧹 Clear Seed</button>
                </div>
            </div>
        </div>
        
        <div class="panel">
            ${rollForHtml()}
            <div class="form-row">
                <div class="field small">
                    <label data-i18n="feature.dice.attribute">Attribute</label>
                    <select id="roll-attr">
                        <option value="1">1</option>
                        <option value="2" selected>2</option>
                        <option value="3">3</option>
                        <option value="4">4</option>
                        <option value="5">5</option>
                        <option value="6">6</option>
                    </select>
                </div>
                <div class="field small">
                    <label data-i18n="feature.dice.skill">Skill</label>
                    <select id="roll-skill">
                        <option value="0">0</option>
                        <option value="1" selected>1</option>
                        <option value="2">2</option>
                        <option value="3">3</option>
                        <option value="4">4</option>
                        <option value="5">5</option>
                        <option value="6">6</option>
                    </select>
                </div>
                <div class="field small">
                    <label data-i18n="feature.dice.dv">DV</label>
                    <select id="roll-dv">
                        <option value="1" data-i18n="feature.dice.1Trivial">1 · trivial</option>
                        <option value="2" data-i18n="feature.dice.2Easy">2 · easy</option>
                        <option value="3" selected data-i18n="feature.dice.3Standard">3 · standard</option>
                        <option value="4" data-i18n="feature.dice.4Hard">4 · hard</option>
                        <option value="5" data-i18n="feature.dice.5VeryHard">5 · very hard</option>
                        <option value="6" data-i18n="feature.dice.6TierIV">6 · Tier IV+</option>
                        <option value="7" data-i18n="feature.dice.7TierIV">7 · Tier IV+</option>
                        <option value="8" data-i18n="feature.dice.8TierIV">8 · Tier IV+</option>
                    </select>
                </div>
                <div class="field small">
                    <label data-i18n="feature.dice.position">Position</label>
                    <select id="roll-position">
                        <option value="controlled" selected data-i18n="feature.dice.controlled">Controlled</option>
                        <option value="dominant" data-i18n="feature.dice.dominant">Dominant</option>
                        <option value="desperate" data-i18n="feature.dice.desperate">Desperate</option>
                    </select>
                </div>
                <div class="field small">
                    <label data-i18n="feature.dice.boons">Boons</label>
                    <select id="roll-boons" title="Each Boon spent improves Position one step; past Dominant, a Boon is +1 die" data-i18n-attr="title:feature.dice.eachBoonSpentImprovesPositionOneStep">
                        <option value="0" selected>0</option>
                        <option value="1">1</option>
                        <option value="2">2</option>
                        <option value="3">3</option>
                        <option value="4">4</option>
                        <option value="5">5</option>
                        <option value="6">6</option>
                        <option value="7">7</option>
                    </select>
                </div>
            </div>
            
            <!-- Quick Roll Presets -->
            <div class="preset-rolls" style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-bottom:0.5rem;">
                <button class="btn btn-sm btn-ghost" data-roll-preset="combat" data-i18n="feature.dice.combat32DV3">⚔️ Combat (3+2, DV3)</button>
                <button class="btn btn-sm btn-ghost" data-roll-preset="stealth" data-i18n="feature.dice.stealth23DV4">👤 Stealth (2+3, DV4)</button>
                <button class="btn btn-sm btn-ghost" data-roll-preset="social" data-i18n="feature.dice.social22DV3">💬 Social (2+2, DV3)</button>
                <button class="btn btn-sm btn-ghost" data-roll-preset="magic" data-i18n="feature.dice.magic14DV5">🔮 Magic (1+4, DV5)</button>
                <button class="btn btn-sm btn-ghost" data-roll-preset="desperate" data-i18n="feature.dice.desperate22DV4Desperate">🔥 Desperate (2+2, DV4, Desperate)</button>
                <button class="btn btn-sm btn-ghost" data-roll-preset="deterministic" data-i18n="feature.dice.deterministicDemo">🎲 Deterministic Demo</button>
            </div>
            
            <div class="flex">
                <button class="btn btn-gold" id="roll-btn" data-i18n="feature.dice.roll">🎲 Roll</button>
                <button class="btn btn-sm" id="roll-clear-history" data-i18n="feature.dice.clearHistory">🗑️ Clear History</button>
                <button class="btn btn-sm" id="roll-export-history" data-i18n="feature.dice.export">📤 Export</button>
            </div>
        </div>
        
        <div id="roll-result" class="panel" style="display:none;"></div>
        
        <div class="panel">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;">
                <h3 style="margin:0;" data-i18n="feature.dice.rollHistory">📜 Roll History</h3>
                <div id="roll-stats" style="font-size:0.8rem;color:var(--text2);"></div>
            </div>
            <div id="roll-history" style="max-height:300px;overflow-y:auto;margin-top:0.5rem;">
                <span class="text-muted" data-i18n="feature.dice.noRollsYet">No rolls yet.</span>
            </div>
        </div>
    `;
    
    setPlanCap(tierCap(rosterChar()));
    arrangeDiceWorkspace(container, rollSetup, null, getDiceModes());
    attachEvents();
    attachRollFor();
    if (lastResult) displayResult(lastResult);
    renderHistory();
    updateStats();
    setupWebSocketSync();
    
    return container;
}

// ============================================================
// WEBSOCKET SYNC
// ============================================================

function setupWebSocketSync() {
    cleanupWebSocketListeners();
    
    if (!isConnectedToServer()) {
        console.log('[Dice] Not connected to server, local mode only');
        return;
    }
    
    // Listen for roll results from other clients
    const rollHandler = (data) => {
        if (!data) return;
        console.log('[Dice] Received roll from server:', data);
        
        // Add to history with remote flag
        const rollData = {
            ...data,
            id: data.id || `remote_${Date.now()}`,
            timestamp: data.timestamp || new Date().toISOString(),
            remote: true,
            sender: data.sender || 'Remote'
        };
        
        addRoll(rollData);
        renderHistory();
        updateStats();
        
        showToast(i18nText("feature.dice.valueRolledValue", {
            value0: data.sender || i18nText('common.remote', null, 'Remote'),
            value1: data.outcome || i18nText('feature.dice.dice', null, 'Dice')
        }, "🎲 {{value0}} rolled: {{value1}}"), 'info');
    };
    
    try {
        onEvent('roll-result', rollHandler);
        wsListeners.set('roll-result', rollHandler);
        console.log('[Dice] WebSocket sync enabled');
    } catch (e) {
        console.warn('[Dice] Could not setup WebSocket sync:', e);
    }
}

function cleanupWebSocketListeners() {
    for (const [event, handler] of wsListeners) {
        try {
            offEvent(event, handler);
        } catch (e) {
            console.debug('[Dice] Error removing listener:', e);
        }
    }
    wsListeners.clear();
}

// ============================================================
// EVENTS
// ============================================================

function attachEvents() {
    // Roll button
    const rollBtn = document.getElementById('roll-btn');
    if (rollBtn) {
        const newBtn = rollBtn.cloneNode(true);
        rollBtn.parentNode.replaceChild(newBtn, rollBtn);
        newBtn.addEventListener('click', handleRoll);
    }
    
    // Clear button
    const clearBtn = document.getElementById('roll-clear-history');
    if (clearBtn) {
        const newBtn = clearBtn.cloneNode(true);
        clearBtn.parentNode.replaceChild(newBtn, clearBtn);
        newBtn.addEventListener('click', clearHistory);
    }
    
    // Export button
    const exportBtn = document.getElementById('roll-export-history');
    if (exportBtn) {
        const newBtn = exportBtn.cloneNode(true);
        exportBtn.parentNode.replaceChild(newBtn, exportBtn);
        newBtn.addEventListener('click', exportHistory);
    }
    
    // Preset buttons
    document.querySelectorAll('[data-roll-preset]').forEach(btn => {
        const newBtn = btn.cloneNode(true);
        btn.parentNode.replaceChild(newBtn, btn);
        newBtn.addEventListener('click', function() {
            const preset = this.dataset.rollPreset;
            applyPreset(preset);
        });
    });
    
    // Seed controls
    const seedRegenerate = document.getElementById('seed-regenerate');
    if (seedRegenerate) {
        seedRegenerate.addEventListener('click', async function() {
            const newSeed = await generateSeed();
            render(container);
            showToast(i18nText("feature.dice.newSeedGeneratedValue", { value0: newSeed.substring(0, 8) }, "🎲 New seed generated: {{value0}}..."), 'success');
        });
    }
    
    const seedClear = document.getElementById('seed-clear');
    if (seedClear) {
        seedClear.addEventListener('click', function() {
            if (confirm(i18nText("feature.dice.clearTheDeterministicSeedThisWillUse", null, "Clear the deterministic seed? This will use cryptographic RNG instead."))) {
                setSeed(null);
                render(container);
                showToast(i18nText("feature.dice.seedClearedUsingCryptographicRNG", null, "🧹 Seed cleared. Using cryptographic RNG."), 'info');
            }
        });
    }
    
    // Native buttons already support Enter/Space. A document-level Enter
    // listener caused duplicate rolls and also rolled when activating Export.

}

// Picking a character fills Attribute and Skill from the sheet.
function attachRollFor() {
    const setField = (id, value) => {
        const el = document.getElementById(id);
        if (!el || value === undefined) return;
        el.value = String(Math.max(Number(el.options?.[0]?.value) || 0, Math.min(Number(el.options?.[el.options.length - 1]?.value) || 8, Number(value) || 0)));
        el.dispatchEvent(new Event('change'));
    };
    document.getElementById('roll-character')?.addEventListener('change', e => {
        rollFor = { ...rollFor, id: e.target.value };
        render(container);
    });
    document.getElementById('roll-attr-name')?.addEventListener('change', e => {
        rollFor.attr = e.target.value;
        if (rollFor.attr) setField('roll-attr', rosterChar()?.[rollFor.attr] ?? 1);
    });
    document.getElementById('roll-skill-name')?.addEventListener('change', e => {
        rollFor.skill = e.target.value;
        if (rollFor.skill) setField('roll-skill', rosterChar()?.skills?.[rollFor.skill] ?? 0);
    });
    document.getElementById('roll-apply-boons')?.addEventListener('change', e => { rollFor.apply = e.target.checked; });
}

/** Redraw the "Roll for" block, so its Boon count follows the sheet. */
function refreshRollForNote() {
    const block = document.querySelector('.dice-roll-for');
    if (!block) return;
    block.outerHTML = rollForHtml();
    attachRollFor();
}

// ============================================================
// PRESETS
// ============================================================

function applyPreset(preset) {
    const presets = {
        combat: { attr: 3, skill: 2, dv: 3, position: 'controlled', boons: 0 },
        stealth: { attr: 2, skill: 3, dv: 4, position: 'controlled', boons: 0 },
        social: { attr: 2, skill: 2, dv: 3, position: 'controlled', boons: 0 },
        magic: { attr: 1, skill: 4, dv: 5, position: 'controlled', boons: 0 },
        desperate: { attr: 2, skill: 2, dv: 4, position: 'desperate', boons: 0 },
        deterministic: { attr: 3, skill: 3, dv: 4, position: 'controlled', boons: 1 }
    };
    
    const p = presets[preset];
    if (!p) return;
    
    document.getElementById('roll-attr').value = p.attr;
    document.getElementById('roll-skill').value = p.skill;
    document.getElementById('roll-dv').value = p.dv;
    document.getElementById('roll-position').value = p.position;
    document.getElementById('roll-boons').value = p.boons;
    
    container?.dispatchEvent(new Event('dice-preset-change'));

}

// ============================================================
// ROLL HANDLING
// ============================================================

function handleStandardModeRoll(mode, settings) {
    for (const field of mode.fields || []) {
        const rawValue = settings[field.key];
        if (field.key === 'target' && rawValue === '') continue;
        const value = Number(rawValue);
        if (!Number.isSafeInteger(value)) throw new Error(`${field.label} must be a whole number.`);
        if (field.type === 'select' && !field.options.includes(value)) throw new Error(`Choose a valid ${field.label.toLowerCase()}.`);
        if (field.type === 'number' && (value < field.min || value > field.max)) throw new Error(`${field.label} must be between ${field.min} and ${field.max}.`);
    }
    const count = Number(settings.count ?? mode.dice?.count ?? 1);
    const sides = Number(settings.sides ?? mode.dice?.sides ?? 20);
    const modifier = Number(settings.modifier ?? 0);
    const target = settings.target === undefined || settings.target === null || settings.target === '' ? null : Number(settings.target);
    if (!Number.isSafeInteger(count) || count < 1 || count > 100) throw new Error('Dice count must be a whole number from 1 to 100.');
    if (!Number.isSafeInteger(sides) || sides < 2 || sides > 1000) throw new Error('Die sides must be a whole number from 2 to 1,000.');
    if (!Number.isSafeInteger(modifier) || Math.abs(modifier) > 1000) throw new Error('Modifier must be a whole number from -1,000 to 1,000.');
    if (target !== null && (!Number.isSafeInteger(target) || Math.abs(target) > 10000)) throw new Error('Target must be a whole number from -10,000 to 10,000.');

    const dice = Array.from({ length: count }, () => getRandomIntInclusive(1, sides));
    const total = dice.reduce((sum, face) => sum + face, 0) + modifier;
    const success = target === null ? null : total >= target;
    const outcome = success === null ? 'Total' : success ? 'Success' : 'Miss';
    const outcomeClass = success === null ? 'standard-roll' : success ? 'clean-success' : 'miss';
    const targetLabel = mode.fields?.find(field => field.key === 'target')?.label || 'Target';
    const result = {
        modeId: mode.id,
        modeName: mode.name,
        dice,
        pool: count,
        sides,
        modifier,
        total,
        target,
        targetLabel,
        successes: success ? 1 : 0,
        storyBeats: 0,
        outcome,
        outcomeClass,
        resultText: target === null ? `${outcome}: ${total}` : `${outcome}: ${total} vs ${target}`,
        deterministic: !!getSeed(),
        seed: getSeed()
    };
    const char = rosterChar();
    result.sender = char?.name || '';
    lastResult = result;

    const rollData = {
        id: Date.now().toString(),
        timestamp: new Date().toISOString(),
        modeId: mode.id,
        modeName: mode.name,
        count,
        sides,
        modifier,
        target,
        targetLabel,
        pool: count,
        dice,
        total,
        successes: result.successes,
        storyBeats: 0,
        outcome,
        outcomeClass,
        resultText: result.resultText,
        deterministic: result.deterministic,
        seed: result.seed,
        sender: char?.name || 'You'
    };
    addRoll(rollData);
    logRecordingEvent('roll', `${mode.name}: ${dice.join(', ')}${modifier ? ` ${modifier > 0 ? '+' : '−'} ${Math.abs(modifier)}` : ''} = ${total}${target === null ? '' : ` vs ${target}`} — ${outcome}`);
    try {
        logToSession(`🎲 ${mode.name}: ${result.resultText}`, 'info');
        addVTTEvent('dice_roll', { ...rollData, mode: mode.id });
    } catch { /* session/VTT logging is optional */ }

    displayResult(result);
    announce(result.resultText);
    renderHistory();
    updateStats();
    if (isConnectedToServer()) {
        try { sendWSMessage('roll-result', rollData); }
        catch (error) { console.warn('[Dice] Could not broadcast roll:', error); }
    }
}

function handleRoll() {
    try {
        const standardMode = container?.getDiceModeValues?.();
        if (standardMode) {
            handleStandardModeRoll(standardMode.mode, standardMode.values);
            return;
        }
        const attrEl = document.getElementById('roll-attr');
        const skillEl = document.getElementById('roll-skill');
        const dvEl = document.getElementById('roll-dv');
        const positionEl = document.getElementById('roll-position');
        const boonsEl = document.getElementById('roll-boons');
        
        if (!attrEl || !skillEl || !dvEl || !positionEl || !boonsEl) {
            console.error('Form elements not found');
            return;
        }
        
        const attr = safeParseInt(attrEl.value, 2);
        const skill = safeParseInt(skillEl.value, 1);
        const dv = safeParseInt(dvEl.value, 3);
        const position = positionEl.value;
        const boons = safeParseInt(boonsEl.value, 0);
        
        if (isNaN(attr) || isNaN(skill) || isNaN(dv) || isNaN(boons)) {
            showError('Invalid input values. Please check your selections.');
            return;
        }
        
        const char = rosterChar();
        if (char && rollFor.apply && boons > (char.boons || 0)) {
            showError(`${char.name || 'This character'} holds only ${char.boons || 0} Boon${char.boons === 1 ? '' : 's'}.`);
            return;
        }

        const result = performRoll(attr, skill, dv, position, boons, { maxPool: tierCap(char) });
        result.sender = char?.name || '';
        result.label = char && (rollFor.attr || rollFor.skill) ? [rollFor.attr, rollFor.skill].filter(Boolean).map(cap).join(' + ') : '';

        // Boons on the sheet: spent before the roll, gained on a Partial (1) or Miss (2).
        if (char && rollFor.apply) {
            const gained = result.outcomeClass === 'partial' ? 1 : result.outcomeClass === 'miss' ? 2 : 0;
            const after = Math.min(maxBoonsForXp(char.totalXp || 0), (char.boons || 0) - boons + gained);
            result.boonLedger = { before: char.boons || 0, spent: boons, gained, after };
            updateCharacter(char.id, { boons: after });
            refreshRollForNote();
            const boonSelect = document.getElementById('roll-boons');
            if (boonSelect) { boonSelect.value = '0'; boonSelect.dispatchEvent(new Event('change')); }
        }
        
        // Log to session and VTT
        try {
        const outcomeText = result.resultText || result.outcome || 'Unknown';
        logToSession(`🎲 Dice roll: ${outcomeText} (${result.successes || 0} successes, ${result.storyBeats || 0} SB)`, 'info');
        addVTTEvent('dice_roll', {
            attr: attr,
            skill: skill,
            dv: dv,
            position: position,
            pool: result.pool,
            dice: result.dice,
            successes: result.successes,
            storyBeats: result.storyBeats,
            outcome: result.outcome,
            outcomeClass: result.outcomeClass
        });

} catch (e) { /* ignore */ }
        if (!result || typeof result !== 'object') {
            console.error('Invalid result from performRoll:', result);
            showError('Failed to perform roll. Please try again.');
            return;
        }
        
        const rollData = {
            id: Date.now().toString(),
            timestamp: new Date().toISOString(),
            attr,
            skill,
            dv,
            position,
            boons,
            pool: result.pool,
            dice: result.dice,
            initialDice: result.initialDice,
            successes: result.successes,
            storyBeats: result.storyBeats,
            outcome: result.outcome,
            resultText: result.resultText,
            outcomeClass: result.outcomeClass,
            reRolls: result.reRolls,
            reRolledDice: result.reRolledDice,
            rerollSuccesses: result.rerollSuccesses,
            rerollStoryBeats: result.rerollStoryBeats,
            requestedPosition: result.requestedPosition,
            autoSuccesses: result.autoSuccesses,
            label: result.label,
            deterministic: !!getSeed(),
            seed: getSeed(),
            sender: result.sender || 'You'
        };
        
        addRoll(rollData);
        logRecordingEvent('roll', `${rollData.sender && rollData.sender !== 'You' ? `${rollData.sender}: ` : ''}${result.resultText} — ${result.successes} success${result.successes === 1 ? '' : 'es'} vs DV ${dv}${result.storyBeats ? `, ${result.storyBeats} SB` : ''} [${(result.dice || []).join(', ')}]`);
        lastResult = result;
        displayResult(result);
        if (char && rollFor.apply) offerStrikeDeeper(result, char, boons);
        // NEW: a11y -- announce the local roll's outcome to screen readers
        // (see the import above). Kept concise on purpose: successes,
        // story beats, and the outcome label are the numbers a player
        // actually needs, not every individual die face.
        const successes = result.successes || 0;
        const storyBeats = result.storyBeats || 0;
        const successPhrase = i18nPlural('feature.dice.successCount', successes, null, '{{count}} successes');
        const storyBeatPhrase = i18nPlural('feature.dice.storyBeatCount', storyBeats, null, '{{count}} story beats');
        announce(i18nText('feature.dice.rollAnnouncement', {
            result: result.resultText || result.outcome || i18nText('feature.dice.aDicePool', null, 'a dice pool'),
            successes: successPhrase,
            storyBeats: storyBeatPhrase
        }, 'Rolled {{result}}: {{successes}}, {{storyBeats}}.'));
        renderHistory();
        updateStats();
        
        if (isConnectedToServer()) {
            try {
                sendWSMessage('roll-result', rollData);
            } catch (e) {
                console.warn('[Dice] Could not broadcast roll:', e);
            }
        }
    } catch (error) {
        console.error('Error during roll:', error);
        showError(error.message || 'An unexpected error occurred during the roll.');
    }
}

function showError(message) {
    const resultEl = document.getElementById('roll-result');
    if (resultEl) {
        resultEl.style.display = 'block';
        resultEl.innerHTML = `
            <div style="text-align:center;padding:0.5rem;color:var(--red);">
                <div style="font-weight:bold;">❌ Error</div>
                <div style="font-size:0.9rem;color:var(--text2);">${escHtml(String(message))}</div>
            </div>
        `;
    }
}

// ============================================================
// DISPLAY
// ============================================================

function displayResult(result) {
    const resultEl = document.getElementById('roll-result');
    if (!resultEl) return;

    if (result.modeId) {
        const faces = Array.isArray(result.dice) ? result.dice : [];
        const dice = faces.map(value => `<span class="dice-chip">${Number(value)}</span>`).join('');
        const modifierText = result.modifier ? ` ${result.modifier > 0 ? '+' : '−'} ${Math.abs(result.modifier)}` : '';
        const targetText = result.target === null || result.target === undefined ? '' : ` vs ${escHtml(result.targetLabel || 'Target')} ${Number(result.target)}`;
        resultEl.style.display = 'block';
        resultEl.innerHTML = `
            <div class="dice-result">
                ${result.sender ? `<div class="dice-result-who">${escHtml(result.sender)}</div>` : ''}
                <div class="dice-result-outcome" style="color:${result.outcomeClass === 'clean-success' ? 'var(--green)' : result.outcomeClass === 'miss' ? 'var(--red)' : 'var(--text)'};">${escHtml(result.outcome || 'Total')}: ${Number(result.total)}</div>
                <div class="dice-chips" aria-label="Dice">${dice}</div>
                <div class="dice-result-meta"><span>${escHtml(result.modeName || 'Dice')} · ${faces.length}d${Number(result.sides)}${modifierText}${targetText}</span></div>
            </div>`;
        return;
    }
    
    const outcomeColors = {
        'clean-success': 'var(--green)',
        'success-with-sb': 'var(--gold)',
        'partial': 'var(--orange)',
        'miss': 'var(--red)'
    };
    
    const color = outcomeColors[result.outcomeClass] || 'var(--text)';
    
    const rerolled = (result.reRolledDice || [])[0];
    let rerollMarked = false;
    const chips = (result.dice || []).map(d => {
        const isReroll = rerolled && !rerollMarked && d === rerolled.new && (rerollMarked = true);
        const cls = d === 10 ? 'is-ten' : d >= 6 ? 'is-hit' : d === 1 ? 'is-one' : '';
        return `<span class="dice-chip ${cls}${isReroll ? ' is-reroll' : ''}" title="${isReroll ? escHtml(L('rerolledFrom', 're-rolled from {{value0}}', { value0: rerolled.old })) : ''}">${d}</span>`;
    }).join('');
    const posLabel = p => ({ dominant: L('positionDominant', 'Dominant'), controlled: L('positionControlled', 'Controlled'), desperate: L('positionDesperate', 'Desperate') }[p] || p);
    const positionLine = result.requestedPosition && result.requestedPosition !== result.position
        ? `${posLabel(result.requestedPosition)} → ${posLabel(result.position)} (${L('boonsSpent', 'Boons spent: {{value0}}', { value0: result.boons })})`
        : posLabel(result.position || 'controlled');
    const rerollLine = rerolled ? `${result.position === 'dominant' ? L('dominantRerolled', 'Dominant re-rolled a failure') : L('desperateRerolled', 'Desperate re-rolled a success')}: ${rerolled.old} → ${rerolled.new}` : '';
    const ledger = result.boonLedger;
    const seed = getSeed();

    resultEl.style.transition = 'transform 0.3s ease, opacity 0.3s ease';
    resultEl.style.transform = 'scale(0.95)';
    resultEl.style.opacity = '0.7';
    resultEl.style.display = 'block';
    resultEl.innerHTML = `
        <div class="dice-result">
            ${result.sender ? `<div class="dice-result-who">${escHtml(result.sender)}${result.label ? ` · ${escHtml(result.label)}` : ''}</div>` : ''}
            <div class="dice-result-outcome" style="color:${color};">${escHtml(result.resultText || 'Unknown')}</div>
            <p class="dice-result-meaning">${escHtml(L(`meaning.${result.outcomeClass}`, OUTCOME_MEANING[result.outcomeClass] || ''))}</p>
            <div class="dice-chips" aria-label="Dice" data-i18n-attr="aria-label:feature.dice.dice">${chips}</div>
            <div class="dice-result-meta">
                <span>${L('successesOfDv', '<strong>{{value0}}</strong> successes against DV {{value1}}', { value0: result.successes || 0, value1: result.dv || 0 })}${result.autoSuccesses ? ` ${escHtml(L('inclAutomatic', '(incl. {{value0}} automatic)', { value0: result.autoSuccesses }))}` : ''}</span>
                <span>${result.pool || 0}d · ${escHtml(positionLine)}</span>
                ${result.storyBeats > 0 ? `<span class="dice-result-sb">✨ ${escHtml(L('sbForGm', 'Story Beats for the GM: {{value0}}', { value0: result.storyBeats }))}</span>` : ''}
            </div>
            ${rerollLine ? `<div class="dice-result-note">↻ ${escHtml(rerollLine)}</div>` : ''}
            ${ledger ? `<div class="dice-result-note">${escHtml(L('boonLedger', 'Boons: {{value0}} − {{value1}} spent + {{value2}} gained', { value0: ledger.before, value1: ledger.spent, value2: ledger.gained }))} → <strong>${ledger.after}</strong></div>` : ''}
            ${seed ? `<div class="dice-result-note">🎲 ${escHtml(L('seeded', 'seeded: {{value0}}…', { value0: String(seed).substring(0, 8) }))}</div>` : ''}
        </div>
    `;

    setTimeout(() => {
        resultEl.style.transform = 'scale(1)';
        resultEl.style.opacity = '1';
    }, 100);
}

/** After a Melee or Ranged hit from a sheet, let the character pay for +1 Harm. */
function offerStrikeDeeper(result, char, boonsSpent) {
    const slot = document.createElement('div');
    slot.id = 'roll-strike-deeper';
    slot.className = 'dice-result-note';
    document.querySelector('#roll-result .dice-result')?.appendChild(slot);
    mountStrikeDeeper(slot, char.id, { result, attack: isAttackSkill(rollFor.skill), boonsSpent }, note => {
        refreshRollForNote();
        announce(note);
        window.sendToVTT?.(`🗡️ ${char.name} — ${note}`, char.name);
    });
}

// ============================================================
// HISTORY
// ============================================================

function renderHistory() {
    const historyEl = document.getElementById('roll-history');
    if (!historyEl) return;
    
    try {
        const state = getState();
        const history = state.diceHistory || [];
        
        if (history.length === 0) {
            historyEl.innerHTML = '<span class="text-muted">No rolls yet.</span>';
            return;
        }
        
        const html = history.slice(0, 20).map((roll, index) => {
            try {
                const time = roll.timestamp ? new Date(roll.timestamp).toLocaleTimeString() : '--:--:--';
                
                let outcomeColor = 'var(--text2)';
                if (roll.outcomeClass === 'clean-success' || roll.outcomeClass === 'success-with-sb') {
                    outcomeColor = 'var(--green)';
                } else if (roll.outcomeClass === 'partial') {
                    outcomeColor = 'var(--orange)';
                } else if (roll.outcomeClass === 'miss') {
                    outcomeColor = 'var(--red)';
                }
                
                const diceDisplay = roll.dice && Array.isArray(roll.dice) 
                    ? roll.dice.join(',') 
                    : '';
                
                let rerollDisplay = '';
                if (roll.reRolls > 0 && roll.reRolledDice && Array.isArray(roll.reRolledDice)) {
                    rerollDisplay = ` ↻${roll.reRolledDice.map(r => `${r.old}→${r.new}`).join(', ')}`;
                }
                
                const posIcons = {
                    dominant: '👑',
                    controlled: '⚖️',
                    desperate: '🔥'
                };
                const posIcon = posIcons[roll.position] || '';
                const detIndicator = roll.deterministic ? '🎲' : '🔀';
                const sender = roll.remote ? `🌐 ${roll.sender || 'Remote'}` : (roll.sender && roll.sender !== 'You' ? roll.sender : detIndicator);

                if (roll.modeId) {
                    const modifier = roll.modifier ? ` ${roll.modifier > 0 ? '+' : '−'} ${Math.abs(roll.modifier)}` : '';
                    const target = roll.target === null || roll.target === undefined ? '' : ` vs ${escHtml(roll.targetLabel || 'Target')} ${Number(roll.target)}`;
                    return `
                        <div class="history-item" style="display:flex;justify-content:space-between;align-items:center;padding:0.3rem 0;border-bottom:1px solid var(--border);font-size:0.85rem;gap:0.5rem;">
                            <div style="display:flex;flex-wrap:wrap;gap:0.3rem;align-items:center;">
                                <span style="font-size:0.7rem;color:var(--text3);">${escHtml(sender)}</span>
                                <span style="font-weight:500;">${escHtml(roll.modeName || 'Dice')}: ${Number(roll.total)}</span>
                                <span class="text-muted" style="font-size:0.75rem;">${roll.count || roll.pool || 1}d${roll.sides}${modifier}${target}</span>
                                <span style="color:${outcomeColor};font-weight:500;">${escHtml(String(roll.outcome || 'Roll'))}</span>
                            </div>
                            <div style="font-size:0.7rem;color:var(--text3);text-align:end;flex-shrink:0;">
                                <span style="background:var(--bg3);padding:0.05rem 0.4rem;border-radius:8px;">[${escHtml(diceDisplay)}]</span>
                                <span class="text-muted" style="margin-inline-start:0.3rem;">${time}</span>
                            </div>
                        </div>`;
                }
                
                return `
                    <div class="history-item" style="display:flex;justify-content:space-between;align-items:center;padding:0.3rem 0;border-bottom:1px solid var(--border);font-size:0.85rem;gap:0.5rem;">
                        <div style="display:flex;flex-wrap:wrap;gap:0.3rem;align-items:center;">
                            <span style="font-size:0.7rem;color:var(--text3);">${escHtml(sender)}</span>
                            <span style="font-weight:500;">${roll.label ? `${escHtml(roll.label)} ` : ''}${roll.attr || 0}+${roll.skill || 0}</span>
                            <span class="text-muted" style="font-size:0.75rem;">vs DV${roll.dv || 0}</span>
                            <span style="font-size:0.75rem;">${posIcon}</span>
                            <span style="color:${outcomeColor};font-weight:500;">${escHtml(String(roll.resultText || roll.outcome || 'Unknown'))}</span>
                            ${roll.storyBeats > 0 ? ` <span style="color:var(--gold);font-weight:500;">✨${roll.storyBeats}</span>` : ''}
                        </div>
                        <div style="font-size:0.7rem;color:var(--text3);text-align: end;flex-shrink:0;">
                            <span style="background:var(--bg3);padding:0.05rem 0.4rem;border-radius:8px;">[${escHtml(diceDisplay)}]</span>
                            ${escHtml(rerollDisplay)}
                            <span class="text-muted" style="margin-inline-start:0.3rem;">${time}</span>
                        </div>
                    </div>
                `;
            } catch (err) {
                console.error('Error rendering history item:', err);
                return '';
            }
        }).filter(html => html !== '').join('');
        
        historyEl.innerHTML = html || '<span class="text-muted">No rolls yet.</span>';
        historyEl.scrollTop = historyEl.scrollHeight;
    } catch (error) {
        console.error('Error rendering history:', error);
        historyEl.innerHTML = '<span class="text-muted">Error loading history.</span>';
    }
}

// ============================================================
// STATS
// ============================================================

function updateStats() {
    const statsEl = document.getElementById('roll-stats');
    if (!statsEl) return;
    
    try {
        const state = getState();
        const history = state.diceHistory || [];
        const total = history.length;
        
        if (total === 0) {
            statsEl.textContent = '';
            return;
        }
        
        const successes = history.filter(r => 
            r.outcomeClass === 'clean-success' || r.outcomeClass === 'success-with-sb'
        ).length;
        const partials = history.filter(r => r.outcomeClass === 'partial').length;
        const misses = history.filter(r => r.outcomeClass === 'miss').length;
        const storyBeats = history.reduce((sum, r) => sum + (r.storyBeats || 0), 0);
        const deterministic = history.filter(r => r.deterministic).length;
        const remote = history.filter(r => r.remote).length;
        
        statsEl.innerHTML = `
            <span>📊 ${total} rolls</span>
            <span style="color:var(--green);">✅ ${successes}</span>
            <span style="color:var(--orange);">⏳ ${partials}</span>
            <span style="color:var(--red);">❌ ${misses}</span>
            <span style="color:var(--gold);">✨ ${storyBeats}</span>
            ${deterministic > 0 ? `<span style="color:var(--text3);font-size:0.7rem;">🎲 ${deterministic}</span>` : ''}
            ${remote > 0 ? `<span style="color:var(--text3);font-size:0.7rem;">🌐 ${remote}</span>` : ''}
        `;
    } catch (error) {
        console.error('Error updating stats:', error);
        statsEl.textContent = '';
    }
}

// ============================================================
// HISTORY MANAGEMENT
// ============================================================

function clearHistory() {
    if (confirm(i18nText("feature.dice.clearAllRollHistory", null, "Clear all roll history?"))) {
        try {
            const state = getState();
            state.diceHistory = [];
            saveState();
            renderHistory();
            updateStats();
            const resultEl = document.getElementById('roll-result');
            if (resultEl) resultEl.style.display = 'none';
        } catch (error) {
            console.error('Error clearing history:', error);
            alert(i18nText("feature.dice.failedToClearHistoryPleaseTryAgain", null, "Failed to clear history. Please try again."));
        }
    }
}

function exportHistory() {
    try {
        const state = getState();
        const history = state.diceHistory || [];
        
        if (history.length === 0) {
            alert(i18nText("feature.dice.noRollHistoryToExport", null, "No roll history to export."));
            return;
        }
        
        const data = JSON.stringify(history, null, 2);
        const blob = new Blob([data], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `dice-history-${new Date().toISOString().slice(0,10)}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    } catch (error) {
        console.error('Error exporting history:', error);
        alert(i18nText("feature.dice.failedToExportHistoryPleaseTryAgain", null, "Failed to export history. Please try again."));
    }
}

// ============================================================
// INITIALIZATION
// ============================================================

export async function init(el) {
    return render(el);
}

export function destroy() {
    container?._diceEvents?.abort();
    cleanupWebSocketListeners();
    container = null;
}

// ============================================================
// EXPORT DEFAULT
// ============================================================

export default {
    render,
    init,
    destroy,
    getSeed,
    setSeed,
    generateSeed,
    getRandom,
    getRandomInt,
    getRandomIntInclusive,
    Xorshift128
};
