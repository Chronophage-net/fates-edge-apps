/**
 * Decks feature - Deck of Consequences and Crown Spread
 * Supports single draw, multiple draw, and Crown Spread (4+1 twist).
 * Loads region data dynamically from /data/regions/.
 * Region discovery is done without a manifest.json – we test known slugs.
 *
 * Deterministic RNG: session-only. Call setDeckSeed(seed) to enable, or
 * setDeckSeed(null) to return to crypto. Persistence is intentionally NOT
 * performed by this module:
 *   - the deck's seed must not survive a page reload by accident, and
 *   - the deck must never share a localStorage key with the dice engine
 *     (fates-edge-seed). Doing so previously let the "New Seed" button
 *     here silently pin the dice engine into deterministic mode forever,
 *     and vice versa. See core/dice.js's header for the same rationale.
 *
 * Data structure:
 *   {
 *     id: "region-slug",
 *     title: "Region Name",
 *     overview: { tagline, genre, mood, starting_location, lore: { history, ... } },
 *     places: [ { rank, title, description, flavor, mechanical_hook, ... } ],
 *     people_and_factions: [ ... ],
 *     complications: [ ... ],
 *     rewards: [ ... ],
 *     ...
 *   }
 * Transformed to:
 *   {
 *     name: "Region Name",
 *     description: "<HTML description>",
 *     spades: { "2": "Card meaning", ... },
 *     hearts: { "A": "Card meaning", ... },
 *     clubs: { "10": "Card meaning", ... },
 *     diamonds: { "K": "Card meaning", ... },
 *     tags: ["TAG1", "TAG2"],
 *     metadata: { ... }
 *   }
 *
 * RANK TIERS (for timer segments):
 *   - 2–5: Minor → 4 segments
 *   - 6–10: Medium → 6 segments
 *   - J–K: Major → 8 segments
 *   - A: Ace → 10 segments
 */

import { t as i18nText, tn as i18nPlural } from '@core/i18n.js';
import { showToast } from '@components/Toast.js';
import { getState, saveState } from '@core/state.js';
import { logRecordingEvent } from '@core/media.js';
import { parseRegionDescription } from './region-parser.js';
import { renderDeckWorkspace, renderJournal } from './workspace.js';
import { npcDraftFromHeartsCard } from '@features/encounters/npc-rules.js';
// ─── Use shared discovery ────────────────────────────────────
import { initializeRegions } from '@core/discovery.js';
// ─── Role-based access ──────────────────────────────────────
import { getFeatureAccess } from '@core/feature-toggles.js';

// ============================================================
// CONSTANTS
// ============================================================

const REGION_DIR = './data/regions';

const SUITS = ['hearts', 'spades', 'clubs', 'diamonds'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUIT_SYMBOLS = { hearts: '♥', spades: '♠', clubs: '♣', diamonds: '♦' };
const SUIT_COLORS = { hearts: '#c0392b', spades: '#2c3e50', clubs: '#27ae60', diamonds: '#2980b9' };
const SUIT_NAMES = { hearts: 'Hearts', spades: 'Spades', clubs: 'Clubs', diamonds: 'Diamonds' };
const RANK_NAMES = {
    'A': 'Ace', '2': 'Two', '3': 'Three', '4': 'Four', '5': 'Five',
    '6': 'Six', '7': 'Seven', '8': 'Eight', '9': 'Nine', '10': 'Ten',
    'J': 'Jack', 'Q': 'Queen', 'K': 'King'
};

// Suit archetypes for fallback descriptions
const SUIT_ARCHETYPES = {
    hearts: { label: 'Actor', desc: 'a person, faction, or relationship that drives the scene' },
    spades: { label: 'Location', desc: 'a place, terrain, or environmental feature' },
    clubs: { label: 'Complication', desc: 'an obstacle, danger, or twist' },
    diamonds: { label: 'Reward/Leverage', desc: 'a resource, opportunity, or material gain' }
};

// Club rank determines the timer for a Crown Spread / travel leg.
const RANK_TIERS = {
    '2': { tier: 'Minor', segments: 4 },
    '3': { tier: 'Minor', segments: 4 },
    '4': { tier: 'Minor', segments: 4 },
    '5': { tier: 'Minor', segments: 4 },
    '6': { tier: 'Medium', segments: 6 },
    '7': { tier: 'Medium', segments: 6 },
    '8': { tier: 'Medium', segments: 6 },
    '9': { tier: 'Medium', segments: 6 },
    '10': { tier: 'Medium', segments: 6 },
    'J': { tier: 'Major', segments: 8 },
    'Q': { tier: 'Major', segments: 8 },
    'K': { tier: 'Major', segments: 8 },
    'A': { tier: 'Ace', segments: 10 }
};

/** A Club sets the pressure clock; other suits never determine its size. */
export function getTimerFromClubCard(card) {
    if (!card || isJokerCard(card) || String(card.suit || '').toLowerCase() !== 'clubs') return null;
    const tier = RANK_TIERS[String(card.rank || '').toUpperCase()];
    if (!tier) return null;
    const rankName = card.rankName || RANK_NAMES[String(card.rank).toUpperCase()] || card.rank;
    return { segments: tier.segments, card: `${rankName} of Clubs` };
}

const DEFAULT_TWISTS = [
    "A sudden storm or environmental shift changes the scene.",
    "An unexpected ally appears with conflicting motives.",
    "A minor curse or blessing from a Patron alters the odds.",
    "A forgotten debt is called in at the worst moment.",
    "The ground beneath you gives way—literal or figurative.",
    "A piece of evidence surfaces that reframes everything.",
    "A rival's plan backfires, creating chaos for everyone.",
    "A moment of clarity reveals a hidden truth.",
];

const CROWN_POSITIONS = [
    { key: 'root', label: 'Root', icon: '🌱', desc: 'The underlying tension or theme of the situation.', interpretive: 'What has been growing beneath the surface? What unresolved debt, hidden grudge, or quiet truth has brought you to this moment?' },
    { key: 'crest', label: 'Crest', icon: '🏔️', desc: 'A key faction, patron, or influence that will rise.', interpretive: 'What power is gathering strength? Who or what will demand your attention—and what will they ask of you?' },
    { key: 'crown', label: 'Crown', icon: '👑', desc: 'The climax image or major confrontation.', interpretive: 'What is the shape of the storm that awaits? What must you face, and what will it cost to meet it?' },
    { key: 'left', label: 'Left Hand', icon: '🤝', desc: 'A bond, ally, or relationship that anchors play.', interpretive: 'Who stands with you? What connection will be tested—and what will it take to keep it whole?' },
];

// ============================================================
// ACE EFFECTS
// ============================================================

const ACE_EFFECTS = {
    generic: [
        { emoji: '👻', text: 'A pale figure watches from the corner of your eye; it is gone when you turn.' },
        { emoji: '🔔', text: 'A bell rings without being struck. The ninth chime is silent.' },
        { emoji: '🌫️', text: 'Mist rolls in, carrying whispers of a debt unpaid.' },
        { emoji: '🕯️', text: 'A candle gutters and relights itself, burning blue.' },
        { emoji: '🃏', text: 'The Joker\'s wildcard manifests — the unexpected becomes inevitable.' },
        { emoji: '🌙', text: 'The moon flickers. For a moment, you see two shadows.' },
        { emoji: '⚖️', text: 'A scale appears in the air, weighing something you cannot see.' },
        { emoji: '🕸️', text: 'A spider web glistens in the corner, its threads forming a pattern you almost recognize.' },
        { emoji: '🗝️', text: 'A key falls from an empty pocket. It unlocks a door you haven\'t found yet.' },
        { emoji: '🦉', text: 'An owl lands and watches you, unblinking. It does not fly away when you approach.' },
        { emoji: '🍷', text: 'A cup of wine spills, but the stain forms a map that wasn\'t there a moment ago.' },
        { emoji: '🍂', text: 'A dead leaf falls upward, pointing toward a hidden path.' }
    ],
    acasia: [
        { emoji: '🌿', text: 'The Curse stirs. A crossroads behind you now leads to a place you have already been.' },
        { emoji: '🪦', text: 'A broken milestone weeps rust. The empire\'s ghost is counting.' },
        { emoji: '🔥', text: 'A free company\'s banner flickers in the distance, its colors changed.' }
    ],
    ecktoria: [
        { emoji: '🏛️', text: 'A statue turns its head to watch you. The marble is warm.' },
        { emoji: '⚜️', text: 'A seal appears on your documents that you did not stamp. The Vigil is watching.' },
        { emoji: '🔥', text: 'The Everflame burns blue. A forgotten precedent surfaces.' }
    ],
    vhasia: [
        { emoji: '☀️', text: 'The sun fractures. You see a reflection of Lence in every mirror.' },
        { emoji: '🗡️', text: 'A knight\'s gorget unbuckles on its own. Chivalry is a weight.' },
        { emoji: '👑', text: 'A crown sits on a throne that was empty a moment ago. The claimant is watching.' }
    ],
    viterra: [
        { emoji: '🌳', text: 'A hedge grows where no hedge was before. The boundary has moved.' },
        { emoji: '⚖️', text: 'A legal duel is declared in your name. You have one hour to prepare.' },
        { emoji: '🛡️', text: 'The Queen\'s Justiciar passes by. She does not see you—yet.' }
    ],
    ykrul: [
        { emoji: '🐺', text: 'A wolf howls in the distance. The steppe is counting its debts.' },
        { emoji: '🌾', text: 'A white squall approaches. The wind carries the names of the dead.' },
        { emoji: '⚔️', text: 'A hostage string is cut. A feud rekindles.' }
    ],
    silkstrand: [
        { emoji: '🌊', text: 'The canals run red. The dye-water curse awakens.' },
        { emoji: '🕊️', text: 'A bridge token appears in your pocket. No one knows who left it.' },
        { emoji: '📜', text: 'A contract is voided in invisible ink. You owe nothing—and everything.' }
    ],
    mistlands: [
        { emoji: '🔔', text: 'A bell-line fails. Something steps through the gap.' },
        { emoji: '🧂', text: 'The salt pans turn gray. The wards are weakening.' },
        { emoji: '🌫️', text: 'The mist takes a name. You feel lighter.' }
    ],
    thepyrgos: [
        { emoji: '🔑', text: 'A stair appears where none should be. The Unfinished Stair calls.' },
        { emoji: '📚', text: 'An archive shelf unlocks itself. A forbidden truth is revealed.' },
        { emoji: '🔔', text: 'A bell tolls nine times. The Synod is in session.' }
    ],
    ubral: [
        { emoji: '🪨', text: 'A cairn adds a new stone. The dead have voted.' },
        { emoji: '⚔️', text: 'A guest-right is broken. Blood will answer.' },
        { emoji: '🐎', text: 'A riderless horse appears on the ridge. It waits for you.' }
    ],
    valewood: [
        { emoji: '🌲', text: 'A star-road phases into existence. The forest remembers.' },
        { emoji: '🍃', text: 'A leaf falls upward, pointing to a hidden threshold.' },
        { emoji: '👑', text: 'The Hazel Queen\'s laughter echoes through the trees.' }
    ],
    aelinnel: [
        { emoji: '🔮', text: 'A geas forms on your tongue. Choose your next words carefully.' },
        { emoji: '🌿', text: 'The Green Gate opens at the wrong hour. Roads rewire.' },
        { emoji: '🕊️', text: 'A fae courtier offers a gift. Accepting may cost more than you know.' }
    ],
    aelaerem: [
        { emoji: '🍎', text: 'A ninth cup appears on the table, though no one remembers pouring it.' },
        { emoji: '🐦', text: 'The watch-geese fall silent. Someone is coming.' },
        { emoji: '🌾', text: 'The scarecrow turns to face you. It knows your name.' }
    ],
    aeler: [
        { emoji: '⛏️', text: 'The mountain shifts. A knock in threes echoes from the deep.' },
        { emoji: '🕯️', text: 'A lamplighter\'s wick fails for no reason. The dark is listening.' },
        { emoji: '🌬️', text: 'The air grows thin. Count your breaths, or the pressure will count them for you.' }
    ],
    zakov: [
        { emoji: '🌊', text: 'The tide turns early. The reef is hungry.' },
        { emoji: '💎', text: 'A crystalline shard glows in the dark. The Reaping stirs.' },
        { emoji: '🏴‍☠️', text: 'The Salt Prince raises the levy. Every ship pays.' }
    ],
    kahfagia: [
        { emoji: '🔦', text: 'A beacon gutters. The Admiralty has changed the channel.' },
        { emoji: '🕸️', text: 'A silk thread appears on your rigging. The Spider is watching.' },
        { emoji: '🌊', text: 'The tide turns twice in one day. The sea is unsettled.' }
    ]
};

// ============================================================
// DETERMINISTIC RNG (session-only)
// ============================================================
//
// Deliberately self-contained: the deck's generator is INDEPENDENT of the
// dice engine's. They used to share a localStorage key, which meant that
// reseeding one would silently reseed the other; they are now decoupled.
//
// There is intentionally NO module-load-time localStorage read and NO
// module-load-time write. setDeckSeed() controls the mode for the current
// session only. A demo/static deployment that wants a reproducible deck
// should call setDeckSeed(<constant>) from its own bootstrap script.

const _deckSeedState = { seed: null, prng: null };

class Xorshift128 {
    constructor(seed) {
        this.seed = seed;
        this.state = this._seedToState(seed);
    }
    _seedToState(seed) {
        let s0 = 0, s1 = 0;
        if (typeof seed === 'number') { s0 = seed; s1 = seed + 0x9e3779b97f4a7c15; }
        else if (typeof seed === 'string') {
            let hash = 0;
            for (let i = 0; i < seed.length; i++) {
                hash = ((hash << 5) - hash) + seed.charCodeAt(i);
                hash = hash & hash;
            }
            s0 = hash; s1 = hash + 0x9e3779b97f4a7c15;
        } else {
            s0 = Date.now(); s1 = Date.now() + 0x9e3779b97f4a7c15;
        }
        return { s0: BigInt(s0), s1: BigInt(s1) };
    }
    random() {
        let s0 = this.state.s0, s1 = this.state.s1;
        let x = s1, y = s0;
        x = x ^ (x << BigInt(23));
        x = x ^ (x >> BigInt(17));
        x = x ^ (y ^ (y >> BigInt(26)));
        this.state.s0 = y;
        this.state.s1 = x;
        return Number((x + y) & BigInt(0xFFFFFFFFFFFFFFFF)) / 18446744073709551616;
    }
    randomInt(min, max) { return Math.floor(this.random() * (max - min)) + min; }
    randomIntInclusive(min, max) { return Math.floor(this.random() * (max - min + 1)) + min; }
}

export function getDeckSeed() { return _deckSeedState.seed; }

/**
 * Enable or disable the deck's deterministic RNG for this session.
 * @param {string|null} seed  Pass a seed to enable, null to clear.
 *
 * Does NOT touch localStorage. Persisting the seed across reloads is a
 * deployment-time decision (inject it from your bootstrap), not a runtime
 * side effect of clicking a UI button. Also invalidates the twist offset
 * so the flavour text is regenerated under the new RNG rather than reusing
 * a value drawn under the previous one.
 */
export function setDeckSeed(seed) {
    _deckSeedState.seed = (seed === null || seed === undefined || seed === '') ? null : String(seed);
    _deckSeedState.prng = _deckSeedState.seed ? new Xorshift128(_deckSeedState.seed) : null;
    _cardOffset = null;
    return true;
}

export function generateDeckSeed() {
    try {
        if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
            const array = new Uint32Array(4);
            window.crypto.getRandomValues(array);
            return array.reduce((acc, val) => acc + val.toString(16).padStart(8, '0'), '');
        }
    } catch (e) { /* ignore */ }
    return Date.now().toString(36) + Math.random().toString(36).substring(2, 8);
}

