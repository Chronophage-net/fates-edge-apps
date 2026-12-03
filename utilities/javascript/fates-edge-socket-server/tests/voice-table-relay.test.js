'use strict';
/**
 * The voice table layout (who sits where, for positional voice audio) is set
 * by the GM side and relayed to everyone on both transports.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { checkEventPermission, STORY_AUTHORITY_EVENTS } = require('../server/security.js');

describe('voice-table relay', () => {
    it('is GM-side only', () => {
        assert.ok(STORY_AUTHORITY_EVENTS.has('voice-table'));
        assert.ok(checkEventPermission('voice-table', 'player'), 'a player must not rearrange the table');
        assert.strictEqual(checkEventPermission('voice-table', 'gm'), null);
    });
    it('is relayed by both transports', () => {
        const ws = fs.readFileSync(path.join(__dirname, '../server/ws-handlers.js'), 'utf8');
        const sio = fs.readFileSync(path.join(__dirname, '../server/socketio-handlers.js'), 'utf8');
        assert.ok(ws.includes("case 'voice-table':"));
        assert.ok(/relayEvents[\s\S]*'voice-table'/.test(sio));
    });
});
