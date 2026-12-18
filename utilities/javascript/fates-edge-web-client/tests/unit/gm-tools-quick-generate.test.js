import { describe, it, assertEqual, assertTrue, assertFalse } from '../runner.js';
import { transformRegionData } from '../../js/features/decks/index.js';
import { cardEntryFromRegion } from '../../js/features/gm-tools/index.js';

// Quick Generate read each suit of the loaded region as an array and picked an
// entry by hash. The Decks feature keys suits by rank, so every lookup came
// back undefined: the NPC showed "Motivation: undefined", and location and
// rumor threw ("Error generating location/rumor").
const raw = {
    id: 'test-region',
    title: 'Test Region',
    places: [{ rank: 7, title: 'The Salt Stair', description: 'Steps cut down to a drowned quay.', flavor: '<b>wet</b> stone', leverage_types: ['access'] }],
    people_and_factions: [{ rank: 'K', title: 'Ferrywarden Osk', description: 'Keeps the crossing and its toll.', what_they_carry: 'the ferry key' }],
    complications: [{ rank: 14, title: 'Tide Turns', description: 'The water comes back early.' }],
    rewards: [],
};
const data = transformRegionData(raw);
const card = (suit, rank) => ({ suit, rank });

describe('GM Tools Quick Generate: card lookup', () => {
    it('reads the rank-keyed entry Decks builds for each suit', () => {
        const place = cardEntryFromRegion(card('spades', '7'), data);
        assertEqual(place.title, 'The Salt Stair');
        assertTrue(place.text.startsWith('Steps cut down to a drowned quay.'));
        assertTrue(place.full.includes('[Leverage: access]'));
        assertEqual(cardEntryFromRegion(card('hearts', 'K'), data).title, 'Ferrywarden Osk');
        assertEqual(cardEntryFromRegion(card('clubs', 'A'), data).title, 'Tide Turns');
    });
    it('returns plain text with the region markup stripped', () => {
        const place = cardEntryFromRegion(card('spades', '7'), data);
        assertFalse(/[<>]/.test(place.full));
        assertTrue(place.full.includes('wet stone'));
    });
    it('returns null for a Joker, a blank rank, or no region, so each generator falls back', () => {
        assertEqual(cardEntryFromRegion({ suit: 'joker', rank: 'Red', isJoker: true }, data), null);
        assertEqual(cardEntryFromRegion(card('diamonds', '5'), data), null);
        assertEqual(cardEntryFromRegion(card('spades', '7'), null), null);
        assertEqual(cardEntryFromRegion(undefined, data), null);
    });
});
