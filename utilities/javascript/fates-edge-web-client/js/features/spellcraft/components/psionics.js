/**
 * Psionics – The Silent Ledger
 * 
 * "I carry no Symbol. My ledger is my skull, and it comes due in headaches,
 *  not obligations."
 * – The Gray Wanderer
 * 
 * Features:
 * - Nine Psionic Arts (Telekinesis, Telepathy, Clairvoyance, Biofeedback,
 *   Astral Projection, Psychic Assault, Mind Shield, Empathic Manipulation,
 *   Precognition)
 * - Mental Strain track (size = Spirit, min 2)
 * - Psionics skill (0–5) gates access and improves control
 * - Story Beat generation from Mental Strain
 * - Silent Orders as talents (Unstruck Bell, Empty Circle, Shared Breath)
 * - Learn/Unlearn Arts as talents
 * - Use Art modal replaced with inline controls (dropdown + target input)
 *
 * All selection modals have been replaced with inline dropdowns.
 * Text-entry prompts (name, description) remain as simple prompt() calls.
 *
 * ────────────────────────────────────────────────────────────────────────
 * NEW: VTT integration – Psionic Art usage now sends a formatted card
 * to the VTT via window.sendToVTT.
 * ────────────────────────────────────────────────────────────────────────
 */

import { packagedEntries } from '../../../core/packaged-data.js';
import { psionicsSkill, strainMax, payStrain, unpaidCost, psionicDv, fatiguePenalty, outcomeOf, psionicStrainCost, restStrain, ASSAULT_STRIKES } from '../psionics-rules.js';
import { t as i18nText } from '@core/i18n.js';
import { getCharacterData, saveCharacter } from '@features/spellcraft/index.js';
import { escHtml } from '@core/utils.js';
import { getState, saveState } from '@core/state.js';
import { showToast } from '@components/Toast.js';
import { performRoll } from '@core/dice.js';
import { THIS, callArgs } from '@core/inline-actions.js';

// ============================================================
// ART DEFINITIONS
// ============================================================

const ARTS = {
    telekinesis: {
        id: 'telekinesis',
        label: 'Telekinesis',
        keyAttribute: 'spirit',
        alternateAttribute: 'wits',
        description: 'Move objects with the mind. Lift, push, pull, or manipulate.',
        baseDv: 2,
        strainCost: 1,
        effectExamples: [
            'Light object (cup, tool): DV 2, no Strain',
            'Medium object (furniture, person): DV 4, Strain 2',
            'Heavy object (cart, boulder): DV 5+, Strain 3'
        ],
        sbModifiers: {
            light: 0,
            medium: 1,
            heavy: 2
        }
    },
    telepathy: {
        id: 'telepathy',
        label: 'Telepathy',
        keyAttribute: 'wits',
        alternateAttribute: 'presence',
        description: 'Read minds, communicate silently, or implant thoughts.',
        baseDv: 2,
        strainCost: 1,
        effectExamples: [
            'Surface thoughts: DV 2, no Strain',
            'Emotional state: DV 3, Strain 1',
            'Deep memories: DV 5, Strain 2'
        ],
        sbModifiers: {
            surface: 0,
            emotional: 1,
            deep: 2
        }
    },
    clairvoyance: {
        id: 'clairvoyance',
        label: 'Clairvoyance',
        keyAttribute: 'wits',
        alternateAttribute: 'spirit',
        description: 'Perceive distant or hidden things. Scry locations, see through obstacles.',
        baseDv: 2,
        strainCost: 1,
        effectExamples: [
            'Near range (within sight): DV 2, no Strain',
            'Distant (beyond sight): DV 4, Strain 2',
            'Complex scry (detailed): DV 5+, Strain 3'
        ],
        sbModifiers: {
            near: 0,
            distant: 1,
            complex: 2
        }
    },
    biofeedback: {
        id: 'biofeedback',
        label: 'Biofeedback',
        keyAttribute: 'spirit',
        alternateAttribute: 'wits',
        description: 'Control bodily functions. Heal wounds, purge toxins, enhance physical performance.',
        baseDv: 2,
        strainCost: 1,
        effectExamples: [
            'Stabilize, close minor wounds: DV 2, no Strain',
            'Heal up to Psionics levels in Harm: DV 3, Strain 2',
            'Major healing or physical enhancement: DV 4+, Strain 3'
        ],
        sbModifiers: {
            minor: 0,
            moderate: 1,
            major: 2
        }
    },
    astralProjection: {
        id: 'astralProjection',
        label: 'Astral Projection',
        keyAttribute: 'spirit',
        alternateAttribute: 'wits',
        description: 'Project your consciousness outside your body. Travel as a shade.',
        baseDv: 3,
        strainCost: 1,
        effectExamples: [
            'Near range (within sight): DV 3, Strain 1 per scene',
            'Distant (beyond sight): DV 5, Strain 2 per scene',
            'Extended (multiple scenes): +1 SB per additional scene'
        ],
        sbModifiers: {
            near: 1,
            distant: 2,
            extended: 1
        }
    },
    psychicAssault: {
        id: 'psychicAssault',
        label: 'Psychic Assault',
        keyAttribute: 'spirit',
        alternateAttribute: 'wits',
        description: 'Strike a target’s mind directly. The Harm ignores armor; a mindless target takes nothing.',
        baseDv: 3,
        strainCost: 1,
        effectExamples: [
            'Base strike (Harm 1, ignores armor): DV 3, Strain 1',
            'Spike (Harm 2, ignores armor; needs Mind Spike): DV 4, Strain 2',
            'Lance (Harm 3, ignores armor; needs Psychic Lance): DV 5, Strain 3'
        ],
        exampleRequires: ASSAULT_STRIKES.map(strike => strike.requires),
        sbModifiers: {
            base: 0,
            spike: 1,
            lance: 2
        }
    },
    mindShield: {
        id: 'mindShield',
        label: 'Mind Shield',
        keyAttribute: 'wits',
        alternateAttribute: 'spirit',
        description: 'Protect yourself or others from mental intrusion and psychic attacks.',
        baseDv: 2,
        strainCost: 1,
        effectExamples: [
            'Self only: DV 2, no Strain',
            'Protect one ally: DV 3, Strain 2',
            'Area shield (Near range): DV 4+, Strain 3'
        ],
        sbModifiers: {
            self: 0,
            ally: 1,
            area: 2
        }
    },
    empathicManipulation: {
        id: 'empathicManipulation',
        label: 'Empathic Manipulation',
        keyAttribute: 'presence',
        alternateAttribute: 'wits',
        description: 'Sway emotions, calm rage, or inspire courage.',
        baseDv: 2,
        strainCost: 1,
        effectExamples: [
            'Subtle nudge (calm nerves): DV 2, no Strain',
            'Moderate shift (calm a crowd): DV 4, Strain 2',
            'Strong manipulation (break morale): DV 5+, Strain 3'
        ],
        sbModifiers: {
            subtle: 0,
            moderate: 1,
            strong: 2
        }
    },
    precognition: {
        id: 'precognition',
        label: 'Precognition',
        keyAttribute: 'spirit',
        alternateAttribute: 'wits',
        description: 'Glimpse future possibilities. Gain advantage on rolls or avoid dangers.',
        baseDv: 2,
        strainCost: 1,
        effectExamples: [
            'Minor glimpse (advantage on next roll): DV 2, no Strain',
            'Moderate (avoid a specific danger): DV 4, Strain 2',
            'Detailed (see multiple branches): DV 5+, Strain 3'
        ],
        sbModifiers: {
            minor: 1,
            moderate: 2,
            detailed: 3
        }
    }
};

