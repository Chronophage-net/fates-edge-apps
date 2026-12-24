'use strict';
/** The end of a scene is called by the GM side and relayed on both transports. */
const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { checkEventPermission } = require('../server/security.js');

describe('scene-ended relay', () => {
    it('is GM-side only', () => {
        for (const role of ['player', 'spectator']) assert.ok(checkEventPermission('scene-ended', role), role);
        for (const role of ['gm', 'co-gm']) assert.strictEqual(checkEventPermission('scene-ended', role), null, role);
    });
    it('is relayed by both transports', () => {
        const read = f => fs.readFileSync(path.join(__dirname, '../server', f), 'utf8');
        assert.ok(read('ws-handlers.js').includes("case 'scene-ended':"));
        assert.ok(/relayEvents[\s\S]*'scene-ended'/.test(read('socketio-handlers.js')));
    });
});
