import { describe, it, assert, assertEqual } from '../runner.js';
import {
    newDeck, turnCard, rollEdgeDie, edgeAnswer, sceneOutcome, rankBand, handTier, handCards,
    opposeIntent, opposeTarget, readTruth, worldTurnLikelihood, worldTurnTicks, longRoadFate,
    underPressure, roadsideEntry, rankValue, plainText, regionEntry,
} from '../../js/features/solo/rules.js';

/** An rng that yields the given d10 faces in order. */
const dice = (...faces) => { let i = 0; return () => (faces[i++] - 1) / 10 + 0.05; };

describe('Solo Play: the Edge Die', () => {
    it('reads the kept die from 10 Yes, and down to 1 No, and', () => {
        const want = { 10: 'yes-and', 9: 'yes', 7: 'yes', 6: 'yes-but', 5: 'no-but', 4: 'no', 2: 'no', 1: 'no-and' };
        for (const [die, answer] of Object.entries(want)) assertEqual(edgeAnswer(Number(die)), answer, `die ${die}`);
    });
    it('rerolls a failure once when Likely, and keeps the second die', () => {
        const r = rollEdgeDie('likely', dice(3, 8));
        assertEqual(r.rolls.join(','), '3,8');
        assertEqual(r.answer, 'yes');
        assertEqual(rollEdgeDie('likely', dice(7)).rolls.length, 1, 'a success stands');
    });
    it('rerolls a 6–9 once when Unlikely, never a 10', () => {
        assertEqual(rollEdgeDie('unlikely', dice(8, 4)).answer, 'no');
        assertEqual(rollEdgeDie('unlikely', dice(10)).rolls.length, 1);
        assertEqual(rollEdgeDie('unlikely', dice(3)).rolls.length, 1);
    });
    it('keeps whatever an Even roll shows', () => {
        const r = rollEdgeDie('even', dice(5));
        assertEqual(r.answer, 'no-but');
        assertEqual(r.rolls.length, 1);
    });
    it('comes out yes 75%, 50% and 30% of the time', () => {
        const odds = like => {
            let yes = 0;
            for (let a = 1; a <= 10; a++) for (let b = 1; b <= 10; b++) if (rollEdgeDie(like, dice(a, b)).yes) yes++;
            return yes;
        };
        assertEqual(odds('likely'), 75);
        assertEqual(odds('even'), 50);
        assertEqual(odds('unlikely'), 30);
    });
});

describe('Solo Play: cards', () => {
    it('builds 54 cards and starts a new deck only when the old one is empty', () => {
        assertEqual(newDeck().length, 54);
        const first = turnCard([], () => 0.3);
        assert(first.reshuffled);
        assertEqual(first.deck.length, 53);
        const next = turnCard(first.deck);
        assert(!next.reshuffled);
        assertEqual(next.card, first.deck[0]);
    });
    it('reads Scene Cards, with a 10 altering the scene only under pressure', () => {
        assertEqual(sceneOutcome({ suit: 'clubs', rank: '7' }), 'expected');
        assertEqual(sceneOutcome({ suit: 'spades', rank: 'J' }), 'altered');
        assertEqual(sceneOutcome({ suit: 'hearts', rank: 'A' }), 'interrupted');
        assertEqual(sceneOutcome({ suit: 'joker', rank: 'red' }), 'crown');
        assertEqual(sceneOutcome({ suit: 'hearts', rank: '10' }), 'expected');
        assertEqual(sceneOutcome({ suit: 'hearts', rank: '10' }, true), 'altered');
    });
    it('bands ranks and looks up the Roadside Deck', () => {
        assertEqual(rankBand({ suit: 'clubs', rank: '4' }), 'small');
        assertEqual(rankBand({ suit: 'clubs', rank: '10' }), 'community');
        assertEqual(rankBand({ suit: 'clubs', rank: 'Q' }), 'named');
        assertEqual(rankBand({ suit: 'clubs', rank: 'A' }), 'region');
        assertEqual(roadsideEntry({ suit: 'hearts', rank: '9' }), 'A healer who asks no questions');
        assertEqual(roadsideEntry({ suit: 'diamonds', rank: 'A' }), 'A relic that wants a bearer');
        assertEqual(roadsideEntry({ suit: 'joker', rank: 'black' }), null);
    });
});

describe('Solo Play: the Hand and the opposition', () => {
    it('spends at the SRD menu tier with one card per SB, up to three', () => {
        assertEqual([0, 1, 2, 3, 4, 7].map(handTier).join(','), '0,1,2,3,4,4');
        assertEqual([0, 1, 2, 3, 5].map(handCards).join(','), '0,1,2,3,3');
    });
    it('reads intent and target from a d10', () => {
        assertEqual([1, 3, 4, 7, 8, 10].map(opposeIntent).join(','), 'gather,gather,strike,strike,press,press');
        assertEqual(opposeTarget(3), 'hero');
        assertEqual(opposeTarget(4), 'follower');
    });
    it('counts a Threat Timer at least half full as pressure', () => {
        assert(!underPressure([{ kind: 'threat', segments: 8, current: 3 }]));
        assert(underPressure([{ kind: 'threat', segments: 8, current: 4 }]));
        assert(!underPressure([{ kind: 'progress', segments: 4, current: 4 }]));
        assert(!underPressure([{ kind: 'threat', segments: 4, current: 4, active: false }]));
    });
});

describe('Solo Play: the Truth, the world turn and the Long Road', () => {
    it('takes the highest clue of each suit and names what is missing', () => {
        const truth = readTruth([
            { suit: 'hearts', rank: '4' }, { suit: 'hearts', rank: 'Q' }, { suit: 'clubs', rank: '9' },
            { suit: 'joker', rank: 'red' }, { suit: 'spades', rank: '2' },
        ]);
        assertEqual(truth.who.rank, 'Q');
        assertEqual(truth.where.rank, '2');
        assertEqual(truth.why.rank, '9');
        assertEqual(truth.proof, null);
        assertEqual(truth.missing.join(','), 'proof');
        assertEqual(rankValue({ suit: 'hearts', rank: 'A' }), 14);
    });
    it('asks the world turn by neglect and ticks on a yes', () => {
        assertEqual(worldTurnLikelihood('ignored'), 'likely');
        assertEqual(worldTurnLikelihood('opposed'), 'unlikely');
        assertEqual(['yes-and', 'yes', 'yes-but', 'no-but', 'no', 'no-and'].map(worldTurnTicks).join(','), '2,1,1,0,0,0');
    });
    it('turns death into a fate by suit, and a joker turns again', () => {
        assertEqual(longRoadFate({ suit: 'hearts', rank: '2' }), 'taken');
        assertEqual(longRoadFate({ suit: 'diamonds', rank: 'K' }), 'bargained');
        assertEqual(longRoadFate({ suit: 'joker', rank: 'red' }), null);
    });
});

describe('Solo Play: region card text', () => {
    it('strips markup to plain text, including tags nested to survive one pass', () => {
        assertEqual(plainText('<<b>script>alert(1)<</b>/script>'), 'alert(1)');
        assert(!/[<>]/.test(plainText('a <<i>b</i> c >')), 'no angle bracket survives');
        const entry = regionEntry({ suit: 'hearts', rank: 'Q' }, { hearts: { Q: '<strong>The Widow</strong>: knows <em>every</em> road' } });
        assertEqual(entry.title, 'The Widow');
        assertEqual(entry.text, 'knows every road');
    });
});

