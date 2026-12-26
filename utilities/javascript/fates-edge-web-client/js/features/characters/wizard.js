/**
 * Character Wizard – Step-by-step character creation
 * UPDATED: Now integrates talent catalog with tier‑gated filtering.
 * - Talent catalog from index.js / state.talents + wiki entries
 * - Filtered by tier (Minor for T1, Minor+Major for T2, all for T3+)
 * - Click‑to‑add from catalog, still allows manual custom talents
 * - Data model now includes all path-specific fields (symbols, rites, etc.)
 * - Patrons are loaded dynamically from /data/patrons/ via the patrons module
 * - Thiasos/Codex fields for Runekeepers with auto-patron derivation
 * - REVISED: Added Bound Patron, bloomCount, resonantRites for Cantors.
 * - FIX: Auto‑add magic‑access talents to learnedTalents based on magicPath.
 *
 * ────────────────────────────────────────────────────────────────────────
 * BUGFIX PASS (this revision):
 *
 * 1. getAvailableTalentsForTier() filtered wiki entries with
 *    `e.category === 'talents' || e.category === 'talent'`. Real wiki
 *    entries (see cantor.js/psion.js's own fallback loaders) identify
 *    themselves as talents via a `tags` array containing 'talent', not via
 *    a `category` value of 'talents' — that field is used for the magic
 *    path name instead (e.g. category: 'magic'). This filter never matched
 *    a single wiki entry, so the Wizard's talent catalog only ever showed
 *    manually-added local talents. Fixed to check `tags`.
 *
 * 2. getPatronOptions() cached its computed dropdown list in a module-level
 *    variable that was never invalidated after the first build — same
 *    class of bug as the earlier Cantor stale-cache issue. openWizard() now
 *    resets it right after the shared patron loader runs.
 *
 * 3. Added missing data fields (strings, debtTimers, spellbook) so the
 *    editor never encounters undefined properties on wizard-created chars.
 *
 * 4. Added Psion and Monk magic paths to the dropdown and their talent
 *    mappings so learnedTalents is correctly populated.
 * ────────────────────────────────────────────────────────────────────────
 */

import { startingXp as computeStartingXp, startingHooks, followerCost, skillCapViolations, shieldConflict } from './creation-rules.js';
import { heritageSummary } from './heritage-rules.js';
import { followerRowHTML, readFollowerRow, followerLimitHTML, followerSummary } from './follower-row.js';
import { checkPath, planPath, requirementSummary, SYMBOL_COST } from '@features/spellcraft/path-requirements.js';
import { t as i18nText } from '@core/i18n.js';
import { generateId, escHtml, safeParseInt, clamp, getTierFromXp } from '@core/utils.js';
import { getState, addCharacter } from '@core/state.js';
import { showToast } from '@components/Toast.js';
import { loadPatronData } from '@features/patrons/index.js';

// ─── Game Data Constants (from Player's Guide) ─────────────────────

const ALL_SKILLS = [
    'Melee', 'Ranged', 'Athletics', 'Stealth',
    'Endurance', 'Craft', 'Sway', 'Deception',
    'Performance', 'Insight', 'Lore', 'Arcana'
];

// Skill → Primary Attribute mapping for cap enforcement
const SKILL_ATTRIBUTES = {
    melee: 'body', ranged: 'wits', athletics: 'body', stealth: 'wits',
    endurance: 'body', craft: 'wits', sway: 'presence', deception: 'presence',
    performance: 'presence', insight: 'wits', lore: 'wits', arcana: 'wits'
};

const HERITAGES = [
    { id: 'human', label: 'Human — The Adaptable', adj: 'Affinity: any Skill you have no ranks in • No Limit', note: 'Endless Reach (free): once per scene, +1 Position on a roll with an untrained Skill — and you may attempt it at all.' },
    { id: 'aelaerem', label: 'Aelaerem (Halfling) — Hearth & Hollow', adj: 'Affinity: Presence or Stealth • Limit: Body', note: 'Small Folk: Lucky break (improve Position 1/scene). Cannot use Heavy Armor.' },
    { id: 'aelinnel', label: 'Aelinnel (Gnome) — Stone, Bough, Bright Things', adj: 'Affinity: Wits or Craft • Limit: Body', note: 'Small Folk: Short Step (teleport) or Knack (handy item). Cannot use Heavy Armor.' },
    { id: 'aeler', label: 'Aeler (Dwarf) — Crowns & Under-Vaults', adj: 'Affinity: Body or Craft • Limit: Presence', note: 'Stone-sense, breath-counting, oath-cords. Heavy armor proficiency.' },
    { id: 'lethai-al', label: 'Lethai-al (Wood Elf) — Root, River, Roof-Tree', adj: 'Affinity: Wits or Stealth • Limit: Presence', note: 'Root-law, tree-speak, green ward in forests.' },
    { id: 'lethai-thora', label: 'Lethai-thora (High Elf) — Mind\'s Eye & Civic Measure', adj: 'Affinity: Wits or Lore • Limit: Body', note: 'Lorekeeper, weave anchor, academic immunity.' },
    { id: 'lethai-ar', label: 'Lethai-ar (Dark Elf) — The Oathbound', adj: 'Affinity: Presence or Deception • Limit: Spirit', note: 'Mask-right, vow-touch, serpent\'s shed.' },
    { id: 'ykrul', label: 'Ykrul (Orc) — Wolf Standards, Winter Camps', adj: 'Affinity: Body or Endurance • Limit: Presence', note: 'Blood memory, hostage strings, kon\'reh intuition. Mounted archery discount.' },
    { id: 'narethi', label: 'Narethi — The Unburied of the Deep Desert', adj: 'Affinity: Spirit or Arcana • Limit: Body', note: 'Natural telepathy, sunken eyes (darkvision), resonance sense. Resonance Leash [4].' },
    { id: 'mixed', label: 'Mixed Heritage — Half-Elves, Half-Ykrul, Half-Others', adj: "Affinity: one parent's • Limit: the other's", note: 'Take one parent Affinity and the other parent Limit. Access both talent lists.' }
];

// ─── No hardcoded PATRONS! We load them dynamically from the patrons feature ───

const ARMOR_TYPES = [
    { id: 'none', label: 'No Armor', xpCost: 0, conversion: 'Step 0: Take all Harm, then mark 1 Fatigue per damaging hit' },
    // Player's Guide, Starting Gear Options: Light and Medium are free; Heavy is 4 XP at creation.
    { id: 'light', label: 'Light Armor (Step 1, free)', xpCost: 0, conversion: 'Step 1: Harm 1 → 1 Fatigue. Harm above 1 gets through.', penalty: 'No penalty' },
    { id: 'medium', label: 'Medium Armor (Step 2, free)', xpCost: 0, conversion: 'Step 2: Harm 1–2 → 1 Fatigue. Harm above 2 gets through.', penalty: '−1d Athletics and Stealth' },
    { id: 'heavy', label: 'Heavy Armor (Step 3, 4 XP)', xpCost: 4, conversion: 'Step 3: Harm 1–2 → 1 Fatigue, Harm 3 → 2 Fatigue. Harm above 3 gets through.', penalty: '−2d Athletics and Stealth; no sprinting' }
];

const SHIELD_TYPES = [
    { id: 'none', label: 'No Shield', xpCost: 0 },
    // Any shield is 2 XP at creation; off-hand, Light or Medium weapon only.
    { id: 'buckler', label: 'Buckler (2 XP)', xpCost: 2 },
    { id: 'heater', label: 'Heater (2 XP)', xpCost: 2 },
    { id: 'pavise', label: 'Pavise (2 XP)', xpCost: 2 }
];

const WEAPON_CLASSES = [
    // Light and Medium weapons are free; a Heavy weapon (melee or ranged) is 4 XP at creation.
    { id: 'light', label: 'Light Weapon (free)', xpCost: 0, close: '+2d', near: '+1d', note: 'Harm 1. Dagger, shortsword: fast, concealable.' },
    { id: 'medium', label: 'Medium Weapon (free)', xpCost: 0, close: '+1d', near: '+2d', note: 'Harm 2. Longsword, spear: the battlefield standard.' },
    { id: 'heavy', label: 'Heavy Weapon (4 XP)', xpCost: 4, close: '−1d', near: '+3d', note: 'Harm 3. Greatsword, halberd: threatens Reach.' },
    { id: 'ranged-light', label: 'Light Ranged Weapon (free)', xpCost: 0, close: '+0d', near: '+1d', note: 'Harm 1, Fast. Throwing knives, hand crossbow, sling: move and shoot; no Far.' },
    { id: 'ranged', label: 'Medium Ranged Weapon (free)', xpCost: 0, close: '−2d', near: '+2d', note: 'Harm 2, Standard. Longbow, crossbow: Aim for Harm 3; Reach as Near, +1d at Far.' },
    { id: 'ranged-heavy', label: 'Heavy Ranged Weapon (4 XP)', xpCost: 4, close: '−2d', near: '+1d', note: 'Harm 3, Slow. Heavy crossbow, arbalest: Set one turn, shoot the next (Desperate if you moved while loading); +3d at Far.' }
];

const REGIONS = [
    '', 'Acasia', 'Aelaerem', 'Aeler', 'Aelinnel', 'Black Banners', 'Ecktoria',
    'Linn', 'Mistlands', 'Silkstrand', 'Theona', 'Thepyrgos', 'Ubral',
    'Valewood', 'Vhasia', 'Viterra', 'Ykrul', 'Zakov', 'Vilikari',
    'Kahfagia', 'Fhara', 'Pereshi', 'Kuvani', 'Tulkani', 'Ashaan',
    'Sekogo', 'Taharka', 'Sidhi', 'Ngomebe', 'Dhahara', 'Oshiira'
];


const TALENT_TIERS = [
    { id: 'minor', label: 'Minor', xpRange: '2–3 XP', min: 2, max: 3 },
    { id: 'major', label: 'Major', xpRange: '4–6 XP', min: 4, max: 6 },
    { id: 'prestige', label: 'Prestige', xpRange: '7–10 XP', min: 7, max: 10 },
    { id: 'epic', label: 'Epic', xpRange: '11+ XP', min: 11, max: 999 }
];

const STARTING_GEAR = [
    'One set of clothing appropriate to your culture',
    'A Light melee weapon or ranged weapon with ammunition',
    'Light armor (if your concept demands it)',
    'A backpack, waterskin, 1d6 days of rations',
    'Utility knife, flint and steel, small lantern or candle',
    'Any tools required for your skills (lockpicks, healer\'s kit, writing materials)'
];

// ─── MAGIC_PATHS: added Psion and Monk ─────────────────────────────
const MAGIC_PATHS = [
    { id: 'none', label: 'No Magic Path', cost: 0, note: 'Attributes and Skills are enough to be effective.' },
    { id: 'hedge-gifts', label: 'Hedge Gifts (Craft of the Hedge, 4 XP)', cost: 4, note: '2 no-roll magical abilities. No resource tracking. Retrain later.' },
    { id: 'familiar-only', label: 'Familiar Only (Familiar, 2 XP)', cost: 2, note: 'Companion + Patron\'s Gift. Obligation per use. Buy Codex later for full Runekeeper.' },
    { id: 'runekeeper', label: 'Runekeeper (Familiar 2 XP + Codex 4 XP)', cost: 6, note: 'Structured rites from a Patron: two Low Rites free, more for 2/4/6 XP. Obligation cost per rite. Reliable but accrues debt.' },
    { id: 'free-caster', label: 'Free Caster (Spellcraft, 6 XP)', cost: 6, note: 'Improvised magic via TAGS. Flexible but risky. Backlash on failure.' },
    { id: 'invoker', label: 'Invoker (a Patron\'s Symbol, 4 XP each)', cost: 0, note: 'Ritual magic via Symbols. Slow but flexible. Crack the Seal for emergencies. Add at least one Symbol below; each is a 4 XP Minor Asset with one Low Rite. Learn more Rites by downtime study, no XP.' },
    { id: 'cantor', label: 'Cantor (Cantor\'s Path, 8 XP)', cost: 8, note: 'Songs that mimic Low Rites. Accessible but corrupting. Requires Lore 1+, Performance 2+, Presence 2+.' },
    { id: 'summoner', label: 'Summoner (Pact-Whisperer 4 XP)', cost: 4, note: 'Bind and command spirits. Powerful but requires Leash management.' },
    { id: 'witch', label: 'Witchcraft (Craft of the Hedge, 4 XP)', cost: 4, note: 'Threshold magic. Hedge Gifts + Quick Workings + Full Rituals. Identity Strain track.' },
    // ─── ADDED ──────────────────────────────────────────────────────
    { id: 'psion', label: 'Psion (Psionics skill 1, 2 XP)', cost: 0, note: 'Mind-born power fuelled by Mental Strain. No patron or tags – pure will. Taking the path buys Psionics 1.' },
    { id: 'monk', label: 'Monk (Disciplined Body, 3 XP)', cost: 0, note: 'Breath States, Meditation, and monastic Techniques. Patron-optional. Disciplined Body needs Body 2+ and Melee 1+.' }
];

import { matchesCatalogQuery, collectTalentRecord } from './catalog-utils.js';

function defaultSkills() {
    const skills = {};
    ALL_SKILLS.forEach(s => skills[s.toLowerCase()] = 0);
    return skills;
}


// ─── Thiasos/Codex → Patron mapping ──────────────────────────────

