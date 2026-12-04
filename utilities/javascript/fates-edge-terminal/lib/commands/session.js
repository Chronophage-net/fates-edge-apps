/**
 * Connection, account and session commands: /connect, /login, /status, /theme, /help, /quit…
 * Each handler gets { cmd, args, argStr }; returning true means it prints
 * its own prompt (async work), otherwise the caller redraws it.
 */
const S = require('../state');
const { clearLine, printHelp, printSystemMessage, promptAgain } = require('../output');
const { ADMIN_MODE, CONFIG, THEMES, colors, saveUserConfig, userConfig } = require('../config');
const { connectToServer, disconnect, sendMessage } = require('../connection');
const { getCurrentGM } = require('../roster');
const { makeAuthRequest } = require('../api');
const { quit, scheduleRender } = require('../screen');

function connectCommand({ args }) {
    if (S.connected) { printSystemMessage('Already connected.'); return; }
    const newUrl = args[0] || CONFIG.defaultServerUrl;
    const newRoom = args[1] || CONFIG.defaultRoom;
    if (args[2]) S.password = args.slice(2).join(' ');
    S.reconnectAttempts = 0;
    connectToServer(newUrl, newRoom);
}

// The room password for the next /connect. Never printed back.
function passwordCommand({ args }) {
    if (!args.length) { printSystemMessage(S.password ? 'A room password is set (used on the next /connect). /password clear removes it.' : 'No room password set. Usage: /password <password>'); return; }
    if (args.length === 1 && args[0].toLowerCase() === 'clear') { S.password = null; printSystemMessage('Room password cleared.'); return; }
    S.password = args.join(' ');
    printSystemMessage(S.connected ? 'Room password set; it applies the next time you connect.' : 'Room password set for the next /connect.');
}
passwordCommand.subcommands = ['clear'];

function disconnectCommand() {
    disconnect();
}

function statusCommand() {
    printSystemMessage(`Status: ${S.connected ? '🟢 Connected' : '🔴 Disconnected'}`);
    if (S.connected) {
        printSystemMessage(`Server: ${S.serverUrl}`);
        printSystemMessage(`Room: ${S.roomCode}`);
        printSystemMessage(`Name: ${S.clientName}`);
        printSystemMessage(`Region: ${S.defaultRegion}`);
        printSystemMessage(`Deck: ${S.deckRemaining} cards`);
        const gm = getCurrentGM();
        printSystemMessage(`GM: ${gm ? gm.name : 'None'}`);
        printSystemMessage(`Your role: ${S.myRole}`);
        printSystemMessage(`Clients: ${Object.keys(S.clients).length}`);
        if (ADMIN_MODE) printSystemMessage(`Admin mode: ✅`, colors.green);
        // Adventure state
        if (S.adventureState.moduleId) {
            printSystemMessage(`Adventure: ${S.adventureState.title || S.adventureState.moduleId} (${S.adventureState.status || 'unknown'})`, colors.magenta);
        } else {
            printSystemMessage(`Adventure: none loaded`, colors.dim);
        }
    }
}

function nameCommand({ argStr }) {
    if (argStr) { S.clientName = argStr; printSystemMessage(`Name set to: ${S.clientName}`); }
    else printSystemMessage(`Current name: ${S.clientName}`);
}

function loginCommand({ cmd, args }) {
    const [username, ...pwParts] = args;
    const pw = pwParts.join(' ');
    if (!username || !pw) {
        printSystemMessage(`Usage: /${cmd} <username> <password>`);
        return;
    }
    (async () => {
        try {
            const body = await makeAuthRequest(
                cmd === 'register' ? '/auth/register' : '/auth/login',
                'POST', { username, password: pw }
            );
            userConfig.authToken = body.token;
            userConfig.authUsername = body.user?.username || username;
            saveUserConfig();
            printSystemMessage(`✅ ${cmd === 'register' ? 'Registered and logged in' : 'Logged in'} as ${userConfig.authUsername}. This applies on your NEXT /connect.`, colors.green);
        } catch (e) {
            printSystemMessage(`❌ ${cmd} failed: ${e.message}`, colors.red);
        }
        promptAgain();
    })();
    return true; // prints its own prompt
}

function logoutCommand() {
    userConfig.authToken = null;
    userConfig.authUsername = null;
    saveUserConfig();
    printSystemMessage('Logged out. (Takes effect on your next /connect.)');
}

