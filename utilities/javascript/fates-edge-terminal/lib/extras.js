/**
 * Fun extras: ASCII text, the Reckoning date, fortunes, matrix rain,
 * party mode and chat easter eggs.
 */
const { colors } = require('./config');
const S = require('./state');
const { clearLine, printSystemMessage, promptAgain } = require('./output');

// ─── ASCII art (unchanged) ─────────────────────────────────────
const FONT = {
    ' ': ["     ", "     ", "     ", "     ", "     "],
    'A': [" ### ", "#   #", "#####", "#   #", "#   #"],
    'B': ["#### ", "#   #", "#### ", "#   #", "#### "],
    'C': [" ####", "#    ", "#    ", "#    ", " ####"],
    'D': ["#### ", "#   #", "#   #", "#   #", "#### "],
    'E': ["#####", "#    ", "#### ", "#    ", "#####"],
    'F': ["#####", "#    ", "#### ", "#    ", "#    "],
    'G': [" ####", "#    ", "#  ##", "#   #", " ####"],
    'H': ["#   #", "#   #", "#####", "#   #", "#   #"],
    'I': ["#####", "  #  ", "  #  ", "  #  ", "#####"],
    'J': ["    #", "    #", "    #", "#   #", " ### "],
    'K': ["#   #", "#  # ", "###  ", "#  # ", "#   #"],
    'L': ["#    ", "#    ", "#    ", "#    ", "#####"],
    'M': ["#   #", "## ##", "# # #", "#   #", "#   #"],
    'N': ["#   #", "##  #", "# # #", "#  ##", "#   #"],
    'O': [" ### ", "#   #", "#   #", "#   #", " ### "],
    'P': ["#### ", "#   #", "#### ", "#    ", "#    "],
    'Q': [" ### ", "#   #", "#   #", "#  # ", " ## #"],
    'R': ["#### ", "#   #", "#### ", "#  # ", "#   #"],
    'S': [" ####", "#    ", " ### ", "    #", "#### "],
    'T': ["#####", "  #  ", "  #  ", "  #  ", "  #  "],
    'U': ["#   #", "#   #", "#   #", "#   #", " ### "],
    'V': ["#   #", "#   #", "#   #", " # # ", "  #  "],
    'W': ["#   #", "#   #", "# # #", "## ##", "#   #"],
    'X': ["#   #", " # # ", "  #  ", " # # ", "#   #"],
    'Y': ["#   #", " # # ", "  #  ", "  #  ", "  #  "],
    'Z': ["#####", "   # ", "  #  ", " #   ", "#####"],
    '0': [" ### ", "#   #", "#   #", "#   #", " ### "],
    '1': ["  #  ", " ##  ", "  #  ", "  #  ", "#####"],
    '2': [" ### ", "#   #", "   # ", "  #  ", "#####"],
    '3': ["#####", "   # ", "  ###", "    #", "#####"],
    '4': ["#   #", "#   #", "#####", "    #", "    #"],
    '5': ["#####", "#    ", "#### ", "    #", "#### "],
    '6': [" ### ", "#    ", "#### ", "#   #", " ### "],
    '7': ["#####", "    #", "   # ", "  #  ", "  #  "],
    '8': [" ### ", "#   #", " ### ", "#   #", " ### "],
    '9': [" ### ", "#   #", " ####", "    #", " ### "],
    '!': ["  #  ", "  #  ", "  #  ", "     ", "  #  "],
    '?': [" ### ", "#   #", "   # ", "     ", "  #  "],
};

function renderAsciiText(text) {
    const rows = ['', '', '', '', ''];
    for (const ch of text.toUpperCase()) {
        const glyph = FONT[ch] || FONT[' '];
        for (let i = 0; i < 5; i++) rows[i] += glyph[i] + ' ';
    }
    return rows.join('\n');
}

// ─── Other extras (unchanged) ────────────────────────────────
const AMBER_EPOCH_OFFSET = -862;
const SEASON_NAMES = ['Kindling', 'Greening', 'Highsun', 'Ashing', 'Frostfall', 'Deepnight'];

function getAmberReckoning(date = new Date()) {
    const arYear = date.getFullYear() + AMBER_EPOCH_OFFSET;
    const startOfYear = new Date(date.getFullYear(), 0, 1);
    const dayOfYear = Math.floor((date - startOfYear) / 86400000);
    const seasonIdx = Math.min(SEASON_NAMES.length - 1, Math.floor((dayOfYear / 366) * SEASON_NAMES.length));
    return `${SEASON_NAMES[seasonIdx]}, Year ${arYear} A.R.`;
}

