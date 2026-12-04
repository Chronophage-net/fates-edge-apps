import { describe, it, assert, assertEqual } from '../runner.js';
import { parsePosition, parseRollArgs, parseTimerArgs, parseTickArgs, findTimer, findRecipient, runSlash, rollLine, rollDataFor } from '../../js/features/vtt/slash-commands.js';

function ctx(over = {}) {
    const log = { sent: [], notes: [], toasts: [], rolls: [], timers: [], cleared: 0 };
    const c = {
        sender: 'Bram', isGM: true, modeLabel: 'test',
        roster: () => [{ id: 'c1', name: 'Ilsa Varn' }, { id: 'c2', name: 'Bram' }],
        send: (text, from, to = 'all', meta = {}) => log.sent.push({ text, from, to, meta }),
        note: text => log.notes.push(text),
        roll: args => { log.rolls.push(args); return {}; },
        getTimers: () => log.timers,
        saveTimers: t => { log.timers = t; },
        clearChat: () => { log.cleared++; },
        toast: (text, type) => log.toasts.push({ text, type }),
        ...over,
    };
    return { c, log };
}

describe('VTT slash commands', () => {
    it('reads Positions in full or short', () => {
        assertEqual(parsePosition('dominant'), 'dominant');
        assertEqual(parsePosition('DES'), 'desperate');
        assertEqual(parsePosition('con'), 'controlled');
        assertEqual(parsePosition('sneak'), null);
    });

    it('parses /roll with optional Position, Boons and a note', () => {
        const a = parseRollArgs(['3', '2', '4', 'dom', '1', 'climb', 'the', 'wall']);
        assertEqual(JSON.stringify(a), JSON.stringify({ attr: 3, skill: 2, dv: 4, pos: 'dominant', boons: 1, note: 'climb the wall' }));
        const b = parseRollArgs(['3', '2', '3', 'pick', 'the', 'lock']);
        assertEqual(b.pos, 'controlled');
        assertEqual(b.boons, 0);
        assertEqual(b.note, 'pick the lock');
        assert(parseRollArgs(['x']).error);
        assert(parseRollArgs([]).error);
    });

    it('parses /timer and /tick from the end so names can have spaces', () => {
        assertEqual(JSON.stringify(parseTimerArgs(['The', 'bridge', 'gives', 'way', '6', 'threat'])), JSON.stringify({ name: 'The bridge gives way', segments: 6, kind: 'threat' }));
        assertEqual(parseTimerArgs(['Alarm']).segments, 4);
        assert(parseTimerArgs(['6']).error);
        assertEqual(JSON.stringify(parseTickArgs(['the', 'bridge', 'clean'])), JSON.stringify({ query: 'the bridge', amount: 2 }));
        assertEqual(parseTickArgs(['alarm', '-1']).amount, -1);
        assertEqual(parseTickArgs(['alarm']).amount, 1);
    });

    it('finds timers and whisper targets by the start of a name', () => {
        const timers = [{ id: 'a', name: 'Alarm', active: false }, { id: 'b', name: 'Alarm bells' }];
        assertEqual(findTimer(timers, 'alarm').id, 'a');
        assertEqual(findTimer(timers, 'alarm b').id, 'b');
        assertEqual(findRecipient([{ id: 'c1', name: 'Ilsa Varn' }], 'ilsa').value, 'c1');
        assertEqual(findRecipient([], 'GM').value, 'gm');
        assertEqual(findRecipient([{ name: 'Ilsa' }], 'zed'), null);
    });

    it('runs every command the help lists, in either mode', () => {
        const { c, log } = ctx();
        runSlash('/r 3 2 3 des', c);
        assertEqual(log.rolls[0].pos, 'desperate');
        runSlash('/me draws steel', c);
        assertEqual(log.sent.at(-1).text, '✦ Bram draws steel');
        runSlash('/w ilsa meet me outside', c);
        assertEqual(log.sent.at(-1).to, 'c1');
        runSlash('/ooc brb', c);
        assertEqual(log.sent.at(-1).from, 'OOC');
        runSlash('/timer The bridge gives way 6 threat', c);
        assertEqual(log.timers[0].kind, 'threat');
        assertEqual(log.timers[0].segments, 6);
        runSlash('/tick bridge +5', c);
        assertEqual(log.timers[0].current, 5);
        runSlash('/tick bridge', c);
        assert(/has filled/.test(log.sent.at(-1).text));
        runSlash('/status', c);
        assert(/Ilsa Varn/.test(log.sent.at(-1).text));
        runSlash('/help', c);
        assert(/\/tick/.test(log.notes.at(-1)));
        runSlash('/clear', c);
        assertEqual(log.cleared, 1);
        assertEqual(runSlash('/dance', c), false);
        assert(/Unknown command/.test(log.toasts.at(-1).text));
    });

    it('keeps timers to the GM when connected', () => {
        const { c, log } = ctx({ isGM: false });
        runSlash('/timer Alarm 4', c);
        runSlash('/tick Alarm', c);
        assertEqual(log.timers.length, 0);
        assertEqual(log.toasts.filter(t => /Only the GM/.test(t.text)).length, 2);
    });

    it('builds the roll line and rollData with its history id', () => {
        const result = { outcome: 'Partial', dice: [7, 1, 3], successes: 1, storyBeats: 1, reRolls: 0, resultText: 'Success at a cost', tens: 0 };
        assertEqual(rollLine(result, { attr: 2, skill: 1, dv: 2, pos: 'controlled', note: 'climb' }), '[Partial] 2+1 vs DV2 (controlled) → 7 1 3 | S:1 SB:1 — Success at a cost — climb');
        assertEqual(rollDataFor(result, { rollId: 'r9' }).rollId, 'r9');
    });
});
