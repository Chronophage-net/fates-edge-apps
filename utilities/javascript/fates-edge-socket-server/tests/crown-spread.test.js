const test = require('node:test');
const assert = require('node:assert/strict');
const deck = require('../server/deck');

test('a Crown Spread deals one of each suit, then the Right Hand and the Twist', () => {
    const pile = deck.buildDeck();
    const { cards, mainCards } = deck.dealCrownSpread(pile);
    assert.deepEqual(mainCards.slice(0, 4).map(c => c.suit), ['hearts', 'spades', 'clubs', 'diamonds']);
    assert.equal(cards.length, 6);
    assert.equal(new Set(cards).size, 6);
    assert.equal(pile.length, 48);
    // A pile that can't deal one is rebuilt in place.
    const short = pile.filter(c => c.suit !== 'hearts');
    assert.equal(deck.dealCrownSpread(short).cards.length, 6);
    assert.equal(short.length, 48);
});

test('the reading names all five positions, and only the Club sets a timer', () => {
    const card = (suit, rank) => ({ suit, rank, rankName: rank, suitName: suit });
    const main = [card('hearts', 'A'), card('spades', 'K'), card('clubs', '4'), card('diamonds', '3'), card('hearts', '9')];
    const r = deck.synthesiseCrownSpread(main, card('spades', '2'), {});
    for (const label of ['Root', 'Crest', 'Crown', 'Left Hand', 'Right Hand', 'Twist']) assert.ok(r.synthesis.includes(`${label}: `), label);
    assert.deepEqual(r.timer, { segments: 4, card: '4 of clubs' });
});
