/**
 * Running the table: /gm, /modules, /admin, /soundsearch.
 * Each handler gets { cmd, args, argStr }; returning true means it prints
 * its own prompt (async work), otherwise the caller redraws it.
 */
const S = require('../state');
const { sendMessage } = require('../connection');
const { printClientList, printGMStatus, printSystemMessage } = require('../output');
const { findClient } = require('../roster');
const { colors } = require('../config');
const { handleAdminCommand, handleSoundSearchCommand } = require('../api');

// GM
function gmCommand({ args }) {
    const sub = args[0]?.toLowerCase() || '';
    const gmArg = args.slice(1).join(' ');
    switch (sub) {
        case 'request':
            sendMessage('request_gm', {});
            printSystemMessage('GM request sent.');
            break;
        case 'approve': {
            if (!gmArg) { printSystemMessage('Usage: /gm approve <id|name>'); break; }
            const target = findClient(gmArg);
            if (!target) { printSystemMessage(`Client "${gmArg}" not found.`, colors.red); break; }
            if (S.myRole !== 'gm') { printSystemMessage('Only current GM can approve.', colors.red); break; }
            sendMessage('approve_gm', { targetId: target.id });
            S.pendingRequests = S.pendingRequests.filter(r => r.requesterId !== target.id);
            printSystemMessage(`✅ Approved ${target.name} as GM.`);
            break;
        }
        case 'reject': {
            if (!gmArg) { printSystemMessage('Usage: /gm reject <id|name>'); break; }
            const target = findClient(gmArg);
            if (!target) { printSystemMessage(`Client "${gmArg}" not found.`, colors.red); break; }
            S.pendingRequests = S.pendingRequests.filter(r => r.requesterId !== target.id);
            // The server has no "declined" event; tell the requester directly.
            sendMessage('chat-message', { text: 'The GM has declined your request to take the GM seat.', sender: S.clientName, recipient: target.id, whisper: true, timestamp: Date.now() });
            printSystemMessage(`❌ Declined ${target.name}'s request (they've been told).`);
            break;
        }
        case 'status': printGMStatus(); break;
        case 'list': printClientList(); break;
        default: printSystemMessage(`Unknown GM command: ${sub}. Use request, approve, reject, status, list.`);
    }
}
gmCommand.subcommands = ['request', 'approve', 'reject', 'status', 'list'];

// Modules
function modulesCommand({ args }) {
    const modCmd = args[0]?.toLowerCase() || '';
    const modArg = args.slice(1).join(' ');
    switch (modCmd) {
        case 'list': sendMessage('module-list', {}); break;
        case 'push':
            if (!modArg) { printSystemMessage('Usage: /modules push <moduleId>'); break; }
            // The server loads, checks and broadcasts the module; a bare
            // 'module-push' carried no module, so tables got an empty push.
            sendMessage('module-push-request', { moduleId: modArg });
            printSystemMessage(`📦 Push requested for ${modArg}`);
            break;
        case 'cleanup':
            if (!modArg) { printSystemMessage('Usage: /modules cleanup <moduleId>'); break; }
            sendMessage('module-cleanup-request', { moduleId: modArg });
            printSystemMessage(`🧹 Cleanup requested for ${modArg}`);
            break;
        default: printSystemMessage('Module commands: list, push <id>, cleanup <id>');
    }
}
modulesCommand.subcommands = ['list', 'push', 'cleanup'];

function soundsearchCommand({ args }) {
    handleSoundSearchCommand(args);
}

function adminCommand({ args }) {
    handleAdminCommand(args);
}
adminCommand.subcommands = ['players', 'kick', 'ban', 'unban'];

module.exports.commands = {
    gm: gmCommand,
    modules: modulesCommand,
    soundsearch: soundsearchCommand,
    admin: adminCommand,
};
