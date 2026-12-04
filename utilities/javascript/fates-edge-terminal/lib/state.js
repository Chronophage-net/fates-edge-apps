/**
 * The session's shared, changing state: one object every part of the
 * client reads and writes (connection, the table, timers, the curses
 * screen). Plain data; the defaults are set here.
 */
const { CONFIG, getApiBaseUrl } = require('./config');

const S = module.exports;

// ─── Curses/TUI mode (NEW: vanity feature) ──────────────────────
// A "curses"-style full-screen UI, built on `blessed`, opt-in via
// --curses / --tui flag (or EDGE_TUI=1). Falls back gracefully to
// classic readline mode if blessed isn't installed.
S.TUI_MODE = process.argv.includes('--curses') || process.argv.includes('--tui') || process.env.EDGE_TUI === '1';
S.blessed = null;
S.screen = null; S.logBox = null; S.sidebarBox = null; S.inputBox = null;

S.unseenBelow = false;   // curses: lines arrived while scrolled back
S.debugMode = process.env.EDGE_DEBUG === '1';  // /debug: show events this client has no view for

S.apiBaseUrl = getApiBaseUrl(CONFIG.defaultServerUrl);

S.bannerCache = [];

// ─── State ───────────────────────────────────────────────────────
S.ws = null;
S.connected = false;
S.clientName = CONFIG.defaultName;
S.roomCode = CONFIG.defaultRoom;
S.serverUrl = CONFIG.defaultServerUrl;
S.password = CONFIG.defaultPassword;
S.reconnectTimer = null;
S.reconnectAttempts = 0;

S.clients = {};
S.gmId = null;
S.pendingRequests = [];
S.myRole = 'player';
// This connection's id, from the server's handshake_ack. Never set before,
// so "is this me?" checks (role updates, the client list) never matched.
S.myClientId = null;
// The GM seat token (socket server, server/gm-seat.js): rejoining with it
// after a dropped connection gets the GM seat back. Memory only.
S.gmSeat = { room: null, token: null };
S.deckRemaining = 0;
S.defaultRegion = 'Acasia';

// Adventure state (populated from events)
S.adventureState = {
    moduleId: null,
    title: null,
    status: null,
    currentAct: null,
    currentScene: null,
    activeEncounter: null,
    campaignTimers: [],
    log: [],
    updatedAt: null
};

// NEW: ad-hoc timers (server/timers.js on the socket server) --
// deliberately tracked SEPARATELY from adventureState.campaignTimers
// above: these are GM/AI-improvised timers that exist independent of any
// loaded adventure (see that file's header doc), so they're never gated
// on adventureState.moduleId the way printAdventureState() is.
S.adhocTimers = [];

// Session stats + roll history
S.sessionStats = {
    sessionStart: Date.now(),
    rollsMade: 0,
    diceTotal: 0,
    crits: 0,
    fumbles: 0,
    messagesSent: 0,
    cardsDrawn: 0
};

S.rollHistory = [];

S.renderQueued = false;

S.fatesEdgeDice = null;
