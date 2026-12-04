const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const proto = require('../lib/protocol');
const tui = require('../lib/tui');

describe('protocol', () => {
    test('reads chat in both shapes (regression: web chat printed "undefined")', () => {
        assert.equal(proto.chatFrom({ sender: 'Ana', text: 'hi' }).text, 'hi');
        const web = proto.chatFrom({ message: { sender: 'GM', text: 'The bridge groans.', verifiedGM: true } });
        assert.equal(web.sender, 'GM');
        assert.equal(web.text, 'The bridge groans.');
        assert.equal(web.verifiedGM, true);
        assert.equal(proto.chatFrom({ message: { sender: 'Bo', text: 'psst', recipient: 'c1' } }).whisper, true);
        assert.equal(proto.chatFrom({ sender: 'Bo', text: 'all', recipient: 'all' }).whisper, false);
    });

    test('a GM seat update without a clientId is for this client', () => {
        assert.equal(proto.roleUpdateTarget({ role: 'gm', seatToken: 't' }, 'me'), 'me');
        assert.equal(proto.roleUpdateTarget({ role: 'player', clientId: 'other' }, 'me'), 'other');
    });

    test('timers: sane numbers, shelved spelled out', () => {
        const t = proto.timerView({ name: 'Unrest', current: 9, segments: 6, active: false, description: 'Riots' });
        assert.equal(t.current, 6);
        assert.equal(t.full, true);
        assert.equal(t.shelved, true);
        assert.equal(proto.timerView(null), null);
    });

    test('/check arguments and the web VTT roll line', () => {
        assert.deepEqual(proto.parseCheckArgs(['3', '2', '4', 'desp', '1', 'climb', 'the', 'wall']),
            { attr: 3, skill: 2, dv: 4, pos: 'desperate', boons: 1, note: 'climb the wall' });
        assert.equal(proto.parseCheckArgs(['x']).error, 'usage');
        assert.equal(proto.parseCheckArgs(['3']).pos, 'controlled');
        const line = proto.rollLine({ outcome: 'Partial', dice: [5, 8, 1], successes: 2, storyBeats: 1, resultText: 'Partial Success' }, { attr: 3, skill: 2, dv: 3, pos: 'controlled' });
        assert.equal(line, '[Partial] 3+2 vs DV3 (controlled) → 5 8 1 | S:2 SB:1 — Partial Success');
        assert.equal(proto.rollDataFor({ storyBeats: 1 }, 'id1').rollId, 'id1');
    });
});

describe('curses helpers', () => {
    test('history walks back and forward and keeps the draft', () => {
        const h = new tui.InputHistory();
        h.push('/roll 1d6'); h.push('hello'); h.push('hello'); h.push('  ');
        assert.equal(h.items.length, 2);
        assert.equal(h.prev('half typ'), 'hello');
        assert.equal(h.prev(), '/roll 1d6');
        assert.equal(h.prev(), '/roll 1d6');
        assert.equal(h.next(), 'hello');
        assert.equal(h.next(), 'half typ');
    });

    test('tab completes commands, subcommands and names', () => {
        const tree = { timer: ['add', 'tick', 'shelve'], theme: ['amber'], connect: [], w: [] };
        assert.equal(tui.complete('/ti', tree).line, '/timer ');
        const amb = tui.complete('/t', tree);
        assert.deepEqual(amb.options, ['theme', 'timer']);
        assert.equal(amb.line, '/t');
        assert.equal(tui.complete('/timer sh', tree).line, '/timer shelve ');
        assert.deepEqual(tui.complete('/timer t', tree).options, []);
        assert.equal(tui.complete('/timer t', tree).line, '/timer tick ');
        assert.equal(tui.complete('/w an', tree, ['Ana', 'Bram']).line, '/w Ana ');
        assert.equal(tui.complete('thanks br', tree, ['Ana', 'Bram']).line, 'thanks Bram ');
    });

    test('timer bars fit their width', () => {
        assert.equal(tui.bar(2, 4), '▰▰▱▱');
        assert.equal(tui.bar(12, 24, 12).length, 12);
        assert.equal(tui.bar(-1, 4), '▱▱▱▱');
    });

    test('sidebar escapes names so they cannot restyle it', () => {
        const out = tui.sidebarContent({ version: '3', connected: true, roomCode: 'R', name: '{red-fg}x', role: 'gm', region: 'A', deck: 50,
            clients: [{ name: '{bold}Eve', role: 'player', self: false }], timers: [proto.timerView({ name: 'Guards', current: 4, segments: 4 }), proto.timerView({ name: 'Old debt', segments: 6, active: false })] }, 28);
        assert.ok(!out.includes('{bold}Eve'));
        assert.ok(out.includes('{open}bold{close}Eve'));
        assert.ok(out.includes('🔔'), 'a full timer is flagged');
        assert.ok(out.includes('⏸ Old debt'), 'shelved timers listed apart');
    });

    test('ANSI art keeps colour but loses cursor moves, SAUCE and overlong lines', () => {
        const art = '\x1b[2J\x1b[1;31mAB\x1b[3CC\x1b[0m\r\nXYZ\x1aSAUCE00 junk';
        const out = tui.ansiForPane(art, 4);
        assert.ok(!out.includes('\x1b[2J'));
        assert.ok(!out.includes('SAUCE'));
        assert.ok(out.includes('\x1b[1;31m'));
        assert.equal(out.split('\n')[0].replace(/\x1b\[[0-9;]*m/g, ''), 'AB  ');
    });
});

describe('command parsing', () => {
    test('timer names can have spaces (regression: one word only)', () => {
        assert.deepEqual(proto.parseTimerAdd(['The', 'bridge', 'gives', 'way', '6', 'It', 'falls']), { name: 'The bridge gives way', segments: 6, description: 'It falls' });
        assert.deepEqual(proto.parseTimerAdd(['Guards', '4']), { name: 'Guards', segments: 4, description: '' });
        assert.equal(proto.parseTimerAdd(['6', 'x']).error, 'usage');
        assert.equal(proto.parseTimerAdd(['NoNumber']).error, 'usage');
        assert.deepEqual(proto.parseNameAmount(['The', 'bridge', '+2']), { name: 'The bridge', amount: 2 });
        assert.deepEqual(proto.parseNameAmount(['The', 'bridge']), { name: 'The bridge', amount: 1 });
        assert.deepEqual(proto.parseNameAmount(['1']), { name: '1', amount: 1 }, 'a lone number is a name');
    });
    test('refused admissions are final; drops and timeouts retry', () => {
        for (const c of [4000, 4001, 4002, 4003, 4004]) assert.equal(proto.isFinalClose(c), true, String(c));
        for (const c of [1000, 1001, 1006, 4008]) assert.equal(proto.isFinalClose(c), false, String(c));
    });
});
