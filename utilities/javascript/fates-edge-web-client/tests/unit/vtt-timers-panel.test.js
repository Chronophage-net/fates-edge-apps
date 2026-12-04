import { describe, it, assert, assertEqual } from '../runner.js';
import { tableTimers, renderTableTimersHtml, tickTableTimer, newTableTimer } from '../../js/features/vtt/table-ui.js';

describe('VTT timers panel', () => {
    const timers = () => [
        { id: 'a', name: 'Guards <return>', kind: 'threat', segments: 4, current: 3, consequence: 'They find you' },
        { id: 'b', name: 'Shelved', segments: 4, current: 1, active: false },
        { id: 'c', name: 'The duke’s levy', segments: 8, current: 2, scope: 'campaign' },
    ];

    it('shows scene timers in play, not shelved or campaign clocks', () => {
        assertEqual(tableTimers(timers()).map(t => t.id).join(), 'a');
        const html = renderTableTimersHtml(timers());
        assert(html.includes('Guards &lt;return&gt;'));
        assert(!html.includes('levy'));
        assert(!html.includes('data-vtt-tick'));
        assert(html.includes('When it fills: They find you'));
    });

    it('gives the GM tick buttons and warns past three running', () => {
        const many = [1, 2, 3, 4].map(i => ({ id: `t${i}`, name: `T${i}`, segments: 4, current: 0 }));
        const html = renderTableTimersHtml(many, { isGM: true });
        assertEqual((html.match(/data-vtt-tick=/g) || []).length, 12);
        assert(html.includes('vtt-timer-load'));
    });

    it('ticks by the SRD amounts and reports when one fills', () => {
        const list = timers();
        const r = tickTableTimer(list, 'a', 'clean');
        assertEqual(r.timer.current, 4);
        assert(r.justFilled);
        assertEqual(tickTableTimer(list, 'a', 'back').timer.current, 3);
        assertEqual(tickTableTimer(list, 'zzz', 'clean'), null);
    });

    it('makes normalised scene timers from the form', () => {
        const t = newTableTimer({ name: '  Bridge  ', segments: 6, kind: 'threat', consequence: 'It falls' });
        assertEqual(t.name, 'Bridge');
        assertEqual(t.kind, 'threat');
        assertEqual(t.scope, 'scene');
        assertEqual(t.current, 0);
        assert(t.active);
    });
});
