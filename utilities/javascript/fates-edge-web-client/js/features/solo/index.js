// features/solo/index.js
/**
 * Solo Play: the table tools from the Solo Play expansion, for playing alone
 * or without a GM. The Edge Die, the solo deck read two ways, the Scene Card,
 * the Hand and the opposition's turn, the Truth, the Long Road, and a journal.
 *
 * The solo player runs the world's half, so this is GM-side state
 * (state.gm.solo) and the tab is role-locked like GM Tools when connected.
 * Rules live in ./rules.js; this file only renders and records.
 */

import { t as i18nText } from '@core/i18n.js';
import { escHtml } from '@core/utils.js';
import { getState, getGmState, saveState } from '@core/state.js';
import { callArgs, VALUE } from '@core/inline-actions.js';
import { showToast } from '@components/Toast.js';
import {
    SUIT_SYMBOL, isJoker, turnCard, rollEdgeDie, sceneOutcome, rankBand, handTier, handCards,
    opposeIntent, opposeTarget, d10, readTruth, longRoadFate, underPressure, roadsideEntry, regionEntry,
} from './rules.js';

const L = (key, fallback, params = null) => i18nText(`feature.solo.${key}`, params, fallback);
const LOG_LIMIT = 150;

let container = null;
let last = {};            // the latest result shown in each panel: { edge, card, scene, hand, truth }
let decks = null;         // the Decks module, loaded on first use for regional lookups

// ─── State ──────────────────────────────────────────────────

function solo() {
    const gm = getGmState();
    if (!gm.solo || typeof gm.solo !== 'object') gm.solo = {};
    const s = gm.solo;
    if (!Array.isArray(s.deck)) s.deck = [];
    if (!Array.isArray(s.clues)) s.clues = [];
    if (!Array.isArray(s.log)) s.log = [];
    s.hand = Math.max(0, Math.trunc(Number(s.hand) || 0));
    return s;
}

function record(text) {
    const s = solo();
    s.log.unshift({ at: new Date().toISOString(), text: String(text) });
    if (s.log.length > LOG_LIMIT) s.log.length = LOG_LIMIT;
    saveState();
}

function draw() {
    const s = solo();
    const { card, deck, reshuffled } = turnCard(s.deck);
    // A fresh or newly cleared deck also reshuffles: only say so when play emptied it.
    if (reshuffled && s.deckSpent) showToast(L('reshuffled', 'The deck ran out: a fresh deck is shuffled.'), 'info');
    s.deck = deck;
    s.deckSpent = deck.length === 0;
    saveState();
    return card;
}

// ─── Words ──────────────────────────────────────────────────

