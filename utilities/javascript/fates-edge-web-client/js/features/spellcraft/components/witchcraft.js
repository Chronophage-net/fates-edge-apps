/**
 * Witchcraft – The Hedge and the Threshold
 *
 * "The hedge is what keeps the wolves from the flock. I am the one who tends the hedge."
 * – The Gray Wanderer
 *
 * Witchcraft is a practice, not just a path. Any character can learn Hedge Gifts,
 * but those who walk the Witch path gain deeper access to the Weave's hidden grammar.
 *
 * Features:
 * - Universal Hedge Gifts (from hardcoded list + patron gifts)
 * - Weaver selection from patron data
 * - Price tracks: Shadow, Shame, Identity Strain
 * - Promise Timers
 * - Full Ritual system
 * - Quick Workings
 * - Magic path detection
 *
 * ────────────────────────────────────────────────────────────────────────
 * CRAFTING HAS MOVED (this pass): the ingredient/recipe "Crafting Bench"
 * that used to live at the bottom of this panel — forage, purchase,
 * combine, craft from recipe, crafted-item inventory, plus the new Codex
 * of magic items/artifacts and attunement/upkeep tracking — is now its
 * own top-level feature at js/features/crafting/index.js, reachable from
 * the sidebar independent of any magic path. It never had anything to do
 * with hedge magic specifically; it was only ever here because this was
 * the first panel open to every character. char.crafting is its state
 * namespace now, entirely separate from char.witch. Nothing in this file
 * reads or writes ingredients/recipes/crafted items anymore.
 * ────────────────────────────────────────────────────────────────────────
 *
 * ────────────────────────────────────────────────────────────────────────
 * BUGFIX NOTE (read this before touching saveCharacter calls below):
 * getWitchState(char) does `if (!char.witch) char.witch = {}` and returns a
 * live reference into the character object, and getPriceTracks/
 * getHedgeGifts/getPromiseTimers/getFullRituals all read and mutate
 * through that same reference. That means char.witch already holds the
 * up-to-date {prices, hedgeGifts, promiseTimers, rituals} object at the
 * moment we call saveCharacter.
 *
 * Calling saveCharacter with only ONE of those sub-keys at a time, e.g.
 * saveCharacter({ witch: { prices } }), would REPLACE char.witch entirely
 * with just { prices } under a normal shallow merge (as elsewhere in this
 * codebase, e.g. cantor.js's saveCharacter({ fatigue, corruption })),
 * silently deleting hedgeGifts/promiseTimers/rituals every time. In
 * practice: add a Hedge Gift, then tick a Promise Timer, and the gift you
 * just added would vanish.
 *
 * Fix: always pass the whole, already-mutated char.witch object, so
 * nothing sibling gets clobbered regardless of merge depth.
 * ────────────────────────────────────────────────────────────────────────
 *
 * ────────────────────────────────────────────────────────────────────────
 * CONSISTENCY PASS (patron loading + dice engine):
 * This file's witchcraft lookups (findPatronWitchcraft / getAllWitchcraft-
 * Patrons) read straight from `getState().patrons`, but this file never
 * actually loaded that data itself — it silently relied on some OTHER
 * panel (Patrons, Cantor, Rites) having been opened first to populate it.
 * This file now calls the same shared `patrons/index.js` loader everyone
 * else uses, at the top of `renderWitchcraft` and before
 * `witchChooseWeaver` runs, so it always has current data regardless of
 * what the player clicked first.
 *
 * Dice rolls use the shared `performRoll()` from `core/dice.js`, whose
 * `storyBeats` field is the Story Beat count — this file doesn't run its
 * own dice math.
 * ────────────────────────────────────────────────────────────────────────
 *
 * ────────────────────────────────────────────────────────────────────────
 * NO NATIVE prompt()/confirm() DIALOGS. Every native browser dialog that
 * used to live in this file (the ritual/quick-work/timer step-by-step
 * prompts, the weaver numbered list, the "clear prices?" confirm) is
 * in-panel UI instead: inline collapsible forms for Quick Work / Full
 * Ritual / new Promise Timers, clickable weaver cards, and a two-step
 * inline confirm for clearing price tracks. Result summaries (roll
 * outcomes) use the existing `showToastWithHTML` styled dialog — that's
 * this app's established non-blocking result-readout pattern (see
 * spellbook.js), not a native dialog, so it's kept for consistency.
 * ────────────────────────────────────────────────────────────────────────
 */

import { SCOPES, APPROACHES, RITUAL_APPROACHES, PRICES, PUSHES, IDENTITY_MAX, positionWith, workingDv, resolveWorking, readPrices, payPrice, resolveIdentityCheck } from '../witchcraft-rules.js';
import { t as i18nText } from '@core/i18n.js';
import { getCharacterData, saveCharacter } from '@features/spellcraft/index.js';
import { escHtml, generateId, safeParseInt, maxBoonsForXp } from '@core/utils.js';
import { showToast } from '@components/Toast.js';
import { getState, saveState } from '@core/state.js';
import { performRoll } from '@core/dice.js';
import patrons from '@features/patrons/index.js';
import { hasTalent } from '../path-requirements.js';
import { callArgs } from '@core/inline-actions.js';

const { loadPatronData: ensurePatronDataLoaded } = patrons;

// ============================================================
// CONSTANTS – Universal Hedge Gifts (available to all)
// ============================================================

const UNIVERSAL_HEDGE_GIFTS = [
    // The six Hedge Gifts of the Witchcraft book. Gifts take no roll and carry no price.
    { id: 'steady-hand', name: 'Steady Hand', effect: 'Touch a wounded person (including yourself) and remove 1 Fatigue; not the same person twice in a scene.', limit: 'Once per scene' },
    { id: 'knot-of-favor', name: 'Knot of Favor', effect: 'Tie a knot and name one kind of roll (Stealth, Presence + Sway persuasion, defense, or Wits + Insight route-finding); while it stays tied, each ally within Near may add +1 die to one roll of that kind this scene.', limit: 'Once per scene' },
    { id: 'knot-of-mercy', name: 'Knot of Mercy', effect: 'Remove one Condition (Fear, Poisoned, Cursed, Marked) from a touched ally.', limit: 'Once per session; requires Significant Time' },
    { id: 'warm-hand', name: 'Warm Hand', effect: 'Touch someone; their next physical action gains +1 die (comfort) or suffers –1 die (warning).', limit: 'Once per scene' },
    { id: 'hearth-sense', name: 'Hearth-Sense', effect: 'Ask the GM one yes/no question about a threshold, boundary or promise in the scene; the answer is true.', limit: 'Once per scene' },
    { id: 'salt-line', name: 'Salt Line', effect: 'Pour a line of salt (uses your Move); until the scene ends or the line is broken, a spirit, ghost or cursed creature crosses only if the GM spends 1 SB for it, and is otherwise stopped for that exchange.', limit: 'Once per scene' },
    { id: 'unlit-candle', name: 'The Unlit Candle', effect: 'A light source you can see falters; dim light or darkness in Near for one exchange.', limit: 'Once per session' }
];

// ============================================================
// CRAFTING UI STATE (transient — not persisted to the character)
// ============================================================
//
// This is a small, hand-rolled "component state" since the rest of the
// app re-renders panels by regenerating innerHTML rather than diffing a
// virtual DOM. All of it is reset whenever the active character changes
// so stale selections/expansions from a previous character can't leak in.

let lastCraftCharId = null;
let craftShowQuickWorkForm = false;
let craftShowRitualForm = false;
let craftShowTimerForm = false;
let craftShowWeaverPicker = false;

function resetCraftUIStateIfCharChanged(char) {
    if (lastCraftCharId !== char.id) {
        craftShowQuickWorkForm = false;
        craftShowRitualForm = false;
        craftShowTimerForm = false;
        craftShowWeaverPicker = false;
        lastCraftCharId = char.id;
    }
}

function getWitchcraftMountEl() {
    const existing = document.querySelector('.witchcraft-container');
    return existing ? existing.parentElement : document.getElementById('spellcraft-content');
}

