/**
 * The room's timers (server/timers.js): /timer add, tick, shelve, activate, remove, list.
 * Each handler gets { cmd, args, argStr }; returning true means it prints
 * its own prompt (async work), otherwise the caller redraws it.
 */
const S = require('../state');
const proto = require('../protocol');
const { printAdhocTimers, printSystemMessage } = require('../output');
const { colors } = require('../config');
const { sendMessage } = require('../connection');

// Ad-hoc Timers (server/timers.js)
// Deliberately a SEPARATE top-level command from
// /adventure timer above -- these are GM/AI-improvised
// timers independent of any loaded adventure module. See
// the adhocTimers doc comment near its declaration.
function timerCommand({ args }) {
    const timerSub = args[0]?.toLowerCase() || '';
    const timerArgs = args.slice(1);
    switch (timerSub) {
        case 'add': {
            const parsed = proto.parseTimerAdd(timerArgs);
            if (parsed.error) { printSystemMessage('Usage: /timer add <name> <segments> [description]  e.g. /timer add The bridge gives way 6', colors.red); break; }
            const { name, segments, description } = parsed;
            sendMessage('adhoc-timer-create', { name, segments, description });
            printSystemMessage(`⏱️ Creating timer "${name}" (${segments} segments)...`, colors.cyan);
            break;
        }
        case 'tick': {
            const { name, amount } = proto.parseNameAmount(timerArgs);
            if (!name) { printSystemMessage('Usage: /timer tick <name> [amount]', colors.red); break; }
            sendMessage('adhoc-timer-tick', { ref: name, amount });
            printSystemMessage(`⏱️ Ticking timer "${name}" by ${amount}...`, colors.cyan);
            break;
        }
        case 'remove': {
            const name = timerArgs.join(' ');
            if (!name) { printSystemMessage('Usage: /timer remove <name>', colors.red); break; }
            sendMessage('adhoc-timer-remove', { ref: name });
            printSystemMessage(`⏱️ Removing timer "${name}"...`, colors.cyan);
            break;
        }
        // Timer Load (SRD): no more than three run at once. Shelved timers keep their progress.
        case 'shelve':
        case 'activate': {
            const name = timerArgs.join(' ');
            if (!name) { printSystemMessage(`Usage: /timer ${timerSub} <name>`, colors.red); break; }
            sendMessage(timerSub === 'shelve' ? 'adhoc-timer-shelve' : 'adhoc-timer-activate', { ref: name });
            printSystemMessage(`⏱️ ${timerSub === 'shelve' ? 'Shelving' : 'Bringing back'} "${name}"...`, colors.cyan);
            break;
        }
        case 'list':
        case '':
            printAdhocTimers(S.adhocTimers);
            break;
        default:
            printSystemMessage('Timer subcommands: add <name> <segments> [description], tick <name> [amount], shelve <name>, activate <name>, remove <name>, list');
    }
}
timerCommand.subcommands = ['add', 'tick', 'shelve', 'activate', 'remove', 'list'];

module.exports.commands = {
    timer: timerCommand,
};