const ANSWERS = {
    'yes-and': () => L('answer.yesAnd', 'Yes, and'),
    yes: () => L('answer.yes', 'Yes'),
    'yes-but': () => L('answer.yesBut', 'Yes, but'),
    'no-but': () => L('answer.noBut', 'No, but'),
    no: () => L('answer.no', 'No'),
    'no-and': () => L('answer.noAnd', 'No, and'),
};
const LIKELIHOOD = {
    likely: () => L('likely', 'Likely'),
    even: () => L('even', 'Even'),
    unlikely: () => L('unlikely', 'Unlikely'),
};
const CONSEQUENCE = {
    hearts: () => L('consequence.hearts', 'Social or emotional: suspicion, betrayal, a strained ally.'),
    spades: () => L('consequence.spades', 'Physical: harm, a fall, a collapse, broken gear.'),
    clubs: () => L('consequence.clubs', 'Material: loss, cost, scarcity, a debt called in.'),
    diamonds: () => L('consequence.diamonds', "Magical: an omen, a curse, a Patron's attention."),
};
const DISCOVERY = {
    hearts: () => L('discovery.hearts', 'A person, a household, a faction.'),
    spades: () => L('discovery.spades', 'A place, a route, a feature of the ground.'),
    clubs: () => L('discovery.clubs', 'A pressure, a trouble, a demand.'),
    diamonds: () => L('discovery.diamonds', 'Something found, offered or learned.'),
};
const BAND_CONSEQUENCE = {
    small: () => L('bandConsequence.small', 'A nuisance, a sign of worse to come.'),
    community: () => L('bandConsequence.community', 'A setback that changes the scene.'),
    named: () => L('bandConsequence.named', 'A lasting problem.'),
    region: () => L('bandConsequence.region', 'The scene turns over.'),
};
const BAND_DISCOVERY = {
    small: () => L('bandDiscovery.small', 'Small and local: one household, one bend of the road.'),
    community: () => L('bandDiscovery.community', "A community's worth: a village, a crossing, a guild."),
    named: () => L('bandDiscovery.named', 'A named person with an agenda of their own.'),
    region: () => L('bandDiscovery.region', 'Something that changes the region.'),
};
const JOKER = {
    red: () => L('joker.red', 'Red joker: a catastrophe in the making. In a Crown campaign, the Hidden Force comes a step closer.'),
    black: () => L('joker.black', 'Black joker: a dark gift, immediate help with a lasting cost. In a Crown campaign, the Hidden Force comes a step closer.'),
};
const SCENE = {
    expected: () => L('scene.expected', 'As expected. Play the scene you framed; the suit adds one detail.'),
    altered: () => L('scene.altered', 'Altered. The scene happens, but something in it is different.'),
    interrupted: () => L('scene.interrupted', 'Interrupted. A different scene happens first: read the card as a consequence.'),
    crown: () => L('scene.crown', 'The Crown moves. An element of the Crown Spread arrives in this scene.'),
};
const TIER = {
    1: () => L('tier.1', 'Minor pressure: noise, a trace left, a Timer ticks +1, Position worsens one step.'),
    2: () => L('tier.2', 'A setback: an alarm, cover or advantage lost, a lesser foe arrives, you are separated from a Follower.'),
    3: () => L('tier.3', 'Serious trouble: reinforcements, gear broken, a campaign Timer advances, a major twist.'),
    4: () => L('tier.4', 'The scene turns over: a trap springs, authority arrives, the ground changes, a Patron shows an omen.'),
};
const INTENT = {
    gather: () => L('intent.gather', 'Gather. Nothing yet: the SB stay in the Hand, and it gives an observable warning.'),
    strike: () => L('intent.strike', 'Strike. Its cheapest offensive move, or an ordinary attack (1 SB).'),
    press: () => L('intent.press', 'Press. The most expensive move the Hand can afford, its Signature included if the trigger is met.'),
};
const TARGET = {
    hero: () => L('target.hero', 'Odd: it goes for your hero.'),
    follower: () => L('target.follower', 'Even: it goes for the nearest Follower.'),
};
const FATE = {
    taken: () => L('fate.taken', 'Taken. The enemy keeps you. Wake in their hands, at Harm 2.'),
    scarred: () => L('fate.scarred', 'Scarred. You live, at Harm 2, with a permanent Complication from the wound.'),
    stripped: () => L('fate.stripped', 'Stripped. Left for dead at Harm 2; lose a Follower, an Asset or your best equipment.'),
    bargained: () => L('fate.bargained', 'Bargained. Something saved you, at Harm 2, and you owe it: a Complication or Obligation.'),
};
const TRUTH_ROLE = {
    who: () => L('truth.who', 'Who'),
    where: () => L('truth.where', 'Where'),
    why: () => L('truth.why', 'Why'),
    proof: () => L('truth.proof', 'Proof'),
};

function cardName(card) {
    if (!card) return '';
    if (isJoker(card)) return card.rank === 'red' ? L('redJoker', 'Red Joker') : L('blackJoker', 'Black Joker');
    return `${card.rank}${SUIT_SYMBOL[card.suit] || ''}`;
}

/** The region this page reads discoveries from: the solo choice, once Decks has it loaded. */
function regionName() {
    const chosen = solo().region || '';
    return chosen && decks?.getSelectedRegion?.() === chosen ? chosen : '';
}

/** A card read as a discovery: the regional entry when a region is loaded, the Roadside Deck otherwise. */
function discoveryText(card) {
    if (isJoker(card)) return JOKER[card.rank]?.() || '';
    const data = regionName() ? decks?.getRegionData?.() : null;
    const entry = regionEntry(card, data);
    if (entry) return entry.title ? `${entry.title}: ${entry.text}` : entry.text;
    const english = roadsideEntry(card);
    return english ? L(`roadside.${card.rank}.${card.suit}`, english) : '';
}

