import { describe, it, assertEqual, assertTrue } from '../runner.js';
import { connectionFeedback, closeCodeFeedback, isFinalCloseCode } from '../../js/core/connection-feedback.js';
import { readFileSync } from 'node:fs';
describe('Connection recovery feedback', () => {
    it('handles both direct transport errors and wrapped errors', () => {
        const error = { code: 'ROOM_PASSWORD_INVALID', message: 'old message' };
        assertEqual(connectionFeedback(error), connectionFeedback({ error }));
        assertTrue(connectionFeedback(error).includes('host'));
    });
    it('offers fresh credentials for managed access without echoing a credential', () => {
        const text = connectionFeedback({ code: 'MANAGED_ACCESS_REJECTED', message: 'private token' });
        assertTrue(text.includes('fresh'));
        assertTrue(!text.includes('private token'));
    });
    it('keeps older server messages and supplies a network fallback', () => {
        assertEqual(connectionFeedback(new Error('Legacy server error')), 'Legacy server error');
        assertTrue(connectionFeedback(null).includes('network'));
    });
    it('treats the server\'s 4000-range refusals as final, and network closes as retryable', () => {
        for (const code of [4000, 4001, 4002, 4003, 4004]) assertTrue(isFinalCloseCode(code), String(code));
        // 4008 handshake timeout, 1013 room moved, 1001 shutdown, 1011 server error: try again.
        for (const code of [1000, 1001, 1006, 1011, 1013, 4008]) assertTrue(!isFinalCloseCode(code), String(code));
    });
    it('names each refusal from its close code and reason', () => {
        assertEqual(closeCodeFeedback(4001, 'Kicked by GM'), connectionFeedback({ code: 'ROOM_KICKED' }));
        assertEqual(closeCodeFeedback(4002, 'Banned'), connectionFeedback({ code: 'ROOM_BANNED' }));
        assertEqual(closeCodeFeedback(4003, 'Incorrect password'), connectionFeedback({ code: 'ROOM_PASSWORD_INVALID' }));
        assertEqual(closeCodeFeedback(4003, 'Room full'), connectionFeedback({ code: 'ROOM_FULL' }));
        assertEqual(closeCodeFeedback(4003, 'Not invited to this side task'), connectionFeedback({ code: 'ROOM_INVITATION_REQUIRED' }));
        assertEqual(closeCodeFeedback(4003, 'Managed room access rejected'), connectionFeedback({ code: 'MANAGED_ACCESS_REJECTED' }));
    });
    it('stops reconnecting after a final close, and handles a kick on both transports', () => {
        const src = readFileSync(new URL('../../js/core/websocket.js', import.meta.url), 'utf8');
        const onclose = src.slice(src.indexOf('ws.onclose = (event) =>'), src.indexOf('ws.onerror ='));
        assertTrue(onclose.indexOf('isFinalCloseCode(event.code)') !== -1 && onclose.indexOf('isFinalCloseCode(event.code)') < onclose.indexOf('config.reconnect'),
            'the final-code check must come before the automatic reconnect');
        assertTrue(src.includes("case 'kicked':"), 'plain WebSocket names the kicked message');
        assertTrue(src.includes("socket.on('kicked'"), 'Socket.IO listens for kicked');
    });
});