/** Lightweight re-render from current state/UI-state — no data reload. */
async function refreshWitchcraftPanel() {
    const mount = getWitchcraftMountEl();
    if (mount) {
        await renderWitchcraft(mount);
    } else {
        import('@features/spellcraft/index.js').then(module => {
            if (module.renderActiveTabContent) module.renderActiveTabContent();
        });
    }
}

// ============================================================
// WITCHCRAFT LOOKUP
// ============================================================

function findPatronWitchcraft(patronId) {
    const state = getState();

    if (state.patrons?.cosmic) {
        const patron = state.patrons.cosmic.find(p => p.id === patronId);
        if (patron && patron.witchcraft) {
            return { patron, witchcraft: patron.witchcraft };
        }
    }

    if (state.patrons?.terrestrial) {
        const patron = state.patrons.terrestrial.find(p => p.id === patronId);
        if (patron && patron.witchcraft) {
            return { patron, witchcraft: patron.witchcraft };
        }
    }

    if (state.patrons?.religions) {
        for (const religion of state.patrons.religions) {
            if (religion.orders) {
                const order = religion.orders.find(o => o.id === patronId);
                if (order && order.witchcraft) {
                    return { patron: order, witchcraft: order.witchcraft, religion: religion.name };
                }
            }
        }
    }

    return null;
}

function getAllWitchcraftPatrons() {
    const state = getState();
    const results = [];

    if (state.patrons?.cosmic) {
        for (const patron of state.patrons.cosmic) {
            if (patron.witchcraft) {
                results.push({
                    patronId: patron.id,
                    patronName: patron.name || patron.title || patron.id,
                    patronIcon: patron.icon || '🧙',
                    witchcraft: patron.witchcraft,
                    source: 'cosmic'
                });
            }
        }
    }

    if (state.patrons?.terrestrial) {
        for (const patron of state.patrons.terrestrial) {
            if (patron.witchcraft) {
                results.push({
                    patronId: patron.id,
                    patronName: patron.name || patron.title || patron.id,
                    patronIcon: patron.icon || '🏛️',
                    witchcraft: patron.witchcraft,
                    source: 'terrestrial'
                });
            }
        }
    }

    if (state.patrons?.religions) {
        for (const religion of state.patrons.religions) {
            if (religion.orders) {
                for (const order of religion.orders) {
                    if (order.witchcraft) {
                        results.push({
                            patronId: order.id,
                            patronName: order.name || order.id,
                            patronIcon: order.icon || religion.icon || '⛪',
                            witchcraft: order.witchcraft,
                            source: 'religion',
                            religion: religion.name
                        });
                    }
                }
            }
        }
    }

    return results;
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
        try { return JSON.stringify(val); } catch (e) { return '[object]'; }
    }
    return String(val);
}

function formatText(text) {
    if (!text) return '';
    return escHtml(text).replace(/\n/g, '<br>');
}


// ─── Magic Paths Reference ─────────────────────────────────────
const MAGIC_PATH_REFERENCE = [
    { icon: '🔥', label: 'Free Caster', blurb: 'Raw TAGS grammar, no patron — pure will and improvisation.' },
    { icon: '📖', label: 'Runekeeper', blurb: 'Bound to one patron via Thiasos or Codex; steady Rites.' },
    { icon: '🔯', label: 'Invoker', blurb: 'Carries Symbols from multiple patrons; risks Cross-Resonance.' },
    { icon: '🎵', label: 'Cantor', blurb: "Sings a patron's Rites as Songs; Corruption blooms with Pushing." },
    { icon: '👁️', label: 'Summoner', blurb: 'Binds spirits from the Bestiary; manages the Leash.' },
    { icon: '🌿', label: 'Witch', blurb: 'Hedge magic at Thresholds, paid in Shadow, Shame, Identity Strain.' },
    { icon: '🧠', label: 'Psion', blurb: 'Mind-born power fueled by Mental Strain.' },
    { icon: '🧘', label: 'Monk', blurb: 'Patron-optional path of Breath States and monastic Techniques.' },
    { icon: '🦅', label: 'Familiar Only', blurb: 'A bonded companion without a full magic path.' },
    { icon: '🍃', label: 'Hedge Gifts', blurb: 'Small universal gifts available to any character.' }
];

function renderMagicPathReferenceHtml(highlightLabel) {
    return `
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:0.4rem;text-align: start;margin-top:0.8rem;">
            ${MAGIC_PATH_REFERENCE.map(p => `
                <div style="padding:0.4rem 0.5rem;border-radius:var(--radius);background:var(--bg2);border:1px solid ${p.label === highlightLabel ? 'var(--gold)' : 'var(--border)'};">
                    <div style="display:flex;align-items:center;gap:0.3rem;">
                        <span style="font-size:1.1rem;">${p.icon}</span>
                        <strong style="font-size:0.82rem;${p.label === highlightLabel ? 'color:var(--gold);' : ''}">${p.label}</strong>
                    </div>
                    <div style="font-size:0.68rem;color:var(--text3);margin-top:0.15rem;line-height:1.3;">${p.blurb}</div>
                </div>
            `).join('')}
        </div>
    `;
}

// ============================================================
// WITCHCRAFT STATE (per character)
// ============================================================

function getWitchState(char) {
    if (!char.witch) char.witch = {};
    return char.witch;
}

// The price tracks are the character's top-level shadow / shame /
// identityStrain fields, shared with the trackers, sheet and PDF.
function getPriceTracks(char) {
    getWitchState(char);
    return readPrices(char);
}
function savePrices(char) {
    saveCharacter({ shadow: char.shadow, shame: char.shame, identityStrain: char.identityStrain, witch: char.witch });
}

function getPromiseTimers(char) {
    const w = getWitchState(char);
    if (!w.promiseTimers) w.promiseTimers = [];
    return w.promiseTimers;
}

function getHedgeGifts(char) {
    const w = getWitchState(char);
    if (!w.hedgeGifts) w.hedgeGifts = [];
    return w.hedgeGifts;
}

function getFullRituals(char) {
    const w = getWitchState(char);
    if (!w.rituals) w.rituals = [];
    return w.rituals;
}

// ============================================================
// MAIN RENDER – Path-aware
// ============================================================