// ============================================================
// SILENT ORDERS (as talents)
// ============================================================

const SILENT_ORDERS = [
    {
        id: 'order-unstruck-bell',
        label: 'Order of the Unstruck Bell',
        description: 'Aelerian monks who maintain quiet zones. You carry a null-bell that only you can hear.',
        mechanics: [
            'Once per session, ring your null-bell to gain +1 Position on a single Mind Shield or Telepathy roll.',
            'Resonant Exhale: Once per scene, reduce Mental Strain by 1 (min 0). The GM gains 1 Story Beat.',
            'Gallery-Bound: Ignore first level of environmental penalty from underground or confined spaces when using psionic Arts.'
        ],
        cost: 6
    },
    {
        id: 'order-empty-circle',
        label: 'Order of the Empty Circle',
        description: 'Nomadic monks of the Violet Steppe who meditate in a psionics-null zone.',
        mechanics: [
            'Circle-Trained: Once per session, when you would generate a Story Beat from Mental Strain on a non-psionic roll, cancel that SB by marking 1 Fatigue.',
            'Still Mind: For a scene, you may choose to operate at reduced capacity: non-psionic actions generate 1 fewer SB from Mental Strain, but you cannot use any Art above Tier I (DV 2–3).',
            'Herd Sense: Gain +1 die to detect emotional states (anger, fear, calm) in any creature within Near range.'
        ],
        cost: 6
    },
    {
        id: 'order-shared-breath',
        label: 'Order of the Shared Breath',
        description: 'Island monks who practice paired meditation, sharing Mental Strain across a Circle.',
        mechanics: [
            'Circle Bond: Form a mental link with up to 3 willing allies (they need not be psions). The link lasts for one scene.',
            'Shared Burden: When you generate Mental Strain, you may transfer any amount to another Circle member within Near range. The GM gains 1 Story Beat each time you use this technique.',
            "Circle's Breath: While linked, all linked members gain +1 die to all psionic rolls; if one member fails a Spirit + Endurance test against fear or mental intrusion, all members test at +1 DV."
        ],
        cost: 6
    }
];

// ============================================================
// TALENT LOADER (includes psionic talents)
// ============================================================

// wiki.json is a bare array. An old copyright-stamping script briefly
// rewrote it as { _license, data: [...] }, so accept either shape.
async function loadPsionTalents() {
    try {
        const response = await fetch('./data/wiki.json');
        if (response.ok) {
            const data = await response.json();
            const entries = packagedEntries(data) ?? [];
            if (entries.length) {
                return entries.filter(entry =>
                    entry.tags &&
                    Array.isArray(entry.tags) &&
                    (entry.tags.includes('psion') || entry.tags.includes('magic')) &&
                    (entry.tags.includes('talent') || entry.tags.includes('prestige') || entry.tags.includes('epic'))
                );
            }
        }
    } catch (e) {
        console.warn('Could not load wiki.json for Psion talents.');
    }
    return getFallbackPsionTalents();
}

