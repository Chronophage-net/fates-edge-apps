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