function reading(card, as) {
    if (isJoker(card)) return { card, as, lines: [JOKER[card.rank]?.() || ''] };
    const band = rankBand(card);
    if (as === 'consequence') return { card, as, lines: [CONSEQUENCE[card.suit](), BAND_CONSEQUENCE[band]()] };
    return { card, as, lines: [DISCOVERY[card.suit](), BAND_DISCOVERY[band](), discoveryText(card)].filter(Boolean) };
}

// ─── Actions (window, for data-call) ────────────────────────

window.soloEdge = function (likelihood) {
    const input = document.getElementById('solo-question');
    const question = input?.value.trim() || '';
    const r = rollEdgeDie(likelihood);
    const extra = r.answer === 'no-and' ? reading(draw(), 'consequence') : null;
    last.edge = { ...r, question, extra };
    const edgeParams = {
        likelihood: LIKELIHOOD[r.likelihood](), question,
        dice: r.rolls.join(' → '), answer: ANSWERS[r.answer](),
    };
    record((question
        ? L('log.edgeAsked', 'Edge Die ({{likelihood}}) “{{question}}”: {{dice}} → {{answer}}', edgeParams)
        : L('log.edge', 'Edge Die ({{likelihood}}): {{dice}} → {{answer}}', edgeParams))
        + (extra ? ` · ${cardName(extra.card)}` : ''));
    if (input) input.value = '';
    rerender();
};

window.soloTurn = function (as) {
    const card = draw();
    last.card = reading(card, as === 'consequence' ? 'consequence' : 'discovery');
    record(L('log.card', 'Card ({{reading}}): {{card}} · {{text}}', {
        reading: last.card.as === 'consequence' ? L('asConsequence', 'as a consequence') : L('asDiscovery', 'as a discovery'),
        card: cardName(card), text: last.card.lines.join(' '),
    }));
    rerender();
};

window.soloNewDeck = function () {
    solo().deck = [];
    solo().deckSpent = false;
    saveState();
    record(L('log.newDeck', 'Started a fresh deck.'));
    showToast(L('newDeckDone', 'The next card starts a fresh, shuffled deck.'), 'success');
    rerender();
};

window.soloScene = function () {
    const input = document.getElementById('solo-scene');
    const sentence = input?.value.trim() || '';
    const pressure = underPressure(getState().timers || []);
    const card = draw();
    const outcome = sceneOutcome(card, pressure);
    const detail = outcome === 'interrupted' ? reading(card, 'consequence') : reading(card, 'discovery');
    last.scene = { sentence, pressure, card, outcome, detail };
    const sceneParams = { sentence, card: cardName(card), outcome: SCENE[outcome]() };
    record(sentence
        ? L('log.sceneFramed', 'Scene “{{sentence}}”: {{card}} · {{outcome}}', sceneParams)
        : L('log.scene', 'Scene: {{card}} · {{outcome}}', sceneParams));
    if (input) input.value = '';
    rerender();
};

window.soloHand = function (delta) {
    const s = solo();
    s.hand = Math.max(0, s.hand + Math.trunc(Number(delta) || 0));
    saveState();
    rerender();
};

window.soloSpend = function () {
    const s = solo();
    if (!s.hand) {
        showToast(L('handEmpty', 'The Hand is empty.'), 'info');
        return;
    }
    const sb = s.hand;
    const cards = Array.from({ length: handCards(sb) }, () => reading(draw(), 'consequence'));
    s.hand = 0;
    saveState();
    last.hand = { kind: 'spend', sb, tier: handTier(sb), cards };
    record(L('log.spend', 'The Hand spends {{sb}} SB: {{tier}} · {{cards}}', {
        sb, tier: TIER[handTier(sb)](), cards: cards.map(c => cardName(c.card)).join(' '),
    }));
    rerender();
};