export async function renderWitchcraft(el) {
    const char = getCharacterData();
    if (!char) {
        el.innerHTML = `
            <div class="panel" style="padding:1rem;text-align:center;color:var(--text3);">
                <div style="font-size:2rem;">🧹</div>
                <p>Select a character to view their hedge magic.</p>
                <div style="margin-top:0.5rem;font-weight:600;color:var(--gold);">📚 Magic Paths Reference</div>
                ${renderMagicPathReferenceHtml('Witch')}
            </div>
        `;
        return;
    }

    resetCraftUIStateIfCharChanged(char);

    // Ensure patron data is loaded
    await ensurePatronDataLoaded();

    const isWitch = char.magicPath === 'witch';
    // The Witch path alone is not enough: Craft of the Hedge is what opens it.
    const hasCraftOfTheHedge = hasTalent(char, 'craft-of-the-hedge');
    const hasHedgeAccess = hasCraftOfTheHedge
        || (char.hedgeGifts || []).length > 0
        || (char.witch?.hedgeGifts || []).length > 0;

    const patronId = char.patron;
    const witchcraftData = patronId ? findPatronWitchcraft(patronId) : null;
    const prices = getPriceTracks(char);
    const timers = getPromiseTimers(char);
    const gifts = getHedgeGifts(char);
    const rituals = getFullRituals(char);
    const allPatrons = getAllWitchcraftPatrons();

    // Build list of available gifts for dropdown (universal + patron)
    const patronGifts = witchcraftData?.witchcraft?.hedge_gifts || [];
    const availableGifts = [...UNIVERSAL_HEDGE_GIFTS, ...patronGifts];
    const seen = new Set();
    const uniqueGifts = availableGifts.filter(g => {
        if (seen.has(g.id)) return false;
        seen.add(g.id);
        return true;
    });

    const identityThreshold = prices.identityStrain >= IDENTITY_MAX;

    el.innerHTML = `
        <div class="witchcraft-container" style="display:flex;flex-direction:column;gap:0.6rem;">

            <!-- ─── Header ─────────────────────────────────────── -->
            <div class="witchcraft-header" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.3rem;border-bottom:2px solid var(--border);padding-bottom:0.3rem;background:linear-gradient(135deg, var(--bg2) 0%, var(--bg) 100%);border-radius:var(--radius) var(--radius) 0 0;padding:0.3rem 0.8rem;">
                <div style="display:flex;align-items:center;gap:0.4rem;">
                    <span style="font-size:1.4rem;">🧹</span>
                    <div>
                        <span style="font-weight:600;font-size:1.05rem;color:var(--gold);">Hedge Magic</span>
                        <span style="font-size:0.7rem;color:var(--text3);margin-inline-start:0.3rem;">${isWitch ? 'Witch' : hasHedgeAccess ? 'Hedge-Gifted' : 'Any character'}</span>
                        ${witchcraftData ? `<span style="font-size:0.6rem;color:var(--text3);">· ${escHtml(witchcraftData.patron.name)}</span>` : ''}
                    </div>
                </div>
                <div style="display:flex;gap:0.3rem;flex-wrap:wrap;">
                    ${hasHedgeAccess ? `<button class="btn btn-sm btn-primary" data-call="witchQuickWork">${craftShowQuickWorkForm ? '✕ Cancel' : '⚡ Quick Work'}</button>` : ''}
                    <button class="btn btn-sm btn-ghost" data-call="witchRefresh" title="Reloads patron data from disk, bypassing any cached copy" data-i18n-attr="title:feature.spellcraft.components.witchcraft.reloadsPatronDataFromDiskBypassingAny">🔄</button>
                </div>
            </div>

            ${!hasHedgeAccess ? `
                <div style="font-size:0.7rem;color:var(--text3);background:var(--bg2);border:1px dashed var(--border);border-radius:var(--radius);padding:0.4rem 0.6rem;">
                    🌿 Learn the <strong>Craft of the Hedge</strong> talent (or walk the Witch path) to unlock Hedge Gifts, Quick Workings, Full Rituals, and the price tracks.
                    Looking for the ingredient/recipe crafting bench? It moved to its own <strong>Crafting</strong> page in the sidebar — open to every character regardless of path.
                </div>
            ` : ''}

            ${craftShowQuickWorkForm ? renderQuickWorkForm(char, isWitch) : ''}

            <!-- ─── Price Tracks (Witches only) ────────────────── -->
            ${isWitch ? renderPriceTracksSection(char, prices, identityThreshold) : ''}

            <!-- ─── Weaver Display (hedge-access only) ─────────── -->
            ${hasHedgeAccess ? (witchcraftData ? renderWeaver(witchcraftData, char) : renderNoWeaver(allPatrons)) : ''}

            <!-- ─── Hedge Gifts (hedge-access only) ─────────────── -->
            ${hasHedgeAccess ? renderHedgeGiftsSection(gifts, uniqueGifts) : ''}

            <!-- ─── Promise Timers (hedge-access only) ──────────── -->
            ${hasHedgeAccess ? renderPromiseTimersSection(timers) : ''}

            <!-- ─── Full Rituals (Witches only) ─────────────────── -->
            ${hasTalent(char, 'craft-of-the-hedge') ? renderFullRitualsSection(rituals) : ''}

            <!-- ─── Quick Reference ─────────────────────────────── -->
            ${hasHedgeAccess ? `
                <div class="witchcraft-quickref" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:0.1rem;font-size:0.6rem;color:var(--text3);background:var(--bg2);border-radius:var(--radius);padding:0.15rem 0.3rem;border:1px solid var(--border);">
                    <div>🌿 <strong>Gifts:</strong> No-roll, limited scope</div>
                    <div>⚡ <strong>Quick:</strong> Single action, roll required</div>
                    ${hasTalent(char, 'craft-of-the-hedge') ? `<div>🕯️ <strong>Ritual:</strong> Extended, lasting effects</div>` : ''}
                    <div>⏳ <strong>Timer:</strong> When full, price comes due</div>
                    <div>👁️ <strong>Witness:</strong> +1 Position · <strong>Scrutiny:</strong> +1 DV</div>
                    ${isWitch ? `<div>💠 <strong>Prices:</strong> paid on a success or partial, never on a Miss</div>` : ''}
                </div>
            ` : ''}

            ${hasHedgeAccess ? `
                <!-- ─── The Gray Wanderer's Wisdom ──────────────────── -->
                <div class="witchcraft-wisdom" style="background:var(--bg2);border-radius:var(--radius);padding:0.2rem 0.5rem;border-inline-start:4px solid var(--gold);font-size:0.7rem;color:var(--text3);font-style:italic;">
                    "${witchcraftData?.witchcraft?.quote || 'The hedge is what keeps the wolves from the flock. I am the one who tends the hedge.'}"
                    <span style="display:block;text-align: end;font-size:0.6rem;color:var(--text2);">— The Gray Wanderer</span>
                </div>
            ` : ''}

        </div>
    `;
}

// ============================================================
// RENDER HELPERS — Hedge-magic-specific sections
// ============================================================

function renderWeaver(witchcraftData, char) {
    const patron = witchcraftData.patron;
    const wc = witchcraftData.witchcraft;
    const color = wc.color || '#d4af37';
    const icon = patron.icon || '🧙';
    const name = patron.name || patron.title || 'The Weaver';
    const description = wc.description || 'A witch of the hedge.';
    const signatureRite = wc.signature_rite || 'Unknown';
    const hedgeGifts = wc.hedge_gifts || [];

    return `
        <div class="witchcraft-weaver" style="background:var(--bg2);border-radius:var(--radius);padding:0.3rem 0.5rem;border-inline-start:4px solid ${color};border:1px solid var(--border);">
            <div style="display:flex;align-items:center;gap:0.3rem;flex-wrap:wrap;">
                <span style="font-size:1.2rem;">${icon}</span>
                <span style="font-weight:600;font-size:0.95rem;color:${color};">${name}</span>
                <span style="font-size:0.7rem;color:var(--text3);">${description}</span>
                ${witchcraftData.religion ? `<span style="font-size:0.6rem;color:var(--text3);">⛪ ${witchcraftData.religion}</span>` : ''}
            </div>
            ${wc.lore ? `<div style="font-size:0.75rem;color:var(--text2);margin:0.15rem 0;">${wc.lore}</div>` : ''}
            ${signatureRite ? `<div style="font-size:0.75rem;color:var(--text2);"><strong>Signature Rite:</strong> ${signatureRite}</div>` : ''}
            ${hedgeGifts.length > 0 ? `
                <div style="display:flex;gap:0.3rem;font-size:0.65rem;color:var(--text3);flex-wrap:wrap;margin-top:0.1rem;">
                    ${hedgeGifts.map(g => `<span>🌿 ${escHtml(g.name)}</span>`).join(' · ')}
                </div>
            ` : ''}
        </div>
    `;
}