// Saved characters (NEW)
// Thin wrapper around GET/POST/DELETE /api/account/characters,
// the Bearer-token-protected endpoints for a logged-in user's
// up-to-5 saved characters. Reuses makeAuthRequest() and the
// token from /login|/register above -- no new auth plumbing.
function mycharCommand({ args }) {
    if (!userConfig.authToken) {
        printSystemMessage('You must /login or /register first.', colors.red);
        return;
    }
    const mySub = args[0]?.toLowerCase();
    (async () => {
        try {
            if (mySub === 'list' || !mySub) {
                const body = await makeAuthRequest('/account/characters', 'GET', null, userConfig.authToken);
                const chars = body.characters || body || [];
                if (!chars.length) { printSystemMessage('No saved characters.'); }
                else {
                    clearLine();
                    console.log(`${colors.cyan}🗂️ Saved Characters (${chars.length}/5):${colors.reset}`);
                    chars.forEach(c => console.log(`  \`${c.id}\` - ${c.name}`));
                    promptAgain(true);
                }
            } else if (mySub === 'save') {
                const charName = args[1];
                const jsonStr = args.slice(2).join(' ');
                if (!charName || !jsonStr) { printSystemMessage('Usage: /mychar save <name> <json>', colors.red); promptAgain(); return; }
                let data;
                try { data = JSON.parse(jsonStr); } catch (e) { printSystemMessage(`Invalid JSON: ${e.message}`, colors.red); promptAgain(); return; }
                await makeAuthRequest('/account/characters', 'POST', { name: charName, data }, userConfig.authToken);
                printSystemMessage(`✅ Saved character "${charName}".`, colors.green);
            } else if (mySub === 'delete') {
                const id = args[1];
                if (!id) { printSystemMessage('Usage: /mychar delete <id>', colors.red); promptAgain(); return; }
                await makeAuthRequest(`/account/characters/${id}`, 'DELETE', null, userConfig.authToken);
                printSystemMessage(`🗑️ Deleted character ${id}.`, colors.green);
            } else {
                printSystemMessage('Usage: /mychar list | save <name> <json> | delete <id>');
            }
        } catch (e) {
            printSystemMessage(`❌ /mychar ${mySub || 'list'} failed: ${e.message}`, colors.red);
        }
        promptAgain();
    })();
    return true; // prints its own prompt
}
mycharCommand.subcommands = ['list', 'save', 'delete'];

// There were two `case 'whoami'` blocks; the second (this identity card)
// could never run. Both now show: the card, then the login status.
function whoamiCommand() {
    clearLine();
    console.log(`
${colors.magenta}╔════════════════════════════════╗
║  ${colors.yellow}Identity Card${colors.magenta}                   ║
╠════════════════════════════════╣${colors.reset}
  Name:    ${colors.cyan}${S.clientName}${colors.reset}
  Role:    ${colors.cyan}${S.myRole}${colors.reset}
  Region:  ${colors.cyan}${S.defaultRegion}${colors.reset}
  Server:  ${colors.gray}${S.connected ? S.serverUrl : 'not connected'}${colors.reset}
  Room:    ${colors.gray}${S.connected ? S.roomCode : '—'}${colors.reset}
  Theme:   ${colors.gray}${userConfig.theme}${colors.reset}
${S.adventureState.moduleId ? `  Adventure: ${colors.green}${S.adventureState.title || S.adventureState.moduleId}${colors.reset}` : ''}
${colors.magenta}╚════════════════════════════════╝${colors.reset}
`);
    if (userConfig.authUsername) {
        printSystemMessage(`🔐 Logged in as: ${userConfig.authUsername}`, colors.green);
    } else {
        printSystemMessage('🔓 Not logged in (playing anonymously). Use /login or /register.');
    }
    if (S.connected) printSystemMessage(`In-room display name: ${S.clientName} (${S.myRole})`);
}

function debugCommand({ args }) {
    const v = (args[0] || '').toLowerCase();
    S.debugMode = v === 'on' ? true : v === 'off' ? false : !S.debugMode;
    printSystemMessage(`Debug ${S.debugMode ? 'on: events this client has no view for are shown' : 'off'}.`);
}
debugCommand.subcommands = ['on', 'off'];

function clearCommand() {
    if (S.TUI_MODE && S.logBox) { S.logBox.setContent(''); S.unseenBelow = false; scheduleRender(); }
    else process.stdout.write('\x1b[2J\x1b[H');
}

function whoCommand() {
    if (S.connected) sendMessage('sync-request', { entity: 'presence' });
    else printSystemMessage('Not connected.');
}

function statsCommand() {
    const uptimeMin = Math.floor((Date.now() - S.sessionStats.sessionStart) / 60000);
    clearLine();
    console.log(`
${colors.cyan}📊 Session Stats${colors.reset}
  Uptime:         ${uptimeMin}m
  Rolls made:     ${S.sessionStats.rollsMade}
  Dice total:     ${S.sessionStats.diceTotal}
  Crits (nat20):  ${S.sessionStats.crits}
  Fumbles (nat1): ${S.sessionStats.fumbles}
  Messages sent:  ${S.sessionStats.messagesSent}
  Cards drawn:    ${S.sessionStats.cardsDrawn}
`);
    promptAgain(true);
}

function themeCommand({ args }) {
    const name = args[0]?.toLowerCase();
    if (!name) {
        printSystemMessage(`Current theme: ${userConfig.theme}. Available: ${Object.keys(THEMES).join(', ')}`);
        return;
    }
    if (!THEMES[name]) {
        printSystemMessage(`Unknown theme "${name}". Available: ${Object.keys(THEMES).join(', ')}`, colors.red);
        return;
    }
    Object.assign(colors, THEMES[name]);
    userConfig.theme = name;
    saveUserConfig();
    if (S.rl) S.rl.setPrompt(`${colors.gray}>${colors.reset} `);
    printSystemMessage(`🎨 Theme switched to "${name}".`, colors.green);
}
themeCommand.subcommands = Object.keys(THEMES);

function helpCommand() {
    printHelp();
}

function quitCommand() {
    quit(0);
}

module.exports.commands = {
    connect: connectCommand,
    password: passwordCommand,
    disconnect: disconnectCommand,
    status: statusCommand,
    name: nameCommand,
    register: loginCommand,
    login: loginCommand,
    logout: logoutCommand,
    mychar: mycharCommand,
    whoami: whoamiCommand,
    debug: debugCommand,
    clear: clearCommand,
    who: whoCommand,
    stats: statsCommand,
    theme: themeCommand,
    help: helpCommand,
    quit: quitCommand,
    exit: quitCommand,
};
