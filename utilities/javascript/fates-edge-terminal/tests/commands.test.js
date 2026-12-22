const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const S = require('../lib/state');
const { COMMANDS, COMMAND_TREE, handleInputLine } = require('../lib/commands');

const capture = (fn) => {
    const lines = [];
    const orig = console.log;
    console.log = (...a) => lines.push(a.join(' ').replace(/\x1b\[[0-9;]*m/g, ''));
    try { fn(); } finally { console.log = orig; }
    return lines.join('\n');
};

test('every command in /help has a handler, and completion knows them all', () => {
    const helpText = capture(() => COMMANDS.help({ cmd: 'help', args: [], argStr: '' }));
    const listed = [...new Set([...helpText.matchAll(/^\s+\/([a-z-]+)/gm)].map(m => m[1]))];
    assert.ok(listed.length > 30, 'help lists the commands');
    for (const name of listed) assert.ok(COMMANDS[name], `/${name} is in /help but has no handler`);
    for (const name of Object.keys(COMMANDS)) assert.ok(COMMAND_TREE[name], name);
    assert.deepEqual(COMMAND_TREE.timer, ['add', 'tick', 'shelve', 'activate', 'remove', 'list']);
});

test('dispatch: arguments, aliases, unknown commands, chat when offline', () => {
    capture(() => handleInputLine('/name  Ada Quill '));
    assert.equal(S.clientName, 'Ada Quill');
    assert.equal(COMMANDS.r, COMMANDS.roll);
    assert.equal(COMMANDS.exit, COMMANDS.quit);
    assert.match(capture(() => handleInputLine('/nosuch thing')), /Unknown command: \/nosuch/);
    assert.match(capture(() => handleInputLine('hello there')), /Not connected/);
    assert.match(capture(() => handleInputLine('/__proto__')), /Unknown command/);
});

test('/whoami shows the identity card and the login status (two blocks, one was unreachable)', () => {
    const out = capture(() => handleInputLine('/whoami'));
    assert.match(out, /Identity Card/);
    assert.match(out, /Not logged in|Logged in as/);
});

test('no module reaches back up past the layer order except the one lazy disconnect', () => {
    const lib = path.join(__dirname, '..', 'lib');
    const lazy = fs.readdirSync(lib).filter(f => f.endsWith('.js'))
        .flatMap(f => [...fs.readFileSync(path.join(lib, f), 'utf8').matchAll(/require\('\.\/(\w+)'\)\.(\w+)/g)].map(m => `${f}→${m[1]}.${m[2]}`));
    assert.deepEqual(lazy, ['messages.js→connection.disconnect']);
});

test('/modules push|cleanup ask the server, which loads and checks the module', () => {
    const WebSocket = require('ws');
    const sent = [];
    const saved = { ws: S.ws, connected: S.connected };
    S.ws = { readyState: WebSocket.OPEN, send: raw => sent.push(JSON.parse(raw)) };
    S.connected = true;
    try {
        capture(() => handleInputLine('/modules push sample-mod'));
        capture(() => handleInputLine('/modules cleanup sample-mod'));
        capture(() => handleInputLine('/modules list'));
    } finally { Object.assign(S, { ws: saved.ws, connected: saved.connected }); }
    // A bare 'module-push' carried only an id: tables got an empty push.
    assert.deepEqual(sent.map(m => m.type), ['module-push-request', 'module-cleanup-request', 'module-list']);
    assert.equal(sent[0].moduleId, 'sample-mod');
});

test('server replies to /modules and the X-card reach the log', () => {
    const { handleMessage } = require('../lib/messages');
    const show = msg => capture(() => handleMessage(msg));
    assert.match(show({ type: 'module-list-response', modules: [{ id: 'a', name: 'Alpha' }] }), /Loaded modules: Alpha/);
    assert.match(show({ type: 'module-push-response', success: true, module: { id: 'a', manifest: { name: 'Alpha' } } }), /Pushed Alpha/);
    assert.match(show({ type: 'module-push-response', error: 'Module not found' }), /Push failed: Module not found/);
    assert.match(show({ type: 'module-cleanup-response', success: true, moduleId: 'a' }), /Cleanup sent for a/);
    assert.match(show({ type: 'x-card-raised', from: 'Wren' }), /X-card raised by Wren/);
    assert.match(show({ type: 'x-card-resumed', from: 'Wren' }), /resumes/);
});