function renderNoWeaver(allPatrons) {
    return `
        <div class="witchcraft-no-weaver" style="background:var(--bg2);border-radius:var(--radius);padding:0.5rem;text-align:center;color:var(--text3);border:1px dashed var(--border);">
            <div style="font-size:1.5rem;">🧙</div>
            <p>No weaver selected. Choose a patron who offers witchcraft.</p>
            <button class="btn btn-sm btn-primary" data-call="witchChooseWeaver">${craftShowWeaverPicker ? 'Hide Weavers' : 'Choose Weaver'}</button>
            ${craftShowWeaverPicker ? `
                <div style="display:flex;flex-direction:column;gap:0.2rem;margin-top:0.4rem;text-align: start;max-height:180px;overflow-y:auto;padding:0.2rem;">
                    ${allPatrons.length === 0 ? `
                        <div style="font-size:0.7rem;color:var(--text3);padding:0.3rem;">No patrons with witchcraft found. Check your patron JSON files.</div>
                    ` : allPatrons.map(p => `
                        <button class="btn btn-xs btn-secondary" style="text-align: start;justify-content:flex-start;display:flex;align-items:center;gap:0.3rem;" data-call="witchSelectWeaver" data-args="${callArgs(String(p.patronId))}">
                            <span>${p.patronIcon}</span>
                            <span>${escHtml(p.patronName)}</span>
                            <span style="color:var(--text3);font-size:0.6rem;">— ${escHtml(p.witchcraft.name || 'Witchcraft')}${p.religion ? ` · ${escHtml(p.religion)}` : ''}</span>
                        </button>
                    `).join('')}
                </div>
            ` : ''}
        </div>
    `;
}

function renderGiftItem(gift) {
    return `
        <div class="gift-item" style="display:flex;justify-content:space-between;align-items:center;padding:0.1rem 0.3rem;border-bottom:1px solid var(--border);font-size:0.75rem;">
            <div style="flex:1;min-width:0;">
                <span style="font-weight:600;">${escHtml(gift.name)}</span>
                <span style="font-size:0.65rem;color:var(--text3);">${escHtml(gift.effect)}</span>
                ${gift.limit ? `<span style="font-size:0.55rem;color:var(--text2);">(${gift.limit})</span>` : ''}
            </div>
            <button class="btn btn-xs btn-ghost" data-call="witchRemoveGift" data-args="${callArgs(String(gift.id || gift.name))}" style="color:var(--red);font-size:0.6rem;">✕</button>
        </div>
    `;
}

function renderHedgeGiftsSection(gifts, uniqueGifts) {
    return `
        <div class="witchcraft-gifts" style="background:var(--bg2);border-radius:var(--radius);padding:0.3rem 0.5rem;border:1px solid var(--border);">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.2rem;flex-wrap:wrap;gap:0.2rem;">
                <span style="font-size:0.85rem;font-weight:600;color:var(--gold);">🌿 Hedge Gifts</span>
                <div style="display:flex;gap:0.2rem;align-items:center;">
                    <span style="font-size:0.6rem;color:var(--text3);">${gifts.length} learned</span>
                    <select id="witch-gift-select" style="font-size:0.6rem;background:var(--bg3);border:1px solid var(--border);border-radius:4px;padding:0.05rem 0.3rem;max-width:140px;">
                        ${uniqueGifts.map(g => `<option value="${escHtml(g.id)}">${escHtml(g.name)}</option>`).join('')}
                    </select>
                    <button class="btn btn-xs btn-secondary" data-call="witchAddGiftFromSelect" data-i18n="feature.spellcraft.components.witchcraft.add">+ Add</button>
                </div>
            </div>
            <div class="witch-thread" style="font-size:0.7rem;color:var(--text2);margin-bottom:0.3rem;padding:0.2rem 0.3rem;border-inline-start:2px solid var(--gold);">
                <strong data-i18n="feature.spellcraft.components.witchcraft.turnTheThread">🧵 Turn the Thread</strong>
                <span data-i18n="feature.spellcraft.components.witchcraft.turnTheThreadRule">Once per exchange, before the dice fall: improve one roll's Position by one step, for an ally within Near or against an adversary within Near. Below Dominant only, one Thread per roll. The GM gains 1 SB unless that roll is a Success.</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:0.15rem;max-height:200px;overflow-y:auto;">
                ${gifts.length === 0 ? `
                    <div style="font-size:0.75rem;color:var(--text3);text-align:center;padding:0.5rem 0;">
                        No hedge gifts learned. Select a gift from the dropdown and click "Add".
                    </div>
                ` : gifts.map(g => renderGiftItem(g)).join('')}
            </div>
        </div>
    `;
}

function renderTimerItem(timer) {
    const pct = Math.min(100, ((timer.current || 0) / (timer.segments || 4)) * 100);
    const isFull = pct >= 100;
    return `
        <div class="timer-item" style="display:flex;justify-content:space-between;align-items:center;padding:0.1rem 0.3rem;border-bottom:1px solid var(--border);font-size:0.75rem;">
            <div style="flex:1;min-width:0;">
                <div style="display:flex;justify-content:space-between;">
                    <span style="font-weight:600;color:${isFull ? 'var(--red)' : 'var(--text)'};">${escHtml(timer.name)}</span>
                    <span style="font-size:0.6rem;color:var(--text3);">${timer.current || 0}/${timer.segments || 4}</span>
                </div>
                <div style="width:100%;height:4px;background:var(--bg4);border-radius:2px;overflow:hidden;">
                    <div style="width:${pct}%;height:100%;background:${isFull ? 'var(--red)' : pct > 80 ? 'var(--orange)' : 'var(--gold)'};border-radius:2px;"></div>
                </div>
                ${timer.description ? `<div style="font-size:0.6rem;color:var(--text2);">${escHtml(timer.description)}</div>` : ''}
                ${isFull ? `<div style="font-size:0.6rem;color:var(--red);">⚠️ DUE!</div>` : ''}
            </div>
            <div style="display:flex;gap:0.2rem;">
                <button class="btn btn-xs btn-secondary" data-call="witchTickTimer" data-args="${callArgs(String(timer.id))}" style="font-size:0.6rem;">+</button>
                <button class="btn btn-xs btn-ghost" data-call="witchRemoveTimer" data-args="${callArgs(String(timer.id))}" style="color:var(--red);font-size:0.6rem;">✕</button>
            </div>
        </div>
    `;
}

function renderPromiseTimersSection(timers) {
    return `
        <div class="witchcraft-timers" style="background:var(--bg2);border-radius:var(--radius);padding:0.3rem 0.5rem;border:1px solid var(--border);">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.2rem;">
                <span style="font-size:0.85rem;font-weight:600;color:var(--gold);">⏳ Promise Timers</span>
                <div style="display:flex;gap:0.2rem;align-items:center;">
                    <span style="font-size:0.6rem;color:var(--text3);">${timers.length} active</span>
                    <button class="btn btn-xs btn-secondary" data-call="witchAddTimer">${craftShowTimerForm ? '✕ Cancel' : '+ Add'}</button>
                </div>
            </div>
            ${craftShowTimerForm ? `
                <div class="craft-inline-form" style="background:var(--bg3);border-radius:var(--radius);padding:0.3rem 0.4rem;display:flex;flex-direction:column;gap:0.25rem;margin-bottom:0.3rem;border:1px solid var(--border);">
                    <input id="timer-name" type="text" placeholder="Promise name (e.g. Debt to the Web)" style="background:var(--bg2);border:1px solid var(--border);border-radius:4px;padding:0.2rem 0.35rem;font-size:0.75rem;" / data-i18n-attr="placeholder:feature.spellcraft.components.witchcraft.promiseNameEGDebtToThe">
                    <label style="font-size:0.65rem;color:var(--text3);">Segments
                        <input id="timer-segments" type="number" min="1" value="4" style="width:100%;background:var(--bg2);border:1px solid var(--border);border-radius:4px;padding:0.2rem 0.35rem;font-size:0.75rem;margin-top:0.1rem;" />
                    </label>
                    <input id="timer-description" type="text" placeholder="What happens when it's full?" style="background:var(--bg2);border:1px solid var(--border);border-radius:4px;padding:0.2rem 0.35rem;font-size:0.75rem;" />
                    <div style="display:flex;gap:0.3rem;">
                        <button class="btn btn-xs btn-gold" data-call="witchSubmitTimer" data-i18n="feature.spellcraft.components.witchcraft.create">⏳ Create</button>
                        <button class="btn btn-xs btn-ghost" data-call="witchAddTimer" data-i18n="feature.spellcraft.components.witchcraft.cancel">Cancel</button>
                    </div>
                </div>
            ` : ''}
            <div style="display:flex;flex-direction:column;gap:0.15rem;max-height:150px;overflow-y:auto;">
                ${timers.length === 0 ? `
                    <div style="font-size:0.75rem;color:var(--text3);text-align:center;padding:0.5rem 0;">
                        No active promises. When you make a deal, track it here.
                    </div>
                ` : timers.map(t => renderTimerItem(t)).join('')}
            </div>
        </div>
    `;
}

