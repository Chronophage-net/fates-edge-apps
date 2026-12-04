/**
 * The Adventure Engine: /adventure load, scene, encounter, timer, log, reference, knowledge.
 * Each handler gets { cmd, args, argStr }; returning true means it prints
 * its own prompt (async work), otherwise the caller redraws it.
 */
const S = require('../state');
const { printAdventureHelp, printAdventureKnowledge, printAdventureState, printSystemMessage } = require('../output');
const { colors } = require('../config');
const { sendMessage } = require('../connection');

// Adventure Engine
function adventureCommand({ args }) {
    const sub = args[0]?.toLowerCase() || '';
    const subArgs = args.slice(1);
    switch (sub) {
        case 'help':
            printAdventureHelp();
            break;
        case 'status':
            printAdventureState(S.adventureState);
            break;
        case 'load': {
            const moduleId = subArgs[0];
            if (!moduleId) { printSystemMessage('Usage: /adventure load <moduleId>', colors.red); break; }
            sendMessage('adventure-load', { moduleId });
            printSystemMessage(`📖 Requesting load of "${moduleId}"...`, colors.magenta);
            break;
        }
        case 'scene': {
            const actIdx = subArgs[0] !== undefined ? parseInt(subArgs[0]) : undefined;
            const sceneIdx = subArgs[1] !== undefined ? parseInt(subArgs[1]) : undefined;
            const target = {};
            if (actIdx !== undefined) target.actIndex = actIdx;
            if (sceneIdx !== undefined) target.sceneIndex = sceneIdx;
            sendMessage('adventure-scene', target);
            printSystemMessage(`🎭 Advancing scene...`, colors.magenta);
            break;
        }
        case 'encounter': {
            const encSub = subArgs[0]?.toLowerCase() || '';
            const encArgs = subArgs.slice(1);
            if (encSub === 'start') {
                const ref = encArgs[0];
                if (!ref) { printSystemMessage('Usage: /adventure encounter start <ref>', colors.red); break; }
                // If ref looks like a number, send as number; otherwise string
                const parsedRef = isNaN(ref) ? ref : parseInt(ref);
                sendMessage('adventure-encounter-start', { ref: parsedRef });
                printSystemMessage(`⚔️ Starting encounter "${ref}"...`, colors.yellow);
            } else if (encSub === 'resolve') {
                const outcome = encArgs[0];
                if (!outcome) { printSystemMessage('Usage: /adventure encounter resolve <outcome> (clean|partial|miss)', colors.red); break; }
                if (!['clean', 'partial', 'miss'].includes(outcome)) {
                    printSystemMessage('Outcome must be clean, partial, or miss.', colors.red);
                    break;
                }
                const notes = encArgs.slice(1).join(' ') || '';
                sendMessage('adventure-encounter-resolve', { outcome, notes });
                printSystemMessage(`⚔️ Resolving encounter as ${outcome}...`, colors.yellow);
            } else {
                printSystemMessage('Encounter subcommands: start, resolve');
            }
            break;
        }
        case 'timer': {
            const timerName = subArgs[0];
            const amount = subArgs[1] !== undefined ? parseInt(subArgs[1]) : 1;
            if (!timerName) { printSystemMessage('Usage: /adventure timer <name> [amount]', colors.red); break; }
            sendMessage('adventure-timer', { ref: timerName, amount });
            printSystemMessage(`⏱️ Ticking timer "${timerName}" by ${amount}...`, colors.cyan);
            break;
        }
        case 'log': {
            const text = subArgs.join(' ');
            if (!text) { printSystemMessage('Usage: /adventure log <text>', colors.red); break; }
            sendMessage('adventure-log', { text, author: S.clientName });
            printSystemMessage(`📝 Logging beat: "${text.slice(0, 60)}${text.length > 60 ? '…' : ''}"`, colors.gray);
            break;
        }
        case 'reference':
            sendMessage('adventure-reference-request', {});
            printSystemMessage('📚 Requesting reference data...', colors.magenta);
            break;
        case 'knowledge':
            printAdventureKnowledge(S.adventureState.knowledge);
            break;
        case 'reveal': {
            const id = subArgs[0];
            if (!id) { printSystemMessage('Usage: /adventure reveal <id>', colors.red); break; }
            sendMessage('adventure-knowledge-reveal', { id, by: S.clientName });
            printSystemMessage(`🔓 Requesting reveal of "${id}"...`, colors.magenta);
            break;
        }
        case 'hide': {
            const id = subArgs[0];
            if (!id) { printSystemMessage('Usage: /adventure hide <id>', colors.red); break; }
            sendMessage('adventure-knowledge-hide', { id, by: S.clientName });
            printSystemMessage(`🔒 Requesting hide of "${id}"...`, colors.magenta);
            break;
        }
        default:
            printSystemMessage(`Unknown adventure command. Use /adventure help.`);
    }
}
adventureCommand.subcommands = ['help', 'status', 'load', 'scene', 'encounter', 'timer', 'log', 'reference', 'knowledge', 'reveal', 'hide'];

module.exports.commands = {
    adventure: adventureCommand,
};
