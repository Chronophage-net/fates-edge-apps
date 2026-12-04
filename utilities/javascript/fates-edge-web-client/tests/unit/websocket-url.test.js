import { describe, it, assertEqual } from '../runner.js';
import { toWebSocketUrl } from '../../js/core/connection-defaults.js';

// Regression: "http://host:port" (the Server URL field's own default) became
// "ws://http://host:port", which never connects.
describe('toWebSocketUrl', () => {
    it('maps http(s) to ws(s)', () => {
        assertEqual(toWebSocketUrl('http://localhost:10000'), 'ws://localhost:10000');
        assertEqual(toWebSocketUrl('https://table.example.com/'), 'wss://table.example.com');
        assertEqual(toWebSocketUrl(' HTTPS://Table.example.com '), 'wss://Table.example.com');
    });
    it('keeps ws(s) and adds a scheme to a bare host', () => {
        assertEqual(toWebSocketUrl('wss://a.example/'), 'wss://a.example');
        assertEqual(toWebSocketUrl('ws://127.0.0.1:3000'), 'ws://127.0.0.1:3000');
        assertEqual(toWebSocketUrl('127.0.0.1:3000', false), 'ws://127.0.0.1:3000');
        assertEqual(toWebSocketUrl('a.example', true), 'wss://a.example');
    });
});