function getFallbackPsionTalents() {
    return [
        {
            id: 'telekinetic-mastery',
            title: 'Telekinetic Mastery',
            category: 'magic',
            body: 'Once per session, reroll a failed Telekinesis roll. In addition, reduce the DV of Telekinesis effects by 1 (min 2).',
            tags: ['talent', 'magic', 'psion'],
            cost: 6
        },
        {
            id: 'mental-fortress',
            title: 'Mental Fortress',
            category: 'magic',
            body: '+1 die to resist mental intrusion. Once per session, you may ignore the first Mental Strain cost of a Mind Shield effect.',
            tags: ['talent', 'magic', 'psion'],
            cost: 5
        },
        {
            id: 'psychic-reservoir',
            title: 'Psychic Reservoir',
            category: 'magic',
            body: 'You may store up to 2 Mental Strain as "reserve" that does not count toward your maximum. This reserve can be used to pay strain costs, but it recovers only after a full night’s rest.',
            tags: ['talent', 'magic', 'psion'],
            cost: 8
        },
        {
            id: 'thought-thief',
            title: 'Thought Thief',
            category: 'magic',
            body: 'When you successfully read a target’s deep memories with Telepathy, you may learn one of their Strings (a secret, a bond, a weakness). The GM must reveal it.',
            tags: ['talent', 'magic', 'psion'],
            cost: 7
        },
        {
            id: 'echo-dampener',
            title: 'Echo Dampener',
            category: 'magic',
            body: 'Once per scene, you may reduce the Story Beat generation from a failed psionic roll by 1 (minimum 0). Mark 1 Fatigue to do so.',
            tags: ['talent', 'magic', 'psion'],
            cost: 5
        },
        // Silent Orders as talents (they are learnable)
        ...SILENT_ORDERS.map(o => ({
            id: o.id,
            title: o.label,
            category: 'magic',
            body: o.description + '<br><br>' + o.mechanics.map(m => '• ' + m).join('<br>'),
            tags: ['talent', 'magic', 'psion', 'order'],
            cost: o.cost
        }))
    ];
}

// ============================================================
// VTT HELPERS (NEW)
// ============================================================

function sendVTTMessage(html) {
    if (typeof window.sendToVTT === 'function') {
        window.sendToVTT(html, 'System', { isHTML: true });
    } else {
        console.warn('[Psion] VTT not available — message not sent.');
    }
}

function buildPsionCardHtml(title, patronName, target, effect, rollSummary, costDetails, extraNote = '') {
    return `
        <div style="
            background:var(--bg2);
            border-radius:var(--radius);
            padding:0.5rem 0.8rem;
            border:1px solid var(--border);
            border-inline-start:4px solid var(--blue);
            box-shadow: 0 2px 8px rgba(0,0,0,0.2);
            max-width: 450px;
            margin:0.1rem 0;
            font-family: inherit;
        ">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.2rem;">
                <div style="display:flex;align-items:center;gap:0.3rem;">
                    <span style="font-size:1.2rem;">🧠</span>
                    <span style="font-weight:700;font-size:1.05rem;color:var(--blue);">${escHtml(title)}</span>
                </div>
                <span style="font-size:0.65rem;color:var(--text3);">${escHtml(patronName || 'Psion')}</span>
            </div>
            ${target ? `<div style="font-size:0.75rem;color:var(--text3);">Target: ${escHtml(target)}</div>` : ''}
            ${effect ? `<div style="font-size:0.8rem;color:var(--text);margin-top:0.2rem;line-height:1.4;">${formatText(effect)}</div>` : ''}
            ${rollSummary ? `<div style="font-size:0.75rem;color:var(--text2);margin-top:0.1rem;">${formatText(rollSummary)}</div>` : ''}
            ${costDetails ? `<div style="font-size:0.7rem;color:var(--text3);margin-top:0.15rem;">${formatText(costDetails)}</div>` : ''}
            ${extraNote ? `<div style="font-size:0.65rem;color:var(--text3);margin-top:0.1rem;">${formatText(extraNote)}</div>` : ''}
        </div>
    `;
}

// ============================================================
// HELPERS
// ============================================================

function safeString(val) {
    if (val === undefined || val === null) return '';
    if (typeof val === 'string') return val;
    if (typeof val === 'number' || typeof val === 'boolean') return String(val);
    if (Array.isArray(val)) return val.map(v => safeString(v)).join(', ');
    if (typeof val === 'object') {
        if (val.name) return safeString(val.name);
        if (val.label) return safeString(val.label);
        if (val.description) return safeString(val.description);
        if (val.effect) return safeString(val.effect);
        if (val.text) return safeString(val.text);
        if (val.quote) return safeString(val.quote);
        if (val.lore) return safeString(val.lore);
        try { return JSON.stringify(val); } catch (e) { return '[object]'; }
    }
    return String(val);
}

function formatText(text) {
    if (!text) return '';
    return escHtml(text).replace(/\n/g, '<br>');
}

function getArtDisplay(artId) {
    return ARTS[artId] || null;
}

function getPsionicsSkill(char) {
    return psionicsSkill(char);
}

function getMentalStrain(char) {
    return char.mentalStrain || 0;
}

function getMentalStrainMax(char) {
    return strainMax(char);
}

function getLearnedArts(char) {
    return char.learnedArts || [];
}

function getSilentOrder(char) {
    const learned = char.learnedTalents || [];
    for (const order of SILENT_ORDERS) {
        if (learned.includes(order.id)) {
            return order.id;
        }
    }
    return null;
}

// ============================================================
// MAIN RENDER
// ============================================================

