/**
 * Talking at the table: chat lines, /w whispers, /me, /ooc.
 * Each handler gets { cmd, args, argStr }; returning true means it prints
 * its own prompt (async work), otherwise the caller redraws it.
 */
const S = require('../state');
const { CHAT_EASTER_EGGS } = require('../extras');
const { sendMessage } = require('../connection');
const { clearLine, printChatMessage, printSystemMessage, promptAgain } = require('../output');
const { colors } = require('../config');
const { findClient } = require('../roster');

/** A line that isn't a command: chat (easter eggs answered here first). */
function chat(trimmed) {
    const egg = CHAT_EASTER_EGGS.find(e => e.pattern.test(trimmed));
    if (egg) {
        if (S.connected) {
            S.sessionStats.messagesSent++;
            sendMessage('chat-message', { text: trimmed, sender: S.clientName, timestamp: Date.now() });
            printChatMessage(S.clientName, trimmed);
        }
        egg.respond();
    } else if (S.connected) {
        S.sessionStats.messagesSent++;
        sendMessage('chat-message', { text: trimmed, sender: S.clientName, timestamp: Date.now() });
        printChatMessage(S.clientName, trimmed);
    } else {
        printSystemMessage('Not connected.');
    }
}

function whisperCommand({ args }) {
    const who = args[0];
    const text = args.slice(1).join(' ');
    if (!who || !text) { printSystemMessage('Usage: /w <name|gm> <message>', colors.red); return; }
    const target = who.toLowerCase() === 'gm' ? { id: 'gm', name: 'GM' } : findClient(who);
    if (!target) { printSystemMessage(`Nobody called "${who}" at the table.`, colors.red); return; }
    if (sendMessage('chat-message', { text, sender: S.clientName, recipient: target.id, whisper: true, timestamp: Date.now() })) {
        clearLine();
        console.log(`${colors.magenta}[whisper → ${target.name}] ${colors.reset}${text}`);
        promptAgain(true);
    }
}

function meCommand({ argStr }) {
    if (!argStr) { printSystemMessage('Usage: /me <what your character does>'); return; }
    const text = `✦ ${S.clientName} ${argStr}`;
    if (sendMessage('chat-message', { text, sender: S.clientName, emote: true, timestamp: Date.now() })) {
        clearLine(); console.log(`${colors.cyan}${text}${colors.reset}`); promptAgain(true);
    }
}

function oocCommand({ argStr }) {
    if (!argStr) { printSystemMessage('Usage: /ooc <message>'); return; }
    if (sendMessage('chat-message', { text: argStr, sender: 'OOC', timestamp: Date.now() })) printChatMessage(`OOC ${S.clientName}`, argStr);
}

module.exports.chat = chat;
module.exports.commands = {
    w: whisperCommand,
    whisper: whisperCommand,
    msg: whisperCommand,
    me: meCommand,
    ooc: oocCommand,
};
