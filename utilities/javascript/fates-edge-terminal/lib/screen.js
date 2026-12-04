/**
 * The curses (blessed) screen: log pane, sidebar and input line with
 * history, Tab completion and scrolling. Started from terminal-client.js
 * with --curses; console.log is routed into the log pane.
 */
const proto = require('./protocol');
const tui = require('./tui');
const { ADMIN_MODE, CONFIG, colors } = require('./config');
const S = require('./state');

const inputHistory = new tui.InputHistory();

// ─── Curses/TUI ──────────────────────────────────────────────────
// A full-screen blessed UI: scrolling log, live sidebar (who's at the table,
// the room's timers, the scene) and an input line with history and Tab
// completion. Every print helper still goes through console.log, which is
// routed into the log pane while TUI_MODE is on.
//
// Fixed here: the input box re-focused itself from its own submit handler
// (blessed can then read keys twice, doubling characters); print helpers
// wrote raw escape codes under blessed; the sidebar only refreshed after
// you typed; ANSI-art banners full of cursor moves garbled the pane; a
// crash left the terminal in raw mode.

const SIDEBAR_WIDTH = 32;
const SIDEBAR_MIN_SCREEN = 90;   // narrower than this, the log takes the whole width

function scheduleRender() {
    if (!S.screen || S.renderQueued) return;
    S.renderQueued = true;
    setImmediate(() => { S.renderQueued = false; if (S.screen) S.screen.render(); });
}

function quit(code = 0) {
    try { if (S.ws) S.ws.close(1000, 'Client quit'); } catch (e) {}
    if (S.screen) { try { S.screen.destroy(); } catch (e) {} S.screen = null; }
    process.exit(code);
}

function layoutTUI() {
    if (!S.screen) return;
    const showSidebar = S.screen.width >= SIDEBAR_MIN_SCREEN;
    S.logBox.width = showSidebar ? S.screen.width - SIDEBAR_WIDTH : S.screen.width;
    if (showSidebar) { S.sidebarBox.show(); S.sidebarBox.left = S.screen.width - SIDEBAR_WIDTH; S.sidebarBox.width = SIDEBAR_WIDTH; }
    else S.sidebarBox.hide();
    updateSidebar();
}

/**
 * Start the curses screen. onLine(text) runs a typed line, onHelp() shows
 * help (F1), tree is the command tree for Tab completion.
 */