const THIASOS_PATRON_MAP = {
    'white-hound': 'mykkiel',
    'ferret': 'inquisitor-prime',
    'bronze-hawk': 'inquisitor-prime',
    'mechanical-bird': 'inquisitor-prime',
    'garden-spider': 'inaea',
    'silk-moth': 'inaea',
    'gray-mouse': 'inaea',
    'fire-salamander': 'oath-of-flame-light',
    'phoenix-fledgling': 'oath-of-flame-light',
    'brass-beetle': 'sacred-geometry',
    'konreh-pieces': 'sacred-geometry',
    'bell-frog': 'gallows-bell',
    'gray-mouse-courthouse': 'gallows-bell',
    'lead-seal': 'varnek-karn',
    'knucklebone': 'varnek-karn',
    'confessor-mouse': 'confessor-beneath-the-bell',
    'bell-cricket': 'confessor-beneath-the-bell',
    'letter-mouse': 'silent-choir',
    'forgetfulness-moth': 'silent-choir',
    'raven': 'the-witness',
    'silverfish': 'the-witness',
    'bronze-key': 'sealed-gate',
    'bell-ward': 'sealed-gate',
};

const CODEX_PATRON_MAP = {
    'iron-bound-ledger': 'inquisitor-prime',
    'slate-tablet': 'inquisitor-prime',
    'frame-loom': 'inaea',
    'knotted-cords': 'inaea',
    'brass-scroll': 'oath-of-flame-light',
    'sun-stone': 'oath-of-flame-light',
    'brass-stencils': 'sacred-geometry',
    'slate-proofs': 'sacred-geometry',
    'court-ledger': 'gallows-bell',
    'bronze-bells': 'gallows-bell',
    'slate-carvings': 'varnek-karn',
    'burial-tablets': 'varnek-karn',
    'bell-ringers-log': 'confessor-beneath-the-bell',
    'leather-strap': 'confessor-beneath-the-bell',
    'locked-journal': 'silent-choir',
    'wax-tablets': 'silent-choir',
    'loose-leaf-pages': 'the-witness',
    'chalkboard': 'the-witness',
    'leather-strap-seals': 'sealed-gate',
    'iron-rings': 'sealed-gate',
};

function derivePatronFromRunekeeperItems({ thiasos, codex }) {
    if (thiasos && THIASOS_PATRON_MAP[thiasos]) return THIASOS_PATRON_MAP[thiasos];
    if (codex && CODEX_PATRON_MAP[codex]) return CODEX_PATRON_MAP[codex];
    return null;
}

// ─── Dynamic patron loader ────────────────────────────────────────

let patronOptionsCache = null;

function getPatronOptions() {
    if (patronOptionsCache) return patronOptionsCache;
    
    const appState = getState();
    const cosmicPatrons = appState.patrons?.cosmic || [];
    
    if (cosmicPatrons.length === 0) {
        patronOptionsCache = [{ id: '', label: 'None — No Patron' }];
        return patronOptionsCache;
    }
    
    const options = cosmicPatrons.map(p => ({
        id: p.id,
        label: `${p.name || p.title || p.id} — ${p.subtitle || p.domain || 'Cosmic Patron'}`
    }));
    options.sort((a, b) => a.label.localeCompare(b.label));
    options.unshift({ id: '', label: 'None — No Patron' });
    
    patronOptionsCache = options;
    return patronOptionsCache;
}

function buildPatronOptionsHTML(selectedId) {
    const options = getPatronOptions();
    return options.map(p => 
        `<option value="${p.id}" ${selectedId === p.id ? 'selected' : ''}>${escHtml(p.label)}</option>`
    ).join('');
}

// ─── XP Calculation Helpers ────────────────────────────────────────

function calculateAttributeCost(fromRating, toRating) {
    let cost = 0;
    for (let i = fromRating + 1; i <= toRating; i++) cost += i * 3;
    return cost;
}

function calculateSkillCost(fromLevel, toLevel) {
    let cost = 0;
    for (let i = fromLevel + 1; i <= toLevel; i++) cost += i * 2;
    return cost;
}

function calculateTotalXpSpent(d) {
    let spent = 0;
    spent += calculateAttributeCost(1, d.body || 1);
    spent += calculateAttributeCost(1, d.wits || 1);
    spent += calculateAttributeCost(1, d.spirit || 1);
    spent += calculateAttributeCost(1, d.presence || 1);
    if (d.skills) {
        ALL_SKILLS.forEach(s => {
            spent += calculateSkillCost(0, d.skills[s.toLowerCase()] || 0);
        });
    }
    if (d.talents) d.talents.forEach(t => spent += safeParseInt(t.cost, 0));
    if (d.assets) d.assets.forEach(a => spent += safeParseInt(a.cost, 0));
    if (d.equipment) d.equipment.forEach(e => spent += safeParseInt(e.cost, 0));
    if (d.followers) d.followers.forEach(f => spent += followerCost(f.cap));
    spent += wizardPathCost(d);
    const armor = ARMOR_TYPES.find(a => a.id === (d.armorType || 'none'));
    if (armor) spent += armor.xpCost;
    const shield = SHIELD_TYPES.find(s => s.id === (d.shieldType || 'none'));
    if (shield) spent += shield.xpCost;
    const weapon = WEAPON_CLASSES.find(w => w.id === (d.weaponClass || 'light'));
    if (weapon) spent += weapon.xpCost;
    return spent;
}

/**
 * XP the chosen path adds: the talents it needs that are not already in the
 * talent list, and Psionics 1 for a Psion. (Symbols are assets, counted there.)
 */
function wizardPathCost(d) {
    const pathId = d.magicPath || 'none';
    if (pathId === 'none') return 0;
    return checkPath(d, pathId).missing
        .filter(m => m.type === 'talent' || m.type === 'anyTalent' || (m.type === 'skill' && m.key === 'psionics'))
        .reduce((sum, m) => sum + (m.cost || 0), 0);
}

/** Requirements a wizard choice cannot buy by itself: ratings set on earlier steps, a Patron, a Symbol. */
function pathBlockers(d) {
    const pathId = d.magicPath || 'none';
    if (pathId === 'none') return [];
    return checkPath(d, pathId).missing.filter(m =>
        m.type === 'attr' || m.type === 'anySkill' || m.type === 'patron' || m.type === 'symbol'
        || (m.type === 'skill' && m.key !== 'psionics'));
}

/** The live checklist under the path picker. */
function pathNoteHtml(d) {
    const pathId = d.magicPath || 'none';
    const path = MAGIC_PATHS.find(p => p.id === pathId);
    if (pathId === 'none') return escHtml(path?.note || '');
    const check = checkPath(d, pathId);
    const line = (m, ok) => {
        let note = '';
        if (!ok) {
            if (m.type === 'talent' || m.type === 'anyTalent' || (m.type === 'skill' && m.key === 'psionics')) note = i18nText('feature.characters.wizard.pathAdds', { value0: m.cost }, 'added with this path: {{value0}} XP');
            else if (m.type === 'attr' || m.type === 'skill' || m.type === 'anySkill') note = i18nText('feature.characters.wizard.pathRaise', null, 'go back and raise it');
            else if (m.type === 'patron') note = i18nText('feature.characters.wizard.pathPickPatron', null, 'choose a Patron');
            else if (m.type === 'symbol') note = i18nText('feature.characters.wizard.pathAddSymbol', null, 'add a Symbol below');
        }
        return `<li class="${ok ? 'is-met' : 'is-missing'}">${ok ? '✓' : '○'} ${escHtml(m.label)}${note ? ` — ${escHtml(note)}` : ''}</li>`;
    };
    return `<div>${escHtml(path?.note || '')}</div>
        <ul class="wz-path-reqs">${check.met.map(m => line(m, true)).join('')}${check.missing.map(m => line(m, false)).join('')}</ul>`;
}

function calculateStartingXp(d) {
    return computeStartingXp(d.bonds || [], d.complications || []);
}

// ─── State ─────────────────────────────────────────────────────────

const state = {
    step: 0,
    data: null,
    isOpen: false,
    modal: null,
    _listeners: [],
};

// ─── Modal CSS ──────────────────────────────────────────────────────

function injectModalStyles() {
    if (document.getElementById('wizard-modal-styles')) return;
    const style = document.createElement('style');
    style.id = 'wizard-modal-styles';
    style.textContent = `
        /* Inline editor screen — NOT a pop-up modal. Takes over the page in
           place of whatever was shown before (see openWizard/closeWizard). */
        #wizardModal {
            display: none;
        }
        #wizardModal.open { display: block; }
        @keyframes wizardFadeIn { from { opacity: 0; } to { opacity: 1; } }
        .wizard-content {
            background: var(--bg, #1e1e2e);
            color: var(--text, #e0e0e0);
            border-radius: 12px;
            max-width: 780px;
            width: 100%;
            margin: 0 auto;
            padding: 1.5rem;
            box-shadow: 0 20px 60px rgba(0,0,0,0.35);
            border: 1px solid var(--border, #333);
            animation: wizardFadeIn 0.25s ease;
        }
        .wizard-progress-step {
            flex: 1;
            min-width:0;
            padding:0.4rem;
            font-size:0.75rem;
            color:var(--text-inverse);
            text-align:center;
            background: var(--border, #444);
            border-radius: 2px;
            transition: background 0.3s;
        }
        .wizard-progress-step.active { background: var(--gold, #c9a84c); }
        .dynamic-row {
            display: flex;
            gap: 0.3rem;
            margin: 0.2rem 0;
            align-items: center;
            flex-wrap: wrap;
        }
        .dynamic-row input[type="text"] { flex: 1; min-width: 100px; }
        .dynamic-row input[type="number"] { width: 60px; }
        .wizard-remove-btn {
            padding: 0 0.4rem;
            background: transparent;
            border: none;
            color: var(--text2, #aaa);
            cursor: pointer;
            font-size: 1.2rem;
        }
        .wizard-remove-btn:hover { color: var(--red, #e74c3c); }
        .stat-item {
            background: var(--bg2, #2a2a2a);
            padding: 0.5rem;
            border-radius: 8px;
            text-align: center;
        }
        .field-hint { color: var(--text3, #888); font-size: 0.75rem; }
        .text-muted { color: var(--text2, #aaa); }
        .btn-sm { font-size: 0.8rem; padding: 0.2rem 0.6rem; }
        .btn-xs { font-size: 0.7rem; padding: 0.1rem 0.3rem; }
        .xp-budget-bar {
            padding: 0.5rem 0.8rem;
            border-radius: 6px;
            margin: 0.5rem 0;
            font-size: 0.85rem;
            border: 1px solid;
        }
        .xp-budget-ok {
            background: rgba(50,255,50,0.08);
            border-color: var(--green, #4caf50);
        }
        .xp-budget-over {
            background: rgba(255,50,50,0.1);
            border-color: var(--red, #e74c3c);
        }
        .info-box {
            background: var(--bg2, #2a2a2a);
            padding: 0.6rem 0.8rem;
            border-radius: 6px;
            border-inline-start: 3px solid var(--gold, #c9a84c);
            margin: 0.5rem 0;
            font-size: 0.8rem;
            color: var(--text2, #aaa);
        }
        .heritage-note {
            font-size: 0.75rem;
            color: var(--text3, #888);
            margin-top: 0.2rem;
            padding: 0.3rem 0.5rem;
            background: rgba(255,255,255,0.03);
            border-radius: 4px;
            border-inline-start: 2px solid var(--gold, #c9a84c);
        }
        .talent-catalog {
            max-height: 200px;
            overflow-y: auto;
            border: 1px solid var(--border, #444);
            border-radius: 6px;
            background: var(--bg2);
            margin-bottom: 0.5rem;
        }
        .talent-catalog-item {
            display: flex;
            align-items: center;
            padding: 0.3rem 0.5rem;
            font-size: 0.8rem;
            border-bottom: 1px solid var(--border);
        }
        .talent-catalog-item:last-child { border-bottom: none; }
        .talent-catalog-item .talent-info { flex: 1; }
        .talent-catalog-item .btn-xs { margin-inline-start: 0.3rem; }
        /* Cantor fields style */
        .cantor-fields {
            border-top: 1px solid var(--border, #444);
            margin-top: 0.5rem;
            padding-top: 0.4rem;
        }
        .cantor-fields h5 { margin: 0 0 0.2rem; font-size: 0.85rem; }
    `;
    document.head.appendChild(style);
}

// ─── Modal Creation ────────────────────────────────────────────────

function ensureModal() {
    let modal = document.getElementById('wizardModal');
    injectModalStyles();
    if (modal) {
        modal.setAttribute('aria-labelledby', 'wizard-title');
        modal.querySelector('.modal')?.classList.add('wizard-content');
        modal.querySelector('#wizard-nav')?.classList.add('wizard-navigation');
        if (!modal.querySelector('#wizard-progress')) {
            const progress = document.createElement('div');
            progress.id = 'wizard-progress';
            progress.style.cssText = 'display:flex;gap:0.5rem;margin-block-end:1rem;';
            progress.innerHTML = Array.from({length:5}, () => '<div class="wizard-progress-step"></div>').join('');
            modal.querySelector('#wizard-steps')?.before(progress);
        }
        return modal;
    }

    modal = document.createElement('div');
    modal.id = 'wizardModal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'false');
    modal.setAttribute('aria-labelledby', 'wizard-title');
    modal.style.display = 'none';

    modal.innerHTML = `
        <div class="wizard-content">
            <button id="wizardModalClose" class="btn btn-secondary editor-back" data-i18n="feature.characters.wizard.cancel">← Cancel</button>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;">
                <h3 id="wizard-title" style="margin:0;" data-i18n="feature.characters.wizard.characterWizard">Character Wizard</h3>
            </div>
            <div id="wizard-progress" style="display:flex;gap:0.5rem;margin-bottom:1.2rem;justify-content:center;">
                ${[1,2,3,4,5].map(() => `<div class="wizard-progress-step"></div>`).join('')}
            </div>
            <div id="wizard-steps"></div>
            <div class="wizard-navigation" style="display:flex;justify-content:space-between;margin-top:1.2rem;padding-top:0.8rem;border-top:1px solid var(--border, #444);">
                <button id="wizard-back" class="btn btn-secondary" data-i18n="feature.characters.wizard.back">← Back</button>
                <button id="wizard-next" class="btn btn-gold" data-i18n="feature.characters.wizard.next">Next →</button>
            </div>
        </div>
    `;

    const hostContainer = document.getElementById('app-content') || document.body;
    hostContainer.appendChild(modal);
    return modal;
}