function renderPriceTracksSection(char, prices, identityThreshold) {
    const shame = char.witch?.shameConditions || [];
    const segments = Array.from({ length: IDENTITY_MAX }, (_, i) => `<span style="flex:1;height:8px;border-radius:2px;background:${i < prices.identityStrain ? (identityThreshold ? 'var(--red)' : 'var(--gold)') : 'var(--bg4)'};"></span>`).join('');
    return `
        <div class="witchcraft-prices" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:0.5rem;background:var(--bg2);border-radius:var(--radius);padding:0.5rem 0.6rem;border:${identityThreshold ? '2px solid var(--red)' : '1px solid var(--border)'};">
            <div>
                <div style="font-size:0.8rem;color:var(--purple);font-weight:600;">🌑 Shadow</div>
                <div style="font-size:0.75rem;color:var(--text2);">${prices.shadow} SB owed to the GM for shadow-tells</div>
                <button class="btn btn-xs btn-ghost" data-call="witchSpendShadow" ${prices.shadow ? '' : 'disabled'}>GM spent one</button>
            </div>
            <div>
                <div style="font-size:0.8rem;color:var(--red);font-weight:600;">😞 Shame · ${shame.length} Condition${shame.length === 1 ? '' : 's'}</div>
                ${shame.length ? shame.map((name, i) => `<div style="display:flex;justify-content:space-between;gap:0.3rem;font-size:0.72rem;color:var(--text2);"><span>${escHtml(name)}</span><button class="btn btn-xs btn-ghost" title="Acted against it at cost, or confessed" data-call="witchClearShame" data-args="${callArgs((i))}">Clear</button></div>`).join('') : '<div style="font-size:0.72rem;color:var(--text3);">None held.</div>'}
            </div>
            <div>
                <div style="font-size:0.8rem;color:var(--gold);font-weight:600;">🌀 Identity Strain · ${prices.identityStrain}/${IDENTITY_MAX}</div>
                <div style="display:flex;gap:3px;margin:0.25rem 0;">${segments}</div>
                ${identityThreshold ? `<button class="btn btn-xs btn-danger" data-call="witchIdentityCheck" data-i18n="feature.spellcraft.components.witchcraft.endOfSceneSpiritEnduranceVsDV">End of scene: Spirit + Endurance vs DV 4</button>` : '<div style="font-size:0.65rem;color:var(--text3);">At 4: a check at the end of each scene.</div>'}
                <button class="btn btn-xs btn-ghost" data-call="witchRestoreIdentity" ${prices.identityStrain ? '' : 'disabled'} title="A downtime scene of confession, remembrance or reclaiming a name clears 1; a restoration ritual clears 2">Clear 1 · downtime</button>
            </div>
        </div>
    `;
}

function renderQuickWorkForm(char, isWitch) {
    const input = 'width:100%;background:var(--bg3);border:1px solid var(--border);border-radius:4px;padding:0.2rem 0.35rem;font-size:0.75rem;margin-top:0.1rem;';
    const label = 'font-size:0.7rem;color:var(--text2);flex:1;min-width:140px;';
    return `
        <div class="craft-inline-form" style="background:var(--bg2);border:1px solid var(--gold);border-radius:var(--radius);padding:0.5rem 0.6rem;display:flex;flex-direction:column;gap:0.35rem;">
            <div style="font-weight:600;font-size:0.8rem;color:var(--gold);">⚡ Quick Working</div>
            <label style="font-size:0.7rem;color:var(--text2);">Threshold
                <input id="qw-threshold" type="text" value="door" placeholder="door, tide line, wound, vow, breath..." style="${input}">
            </label>
            <div style="display:flex;gap:0.3rem;flex-wrap:wrap;">
                <label style="${label}">Layer
                    <select id="qw-layer" style="${input}"><option value="Echo" data-i18n="feature.spellcraft.components.witchcraft.echoPastMemory">Echo — past memory</option><option value="Veil" selected data-i18n="feature.spellcraft.components.witchcraft.veilPresentBoundary">Veil — present boundary</option><option value="Flow" data-i18n="feature.spellcraft.components.witchcraft.flowFutureDirection">Flow — future direction</option></select>
                </label>
                <label style="${label}">Tag
                    <input id="qw-tag" type="text" value="BIND" placeholder="BIND, VEIL, UNSEAL..." style="${input}">
                </label>
            </div>
            <div style="display:flex;gap:0.3rem;flex-wrap:wrap;">
                <label style="${label}">Scope · DV
                    <select id="qw-scope" style="${input}">${Object.entries(SCOPES).map(([id, s]) => `<option value="${id}" ${id === 'situational' ? 'selected' : ''}>${s.label} · DV ${s.dv}</option>`).join('')}</select>
                </label>
                <label style="${label}">Approach
                    <select id="qw-approach" style="${input}">${Object.entries(APPROACHES).map(([id, a]) => `<option value="${id}">${a.label} (${(char[a.attribute] || 1) + (char.skills?.[a.skill] || 0)}d)</option>`).join('')}</select>
                </label>
                <label style="${label}">Position
                    <select id="qw-position" style="${input}"><option value="controlled" data-i18n="feature.spellcraft.components.witchcraft.controlledEvenWhenThreatened">Controlled — even when threatened</option><option value="desperate" data-i18n="feature.spellcraft.components.witchcraft.desperateCornered">Desperate — cornered</option></select>
                </label>
            </div>
            <div style="display:flex;gap:0.8rem;flex-wrap:wrap;font-size:0.7rem;color:var(--text2);">
                <label><input type="checkbox" id="qw-witness"> A chosen witness is present (+1 Position)</label>
                <label><input type="checkbox" id="qw-scrutiny"> Under hostile scrutiny (+1 DV)</label>
            </div>
            <div style="font-size:0.7rem;color:var(--text3);">In a fight, a working that hampers a foe makes the GM's next move with it cost 2 SB more (in place of Prone's 1).</div>
            ${isWitch ? `
            <div style="display:flex;gap:0.3rem;flex-wrap:wrap;">
                <label style="${label}">Price (expanded working)
                    <select id="qw-price" style="${input}"><option value="" data-i18n="feature.spellcraft.components.witchcraft.nonePlainWorkingBookCostColumn">None — plain working, book cost column</option>${Object.entries(PRICES).map(([id, p]) => `<option value="${id}">${p.label}</option>`).join('')}</select>
                </label>
                <label style="${label}">Push It (before the roll)
                    <select id="qw-push" style="${input}"><option value="" data-i18n="feature.spellcraft.components.witchcraft.noPush">No push</option>${Object.entries(PUSHES).map(([id, p]) => `<option value="${id}">${p.label}</option>`).join('')}</select>
                </label>
            </div>
            <label style="font-size:0.7rem;color:var(--text2);">If Shame is paid, name the Condition
                <input id="qw-shame" type="text" maxlength="120" placeholder="a vow-compulsion, a visible hesitation, an aversion..." style="${input}">
            </label>` : ''}
            <div style="display:flex;gap:0.3rem;">
                <button class="btn btn-sm btn-gold" data-call="witchSubmitQuickWork" data-i18n="feature.spellcraft.components.witchcraft.workIt">⚡ Work It</button>
                <button class="btn btn-sm btn-ghost" data-call="witchQuickWork" data-i18n="feature.spellcraft.components.witchcraft.cancel">Cancel</button>
            </div>
        </div>
    `;
}