export async function renderPsion(el) {
    const char = getCharacterData();
    if (!char || char.magicPath !== 'psion') {
        el.innerHTML = `
            <div class="panel" style="padding:1rem;text-align:center;color:var(--text3);">
                <div style="font-size:2rem;">🧠</div>
                <p>Psionics interface is only available for Psions.</p>
                <p style="font-size:0.85rem;">Select a character with the Psion magic path.</p>
            </div>
        `;
        return;
    }

    // Ensure psionics skill exists
    if (char.psionics === undefined) char.psionics = 0;
    if (char.mentalStrain === undefined) char.mentalStrain = 0;
    if (char.learnedArts === undefined) char.learnedArts = [];

    const psionicsSkill = getPsionicsSkill(char);
    const mentalStrain = getMentalStrain(char);
    const mentalStrainMax = getMentalStrainMax(char);
    const strainPct = Math.min(100, (mentalStrain / mentalStrainMax) * 100);
    const learnedArts = getLearnedArts(char);
    const learnedTalents = char.learnedTalents || [];
    const order = getSilentOrder(char);

    const talents = await loadPsionTalents();

    // Psionic Arts need the Psionics skill at 1+ (Psionics expansion); there is no gating talent.
    const hasCraft = psionicsSkill >= 1;

    let html = `
        <div class="psion-container" style="display:flex;flex-direction:column;gap:0.6rem;">

            <!-- ─── Header ─────────────────────────────────────── -->
            <div class="psion-header" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.3rem;border-bottom:2px solid var(--border);padding-bottom:0.3rem;">
                <div style="display:flex;align-items:center;gap:0.4rem;">
                    <span style="font-size:1.4rem;">🧠</span>
                    <div>
                        <span style="font-weight:600;font-size:1.05rem;color:var(--blue);">Psion</span>
                        ${order ? `<span style="font-size:0.75rem;color:var(--text3);margin-inline-start:0.3rem;">(${SILENT_ORDERS.find(o => o.id === order)?.label || order})</span>` : ''}
                        <span style="font-size:0.75rem;color:var(--text3);margin-inline-start:0.3rem;">Skill: ${psionicsSkill}</span>
                    </div>
                </div>
                <div style="display:flex;gap:0.3rem;flex-wrap:wrap;">
                    <button class="btn btn-xs btn-utility" data-call="psionRefresh" data-i18n="feature.spellcraft.components.psionics.refresh">🔄 Refresh</button>
                </div>
            </div>

            <!-- ─── Mental Strain Track ────────────────────────── -->
            <div class="psion-strain-track" style="background:var(--bg2);border-radius:var(--radius);padding:0.4rem 0.6rem;border-inline-start:4px solid var(--blue);">
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.2rem;">
                    <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap;">
                        <span style="font-size:0.85rem;font-weight:600;color:var(--blue);">🧠 Mental Strain</span>
                        <span style="font-size:0.8rem;font-weight:600;">${mentalStrain}/${mentalStrainMax}</span>
                        ${mentalStrain >= mentalStrainMax ? `<span style="font-size:0.7rem;color:var(--red);font-weight:600;">⚠️ OVERFLOW – Risk of Harm!</span>` : ''}
                    </div>
                    <div style="display:flex;gap:0.2rem;align-items:center;">
                        <button class="btn btn-xs btn-secondary" data-call="psionAdjustStrain" data-args="${callArgs(1)}" title="Increase Strain" data-i18n-attr="title:feature.spellcraft.components.psionics.increaseStrain">+</button>
                        <button class="btn btn-xs btn-secondary" data-call="psionAdjustStrain" data-args="${callArgs(-1)}" title="Decrease Strain" data-i18n-attr="title:feature.spellcraft.components.psionics.decreaseStrain">−</button>
                        <button class="btn btn-xs btn-utility" data-call="psionRest" data-args="${callArgs('short')}" title="Short rest: clear 1 Mental Strain" data-i18n-attr="title:feature.spellcraft.components.psionics.shortRestTitle" data-i18n="feature.spellcraft.components.psionics.shortRest">Short rest</button>
                        <button class="btn btn-xs btn-utility" data-call="psionRest" data-args="${callArgs('full')}" title="Full night's rest: clear all Mental Strain" data-i18n-attr="title:feature.spellcraft.components.psionics.fullRestTitle" data-i18n="feature.spellcraft.components.psionics.fullRest">Full rest</button>
                    </div>
                </div>
                <div style="width:100%;height:8px;background:var(--bg4);border-radius:4px;overflow:hidden;margin-top:0.2rem;">
                    <div style="width:${strainPct}%;height:100%;background:${strainPct > 80 ? 'var(--red)' : 'var(--blue)'};border-radius:4px;transition:width 0.3s ease;"></div>
                </div>
                <div style="display:flex;justify-content:space-between;font-size:0.6rem;color:var(--text3);margin-top:0.1rem;">
                    <span>Arts learned: ${learnedArts.length}</span>
                    <span>${hasCraft ? escHtml(i18nText('feature.spellcraft.pathWizard.psionicsHave', { value0: psionicsSkill }, '✅ Psionics {{value0}}')) : escHtml(i18nText('feature.spellcraft.pathWizard.psionicsNeed', null, '❌ Psionics 1+ required'))}</span>
                </div>
            </div>

            <!-- ─── Arts List ───────────────────────────────────── -->
            <div class="psion-arts" style="background:var(--bg2);border-radius:var(--radius);padding:0.3rem 0.5rem;border-inline-start:4px solid var(--blue);">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.2rem;flex-wrap:wrap;gap:0.2rem;">
                    <span style="font-size:0.85rem;font-weight:600;color:var(--blue);">🧩 Psionic Arts</span>
                    <span style="font-size:0.6rem;color:var(--text3);">${Object.keys(ARTS).length} arts · ${learnedArts.length} learned</span>
                </div>
                ${!hasCraft ? `
                    <div style="padding:0.3rem;background:rgba(212,175,55,0.15);border-radius:var(--radius);font-size:0.75rem;color:var(--gold);margin-bottom:0.3rem;">
                        ⚠️ ${escHtml(i18nText('feature.spellcraft.pathWizard.psionicsGate', null, 'Psionic Arts need the Psionics skill at 1 or more (2 XP). The path wizard can buy it.'))}
                    </div>
                ` : ''}
                <div id="psion-arts-container" style="display:flex;flex-direction:column;gap:0.3rem;">
                    ${Object.entries(ARTS).map(([artId, art]) => {
                        const isLearned = learnedArts.includes(artId);
                        // Build effect example dropdown
                        const effectOptionsHtml = art.effectExamples.map((ex, i) => {
                            const dvMatch = ex.match(/DV (\d+)/);
                            const dv = dvMatch ? parseInt(dvMatch[1]) : 2;
                            const strainMatch = ex.match(/Strain (\d+)/);
                            const strain = strainMatch ? parseInt(strainMatch[1]) : 1;
                            const needs = art.exampleRequires?.[i];
                            const locked = needs && !learnedTalents.includes(needs);
                            return `<option value="${i}" data-dv="${dv}" data-strain="${strain}"${locked ? ' disabled' : ''}>${escHtml(ex)}</option>`;
                        }).join('');
                        return `
                            <div class="psion-art-item" data-art-id="${artId}" style="background:var(--bg3);border-radius:var(--radius);padding:0.2rem 0.5rem;border-inline-start:3px solid ${isLearned ? 'var(--blue)' : 'var(--text3)'};${isLearned ? '' : 'opacity:0.5;'}">
                                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.2rem;">
                                    <div style="display:flex;align-items:center;gap:0.3rem;flex-wrap:wrap;">
                                        <span style="font-weight:600;font-size:0.85rem;">${escHtml(art.label)}</span>
                                        <span style="font-size:0.6rem;color:var(--text3);">${escHtml(art.keyAttribute)}</span>
                                        ${isLearned ? `<span style="font-size:0.55rem;color:var(--blue);">✓ Learned</span>` : `<span style="font-size:0.55rem;color:var(--text3);">Not learned</span>`}
                                    </div>
                                    <div style="display:flex;gap:0.2rem;flex-wrap:wrap;">
                                        ${isLearned ? `
                                            <button class="btn btn-xs btn-secondary" data-call="psionUseArt" data-args="${callArgs(String(artId))}" title="Use this Art (inline controls below)">⚡ Use</button>
                                        ` : ''}
                                        <button class="btn btn-xs ${isLearned ? 'btn-secondary' : 'btn-primary'}" data-call="psionToggleArt" data-args="${callArgs(String(artId))}" style="font-size:0.55rem;padding:0.05rem 0.3rem;">
                                            ${isLearned ? '✕ Unlearn' : '✓ Learn'}
                                        </button>
                                    </div>
                                </div>
                                <div style="font-size:0.7rem;color:var(--text2);margin-top:0.1rem;">${escHtml(art.description)}</div>
                                <div style="font-size:0.65rem;color:var(--text3);margin-top:0.05rem;display:flex;flex-wrap:wrap;gap:0.2rem 0.5rem;">
                                    ${art.effectExamples.map(e => `<span>${escHtml(e)}</span>`).join(' · ')}
                                </div>
                                ${isLearned ? `
                                    <div class="psion-inline-controls" style="margin-top:0.2rem;display:flex;gap:0.3rem;align-items:center;flex-wrap:wrap;background:var(--bg2);padding:0.2rem 0.3rem;border-radius:var(--radius);border:1px solid var(--border);">
                                        <select class="psion-effect-select" style="font-size:0.7rem;background:var(--bg3);border:1px solid var(--border);border-radius:4px;padding:0.1rem 0.3rem;">
                                            ${effectOptionsHtml}
                                        </select>
                                        <label style="font-size:0.65rem;color:var(--text3);" title="Use the Art's alternate attribute (${escHtml(art.alternateAttribute || '')}) at +1 DV"><input type="checkbox" class="psion-alt-input"> ${escHtml(art.alternateAttribute || 'alternate')} (+1 DV)</label>
                                        <input type="text" class="psion-target-input" placeholder="Target" style="font-size:0.7rem;width:100px;background:var(--bg3);border:1px solid var(--border);border-radius:4px;padding:0.1rem 0.3rem;" data-i18n-attr="placeholder:feature.spellcraft.components.psionics.target">
                                        <button class="btn btn-xs btn-primary" data-call="psionPerformArtFromInline" data-args="${callArgs(String(artId), THIS)}">⚡ Use</button>
                                    </div>
                                ` : ''}
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>

            <!-- ─── Psion Talents ───────────────────────────────── -->
            <div class="psion-talents" style="background:var(--bg2);border-radius:var(--radius);padding:0.3rem 0.5rem;border-inline-start:4px solid var(--blue);">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.2rem;">
                    <span style="font-size:0.85rem;font-weight:600;color:var(--blue);">⚡ Psion Talents</span>
                    <span style="font-size:0.6rem;color:var(--text3);">${talents.length} talents · ${learnedTalents.length} learned</span>
                </div>
                <div style="display:flex;flex-direction:column;gap:0.15rem;max-height:200px;overflow-y:auto;font-size:0.75rem;">
                    ${talents.map(t => {
                        const name = safeString(t.title || t.name);
                        const description = safeString(t.body || t.description);
                        const cost = t.cost || '?';
                        const isLearned = learnedTalents.includes(t.id || name);
                        const isOrder = t.tags && t.tags.includes('order');
                        return `
                            <div style="display:flex;justify-content:space-between;align-items:center;padding:0.15rem 0.3rem;border-bottom:1px solid var(--border);${isLearned ? 'background:var(--bg3);border-inline-start:3px solid var(--blue);' : ''}">
                                <div style="flex:1;min-width:0;">
                                    <span style="font-weight:${isLearned ? '600' : '400'};color:${isLearned ? 'var(--blue)' : 'var(--text)'};">${escHtml(name)}</span>
                                    ${isLearned ? `<span style="font-size:0.55rem;color:var(--blue);margin-inline-start:0.2rem;">✓ Learned</span>` : ''}
                                    ${isOrder ? `<span style="font-size:0.55rem;color:var(--gold);margin-inline-start:0.2rem;">🏛️ Order</span>` : ''}
                                    <div style="font-size:0.65rem;color:var(--text2);">${formatText(description)}</div>
                                </div>
                                <div style="display:flex;align-items:center;gap:0.2rem;flex-shrink:0;margin-inline-start:0.3rem;">
                                    <span style="font-size:0.65rem;color:var(--gold);">${cost} XP</span>
                                    <button class="btn btn-xs ${isLearned ? 'btn-secondary' : 'btn-primary'}" data-call="psionToggleTalent" data-args="${callArgs(String(t.id || name))}" style="font-size:0.55rem;padding:0.05rem 0.3rem;">
                                        ${isLearned ? '✕ Unlearn' : '✓ Learn'}
                                    </button>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
                <div style="font-size:0.6rem;color:var(--text3);margin-top:0.15rem;">Talents are learned with XP during downtime.</div>
            </div>

            <!-- ─── Psion Wisdom ─────────────────────────────────── -->
            <div class="psion-wisdom" style="background:var(--bg2);border-radius:var(--radius);padding:0.3rem 0.5rem;border-inline-start:4px solid var(--blue);">
                <div style="display:flex;flex-direction:column;gap:0.1rem;">
                    <div style="font-size:0.7rem;color:var(--text3);font-style:italic;">
                        "I carry no Symbol. My ledger is my skull, and it comes due in headaches, not obligations."
                        <span style="display:block;text-align: end;font-size:0.6rem;color:var(--text2);">— The Gray Wanderer</span>
                    </div>
                    <div style="display:flex;gap:0.5rem;flex-wrap:wrap;font-size:0.6rem;color:var(--text3);border-top:1px solid var(--border);padding-top:0.15rem;">
                        <span>🧠 <strong>Mental Strain:</strong> Overflow causes Harm</span>
                        <span>🎲 <strong>Story Beats:</strong> Each 1 on a psionic roll generates SB</span>
                        <span>🔒 <strong>Silent Orders:</strong> Specialized training</span>
                    </div>
                </div>
            </div>

        </div>
    `;

    el.innerHTML = html;
}

// ============================================================
// INLINE ART PERFORMANCE (replaces modal)
// ============================================================

window.psionPerformArtFromInline = function(artId, buttonElement) {
    const char = getCharacterData();
    if (!char) return;

    const art = getArtDisplay(artId);
    if (!art) {
        showToast(i18nText("feature.spellcraft.components.psionics.artNotFound", null, "Art not found."), 'error');
        return;
    }

    const psionicsSkill = getPsionicsSkill(char);
    if (psionicsSkill < 1) {
        showToast(i18nText("feature.spellcraft.components.psionics.youNeedAtLeast1PointIn", null, "You need at least 1 point in Psionics skill to use Arts."), 'error');
        return;
    }

    const learnedArts = getLearnedArts(char);
    if (!learnedArts.includes(artId)) {
        showToast(i18nText("feature.spellcraft.components.psionics.youHaveNotLearnedThisArt", null, "You have not learned this Art."), 'error');
        return;
    }

    // Find the parent art item and get the select and input
    const artItem = buttonElement.closest('.psion-art-item');
    if (!artItem) {
        showToast(i18nText("feature.spellcraft.components.psionics.couldNotFindArtControls", null, "Could not find art controls."), 'error');
        return;
    }

    const select = artItem.querySelector('.psion-effect-select');
    const targetInput = artItem.querySelector('.psion-target-input');
    if (!select) {
        showToast(i18nText("feature.spellcraft.components.psionics.effectSelectionNotFound", null, "Effect selection not found."), 'error');
        return;
    }

    const selectedIndex = parseInt(select.value);
    const option = select.options[selectedIndex];
    const dv = parseInt(option.dataset.dv) || 2;
    const strainCost = parseInt(option.dataset.strain) || 1;
    const target = targetInput ? targetInput.value.trim() || 'a target' : 'a target';
    const alternate = !!artItem.querySelector('.psion-alt-input')?.checked;

    // Perform the psionic action
    performPsionicAction(char, artId, dv, strainCost, target, alternate);
};

// ============================================================
// PERFORM PSIONIC ACTION (core logic, extracted from modal)
// ============================================================

function performPsionicAction(char, artId, baseDv, strainCost, target, alternate = false) {
    const art = getArtDisplay(artId);
    if (!art) {
        showToast(i18nText("feature.spellcraft.components.psionics.artNotFound", null, "Art not found."), 'error');
        return;
    }

    const psionicsSkill = getPsionicsSkill(char);
    const attribute = alternate ? (art.alternateAttribute || art.keyAttribute) : art.keyAttribute;
    const dv = psionicDv(baseDv, alternate);
    const penalty = fatiguePenalty(char.fatigue);
    const keyAttr = Math.max(0, (char[attribute] || 1) - penalty);
    const pool = keyAttr + psionicsSkill;

    // Mental Strain: pay what fits; each unpaid point is +2 Fatigue or +1 Harm (Stress).
    const mentalStrainMax = getMentalStrainMax(char);
    const cost = psionicStrainCost(dv, strainCost);
    const paid = payStrain(getMentalStrain(char), cost, mentalStrainMax);
    const notes = [];
    if (cost === 0) notes.push(i18nText('feature.spellcraft.components.psionics.trivialFree', null, 'DV 2: no Mental Strain'));
    if (paid.unpaid > 0) {
        const choice = confirm(i18nText("feature.spellcraft.components.psionics.mentalStrainFullUnpaid", { value0: paid.unpaid, value2: paid.unpaid * 2, value3: paid.unpaid }, "Mental Strain is full. Unpaid Strain: {{value0}}.\n\nOK: take +{{value2}} Fatigue.\nCancel: take +{{value3}} Harm (Stress).")) ? 'fatigue' : 'harm';
        const spill = unpaidCost(paid.unpaid, choice);
        char.fatigue = (char.fatigue || 0) + spill.fatigue;
        char.harm = (char.harm || 0) + spill.harm;
        notes.push(spill.fatigue ? `Unpaid Strain: +${spill.fatigue} Fatigue` : `Unpaid Strain: +${spill.harm} Harm (Stress)`);
    }
    char.mentalStrain = paid.strain;
    if (dv >= 4) {
        char.fatigue = (char.fatigue || 0) + 1;
        notes.push('DV 4+ effect: +1 Fatigue (Psionic Strain)');
    }

    // Roll
    const rollResult = performRoll(pool, 0, dv);
    const resolved = outcomeOf(rollResult, dv);
    const success = resolved.outcome === 'clean' || resolved.outcome === 'sb';
    const strike = artId === 'psychicAssault' ? ASSAULT_STRIKES.find(st => st.dv === baseDv) : null;
    const strikeSb = strike && !success ? strike.sbOnFail : 0;
    const sb = (rollResult.storyBeats || 0) + strikeSb;
    if (strike && success) notes.push(i18nText('feature.spellcraft.components.psionics.assaultHarm', { value0: strike.harm }, 'Harm {{value0}}, ignoring armor (a mindless target takes nothing)'));
    if (resolved.boons) char.boons = (char.boons || 0) + resolved.boons;

    // Build roll summary for VTT card
    const outcomeText = resolved.label;
    const rollSummary = `${attribute} + Psionics ${pool}d${penalty ? ' (−1 die, Fatigue)' : ''} vs DV ${dv}${alternate ? ' (alternate, +1)' : ''} → ${rollResult.successes} successes (rolled: ${rollResult.dice.join(', ')})`;
    const costDetails = [`Mental Strain +${cost - paid.unpaid} (now ${char.mentalStrain}/${mentalStrainMax})`, ...notes, sb > 0 ? `🎲 ${sb} SB` : ''].filter(Boolean).join(' · ');

    // Build effect description based on chosen effect from dropdown
    // We don't have the effect text here, but we can try to get it from the selected option
    // In the inline flow, we could pass the effect text, but we'll use the art.description.
    const effectText = `${art.label} on ${target}`;

    // Build VTT card
    const patronName = 'Psion'; // No patron for psions
    const cardHtml = buildPsionCardHtml(
        art.label,
        patronName,
        target,
        effectText,
        rollSummary,
        costDetails,
        `${outcomeText}`
    );
    sendVTTMessage(cardHtml);

    // Determine outcome message
    let outcome = resolved.label;
    let outcomeColor = success ? 'var(--gold)' : resolved.outcome === 'partial' ? 'var(--orange)' : 'var(--red)';
    let detail = success ? `The ${art.label} resolves with ${rollResult.successes} successes.`
        : resolved.outcome === 'partial' ? `Partial: the ${art.label} works in part or at a cost (${rollResult.successes}/${dv}). +1 Boon.`
        : `Miss: the ${art.label} fails (${rollResult.successes}/${dv}). +2 Boons.`;
    if (sb > 0) detail += ` ${sb} Story Beats generated.`;
    if (notes.length) detail += ` ${notes.join('. ')}.`;

    showToastWithHTML(`
        <div style="display:flex;flex-direction:column;gap:0.3rem;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
                <span style="font-weight:600;font-size:1rem;color:${outcomeColor};">${outcome}</span>
                <span style="font-size:0.75rem;color:var(--text3);">🧠 Psionics</span>
            </div>
            <div style="font-size:0.9rem;font-weight:500;">"${escHtml(art.label)}" on ${escHtml(target)}</div>
            <div style="font-size:0.75rem;color:var(--text2);">${detail}</div>
            <div style="border-top:1px solid var(--border);padding-top:0.2rem;font-size:0.75rem;">
                <span style="color:var(--blue);">🧠 Mental Strain +${cost - paid.unpaid}</span>
                <span style="color:var(--text3);margin-inline-start:0.5rem;">(${char.mentalStrain}/${getMentalStrainMax(char)})</span>
                ${sb > 0 ? `<span style="color:var(--gold);margin-inline-start:0.5rem;">🎲 ${sb} SB</span>` : ''}
            </div>
            ${char.mentalStrain >= getMentalStrainMax(char) ? '<div style="color:var(--red);font-weight:600;font-size:0.8rem;">⚠️ Mental Strain at maximum! Further strain will cause Harm or Fatigue.</div>' : ''}
            <button class="btn btn-xs btn-secondary" data-call="$removeParent" data-args="${callArgs('div')}" data-i18n="feature.spellcraft.components.psionics.close">Close</button>
        </div>
    `, success ? 'success' : 'warning');

    // Save character
    saveCharacter({ mentalStrain: char.mentalStrain, fatigue: char.fatigue || 0, harm: char.harm || 0, boons: char.boons || 0 });
    window.psionRefresh();
}

// ============================================================
// LEGACY USE ART (redirects to inline controls)
// ============================================================

window.psionUseArt = function(artId) {
    // Instead of showing a modal, we'll scroll to the art item and highlight the inline controls.
    const artItem = document.querySelector(`.psion-art-item[data-art-id="${artId}"]`);
    if (artItem) {
        artItem.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // Flash the inline controls
        const controls = artItem.querySelector('.psion-inline-controls');
        if (controls) {
            controls.style.transition = 'background 0.3s';
            controls.style.background = 'var(--gold)';
            setTimeout(() => { controls.style.background = ''; }, 600);
        }
        showToast(i18nText("feature.spellcraft.components.psionics.useTheDropdownAndTargetFieldBelow", null, "Use the dropdown and target field below the art description."), 'info');
    } else {
        showToast(i18nText("feature.spellcraft.components.psionics.artNotFoundPleaseRefresh", null, "Art not found. Please refresh."), 'error');
    }
};

// ============================================================
// TOGGLE ART
// ============================================================

window.psionToggleArt = function(artId) {
    const char = getCharacterData();
    if (!char) return;

    if (!char.learnedArts) char.learnedArts = [];

    const index = char.learnedArts.indexOf(artId);
    if (index >= 0) {
        char.learnedArts.splice(index, 1);
        showToast(i18nText("feature.spellcraft.components.psionics.unlearnedValue", { value0: artId }, "Unlearned: {{value0}}"), 'info');
    } else {
        if (psionicsSkill(char) < 1) {
            showToast(i18nText('feature.spellcraft.pathWizard.psionicsGate', null, 'Psionic Arts need the Psionics skill at 1 or more (2 XP). The path wizard can buy it.'), 'error');
            return;
        }
        char.learnedArts.push(artId);
        showToast(i18nText("feature.spellcraft.components.psionics.learnedArtValue", { value0: artId }, "Learned Art: {{value0}}"), 'success');
    }

    saveCharacter({ learnedArts: char.learnedArts });
    window.psionRefresh();
};

// ============================================================
// TOGGLE TALENT
// ============================================================

window.psionToggleTalent = function(talentId) {
    const char = getCharacterData();
    if (!char) return;

    if (!char.learnedTalents) char.learnedTalents = [];

    const index = char.learnedTalents.indexOf(talentId);
    if (index >= 0) {
        // Unlearn
        if (SILENT_ORDERS.some(o => o.id === talentId)) {
            // Clear any order-specific flags? Not needed.
        }
        char.learnedTalents.splice(index, 1);
        showToast(i18nText("feature.spellcraft.components.psionics.unlearnedValue", { value0: talentId }, "Unlearned: {{value0}}"), 'info');
    } else {
        // Learn
        char.learnedTalents.push(talentId);
        showToast(i18nText("feature.spellcraft.components.psionics.learnedValue", { value0: talentId }, "Learned: {{value0}} ✨"), 'success');
    }

    saveCharacter({ learnedTalents: char.learnedTalents, psionics: char.psionics });
    window.psionRefresh();
};

// ============================================================
// REST
// ============================================================

window.psionRest = function(kind) {
    const char = getCharacterData();
    if (!char) return;
    char.mentalStrain = restStrain(getMentalStrain(char), kind === 'full' ? 'full' : 'short', char.learnedTalents || []);
    saveCharacter({ mentalStrain: char.mentalStrain });
    window.psionRefresh();
    showToast(i18nText("feature.spellcraft.components.psionics.mentalStrainValueValue", { value0: char.mentalStrain, value1: getMentalStrainMax(char) }, "Mental Strain: {{value0}}/{{value1}}"), 'info');
};

// ============================================================
// ADJUST STRAIN
// ============================================================

window.psionAdjustStrain = function(amount) {
    const char = getCharacterData();
    if (!char) return;

    const current = getMentalStrain(char);
    const max = getMentalStrainMax(char);
    let newStrain = Math.max(0, Math.min(current + amount, max));
    if (amount > 0 && current >= max) {
        showToast(i18nText("feature.spellcraft.components.psionics.mentalStrainAlreadyAtMaximum", null, "Mental Strain already at maximum!"), 'warning');
        return;
    }
    char.mentalStrain = newStrain;
    saveCharacter({ mentalStrain: char.mentalStrain });
    window.psionRefresh();
    showToast(i18nText("feature.spellcraft.components.psionics.mentalStrainValueValue", { value0: newStrain, value1: max }, "Mental Strain: {{value0}}/{{value1}}"), 'info');
};

// ============================================================
// REFRESH
// ============================================================

window.psionRefresh = function() {
    const el = document.querySelector('.psion-container')?.parentElement || document.getElementById('spellcraft-content');
    if (el) {
        renderPsion(el);
    }
    showToast(i18nText("feature.spellcraft.components.psionics.psionicsRefreshed", null, "🔄 Psionics refreshed."), 'info');
};

// ============================================================
// TOAST WITH HTML (shared)
// ============================================================

function showToastWithHTML(html, type = 'info') {
    if (typeof window.spellbookShowToastWithHTML === 'function') {
        window.spellbookShowToastWithHTML(html, type);
        return;
    }

    // A toast-style notice, anchored to a corner — not a full-screen pop-up
    // with a backdrop blocking the rest of the page.
    const modal = document.createElement('div');
    modal.style.cssText = `
        position: fixed; bottom: 1rem; inset-inline-end: 1rem; z-index: 9999;
        animation: toastFadeIn 0.2s ease;
    `;
    const inner = document.createElement('div');
    inner.style.cssText = `
        background: var(--bg); padding: 1.2rem; border-radius: var(--radius);
        max-width: 420px; width: 90vw; border: 1px solid var(--border);
        box-shadow: 0 8px 32px rgba(0,0,0,0.5);
        max-height: 60vh; overflow-y: auto;
    `;
    inner.innerHTML = html + `<br><button class="btn btn-xs btn-secondary" data-call="$removeParent" data-args="${callArgs('div')}" data-i18n="feature.spellcraft.components.psionics.close">Close</button>`;
    modal.appendChild(inner);
    document.body.appendChild(modal);

    if (!document.getElementById('toast-animation-style')) {
        const style = document.createElement('style');
        style.id = 'toast-animation-style';
        style.textContent = `
            @keyframes toastFadeIn { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }
        `;
        document.head.appendChild(style);
    }

    setTimeout(() => { if (modal.parentNode) modal.remove(); }, 12000);
}

// ============================================================
// EXPORT
// ============================================================

export default { renderPsion };
