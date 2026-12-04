#!/usr/bin/env node

/**
 * Fate's Edge Terminal Client v2.5.0 – Adventure Engine + Full Feature Set
 * Connects to ws://<host>:<port>?room=<ROOM_CODE>
 *
 * Layout: this file only starts things (banners, the curses screen or
 * readline, the welcome). The rest lives in lib/, each module importing
 * only from those above it:
 *   config     defaults, flags, themes, saved user config
 *   state      the session's shared, changing state (one object, S)
 *   protocol   server payload shapes (pure)       tui    curses helpers (pure)
 *   screen     the curses screen                  roster who is at the table
 *   output     printing, help                     extras, banners, dice, api
 *   messages   what the server sends              connection  the WebSocket
 *   commands/  what the user types: index.js dispatches to one file per group
 *              (session, talk, dice, deck, adventure, timers, gm, extras)
 *
 * New in 2.5.0:
 *  - Curses mode rebuilt: input history (↑/↓), Tab completion of commands,
 *    subcommands and names, PgUp/PgDn/Home/End scrolling while typing, a
 *    live sidebar (who's at the table, the room's timers with bars, the
 *    scene), a narrow-terminal layout, safe ANSI-art banners, and a clean
 *    exit (or crash) that restores the terminal. Fixed raw escape codes
 *    written under the screen and the input box re-reading keys.
 *  - Protocol catch-up with the socket server: own client id and role from
 *    handshake_ack, GM seat updates, the GM seat token (a dropped GM gets the
 *    seat back), player-joined/left, web-client chat, draw/crown replies,
 *    every adhoc-timer-* event incl. shelved timers, recent chat on join.
 *  - /check (Fate's Edge action roll, the web client's own rules), /w, /me,
 *    /ooc, /timer shelve|activate, /debug, /clear. /roll results now reach
 *    everyone (posted as chat); events with no view here stay quiet.
 *
 * New in 2.4.0:
 *  - Full Adventure Engine commands: load, scene, encounter, timer, log, status, reference
 *  - Handles all adventure WS events with rich formatting
 *  - Improved /status, /whoami with adventure state
 *  - Auto‑refresh adventure status on relevant broadcasts
 *  - /adventure help for command reference
 *
 * NEW: --curses / --tui flag (or EDGE_TUI=1) launches a full-screen
 * curses-style UI (blessed): scrolling log pane + live status sidebar +
 * dedicated input box, instead of the classic readline prompt. Same
 * commands, same wire protocol — just a different skin.
 *
 * Known gaps (server v4.16.0): the socket server added two new REST-only
 * routes -- POST /api/rooms/:code/adventure/climax-forced (sibling of the
 * existing climax-triggered marker) and GET/POST /api/rooms/:code/deck/seed
 * (read/reseed this room's deck RNG for reproducible draws) -- with no
 * accompanying WS event, so there's nothing for this WS-only client to hook
 * `/adventure`, `/draw`, `/crown`, or `/shuffle` into yet. Server-side deck
 * draws otherwise now use a per-room seedable PRNG instead of a shared
 * unseeded Math.random(), which is why reseeding is possible at all --
 * transparent to existing /draw, /crown, /shuffle here either way.
 */

const readline = require('readline');
const tui = require('./lib/tui');
const { ADMIN_MODE, colors } = require('./lib/config');
const S = require('./lib/state');
const { initTUI, quit } = require('./lib/screen');
const { printHelp, promptAgain } = require('./lib/output');
const { getRandomFortune } = require('./lib/extras');
const { ensureBannerCache, getRandomBanner, loadBannerCache } = require('./lib/banners');
const { COMMAND_TREE, handleInputLine } = require('./lib/commands');

loadBannerCache();
setTimeout(() => {
    ensureBannerCache().catch(() => {});
}, 500);

if (S.TUI_MODE) initTUI({ onLine: handleInputLine, onHelp: printHelp, tree: COMMAND_TREE });

// ─── Readline (classic mode only; curses mode uses the blessed input box) ──
S.rl = S.TUI_MODE ? null : readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: `${colors.gray}>${colors.reset} `,
    historySize: 200,
    // Tab completes commands, subcommands and names at the table.
    completer: (line) => {
        const { line: done, options } = tui.complete(line, COMMAND_TREE, Object.values(S.clients).map(c => c.name).filter(Boolean));
        if (options.length) return [options, line.slice(line.lastIndexOf(' ') + 1).replace(/^\//, '')];
        return [[done], line];
    }
});

if (S.rl) S.rl.on('line', handleInputLine);

// ─── Welcome ──────────────────────────────────────────────────────
console.log(S.TUI_MODE ? tui.ansiForPane(getRandomBanner(), Math.max(20, (S.logBox ? S.logBox.width : 80) - 4)) : getRandomBanner());
console.log(`Type ${colors.yellow}/help${colors.reset} for commands.`);
console.log(`Set your name with ${colors.yellow}/name <Your Name>${colors.reset}`);
console.log(`Connect with ${colors.yellow}/connect [url] [room]${colors.reset}`);
if (ADMIN_MODE) console.log(`${colors.green}Admin mode enabled. Use /admin for player management.${colors.reset}`);
else console.log(`${colors.dim}Tip: Set API_KEY env to enable admin commands.${colors.reset}`);
if (!S.TUI_MODE) console.log(`${colors.dim}Tip: Launch with --curses for a full-screen curses UI.${colors.reset}`);
console.log(`${colors.dim}💭 ${getRandomFortune()}${colors.reset}`);
console.log('');

promptAgain();

process.on('SIGINT', () => {
    quit(0);
});