function initTUI({ onLine, onHelp, tree }) {
    try {
        S.blessed = require('blessed');
    } catch (e) {
        console.error(`Curses mode requested but 'blessed' isn't installed (run "npm install" in the terminal client folder). Falling back to classic mode.`);
        S.TUI_MODE = false;
        return;
    }
    if (!process.stdout.isTTY) {
        console.error('Curses mode needs a terminal; falling back to classic mode.');
        S.TUI_MODE = false;
        return;
    }

    S.screen = S.blessed.screen({ smartCSR: true, title: `Edge CLI v${CONFIG.version}`, fullUnicode: true, dockBorders: true, warnings: false });

    S.logBox = S.blessed.log({
        parent: S.screen, top: 0, left: 0, width: '100%', height: '100%-3',
        border: { type: 'line' }, label: ' Edge CLI ',
        tags: false, scrollback: 5000, mouse: true, scrollable: true, alwaysScroll: true,
        scrollbar: { ch: ' ', style: { inverse: true } },
        style: { border: { fg: 'magenta' } }
    });

    S.sidebarBox = S.blessed.box({
        parent: S.screen, top: 0, width: SIDEBAR_WIDTH, height: '100%-3',
        border: { type: 'line' }, label: ' Table ', tags: true,
        style: { border: { fg: 'cyan' } }
    });

    S.inputBox = S.blessed.textbox({
        parent: S.screen, bottom: 0, left: 0, width: '100%', height: 3,
        border: { type: 'line' }, label: ' > ',
        inputOnFocus: false, style: { border: { fg: 'green' } }
    });

    // One read at a time: Enter submits, Esc clears the line, and the next
    // read starts only after this one has finished.
    const readLine = () => {
        if (!S.inputBox) return;
        S.inputBox.readInput((err, value) => {
            const line = typeof value === 'string' ? value.replace(/\t/g, '') : '';
            S.inputBox.clearValue();
            if (line.trim()) {
                inputHistory.push(line);
                // Typing a command brings the log back to the newest line.
                if (S.unseenBelow || S.logBox._userScrolled) { S.logBox.setScrollPerc(100); S.logBox._userScrolled = false; S.unseenBelow = false; }
                try { onLine(line); } catch (e) { console.log(`${colors.red}[System] Command failed: ${e.message}${colors.reset}`); }
            }
            scheduleRender();
            setImmediate(readLine);
        });
    };

    const setInput = (text) => { S.inputBox.setValue(text); scheduleRender(); };
    S.inputBox.key('up', () => setInput(inputHistory.prev(S.inputBox.getValue())));
    S.inputBox.key('down', () => setInput(inputHistory.next()));
    S.inputBox.key('tab', () => {
        // The textbox appends the tab character after this handler; complete on the line without it.
        const before = S.inputBox.getValue().replace(/\t/g, '');
        const names = Object.values(S.clients).map(c => c.name).filter(Boolean);
        const { line, options } = tui.complete(before, tree, names);
        setImmediate(() => {
            setInput(line);
            if (options.length) console.log(`${colors.gray}${options.join('  ')}${colors.reset}`);
        });
    });

    const page = () => Math.max(1, S.logBox.height - 3);
    const scrollLog = (n) => {
        S.logBox.scroll(n);
        if (S.logBox.getScrollPerc() >= 100) { S.logBox._userScrolled = false; S.unseenBelow = false; }
        updateSidebar();
    };
    S.screen.key(['pageup'], () => scrollLog(-page()));
    S.screen.key(['pagedown'], () => scrollLog(page()));
    S.screen.key(['S-up'], () => scrollLog(-1));
    S.screen.key(['S-down'], () => scrollLog(1));
    S.screen.key(['home'], () => { S.logBox.setScrollPerc(0); S.logBox._userScrolled = true; updateSidebar(); });
    S.screen.key(['end'], () => { S.logBox.setScrollPerc(100); S.logBox._userScrolled = false; S.unseenBelow = false; updateSidebar(); });
    S.screen.key(['C-l'], () => { S.logBox.setContent(''); S.unseenBelow = false; scheduleRender(); });
    S.screen.key(['f1'], () => onHelp());
    S.screen.key(['C-c'], () => quit(0));
    S.screen.on('resize', layoutTUI);
    S.logBox.on('scroll', () => { if (S.logBox.getScrollPerc() >= 100) { S.unseenBelow = false; } });

    // Route console output into the log pane.
    const toPane = (...args) => {
        const str = args.map(a => typeof a === 'string' ? a : JSON.stringify(a, null, 2)).join(' ');
        if (!S.logBox) return;
        S.logBox.log(str);
        if (S.logBox._userScrolled) { S.unseenBelow = true; updateSidebar(); }
        scheduleRender();
    };
    console.log = toPane;
    console.error = (...args) => toPane(colors.red + args.join(' ') + colors.reset);
    console.warn = console.error;

    // A crash must not leave the terminal in raw mode with the screen garbled.
    const crash = (err) => {
        if (S.screen) { try { S.screen.destroy(); } catch (e) {} S.screen = null; }
        process.stderr.write(`\nEdge CLI crashed: ${err && err.stack || err}\n`);
        process.exit(1);
    };
    process.on('uncaughtException', crash);
    process.on('unhandledRejection', crash);

    layoutTUI();
    readLine();
    S.screen.render();
}

function sidebarState() {
    const gm = S.gmId ? S.clients[S.gmId] : null;
    const timers = [
        ...S.adhocTimers.map(proto.timerView),
        ...(S.adventureState.campaignTimers || []).map(proto.timerView),
    ].filter(Boolean);
    return {
        version: CONFIG.version, connected: S.connected, serverUrl: S.serverUrl, roomCode: S.roomCode, name: S.clientName, role: S.myRole,
        gmName: gm ? gm.name : null, region: S.defaultRegion, deck: S.deckRemaining,
        clients: Object.values(S.clients).map(c => ({ name: c.name || '?', role: c.role || 'player', self: c.id === S.myClientId })),
        scene: S.adventureState.currentScene?.title || null,
        encounter: S.adventureState.activeEncounter ? (S.adventureState.activeEncounter.name || S.adventureState.activeEncounter.creatureId || 'Encounter') : null,
        timers, rolls: S.sessionStats.rollsMade, admin: ADMIN_MODE, debug: S.debugMode,
        scrolledBack: S.unseenBelow,
    };
}

function updateSidebar() {
    if (!S.sidebarBox) return;
    S.sidebarBox.setContent(tui.sidebarContent(sidebarState(), SIDEBAR_WIDTH - 4));
    scheduleRender();
}

module.exports = { initTUI, quit, scheduleRender, updateSidebar };
