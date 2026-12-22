/**
 * Solo Play rules (the Solo Play expansion), pure.
 *
 * - The Edge Die: one d10 yes/no oracle. Likely rolls as Dominant (reroll a
 *   5 or less once), Even as Controlled, Unlikely as Desperate (reroll a 6–9
 *   once; a 10 is never rerolled). The kept die answers: 10 Yes, and;
 *   7–9 Yes; 6 Yes, but; 5 No, but; 2–4 No; 1 No, and.
 * - Cards: one 54-card deck, not reshuffled until it runs out. A card reads
 *   as a consequence (Deck of Consequences) or as a discovery (Crown Spread
 *   and regional decks). Rank sets the size.
 * - The Scene Card: 2–10 as expected, J–K altered, Ace interrupted, Joker the
 *   Crown moves; under pressure a 10 also alters.
 * - The Hand: outside a fight a roll's SB are spent at once, on one
 *   consequence at the SRD menu tier, with one card per SB up to three.
 * - The opposition's turn: d10 1–3 Gather, 4–7 Strike, 8–10 Press.
 * - The Truth: the highest clue Heart is who, Spade where, Club why,
 *   Diamond the proof.
 */

export const SUITS = ['spades', 'hearts', 'clubs', 'diamonds'];
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const SUIT_SYMBOL = { spades: '♠', hearts: '♥', clubs: '♣', diamonds: '♦' };

export const isJoker = card => card?.suit === 'joker';

/** Rank as a number for comparisons: 2–10, J 11, Q 12, K 13, A 14; jokers 0. */
export function rankValue(card) {
    if (!card || isJoker(card)) return 0;
    const i = RANKS.indexOf(String(card.rank));
    return i < 0 ? 0 : i + 2;
}

export function newDeck() {
    const deck = [];
    for (const suit of SUITS) for (const rank of RANKS) deck.push({ suit, rank });
    deck.push({ suit: 'joker', rank: 'red' }, { suit: 'joker', rank: 'black' });
    return deck;
}

export function shuffle(cards, rng = Math.random) {
    const deck = cards.slice();
    for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
}

/**
 * Turn the top card. Returns { card, deck, reshuffled }: a fresh shuffled
 * deck is started only when the old one is empty, as the book says.
 */
export function turnCard(deck, rng = Math.random) {
    let cards = Array.isArray(deck) ? deck.slice() : [];
    let reshuffled = false;
    if (!cards.length) {
        cards = shuffle(newDeck(), rng);
        reshuffled = true;
    }
    const card = cards.shift();
    return { card, deck: cards, reshuffled };
}

export const d10 = (rng = Math.random) => Math.floor(rng() * 10) + 1;

export const LIKELIHOODS = ['likely', 'even', 'unlikely'];

/** The answer a kept Edge Die shows. */
export function edgeAnswer(die) {
    if (die >= 10) return 'yes-and';
    if (die >= 7) return 'yes';
    if (die === 6) return 'yes-but';
    if (die === 5) return 'no-but';
    if (die >= 2) return 'no';
    return 'no-and';
}

/** Roll the Edge Die at a likelihood. `rolls` lists every die rolled; the last is kept. */
export function rollEdgeDie(likelihood = 'even', rng = Math.random) {
    const like = LIKELIHOODS.includes(likelihood) ? likelihood : 'even';
    const rolls = [d10(rng)];
    const first = rolls[0];
    if (like === 'likely' && first <= 5) rolls.push(d10(rng));
    if (like === 'unlikely' && first >= 6 && first <= 9) rolls.push(d10(rng));
    const kept = rolls[rolls.length - 1];
    return { likelihood: like, rolls, kept, answer: edgeAnswer(kept), yes: kept >= 6 };
}

/** What a Scene Card does to the scene. Pressure: a Threat Timer at least half full. */
export function sceneOutcome(card, pressure = false) {
    if (isJoker(card)) return 'crown';
    const v = rankValue(card);
    if (v === 14) return 'interrupted';
    if (v >= 11 || (pressure && v === 10)) return 'altered';
    return 'expected';
}

/** Rank band, for both readings: small (2–5), community (6–10), named (J–K), region (A). */
export function rankBand(card) {
    const v = rankValue(card);
    if (v === 0) return 'joker';
    if (v <= 5) return 'small';
    if (v <= 10) return 'community';
    if (v <= 13) return 'named';
    return 'region';
}

/** The Hand's tier for a number of SB spent together: 0 none, 1–3, 4 for 4+. */
export function handTier(sb) {
    const n = Math.max(0, Math.trunc(Number(sb) || 0));
    return Math.min(n, 4);
}

/** Cards the Hand turns for a spend: one per SB, at most three. */
export const handCards = sb => Math.min(3, Math.max(0, Math.trunc(Number(sb) || 0)));

/** The opposition's intent from a d10. */
export function opposeIntent(die) {
    if (die <= 3) return 'gather';
    if (die <= 7) return 'strike';
    return 'press';
}

/** Target when nobody has hurt the adversary: odd the hero, even the nearest Follower. */
export const opposeTarget = die => (die % 2 ? 'hero' : 'follower');