const FORTUNES = [
    "Count exits, not victims.",
    "The wise play for breaths, not squares.",
    "A quiet move wins louder than a brilliant one.",
    "Fortune favors the prepared roll.",
    "Every road pays a toll, eventually.",
    "Seed for tomorrow; map your escape today.",
    "A locked door and a closed mind open the same way: not at all.",
    "The GM's silence is rarely peaceful.",
    "Some fates are rolled. Others are chosen.",
    "In Acasia, even the winters keep a ledger.",
    "Not all who wander the terminal are lost.",
    "The dice remember nothing. The table remembers everything.",
    "Ask for advantage. You might just get it.",
    "A natural 1 builds more character than a natural 20.",
    "42."
];

function getRandomFortune() {
    return FORTUNES[Math.floor(Math.random() * FORTUNES.length)];
}

function playMatrixRain(durationMs = 2500) {
    // NEW: raw cursor-positioning ANSI writes fight with blessed's own
    // screen buffer in curses mode, so just print a one-liner instead.
    if (S.TUI_MODE) {
        console.log(`${colors.green}...you'll see (matrix rain is classic-mode only for now)${colors.reset}`);
        return Promise.resolve();
    }
    return new Promise(resolve => {
        const cols = Math.min(process.stdout.columns || 80, 120);
        const rows = Math.min(process.stdout.rows || 24, 30);
        const chars = 'アイウエオカキクケコサシスセソ0123456789$#@%&';
        const drops = new Array(cols).fill(0).map(() => Math.floor(Math.random() * rows));
        let stopped = false;
        process.stdout.write('\x1b[?25l');
        const interval = setInterval(() => {
            let out = '\x1b[H';
            const grid = Array.from({ length: rows }, () => new Array(cols).fill(' '));
            for (let c = 0; c < cols; c++) {
                const r = drops[c];
                if (r >= 0 && r < rows) grid[r][c] = chars[Math.floor(Math.random() * chars.length)];
                drops[c] = (drops[c] + 1) % (rows + Math.floor(Math.random() * 10));
            }
            for (let r = 0; r < rows; r++) out += colors.green + grid[r].join('') + colors.reset + '\n';
            process.stdout.write(out);
        }, 90);
        setTimeout(() => {
            if (stopped) return;
            stopped = true;
            clearInterval(interval);
            process.stdout.write('\x1b[?25h');
            resolve();
        }, durationMs);
    });
}

async function playPartyMode() {
    const rainbow = [colors.red, colors.yellow, colors.green, colors.cyan, colors.blue, colors.magenta];
    // NEW: in curses mode, animate via the log pane instead of raw \r writes.
    if (S.TUI_MODE) {
        for (let i = 0; i < 12; i++) {
            console.log(rainbow[i % rainbow.length] + '🎉 PARTY MODE 🎉' + colors.reset);
            await new Promise(r => setTimeout(r, 100));
        }
        promptAgain(true);
        return;
    }
    for (let i = 0; i < 12; i++) {
        process.stdout.write('\r\x1b[K' + rainbow[i % rainbow.length] + '🎉 PARTY MODE 🎉' + colors.reset);
        await new Promise(r => setTimeout(r, 100));
    }
    clearLine();
    promptAgain(true);
}

const COFFEE_ART = `
${colors.yellow}      ) ) )
     ( ( (
    .......
    |     |]
    \\     /
     \`---'${colors.reset}
${colors.dim}  Terminal fueled. Bug reports welcome, coffee mandatory.${colors.reset}
`;

function triggerKonami() {
    console.log(`
${colors.yellow}${colors.bold}⬆️⬆️⬇️⬇️⬅️➡️⬅️➡️🅱️🅰️${colors.reset}
${colors.magenta}You feel a strange sense of ancient power...
Nothing actually happens. This isn't that kind of game.${colors.reset}
`);
    promptAgain(true);
}

const CHAT_EASTER_EGGS = [
    { pattern: /^sudo make me a sandwich$/i, respond: () => printSystemMessage(`${colors.green}Okay.${colors.reset} 🥪 (Root privileges are a hell of a drug.)`) },
    { pattern: /^good bot$/i, respond: () => printSystemMessage('🤖 beep boop, thank you!', colors.cyan) },
    { pattern: /^bad bot$/i, respond: () => printSystemMessage('🤖 ...I am but dice and readline.', colors.gray) },
    { pattern: /^42$/, respond: () => printSystemMessage("Don't panic. 🐬", colors.yellow) },
    { pattern: /^konami$/i, respond: () => triggerKonami() },
];

module.exports = { CHAT_EASTER_EGGS, COFFEE_ART, getAmberReckoning, getRandomFortune, playMatrixRain, playPartyMode, renderAsciiText };