function renderRitualForm() {
    return `
        <div class="craft-inline-form" style="background:var(--bg3);border:1px solid var(--border);border-radius:var(--radius);padding:0.35rem 0.45rem;display:flex;flex-direction:column;gap:0.25rem;margin-bottom:0.25rem;">
            <input id="ritual-threshold" type="text" placeholder="Threshold (door, crossroads, grave, hearth...)" value="Crossroads" style="background:var(--bg2);border:1px solid var(--border);border-radius:4px;padding:0.2rem 0.35rem;font-size:0.75rem;" / data-i18n-attr="placeholder:feature.spellcraft.components.witchcraft.thresholdDoorCrossroadsGraveHearth">
            <input id="ritual-witness" type="text" placeholder="Witness (person, spirit, Hollowed...)" value="The Pale Shepherd" style="background:var(--bg2);border:1px solid var(--border);border-radius:4px;padding:0.2rem 0.35rem;font-size:0.75rem;" / data-i18n-attr="placeholder:feature.spellcraft.components.witchcraft.witnessPersonSpiritHollowed">
            <input id="ritual-will" type="text" placeholder="Will — what do you intend to change?" value="Heal the land" style="background:var(--bg2);border:1px solid var(--border);border-radius:4px;padding:0.2rem 0.35rem;font-size:0.75rem;" / data-i18n-attr="placeholder:feature.spellcraft.components.witchcraft.willWhatDoYouIntendToChange">
            <input id="ritual-price" type="text" placeholder="Price (memory, name, lock of hair, promise, blood...)" value="Memory of a childhood home" style="background:var(--bg2);border:1px solid var(--border);border-radius:4px;padding:0.2rem 0.35rem;font-size:0.75rem;" / data-i18n-attr="placeholder:feature.spellcraft.components.witchcraft.priceMemoryNameLockOfHairPromise">
            <div style="display:flex;gap:0.3rem;flex-wrap:wrap;">
                <label style="font-size:0.7rem;color:var(--text2);flex:1;min-width:130px;">Difficulty
                    <select id="ritual-dv" style="width:100%;background:var(--bg2);border:1px solid var(--border);border-radius:4px;padding:0.2rem 0.35rem;font-size:0.75rem;margin-top:0.1rem;">
                        <option value="3" data-i18n="feature.spellcraft.components.witchcraft.dv3">DV 3</option>
                        <option value="4" selected data-i18n="feature.spellcraft.components.witchcraft.dv4">DV 4</option>
                        <option value="5" data-i18n="feature.spellcraft.components.witchcraft.dv5">DV 5</option>
                        ${Number(getCharacterData({ silent: true })?.totalXp) >= 151 ? '<option value="6">DV 6 · Tier IV</option>' : ''}
                    </select>
                </label>
                <label style="font-size:0.7rem;color:var(--text2);flex:1;min-width:130px;">Approach
                    <select id="ritual-approach" style="width:100%;background:var(--bg2);border:1px solid var(--border);border-radius:4px;padding:0.2rem 0.35rem;font-size:0.75rem;margin-top:0.1rem;">
                        ${Object.entries(RITUAL_APPROACHES).map(([id, a]) => `<option value="${id}">${a.label}</option>`).join('')}
                    </select>
                </label>
            </div>
            <div style="display:flex;gap:0.8rem;flex-wrap:wrap;font-size:0.7rem;color:var(--text2);">
                <label><input type="checkbox" id="ritual-witness-present" checked> The witness is present and consenting (+1 Position)</label>
                <label><input type="checkbox" id="ritual-scrutiny"> Under hostile scrutiny (+1 DV)</label>
            </div>
            <div style="font-size:0.65rem;color:var(--text3);">State the price before the roll. It is paid on a success or a partial; on a Miss the working fails or twists and you pay nothing.</div>
            <div style="display:flex;gap:0.3rem;">
                <button class="btn btn-sm btn-gold" data-call="witchSubmitRitual" data-i18n="feature.spellcraft.components.witchcraft.performRitual">🕯️ Perform Ritual</button>
                <button class="btn btn-sm btn-ghost" data-call="witchFullRitual" data-i18n="feature.spellcraft.components.witchcraft.cancel">Cancel</button>
            </div>
        </div>
    `;
}

function renderRitualItem(ritual) {
    return `
        <div class="ritual-item" style="display:flex;justify-content:space-between;align-items:center;padding:0.1rem 0.3rem;border-bottom:1px solid var(--border);font-size:0.7rem;">
            <div style="flex:1;min-width:0;">
                <span style="font-weight:600;">${escHtml(ritual.name)}</span>
                <span style="font-size:0.6rem;color:var(--text3);">${ritual.result || 'Pending'}</span>
                ${ritual.effect ? `<span style="font-size:0.6rem;color:var(--text2);">— ${escHtml(ritual.effect)}</span>` : ''}
            </div>
            <span style="font-size:0.5rem;color:var(--text3);">${ritual.date || ''}</span>
        </div>
    `;
}

function renderFullRitualsSection(rituals) {
    return `
        <div class="witchcraft-rituals" style="background:var(--bg2);border-radius:var(--radius);padding:0.3rem 0.5rem;border:1px solid var(--border);">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.2rem;">
                <span style="font-size:0.85rem;font-weight:600;color:var(--gold);">🕯️ Full Rituals</span>
                <div style="display:flex;gap:0.3rem;align-items:center;">
                    <span style="font-size:0.6rem;color:var(--text3);">${rituals.length} performed</span>
                    <button class="btn btn-xs btn-secondary" data-call="witchFullRitual">${craftShowRitualForm ? '✕ Cancel' : '+ New Ritual'}</button>
                </div>
            </div>
            ${craftShowRitualForm ? renderRitualForm() : ''}
            <div style="display:flex;flex-direction:column;gap:0.15rem;max-height:120px;overflow-y:auto;">
                ${rituals.length === 0 ? `
                    <div style="font-size:0.75rem;color:var(--text3);text-align:center;padding:0.5rem 0;">
                        No rituals performed. Perform a ritual to shape the world.
                    </div>
                ` : rituals.slice(-5).reverse().map(r => renderRitualItem(r)).join('')}
            </div>
        </div>
    `;
}

// ============================================================
// GLOBAL FUNCTIONS (exposed to HTML onclick)
// ============================================================

// ─── Hedge Gifts ──────────────────────────────────────────────

window.witchAddGiftFromSelect = function() {
    const char = getCharacterData();
    if (!char) return;

    if (!hasTalent(char, 'craft-of-the-hedge')) {
        showToast(i18nText("feature.spellcraft.components.witchcraft.learnTheCraftOfTheHedgeTalent", null, "Learn the \"Craft of the Hedge\" talent first."), 'error');
        return;
    }

    const select = document.getElementById('witch-gift-select');
    if (!select) return;
    const giftId = select.value;
    const patronData = char.patron ? findPatronWitchcraft(char.patron) : null;
    const patronGifts = patronData?.witchcraft?.hedge_gifts || [];
    const available = [...UNIVERSAL_HEDGE_GIFTS, ...patronGifts];
    const selected = available.find(g => g.id === giftId);
    if (!selected) {
        showToast(i18nText("feature.spellcraft.components.witchcraft.giftNotFound", null, "Gift not found."), 'error');
        return;
    }

    const gifts = getHedgeGifts(char);
    if (gifts.some(g => g.name === selected.name)) {
        showToast(i18nText("feature.spellcraft.components.witchcraft.alreadyLearnedThisGift", null, "Already learned this gift."), 'warning');
        return;
    }

    gifts.push({ ...selected, id: generateId('gift_') });
    saveCharacter({ witch: char.witch });
    showToast(i18nText("feature.spellcraft.components.witchcraft.learnedValue", { value0: selected.name }, "🌿 Learned \"{{value0}}\""), 'success');
    refreshWitchcraftPanel();
};

window.witchRemoveGift = function(giftId) {
    const char = getCharacterData();
    if (!char) return;
    let gifts = getHedgeGifts(char);
    gifts = gifts.filter(g => g.id !== giftId && g.name !== giftId);
    char.witch.hedgeGifts = gifts;
    saveCharacter({ witch: char.witch });
    showToast(i18nText("feature.spellcraft.components.witchcraft.removedGift", null, "Removed gift."), 'info');
    refreshWitchcraftPanel();
};