/** The Truth: the highest card of each suit among the clue cards. */
export function readTruth(clues = []) {
    const best = {};
    for (const card of clues) {
        if (!card || isJoker(card)) continue;
        if (!best[card.suit] || rankValue(card) > rankValue(best[card.suit])) best[card.suit] = card;
    }
    const roles = { hearts: 'who', spades: 'where', clubs: 'why', diamonds: 'proof' };
    const out = { missing: [] };
    for (const [suit, role] of Object.entries(roles)) {
        out[role] = best[suit] || null;
        if (!best[suit]) out.missing.push(role);
    }
    return out;
}

/** The world turn asks Likely if the hero ignored the Timer, Even if touched, Unlikely if opposed. */
export function worldTurnLikelihood(status) {
    return { ignored: 'likely', touched: 'even', opposed: 'unlikely' }[status] || 'even';
}

/** Ticks a world-turn answer gives: Yes 1, Yes-and 2, otherwise 0. */
export function worldTurnTicks(answer) {
    if (answer === 'yes-and') return 2;
    if (answer === 'yes' || answer === 'yes-but') return 1;
    return 0;
}

/** The Long Road: what happens instead of death, by suit. Jokers turn again (null). */
export function longRoadFate(card) {
    return { hearts: 'taken', spades: 'scarred', clubs: 'stripped', diamonds: 'bargained' }[card?.suit] || null;
}

/** Any active Threat Timer at least half full. */
export function underPressure(timers = []) {
    return timers.some(t => t && t.active !== false && t.kind === 'threat'
        && Number(t.segments) > 0 && Number(t.current) * 2 >= Number(t.segments));
}

/** The Roadside Deck, read as a discovery when no regional deck is chosen. */
export const ROADSIDE = {
    '2': ['A ford with a cart drowned in it', 'A child sent to fetch someone', 'A strap or a bowstring breaks', 'A dry place to sleep'],
    '3': ['A shrine nobody tends any more', 'A pedlar with the wrong goods', 'Rain that will not stop', 'Water you can trust'],
    '4': ['A ferry and a sleeping ferryman', 'A widow who knows the old road', 'A mount goes lame', 'A meal given freely'],
    '5': ['A burnt farmstead', 'A deserter in good boots', 'A toll nobody mentioned', 'A shortcut a local swears by'],
    '6': ['A market on the wrong day', 'A priest far from her temple', 'Fever in the village', 'A name to give at the next gate'],
    '7': ['A watchtower with one guard', 'A hunter after the same quarry', 'Someone recognizes you', 'A better weapon than yours'],
    '8': ['A bridge two villages both claim', 'A soldier carrying bad news', 'The road is closed by order', 'A favor owed to you is honored'],
    '9': ['A mill that grinds at night', 'A healer who asks no questions', 'Pursuit gains ground', 'A map with one mark on it'],
    '10': ['A walled town at curfew', 'A rival after the same prize', 'The place you need is burning', 'A horse that knows the way'],
    J: ['A hunting lodge with the shutters up', 'A young heir with something to prove', 'An oath is called in', 'A locked door standing open'],
    Q: ['A great house in mourning', 'A matriarch who runs more than her house', 'A friend in chains', 'The ear of someone powerful'],
    K: ['A fortress or a court', 'A lord who wants something from you', 'Soldiers on the road', 'A seat at a high table'],
    A: ['A ruin older than the road', 'Someone you thought was dead', 'The sky itself changes', 'A relic that wants a bearer'],
};
const ROADSIDE_COLUMN = { spades: 0, hearts: 1, clubs: 2, diamonds: 3 };

export function roadsideEntry(card) {
    if (!card || isJoker(card)) return null;
    return ROADSIDE[String(card.rank)]?.[ROADSIDE_COLUMN[card.suit]] ?? null;
}

/**
 * A card's entry in a loaded regional deck (Decks' rank-keyed suits), as
 * plain text split into title and body. Null for jokers and blank ranks.
 */
/**
 * Markup to plain text. Tags are removed until none remain (one pass
 * leaves '<script>' behind from '<<b>script>'), then any stray angle
 * bracket goes too: the result is text, never markup.
 */
export function plainText(markup) {
    let text = String(markup ?? '');
    let before;
    do {
        before = text;
        text = text.replace(/<[^<>]*>/g, '');
    } while (text !== before);
    return text.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
}

export function regionEntry(card, regionData) {
    const raw = card && !isJoker(card) ? regionData?.[card.suit]?.[card.rank] : null;
    if (typeof raw !== 'string') return null;
    const full = plainText(raw);
    if (!full) return null;
    const cut = full.indexOf(': ');
    const title = cut > 0 && cut <= 80 ? full.slice(0, cut) : '';
    return { title, text: title ? full.slice(cut + 2) : full };
}

export default {
    SUITS, RANKS, SUIT_SYMBOL, ROADSIDE, LIKELIHOODS, isJoker, rankValue, newDeck, shuffle, turnCard, d10,
    edgeAnswer, rollEdgeDie, sceneOutcome, rankBand, handTier, handCards, opposeIntent, opposeTarget,
    readTruth, worldTurnLikelihood, worldTurnTicks, longRoadFate, underPressure, roadsideEntry, regionEntry,
};