window.soloIntent = function () {
    const die = d10();
    last.hand = { kind: 'intent', die, intent: opposeIntent(die) };
    record(L('log.intent', "Opposition's turn: d10 {{die}} · {{intent}}", { die, intent: INTENT[last.hand.intent]() }));
    rerender();
};

window.soloTarget = function () {
    const die = d10();
    last.hand = { kind: 'target', die, target: opposeTarget(die) };
    record(L('log.target', 'Target: d10 {{die}} · {{target}}', { die, target: TARGET[last.hand.target]() }));
    rerender();
};

window.soloLongRoad = function () {
    let card = draw();
    while (!longRoadFate(card)) card = draw();
    last.hand = { kind: 'fate', card, fate: longRoadFate(card) };
    record(L('log.fate', 'The Long Road: {{card}} · {{fate}}', { card: cardName(card), fate: FATE[last.hand.fate]() }));
    rerender();
};

window.soloClue = function () {
    const card = draw();
    solo().clues.push(card);
    saveState();
    last.truth = null;
    record(L('log.clue', 'Clue card: {{card}} · {{text}}', { card: cardName(card), text: reading(card, 'discovery').lines.join(' ') }));
    rerender();
};

window.soloReadTruth = function () {
    const s = solo();
    if (!s.clues.length) {
        showToast(L('noClues', 'Turn some clue cards first.'), 'info');
        return;
    }
    last.truth = readTruth(s.clues);
    const parts = ['who', 'where', 'why', 'proof']
        .map(role => `${TRUTH_ROLE[role]()}: ${last.truth[role] ? cardName(last.truth[role]) : '—'}`);
    record(L('log.truth', 'The Truth: {{parts}}', { parts: parts.join(' · ') }));
    rerender();
};

window.soloClearClues = function () {
    solo().clues = [];
    saveState();
    last.truth = null;
    rerender();
};

window.soloNote = function () {
    const input = document.getElementById('solo-note');
    const text = input?.value.trim();
    if (!text) return;
    record(text);
    input.value = '';
    rerender();
};

window.soloClearLog = function () {
    solo().log = [];
    saveState();
    rerender();
};

window.soloRegion = async function (name) {
    if (!decks) return;
    if (name) await decks.setSelectedRegion(name);
    solo().region = name || '';
    saveState();
    rerender();
};

// ─── Rendering ──────────────────────────────────────────────

const STYLE = `
.solo-page { max-width: 1100px; margin: 0 auto; display: flex; flex-direction: column; gap: 1.2rem; }
.solo-page .solo-lead { color: var(--text2); max-width: 70ch; }
.solo-page .solo-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 1rem; }
.solo-page .solo-panel { background: var(--bg2); border: 1px solid var(--border); border-radius: var(--radius); padding: 1rem 1.2rem; display: flex; flex-direction: column; gap: 0.6rem; }
.solo-page .solo-panel h2 { font-size: 1.1rem; color: var(--gold); margin: 0; }
.solo-page .solo-help { color: var(--text2); font-size: 0.85rem; margin: 0; }
.solo-page .solo-row { display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center; }
.solo-page .solo-row input[type="text"], .solo-page .solo-row select { flex: 1; min-width: 10rem; }
.solo-page .solo-result { border-inline-start: 3px solid var(--gold); padding: 0.4rem 0.8rem; background: var(--bg); border-radius: var(--radius); }
.solo-page .solo-result p { margin: 0.2rem 0; }
.solo-page .solo-big { font-size: 1.3rem; font-weight: 700; }
.solo-page .solo-card { font-weight: 700; font-size: 1.1rem; }
.solo-page .solo-hand { font-size: 2rem; font-weight: 700; min-width: 3ch; text-align: center; }
.solo-page .solo-muted { color: var(--text3); font-size: 0.8rem; }
.solo-page .solo-log { list-style: none; margin: 0; padding: 0; max-height: 22rem; overflow-y: auto; }
.solo-page .solo-log li { padding: 0.3rem 0; border-bottom: 1px solid var(--border); font-size: 0.9rem; }
.solo-page .solo-log time { color: var(--text3); font-size: 0.75rem; margin-inline-end: 0.5rem; }
.solo-page .solo-wide { grid-column: 1 / -1; }
`;