// ─── Quick Work ───────────────────────────────────────────────

window.witchQuickWork = function() {
    craftShowQuickWorkForm = !craftShowQuickWorkForm;
    refreshWitchcraftPanel();
};

window.witchSubmitQuickWork = function() {
    const char = getCharacterData();
    if (!char) return;

    const threshold = (document.getElementById('qw-threshold')?.value || '').trim() || 'door';
    const layer = document.getElementById('qw-layer')?.value || 'Veil';
    const tag = (document.getElementById('qw-tag')?.value || '').trim() || 'BIND';
    const scope = SCOPES[document.getElementById('qw-scope')?.value] || SCOPES.situational;
    const approach = APPROACHES[document.getElementById('qw-approach')?.value] || APPROACHES['wits-lore'];
    const witness = !!document.getElementById('qw-witness')?.checked;
    const scrutiny = !!document.getElementById('qw-scrutiny')?.checked;
    const isWitch = char.magicPath === 'witch';
    const price = isWitch ? (document.getElementById('qw-price')?.value || '') : '';
    const push = isWitch && price ? (document.getElementById('qw-push')?.value || '') : '';
    const shameName = (document.getElementById('qw-shame')?.value || '').trim();
    const position = positionWith(document.getElementById('qw-position')?.value || 'controlled', witness);
    const dv = workingDv(scope.dv, { scrutiny, push });

    // Push It is paid before the roll, whatever the outcome.
    const notes = [];
    if (push) notes.push(`Push (${PUSHES[push].label}): ${payPrice(char, push, shameName)}`);
    const attribute = char[approach.attribute] || 1;
    const skill = char.skills?.[approach.skill] || 0;
    const result = performRoll(attribute + (PUSHES[push]?.dice || 0), skill, dv, position);
    const resolved = resolveWorking(result, dv, { price });
    if (resolved.paysPrice) notes.push(payPrice(char, price, shameName));
    if (resolved.promiseTimer) {
        getPromiseTimers(char).push({ id: generateId('timer_'), name: `The ${threshold} remembers`, segments: 4, current: 0, description: `A failed ${layer} working (${tag}).`, createdAt: Date.now() });
        notes.push('Promise Timer [4] started.');
    }
    if (price || push) savePrices(char);
    if (resolved.boons) {
        char.boons = Math.min(maxBoonsForXp(char.totalXp), (char.boons || 0) + resolved.boons);
    }
    saveCharacter({ boons: char.boons || 0, witch: char.witch });
    craftShowQuickWorkForm = false;

    const color = { clean: 'var(--green)', sb: 'var(--gold)', partial: 'var(--orange)', miss: 'var(--red)' }[resolved.outcome];
    showToastWithHTML(`
        <div style="display:flex;flex-direction:column;gap:0.3rem;max-width:400px;">
            <div style="font-weight:600;font-size:1rem;color:var(--gold);">⚡ Quick Working</div>
            <div style="font-size:0.85rem;color:var(--text2);"><strong>Threshold:</strong> ${escHtml(threshold)} · <strong>Layer:</strong> ${escHtml(layer)} · <strong>Tag:</strong> ${escHtml(tag)}</div>
            <div style="font-size:0.75rem;color:var(--text3);">${escHtml(approach.label)} · ${attribute + skill + (PUSHES[push]?.dice || 0)}d · DV ${dv} (${escHtml(scope.label.toLowerCase())}${scrutiny ? ', scrutiny' : ''}${push === 'identity' ? ', pushed' : ''}) · ${position[0].toUpperCase() + position.slice(1)}</div>
            <div style="font-size:0.7rem;color:var(--text3);">Roll: ${result.dice.join(', ')} → <strong>${result.successes}</strong> successes</div>
            <div style="font-size:1rem;font-weight:600;color:${color};">${resolved.label}</div>
            <div style="font-size:0.8rem;">${escHtml(resolved.cost)}</div>
            ${notes.map(n => `<div style="font-size:0.75rem;color:var(--red);">${escHtml(n)}</div>`).join('')}
            ${result.storyBeats ? `<div style="font-size:0.75rem;color:var(--text3);">📖 GM gains ${result.storyBeats} SB from the roll</div>` : ''}
            ${resolved.boons ? `<div style="font-size:0.75rem;color:var(--gold);">⭐ +${resolved.boons} Boon${resolved.boons > 1 ? 's' : ''}</div>` : ''}
        </div>`, resolved.outcome === 'clean' ? 'success' : 'info');
    refreshWitchcraftPanel();
};

// ─── Full Ritual ──────────────────────────────────────────────

window.witchFullRitual = function() {
    const char = getCharacterData();
    if (!char) return;

    if (!hasTalent(char, 'craft-of-the-hedge')) {
        showToast(i18nText("feature.spellcraft.components.witchcraft.fullRitualsRequireCraftOfTheHedge", null, "Full rituals require the Craft of the Hedge talent."), 'error');
        return;
    }

    craftShowRitualForm = !craftShowRitualForm;
    refreshWitchcraftPanel();
};

window.witchSubmitRitual = function() {
    const char = getCharacterData();
    if (!char) return;

    const threshold = (document.getElementById('ritual-threshold')?.value || '').trim() || 'Crossroads';
    const witness = (document.getElementById('ritual-witness')?.value || '').trim() || 'A silent witness';
    const will = (document.getElementById('ritual-will')?.value || '').trim() || 'An unspoken intent';
    const price = (document.getElementById('ritual-price')?.value || '').trim() || 'Something unnamed';
    const dv = safeParseInt(document.getElementById('ritual-dv')?.value, 4);

    const approach = RITUAL_APPROACHES[document.getElementById('ritual-approach')?.value] || RITUAL_APPROACHES['spirit-lore'];
    const witnessPresent = !!document.getElementById('ritual-witness-present')?.checked;
    const scrutiny = !!document.getElementById('ritual-scrutiny')?.checked;
    const finalDv = workingDv(dv, { scrutiny });
    const position = positionWith('controlled', witnessPresent);
    const attribute = char[approach.attribute] || 1;
    const skill = char.skills?.[approach.skill] || 0;
    const pool = attribute + skill;
    const result = performRoll(attribute, skill, finalDv, position);
    const resolved = resolveWorking(result, finalDv, { ritual: true });
    const success = resolved.outcome === 'clean' || resolved.outcome === 'sb';
    const outcome = resolved.label;
    const boons = resolved.boons;
    const sbCount = result.storyBeats;

    if (boons > 0) {
        char.boons = Math.min(maxBoonsForXp(char.totalXp), (char.boons || 0) + boons);
        saveCharacter({ boons: char.boons });
    }

    const rituals = getFullRituals(char);
    rituals.push({
        id: generateId('ritual_'),
        name: will.slice(0, 30) + (will.length > 30 ? '...' : ''),
        effect: will,
        threshold,
        witness,
        price,
        dv: finalDv,
        result: `${outcome}${resolved.paysPrice ? ' · price paid' : ' · price not paid'}`,
        date: new Date().toLocaleDateString()
    });
    saveCharacter({ witch: char.witch });
    craftShowRitualForm = false;

    const outcomeColor = success ? 'var(--green)' : resolved.outcome === 'partial' ? 'var(--orange)' : 'var(--red)';

    const msg = `
        <div style="display:flex;flex-direction:column;gap:0.3rem;max-width:400px;">
            <div style="font-weight:600;font-size:1rem;color:var(--gold);">🕯️ Full Ritual</div>
            <div style="font-size:0.85rem;color:var(--text2);">
                <div><strong>Threshold:</strong> ${escHtml(threshold)}</div>
                <div><strong>Witness:</strong> ${escHtml(witness)}</div>
                <div><strong>Will:</strong> ${escHtml(will)}</div>
                <div><strong>Price:</strong> ${escHtml(price)}</div>
            </div>
            <div style="font-size:0.75rem;color:var(--text3);">${escHtml(approach.label)} · ${pool}d · DV ${finalDv}${scrutiny ? ' (scrutiny)' : ''} · ${position[0].toUpperCase() + position.slice(1)}</div>
            <div style="font-size:0.7rem;color:var(--text3);">Roll: ${result.dice.join(', ')}</div>
            <div style="font-size:0.8rem;">Rolled: <strong>${result.successes}</strong> successes</div>
            <div style="font-size:1rem;font-weight:600;color:${outcomeColor};">${outcome}</div>
            <div style="font-size:0.8rem;color:${resolved.paysPrice ? 'var(--red)' : 'var(--text2)'};">${escHtml(resolved.cost)}</div>
            ${sbCount > 0 ? `<div style="color:var(--text3);font-size:0.75rem;">📖 GM gains ${sbCount} SB</div>` : ''}
            ${boons > 0 ? `<div style="color:var(--gold);font-size:0.75rem;">⭐ +${boons} Boon${boons > 1 ? 's' : ''}</div>` : ''}
        </div>
    `;

    showToastWithHTML(msg, success ? 'success' : 'info');
    refreshWitchcraftPanel();
};

