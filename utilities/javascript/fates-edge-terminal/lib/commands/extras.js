/**
 * Extras: /banner, /time, /fortune, /ascii, /matrix, /party, /coffee, /about.
 * Each handler gets { cmd, args, argStr }; returning true means it prints
 * its own prompt (async work), otherwise the caller redraws it.
 */
const S = require('../state');
const tui = require('../tui');
const { addToCache, fetchRemoteBanner, getRandomBanner, loadBannerCache } = require('../banners');
const { clearLine, printSystemMessage, promptAgain } = require('../output');
const { colors } = require('../config');
const { COFFEE_ART, getAmberReckoning, getRandomFortune, playMatrixRain, playPartyMode, renderAsciiText } = require('../extras');

// Banner and fun
function bannerCommand({ args }) {
    const sub = args[0]?.toLowerCase();
    if (sub === 'reload') {
        loadBannerCache();
        printSystemMessage(`Banners reloaded from cache (${S.bannerCache.length} loaded)`, colors.green);
        promptAgain(true);
    } else if (sub === 'fetch') {
        printSystemMessage('Fetching a remote banner...', colors.dim);
        fetchRemoteBanner()
            .then(banner => {
                addToCache(banner);
                console.log(S.TUI_MODE ? tui.ansiForPane(banner, Math.max(20, S.logBox.width - 4)) : banner);
                printSystemMessage(`Added new banner to cache (now ${S.bannerCache.length} total)`, colors.green);
                promptAgain(true);
            })
            .catch(err => {
                printSystemMessage(`Failed to fetch: ${err.message}`, colors.red);
                promptAgain(true);
            });
    } else {
        console.log(S.TUI_MODE ? tui.ansiForPane(getRandomBanner(), Math.max(20, S.logBox.width - 4)) : getRandomBanner());
        promptAgain(true);
    }
}
bannerCommand.subcommands = ['reload', 'fetch'];

function timeCommand() {
    const now = new Date();
    printSystemMessage(`🕐 Real time: ${now.toLocaleString()}`);
    printSystemMessage(`📜 Reckoning: ${getAmberReckoning(now)}`, colors.magenta);
}

function fortuneCommand() {
    printSystemMessage(`🔮 ${getRandomFortune()}`, colors.magenta);
}

function asciiCommand({ argStr }) {
    if (!argStr) { printSystemMessage('Usage: /ascii <text>'); return; }
    const text = argStr.slice(0, 20);
    clearLine();
    console.log(colors.cyan + renderAsciiText(text) + colors.reset);
    promptAgain(true);
}

function matrixCommand() {
    playMatrixRain().then(() => promptAgain(true));
}

function partyCommand() {
    playPartyMode();
}

function coffeeCommand() {
    console.log(COFFEE_ART);
    promptAgain(true);
}

function aboutCommand() {
    console.log(`
${colors.magenta}Fate's Edge Terminal Client${colors.reset}
${colors.dim}Built by someone who definitely tested this in production.${colors.reset}
${colors.dim}Powered by dice, dread, and an unreasonable number of ANSI codes.${colors.reset}
${colors.gray}Try typing things you shouldn't. You might find more than this.${colors.reset}
`);
    promptAgain(true);
}

module.exports.commands = {
    banner: bannerCommand,
    time: timeCommand,
    fortune: fortuneCommand,
    ascii: asciiCommand,
    matrix: matrixCommand,
    party: partyCommand,
    coffee: coffeeCommand,
    about: aboutCommand,
};
