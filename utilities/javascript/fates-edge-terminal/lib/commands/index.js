/**
 * What the user types: slash commands go to the handler registered for
 * them (lib/commands/*.js); anything else is chat.
 *
 * A handler gets { cmd, args, argStr }. Returning true means it prints its
 * own prompt later (async work); otherwise the prompt is redrawn here.
 */

const { printSystemMessage, promptAgain } = require('../output');
const talk = require('./talk');

const GROUPS = [
    require('./session'), talk, require('./dice'), require('./deck'), require('./adventure'),
    require('./timers'), require('./gm'), require('./extras'),
];
const COMMANDS = Object.assign({}, ...GROUPS.map(g => g.commands));

// Tab completion: every command, with its subcommands.
const COMMAND_TREE = Object.fromEntries(Object.entries(COMMANDS).map(([name, fn]) => [name, fn.subcommands || []]));

function handleInputLine(input) {
    const trimmed = String(input).trim();
    if (!trimmed) { promptAgain(); return; }
    if (!trimmed.startsWith('/')) {
        talk.chat(trimmed);
        promptAgain();
        return;
    }
    const args = trimmed.slice(1).split(/\s+/);
    const cmd = args.shift().toLowerCase();
    const handler = Object.prototype.hasOwnProperty.call(COMMANDS, cmd) ? COMMANDS[cmd] : null;
    if (!handler) {
        printSystemMessage(`Unknown command: /${cmd}. Type /help.`);
        promptAgain();
        return;
    }
    if (handler({ cmd, args, argStr: args.join(' ') }) === true) return;
    promptAgain();
}

module.exports = { COMMANDS, COMMAND_TREE, handleInputLine };