function readingHtml(r) {
    if (!r) return '';
    // Re-read at render time so the panel follows a change of language.
    const { lines } = reading(r.card, r.as);
    return `<p class="solo-card">${escHtml(cardName(r.card))}</p>${lines.map(line => `<p>${escHtml(line)}</p>`).join('')}`;
}

function edgeResult() {
    const r = last.edge;
    if (!r) return '';
    return `<div class="solo-result" role="status">
      ${r.question ? `<p class="solo-muted">${escHtml(r.question)}</p>` : ''}
      <p class="solo-big">${escHtml(ANSWERS[r.answer]())}</p>
      <p class="solo-muted">${escHtml(L('rolled', '{{likelihood}}: rolled {{dice}}', { likelihood: LIKELIHOOD[r.likelihood](), dice: r.rolls.join(' → ') }))}</p>
      ${r.extra ? `<p>${escHtml(L('worse', 'Something is worse:'))}</p>${readingHtml(r.extra)}` : ''}
    </div>`;
}

function sceneResult() {
    const r = last.scene;
    if (!r) return '';
    return `<div class="solo-result" role="status">
      ${r.sentence ? `<p class="solo-muted">${escHtml(r.sentence)}</p>` : ''}
      <p class="solo-big">${escHtml(SCENE[r.outcome]())}</p>
      ${readingHtml(r.detail)}
    </div>`;
}

function handResult() {
    const r = last.hand;
    if (!r) return '';
    if (r.kind === 'spend') {
        return `<div class="solo-result" role="status">
          <p class="solo-big">${escHtml(L('spent', 'Spent {{sb}} SB', { sb: r.sb }))}</p>
          <p>${escHtml(TIER[r.tier]())}</p>
          ${r.cards.map(readingHtml).join('')}
          <p class="solo-muted">${escHtml(L('synthesize', 'Make one consequence of this size out of the cards.'))}</p>
        </div>`;
    }
    if (r.kind === 'intent') return `<div class="solo-result" role="status"><p class="solo-big">d10 ${r.die}</p><p>${escHtml(INTENT[r.intent]())}</p></div>`;
    if (r.kind === 'target') return `<div class="solo-result" role="status"><p class="solo-big">d10 ${r.die}</p><p>${escHtml(TARGET[r.target]())}</p></div>`;
    return `<div class="solo-result" role="status"><p class="solo-card">${escHtml(cardName(r.card))}</p><p>${escHtml(FATE[r.fate]())}</p></div>`;
}

function truthResult() {
    const s = solo();
    const clues = s.clues.length
        ? `<p>${s.clues.map(c => escHtml(cardName(c))).join(' · ')}</p>`
        : `<p class="solo-muted">${escHtml(L('noCluesYet', 'No clue cards yet.'))}</p>`;
    const t = last.truth;
    const read = t ? `<div class="solo-result" role="status">${['who', 'where', 'why', 'proof'].map(role =>
        `<p><strong>${escHtml(TRUTH_ROLE[role]())}:</strong> ${t[role] ? `${escHtml(cardName(t[role]))} · ${escHtml(discoveryText(t[role]))}` : escHtml(L('askEdge', 'No card came up: ask the Edge Die about the suspects you have.'))}</p>`).join('')}</div>` : '';
    return clues + read;
}

