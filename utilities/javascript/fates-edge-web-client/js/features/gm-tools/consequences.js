/**
 * Deck of Consequences and Crown Spread, the GM's side (SRD §19–20).
 *
 *  - Draw cards equal to the Story Beats spent (or generated): at least 1, at most 3.
 *  - Draw when a roll shows three or more 1s, when the GM spends 2+ SB at
 *    once, or when a major timer fills.
 *  - Don't reshuffle until the deck runs out or the session ends: the deck
 *    is the session's "fate budget".
 *  - Severity comes from the highest rank drawn.
 *  - Crown Spread: each card becomes a Foreshadow Timer [4]; a Campaign
 *    Timer [8] brings the Crown confrontation when it fills.
 * Pure (no DOM).
 */
import { makeCampaignClock } from './campaign.js';

export const MAX_DRAW = 3;
export const FORESHADOW_SEGMENTS = 4;
export const CROWN_TIMER_SEGMENTS = 8;

/** Cards to draw for a spend: the SB, from 1 to 3. */
export const drawCountForSpend = sb => Math.max(1, Math.min(MAX_DRAW, Math.trunc(Number(sb) || 1)));

export const SUIT_THEMES = [
    { suit: 'hearts', symbol: '♥', label: 'Hearts', theme: 'Social / emotional', low: 'An awkward social moment', high: 'Betrayal, scandal, broken trust' },
    { suit: 'spades', symbol: '♠', label: 'Spades', theme: 'Physical / harm', low: 'A bruise, a small stumble', high: 'Serious injury, a structure collapses' },
    { suit: 'clubs', symbol: '♣', label: 'Clubs', theme: 'Material / cost', low: 'A minor loss (rations, coin)', high: 'A major asset destroyed, a debt called in' },
    { suit: 'diamonds', symbol: '♦', label: 'Diamonds', theme: 'Magical / spiritual', low: 'An omen, an eerie noise', high: 'A Patron’s demand, reality bends' },
];

export const SEVERITY = [
    { key: 'ace', ranks: ['A'], label: 'Ace', text: 'A scene-altering twist that demands a response now.' },
    { key: 'major', ranks: ['K', 'Q', 'J'], label: 'King, Queen, Jack', text: 'A major complication with lasting effects.' },
    { key: 'moderate', ranks: ['10', '9', '8'], label: '10–8', text: 'A moderate complication that reshapes the scene.' },
    { key: 'minor', ranks: ['7', '6', '5'], label: '7–5', text: 'A minor complication: a nuisance that builds tension.' },
    { key: 'omen', ranks: ['4', '3', '2'], label: '4–2', text: 'Something subtle, or an omen of what is coming.' },
];
export const JOKERS = {
    red: { key: 'redJoker', label: 'Red Joker', text: 'Catastrophe: the land gives way, or a Patron intervenes.' },
    black: { key: 'blackJoker', label: 'Black Joker', text: 'A dark boon: help now, with a lasting cost or debt.' },
};

const RANK_ORDER = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const isJoker = c => !!(c?.isJoker || c?.suit === 'joker' || c?.rank === 'JOKER' || c?.rank === 'Joker');

/** The severity for a single card (jokers by colour). */
export function severityOf(card) {
    if (!card) return null;
    if (isJoker(card)) return /black/i.test(`${card.rank || ''} ${card.rankName || ''} ${card.jokerColor || ''}`) ? JOKERS.black : JOKERS.red;
    return SEVERITY.find(s => s.ranks.includes(String(card.rank))) || null;
}

/** The card that sets the severity: a joker beats any rank, then the highest rank. */
export function highestCard(cards = []) {
    const list = cards.filter(Boolean);
    return list.find(isJoker) || list.reduce((best, c) => (!best || RANK_ORDER.indexOf(String(c.rank)) > RANK_ORDER.indexOf(String(best.rank)) ? c : best), null);
}

/** The newest roll, whichever end of diceHistory it sits at (local rolls go first, synced ones last). */
export function latestRoll(history = []) {
    return history.reduce((best, r) => (!best || String(r?.timestamp || '') > String(best.timestamp || '') ? r : best), null);
}

/**
 * The SRD's "when to draw" cues, as they stand right now:
 * the latest roll has 3+ ones; the GM's last spend was 2+ SB; a clock is full.
 */
export function drawCues({ diceHistory = [], timers = [], lastSpend = 0, ack = {} } = {}) {
    const roll = latestRoll(diceHistory);
    // A cue the GM has already drawn for (ack) stays quiet.
    const ones = roll && roll.id !== ack.roll ? Number(roll.storyBeats) || 0 : 0;
    const seen = new Set(ack.timers || []);
    const full = timers.filter(t => t && t.active !== false && !seen.has(t.id) && (Number(t.current) || 0) >= Math.max(1, Number(t.segments) || 1));
    return [
        { key: 'ones', on: ones >= 3, count: ones >= 3 ? drawCountForSpend(ones) : 0, detail: ones, roll: roll?.id },
        { key: 'spend', on: lastSpend >= 2, count: lastSpend >= 2 ? drawCountForSpend(lastSpend) : 0, detail: lastSpend },
        { key: 'timer', on: full.length > 0, count: full.length ? 1 : 0, detail: full.map(t => t.name).join(', '), ids: full.map(t => t.id) },
    ];
}

/** Foreshadow Timers [4] for a Crown Spread, one per card, plus the Campaign Timer [8] unless one exists. */
export function crownSpreadClocks(cards = [], { existing = [] } = {}) {
    const clocks = cards.filter(c => c && c.label).map(c => makeCampaignClock({
        name: `${c.position ? `${c.position}: ` : ''}${c.label}`,
        segments: FORESHADOW_SEGMENTS, kind: 'clock',
        consequence: c.meaning || 'The omen comes true in play.',
    }));
    clocks.forEach(t => { t.foreshadow = true; });
    if (!existing.some(t => t && t.crownTimer)) {
        const crown = makeCampaignClock({ name: 'The Crown confrontation', segments: CROWN_TIMER_SEGMENTS, kind: 'threat', consequence: 'The Crown confrontation arrives: play it as the campaign’s climax.' });
        crown.crownTimer = true;
        clocks.push(crown);
    }
    return clocks;
}

/**
 * Deck text to HTML: escape everything, then let back the region files' own
 * plain emphasis tags (no attributes) and **bold**.
 */
export function deckTextHtml(text = '', esc) {
    return esc(String(text))
        .replace(/&lt;(\/?)(em|strong|b|i)&gt;/gi, '<$1$2>')
        .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}