// ─── Event Helpers ──────────────────────────────────────────────────

function clearListeners() {
    state._listeners.forEach(({ el, event, fn }) => el.removeEventListener(event, fn));
    state._listeners = [];
}

function addListener(el, event, fn) {
    if (!el) return;
    el.addEventListener(event, fn);
    state._listeners.push({ el, event, fn });
}

// ─── Public API ─────────────────────────────────────────────────────

export async function openWizard() {
    try {
        // Ensure patron data is loaded
        try {
            await loadPatronData();
            // FIX: force this file's own dropdown-option cache to rebuild
            patronOptionsCache = null;
            console.log('[Wizard] Patron data loaded');
        } catch (err) {
            console.warn('[Wizard] Failed to load patron data, using fallback:', err);
        }

        const modal = ensureModal();
        state.modal = modal;

        // ─── FIX: Added missing fields (strings, debtTimers, spellbook) ──
        state.data = {
            id: generateId(),
            name: '',
            heritage: 'human',
            heritageNote: HERITAGES.find(h => h.id === 'human')?.note || '',
            region: '',
            culturalAffinity: '',
            background: '',
            backgroundTags: '',
            backgroundContact: '',
            backgroundBoon: '',
            backgroundObligation: '',
            patron: '',
            magicPath: 'none',
            magicPathNote: MAGIC_PATHS.find(p => p.id === 'none')?.note || '',
            tier: 'I',
            tierName: 'Rookie',
            totalXp: 32,
            startingXp: 32,
            body: 1,
            wits: 1,
            spirit: 1,
            presence: 1,
            skills: defaultSkills(),
            talents: [],
            assets: [],
            equipment: [],
            bonds: [],
            complications: [],
            harm: 0,
            fatigue: 0,
            fatigueMax: 1,
            boons: 0,
            obligation: 0,
            obligationCapacity: 2,
            corruption: 0,
            corruptionMax: 1,
            corruptionTier: 0,
            boundSpirits: [],
            leashCapacity: 4,
            leash: 0,
            mentalStrain: 0,
            mentalStrainMax: 1,
            armorType: 'none',
            shieldType: 'none',
            weaponClass: 'light',
            armorConversion: 'Step 0: Take all Harm, then mark 1 Fatigue per damaging hit',
            vtt: true,
            symbols: [],
            symbolStates: {},
            rites: [],
            thiasos: '',
            codex: '',
            repertoire: [],
            hedgeGifts: [],
            shadow: 0,
            shame: 0,
            identityStrain: 0,
            promiseTimers: [],
            psionicArts: [],
            monasticTradition: '',
            breathState: 'entering',
            monkCorruptionTier: 0,
            knownTags: [],
            boundPatron: '',
            boundPatronBonus: 1,
            bloomCount: 0,
            resonantRites: [],
            learnedTalents: [],
            // ─── NEW: missing fields from editor's createNewCharacter ──
            strings: [],
            debtTimers: [],
            spellbook: [],
            _stepDataCollected: {},
        };
        state.step = 0;
        state.isOpen = true;

        // Hide whatever else is currently shown (e.g. the character list) —
        // the wizard takes over the view in place instead of floating above it.
        const hostContainer = document.getElementById('app-content') || document.body;
        state._hiddenSiblings = Array.from(hostContainer.children).filter(ch => ch !== modal).map(element => ({ element, display: element.style.display }));
        state._hiddenSiblings.forEach(({ element }) => { element.style.display = 'none'; });

        modal.classList.add('open');
        modal.style.display = 'block';
        window.scrollTo({ top: 0 });

        renderStep();
        attachEvents();
    } catch (err) {
        console.error('[Wizard] openWizard error:', err);
        showToast(i18nText("feature.characters.wizard.couldNotOpenTheCharacterWizardValue", { value0: err.message || err }, "Could not open the character wizard: {{value0}}"), 'error');
    }
}

export function closeWizard() {
    state.isOpen = false;
    clearListeners();
    const modal = state.modal || document.getElementById('wizardModal');
    if (modal) {
        modal.classList.remove('open');
        modal.style.display = 'none';
    }
    if (state._hiddenSiblings) {
        state._hiddenSiblings.forEach(({ element, display }) => { element.style.display = display; });
        state._hiddenSiblings = null;
    }
    state.data = null;
    state.step = 0;
}

export function wizardBack() {
    if (state.step > 0 && state.data) {
        collectStepData();
        state.step--;
        renderStep();
    }
}

export function wizardNext() {
    if (!state.data) {
        showToast(i18nText("feature.characters.wizard.wizardNotInitialized", null, "Wizard not initialized."), 'error');
        return;
    }
    if (!collectStepData()) return;
    if (state.step < 4) {
        state.step++;
        renderStep();
    } else {
        finishWizard();
    }
}

// ─── Data Collection ────────────────────────────────────────────────

function collectStepData() {
    const d = state.data;
    if (!d) return false;

    try {
        switch (state.step) {
            case 0: return collectIdentity(d);
            case 1: return collectAttributes(d);
            case 2: return collectSkills(d);
            case 3: return collectTalentsAndLoadout(d);
            default: return collectBondsAndFinish(d);
        }
    } catch (err) {
        console.error('[Wizard] collect error:', err);
        showToast(i18nText("feature.characters.wizard.errorCollectingDataTryAgain", null, "Error collecting data. Try again."), 'error');
        return false;
    }
}

function collectIdentity(d) {
    const nameInput = document.querySelector('#wz-name');
    const name = nameInput?.value.trim() || '';
    if (!name) {
        showToast(i18nText("feature.characters.wizard.characterNameIsRequired", null, "Character name is required."), 'error');
        if (nameInput) {
            nameInput.style.borderColor = 'var(--red)';
            nameInput.focus();
            setTimeout(() => nameInput.style.borderColor = '', 3000);
        }
        return false;
    }
    d.name = name;
    d.heritage = getVal('#wz-heritage') || 'human';
    const heritage = HERITAGES.find(h => h.id === d.heritage);
    d.heritageNote = heritage?.note || '';
    if (d.heritage === 'mixed') {
        d.heritageAffinity = { attr: getVal('#wz-mixed-aff-attr'), skill: getVal('#wz-mixed-aff-skill') };
        d.heritageLimit = getVal('#wz-mixed-limit');
        if (d.heritageLimit && d.heritageLimit === d.heritageAffinity.attr) {
            showToast(i18nText("feature.characters.wizard.aMixedHeritageTakesItsAffinityFrom", null, "A Mixed heritage takes its Affinity from one parent and its Limit from the other — pick a different Limit Attribute."), 'error');
            return false;
        }
    } else {
        delete d.heritageAffinity; delete d.heritageLimit;
    }
    d.region = getVal('#wz-region');
    d.culturalAffinity = getVal('#wz-cultural-affinity');
    d.background = getVal('#wz-background');
    d.backgroundTags = getVal('#wz-background-tags');
    d.backgroundContact = getVal('#wz-background-contact');
    d.backgroundBoon = getVal('#wz-background-boon');
    d.backgroundObligation = getVal('#wz-background-obligation');
    d._stepDataCollected[0] = true;
    return true;
}

function collectAttributes(d) {
    d.body = clamp(getNum('#wz-body'), 1, 5);
    d.wits = clamp(getNum('#wz-wits'), 1, 5);
    d.spirit = clamp(getNum('#wz-spirit'), 1, 5);
    d.presence = clamp(getNum('#wz-presence'), 1, 5);
    d.fatigueMax = d.body;
    d.obligationCapacity = d.spirit + d.presence;
    d.corruptionMax = d.spirit;
    d.mentalStrainMax = d.spirit;
    d._stepDataCollected[1] = true;
    return true;
}

function collectSkills(d) {
    if (!d.skills) d.skills = defaultSkills();
    ALL_SKILLS.forEach(s => {
        const key = s.toLowerCase();
        const val = getNum(`#wz-sk-${key}`);
        d.skills[key] = clamp(val, 0, 5);
    });
    // Player's Guide, Attribute Limits: no Skill above its Attribute.
    const over = skillCapViolations(d);
    if (over.length) {
        showToast(i18nText("feature.characters.wizard.aSkillCanTBeRatedAbove", { value0: over.map(v => `${capWord(v.skill)} ${v.skillValue} > ${capWord(v.attr)} ${v.attrValue}`).join(', ') }, "A Skill can't be rated above its Attribute: {{value0}}. Lower the Skill or raise the Attribute."), 'error');
        return false;
    }
    d._stepDataCollected[2] = true;
    return true;
}

function collectTalentsAndLoadout(d) {
    d.talents = readTalentListFromDOM();
    d.assets = readDynamicList('wz-asset');
    d.equipment = readDynamicList('wz-equip');
    d.magicPath = getVal('#wz-magic-path') || 'none';
    const path = MAGIC_PATHS.find(p => p.id === d.magicPath);
    d.magicPathNote = path?.note || '';
    d.patron = getVal('#wz-patron');
    
    d.thiasos = getVal('#wz-thiasos').trim();
    d.codex = getVal('#wz-codex').trim();
    
    if (d.magicPath === 'runekeeper' && !d.patron) {
        const derived = derivePatronFromRunekeeperItems({ 
            thiasos: d.thiasos, 
            codex: d.codex 
        });
        if (derived) {
            d.patron = derived;
            const patronSelect = document.querySelector('#wz-patron');
            if (patronSelect) patronSelect.value = derived;
            showToast(i18nText("feature.characters.wizard.patronAutoSetToValueFromThiasos", { value0: derived }, "🔮 Patron auto-set to {{value0}} from Thiasos/Codex."), 'info');
        } else if (d.thiasos || d.codex) {
            showToast(i18nText("feature.characters.wizard.thiasosCodexSelectedButPatronCouldNot", null, "⚠️ Thiasos/Codex selected but patron could not be auto-detected. Please select a patron."), 'warning');
        }
    }
    
    d.boundPatron = getVal('#wz-bound-patron');
    d.boundPatronBonus = clamp(getNum('#wz-bound-patron-bonus'), 0, 3);
    d.bloomCount = Math.max(0, getNum('#wz-bloom-count'));
    const resonantRitesRaw = getVal('#wz-resonant-rites');
    d.resonantRites = resonantRitesRaw 
        ? resonantRitesRaw.split(',').map(s => s.trim()).filter(Boolean)
        : [];
    
    d.armorType = getVal('#wz-armor-type') || 'none';
    d.shieldType = getVal('#wz-shield-type') || 'none';
    d.weaponClass = getVal('#wz-weapon-class') || 'light';
    if (shieldConflict(d)) {
        showToast(i18nText("feature.characters.wizard.aShieldIsCarriedOffHandWith", null, "A shield is carried off-hand with a Light or Medium weapon. Choose another weapon, or no shield."), 'error');
        return false;
    }
    if ((d.heritage === 'aelaerem' || d.heritage === 'aelinnel') && d.armorType === 'heavy') {
        showToast(i18nText("feature.characters.wizard.smallFolkCannotUseHeavyArmor", null, "Small Folk cannot use Heavy Armor."), 'error');
        return false;
    }
    d.followers = readFollowerList();
    const armor = ARMOR_TYPES.find(a => a.id === d.armorType);
    d.armorConversion = armor?.conversion || '';

    // Read Invoker symbols from the DOM (rows added via the "Add Symbol" button).
    d.symbols = readSymbolListFromDOM();

    // A path is taken with what it needs (SRD "Six Paths at a Glance").
    const blockers = pathBlockers(d);
    if (blockers.length) {
        const label = MAGIC_PATHS.find(p => p.id === d.magicPath)?.label || d.magicPath;
        showToast(i18nText('feature.characters.wizard.pathNeeds', { value0: label, value1: blockers.map(b => b.label).join(', ') }, '{{value0}} needs {{value1}}. Raise them on the earlier steps, choose a Patron or Symbol, or pick another path.'), 'error');
        return false;
    }

    d._stepDataCollected[3] = true;
    return true;
}

// Read symbol rows from the DOM (populated by the manual "Add Symbol" flow —
// see the #wz-add-symbol-btn handler and .wz-symbol-row markup below).
function readSymbolListFromDOM() {
    const items = [];
    document.querySelectorAll('.wz-symbol-row').forEach(row => {
        const patronSpan = row.querySelector('.wz-symbol-id');
        const patronId = patronSpan ? patronSpan.textContent.trim() : '';
        if (patronId) items.push(patronId);
    });
    return items;
}

function collectBondsAndFinish(d) {
    d.bonds = readBondList();
    d.complications = readCompList();
    d._stepDataCollected[4] = true;
    
    d.startingXp = calculateStartingXp(d);
    
    const spent = calculateTotalXpSpent(d);
    
    if (spent > d.startingXp) {
        const over = spent - d.startingXp;
        showToast(i18nText("feature.characters.wizard.characterIsValueXPOverBudgetValue", { value0: over, value1: spent, value2: d.startingXp }, "Character is {{value0}} XP over budget ({{value1}} spent, {{value2}} available). You can still save — GM may allow."), 'warning');
    }
    
    return true;
}