function getDeckRandom() {
    if (_deckSeedState.prng) return _deckSeedState.prng.random();
    try {
        if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
            const array = new Uint32Array(1);
            window.crypto.getRandomValues(array);
            return array[0] / 4294967296;
        }
    } catch (e) { /* ignore */ }
    return Math.random();
}
function getDeckRandomInt(min, max) {
    if (_deckSeedState.prng) return _deckSeedState.prng.randomInt(min, max);
    return Math.floor(getDeckRandom() * (max - min)) + min;
}
function deterministicShuffle(array) {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = getDeckRandomInt(0, i + 1);
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}
function isJokerCard(card) {
    if (!card) return false;
    if (card.isJoker === true) return true;
    if (typeof card.rank === 'string' && card.rank.toLowerCase() === 'joker') return true;
    if (typeof card.suit === 'string' && card.suit.toLowerCase() === 'joker') return true;
    return false;
}

// ============================================================
// RANK MAPPING (numeric ranks → card ranks)
// ============================================================

function mapNumericRank(rank) {
    const num = parseInt(rank, 10);
    if (isNaN(num)) return String(rank);
    if (num >= 2 && num <= 10) return String(num);
    if (num === 11) return 'J';
    if (num === 12) return 'Q';
    if (num === 13) return 'K';
    if (num === 14) return 'A';
    return String(num);
}

// ============================================================
// TAG EXTRACTION HELPERS
// ============================================================