// ─── Promise Timers ────────────────────────────────────────────

window.witchAddTimer = function() {
    craftShowTimerForm = !craftShowTimerForm;
    refreshWitchcraftPanel();
};

window.witchSubmitTimer = function() {
    const char = getCharacterData();
    if (!char) return;

    const name = (document.getElementById('timer-name')?.value || '').trim();
    if (!name) {
        showToast(i18nText("feature.spellcraft.components.witchcraft.giveThePromiseAName", null, "Give the promise a name."), 'error');
        return;
    }
    const segments = Math.max(1, safeParseInt(document.getElementById('timer-segments')?.value, 4));
    const description = (document.getElementById('timer-description')?.value || '').trim();

    const timers = getPromiseTimers(char);
    timers.push({
        id: generateId('timer_'),
        name,
        segments,
        current: 0,
        description,
        createdAt: Date.now()
    });
    saveCharacter({ witch: char.witch });
    craftShowTimerForm = false;
    showToast(i18nText("feature.spellcraft.components.witchcraft.promiseValueCreated", { value0: name }, "⏳ Promise \"{{value0}}\" created."), 'success');
    refreshWitchcraftPanel();
};

window.witchTickTimer = function(timerId) {
    const char = getCharacterData();
    if (!char) return;
    const timers = getPromiseTimers(char);
    const timer = timers.find(t => t.id === timerId);
    if (!timer) return showToast(i18nText("feature.spellcraft.components.witchcraft.timerNotFound", null, "Timer not found."), 'error');

    timer.current = (timer.current || 0) + 1;
    if (timer.current >= timer.segments) {
        showToast(i18nText("feature.spellcraft.components.witchcraft.valueIsFullThePriceComesDue", { value0: timer.name }, "⏳ \"{{value0}}\" is full! The price comes due."), 'warning');
    }
    saveCharacter({ witch: char.witch });
    refreshWitchcraftPanel();
};

window.witchRemoveTimer = function(timerId) {
    const char = getCharacterData();
    if (!char) return;
    let timers = getPromiseTimers(char);
    timers = timers.filter(t => t.id !== timerId);
    char.witch.promiseTimers = timers;
    saveCharacter({ witch: char.witch });
    showToast(i18nText("feature.spellcraft.components.witchcraft.timerRemoved", null, "Timer removed."), 'info');
    refreshWitchcraftPanel();
};

// ─── Price Management ─────────────────────────────────────────

window.witchSpendShadow = function() {
    const char = getCharacterData();
    if (!char) return;
    getPriceTracks(char);
    if (char.shadow > 0) char.shadow -= 1;
    savePrices(char);
    refreshWitchcraftPanel();
};

window.witchClearShame = function(index) {
    const char = getCharacterData();
    if (!char) return;
    getPriceTracks(char);
    char.witch.shameConditions.splice(Number(index), 1);
    char.shame = char.witch.shameConditions.length;
    savePrices(char);
    showToast(i18nText("feature.spellcraft.components.witchcraft.shameClearedYouActedAgainstItAt", null, "Shame cleared: you acted against it at cost, or confessed."), 'info');
    refreshWitchcraftPanel();
};

window.witchRestoreIdentity = function() {
    const char = getCharacterData();
    if (!char) return;
    getPriceTracks(char);
    if (char.identityStrain > 0) char.identityStrain -= 1;
    savePrices(char);
    showToast(i18nText("feature.spellcraft.components.witchcraft.identityStrainClearedBy1ADowntime", null, "Identity Strain cleared by 1 (a downtime scene of confession, remembrance, or reclaiming a name)."), 'info');
    refreshWitchcraftPanel();
};

window.witchIdentityCheck = function() {
    const char = getCharacterData();
    if (!char) return;
    try {
        const result = performRoll(char.spirit || 1, char.skills?.endurance || 0, 4);
        const cleared = resolveIdentityCheck(char, result);
        savePrices(char);
        showToastWithHTML(`<div style="display:flex;flex-direction:column;gap:0.3rem;max-width:400px;">
            <div style="font-weight:600;color:var(--gold);">🌀 End of scene · Spirit + Endurance vs DV 4</div>
            <div style="font-size:0.75rem;color:var(--text3);">Roll: ${result.dice.join(', ')} → <strong>${result.successes}</strong> successes</div>
            <div style="font-size:0.85rem;">${cleared ? 'You hold on. Identity Strain clears by 1.' : 'Something slips: the GM chooses or offers a hard bargain — a memory blurs, a bond becomes conditional, a Name is buried, or an echo-self wakes. The track stays at 4.'}</div>
        </div>`, cleared ? 'success' : 'warning');
        refreshWitchcraftPanel();
    } catch (error) { showToast(error.message, 'error'); }
};

// ─── Weaver Selection ─────────────────────────────────────────

window.witchChooseWeaver = function() {
    craftShowWeaverPicker = !craftShowWeaverPicker;
    refreshWitchcraftPanel();
};

window.witchSelectWeaver = function(patronId) {
    const char = getCharacterData();
    if (!char) return;

    char.patron = patronId;
    saveCharacter({ patron: patronId });
    craftShowWeaverPicker = false;

    const selected = getAllWitchcraftPatrons().find(p => p.patronId === patronId);
    showToast(i18nText("feature.spellcraft.components.witchcraft.chosenWeaverValue", { value0: selected ? selected.patronName : patronId }, "🧙 Chosen weaver: {{value0}}"), 'success');
    refreshWitchcraftPanel();
};

// ─── Refresh (forces a real data reload — patron data) ─────────

window.witchRefresh = async function() {
    showToast(i18nText("feature.spellcraft.components.witchcraft.reloadingPatronData", null, "🔄 Reloading patron data…"), 'info');
    await ensurePatronDataLoaded(true);
    await refreshWitchcraftPanel();
    showToast(i18nText("feature.spellcraft.components.witchcraft.hedgeMagicRefreshed", null, "✅ Hedge magic refreshed."), 'success');
};

// ============================================================
// TOAST WITH HTML (shared) — used only for non-blocking result
// summaries (roll outcomes), never for gathering input.
// ============================================================

function showToastWithHTML(html, type = 'info') {
    const existing = document.querySelector('.custom-toast-modal');
    if (existing) existing.remove();

    // A toast-style notice, anchored to a corner — not a full-screen pop-up
    // with a backdrop blocking the rest of the page.
    const modal = document.createElement('div');
    modal.className = 'custom-toast-modal';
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
    inner.innerHTML = html + `<br><button class="btn btn-xs btn-secondary" data-call="$remove" data-args="${callArgs('.custom-toast-modal')}" data-i18n="feature.spellcraft.components.witchcraft.close">Close</button>`;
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

    setTimeout(() => { if (modal.parentNode) modal.remove(); }, 10000);
}

// ============================================================
// EXPORT – keep single default export
// ============================================================

export default { renderWitchcraft };
