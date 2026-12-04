/**
 * What other people send to the table is shown as text, never run.
 *
 * Roll and deck details from other clients went into innerHTML as sent, so a
 * crafted roll ("outcome": "<img onerror=…>") ran script in every browser at
 * the table. And anyone can label a message "System", which got the rich
 * HTML set, images and links included.
 */
import { describe, it, assert } from '../runner.js';
import { renderRollDetails, renderDeckDetails, renderChatMessageText } from '../../js/features/vtt/vtt-core.js';

const EVIL = '<img src=x onerror="alert(1)">';

describe('VTT chat from other clients', () => {
    it('roll details escape the outcome and keep only numbers', () => {
        const html = renderRollDetails({ outcome: EVIL, dice: [10, EVIL, 3], successes: EVIL, storyBeats: 2 });
        assert(!html.includes('<img'), html);
        assert(html.includes('&lt;img'), 'the text is shown, escaped');
        assert(html.includes('S:0 SB:2'), 'non-numeric counts become 0');
        assert(!html.includes('onerror="'), 'no live handler');
    });

    it('deck details escape card names and drop a non-numeric count', () => {
        const html = renderDeckDetails({ cards: [{ rank: EVIL, suit: 'hearts' }], remaining: EVIL });
        assert(!html.includes('<img'), html);
        assert(!html.includes('Remaining'), 'a non-numeric remaining count is not shown');
    });

    it('a player\'s message is escaped; a "System" label gets no images or links', () => {
        assert(!renderChatMessageText(EVIL, 'Bram').includes('<img'), 'player text');
        const system = renderChatMessageText(`<div><strong>Cast</strong>${EVIL}<a href="https://x.example">official</a></div>`, 'System');
        assert(!system.includes('<img') && !system.includes('<a '), system);
    });
});