// ─── Helpers ────────────────────────────────────────────────────────

function getVal(selector) {
    const el = document.querySelector(selector);
    return el ? el.value : '';
}
function getNum(selector) {
    const el = document.querySelector(selector);
    return el ? safeParseInt(el.value, 0) : 0;
}

function readDynamicList(prefix) {
    const items = [];
    document.querySelectorAll(`.${prefix}-row`).forEach(row => {
        const nameInput = row.querySelector(`.${prefix}-name`) || row.querySelector('input[type="text"]');
        const costInput = row.querySelector(`.${prefix}-cost`) || row.querySelector('input[type="number"]');
        const name = nameInput?.value.trim() || '';
        const cost = costInput ? safeParseInt(costInput.value, 0) : 0;
        if (name) items.push({ name, cost });
    });
    return items;
}

function readTalentListFromDOM() {
    const items = [];
    document.querySelectorAll('.wz-talent-row').forEach(row => {
        const nameEl = row.querySelector('.wz-talent-name');
        const costEl = row.querySelector('.wz-talent-cost');
        const name = nameEl ? (nameEl.tagName === 'INPUT' ? nameEl.value.trim() : nameEl.textContent.trim()) : '';
        const cost = costEl ? safeParseInt(costEl.value || costEl.textContent, 0) : 0;
        if (name) items.push(collectTalentRecord(state.data?.talents || [], name, cost));
    });
    return items;
}

function readBondList() {
    const items = [];
    let count = 0;
    document.querySelectorAll('.wz-bond-row').forEach(row => {
        const name = row.querySelector('.wz-bond-name')?.value.trim() || '';
        if (!name) return;
        const startChecked = row.querySelector('.wz-bond-start')?.checked || false;
        const givesXp = startChecked && count < 2;
        if (givesXp) count++;
        items.push({
            name,
            desc: row.querySelector('.wz-bond-desc')?.value.trim() || '',
            start: givesXp,
        });
    });
    return items;
}

function readCompList() {
    const items = [];
    let count = 0;
    document.querySelectorAll('.wz-comp-row').forEach(row => {
        const name = row.querySelector('.wz-comp-name')?.value.trim() || '';
        if (!name) return;
        const startChecked = row.querySelector('.wz-comp-start')?.checked || false;
        const givesXp = startChecked && count < 2;
        if (givesXp) count++;
        items.push({
            name,
            desc: row.querySelector('.wz-comp-desc')?.value.trim() || '',
            start: givesXp,
        });
    });
    return items;
}

// ─── Finish ────────────────────────────────────────────────────────

function finishWizard() {
    const d = state.data;
    if (!d) {
        showToast(i18nText("feature.characters.wizard.noCharacterDataToSave", null, "No character data to save."), 'error');
        return;
    }
    if (!d.name || !d.name.trim()) {
        showToast(i18nText("feature.characters.wizard.characterNameIsRequired", null, "Character name is required."), 'error');
        state.step = 0;
        renderStep();
        return;
    }

    d.startingXp = calculateStartingXp(d);
    d.totalXp = d.startingXp;
    
    const tierInfo = getTierFromXp(d.totalXp);
    d.tier = tierInfo.tier;
    d.tierName = tierInfo.name;

    d.fatigueMax = d.body;
    d.obligationCapacity = d.spirit + d.presence;
    d.corruptionMax = d.spirit;
    d.mentalStrainMax = Math.max(2, d.spirit);
    // Each unresolved starting Complication: the GM banks +1 SB at the start of every scene.
    d.complicationSbPerScene = startingHooks(d.bonds || [], d.complications || []).complications;
    
    d.xpSpent = calculateTotalXpSpent(d);

    // The path's talents go on the sheet as real talents with their XP cost
    // (already counted in xpSpent through wizardPathCost), so the editor and
    // Spellcraft see them, and Psions get Psionics 1.
    if (d.magicPath && d.magicPath !== 'none') {
        const plan = planPath(d, d.magicPath, { patron: d.patron });
        d.talents = plan.updates.talents;
        d.learnedTalents = plan.updates.learnedTalents;
        d.skills = plan.updates.skills;
        if (plan.updates.psionics !== undefined) d.psionics = plan.updates.psionics;
    }

    const pushCheck = document.getElementById('wz-push-vtt');
    if (pushCheck) d.vtt = pushCheck.checked;

    if (d.xpSpent > d.startingXp) {
        const proceed = confirm(
            i18nText("feature.characters.wizard.thisCharacterIsValueXPOverBudget", { value0: d.xpSpent - d.startingXp, value1: d.xpSpent, value2: d.startingXp }, "This character is {{value0}} XP over budget.\nSpent: {{value1}} XP | Available: {{value2}} XP\n\nSave anyway? (GM may allow overspend.)")
        );
        if (!proceed) return;
    }

    try {
        addCharacter(d);
        showToast(i18nText("feature.characters.wizard.valueCreatedTierValueValueValueXP", { value0: d.name, value1: d.tier, value2: d.tierName, value3: d.totalXp }, "✨ \"{{value0}}\" created! Tier {{value1}} ({{value2}}), {{value3}} XP."), 'success');
        closeWizard();

        import('./index.js')
            .then(mod => { if (mod.renderCharList) mod.renderCharList(); })
            .catch(() => {});

        if (d.vtt) {
            const vttBtn = document.querySelector('.sidebar-nav button[data-tab="vtt"]');
            if (vttBtn) setTimeout(() => vttBtn.click(), 300);
        }
    } catch (err) {
        console.error('[Wizard] Save error:', err);
        showToast(i18nText("feature.characters.wizard.errorSavingCharacterPleaseTryAgain", null, "Error saving character. Please try again."), 'error');
    }
}

// ─── Rendering ──────────────────────────────────────────────────────

function renderStep() {
    const d = state.data;
    if (!d) return;

    const stepsEl = document.getElementById('wizard-steps');
    const nextBtn = document.getElementById('wizard-next');
    const backBtn = document.getElementById('wizard-back');
    const titleEl = document.getElementById('wizard-title');

    if (!stepsEl || !nextBtn || !backBtn) return;

    const stepNames = ['Identity', 'Attributes', 'Skills', 'Talents & Loadout', 'Bonds & Summary'];
    titleEl.textContent = i18nText("feature.characters.wizard.characterWizardStepValueValue", { value0: state.step + 1, value1: stepNames[state.step] }, "Character Wizard — Step {{value0}}: {{value1}}");
    titleEl.removeAttribute('data-i18n');
    nextBtn.removeAttribute('data-i18n');
    backBtn.style.display = state.step === 0 ? 'none' : 'inline-block';
    nextBtn.textContent = state.step === 4 ? '✨ Finish' : 'Next →';

    document.querySelectorAll('.wizard-progress-step').forEach((el, idx) => {
        el.style.background = idx <= state.step ? 'var(--gold)' : 'var(--border)';
        el.style.color = idx <= state.step ? 'var(--text-inverse)' : 'var(--text)';
        el.textContent = i18nText("feature.characters.wizard.valueValue", { value0: idx + 1, value1: stepNames[idx] }, "{{value0}}. {{value1}}");
        el.setAttribute('aria-current', idx === state.step ? 'step' : 'false');
    });

    let html = '';
    try {
        switch (state.step) {
            case 0: html = renderStep0Identity(d); break;
            case 1: html = renderStep1Attributes(d); break;
            case 2: html = renderStep2Skills(d); break;
            case 3: html = renderStep3TalentsAndLoadout(d); break;
            case 4: html = renderStep4BondsAndSummary(d); break;
            default: html = '<p>Unknown step</p>';
        }
    } catch (err) {
        console.error('[Wizard] Render error:', err);
        html = '<p class="error">Error rendering step. Please refresh.</p>';
    }
    stepsEl.innerHTML = html;
    stepsEl.querySelectorAll('div[style]').forEach(el => {
        if (el.style.gridTemplateColumns) el.classList.add('wizard-field-grid');
    });
    stepsEl.querySelectorAll('label:not([for])').forEach(label => {
        const control = label.parentElement.querySelector('input[id], select[id], textarea[id]');
        if (control) label.htmlFor = control.id;
    });

    if (state.step === 1) attachAttributeListeners();
    if (state.step === 2) attachSkillListeners();
    if (state.step === 3) renderTalentCatalog();

    if (state.step === 4) updateSummaryDisplay();

    const firstInput = stepsEl.querySelector('input, select, textarea');
    if (firstInput) setTimeout(() => firstInput.focus(), 100);
}

// ─── XP Budget Display ─────────────────────────────────────────────

function renderXpBudget(d) {
    const spent = calculateTotalXpSpent(d);
    const starting = calculateStartingXp(d);
    const remaining = starting - spent;
    const isOver = remaining < 0;
    
    return `
        <div class="xp-budget-bar ${isOver ? 'xp-budget-over' : 'xp-budget-ok'}">
            <strong>XP Budget:</strong> ${starting} available − ${spent} spent = 
            <span style="color:${isOver ? 'var(--red)' : 'var(--green)'};font-weight:bold;">
                ${remaining > 0 ? remaining + ' remaining' : remaining === 0 ? 'exactly spent' : Math.abs(remaining) + ' OVER!'}
            </span>
        </div>
    `;
}

// ─── Step Renderers ────────────────────────────────────────────────

const ATTR_KEYS = ['body', 'wits', 'spirit', 'presence'];
const capWord = s => s[0].toUpperCase() + s.slice(1);
function mixedHeritageHtml(d) {
    const opt = (list, sel) => ['<option value="">—</option>', ...list.map(v => `<option value="${v}" ${v === sel ? 'selected' : ''}>${capWord(v)}</option>`)].join('');
    return `<div id="wz-mixed-heritage" class="wizard-field-grid" ${d.heritage === 'mixed' ? '' : 'hidden'} style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:0.4rem;margin-top:0.4rem;">
        <label>Affinity Attribute<select id="wz-mixed-aff-attr">${opt(ATTR_KEYS, d.heritageAffinity?.attr)}</select></label>
        <label>Affinity Skill<select id="wz-mixed-aff-skill">${opt(ALL_SKILLS.map(s => s.toLowerCase()), d.heritageAffinity?.skill)}</select></label>
        <label>Limit Attribute<select id="wz-mixed-limit">${opt(ATTR_KEYS, d.heritageLimit)}</select></label>
        <span class="field-hint" style="grid-column:1/-1;" data-i18n="feature.characters.wizard.takeOneParentSAffinityAndThe">Take one parent's Affinity and the other parent's Limit.</span>
    </div>`;
}

function renderStep0Identity(d) {
    const heritageOptions = HERITAGES.map(h => 
        `<option value="${h.id}" ${d.heritage === h.id ? 'selected' : ''}>${escHtml(h.label)}</option>`
    ).join('');
    
    const regionOptions = REGIONS.map(r => 
        `<option value="${r}" ${d.region === r ? 'selected' : ''}>${r || 'Select region…'}</option>`
    ).join('');
    
    const heritage = HERITAGES.find(h => h.id === d.heritage);
    
    return `
        <div>
            <h3 style="margin-top:0;" data-i18n="feature.characters.wizard.step1IdentityConcept">🪪 Step 1 — Identity & Concept</h3>
            <div class="info-box">
                Write one sentence describing your character's origin, profession, and one defining trait.
                Choose your ancestry. Heritage never adds or removes dice: its <strong>Affinity</strong> improves your Position one step on rolls using the Attribute or Skill it names, and its <strong>Limit</strong> worsens it on rolls using one Attribute.
            </div>
            
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.8rem;margin-top:0.5rem;">
                <div>
                    <label>Name <span style="color:var(--red);">*</span></label>
                    <input id="wz-name" value="${escHtml(d.name)}" placeholder="Enter character name..." autofocus />
                    <span class="field-hint" data-i18n="feature.characters.wizard.required">Required</span>
                </div>
                <div>
                    <label data-i18n="feature.characters.wizard.heritageAncestry">Heritage / Ancestry</label>
                    <select id="wz-heritage">${heritageOptions}</select>
                    <div class="heritage-note" id="wz-heritage-note">
                        <strong>Position:</strong> ${escHtml(heritage?.adj || 'None')}<br>
                        ${escHtml(heritage?.note || '')}
                    </div>
                    ${mixedHeritageHtml(d)}
                </div>
                <div>
                    <label data-i18n="feature.characters.wizard.regionOfOrigin">Region of Origin</label>
                    <select id="wz-region">${regionOptions}</select>
                    <span class="field-hint" data-i18n="feature.characters.wizard.grantsAOncePerSessionCulturalBenefit">Grants a once-per-session cultural benefit</span>
                </div>
                <div>
                    <label data-i18n="feature.characters.wizard.culturalAffinity">Cultural Affinity</label>
                    <input id="wz-cultural-affinity" value="${escHtml(d.culturalAffinity || '')}" placeholder="Specific cultural trait or benefit" />
                </div>
            </div>
            
            <h4 style="margin:0.8rem 0 0.3rem;" data-i18n="feature.characters.wizard.background">Background</h4>
            <div class="info-box" style="font-size:0.75rem;">
                Backgrounds provide: 2 Access Tags, 1 Signature Contact (+1d assist once/scene), 
                1 Background Boon (+1d or DV−1 once/session), 1 Obligation Timer [4] (starting complication).
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;">
                <div>
                    <label data-i18n="feature.characters.wizard.backgroundName">Background Name</label>
                    <input id="wz-background" value="${escHtml(d.background || '')}" placeholder="e.g., Marcher Veteran, Merchant Factor" />
                </div>
                <div>
                    <label data-i18n="feature.characters.wizard.backgroundTags">Background Tags</label>
                    <input id="wz-background-tags" value="${escHtml(d.backgroundTags || '')}" placeholder="e.g., Veteran-of-the-Marches, Muster Papers" />
                </div>
                <div>
                    <label data-i18n="feature.characters.wizard.signatureContact">Signature Contact</label>
                    <input id="wz-background-contact" value="${escHtml(d.backgroundContact || '')}" placeholder="Named NPC (Cap 1, +1d assist)" />
                </div>
                <div>
                    <label data-i18n="feature.characters.wizard.backgroundBoon">Background Boon</label>
                    <input id="wz-background-boon" value="${escHtml(d.backgroundBoon || '')}" placeholder="Once/session: +1d or DV−1" />
                </div>
                <div style="grid-column:1/-1;">
                    <label data-i18n="feature.characters.wizard.obligationTimer4Seed">Obligation Timer [4] Seed</label>
                    <input id="wz-background-obligation" value="${escHtml(d.backgroundObligation || '')}" placeholder="Starting complication: what debt follows you?" />
                </div>
            </div>
        </div>
    `;
}

