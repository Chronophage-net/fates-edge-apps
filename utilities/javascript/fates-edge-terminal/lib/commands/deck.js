/**
 * The Deck of Consequences: /draw, /crown, /shuffle, /region.
 * Each handler gets { cmd, args, argStr }; returning true means it prints
 * its own prompt (async work), otherwise the caller redraws it.
 */
const S = require('../state');
const { printSystemMessage } = require('../output');
const { colors } = require('../config');
const { sendMessage } = require('../connection');

// Deck
function drawCommand({ args }) {
    const count = parseInt(args[0]) || 1;
    const region = args[1] || S.defaultRegion;
    if (count < 1 || count > 5) { printSystemMessage('Count must be 1-5.', colors.red); return; }
    sendMessage('deck-draw', { count, region });
}

function crownCommand({ args }) {
    sendMessage('crown-spread', { region: args[0] || S.defaultRegion });
}

function shuffleCommand() {
    sendMessage('deck-shuffle', {});
}

function deckStatusCommand() {
    printSystemMessage(`Deck remaining: ${S.deckRemaining} cards`);
}

function regionCommand({ args }) {
    if (args[0]) { S.defaultRegion = args[0]; sendMessage('set-region', { region: S.defaultRegion }); printSystemMessage(`Region set to: ${S.defaultRegion}`); }
    else printSystemMessage(`Current region: ${S.defaultRegion}`);
}

module.exports.commands = {
    draw: drawCommand,
    crown: crownCommand,
    shuffle: shuffleCommand,
    'deck-status': deckStatusCommand,
    region: regionCommand,
};
