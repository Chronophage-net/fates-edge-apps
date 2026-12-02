import { describe, it, assertEqual, assert, assertFalse } from '../runner.js';
import { formatSrtTime, cleanCueText, cueDuration, buildSrt } from '../../js/core/srt.js';

describe('SRT: building the event subtitle track', () => {
    it('formats timestamps, including past 24 hours', () => {
        assertEqual(formatSrtTime(0), '00:00:00,000');
        assertEqual(formatSrtTime(3723004), '01:02:03,004');
        assertEqual(formatSrtTime(90000000), '25:00:00,000');
    });
    it('keeps text on safe lines', () => {
        assertEqual(cleanCueText('a\n\n\nb\r\nc'), 'a / b / c');
        assertEqual(cleanCueText('bell\u0007'), 'bell');
        assert(cleanCueText('x'.repeat(400)).length <= 300);
    });
    it('sizes cues to the text', () => {
        assertEqual(cueDuration('hi'), 2000); assertEqual(cueDuration('x'.repeat(500)), 7000);
    });
    it('numbers cues, sorts by time, and never writes a zero-length cue', () => {
        const srt = buildSrt([{ timeMs: 5000, type: 'roll', text: 'Wren rolled' }, { timeMs: 1000, type: 'deck', text: 'Drew a card' }, { timeMs: 1000, type: 'chat', text: 'Same moment' }]);
        const blocks = srt.trim().split('\n\n');
        assertEqual(blocks.length, 3);
        assert(blocks[0].startsWith('1\n00:00:01,000 --> '));
        assert(blocks[0].includes('[DECK] Drew a card'));
        for (const b of blocks) { const [, times] = b.split('\n'); const [s, e] = times.split(' --> '); assert(e > s, `zero-length cue ${times}`); }
        assert(blocks[2].includes('[ROLL] Wren rolled'));
    });
    it('a blank line in an event cannot break the file', () => {
        const srt = buildSrt([{ timeMs: 0, type: 'speech', text: 'one\n\ntwo' }, { timeMs: 3000, type: 'event', text: 'three' }]);
        assertEqual(srt.trim().split('\n\n').length, 2);
        assertFalse(/\n\n\n/.test(srt));
    });
});

import { chatEventFor } from '../../js/core/srt.js';
describe('SRT: what the VTT chat contributes', () => {
    it('captures rolls and chat, keeps whispers out, and strips HTML', () => {
        assertEqual(chatEventFor({ sender: 'Wren', text: '[Partial] 3+2 vs DV3 → 7 4 2', rollData: {} }).type, 'roll');
        assertEqual(chatEventFor({ sender: 'Wren', text: 'Hello' }).text, 'Wren: Hello');
        assertEqual(chatEventFor({ sender: 'Wren', text: 'psst', whisper: true }), null);
        assertEqual(chatEventFor({ sender: 'GM', text: 'secret', recipient: 'Wren' }), null);
        assertEqual(chatEventFor({ sender: 'System', text: '<strong>Scene</strong> ends<br>now' }).text, 'Scene ends / now');
        assertEqual(chatEventFor({ sender: 'Deck', text: 'King of Crowns' }).type, 'deck');
    });
});