function extractTags(text) {
    if (!text || typeof text !== 'string') return [];
    const tags = [];
    const hashMatches = text.match(/#([A-Za-z0-9_]+)/g);
    if (hashMatches) {
        tags.push(...hashMatches.map(t => t.slice(1).toUpperCase()));
    }
    const capMatches = text.match(/\b([A-Z]{3,})\b/g);
    if (capMatches) {
        tags.push(...capMatches);
    }
    const bracketMatches = text.match(/\[([A-Za-z0-9_]+)\]/g);
    if (bracketMatches) {
        tags.push(...bracketMatches.map(t => t.slice(1, -1).toUpperCase()));
    }
    return [...new Set(tags)];
}

// ============================================================
// STATE
// ============================================================

let container = null;
let deck = [];
let deckHistory = [];
let journalLoaded = false;
let deckBuilt = false;
let drawBusy = false;
let regionGeneration = 0;
let selectedDrawType = '2';
let regionData = null;
let regionNames = [];
let selectedRegion = null;
let isInitialized = false;
let regionChangeCallbacks = [];

// Twist offset: a per-session salt that varies the fifth card's flavour
// text. Computed LAZILY on first use so it always reflects whichever RNG
// mode is active at the moment of the first draw -- previously it was
// computed at module load, before a seed could possibly have been set, so
// the twist stayed crypto-random even when the shuffle was reproducible.
let _cardOffset = null;
function getCardOffset() {
    if (_cardOffset === null) {
        _cardOffset = getDeckRandomInt(0, 1000);
    }
    return _cardOffset;
}

// ============================================================
// REGION DATA CACHE
// ============================================================

const regionDataCache = new Map();

function createFallbackData(regionName) {
    return {
        name: regionName,
        description: `${regionName} – A region of Fate's Edge. (Using fallback data)`,
        hearts: { "A": "A matter of loyalty or love arises." },
        spades: { "A": "A conflict or struggle emerges." },
        clubs: { "A": "A physical challenge or obstacle appears." },
        diamonds: { "A": "A resource, treasure, or opportunity is found." }
    };
}

// ============================================================
// FETCH REGION DATA (with caching)
// ============================================================

async function fetchRegionData(regionName) {
    if (regionDataCache.has(regionName)) {
        console.log(`[Decks] Using cached data for ${regionName}`);
        return regionDataCache.get(regionName);
    }

    const slug = getRegionSlug(regionName);
    const path = `${REGION_DIR}/${slug}.json`;

    try {
        const res = await fetch(path);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = await res.json();
        const data = transformRegionData(raw);
        regionDataCache.set(regionName, data);
        console.log(`[Decks] Loaded region data for ${regionName}`);
        return data;
    } catch (e) {
        console.warn(`[Decks] Could not load ${regionName}, using fallback.`, e);
        const fallback = createFallbackData(regionName);
        regionDataCache.set(regionName, fallback);
        showToast(i18nText("feature.decks.couldNotLoadRegionValueUsingFallback", { value0: regionName }, "⚠️ Could not load region \"{{value0}}\". Using fallback."), 'warning');
        return fallback;
    }
}

// ============================================================
// RICH TEXT RENDERING
// ============================================================

const RICH_TEXT_ALLOWED_TAGS = ['em', 'strong', 'i', 'b'];

function escHtmlLocal(text) {
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeKeepingAllowedTags(text) {
    const stashed = [];
    const tagPattern = new RegExp(`</?(?:${RICH_TEXT_ALLOWED_TAGS.join('|')})>`, 'gi');
    const withPlaceholders = String(text).replace(tagPattern, (match) => {
        stashed.push(match);
        return `\u0000${stashed.length - 1}\u0000`;
    });
    let escaped = escHtmlLocal(withPlaceholders);
    escaped = escaped.replace(/\u0000(\d+)\u0000/g, (_, i) => stashed[Number(i)]);
    return escaped;
}

function renderBracketChips(html) {
    // The detail may itself hold one bracketed group, such as a timer size
    // ("start a **Smuggler's Hunt [4]** timer"); stopping at that inner "]"
    // would cut the chip, and any <strong> inside it, in half.
    return html.replace(/\[([A-Za-z][A-Za-z ]{0,20}):\s*((?:[^\[\]]|\[[^\[\]]*\])+)\]/g, (match, label, detail) => `
        <span style="display:inline-block;margin:0.15rem 0.25rem 0.15rem 0;padding:0.05rem 0.5rem;background:var(--bg4);border-radius:10px;border-inline-start:2px solid var(--gold);font-size:0.85em;">
            <strong style="color:var(--gold);">${label}:</strong> ${detail}
        </span>
    `);
}

function renderMarkdownBold(html) {
    return html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

function renderCardText(text) {
    if (!text) return '';
    // NEW: prefer DOMPurify when it's loaded (window.DOMPurify) -- our own
    // escapeKeepingAllowedTags() below is safe for the STATIC,
    // developer-authored region JSON this renders today, but isn't a
    // substitute for a real sanitizer once GMs can upload their own custom
    // region data (see the region-upload roadmap note). To enable, load
    // DOMPurify before this script (e.g. a <script src="https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.1.6/purify.min.js">
    // tag, or `npm install dompurify` and import it) -- nothing else here
    // needs to change once window.DOMPurify exists. Only the escaping step
    // is replaced; markdown-bold/bracket-chip rendering still runs
    // afterward exactly like the legacy path.
    if (typeof window !== 'undefined' && window.DOMPurify) {
        const sanitized = window.DOMPurify.sanitize(String(text), {
            ALLOWED_TAGS: RICH_TEXT_ALLOWED_TAGS,
            ALLOWED_ATTR: [],
        });
        return renderBracketChips(renderMarkdownBold(sanitized));
    }
    return renderBracketChips(renderMarkdownBold(escapeKeepingAllowedTags(text)));
}

function renderSynthesisHtml(text) {
    if (!text) return '';
    const paragraphs = String(text).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
    return paragraphs.map(p => `<p style="margin:0.4rem 0;line-height:1.5;">${renderCardText(p)}</p>`).join('');
}

// ============================================================
// HELPERS
// ============================================================

export function getRegionSlug(name) {
    return name.toLowerCase().replace(/[\s-]/g, '_').replace(/[^a-z0-9_]/g, '');
}

export function transformRegionData(raw) {
    if (!raw) return null;

    if (raw.hearts && raw.spades && raw.clubs && raw.diamonds && typeof raw.hearts === 'object') {
        return raw;
    }

    const transformed = {
        name: raw.title || raw.id || 'Unknown',
        tagline: (raw.overview && raw.overview.tagline) || '',
        description: '',
        spades: {},
        hearts: {},
        clubs: {},
        diamonds: {},
        // GM guidance for the draws whose adjudication is otherwise
        // undefined -- riddles with no stated answer, prices with no rate,
        // consequences an entry names and never defines. Kept beside the
        // card meanings rather than inside them: this is advice to the
        // person running the table, not a description of the card, and it
        // is often several paragraphs. Authored in the docs repo
        // (reference/generators/data/esoteric-entries.json).
        gmNotes: { spades: {}, hearts: {}, clubs: {}, diamonds: {} },
        // The whole Hearts record for each rank, for the NPC wizard: the
        // meaning string above flattens what they want, carry and owe.
        heartsCards: {},
        tags: [],
        metadata: { source_file: raw.id || 'unknown' }
    };

    if (raw.overview) {
        let desc = '';

        // "At a Glance" facts — grouped in a titled box (.region-box, styled
        // in css/app.css) instead of a run of identical <p><strong> lines,
        // so the region description reads as structured reference material
        // rather than a flat wall of text. Genre/Mood are short tags and fit
        // that box; starting_location is always a full narrative paragraph
        // (every region file runs 400-800+ chars there) so it gets its own
        // heading + prose block instead of being crammed into a fact row.
        const facts = [];
        if (raw.overview.genre) facts.push(['Genre', raw.overview.genre]);
        if (raw.overview.mood) facts.push(['Mood', raw.overview.mood]);
        if (facts.length) {
            desc += `<div class="region-box"><div class="region-box-title" data-i18n="feature.decks.atAGlance">At a Glance</div><div class="region-box-content">` +
                facts.map(([label, value]) => `<div class="region-section"><span class="region-label">${label}:</span> <span class="region-desc">${escHtmlLocal(value)}</span></div>`).join('') +
                `</div></div>`;
        }
        if (raw.overview.starting_location) {
            desc += `<h4 class="region-section-heading" data-i18n="feature.decks.startingLocation">Starting Location</h4>` +
                String(raw.overview.starting_location).split(/\n\s*\n/).map(paragraph => `<p>${escHtmlLocal(paragraph)}</p>`).join('');
        }

        if (raw.overview.lore) {
            if (raw.overview.lore.history) {
                desc += `<h4 class="region-section-heading" data-i18n="feature.decks.history_1jdz2">History</h4>` +
                    String(raw.overview.lore.history).split(/\n\s*\n/).map(paragraph => `<p>${escHtmlLocal(paragraph)}</p>`).join('');
            }
            if (raw.overview.lore.first_notice) desc += `<div class="region-section"><span class="region-label" data-i18n="feature.decks.whatYouNoticeFirst">What you notice first:</span> <span class="region-desc">${escHtmlLocal(raw.overview.lore.first_notice)}</span></div>`;
            // Called out (gold accent bar, same treatment as an "At N
            // segments:" timer note) since it's the one line a GM most
            // needs to not miss while skimming.
            if (raw.overview.lore.rule_that_kills) desc += `<p class="region-note">⚠️ Rule that kills: ${escHtmlLocal(raw.overview.lore.rule_that_kills)}</p>`;
        }
        if (raw.overview.gm_guidance) desc += `<h4 class="region-section-heading" data-i18n="feature.decks.runningThisRegion">Running this region</h4>${String(raw.overview.gm_guidance).split(/\n\s*\n/).map(paragraph => `<p>${escHtmlLocal(paragraph)}</p>`).join('')}`;
        transformed.description = desc;
        const text = JSON.stringify(raw.overview);
        transformed.tags = extractTags(text);
    }

    const suitMap = {
        spades: 'places',
        hearts: 'people_and_factions',
        clubs: 'complications',
        diamonds: 'rewards'
    };

    for (const suit of SUITS) {
        const key = suitMap[suit];
        const items = raw[key];
        if (!items || !Array.isArray(items)) continue;
        for (const card of items) {
            const rawRank = String(card.rank || '');
            if (!rawRank) continue;
            const rankKey = mapNumericRank(rawRank);

            let meaning = `${card.title || 'Untitled'}: ${card.description || ''}`;
            if (Array.isArray(card.leverage_types)) meaning += ` [Leverage: ${card.leverage_types.join(' / ')}]`;
            if (card.flavor) meaning += ` <em>${card.flavor}</em>`;
            if (card.mechanical_hook) meaning += ` [Mechanic: ${card.mechanical_hook}]`;
            if (card.what_they_carry) meaning += ` [Carries: ${card.what_they_carry}]`;
            if (card.what_they_ask) meaning += ` [Asks: ${card.what_they_ask}]`;
            if (card.debt) meaning += ` [Bound by: ${card.debt}]`;
            if (card.price) meaning += ` [Price: ${card.price}]`;
            if (card.curse_cost) meaning += ` [Cost: ${card.curse_cost}]`;
            if (card.gm_note) transformed.gmNotes[suit][rankKey] = card.gm_note;
            transformed[suit][rankKey] = meaning;
            if (suit === 'hearts') transformed.heartsCards[rankKey] = { ...card, rank: rankKey };

            const tags = [];
            if (card.subtitle) tags.push(card.subtitle);
            if (card.tags && Array.isArray(card.tags)) tags.push(...card.tags);
            const cardText = JSON.stringify(card);
            const cardTags = extractTags(cardText);
            tags.push(...cardTags);
            for (const tag of tags) {
                const clean = tag.replace(/[\[\]]/g, '').trim().toUpperCase();
                if (clean) transformed.tags.push(clean);
            }
        }
    }

    const extraFields = ['ninth_taboo', 'lore_echoes', 'superstitions', 'additional_features'];
    for (const field of extraFields) {
        if (raw[field]) {
            const text = JSON.stringify(raw[field]);
            const tags = extractTags(text);
            transformed.tags.push(...tags);
        }
    }

    transformed.tags = [...new Set(transformed.tags)].filter(t => t && t.length > 0);

    transformed.metadata = {
        source_file: raw.id || 'unknown',
        version: raw.version || '1.0.0',
        type: raw.type || 'generator'
    };

    return transformed;
}

// ============================================================
// CARD MEANING LOOKUP (with rich fallback)
// ============================================================

function getCardMeaningFromRegion(suit, rank, regionData) {
    const suitKey = suit;
    const obj = regionData[suitKey];
    const rankName = RANK_NAMES[rank] || rank;
    const suitName = SUIT_NAMES[suit] || suit;
    const archetype = SUIT_ARCHETYPES[suit] || { label: 'Element', desc: 'a force' };
    const tierInfo = RANK_TIERS[rank] || { tier: 'Minor', segments: 4 };

    if (!obj || !obj[rank]) {
        const tier = tierInfo.tier;
        const segments = tierInfo.segments;
        return `${rankName} of ${suitName} (${archetype.label} – ${tier}): A ${archetype.label.toLowerCase()} arises. ${archetype.desc}. This card suggests a ${tier.toLowerCase()} influence${suit === 'clubs' ? ` (${segments}-segment pressure clock)` : ''}.`;
    }

    const specific = obj[rank];
    const tier = tierInfo.tier;
    const segments = tierInfo.segments;
    return `${rankName} of ${suitName} (${archetype.label} – ${tier}): ${specific}${suit === 'clubs' ? ` (${segments}-segment pressure clock)` : ''}.`;
}

/**
 * The GM note for a drawn card, if this entry has one. Most do not: these
 * are attached to the two or three draws per region whose flavour line is
 * really an instruction ("the riddles have no answer -- only a choice") and
 * which otherwise leave the GM to invent both a price and a consequence.
 */
function getGmNoteFromRegion(suit, rank, regionData) {
    if (!regionData || !regionData.gmNotes) return null;
    const bucket = regionData.gmNotes[suit];
    if (!bucket) return null;
    return bucket[rank] || null;
}

/**
 * Render a GM note as its own collapsible block. Closed by default -- a GM
 * scanning four drawn cards wants the meanings first, and the advice when
 * they have decided which card they are actually running.
 */
function renderGmNote(note, { compact = false, heading = null } = {}) {
    if (!note) return '';
    const paragraphs = String(note).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
        .map(p => `<p style="margin:0.35rem 0;line-height:1.55;">${renderCardText(p)}</p>`).join('');
    return `
        <details class="deck-gm-note" style="margin-top:0.4rem;background:var(--bg3);border:1px solid var(--border);border-inline-start:3px solid var(--gold);border-radius:var(--radius-sm, 6px);">
            <summary style="cursor:pointer;padding:${compact ? '0.3rem 0.5rem' : '0.4rem 0.7rem'};color:var(--gold);font-size:${compact ? '0.72rem' : '0.78rem'};font-weight:600;letter-spacing:0.03em;text-transform:uppercase;list-style:none;">
                Running this draw
                <span style="color:var(--text3);font-weight:400;text-transform:none;letter-spacing:0;">${heading ? ` — ${escHtmlLocal(heading)}` : ' — GM guidance'}</span>
            </summary>
            <div style="padding:0 ${compact ? '0.5rem' : '0.7rem'} 0.5rem;color:var(--text2);font-size:${compact ? '0.8rem' : '0.88rem'};">${paragraphs}</div>
        </details>`;
}

/**
 * The flavour text for the fifth card of a Crown Spread. Its suit+rank
 * are hashed together with a per-session offset; identical spreads within
 * the same session produce identical twists, and a seeded session is
 * replayable. Note that the fifth card is an ordinary draw -- it may or
 * may not be a Joker, and the text labels it accordingly.
 */
function getWildcardMeaning(card, regionData) {
    const twists = DEFAULT_TWISTS;
    const seed = (card?.suit || 'joker') + (card?.rank || '') + getCardOffset() + 999;
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
        hash = ((hash << 5) - hash) + seed.charCodeAt(i);
        hash = hash & hash;
    }
    const idx = Math.abs(hash) % twists.length;
    const isJoker = isJokerCard(card);
    const cardName = isJoker ? 'Joker' : `${card?.rankName || card?.rank || '?'} of ${card?.suitName || card?.suit || '?'}`;
    return `✨ Twist (${cardName}): ${twists[idx]}`;
}

function getAceEffect(region, card) {
    const regionKey = region ? region.toLowerCase() : 'generic';
    let effects = ACE_EFFECTS[regionKey];
    if (!effects) {
        const match = Object.keys(ACE_EFFECTS).find(key =>
            key !== 'generic' && regionKey.includes(key)
        );
        if (match) effects = ACE_EFFECTS[match];
    }
    if (!effects) effects = ACE_EFFECTS.generic;
    const seed = (card?.suit || '') + (card?.rank || '') + 'deck';
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
        hash = ((hash << 5) - hash) + seed.charCodeAt(i);
        hash = hash & hash;
    }
    const idx = Math.abs(hash) % effects.length;
    return effects[idx];
}

function drawOneOfEachSuit() {
    const suits = ['hearts', 'spades', 'clubs', 'diamonds'];
    const cards = [];
    if (deck.length < 4) buildDeck();
    for (const suit of suits) {
        let index = -1;
        for (let i = 0; i < deck.length; i++) {
            if (deck[i].suit === suit && !isJokerCard(deck[i])) {
                index = i;
                break;
            }
        }
        if (index === -1) {
            buildDeck();
            return drawOneOfEachSuit();
        }
        cards.push(deck.splice(index, 1)[0]);
    }
    return cards;
}

// ============================================================
// CROWN SPREAD INTERPRETATION
// ============================================================

function interpretCrownCard(card, position, regionData) {
    if (isJokerCard(card)) {
        return {
            title: '🃏 Joker — The Wildcard',
            description: 'The unexpected. The impossible. A force that does not follow the rules.',
            regionMeaning: null,
            gmNote: null
        };
    }
    const regionMeaning = getCardMeaningFromRegion(card.suit, card.rank, regionData);
    const gmNote = getGmNoteFromRegion(card.suit, card.rank, regionData);
    const rankName = RANK_NAMES[card.rank] || card.rank;
    const suitName = SUIT_NAMES[card.suit];
    const suitSymbol = SUIT_SYMBOLS[card.suit];
    const color = SUIT_COLORS[card.suit];
    const positionFraming = {
        root: `This is what has been growing beneath the surface—the root of the matter.`,
        crest: `This is what is gathering strength—the rising force you cannot ignore.`,
        crown: `This is the shape of the storm that awaits—the confrontation you must face.`,
        left: `This is what anchors you—the bond, ally, or resource that will see you through.`
    };
    const description = `${positionFraming[position.key]}\n\n${regionMeaning}`;
    return {
        title: `${suitSymbol} ${rankName} of ${suitName}`,
        description, regionMeaning, gmNote, suit: card.suit, rank: card.rank, color, symbol: suitSymbol
    };
}

function synthesiseCrownSpread(mainCards, wildcard, regionData) {
    const positions = CROWN_POSITIONS;
    const positionCards = mainCards.map((card, i) => {
        const pos = positions[i];
        const interpretation = interpretCrownCard(card, pos, regionData);
        return {
            ...interpretation,
            position: pos,
            card: card,
            isJoker: isJokerCard(card),
            rankName: isJokerCard(card) ? 'Joker' : RANK_NAMES[card.rank],
            suitName: isJokerCard(card) ? '' : SUIT_NAMES[card.suit]
        };
    });

    const cardsHtml = positionCards.map(p => `
        <div class="crown-card" style="display:flex;flex-direction:column;align-items:center;gap:0.3rem;min-width:80px;">
            <div style="background:var(--bg3);border:2px solid ${p.isJoker ? 'var(--gold)' : p.color};border-radius:var(--radius);padding:0.4rem;text-align:center;width:70px;height:100px;display:flex;flex-direction:column;align-items:center;justify-content:center;${p.isJoker ? 'box-shadow: 0 0 15px rgba(212,175,55,0.3);' : ''}">
                <div style="font-size:0.7rem;color:var(--text3);">${p.position.icon}</div>
                <div style="font-size:1.8rem;color:${p.isJoker ? 'var(--gold)' : p.color};">${p.isJoker ? '🃏' : p.symbol}</div>
                <div style="font-size:0.6rem;color:var(--text2);">${p.isJoker ? 'Joker' : p.rankName}</div>
            </div>
            <div style="font-size:0.6rem;color:var(--text3);text-align:center;max-width:80px;">${p.position.label}</div>
        </div>
    `).join('');

    // The fifth card is an ordinary draw from the deck. It is NOT guaranteed
    // to be a Joker, and the display should not pretend otherwise. Derive
    // colour/symbol/rank/suit from the actual card so a Seven of Clubs
    // renders as a Seven of Clubs, not a 🃏.
    const _wfIsJoker = isJokerCard(wildcard);
    const _wfColor = _wfIsJoker
        ? 'var(--gold)'
        : (wildcard.color || SUIT_COLORS[wildcard.suit] || 'var(--gold)');
    const _wfSymbol = _wfIsJoker
        ? '🃏'
        : (wildcard.symbol || SUIT_SYMBOLS[wildcard.suit] || '?');
    const _wfRank = _wfIsJoker
        ? 'Joker'
        : (wildcard.rankName || wildcard.rank || '?');
    const _wfSuit = _wfIsJoker
        ? ''
        : (wildcard.suitName || SUIT_NAMES[wildcard.suit] || '');

    const wildcardDisplay = `
        <div class="crown-card twist" style="display:flex;flex-direction:column;align-items:center;gap:0.3rem;min-width:80px;">
            <div style="background:var(--bg3);border:2px solid ${_wfColor};border-radius:var(--radius);padding:0.4rem;text-align:center;width:70px;height:100px;display:flex;flex-direction:column;align-items:center;justify-content:center;${_wfIsJoker ? 'box-shadow: 0 0 20px rgba(212,175,55,0.4);animation:pulse-gold 1.5s ease-in-out infinite;' : ''}">
                <div style="font-size:0.7rem;color:var(--text3);">🌟</div>
                <div style="font-size:1.8rem;color:${_wfColor};">${_wfSymbol}</div>
                <div style="font-size:0.6rem;color:${_wfColor};">${_wfRank}</div>
            </div>
            <div style="font-size:0.6rem;color:var(--text3);text-align:center;max-width:80px;">${_wfSuit ? `${_wfSuit}<br>` : ''}Twist</div>
        </div>
    `;

    const horizontalLayout = `
        <div style="display:flex;justify-content:center;gap:0.5rem;padding:0.5rem;overflow-x:auto;flex-wrap:nowrap;">
            ${cardsHtml}
            <div style="display:flex;align-items:center;color:var(--text3);font-size:1.5rem;padding:0 0.2rem;">+</div>
            ${wildcardDisplay}
        </div>
    `;

    const verticalLayout = positionCards.map(p => `
        <div style="display:grid;grid-template-columns:100px 1fr;gap:0.5rem;padding:0.5rem;background:var(--bg2);border-radius:var(--radius);margin-bottom:0.3rem;border-inline-start:4px solid ${p.isJoker ? 'var(--gold)' : p.color};">
            <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;">
                <div style="font-size:1.5rem;color:${p.isJoker ? 'var(--gold)' : p.color};">${p.isJoker ? '🃏' : p.symbol}</div>
                <div style="font-size:0.8rem;font-weight:600;color:var(--gold);">${p.isJoker ? 'Joker' : p.rankName}</div>
                <div style="font-size:0.65rem;color:var(--text3);">${p.position.icon} ${p.position.label}</div>
            </div>
            <div style="display:flex;flex-direction:column;justify-content:center;">
                <div style="font-size:0.8rem;color:var(--text2);font-weight:600;">${p.position.label}</div>
                <div style="font-size:0.85rem;color:var(--text);line-height:1.4;">${renderCardText(p.regionMeaning || p.description)}</div>
                ${renderGmNote(p.gmNote, { compact: true })}
            </div>
        </div>
    `).join('');

    const wildcardMeaning = getWildcardMeaning(wildcard, regionData);
    const wildcardVertical = `
        <div style="display:grid;grid-template-columns:100px 1fr;gap:0.5rem;padding:0.5rem;background:var(--bg2);border-radius:var(--radius);margin-top:0.3rem;border-inline-start:4px solid ${_wfColor};">
            <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;">
                <div style="font-size:1.5rem;color:${_wfColor};">${_wfSymbol}</div>
                <div style="font-size:0.8rem;font-weight:600;color:${_wfColor};">${_wfRank}</div>
                <div style="font-size:0.65rem;color:var(--text3);">🌟 Twist</div>
            </div>
            <div style="display:flex;flex-direction:column;justify-content:center;">
                <div style="font-size:0.8rem;color:var(--text2);font-weight:600;">Twist</div>
                <div style="font-size:0.85rem;color:var(--text);line-height:1.4;">${renderCardText(wildcardMeaning)}</div>
            </div>
        </div>
    `;

    let synthesis = `The Crown Spread reveals a story of tension and consequence.\n\n`;
    synthesis += `🌱 Root: ${positionCards[0].regionMeaning || positionCards[0].description}\n\n`;
    synthesis += `🏔️ Crest: ${positionCards[1].regionMeaning || positionCards[1].description}\n\n`;
    synthesis += `👑 Crown: ${positionCards[2].regionMeaning || positionCards[2].description}\n\n`;
    synthesis += `🤝 Left Hand: ${positionCards[3].regionMeaning || positionCards[3].description}\n\n`;
    synthesis += `${wildcardMeaning}`;

    const timer = getTimerFromClubCard(mainCards.find(card => card.suit === 'clubs'));

    if (timer) {
        synthesis += `\n\n⏱️ The Club (${timer.card}) sets a timer of ${timer.segments} segments—a pressure that will build until it breaks.`;
    } else {
        synthesis += '\n\n⏱️ No Club was drawn, so this spread sets no timer.';
    }

    const details = `
        <div class="crown-horizontal" style="margin-bottom:0.8rem;">
            ${horizontalLayout}
            <div style="text-align:center;font-size:0.7rem;color:var(--text3);margin-top:0.3rem;">
                Click a card below to see its meaning
            </div>
        </div>
        <div class="crown-vertical" style="border-top:1px solid var(--border);padding-top:0.8rem;">
            <div style="font-size:0.8rem;font-weight:600;color:var(--text2);margin-bottom:0.3rem;">📖 Card Meanings</div>
            ${verticalLayout}
            ${wildcardVertical}
        </div>
    `;

    return {
        synthesis, details, timer,
        positions: positionCards, wildcard: wildcardMeaning,
        horizontalLayout, verticalLayout
    };
}

// ============================================================
// REGION CHANGE HANDLER
// ============================================================

/**
 * Region state is owned by this module but CONSUMED by GM Tools, which
 * imports getSelectedRegion/getRegionData/getRegionNames/onRegionChange
 * from here. It used to be initialized only inside render() — i.e. only
 * once someone actually opened the Decks tab. A GM who went straight to
 * GM Tools got an empty region list, a null selectedRegion, and
 * "No region data loaded." on every quick-draw.
 *
 * ensureRegionsReady() is that initialization, lifted out of render()
 * and made callable from anywhere. It memoizes the promise rather than a
 * boolean so two callers racing (GM Tools rendering while Decks is
 * loading) share one discovery pass instead of running two.
 */
let regionInitPromise = null;

export function ensureRegionsReady() {
    if (!journalLoaded) {
        const journal = getState().deckJournal;
        deckHistory = Array.isArray(journal) ? journal.filter(e => e && typeof e === 'object') : [];
        journalLoaded = true;
    }
    if (!regionInitPromise) {
        regionInitPromise = (async () => {
            regionNames = await initializeRegions(REGION_DIR);
            if (!selectedRegion && regionNames.length > 0) {
                await applyRegion(regionNames[0], { silent: true });
            }
            return [...regionNames];
        })().catch(err => {
            // A failed discovery must not poison the cache forever — the
            // next caller should get to try again.
            regionInitPromise = null;
            throw err;
        });
    }
    return regionInitPromise;
}

/**
 * Select a region and load its data. DOM-free on purpose: the previous
 * implementation lived inside the <select>'s change handler, so
 * setSelectedRegion() called from GM Tools set the region NAME and then
 * returned early because #deck-region-select wasn't in the document.
 * selectedRegion moved; regionData did not. GM Tools then drew cards and
 * read their meanings out of the PREVIOUS region's table — silently, and
 * only when Decks happened not to be rendered.
 */
async function applyRegion(regionName, { silent = false } = {}) {
    if (!regionName) return null;
    const generation = ++regionGeneration;
    selectedRegion = regionName;
    const data = await fetchRegionData(regionName);
    if (generation !== regionGeneration) return null;
    regionData = data;
    if (!silent) {
        regionChangeCallbacks.forEach(cb => {
            try { cb(regionName, data); } catch (e) { /* a bad subscriber must not break the region */ }
        });
    }
    return data;
}

async function handleRegionChange() {
    const select = document.getElementById('deck-region-select');
    if (!select) return;
    const regionName = select.value;
    const descEl = document.getElementById('region-description');
    const headerEl = document.getElementById('region-header');

    if (!regionName) {
        regionGeneration++; selectedRegion = null; regionData = null;
        if (descEl) descEl.textContent = i18nText("feature.decks.selectARegionToDisplayItsDescription", null, "Select a region to display its description.");
        if (headerEl) headerEl.innerHTML = '';
        return;
    }

    const data = await applyRegion(regionName);
    if (!data || selectedRegion !== regionName) return;

    // The dropdown itself can only show a slug-derived name (e.g. "Acasia"),
    // cheaply, without fetching every region file just to populate a list.
    // Once a region's actual JSON is in hand, though, show its full evocative
    // title and one-line tagline up front -- previously the tagline was
    // buried as the first line inside the long, scrolling description panel
    // below, easy to miss entirely.
    if (headerEl) {
        const title = data && data.name;
        const tagline = data && data.tagline;
        headerEl.innerHTML = (title || tagline)
            ? `<div style="display:flex;flex-direction:column;gap:0.15rem;">
                ${title ? `<div style="font-size:1.1rem;font-weight:700;color:var(--gold);">${escHtmlLocal(title)}</div>` : ''}
                ${tagline ? `<div style="font-size:0.9rem;font-style:italic;color:var(--text2);">${escHtmlLocal(tagline)}</div>` : ''}
              </div>`
            : '';
    }

    if (descEl) {
        if (data && data.description) {
            // Rich "generator"-schema regions arrive with clean, already-built
            // HTML (see transformRegionData). Legacy blob regions carry raw
            // LaTeX-ish markup that still needs parseRegionDescription.
            const isPreBuilt = data.metadata && data.metadata.type === 'generator';
            descEl.innerHTML = isPreBuilt ? data.description : parseRegionDescription(data.description);
        } else {
            descEl.innerHTML = '<span style="color:var(--text2);">No description available.</span>';
        }
    }
    // The subscriber fan-out happens inside applyRegion() so that a
    // region chosen from GM Tools notifies exactly as one chosen here does.
}

// ============================================================
// RENDER (with role‑based access control)
// ============================================================

export async function render(el) {
    container = el;

    container.innerHTML = `
        <div class="decks-header">
            <h1 class="page-title" data-i18n="feature.decks.deckOfConsequences">🃏 Deck of Consequences</h1>
            <p class="page-sub" data-i18n="feature.decks.loadingRegions">Loading regions...</p>
        </div>
        <div style="display:flex;justify-content:center;padding:2rem;">
            <span style="color:var(--text2);">📂 Discovering available regions…</span>
        </div>
    `;

    // ─── Use shared initialization ────────────────────────────
    regionNames = await ensureRegionsReady();

    if (container !== el) return;
    const { accessible } = getFeatureAccess('decks');
    container.innerHTML = renderDeckWorkspace(regionNames, accessible, _deckSeedState.seed);
    if (!journalLoaded) {
        const journal = getState().deckJournal;
        deckHistory = Array.isArray(journal) ? journal.filter(e => e && typeof e === 'object') : [];
        journalLoaded = true;
    }
    if (!deckBuilt) buildDeck();
    updateDeckCount();
    renderDeckHistory();
    attachEvents();
    const drawType = document.getElementById('deck-draw-type');
    if (drawType) drawType.value = selectedDrawType;
    updateSpreadDescription();
    if (accessible) restoreLastReading();
    document.getElementById('deck-history-search')?.addEventListener('input', renderDeckHistory);

    const select = document.getElementById('deck-region-select');
    if (select) {
        select.addEventListener('change', handleRegionChange);
        // Reflect the region already in effect. This used to force
        // regionNames[0] on every render, so navigating away from Decks
        // and back — or opening Decks after choosing a region in GM Tools
        // — silently threw the GM's choice away and reset to Acasia.
        const current = selectedRegion && regionNames.includes(selectedRegion)
            ? selectedRegion
            : regionNames[0];
        if (current) {
            select.value = current;
            await handleRegionChange();
        }
    }

    const seedRegenerate = document.getElementById('deck-seed-regenerate');
    if (seedRegenerate) {
        seedRegenerate.addEventListener('click', function() {
            const newSeed = generateDeckSeed();
            // setDeckSeed() invalidates the twist offset internally and
            // does not touch localStorage. The deck's seed is session-only,
            // and must never touch the dice engine's persistence key.
            if (!getFeatureAccess('decks').accessible || drawBusy) return;
            setDeckSeed(newSeed);
            lastDrawResults = null; buildDeck();
            render(container);
            showToast(i18nText("feature.decks.newDeckSeedGeneratedValue", { value0: newSeed.substring(0, 8) }, "🎲 New deck seed generated: {{value0}}..."), 'success');
        });
    }

    const seedClear = document.getElementById('deck-seed-clear');
    if (seedClear) {
        seedClear.addEventListener('click', function() {
            if (confirm(i18nText("feature.decks.clearTheDeterministicSeedThisWillUse", null, "Clear the deterministic seed? This will use cryptographic RNG instead."))) {
                if (!getFeatureAccess('decks').accessible || drawBusy) return;
                setDeckSeed(null);
                lastDrawResults = null; buildDeck();
                render(container);
                showToast(i18nText("feature.decks.deckSeedClearedUsingCryptographicRNG", null, "🧹 Deck seed cleared. Using cryptographic RNG."), 'info');
            }
        });
    }

    const refreshBtn = document.getElementById('deck-refresh-regions');
    if (refreshBtn) {
        refreshBtn.addEventListener('click', async function() {
            localStorage.removeItem('fates-edge-region-cache');
            regionDataCache.clear();
            regionNames = await initializeRegions(REGION_DIR);
            const select = document.getElementById('deck-region-select');
            if (select) {
                const currentVal = select.value;
                select.innerHTML = '<option value="">— Select Region —</option>';
                regionNames.forEach(name => {
                    const opt = document.createElement('option');
                    opt.value = name;
                    opt.textContent = name;
                    select.appendChild(opt);
                });
                if (currentVal && regionNames.includes(currentVal)) {
                    select.value = currentVal;
                } else if (regionNames.length > 0) {
                    select.value = regionNames[0];
                }
                await handleRegionChange();
                const countSpan = document.getElementById('deck-region-count');
                if (countSpan) countSpan.textContent = i18nText("feature.decks.valueRegions", { value0: regionNames.length }, "({{value0}} regions)");
                showToast(i18nText("feature.decks.regionListRefreshed", null, "🗺️ Region list refreshed."), 'success');
            }
        });
    }

    isInitialized = true;
}

// ============================================================
// DECK BUILDING & DRAWING (unchanged)
// ============================================================

function buildDeck() {
    deckBuilt = true;
    deck = [];
    for (const suit of SUITS) {
        for (const rank of RANKS) {
            deck.push({
                suit, rank,
                symbol: SUIT_SYMBOLS[suit],
                color: SUIT_COLORS[suit],
                suitName: SUIT_NAMES[suit],
                rankName: RANK_NAMES[rank] || rank,
                isJoker: false
            });
        }
    }
    deck.push({ suit: 'joker', rank: 'Red', symbol: '🃏', color: '#d4af37', isJoker: true, suitName: 'Joker', rankName: 'Red' });
    deck.push({ suit: 'joker', rank: 'Black', symbol: '🃏', color: '#d4af37', isJoker: true, suitName: 'Joker', rankName: 'Black' });

    deck = deterministicShuffle(deck);
    updateDeckCount();
    console.log('🔀 Deck shuffled, total cards:', deck.length, _deckSeedState.seed ? '(deterministic)' : '(random)');

    if (typeof logRecordingEvent === 'function') {
        logRecordingEvent('deck_shuffle', `Deck shuffled. ${deck.length} cards remaining.`);
    }
}

function updateDeckCount() {
    const el = document.getElementById('deck-cards-remaining');
    if (el) el.textContent = i18nText("feature.decks.valueCards", { value0: deck.length }, "{{value0}} cards");
}

function updateSpreadDescription() {
    const type = document.getElementById('deck-draw-type')?.value;
    const descEl = document.getElementById('spread-description');
    if (!descEl) return;
    if (type === 'crown') {
        descEl.textContent = i18nText("feature.decks.crownSpread4CardsRootCrestCrown", null, "👑 Crown Spread: 4 cards (Root, Crest, Crown, Left Hand) + 1 twist card. Each card draws from the selected region's deck.");
    } else if (type === '2') {
        descEl.textContent = i18nText("feature.decks.twoDrawsAComplicationWithAnAdditional", null, "Two draws: a complication with an additional twist.");
    } else if (type === '3') {
        descEl.textContent = i18nText("feature.decks.threeDrawsAChainOfConsequences", null, "Three draws: a chain of consequences.");
    } else {
        descEl.textContent = i18nText("feature.decks.singleDrawOneFocusedConsequence", null, "Single draw: one focused consequence.");
    }
}

let lastDrawResults = null;

export async function drawConsequence() {
    if (drawBusy) return;
    drawBusy = true;
    const button = document.getElementById('deck-draw-btn');
    if (button) button.disabled = true;
    try { await performConsequenceDraw(); }
    finally { drawBusy = false; if (button?.isConnected) button.disabled = false; }
}
async function performConsequenceDraw() {
    await ensureRegionsReady();
    // Extra safety – this should not be called if UI is disabled, but keep it.
    const { accessible } = getFeatureAccess('decks');
    if (!accessible) {
        showToast(i18nText("feature.decks.onlyTheGMCanDrawCards", null, "Only the GM can draw cards."), 'error');
        return;
    }

    if (!selectedRegion) {
        showToast(i18nText("feature.decks.pleaseSelectARegionFirst", null, "Please select a region first."), 'error');
        return;
    }
    const drawRegion = selectedRegion;
    const data = await fetchRegionData(drawRegion);
    if (!data || selectedRegion !== drawRegion || !getFeatureAccess('decks').accessible) return;

    const type = document.getElementById('deck-draw-type')?.value || '1';
    if (!['1','2','3','crown'].includes(type)) return;
    selectedDrawType = type;
    let cards = [];
    let isCrown = false;

    if (type === 'crown') {
        isCrown = true;
        if (deck.length < 5) {
            showToast(i18nText("feature.decks.deckRunningLowReshuffling", null, "Deck running low! Reshuffling..."), 'warning');
            buildDeck();
        }
        const mainCards = drawOneOfEachSuit();
        if (deck.length === 0) buildDeck();
        const wildcard = deck.pop();
        cards = [...mainCards, wildcard];
    } else {
        const count = parseInt(type, 10) || 1;
        if (deck.length < count) {
            showToast(i18nText("feature.decks.deckRunningLowReshuffling", null, "Deck running low! Reshuffling..."), 'warning');
            buildDeck();
        }
        for (let i = 0; i < count; i++) {
            if (deck.length === 0) buildDeck();
            cards.push(deck.pop());
        }
    }

    updateDeckCount();
    renderCards(cards, isCrown);

    let synthesis, details = null, timer = null, cardDisplay = null;
    let drawnGmNotes = [];
    let aceEffect = null;

    const aces = cards.filter(c => c.rank === 'A' && !isJokerCard(c));
    if (aces.length > 0) {
        const aceCard = aces[0];
        aceEffect = getAceEffect(selectedRegion, aceCard);
    }

    if (isCrown) {
        const mainCards = cards.slice(0, 4);
        const wildcard = cards[4];
        const result = synthesiseCrownSpread(mainCards, wildcard, data);
        synthesis = result.synthesis;
        details = result.details;
        timer = result.timer;
        cardDisplay = result.horizontalLayout;

        const cardsEl = document.getElementById('crown-spread-cards');
        if (cardsEl) {
            cardsEl.style.display = 'block';
            cardsEl.innerHTML = `
                <div style="background:var(--bg2);border-radius:var(--radius);padding:0.5rem;">
                    ${cardDisplay}
                </div>
            `;
        }

        if (typeof logRecordingEvent === 'function') {
            const cardNames = mainCards.map(c => `${c.rankName} of ${c.suitName}`).join(', ');
            logRecordingEvent('crown_spread', `Crown Spread: ${cardNames} | Twist: ${isJokerCard(wildcard) ? 'Joker' : `${wildcard.rankName} of ${wildcard.suitName}`} | Region: ${selectedRegion}`);
        }
    } else {
        const cardsEl = document.getElementById('crown-spread-cards');
        if (cardsEl) cardsEl.style.display = 'none';
        synthesis = synthesiseConsequence(cards, data);
        // A plain draw has no per-position layout to hang guidance off, so
        // any notes for the drawn cards are gathered under the consequence.
        drawnGmNotes = cards
            .filter(c => !isJokerCard(c))
            .map(c => ({
                label: `${RANK_NAMES[c.rank] || c.rank} of ${SUIT_NAMES[c.suit] || c.suit}`,
                note: getGmNoteFromRegion(c.suit, c.rank, data),
            }))
            .filter(x => x.note);

        if (typeof logRecordingEvent === 'function') {
            const cardNames = cards.map(c => `${c.rankName} of ${c.suitName}`).join(', ');
            logRecordingEvent('deck_draw', `${cards.length} card(s) drawn: ${cardNames} | Region: ${selectedRegion}`);
        }
    }

    let aceHtml = '';
    if (aceEffect) {
        aceHtml = `\n\n**Ace omen:** ${aceEffect.emoji} ${aceEffect.text}`;
        synthesis += aceHtml;
        showToast(i18nText("feature.decks.aceEffectValue", { value0: aceEffect.text }, "Ace omen: {{value0}}"), 'warning');
        if (typeof logRecordingEvent === 'function') {
            logRecordingEvent('deck_ace', `Ace omen: ${aceEffect.emoji} ${aceEffect.text} (${selectedRegion})`);
        }
    }

    const synthesisEl = document.getElementById('consequence-synthesis');
    if (synthesisEl) {
        const notesHtml = drawnGmNotes.map(({ label, note }) =>
            renderGmNote(note, { heading: label })).join('');
        synthesisEl.innerHTML = `<strong>Consequence:</strong>${renderSynthesisHtml(synthesis)}${notesHtml}${renderNpcOffers(cards)}`;
        bindNpcOffers(synthesisEl, cards, data, drawRegion);
    }

    const detailsEl = document.getElementById('crown-spread-details');
    if (details) {
        if (detailsEl) { detailsEl.style.display = 'block'; detailsEl.innerHTML = details; }
        const titleEl = document.getElementById('consequence-title');
        if (titleEl) titleEl.textContent = i18nText("feature.decks.crownSpread", null, "👑 Crown Spread");
    } else {
        if (detailsEl) detailsEl.style.display = 'none';
        const titleEl = document.getElementById('consequence-title');
        if (titleEl) titleEl.textContent = type === 'crown' ? '👑 Crown Spread' : `🃏 ${type} Draw${type > 1 ? 's' : ''}`;
    }

    const timerEl = document.getElementById('timer-result');
    if (timer && timerEl) {
        timerEl.style.display = 'block';
        timerEl.innerHTML = `
            <strong>⏱️ Suggested Timer:</strong> ${timer.segments} segments (from Club: ${timer.card})
            <button class="btn btn-sm btn-primary" id="create-timer-btn" style="margin-inline-start:0.5rem;" data-i18n="feature.decks.addTimer">➕ Add Timer</button>
        `;
        const btn = timerEl.querySelector('#create-timer-btn');
        if (btn) {
            btn.addEventListener('click', () => {
                createTimerFromCard(timer.card, timer.segments);
            });
        }
    } else {
        if (timerEl) timerEl.style.display = 'none';
    }

    lastDrawResults = { cards, synthesis, isCrown, details, timer, type, aceEffect, region: drawRegion, cardDisplay, drawnGmNotes };
    const readingContext = document.getElementById('deck-reading-context');
    if (readingContext) readingContext.textContent = i18nText("feature.decks.readingDrawnInValueChangingRegionAffects", { value0: drawRegion }, "Reading drawn in {{value0}}. Changing region affects the next draw.");

    const cardStr = cards.map(c => isJokerCard(c) ? `🃏${c.rank}` : `${c.rankName} of ${c.suitName}`).join(' | ');
    deckHistory.push({
        region: selectedRegion,
        time: new Date().toLocaleString(),
        cards: cardStr,
        synthesis,
        type: type === 'crown' ? 'Crown Spread' : `${type} Draw${type > 1 ? 's' : ''}`,
        aceEffect: aceEffect ? `${aceEffect.emoji} ${aceEffect.text}` : null
    });
    saveJournal();
    renderDeckHistory();

    const cardNames = cards.map(c => isJokerCard(c) ? '🃏 Joker' : `${c.rankName} of ${c.suitName}`).join(', ');
    showToast(i18nPlural('feature.decks.cardsDrawn', cards.length, { cards: cardNames }, '🃏 Drew {{count}} cards: {{cards}}'), 'success');
}

function synthesiseConsequence(cards, regionData) {
    const entries = cards.map(c => {
        if (isJokerCard(c)) {
            return getWildcardMeaning(c, regionData);
        }
        return getCardMeaningFromRegion(c.suit, c.rank, regionData);
    });
    if (entries.length === 1) {
        return entries[0];
    } else if (entries.length === 2) {
        return `${entries[0]}\n\nThen, ${entries[1]}`;
    } else {
        return entries.map((e, i) => `${i+1}. ${e}`).join('\n\n');
    }
}

function renderCards(cards, isCrown) {
    const container = document.getElementById('drawn-cards');
    if (!container) return;
    if (isCrown) { container.innerHTML = ''; return; }

    container.innerHTML = cards.map((c, i) => {
        const isJoker = isJokerCard(c);
        let classes = 'card-slot';
        if (isJoker) classes += ' joker';
        else classes += ' ' + c.suit;

        let rankDisplay = isJoker ? 'Joker' : (c.rank || '?');
        let symbolDisplay = isJoker ? '🃏' : (c.symbol || SUIT_SYMBOLS[c.suit] || '♦');
        let borderColor = isJoker ? 'var(--gold)' : (c.color || SUIT_COLORS[c.suit] || '#2980b9');
        let suitName = isJoker ? 'Joker' : (c.suitName || SUIT_NAMES[c.suit] || '');

        return `
            <div class="${classes}" style="background:var(--bg3);border:2px solid var(--border);border-radius:var(--radius);padding:0.4rem;text-align:center;font-weight:700;min-height:100px;display:flex;flex-direction:column;align-items:center;justify-content:center;transition:border-color 0.2s, transform 0.2s;${!isJoker ? `border-inline-start:6px solid ${borderColor};` : 'border-color: var(--gold); box-shadow: 0 0 10px rgba(212,175,55,0.3);'}">
                <div class="rank" style="font-size:1rem;color:var(--text2);">${isJoker ? '' : rankDisplay}</div>
                <div class="suit" style="font-size:2.5rem;line-height:1.2;color:${isJoker ? 'var(--gold)' : borderColor}">${symbolDisplay}</div>
                <div class="label" style="font-size:0.65rem;color:var(--text3);">${isJoker ? 'Joker' : suitName}</div>
            </div>
        `;
    }).join('');
}

function createTimerFromCard(cardName, segments) {
    if (!getFeatureAccess('decks').accessible) return;
    import('@features/timers/index.js').then(module => {
        if (!getFeatureAccess('decks').accessible) return;
        if (module.openTimerEditor) {
            module.openTimerEditor({ name: `Crown Spread: ${cardName}`, segments, current: 0 });
            showToast(i18nText("feature.decks.creatingTimerFromValueValueSegments", { value0: cardName, value1: segments }, "⏱️ Creating timer from {{value0}} ({{value1}} segments)"), 'success');
            if (typeof logRecordingEvent === 'function') {
                logRecordingEvent('timer_created', `Timer created from Crown Spread: ${cardName} (${segments} segments)`);
            }
        } else {
            const state = getState();
            if (!state.timers) state.timers = [];
            const newTimer = {
                id: 'timer-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
                name: `Crown Spread: ${cardName}`,
                segments, current: 0
            };
            state.timers.push(newTimer);
            document.dispatchEvent(new CustomEvent('timer-added', { detail: { timer: newTimer } }));
            showToast(i18nText("feature.decks.timerCreatedValueValueSegments", { value0: newTimer.name, value1: segments }, "⏱️ Timer created: {{value0}} ({{value1}} segments)"), 'success');
            if (typeof logRecordingEvent === 'function') {
                logRecordingEvent('timer_created', `Timer created: ${newTimer.name} (${segments} segments)`);
            }
        }
    }).catch(() => {
        const state = getState();
        if (!state.timers) state.timers = [];
        const newTimer = {
            id: 'timer-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
            name: `Crown Spread: ${cardName}`,
            segments, current: 0
        };
        state.timers.push(newTimer);
        document.dispatchEvent(new CustomEvent('timer-added', { detail: { timer: newTimer } }));
        showToast(i18nText("feature.decks.timerCreatedValueValueSegments", { value0: newTimer.name, value1: segments }, "⏱️ Timer created: {{value0}} ({{value1}} segments)"), 'success');
        if (typeof logRecordingEvent === 'function') {
            logRecordingEvent('timer_created', `Timer created: ${newTimer.name} (${segments} segments)`);
        }
    });
}

function renderDeckHistory() {
    const el = document.getElementById('deck-history');
    if (!el) return;
    el.innerHTML = renderJournal(deckHistory, document.getElementById('deck-history-search')?.value || '', renderSynthesisHtml);
}

function saveJournal() {
    getState().deckJournal = deckHistory;
    saveState();
}

function restoreLastReading() {
    if (!lastDrawResults) return;
    const { cards, synthesis, isCrown, details, type, region, cardDisplay, drawnGmNotes = [], timer } = lastDrawResults;
    renderCards(cards, isCrown);
    const title = document.getElementById('consequence-title');
    if (title) title.textContent = isCrown ? 'Crown Spread' : `${type} card reading`;
    const context = document.getElementById('deck-reading-context');
    if (context) context.textContent = i18nText("feature.decks.readingDrawnInValueChangingRegionAffects", { value0: region }, "Reading drawn in {{value0}}. Changing region affects the next draw.");
    const text = document.getElementById('consequence-synthesis');
    if (text) text.innerHTML = renderSynthesisHtml(synthesis) + drawnGmNotes.map(({label,note}) => renderGmNote(note,{heading:label})).join('');
    for (const [id, html] of [['crown-spread-cards',cardDisplay],['crown-spread-details',details]]) {
        const element = document.getElementById(id);
        if (element) { element.style.display = html ? 'block' : 'none'; element.innerHTML = html || ''; }
    }
    const timerEl = document.getElementById('timer-result');
    if (timerEl && timer) {
        timerEl.style.display = 'block';
        timerEl.innerHTML = `Suggested timer: ${Number(timer.segments)} segments <button class="btn btn-sm" id="create-timer-btn" data-i18n="feature.decks.addTimer_13r1p">Add Timer</button>`;
        timerEl.querySelector('button').onclick = () => createTimerFromCard(timer.card, timer.segments);
    }
}

function clearDeckHistory() {
    if (!getFeatureAccess('decks').accessible) return;
    if (!confirm(i18nText("feature.decks.clearTheSavedReadingJournalThisCannot", null, "Clear the saved reading journal? This cannot be undone. The current deck is unchanged."))) return;
    deckHistory = [];
    saveJournal();
    renderDeckHistory();
    showToast(i18nText("feature.decks.deckHistoryCleared", null, "Deck history cleared."), 'success');
    if (typeof logRecordingEvent === 'function') {
        logRecordingEvent('deck_history_cleared', 'Deck history cleared');
    }
}

// ─── Expose local deck-draw history (newest last) ──────────
/** Cards left before a reshuffle (null until the deck has been built this session). */
export function getDeckRemaining() { return deckBuilt ? deck.length : null; }

export function getDeckHistory() {
    return deckHistory.slice();
}

export function resetDeck() {
    if (drawBusy) return;
    // Prevent non-GM from resetting
    const { accessible } = getFeatureAccess('decks');
    if (!accessible) {
        showToast(i18nText("feature.decks.onlyTheGMCanResetTheDeck", null, "Only the GM can reset the deck."), 'error');
        return;
    }
    lastDrawResults = null;
    // Invalidate the twist salt so the next draw picks a fresh flavour text.
    const context = document.getElementById('deck-reading-context');
    if (context) context.textContent = '';
    _cardOffset = null;
    buildDeck();
    const drawnCards = document.getElementById('drawn-cards');
    if (drawnCards) drawnCards.innerHTML = '';
    const crownCards = document.getElementById('crown-spread-cards');
    if (crownCards) {
        crownCards.innerHTML = '';
        crownCards.style.display = 'none';
    }
    const synthesis = document.getElementById('consequence-synthesis');
    if (synthesis) synthesis.innerHTML = 'Deck reshuffled. Draw to begin.';
    const details = document.getElementById('crown-spread-details');
    if (details) details.style.display = 'none';
    const timer = document.getElementById('timer-result');
    if (timer) timer.style.display = 'none';
    const title = document.getElementById('consequence-title');
    if (title) title.textContent = i18nText("feature.decks.cardsDrawn", null, "Cards Drawn");

    if (typeof logRecordingEvent === 'function') {
        logRecordingEvent('deck_reset', 'Deck reset and reshuffled');
    }

    showToast(_deckSeedState.seed
        ? i18nText('feature.decks.deckReshuffledDeterministic', null, 'Deck reshuffled using the current deterministic sequence.')
        : i18nText('feature.decks.deckReshuffled', null, 'Deck reshuffled with new random seeds.'), 'success');
}

export async function onActivate() {
    console.log('[Decks] Activated');
    const select = document.getElementById('deck-region-select');
    if (select && select.value) {
        await handleRegionChange();
    }
}

export function onDeactivate() {
    console.log('[Decks] Deactivated');
}

export async function refresh() {
    localStorage.removeItem('fates-edge-region-cache');
    regionDataCache.clear();
    regionNames = await initializeRegions(REGION_DIR);
    const select = document.getElementById('deck-region-select');
    if (select) {
        const currentValue = select.value;
        select.innerHTML = '<option value="">— Select Region —</option>';
        regionNames.forEach(name => {
            const opt = document.createElement('option');
            opt.value = name;
            opt.textContent = name;
            select.appendChild(opt);
        });
        if (currentValue && regionNames.includes(currentValue)) {
            select.value = currentValue;
        } else if (regionNames.length > 0) {
            select.value = regionNames[0];
        }
        await handleRegionChange();
        const countSpan = document.getElementById('deck-region-count');
        if (countSpan) countSpan.textContent = i18nText("feature.decks.valueRegions", { value0: regionNames.length }, "({{value0}} regions)");
    }
}

export function destroy() {
    container = null;
    // Navigating away must not reset the deck, selected region, or reading.
}

export function attachEvents() {
    // Only attach if the buttons exist (i.e., accessible)
    const drawBtn = document.getElementById('deck-draw-btn');
    if (drawBtn) {
        const newBtn = drawBtn.cloneNode(true);
        drawBtn.parentNode.replaceChild(newBtn, drawBtn);
        newBtn.addEventListener('click', drawConsequence);
    }
    const reshuffleBtn = document.getElementById('deck-reshuffle-btn');
    if (reshuffleBtn) {
        const newBtn = reshuffleBtn.cloneNode(true);
        reshuffleBtn.parentNode.replaceChild(newBtn, reshuffleBtn);
        newBtn.addEventListener('click', () => { if (confirm(i18nText("feature.decks.reshuffleAll54CardsYourReadingJournal", null, "Reshuffle all 54 cards? Your reading journal will be kept."))) resetDeck(); });
    }
    const clearBtn = document.getElementById('deck-history-clear-btn');
    if (clearBtn) {
        const newBtn = clearBtn.cloneNode(true);
        clearBtn.parentNode.replaceChild(newBtn, clearBtn);
        newBtn.addEventListener('click', clearDeckHistory);
    }
    const typeSelect = document.getElementById('deck-draw-type');
    if (typeSelect) {
        const newSelect = typeSelect.cloneNode(true);
        typeSelect.parentNode.replaceChild(newSelect, typeSelect);
        newSelect.addEventListener('change', () => { selectedDrawType = newSelect.value; updateSpreadDescription(); });
    }
}

let crownSpreadModal = null;
let crownSpreadHiddenSiblings = null;

export function openCrownSpread() {
    // Only GM can open Crown Spread
    const { accessible } = getFeatureAccess('decks');
    if (!accessible) {
        showToast(i18nText("feature.decks.onlyTheGMCanOpenACrown", null, "Only the GM can open a Crown Spread."), 'error');
        return;
    }

    if (crownSpreadModal && crownSpreadModal.parentNode) {
        crownSpreadModal.remove();
        crownSpreadModal = null;
        if (crownSpreadHiddenSiblings) {
            crownSpreadHiddenSiblings.forEach(ch => { ch.style.display = ''; });
            crownSpreadHiddenSiblings = null;
        }
    }

    // Inline editor screen — not a pop-up.
    crownSpreadModal = document.createElement('div');
    crownSpreadModal.className = 'crown-spread-modal editor-screen-host';
    crownSpreadModal.style.cssText = `
        display: flex; align-items: center; justify-content: center;
        padding: 1rem 0; animation: fadeIn 0.3s ease;
    `;

    if (deck.length < 5) buildDeck();
    const mainCards = drawOneOfEachSuit();
    if (deck.length === 0) buildDeck();
    const wildcard = deck.pop();
    const cards = [...mainCards, wildcard];
    updateDeckCount();

    const regionName = selectedRegion || 'Acasia';
    fetchRegionData(regionName).then(data => {
        const result = synthesiseCrownSpread(mainCards, wildcard, data);

        if (typeof logRecordingEvent === 'function') {
            const cardNames = mainCards.map(c => `${c.rankName} of ${c.suitName}`).join(', ');
            logRecordingEvent('crown_spread_modal', `Crown Spread (modal): ${cardNames} | Twist: ${isJokerCard(wildcard) ? 'Joker' : `${wildcard.rankName} of ${wildcard.suitName}`} | Region: ${regionName}`);
        }

        // The fifth card is an ordinary draw and may or may not be a Joker.
        // Derive its real colour / symbol / rank / suit for the modal's
        // display so a Seven of Clubs renders as a Seven of Clubs.
        const _wfIsJoker = isJokerCard(wildcard);
        const _wfColor = _wfIsJoker
            ? 'var(--gold)'
            : (wildcard.color || SUIT_COLORS[wildcard.suit] || 'var(--gold)');
        const _wfSymbol = _wfIsJoker
            ? '🃏'
            : (wildcard.symbol || SUIT_SYMBOLS[wildcard.suit] || '?');
        const _wfRank = _wfIsJoker
            ? 'Joker'
            : (wildcard.rankName || wildcard.rank || '?');
        const _wfSuit = _wfIsJoker
            ? ''
            : (wildcard.suitName || SUIT_NAMES[wildcard.suit] || '');

        crownSpreadModal.innerHTML = `
            <div style="background:var(--bg2);padding:2rem;border-radius:16px;max-width:800px;width:100%;max-height:90vh;overflow-y:auto;border:1px solid var(--border);">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.5rem;">
                    <h2 style="color:var(--gold);margin:0;" data-i18n="feature.decks.crownSpread">👑 Crown Spread</h2>
                    <button onclick="window.closeCrownSpread()"
                            style="background:var(--bg3);border:1px solid var(--border);color:var(--text2);font-size:1.5rem;cursor:pointer;width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;transition:all 0.2s ease;">
                        ✕
                    </button>
                </div>

                <div style="display:flex;gap:0.5rem;justify-content:center;flex-wrap:wrap;margin-bottom:1rem;">
                    ${result.positions.map(p => `
                        <div style="background:var(--bg3);border:2px solid ${p.isJoker ? 'var(--gold)' : p.color};border-radius:var(--radius);padding:0.5rem;text-align:center;min-width:70px;${p.isJoker ? 'box-shadow: 0 0 20px rgba(212,175,55,0.3);' : ''}">
                            <div style="font-size:0.6rem;color:var(--text3);">${p.position.icon}</div>
                            <div style="font-size:2rem;color:${p.isJoker ? 'var(--gold)' : p.color};">${p.isJoker ? '🃏' : p.symbol}</div>
                            <div style="font-size:0.6rem;color:var(--text2);">${p.rankName}</div>
                            <div style="font-size:0.5rem;color:var(--text3);">${p.position.label}</div>
                        </div>
                    `).join('')}
                    <div style="background:var(--bg3);border:2px solid ${_wfColor};border-radius:var(--radius);padding:0.5rem;text-align:center;min-width:70px;${_wfIsJoker ? 'box-shadow: 0 0 20px rgba(212,175,55,0.3);' : ''}">
                        <div style="font-size:0.6rem;color:var(--text3);">🌟</div>
                        <div style="font-size:2rem;color:${_wfColor};">${_wfSymbol}</div>
                        <div style="font-size:0.6rem;color:${_wfColor};">${_wfRank}</div>
                        <div style="font-size:0.5rem;color:var(--text3);">Twist</div>
                    </div>
                </div>

                <div style="background:var(--bg3);border-radius:var(--radius);padding:1rem;border-inline-start:4px solid var(--gold);">
                    ${result.positions.map((p, i) => `
                        <div style="margin-bottom:0.5rem;padding-bottom:0.5rem;${i < 3 ? 'border-bottom:1px solid var(--border);' : ''}">
                            <div style="display:flex;align-items:center;gap:0.5rem;">
                                <span style="color:${p.isJoker ? 'var(--gold)' : p.color};">${p.position.icon}</span>
                                <strong style="color:${p.isJoker ? 'var(--gold)' : p.color};">${p.position.label}</strong>
                                <span style="color:var(--text3);font-size:0.8rem;">${p.rankName} of ${p.suitName}</span>
                            </div>
                            <div style="color:var(--text);font-size:0.95rem;line-height:1.55;margin-inline-start:1.5rem;">${renderCardText(p.regionMeaning || p.description)}</div>
                            <div style="margin-inline-start:1.5rem;">${renderGmNote(p.gmNote)}</div>
                        </div>
                    `).join('')}
                    <div>
                        <div style="display:flex;align-items:center;gap:0.5rem;">
                            <span style="color:${_wfColor};">🌟</span>
                            <strong style="color:${_wfColor};">Twist</strong>
                            <span style="color:var(--text3);font-size:0.8rem;">${_wfRank}${_wfSuit ? ` of ${_wfSuit}` : ''}</span>
                        </div>
                        <div style="color:var(--text);font-size:0.95rem;line-height:1.55;margin-inline-start:1.5rem;">${renderCardText(result.wildcard)}</div>
                    </div>
                </div>

                ${result.timer ? `
                    <div style="margin-top:1rem;background:var(--bg3);border-radius:var(--radius);padding:0.5rem 1rem;border-inline-start:4px solid var(--gold);">
                        <strong>⏱️ Suggested Timer:</strong> ${result.timer.segments} segments (from Club: ${result.timer.card})
                        <button class="btn btn-sm btn-primary" onclick="window.createTimerFromCard('${result.timer.card}', ${result.timer.segments})" style="margin-inline-start:0.5rem;">➕ Add Timer</button>
                    </div>
                ` : ''}

                ${renderNpcOffers(cards)}

                <div style="margin-top:1rem;display:flex;gap:0.5rem;flex-wrap:wrap;">
                    <button class="btn btn-gold" onclick="window.closeCrownSpread(); setTimeout(window.openCrownSpread, 100);" data-i18n="feature.decks.newSpread">🔄 New Spread</button>
                    <button class="btn btn-secondary" onclick="window.closeCrownSpread();" data-i18n="feature.decks.close">Close</button>
                </div>
            </div>
        `;

        bindNpcOffers(crownSpreadModal, cards, data, regionName);
        const hostContainer = document.getElementById('app-content') || document.body;
        crownSpreadHiddenSiblings = Array.from(hostContainer.children);
        crownSpreadHiddenSiblings.forEach(ch => { ch.style.display = 'none'; });
        hostContainer.appendChild(crownSpreadModal);
        window.scrollTo({ top: 0 });

        document.addEventListener('keydown', function escHandler(e) {
            if (e.key === 'Escape' && crownSpreadModal && crownSpreadModal.parentNode) {
                window.closeCrownSpread();
                document.removeEventListener('keydown', escHandler);
            }
        });
    });
}

window.closeCrownSpread = function() {
    if (crownSpreadModal && crownSpreadModal.parentNode) {
        crownSpreadModal.remove();
        crownSpreadModal = null;
    }
    if (crownSpreadHiddenSiblings) {
        crownSpreadHiddenSiblings.forEach(ch => { ch.style.display = ''; });
        crownSpreadHiddenSiblings = null;
    }
    updateDeckCount();
};

// ============================================================
// EXPOSED FUNCTIONS
// ============================================================

export function getSelectedRegion() { return selectedRegion; }
export function getRegionNames() { return [...regionNames]; }
export async function setSelectedRegion(regionName) {
    // Callable before Decks has ever rendered — GM Tools does exactly
    // that. Discovery is idempotent and memoized.
    await ensureRegionsReady();
    if (!regionNames.includes(regionName)) {
        console.warn(`[Decks] Region "${regionName}" not found`);
        return false;
    }
    const select = document.getElementById('deck-region-select');
    if (select) select.value = regionName;
    // Load the data and notify subscribers whether or not the Decks tab
    // is in the document. Doing this only when the <select> existed was
    // the bug: the name changed and the card meanings didn't.
    await applyRegion(regionName);
    // Keep the description panel in step when Decks *is* rendered.
    if (select) await handleRegionChange();
    return true;
}
export function getRegionData() { return regionData; }
/**
 * The GM guidance for a drawn card, or null if this entry has none. Exposed
 * so other tables-facing features (GM Tools' consequence panel, the paper
 * table export) can show the same advice the Decks tab does rather than
 * re-reading the region JSON themselves.
 */
export function getCardGmNote(suit, rank) {
    if (!regionData) return null;
    return getGmNoteFromRegion(suit, rank, regionData);
}

export function getCardMeaning(suit, rank) {
    if (!regionData) {
        const archetype = SUIT_ARCHETYPES[suit] || { label: 'Element', desc: 'a force' };
        const rankName = RANK_NAMES[rank] || rank;
        const tierInfo = RANK_TIERS[rank] || { tier: 'Minor', segments: 4 };
        return `${rankName} of ${suit} (${archetype.label}): A ${archetype.label.toLowerCase()} arises. ${archetype.desc}. ${tierInfo.tier} influence.`;
    }
    return getCardMeaningFromRegion(suit, rank, regionData);
}
/**
 * A starting NPC draft for a Hearts card in the current region, for the NPC
 * wizard. Uses the region's whole record for that rank when it has one, and
 * the card's meaning text otherwise. Returns null for any other suit.
 */
export function npcDraftForCard(card, data = regionData, region = selectedRegion) {
    if (!card || isJokerCard(card) || String(card.suit).toLowerCase() !== 'hearts') return null;
    const rank = String(card.rank).toUpperCase();
    const record = data?.heartsCards?.[rank];
    const fallback = { rank, meaning: data?.hearts?.[rank] || '' };
    return npcDraftFromHeartsCard(record || fallback, { region: region || data?.name || '' });
}

/** Buttons offering the NPC wizard for every Heart in a reading. */
function renderNpcOffers(cards) {
    const hearts = cards.filter(c => c && !isJokerCard(c) && c.suit === 'hearts');
    if (!hearts.length) return '';
    return `<div class="deck-npc-offers"><span class="deck-help">An Actor came up.</span>${hearts.map(c =>
        `<button type="button" class="btn btn-sm btn-secondary" data-deck-npc="${escHtmlLocal(c.rank)}">👤 Make an NPC from the ${escHtmlLocal(RANK_NAMES[c.rank] || c.rank)} of Hearts</button>`).join('')}</div>`;
}

async function openNpcWizardForCard(card, data, region) {
    const draft = npcDraftForCard(card, data, region);
    if (!draft) return;
    try {
        const { openNpcWizard } = await import('@features/encounters/npc-wizard.js');
        openNpcWizard({ draft, heading: 'NPC from the deck' });
    } catch (error) {
        console.warn('[Decks] NPC wizard unavailable', error);
        showToast('The NPC wizard could not open.', 'error');
    }
}

function bindNpcOffers(root, cards, data, region) {
    root?.querySelectorAll('[data-deck-npc]').forEach(button => {
        const card = cards.find(c => c && c.suit === 'hearts' && String(c.rank) === button.dataset.deckNpc);
        button.addEventListener('click', () => openNpcWizardForCard(card, data, region));
    });
}

export function registerRegionChange(callback) {
    if (typeof callback === 'function') {
        // De-duplicated on purpose. GM Tools subscribes from
        // attachConsequencesEvents(), which runs on every render of that
        // tab — three call sites, one of them on a setTimeout. Without
        // this the subscriber list grew without bound for as long as a GM
        // kept switching tabs, and every region change then ran the same
        // callback dozens of times. Same failure the crafting panel had.
        if (regionChangeCallbacks.includes(callback)) return;
        regionChangeCallbacks.push(callback);
        if (selectedRegion) {
            callback(selectedRegion, regionData);
        }
    }
}
export async function onRegionChange(regionNameOrCallback, callback) {
    if (typeof regionNameOrCallback === 'function') {
        registerRegionChange(regionNameOrCallback);
        return;
    }
    if (typeof regionNameOrCallback === 'string') {
        const regionName = regionNameOrCallback;
        const success = await setSelectedRegion(regionName);
        if (success && callback) callback(regionName, regionData);
        return success;
    }
    await handleRegionChange();
}

export async function quickDraw(count = 1, regionName = null) {
    if (!Number.isInteger(count) || count < 1 || count > 3) return null;
    // Quick draw is also GM‑only
    const { accessible } = getFeatureAccess('decks');
    if (!accessible) {
        showToast(i18nText("feature.decks.onlyTheGMCanDrawCards", null, "Only the GM can draw cards."), 'error');
        return null;
    }

    // GM Tools calls this without ever having rendered Decks, so region
    // discovery has to be able to happen right here.
    await ensureRegionsReady();
    if (regionName) await setSelectedRegion(regionName);
    if (!selectedRegion) {
        showToast(i18nText("feature.decks.pleaseSelectARegionFirst", null, "Please select a region first."), 'error');
        return null;
    }
    const data = await fetchRegionData(selectedRegion);
    if (!data) return null;
    if (deck.length < count) {
        showToast(i18nText("feature.decks.deckRunningLowReshuffling", null, "Deck running low! Reshuffling..."), 'warning');
        buildDeck();
    }
    const cards = [];
    for (let i = 0; i < count; i++) {
        if (deck.length === 0) buildDeck();
        cards.push(deck.pop());
    }
    updateDeckCount();
    const synthesis = synthesiseConsequence(cards, data);
    const cardNames = cards.map(c => isJokerCard(c) ? '🃏 Joker' : `${c.rankName} of ${c.suitName}`).join(', ');

    let aceEffect = null;
    let synthesisWithAce = synthesis;
    const aces = cards.filter(c => c.rank === 'A' && !isJokerCard(c));
    if (aces.length > 0) {
        const aceCard = aces[0];
        aceEffect = getAceEffect(selectedRegion, aceCard);
        synthesisWithAce += `\n\n**Ace omen:** ${aceEffect.emoji} ${aceEffect.text}`;
        showToast(i18nText("feature.decks.aceEffectValue", { value0: aceEffect.text }, "Ace omen: {{value0}}"), 'warning');
        if (typeof logRecordingEvent === 'function') {
            logRecordingEvent('quick_draw_ace', `Ace omen: ${aceEffect.emoji} ${aceEffect.text} (${selectedRegion})`);
        }
    }
    deckHistory.push({
        region: selectedRegion,
        time: new Date().toLocaleString(),
        cards: cardNames,
        synthesis: synthesisWithAce,
        type: `${count} Draw${count > 1 ? 's' : ''}`,
        aceEffect: aceEffect ? `${aceEffect.emoji} ${aceEffect.text}` : null
    });
    saveJournal();
    renderDeckHistory();
    if (typeof logRecordingEvent === 'function') {
        logRecordingEvent('quick_draw', `${count} card(s) drawn: ${cardNames} | Region: ${selectedRegion}`);
    }
    showToast(i18nText("feature.decks.value", { value0: cardNames }, "🎴 {{value0}}"), 'success');
    return { cards, synthesis: synthesisWithAce, cardNames, type: count, aceEffect };
}

export async function quickCrownSpread(regionName = null) {
    // GM‑only
    const { accessible } = getFeatureAccess('decks');
    if (!accessible) {
        showToast(i18nText("feature.decks.onlyTheGMCanDrawACrown", null, "Only the GM can draw a Crown Spread."), 'error');
        return null;
    }

    // GM Tools calls this without ever having rendered Decks, so region
    // discovery has to be able to happen right here.
    await ensureRegionsReady();
    if (regionName) await setSelectedRegion(regionName);
    if (!selectedRegion) {
        showToast(i18nText("feature.decks.pleaseSelectARegionFirst", null, "Please select a region first."), 'error');
        return null;
    }
    const data = await fetchRegionData(selectedRegion);
    if (!data) return null;
    if (deck.length < 5) {
        showToast(i18nText("feature.decks.deckRunningLowReshuffling", null, "Deck running low! Reshuffling..."), 'warning');
        buildDeck();
    }
    const mainCards = drawOneOfEachSuit();
    if (deck.length === 0) buildDeck();
    const wildcard = deck.pop();
    const cards = [...mainCards, wildcard];
    updateDeckCount();

    const result = synthesiseCrownSpread(mainCards, wildcard, data);
    let aceEffect = null;
    let synthesisWithAce = result.synthesis;
    const aces = mainCards.filter(c => c.rank === 'A' && !isJokerCard(c));
    if (aces.length > 0) {
        const aceCard = aces[0];
        aceEffect = getAceEffect(selectedRegion, aceCard);
        synthesisWithAce += `\n\n**Ace omen:** ${aceEffect.emoji} ${aceEffect.text}`;
        showToast(i18nText("feature.decks.aceEffectValue", { value0: aceEffect.text }, "Ace omen: {{value0}}"), 'warning');
        if (typeof logRecordingEvent === 'function') {
            logRecordingEvent('crown_spread_ace', `Ace omen: ${aceEffect.emoji} ${aceEffect.text} (${selectedRegion})`);
        }
    }
    const cardNames = cards.map(c => isJokerCard(c) ? '🃏 Joker' : `${c.rankName} of ${c.suitName}`).join(', ');
    deckHistory.push({
        region: selectedRegion,
        time: new Date().toLocaleString(),
        cards: cardNames,
        synthesis: synthesisWithAce,
        type: 'Crown Spread',
        aceEffect: aceEffect ? `${aceEffect.emoji} ${aceEffect.text}` : null
    });
    saveJournal();
    renderDeckHistory();
    if (typeof logRecordingEvent === 'function') {
        logRecordingEvent('crown_spread_quick', `Crown Spread: ${cardNames} | Region: ${selectedRegion}`);
    }
    showToast(i18nText("feature.decks.crownSpreadValue", { value0: cardNames }, "👑 Crown Spread: {{value0}}"), 'success');
    return { cards, mainCards, wildcard, result: { ...result, synthesis: synthesisWithAce }, cardNames, aceEffect };
}

// ============================================================
// WINDOW EXPOSURES
// ============================================================

window.openCrownSpread = openCrownSpread;
window.closeCrownSpread = window.closeCrownSpread;
window.createTimerFromCard = createTimerFromCard;
window.drawConsequence = drawConsequence;
window.resetDeck = resetDeck;
window.quickDraw = quickDraw;
window.quickCrownSpread = quickCrownSpread;
window.getSelectedRegion = getSelectedRegion;
window.getRegionNames = getRegionNames;
window.setSelectedRegion = setSelectedRegion;
window.registerRegionChange = registerRegionChange;
window.onRegionChange = onRegionChange;

// ============================================================
// EXPORT
// ============================================================

export default {
    render,
    drawConsequence,
    resetDeck,
    attachEvents,
    onActivate,
    onDeactivate,
    refresh,
    destroy,
    fetchRegionData,
    buildDeck,
    openCrownSpread,
    closeCrownSpread: window.closeCrownSpread,
    getSelectedRegion,
    getRegionNames,
    setSelectedRegion,
    getRegionData,
    getCardMeaning,
    registerRegionChange,
    onRegionChange,
    quickDraw,
    quickCrownSpread,
    getDeckHistory,
    npcDraftForCard
};
