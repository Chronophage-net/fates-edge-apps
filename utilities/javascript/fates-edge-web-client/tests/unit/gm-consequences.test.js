import { describe, it, assert, assertEqual } from '../runner.js';
import { drawCountForSpend, severityOf, highestCard, latestRoll, drawCues, crownSpreadClocks, deckTextHtml, FORESHADOW_SEGMENTS, CROWN_TIMER_SEGMENTS } from '../../js/features/gm-tools/consequences.js';

const card = (rank, suit = 'spades') => ({ rank, suit });

describe('Deck of Consequences (SRD §19)', () => {
    it('draws as many cards as SB spent, 1 to 3', () => {
        assertEqual(drawCountForSpend(0), 1);
        assertEqual(drawCountForSpend(2), 2);
        assertEqual(drawCountForSpend(7), 3);
    });

    it('reads severity from the highest rank, jokers first', () => {
        assertEqual(severityOf(card('A')).key, 'ace');
        assertEqual(severityOf(card('Q')).key, 'major');
        assertEqual(severityOf(card('9')).key, 'moderate');
        assertEqual(severityOf(card('5')).key, 'minor');
        assertEqual(severityOf(card('2')).key, 'omen');
        assertEqual(severityOf({ suit: 'joker', rank: 'Black', isJoker: true }).key, 'blackJoker');
        assertEqual(severityOf({ suit: 'joker', rank: 'Red', isJoker: true }).key, 'redJoker');
        assertEqual(highestCard([card('4'), card('K'), card('10')]).rank, 'K');
        assertEqual(highestCard([card('A'), { suit: 'joker', rank: 'Red', isJoker: true }]).rank, 'Red');
    });

    it('finds the newest roll at either end of the history', () => {
        const h = [{ id: 'b', timestamp: '2026-12-02T10:00:00Z' }, { id: 'a', timestamp: '2026-12-02T09:00:00Z' }, { id: 'c', timestamp: '2026-12-02T11:00:00Z' }];
        assertEqual(latestRoll(h).id, 'c');
    });

    it('raises the SRD cues and keeps quiet once dealt with', () => {
        const diceHistory = [{ id: 'r1', timestamp: '2026-12-02T10:00:00Z', storyBeats: 3 }];
        const timers = [{ id: 't1', name: 'Alarm', segments: 4, current: 4 }, { id: 't2', name: 'Shelved', segments: 4, current: 4, active: false }];
        const cues = Object.fromEntries(drawCues({ diceHistory, timers, lastSpend: 2 }).map(c => [c.key, c]));
        assert(cues.ones.on && cues.ones.count === 3);
        assert(cues.spend.on && cues.spend.count === 2);
        assert(cues.timer.on && cues.timer.detail === 'Alarm');
        const quiet = drawCues({ diceHistory, timers, lastSpend: 1, ack: { roll: 'r1', timers: ['t1'] } });
        assert(quiet.every(c => !c.on));
        assert(!drawCues({ diceHistory: [{ id: 'x', storyBeats: 2 }] })[0].on);
    });

    it('turns a Crown Spread into Foreshadow Timers [4] and one Campaign Timer [8]', () => {
        const cards = [{ position: 'Root', label: 'Five of Hearts', meaning: 'Old grudge' }, { position: 'Crown', label: 'King of Spades' }];
        const clocks = crownSpreadClocks(cards);
        assertEqual(clocks.length, 3);
        assert(clocks.slice(0, 2).every(t => t.segments === FORESHADOW_SEGMENTS && t.scope === 'campaign' && t.foreshadow));
        assertEqual(clocks[0].name, 'Root: Five of Hearts');
        assertEqual(clocks[2].segments, CROWN_TIMER_SEGMENTS);
        assert(clocks[2].crownTimer);
        assertEqual(crownSpreadClocks(cards, { existing: clocks }).length, 2);
    });

    it('escapes deck text and keeps bold', () => {
        const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        assertEqual(deckTextHtml('**Ace:** <em>lie</em>', esc), '<strong>Ace:</strong> <em>lie</em>');
        assertEqual(deckTextHtml('<img src=x onerror=alert(1)><em class="x">', esc), '&lt;img src=x onerror=alert(1)&gt;&lt;em class=&quot;x&quot;&gt;');
    });
});