function renderStep1Attributes(d) {
    const attrs = [
        { id: 'body', name: 'Body', desc: 'Strength, endurance, physical resilience', skills: 'Melee, Athletics, Endurance' },
        { id: 'wits', name: 'Wits', desc: 'Perception, speed, quick thinking', skills: 'Ranged, Stealth, Craft, Insight, Lore, Arcana' },
        { id: 'spirit', name: 'Spirit', desc: 'Willpower, focus, magical aptitude', skills: 'Rites (Lore), composure (Endurance), magic' },
        { id: 'presence', name: 'Presence', desc: 'Charisma, social influence, force of personality', skills: 'Sway, Deception, Performance' }
    ];
    
    const xpBudget = renderXpBudget(d);
    
    return `
        <div>
            <h3 style="margin-top:0;" data-i18n="feature.characters.wizard.step2Attributes15">⚡ Step 2 — Attributes (1–5)</h3>
            <div class="info-box">
                <strong>Cost:</strong> Each step costs new rating × 3 XP. Base is 1 each.
                <br>1→2 = 6 XP | 2→3 = 9 XP | 3→4 = 12 XP | 4→5 = 15 XP
                <br><strong>Recommended:</strong> Primary attribute at 3 (15 XP), secondary at 2 (6 XP each).
            </div>
            ${xpBudget}
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:0.6rem;margin-top:0.5rem;">
                ${attrs.map(attr => {
                    const val = d[attr.id] ?? 1;
                    const cost = calculateAttributeCost(1, val);
                    return `
                        <div class="stat-item" style="text-align: start;">
                            <label style="font-weight:600;font-size:0.9rem;">${attr.name}</label>
                            <input type="number" id="wz-${attr.id}" value="${val}" min="1" max="5" 
                                style="width:100%;text-align:center;font-size:1.2rem;" 
                                data-attr="${attr.id}" />
                            <div style="font-size:0.7rem;color:var(--text3);margin-top:0.2rem;">
                                ${attr.desc}
                            </div>
                            <div style="font-size:0.7rem;color:var(--gold);margin-top:0.2rem;" id="wz-${attr.id}-cost">
                                ${val > 1 ? `${cost} XP spent` : 'Base (free)'}
                            </div>
                            <div style="font-size:0.65rem;color:var(--text3);">
                                Skills: ${attr.skills}
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
            <div class="info-box" style="margin-top:0.5rem;">
                <strong>Derived Stats:</strong>
                Fatigue Track = Body (${d.body || 1}) |
                Obligation Capacity = Spirit + Presence (${(d.spirit || 1) + (d.presence || 1)}) |
                Corruption Timer = Spirit (${d.spirit || 1})
            </div>
        </div>
    `;
}

function renderStep2Skills(d) {
    const xpBudget = renderXpBudget(d);
    
    const skillsHtml = ALL_SKILLS.map(s => {
        const key = s.toLowerCase();
        const val = d.skills?.[key] ?? 0;
        const attrId = SKILL_ATTRIBUTES[key] || 'wits';
        const attrName = attrId.charAt(0).toUpperCase() + attrId.slice(1);
        const attrVal = d[attrId] || 1;
        const cost = calculateSkillCost(0, val);
        const capped = val > attrVal;
        
        return `
            <div style="display:flex;align-items:center;gap:0.3rem;background:var(--bg2);padding:0.2rem 0.4rem;border-radius:4px;${capped ? 'border:1px solid var(--red);' : ''}">
                <div style="flex:1;">
                    <label style="font-size:0.85rem;font-weight:500;">${escHtml(s)}</label>
                    <div style="font-size:0.65rem;color:var(--text3);">${attrName}</div>
                </div>
                <input type="number" id="wz-sk-${key}" value="${val}" min="0" max="5" 
                    style="width:60px;text-align:center;" data-skill="${key}" data-attr="${attrId}" />
                <div style="font-size:0.65rem;color:var(--gold);width:50px;text-align: end;" id="wz-sk-${key}-cost">
                    ${val > 0 ? `${cost}XP` : '—'}
                </div>
            </div>
        `;
    }).join('');
    
    return `
        <div>
            <h3 style="margin-top:0;" data-i18n="feature.characters.wizard.step3Skills05">📚 Step 3 — Skills (0–5)</h3>
            <div class="info-box">
                <strong>Cost:</strong> Each step costs new level × 2 XP. Base is 0.
                <br>0→1 = 2 XP | 1→2 = 4 XP | 2→3 = 6 XP | 3→4 = 8 XP | 4→5 = 10 XP
                <br><strong>Cap:</strong> Skill rating cannot exceed its primary Attribute.
                <br><strong>Recommended:</strong> Key skills at 2–3, others at 0–1. Spend 8–12 XP on skills.
            </div>
            ${xpBudget}
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:0.4rem;margin-top:0.3rem;">
                ${skillsHtml}
            </div>
            <div style="font-size:0.75rem;color:var(--text3);margin-top:0.5rem;">
                ⚠ Red border = skill exceeds its Attribute cap (GM may allow). 
                Dice Pool = Attribute + Skill. Recommended: keep key skills at 2–3 for 5-die pools.
            </div>
        </div>
    `;
}

// ─── Talent Catalog Helpers ──────────────────────────────────────

function getAvailableTalentsForTier(d) {
    const appState = getState();
    const localTalents = appState.talents || [];
    const wikiEntries = appState.wikiEntries || [];
    const wikiTalents = wikiEntries.filter(e => e.tags && Array.isArray(e.tags) && e.tags.includes('talent'));

    const allTalents = [
        ...localTalents.map(t => ({ ...t, source: 'local' })),
        ...wikiTalents.map(t => ({ ...t, name: t.title, description: t.body || t.description, source: 'wiki' }))
    ];

    const spent = calculateTotalXpSpent(d);
    const tier = getTierFromXp(spent).tier;

    let allowedTiers = [];
    if (tier === 'I') allowedTiers = ['minor'];
    else if (tier === 'II') allowedTiers = ['minor', 'major'];
    else allowedTiers = ['minor', 'major', 'prestige', 'epic'];

    return allTalents.filter(t => {
        const cost = safeParseInt(t.cost, 0);
        for (const tierObj of TALENT_TIERS) {
            if (cost >= tierObj.min && cost <= tierObj.max && allowedTiers.includes(tierObj.id))
                return true;
        }
        return false;
    });
}

/**
 * Same "smart" ranking used by the character editor's talent catalog (see
 * features/characters/editor.js's rankTalentsForDisplay) — pin talents tagged
 * 'starter' to the top while the character has taken none yet (exactly the
 * new-character wizard's situation most of the time), and sort what's left
 * by what's actually affordable with the remaining starting XP budget before
 * cost/name. Kept as a separate copy rather than a shared import since the
 * wizard's talent data shape (name/cost pairs, no character record yet) and
 * XP model (fixed starting pool vs. later downtime XP) differ enough that a
 * shared helper would need its own branching anyway.
 */
function rankTalentsForDisplay(talents, { remainingXp, showStarterPicks }) {
    return talents
        .map(t => {
            const cost = safeParseInt(t.cost, 0);
            const isStarter = Array.isArray(t.tags) && t.tags.includes('starter');
            return {
                ...t,
                _recommended: showStarterPicks && isStarter,
                _affordable: remainingXp == null || cost <= remainingXp
            };
        })
        .sort((a, b) => {
            if (a._recommended !== b._recommended) return a._recommended ? -1 : 1;
            if (a._affordable !== b._affordable) return a._affordable ? -1 : 1;
            const costDiff = safeParseInt(a.cost, 0) - safeParseInt(b.cost, 0);
            if (costDiff !== 0) return costDiff;
            return (a.name || '').localeCompare(b.name || '');
        });
}

function renderTalentCatalog() {
    const catalogContainer = document.getElementById('wz-talent-catalog');
    if (!catalogContainer || !state.data) return;

    const d = state.data;
    const tierAvailable = getAvailableTalentsForTier(d);
    if (tierAvailable.length === 0) {
        catalogContainer.innerHTML = '<div class="text-muted" style="padding:0.5rem;">No talents available for your current tier.</div>';
        return;
    }

    const spent = calculateTotalXpSpent(d);
    const remainingXp = (safeParseInt(d.totalXp, 32)) - spent;
    const showStarterPicks = !(d.talents && d.talents.length);
    const query = document.getElementById('wz-talent-search')?.value || '';
    const available = rankTalentsForDisplay(tierAvailable, { remainingXp, showStarterPicks }).filter(t => matchesCatalogQuery(t, query));
    if (!available.length) {
        catalogContainer.innerHTML = '<p class="text-muted">No matching talents. Try another name, effect, or prerequisite.</p>';
        return;
    }

    let printedRecommendedHeader = false;
    catalogContainer.innerHTML = available.map(t => {
        const cost = safeParseInt(t.cost, 0);
        const tierObj = TALENT_TIERS.find(ti => cost >= ti.min && cost <= ti.max);
        const tierLabel = tierObj ? tierObj.label : '?';
        let header = '';
        if (t._recommended && !printedRecommendedHeader) {
            header = `<div style="padding:0.25rem 0.5rem 0.1rem;font-size:0.65rem;font-weight:600;color:var(--gold);text-transform:uppercase;letter-spacing:0.03em;">⭐ Recommended starting talents</div>`;
            printedRecommendedHeader = true;
        } else if (!t._recommended && printedRecommendedHeader) {
            header = `<div style="padding:0.35rem 0.5rem 0.1rem;font-size:0.65rem;font-weight:600;color:var(--text3);text-transform:uppercase;letter-spacing:0.03em;border-top:1px solid var(--border);">All talents</div>`;
            printedRecommendedHeader = false;
        }
        return `
            ${header}
            <div class="talent-catalog-item" style="${t._affordable ? '' : 'opacity:0.55;'}">
                <div class="talent-info">
                    ${t._recommended ? '<span title="Common starting talent" style="margin-inline-end:0.2rem;">⭐</span>' : ''}
                    <span style="font-weight:500;">${escHtml(t.name)}</span>
                    <span style="color:var(--gold); margin-inline-start:0.3rem;">${cost} XP</span>
                    <span style="color:var(--text3); font-size:0.75rem; margin-inline-start:0.3rem;">(${tierLabel})</span>
                    ${!t._affordable ? `<span style="color:var(--text3); font-size:0.7rem; margin-inline-start:0.3rem;">— need ${cost - remainingXp} more XP</span>` : ''}
                    ${t.description ? `<div style="color:var(--text2); font-size:0.7rem;">${escHtml(t.description)}</div>` : ''}
                    ${t.prerequisites ? `<div style="color:var(--text3); font-size:0.65rem;">Requires: ${escHtml(t.prerequisites)}</div>` : ''}
                </div>
                <button class="btn btn-xs btn-primary catalog-add-btn" data-name="${escHtml(t.name)}" data-cost="${cost}" ${t._affordable ? '' : 'title="Not enough remaining starting XP — you can still add it and adjust elsewhere"'}>Add</button>
            </div>
        `;
    }).join('');

    // The wizard's delegated handler owns Add clicks, including after search.
}
export function addTalentFromCatalog(name, cost) {
    const listEl = document.getElementById('wz-talent-list');
    if (!listEl || !state.data) return;
    if ((state.data.talents || []).filter(t => t.name === name).length >= (name === 'Dual Pactwright' ? Math.max(0, Number(state.data.spirit || 1) - 1) : 1)) {
        showToast(i18nText("feature.characters.wizard.thisTalentIsAlreadySelected", null, "This talent is already selected."), 'info');
        return;
    }
    const talent = getAvailableTalentsForTier(state.data).find(t => t.name === name && Number(t.cost) === cost);

    const row = document.createElement('div');
    row.className = 'dynamic-row wz-talent-row';
    row.innerHTML = `
        <span class="wz-talent-name" style="flex:2; padding:0.2rem;">${escHtml(name)}</span>
        <span class="wz-talent-cost" style="width:60px; text-align:center;">${cost}</span>
        <button class="wizard-remove-btn">✕</button>
    `;
    listEl.appendChild(row);

    if (state.data.talents) {
        state.data.talents.push({ ...talent, name, cost });
    }
    updateXpBudgetFromDOM();
    if (state.step === 4) setTimeout(updateSummaryDisplay, 50);
}

export function addCustomTalentRow() {
    const listEl = document.getElementById('wz-talent-list');
    if (!listEl) return;

    const row = document.createElement('div');
    row.className = 'dynamic-row wz-talent-row';
    row.innerHTML = `
        <input type="text" class="wz-talent-name" placeholder="Talent name" style="flex:2;" / data-i18n-attr="placeholder:feature.characters.wizard.talentName">
        <input type="number" class="wz-talent-cost" placeholder="XP" value="0" min="0" style="width:60px;" / data-i18n-attr="placeholder:feature.characters.wizard.xp">
        <button class="wizard-remove-btn">✕</button>
    `;
    listEl.appendChild(row);
    const nameInput = row.querySelector('input[type="text"]');
    if (nameInput) setTimeout(() => nameInput.focus(), 50);
}

// ─── Step 3 Renderer ──────────────────────────────────────────────

function renderStep3TalentsAndLoadout(d) {
    const xpBudget = renderXpBudget(d);
    
    const magicPathOptions = MAGIC_PATHS.map(p => 
        `<option value="${p.id}" ${d.magicPath === p.id ? 'selected' : ''}>${escHtml(p.label)}</option>`
    ).join('');
    
    const patronOptions = buildPatronOptionsHTML(d.patron || '');
    const boundPatronOptions = buildPatronOptionsHTML(d.boundPatron || '');
    
    const armorOptions = ARMOR_TYPES.map(a => 
        `<option value="${a.id}" ${d.armorType === a.id ? 'selected' : ''}>${escHtml(a.label)}</option>`
    ).join('');
    
    const shieldOptions = SHIELD_TYPES.map(s => 
        `<option value="${s.id}" ${d.shieldType === s.id ? 'selected' : ''}>${escHtml(s.label)}</option>`
    ).join('');
    
    const weaponOptions = WEAPON_CLASSES.map(w => 
        `<option value="${w.id}" ${d.weaponClass === w.id ? 'selected' : ''}>${escHtml(w.label)}</option>`
    ).join('');
    
    const path = MAGIC_PATHS.find(p => p.id === d.magicPath);
    const weapon = WEAPON_CLASSES.find(w => w.id === d.weaponClass);
    
    const talentRows = (d.talents || []).map((t, i) => `
        <div class="dynamic-row wz-talent-row">
            <span class="wz-talent-name" style="flex:2; padding:0.2rem;">${escHtml(t.name)}</span>
            <span class="wz-talent-cost" style="width:60px; text-align:center;">${t.cost}</span>
            <button class="wizard-remove-btn">✕</button>
        </div>
    `).join('');
    
    const assetRows = (d.assets || []).map((a, i) => dynamicRowHtml('wz-asset', i, a.name, a.cost)).join('');
    const equipRows = (d.equipment || []).map((e, i) => dynamicRowHtml('wz-equip', i, e.name, e.cost)).join('');
    
    const thiasos = d.thiasos || '';
    const codex = d.codex || '';
    const isRunekeeper = d.magicPath === 'runekeeper';
    const isCantor = d.magicPath === 'cantor';
    const boundPatron = d.boundPatron || '';
    const boundPatronBonus = d.boundPatronBonus ?? 1;
    const bloomCount = d.bloomCount || 0;
    const resonantRites = (d.resonantRites || []).join(', ');
    
    return `
        <div>
            <h3 style="margin-top:0;" data-i18n="feature.characters.wizard.step4TalentsMagicLoadout">🧩 Step 4 — Talents, Magic & Loadout</h3>
            ${xpBudget}
            
            <h4 style="margin:0.5rem 0 0.2rem;" data-i18n="feature.characters.wizard.magicPathOptional">🔮 Magic Path (Optional)</h4>
            <div class="info-box" style="font-size:0.75rem;">
                You don't need magic to be effective. A Body 3 + Melee 2 warrior rolls 5 dice with no talents.
                If you want magic, choose a path. Each path has different costs and risks.
                For advanced options (Invoker symbols, Cantor repertoire, etc.), use the full editor after creation.
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;">
                <div>
                    <label data-i18n="feature.characters.wizard.magicPath">Magic Path</label>
                    <select id="wz-magic-path">${magicPathOptions}</select>
                    <div class="field-hint" id="wz-magic-path-note" style="margin-top:0.2rem;">${pathNoteHtml(d)}</div>
                </div>
                <div>
                    <label data-i18n="feature.characters.wizard.patron">Patron</label>
                    <select id="wz-patron">${patronOptions}</select>
                    <div class="field-hint" style="margin-top:0.2rem;">
                        ${d.magicPath === 'invoker' ? 'Runekeeper/Cantor only — Invokers use Symbols below.' : 'Patrons loaded from /data/patrons/'}
                    </div>
                </div>
            </div>
            
            <!-- ─── Runekeeper: Thiasos/Codex ────────────────────── -->
            <div id="wz-runekeeper-fields" style="display:${isRunekeeper ? 'block' : 'none'}; margin-top:0.3rem;">
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;">
                    <div>
                        <label data-i18n="feature.characters.wizard.thiasosFamiliar">Thiasos (Familiar)</label>
                        <input id="wz-thiasos" value="${escHtml(thiasos)}" placeholder="e.g., white-hound, garden-spider" />
                        <span style="font-size:0.65rem;color:var(--text3);">The patron's attention given form.</span>
                    </div>
                    <div>
                        <label data-i18n="feature.characters.wizard.codex">Codex</label>
                        <input id="wz-codex" value="${escHtml(codex)}" placeholder="e.g., iron-bound-ledger, frame-loom" />
                        <span style="font-size:0.65rem;color:var(--text3);">The covenant made visible.</span>
                    </div>
                </div>
                ${thiasos || codex ? `<div style="font-size:0.65rem;color:var(--gold);margin-top:0.2rem;">💡 Patron will be auto-set from Thiasos/Codex if not selected.</div>` : ''}
            </div>
            
            <!-- ─── Cantor: Bound Patron & Bloom ─────────────────── -->
            <div id="wz-cantor-fields" style="display:${isCantor ? 'block' : 'none'}; margin-top:0.3rem;">
                <div class="cantor-fields">
                    <h5>🎵 Bound Patron (talent)</h5>
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;">
                        <div>
                            <label data-i18n="feature.characters.wizard.boundPatron">Bound Patron</label>
                            <select id="wz-bound-patron">${boundPatronOptions}</select>
                            <span style="font-size:0.65rem;color:var(--text3);">Set when Bound Patron talent is learned</span>
                        </div>
                        <div>
                            <label data-i18n="feature.characters.wizard.positionBonus">Position Bonus</label>
                            <input type="number" id="wz-bound-patron-bonus" value="${boundPatronBonus}" min="0" max="3" />
                            <span style="font-size:0.65rem;color:var(--text3);">+1 die when singing bound patron's rites</span>
                        </div>
                    </div>
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;margin-top:0.3rem;">
                        <div>
                            <label data-i18n="feature.characters.wizard.bloomCountFugalSelfAt7">Bloom Count (Fugal Self at 7+)</label>
                            <input type="number" id="wz-bloom-count" value="${bloomCount}" min="0" />
                        </div>
                        <div>
                            <label data-i18n="feature.characters.wizard.resonantRitesCommaSeparated">Resonant Rites (comma-separated)</label>
                            <input id="wz-resonant-rites" value="${escHtml(resonantRites)}" placeholder="e.g., Cradle Song, Golden Tongue" />
                        </div>
                    </div>
                </div>
            </div>
            <!-- Invoker: Symbols -->
            <div id="wz-invoker-fields" style="display:${d.magicPath === 'invoker' ? 'block' : 'none'}; margin-top:0.3rem;">
                <div class="invoker-fields">
                    <h5>🎴 Invoker Symbols</h5>
                    <div class="info-box" style="font-size:0.75rem;">
                        Each symbol grants access to a patron's Borrowed Grace and rites. You can carry up to 4 symbols without penalty.
                        Each Symbol is a Minor Asset and costs 4 XP. An Invoker needs at least one.
                    </div>
                    <div style="display:flex; gap:0.4rem; margin-bottom:0.3rem;">
                        <select id="wz-add-symbol-select" style="flex:1;">
                            <option value="" data-i18n="feature.characters.wizard.selectAPatron">— Select a patron —</option>
                            ${getPatronOptions().filter(p => p.id).map(p => 
                                `<option value="${p.id}">${escHtml(p.label)}</option>`
                            ).join('')}
                        </select>
                        <button class="btn btn-sm btn-primary" id="wz-add-symbol-btn" data-i18n="feature.characters.wizard.addSymbol">➕ Add Symbol</button>
                    </div>
                    <div id="wz-symbol-list">
                        ${(d.symbols || []).map((patronId) => {
                            const patronName = getPatronLabel(patronId) || patronId;
                            return `
                                <div class="dynamic-row wz-symbol-row" data-patron="${patronId}">
                                    <span class="wz-symbol-patron" style="flex:2; padding:0.2rem;">${escHtml(patronName)}</span>
                                    <span class="wz-symbol-id" style="flex:1; padding:0.2rem;color:var(--text3);">${escHtml(patronId)}</span>
                                    <button class="wizard-remove-btn" data-remove-symbol="${patronId}">✕</button>
                                </div>
                            `;
                        }).join('')}
                    </div>
                    <div style="font-size:0.65rem;color:var(--text3);margin-top:0.2rem;">
                        Symbols added here will appear as assets "Symbol of [Patron]" and will be available in the Spellcraft panel.
                    </div>
                </div>
            </div>

            <h4 style="margin:0.8rem 0 0.2rem;" data-i18n="feature.characters.wizard.combatLoadout">⚔️ Combat Loadout</h4>
            <div class="info-box" style="font-size:0.75rem;">
                Starting gear (free): a Light, Medium or Ranged weapon; Light or Medium armor; clothing,
                backpack, waterskin, 1d6 rations, utility knife, flint & steel, lantern/candle,
                and tools for your skills. Heavier kit costs XP only now: a Heavy weapon or Heavy armor
                is 4 XP, a shield 2 XP (off-hand, with a Light or Medium weapon). After creation, gear
                comes through play at no XP cost.
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:0.5rem;">
                <div>
                    <label data-i18n="feature.characters.wizard.armor">Armor</label>
                    <select id="wz-armor-type">${armorOptions}</select>
                    <div class="field-hint" id="wz-armor-info"></div>
                </div>
                <div>
                    <label data-i18n="feature.characters.wizard.shield">Shield</label>
                    <select id="wz-shield-type">${shieldOptions}</select>
                </div>
                <div>
                    <label data-i18n="feature.characters.wizard.weaponClass">Weapon Class</label>
                    <select id="wz-weapon-class">${weaponOptions}</select>
                    <div class="field-hint" id="wz-weapon-info">${weapon?.note || ''} | Close: ${weapon?.close || ''} | Near: ${weapon?.near || ''}</div>
                </div>
            </div>
            
            <h4 style="margin:0.8rem 0 0.2rem;" data-i18n="feature.characters.wizard.talents">🧠 Talents</h4>
            <div class="info-box" style="font-size:0.75rem;">
                Minor (2–3 XP): Small situational bonus | Major (4–6 XP): Strong upgrade | 
                Prestige (7–10 XP): Campaign-defining | Epic (11+ XP): Legendary.
                Start with 0–3 talents. Many concepts work perfectly with zero talents.
            </div>
            
            <label class="catalog-search">Find a talent<input type="search" id="wz-talent-search" placeholder="Name, effect, or prerequisite" data-i18n-attr="placeholder:feature.characters.wizard.nameEffectOrPrerequisite"></label>
            <div id="wz-talent-catalog" class="talent-catalog"></div>
            
            <div id="wz-talent-list">${talentRows}</div>
            
            <div style="display:flex; gap:0.4rem;">
                <button class="btn btn-sm btn-secondary" id="wz-add-custom-talent" data-i18n="feature.characters.wizard.addCustomTalent">✏️ Add Custom Talent</button>
            </div>
            
            <h4 style="margin:0.8rem 0 0.2rem;" data-i18n="feature.characters.wizard.assetsOptional">🏰 Assets (Optional)</h4>
            <div class="info-box" style="font-size:0.75rem;">
                Minor Asset (4 XP): Safehouse, workshop, contact network | 
                Standard (8 XP): Guild seat, spy ring | Major (12 XP): Fortress, charter.
                Most starting characters skip these or take one minor asset.
            </div>
            <div id="wz-asset-list">${assetRows}</div>
            <button class="btn btn-sm btn-secondary" data-wizard-add="wz-asset" data-i18n="feature.characters.wizard.addAsset">+ Add Asset</button>
            
            <h4 style="margin:0.8rem 0 0.2rem;" data-i18n="feature.characters.wizard.followersOptional">🧑‍🤝‍🧑 Followers (Optional)</h4>
            <div class="info-box" style="font-size:0.75rem;">
                A Follower costs <strong>Cap² XP</strong>: Cap 1 = 1 XP (a hound, a herald, an informant), Cap 2 = 4 XP (a scout, a healer), Cap 3 = 9 XP (a lieutenant).
                They need upkeep each downtime: 1 XP, or a scene and no XP. You can also take a Bond with a Follower.
                Record a thematic skill for each: while it is Faithful, Ready and within Near, it adds 1 free die to your rolls in that skill.
                A Tier I character keeps up to two (Tier + 1).
            </div>
            <div id="wz-follower-limit" class="field-hint">${followerLimitHTML(d.followers || [], 'I')}</div>
            <div id="wz-follower-list">${(d.followers || []).map((f, i) => followerRowHtml(i, f)).join('')}</div>
            <button class="btn btn-sm btn-secondary" data-wizard-add="wz-follower" data-i18n="feature.characters.wizard.addFollower">+ Add Follower</button>

            <h4 style="margin:0.8rem 0 0.2rem;" data-i18n="feature.characters.wizard.additionalEquipment">🎒 Additional Equipment</h4>
            <div id="wz-equip-list">${equipRows}</div>
            <button class="btn btn-sm btn-secondary" data-wizard-add="wz-equip" data-i18n="feature.characters.wizard.addEquipment">+ Add Equipment</button>
        </div>
    `;
}

function renderStep4BondsAndSummary(d) {
    const bondRows = (d.bonds || []).map((b, i) => bondRowHtml(i, b)).join('');
    const compRows = (d.complications || []).map((c, i) => compRowHtml(i, c)).join('');
    
    const hooks = startingHooks(d.bonds || [], d.complications || []);
    const bondCount = hooks.bonds, compCount = hooks.complications;
    const startingXp = calculateStartingXp(d);
    const spent = calculateTotalXpSpent(d);
    const remaining = startingXp - spent;
    
    const tier = getTierFromXp(startingXp);
    
    const skilledCount = ALL_SKILLS.filter(s => (d.skills?.[s.toLowerCase()] || 0) > 0).length;
    
    return `
        <div>
            <h3 style="margin-top:0;" data-i18n="feature.characters.wizard.step5BondsComplicationsSummary">📋 Step 5 — Bonds, Complications & Summary</h3>
            
            <h4 style="margin:0.3rem 0 0.2rem;" data-i18n="feature.characters.wizard.bonds">🤝 Bonds</h4>
            <div class="info-box" style="font-size:0.75rem;">
                A Bond can be with any animate character — a PC, a Follower, an NPC, an animal, a familiar, a spirit — never a place, an object or an organization.
                Write it as one sentence: who, what holds you together, and where it could crack.
                In play: once per session per bond, act on it with an intricate description → gain 1 Boon.
                At Tier III+: transfer up to 2 Boons to a bonded PC (once/scene).
            </div>
            <div id="wz-bond-list">${bondRows}</div>
            <button class="btn btn-sm btn-secondary" data-wizard-add="wz-bond" data-i18n="feature.characters.wizard.addBond">+ Add Bond</button>
            
            <h4 style="margin:0.8rem 0 0.2rem;" data-i18n="feature.characters.wizard.complications">⚠️ Complications</h4>
            <div class="info-box" style="font-size:0.75rem;">
                A Complication is the cost of a dramatic past: a price on your head, a curse in the blood, a body in the river.
                <strong>In return</strong>, the GM starts <em>every</em> scene with +1 banked Story Beat per unresolved starting Complication.
                <br><strong>Starting hooks:</strong> up to <strong>two in total</strong> — Bonds and Complications in any mix — give <strong>+2 XP</strong> each. Maximum starting XP: <strong>36</strong>.
            </div>
            <div id="wz-comp-list">${compRows}</div>
            <button class="btn btn-sm btn-secondary" data-wizard-add="wz-comp" data-i18n="feature.characters.wizard.addComplication">+ Add Complication</button>
            
            <h4 style="margin:1rem 0 0.3rem;" data-i18n="feature.characters.wizard.characterSummary">📊 Character Summary</h4>
            <div style="background:var(--bg2);padding:1rem;border-radius:var(--radius);">
                <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;">
                    <div>
                        <h4 style="margin:0 0 0.2rem;">${escHtml(d.name || 'Unnamed')}</h4>
                        <p style="margin:0;font-size:0.9rem;color:var(--text2);">
                            ${escHtml(HERITAGES.find(h => h.id === d.heritage)?.label.split('—')[0] || '')}
                            ${d.region ? ' · ' + escHtml(d.region) : ''}
                            ${d.background ? ' · ' + escHtml(d.background) : ''}
                        </p>
                    </div>
                    <span style="background:${tier.color || 'var(--gold)'};color:#000;padding:0.2rem 0.8rem;border-radius:20px;font-weight:600;align-self:start;" id="wz-summary-tier">
                        Tier ${tier.tier}: ${tier.name}
                    </span>
                </div>
                <hr style="border-color:var(--border);margin:0.6rem 0;" />
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.3rem 1rem;font-size:0.85rem;">
                    <div><span class="text-muted" data-i18n="feature.characters.wizard.attributes">Attributes:</span> B${d.body} W${d.wits} S${d.spirit} P${d.presence}</div>
                    <div><span class="text-muted" data-i18n="feature.characters.wizard.skillsWithRanks">Skills with ranks:</span> ${skilledCount}/12</div>
                    <div><span class="text-muted" data-i18n="feature.characters.wizard.magicPath_8q2qr">Magic Path:</span> ${escHtml(MAGIC_PATHS.find(p => p.id === d.magicPath)?.label.split('(')[0] || 'None')}</div>
                    <div><span class="text-muted" data-i18n="feature.characters.wizard.patron_1nmsr">Patron:</span> ${escHtml(getPatronLabel(d.patron) || 'None')}</div>
                    <div><span class="text-muted" data-i18n="feature.characters.wizard.talents_ee2oc">Talents:</span> ${(d.talents || []).length}</div>
                    <div><span class="text-muted" data-i18n="feature.characters.wizard.assets">Assets:</span> ${(d.assets || []).length}</div>
                    <div><span class="text-muted" data-i18n="feature.characters.wizard.followers">Followers:</span> ${(d.followers || []).map(f => escHtml(followerSummary(f))).join(', ') || 'None'}</div>
                    <div><span class="text-muted" data-i18n="feature.characters.wizard.heritage">Heritage:</span> ${escHtml(d.heritage === 'mixed' && d.heritageAffinity?.attr ? `Affinity ${capWord(d.heritageAffinity.attr)}${d.heritageAffinity.skill ? ' or ' + capWord(d.heritageAffinity.skill) : ''} • Limit ${capWord(d.heritageLimit || '—')}` : heritageSummary(d.heritage))}</div>
                    <div><span class="text-muted" data-i18n="feature.characters.wizard.bonds_15v65">Bonds:</span> ${(d.bonds || []).length} (${bondCount} for +XP)</div>
                    <div><span class="text-muted" data-i18n="feature.characters.wizard.complications_gdizb">Complications:</span> ${(d.complications || []).length} (${compCount} for +XP)</div>
                    <div><span class="text-muted" data-i18n="feature.characters.wizard.armor_148gn">Armor:</span> ${escHtml(ARMOR_TYPES.find(a => a.id === d.armorType)?.label.split('(')[0] || 'None')}</div>
                    <div><span class="text-muted" data-i18n="feature.characters.wizard.weapon">Weapon:</span> ${escHtml(WEAPON_CLASSES.find(w => w.id === d.weaponClass)?.label.split('(')[0] || 'Light')}</div>
                    ${d.thiasos ? `<div><span class="text-muted" data-i18n="feature.characters.wizard.thiasos">Thiasos:</span> ${escHtml(d.thiasos)}</div>` : ''}
                    ${d.codex ? `<div><span class="text-muted" data-i18n="feature.characters.wizard.codex_15bxj">Codex:</span> ${escHtml(d.codex)}</div>` : ''}
                    ${d.magicPath === 'cantor' ? `
                        <div><span class="text-muted" data-i18n="feature.characters.wizard.boundPatron_1ojye">Bound Patron:</span> ${escHtml(getPatronLabel(d.boundPatron) || 'None')}</div>
                        <div><span class="text-muted" data-i18n="feature.characters.wizard.bloomCount">Bloom Count:</span> ${d.bloomCount || 0}</div>
                        <div><span class="text-muted" data-i18n="feature.characters.wizard.resonantRites">Resonant Rites:</span> ${(d.resonantRites || []).length}</div>
                    ` : ''}
                </div>
                <hr style="border-color:var(--border);margin:0.6rem 0;" />
                <div class="xp-budget-bar ${remaining < 0 ? 'xp-budget-over' : 'xp-budget-ok'}" id="wz-summary-xp-bar">
                    <strong>Starting XP:</strong> <span id="wz-summary-xp">${startingXp}</span>
                    (32 base + <span id="wz-summary-bonus">${(bondCount + compCount) * 2}${hooks.extra ? ` — only two hooks count; ${hooks.extra} more give no XP` : ''}</span> bonus) |
                    <strong>Spent:</strong> <span id="wz-summary-spent">${spent}</span> |
                    <strong style="color:${remaining < 0 ? 'var(--red)' : 'var(--green)'};" id="wz-summary-remaining">
                        ${remaining > 0 ? remaining + ' remaining' : remaining === 0 ? 'exactly spent' : Math.abs(remaining) + ' OVER!'}
                    </strong>
                </div>
                <div style="display:flex;gap:1.5rem;flex-wrap:wrap;margin-top:0.5rem;">
                    <label><input type="checkbox" id="wz-push-vtt" ${d.vtt ? 'checked' : ''} /> Push to VTT</label>
                </div>
            </div>
            <div class="info-box" style="margin-top:0.5rem;font-size:0.8rem;">
                <strong>Starting Gear (free):</strong> ${STARTING_GEAR.join(', ')}.
                <br><strong>Remember:</strong> Spend all starting XP — you cannot bank it.
                <br><strong>Advanced fields</strong> (Symbols, Rites, Repertoire, Hedge Gifts, etc.) can be added later in the editor.
            </div>
        </div>
    `;
}

// ─── Helper: Get patron label from ID ────────────────────────────

function getPatronLabel(patronId) {
    if (!patronId) return null;
    const options = getPatronOptions();
    const found = options.find(p => p.id === patronId);
    return found ? found.label : patronId;
}

// ─── Live Update Functions ──────────────────────────────────────────

function attachAttributeListeners() {
    ['body', 'wits', 'spirit', 'presence'].forEach(attr => {
        const input = document.getElementById(`wz-${attr}`);
        if (input) {
            input.addEventListener('input', () => {
                updateAttributeCost(attr);
                updateXpBudgetFromDOM();
                updateDerivedStats();
            });
        }
    });
}

function attachSkillListeners() {
    ALL_SKILLS.forEach(s => {
        const key = s.toLowerCase();
        const input = document.getElementById(`wz-sk-${key}`);
        if (input) {
            input.addEventListener('input', () => {
                updateSkillCost(key);
                updateXpBudgetFromDOM();
            });
        }
    });
}

function updateAttributeCost(attr) {
    const input = document.getElementById(`wz-${attr}`);
    const costEl = document.getElementById(`wz-${attr}-cost`);
    if (!input || !costEl) return;
    const val = safeParseInt(input.value, 1);
    const cost = calculateAttributeCost(1, val);
    costEl.textContent = val > 1 ? `${cost} XP spent` : 'Base (free)';
}

function updateSkillCost(skillKey) {
    const input = document.getElementById(`wz-sk-${skillKey}`);
    const costEl = document.getElementById(`wz-sk-${skillKey}-cost`);
    if (!input || !costEl) return;
    const val = safeParseInt(input.value, 0);
    const cost = calculateSkillCost(0, val);
    
    const attrId = SKILL_ATTRIBUTES[skillKey];
    const attrInput = document.getElementById(`wz-${attrId}`);
    const attrVal = attrInput ? safeParseInt(attrInput.value, 1) : 1;
    
    if (val > attrVal) {
        input.style.borderColor = 'var(--red)';
        costEl.style.color = 'var(--red)';
    } else {
        input.style.borderColor = '';
        costEl.style.color = 'var(--gold)';
    }
    
    costEl.textContent = val > 0 ? `${cost}XP` : '—';
}

function updateXpBudgetFromDOM() {
    if (!state.data) return;
    const d = state.data;
    if (document.getElementById('wz-talent-list')) d.talents = readTalentListFromDOM();
    if (document.getElementById('wz-asset-list')) d.assets = readDynamicList('wz-asset');
    if (document.getElementById('wz-equip-list')) d.equipment = readDynamicList('wz-equip');
    if (document.getElementById('wz-follower-list')) d.followers = readFollowerList();
    const noteEl = document.getElementById('wz-magic-path-note');
    if (noteEl) {
        d.magicPath = getVal('#wz-magic-path') || 'none';
        d.patron = getVal('#wz-patron');
        noteEl.innerHTML = pathNoteHtml(d);
    }
    const budgetEl = document.querySelector('.xp-budget-bar');
    if (budgetEl) {
        const spent = calculateTotalXpSpent(d);
        const starting = calculateStartingXp(d);
        const remaining = starting - spent;
        const isOver = remaining < 0;
        budgetEl.className = `xp-budget-bar ${isOver ? 'xp-budget-over' : 'xp-budget-ok'}`;
        budgetEl.innerHTML = `
            <strong>XP Budget:</strong> ${starting} available − ${spent} spent = 
            <span style="color:${isOver ? 'var(--red)' : 'var(--green)'};font-weight:bold;">
                ${remaining > 0 ? remaining + ' remaining' : remaining === 0 ? 'exactly spent' : Math.abs(remaining) + ' OVER!'}
            </span>
        `;
    }
}

function updateDerivedStats() {
    const body = safeParseInt(document.getElementById('wz-body')?.value, 1);
    const spirit = safeParseInt(document.getElementById('wz-spirit')?.value, 1);
    const presence = safeParseInt(document.getElementById('wz-presence')?.value, 1);
    const infoBox = document.querySelector('.info-box:last-of-type');
    if (infoBox && state.step === 1) {
        infoBox.innerHTML = `
            <strong>Derived Stats:</strong>
            Fatigue Track = Body (${body}) |
            Obligation Capacity = Spirit + Presence (${spirit + presence}) |
            Corruption Timer = Spirit (${spirit})
        `;
    }
}

function updateSummaryDisplay() {
    if (!state.data || state.step !== 4) return;
    const d = state.data;
    d.bonds = readBondList();
    d.complications = readCompList();
    
    const hooks = startingHooks(d.bonds, d.complications);
    const startingXp = calculateStartingXp(d);
    const spent = calculateTotalXpSpent(d);
    const remaining = startingXp - spent;
    const bonusEl = document.getElementById('wz-summary-bonus');
    if (bonusEl) bonusEl.textContent = i18nText("feature.characters.wizard.valueValue_1v8ba", { value0: hooks.counted * 2, value1: hooks.extra ? ` — only two hooks count; ${hooks.extra} more give no XP` : '' }, "{{value0}}{{value1}}");
    
    const xpEl = document.getElementById('wz-summary-xp');
    if (xpEl) xpEl.textContent = startingXp;
    const spentEl = document.getElementById('wz-summary-spent');
    if (spentEl) spentEl.textContent = spent;
    const remainingEl = document.getElementById('wz-summary-remaining');
    if (remainingEl) {
        remainingEl.textContent = remaining > 0 ? `${remaining} remaining` : remaining === 0 ? 'exactly spent' : `${Math.abs(remaining)} OVER!`;
        remainingEl.style.color = remaining < 0 ? 'var(--red)' : 'var(--green)';
    }
    const barEl = document.getElementById('wz-summary-xp-bar');
    if (barEl) {
        barEl.className = `xp-budget-bar ${remaining < 0 ? 'xp-budget-over' : 'xp-budget-ok'}`;
    }
}

// ─── Row HTML Builders ─────────────────────────────────────────────

function dynamicRowHtml(prefix, idx, name = '', cost = 0) {
    return `
        <div class="dynamic-row ${prefix}-row" data-index="${idx}">
            <input type="text" class="${prefix}-name" placeholder="Name" value="${escHtml(name || '')}" style="flex:2;" />
            <input type="number" class="${prefix}-cost" placeholder="XP" value="${cost || 0}" min="0" style="width:60px;" title="XP cost" />
            <button class="wizard-remove-btn">✕</button>
        </div>
    `;
}

function followerRowHtml(idx, item = {}) {
    return followerRowHTML('wz', idx, item, { maxCap: 3, removeClass: 'wizard-remove-btn' });
}

function readFollowerList() {
    return [...document.querySelectorAll('.wz-follower-row')].map(row => readFollowerRow(row, 'wz')).filter(Boolean);
}

function bondRowHtml(idx, item = {}) {
    return `
        <div class="dynamic-row wz-bond-row" data-index="${idx}">
            <input type="text" class="wz-bond-name" placeholder="Who (any animate character)" value="${escHtml(item.name || '')}" style="flex:1;min-width:100px;" />
            <input type="text" class="wz-bond-desc" placeholder="Description" value="${escHtml(item.desc || '')}" style="flex:2;min-width:120px;" />
            <label style="font-size:0.8rem;display:flex;align-items:center;gap:0.2rem;" title="+2 XP at creation (two Bonds/Complications in total)" data-i18n-attr="title:feature.characters.wizard.2XPAtCreationMax2Bonds;title:feature.characters.wizard.2XPAtCreationTwoBondsComplications">
                <input type="checkbox" class="wz-bond-start" ${item.start !== false ? 'checked' : ''} /> +2 XP
            </label>
            <button class="wizard-remove-btn">✕</button>
        </div>
    `;
}

function compRowHtml(idx, item = {}) {
    return `
        <div class="dynamic-row wz-comp-row" data-index="${idx}">
            <input type="text" class="wz-comp-name" placeholder="Complication name" value="${escHtml(item.name || '')}" style="flex:1;min-width:100px;" />
            <input type="text" class="wz-comp-desc" placeholder="Description" value="${escHtml(item.desc || '')}" style="flex:2;min-width:120px;" />
            <label style="font-size:0.8rem;display:flex;align-items:center;gap:0.2rem;" title="+2 XP at creation (two Bonds/Complications in total). The GM banks +1 SB at the start of every scene until it is resolved." data-i18n-attr="title:feature.characters.wizard.2XPAtCreationMax2Adds;title:feature.characters.wizard.2XPAtCreationTwoBondsComplications_1li0a">
                <input type="checkbox" class="wz-comp-start" ${item.start !== false ? 'checked' : ''} /> +2 XP
            </label>
            <button class="wizard-remove-btn">✕</button>
        </div>
    `;
}

// ─── Dynamic Add ────────────────────────────────────────────────────

export function addWizardDynamic(prefix) {
    const container = document.getElementById(prefix + '-list');
    if (!container) return;
    const idx = container.children.length;
    let html;
    if (prefix === 'wz-bond') html = bondRowHtml(idx);
    else if (prefix === 'wz-comp') html = compRowHtml(idx);
    else if (prefix === 'wz-follower') html = followerRowHtml(idx);
    else html = dynamicRowHtml(prefix, idx);

    const div = document.createElement('div');
    div.innerHTML = html;
    const row = div.firstElementChild;
    container.appendChild(row);
    const nameInput = row.querySelector('input[type="text"]');
    if (nameInput) setTimeout(() => nameInput.focus(), 50);
    
    if (state.step === 4) {
        setTimeout(updateSummaryDisplay, 50);
    }
}

// ─── Event Setup ────────────────────────────────────────────────────

function attachEvents() {
    const modal = state.modal || document.getElementById('wizardModal');
    if (!modal) return;

    clearListeners();

    // ─── Navigation ──────────────────────────────────────────────
    addListener(document.getElementById('wizard-back'), 'click', wizardBack);
    addListener(document.getElementById('wizard-next'), 'click', wizardNext);
    addListener(document.getElementById('wizardModalClose'), 'click', closeWizard);

    // ─── Keyboard shortcuts ──────────────────────────────────────
    const keyHandler = (e) => {
        if (!state.isOpen || !modal.contains(e.target)) return;
        if (e.key === 'Escape') closeWizard();
        else if (e.key === 'Enter' && e.target.matches('input:not([type=button]):not([type=checkbox]):not([type=radio]):not([type=search])')) {
            const next = document.getElementById('wizard-next');
            if (next) { e.preventDefault(); next.click(); }
        }
    };
    addListener(document, 'keydown', keyHandler);

    // ─── Click handler ──────────────────────────────────────────
    const clickHandler = (e) => {
        const target = e.target;

        // Dynamic row add
        if (target.matches('[data-wizard-add]')) {
            const prefix = target.dataset.wizardAdd;
            addWizardDynamic(prefix);
            e.preventDefault();
            return;
        }

        // Remove dynamic row (talents, assets, equipment, symbols)
        if (target.matches('.wizard-remove-btn')) {
            const row = target.closest('.dynamic-row');
            if (row) {
                // Check if it's a symbol row (has data-patron)
                const patronId = row.dataset.patron;
                if (patronId) {
                    // Remove symbol
                    if (state.data.symbols) {
                        state.data.symbols = state.data.symbols.filter(id => id !== patronId);
                        const patronName = getPatronLabel(patronId) || patronId;
                        const assetName = `Symbol of ${patronName}`;
                        if (state.data.assets) {
                            state.data.assets = state.data.assets.filter(a => a.name !== assetName);
                        }
                        renderStep();
                        showToast(i18nText("feature.characters.wizard.removedSymbolOfValue", { value0: patronName }, "Removed Symbol of {{value0}}"), 'info');
                    }
                } else {
                    // Regular dynamic row removal (talents, assets, equipment)
                    row.remove();
                    updateXpBudgetFromDOM();
                    if (state.step === 4) setTimeout(updateSummaryDisplay, 50);
                }
            }
            e.preventDefault();
            return;
        }

        // Bond/Complication start checkbox
        if (target.matches('.wz-bond-start, .wz-comp-start')) {
            if (state.isOpen && state.step === 4) {
                setTimeout(updateSummaryDisplay, 50);
            }
            return;
        }

        // Heritage change
        if (target.matches('#wz-heritage')) {
            const heritage = HERITAGES.find(h => h.id === target.value);
            const noteEl = document.getElementById('wz-heritage-note');
            if (noteEl && heritage) {
                noteEl.innerHTML = `<strong>Position:</strong> ${escHtml(heritage.adj)}<br>${escHtml(heritage.note)}`;
            }
            const mixed = document.getElementById('wz-mixed-heritage');
            if (mixed) mixed.hidden = target.value !== 'mixed';
            return;
        }

        // Patron choice can complete a path's requirements
        if (target.matches('#wz-patron')) {
            updateXpBudgetFromDOM();
            return;
        }

        // Magic path change
        if (target.matches('#wz-magic-path')) {
            if (state.data) {
                state.data.magicPath = target.value;
                state.data.patron = getVal('#wz-patron');
                state.data.symbols = readSymbolListFromDOM();
                updateXpBudgetFromDOM();
            }
            // Toggle path-specific fields
            const runekeeperFields = document.getElementById('wz-runekeeper-fields');
            if (runekeeperFields) {
                runekeeperFields.style.display = target.value === 'runekeeper' ? 'block' : 'none';
            }
            const cantorFields = document.getElementById('wz-cantor-fields');
            if (cantorFields) {
                cantorFields.style.display = target.value === 'cantor' ? 'block' : 'none';
            }
            const invokerFields = document.getElementById('wz-invoker-fields');
            if (invokerFields) {
                invokerFields.style.display = target.value === 'invoker' ? 'block' : 'none';
            }
            return;
        }

        // Armor type change
        if (target.matches('#wz-armor-type')) {
            const armor = ARMOR_TYPES.find(a => a.id === target.value);
            const infoEl = document.getElementById('wz-armor-info');
            if (infoEl && armor) {
                infoEl.textContent = armor.conversion;
            }
            return;
        }

        // Weapon class change
        if (target.matches('#wz-weapon-class')) {
            const weapon = WEAPON_CLASSES.find(w => w.id === target.value);
            const infoEl = document.getElementById('wz-weapon-info');
            if (infoEl && weapon) {
                infoEl.textContent = i18nText("feature.characters.wizard.valueCloseValueNearValue", { value0: weapon.note, value1: weapon.close, value2: weapon.near }, "{{value0}} | Close: {{value1}} | Near: {{value2}}");
            }
            return;
        }

        // Catalog add button
        if (target.matches('.catalog-add-btn')) {
            const name = target.dataset.name;
            const cost = parseInt(target.dataset.cost, 10);
            addTalentFromCatalog(name, cost);
            e.preventDefault();
            return;
        }

        // Add custom talent
        if (target.matches('#wz-add-custom-talent')) {
            addCustomTalentRow();
            e.preventDefault();
            return;
        }

        // ─── Add Symbol button ────────────────────────────────────
        if (target.matches('#wz-add-symbol-btn')) {
            const select = document.getElementById('wz-add-symbol-select');
            if (!select) return;
            const patronId = select.value;
            if (!patronId) {
                showToast(i18nText("feature.characters.wizard.pleaseSelectAPatron", null, "Please select a patron."), 'warning');
                return;
            }
            if (!state.data.symbols) state.data.symbols = [];
            if (state.data.symbols.includes(patronId)) {
                showToast(i18nText("feature.characters.wizard.symbolAlreadyAdded", null, "Symbol already added."), 'info');
                return;
            }
            state.data.symbols.push(patronId);
            // Also add as asset
            const patronName = getPatronLabel(patronId) || patronId;
            const assetName = `Symbol of ${patronName}`;
            if (!state.data.assets) state.data.assets = [];
            if (!state.data.assets.some(a => a.name === assetName)) {
                state.data.assets.push({ name: assetName, cost: SYMBOL_COST });
            }
            renderStep();
            showToast(i18nText("feature.characters.wizard.addedSymbolOfValue", { value0: patronName }, "Added Symbol of {{value0}}"), 'success');
            e.preventDefault();
            return;
        }
    };
    addListener(document, 'click', clickHandler);

    // ─── Input handlers ──────────────────────────────────────────
    const inputHandler = (e) => {
        if (!state.isOpen) return;
        if (e.target.id === 'wz-talent-search') { renderTalentCatalog(); return; }
        // Update talent list when talent name/cost changes
        if (e.target.matches('.wz-talent-name, .wz-talent-cost, .wz-asset-name, .wz-asset-cost, .wz-equip-name, .wz-equip-cost, .wz-follower-name, .wz-follower-cap')) {
            state.data.talents = readTalentListFromDOM();
            updateXpBudgetFromDOM();
            if (state.step === 4) setTimeout(updateSummaryDisplay, 50);
        }
        if (e.target.matches('.wz-follower-name, .wz-follower-kept-by')) {
            const limitEl = document.getElementById('wz-follower-limit');
            if (limitEl) limitEl.innerHTML = followerLimitHTML(readFollowerList(), 'I');
        }
        // Update bonds/complications when they change
        if (state.step === 4 && e.target.matches('.wz-bond-name, .wz-bond-desc, .wz-comp-name, .wz-comp-desc')) {
            setTimeout(updateSummaryDisplay, 50);
        }
    };
    addListener(document, 'input', inputHandler);
}

// ─── Initialization ──────────────────────────────────────────────────

ensureModal();

Object.assign(window, {
    addWizardDynamic,
    wizardBack,
    wizardNext,
    closeWizard,
    addTalentFromCatalog,
    addCustomTalentRow,
});

export default {
    openWizard,
    closeWizard,
    wizardBack,
    wizardNext,
    addWizardDynamic,
    addTalentFromCatalog,
    addCustomTalentRow,
};