function html() {
    const s = solo();
    const names = decks?.getRegionNames?.() || [];
    const region = solo().region || '';
    const pressure = underPressure(getState().timers || []);
    const remaining = s.deck.length;
    return `
    <style>${STYLE}</style>
    <article class="solo-page">
      <header>
        <h1 class="page-title">${escHtml(L('title', 'Solo Play'))}</h1>
        <p class="solo-lead">${escHtml(L('lead', 'Play alone, or with no GM. The Edge Die answers questions, the deck supplies ideas, and the Hand spends the Story Beats your 1s produce. The rules are in the Solo Play expansion under Docs.'))}</p>
      </header>
      <div class="solo-grid">
        <section class="solo-panel" aria-labelledby="solo-edge-title">
          <h2 id="solo-edge-title">${escHtml(L('edgeTitle', 'The Edge Die'))}</h2>
          <p class="solo-help">${escHtml(L('edgeHelp', 'Ask a yes-or-no question. Ask once; the answer stands until the situation changes.'))}</p>
          <div class="solo-row">
            <input type="text" id="solo-question" aria-label="${escHtml(L('questionLabel', 'Question'))}" placeholder="${escHtml(L('questionPlaceholder', 'Is the ferryman still here?'))}">
          </div>
          <div class="solo-row">
            <button type="button" class="btn btn-secondary" data-call="soloEdge" data-args="${callArgs('likely')}">${escHtml(L('likely', 'Likely'))}</button>
            <button type="button" class="btn btn-primary" data-call="soloEdge" data-args="${callArgs('even')}">${escHtml(L('even', 'Even'))}</button>
            <button type="button" class="btn btn-secondary" data-call="soloEdge" data-args="${callArgs('unlikely')}">${escHtml(L('unlikely', 'Unlikely'))}</button>
          </div>
          ${edgeResult()}
        </section>

        <section class="solo-panel" aria-labelledby="solo-scene-title">
          <h2 id="solo-scene-title">${escHtml(L('sceneTitle', 'The Scene Card'))}</h2>
          <p class="solo-help">${escHtml(L('sceneHelp', 'Write where you are and what you mean to do, then test it.'))}</p>
          <div class="solo-row">
            <input type="text" id="solo-scene" aria-label="${escHtml(L('sceneLabel', 'Scene'))}" placeholder="${escHtml(L('scenePlaceholder', 'Halvar reaches the levee at dusk to ask for work.'))}">
            <button type="button" class="btn btn-primary" data-call="soloScene">${escHtml(L('sceneButton', 'Turn the Scene Card'))}</button>
          </div>
          <p class="solo-muted">${escHtml(pressure
              ? L('pressureOn', 'Under pressure: a Threat Timer is at least half full, so a 10 also alters the scene.')
              : L('pressureOff', 'No Threat Timer is half full.'))}</p>
          ${sceneResult()}
        </section>

        <section class="solo-panel" aria-labelledby="solo-cards-title">
          <h2 id="solo-cards-title">${escHtml(L('cardsTitle', 'Turn a Card'))}</h2>
          <p class="solo-help">${escHtml(L('cardsHelp', 'Read it as a consequence when something went wrong, as a discovery when you ask what is there.'))}</p>
          <div class="solo-row">
            <label for="solo-region" class="solo-muted">${escHtml(L('regionLabel', 'Discoveries from'))}</label>
            <select id="solo-region" data-call-change="soloRegion" data-args-change="${callArgs(VALUE)}">
              <option value="" ${region ? '' : 'selected'}>${escHtml(L('roadside', 'The Roadside Deck'))}</option>
              ${names.map(n => `<option value="${escHtml(n)}" ${n === region ? 'selected' : ''}>${escHtml(n)}</option>`).join('')}
            </select>
          </div>
          <div class="solo-row">
            <button type="button" class="btn btn-secondary" data-call="soloTurn" data-args="${callArgs('consequence')}">${escHtml(L('asConsequenceButton', 'As a consequence'))}</button>
            <button type="button" class="btn btn-secondary" data-call="soloTurn" data-args="${callArgs('discovery')}">${escHtml(L('asDiscoveryButton', 'As a discovery'))}</button>
            <button type="button" class="btn btn-sm btn-secondary" data-call="soloNewDeck">${escHtml(L('newDeck', 'New deck'))}</button>
          </div>
          <p class="solo-muted">${escHtml(remaining ? L('remaining', '{{count}} cards left in the deck.', { count: remaining }) : L('fresh', 'The next card starts a fresh deck.'))}</p>
          ${last.card ? `<div class="solo-result" role="status">${readingHtml(last.card)}</div>` : ''}
        </section>

        <section class="solo-panel" aria-labelledby="solo-hand-title">
          <h2 id="solo-hand-title">${escHtml(L('handTitle', 'The Hand'))}</h2>
          <p class="solo-help">${escHtml(L('handHelp', "Add 1 SB for every 1 rolled. Outside a fight, spend a roll's SB at once; in a fight, roll the opposition's turn at the end of each exchange."))}</p>
          <div class="solo-row">
            <button type="button" class="btn btn-sm btn-secondary" data-call="soloHand" data-args="${callArgs(-1)}" aria-label="${escHtml(L('handMinus', 'Remove 1 SB'))}">−</button>
            <span class="solo-hand" aria-live="polite">${s.hand}</span>
            <button type="button" class="btn btn-sm btn-secondary" data-call="soloHand" data-args="${callArgs(1)}" aria-label="${escHtml(L('handPlus', 'Add 1 SB'))}">+</button>
            <button type="button" class="btn btn-primary" data-call="soloSpend">${escHtml(L('spend', 'Spend the Hand'))}</button>
          </div>
          <div class="solo-row">
            <button type="button" class="btn btn-secondary" data-call="soloIntent">${escHtml(L('intentButton', "Opposition's turn"))}</button>
            <button type="button" class="btn btn-secondary" data-call="soloTarget">${escHtml(L('targetButton', 'Choose a target'))}</button>
            <button type="button" class="btn btn-secondary" data-call="soloLongRoad">${escHtml(L('longRoadButton', 'The Long Road'))}</button>
          </div>
          <p class="solo-muted">${escHtml(L('pressHint', "Gathered SB at the Signature's price, or 3, mean Press without rolling."))}</p>
          ${handResult()}
        </section>

        <section class="solo-panel" aria-labelledby="solo-truth-title">
          <h2 id="solo-truth-title">${escHtml(L('truthTitle', 'The Truth'))}</h2>
          <p class="solo-help">${escHtml(L('truthHelp', 'Turn a clue card for each tick of the Truth. When it fills, the highest Heart is who, Spade where, Club why and Diamond the proof.'))}</p>
          <div class="solo-row">
            <button type="button" class="btn btn-secondary" data-call="soloClue">${escHtml(L('clueButton', 'Turn a clue card'))}</button>
            <button type="button" class="btn btn-primary" data-call="soloReadTruth">${escHtml(L('readTruth', 'Read the Truth'))}</button>
            <button type="button" class="btn btn-sm btn-secondary" data-call="soloClearClues">${escHtml(L('clearClues', 'Clear'))}</button>
          </div>
          ${truthResult()}
        </section>

        <section class="solo-panel solo-wide" aria-labelledby="solo-log-title">
          <h2 id="solo-log-title">${escHtml(L('logTitle', 'Journal'))}</h2>
          <div class="solo-row">
            <input type="text" id="solo-note" aria-label="${escHtml(L('noteLabel', 'Journal note'))}" placeholder="${escHtml(L('notePlaceholder', 'On a Miss, the watchman decides.'))}">
            <button type="button" class="btn btn-secondary" data-call="soloNote">${escHtml(L('addNote', 'Add'))}</button>
            <button type="button" class="btn btn-sm btn-secondary" data-call="soloClearLog">${escHtml(L('clearLog', 'Clear journal'))}</button>
          </div>
          ${s.log.length ? `<ul class="solo-log">${s.log.map(e => `<li><time datetime="${escHtml(e.at)}">${escHtml(new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</time>${escHtml(e.text)}</li>`).join('')}</ul>`
              : `<p class="solo-muted">${escHtml(L('logEmpty', 'Every roll and card is written here as you play.'))}</p>`}
        </section>
      </div>
    </article>`;
}

function rerender() {
    if (container) container.innerHTML = html();
}

export async function render(el) {
    container = el;
    rerender();
    try {
        decks = await import('@features/decks/index.js');
        await decks.ensureRegionsReady?.();
        const saved = solo().region;
        if (saved && saved !== decks.getSelectedRegion?.()) await decks.setSelectedRegion(saved);
    } catch (err) {
        console.warn('[Solo] Regional decks unavailable; using the Roadside Deck.', err);
        decks = null;
    }
    rerender();
}

export function onActivate() { rerender(); }
export function onDeactivate() {}
export function refresh() { rerender(); }
export function destroy() { container = null; }

export default { render, onActivate, onDeactivate, refresh, destroy };
