/**
 * Configuration: defaults, command-line flags, colour themes and the
 * saved user config (edge_config.json, next to terminal-client.js).
 */
const fs = require('fs');
const path = require('path');

// The terminal client's own folder (config and banner cache live there).
const ROOT_DIR = path.join(__dirname, '..');

// ─── Configuration ──────────────────────────────────────────────
const CONFIG = {
    version: '2.5.0',
    defaultServerUrl: 'ws://localhost:3000',
    defaultRoom: 'ABC123',
    defaultName: 'Terminal Player',
    defaultPassword: null,   // a room password, if the room has one: /password or /connect url room password
    reconnectDelay: 3000,
    maxReconnectAttempts: 5
};

// ─── Admin API key ──────────────────────────────────────────────
const apiKeyArg = process.argv.indexOf('--api-key');
const adminApiKey = (apiKeyArg > 1 && process.argv[apiKeyArg + 1]) || process.env.API_KEY || null;
const ADMIN_MODE = !!adminApiKey;

function getApiBaseUrl(serverUrl) {
    const httpUrl = serverUrl.replace(/^ws/, 'http');
    return httpUrl.replace(/\/$/, '') + '/api';
}

// ─── ANSI color themes ───────────────────────────────────────────
const THEMES = {
    default: {
        reset: "\x1b[0m", bold: "\x1b[1m", dim: "\x1b[2m",
        red: "\x1b[31m", green: "\x1b[32m", yellow: "\x1b[33m", blue: "\x1b[34m",
        magenta: "\x1b[35m", cyan: "\x1b[36m", gray: "\x1b[90m", white: "\x1b[37m"
    },
    dracula: {
        reset: "\x1b[0m", bold: "\x1b[1m", dim: "\x1b[2m",
        red: "\x1b[38;5;203m", green: "\x1b[38;5;84m", yellow: "\x1b[38;5;228m", blue: "\x1b[38;5;117m",
        magenta: "\x1b[38;5;141m", cyan: "\x1b[38;5;51m", gray: "\x1b[38;5;61m", white: "\x1b[38;5;231m"
    },
    forest: {
        reset: "\x1b[0m", bold: "\x1b[1m", dim: "\x1b[2m",
        red: "\x1b[38;5;130m", green: "\x1b[38;5;28m", yellow: "\x1b[38;5;178m", blue: "\x1b[38;5;24m",
        magenta: "\x1b[38;5;95m", cyan: "\x1b[38;5;30m", gray: "\x1b[38;5;101m", white: "\x1b[38;5;230m"
    },
    amber: {
        reset: "\x1b[0m", bold: "\x1b[1m", dim: "\x1b[2m",
        red: "\x1b[38;5;166m", green: "\x1b[38;5;107m", yellow: "\x1b[38;5;214m", blue: "\x1b[38;5;67m",
        magenta: "\x1b[38;5;172m", cyan: "\x1b[38;5;109m", gray: "\x1b[38;5;95m", white: "\x1b[38;5;223m"
    }
};
// One object for the session; /theme swaps its values in place.
const colors = { ...THEMES.default };

// ─── Local config ──────────────────────────────────────────────
const USER_CONFIG_FILE = path.join(ROOT_DIR, 'edge_config.json');
// NEW: authToken/authUsername -- optional account login (see /login,
// /register, /logout below). Completely optional: without them, joining
// works exactly as before (room password required every time this
// client connects). Persisted here alongside the theme so logging in
// once survives restarts, same as the existing config file already does
// for appearance settings.
const userConfig = { theme: 'default', authToken: null, authUsername: null };

function loadUserConfig() {
    try {
        const parsed = JSON.parse(fs.readFileSync(USER_CONFIG_FILE, 'utf8'));
        if (parsed && typeof parsed === 'object') Object.assign(userConfig, parsed);
    } catch (e) {}
    if (THEMES[userConfig.theme]) Object.assign(colors, THEMES[userConfig.theme]);
}

function saveUserConfig() {
    try { fs.writeFileSync(USER_CONFIG_FILE, JSON.stringify(userConfig, null, 2), 'utf8'); } catch (e) {}
}

loadUserConfig();

module.exports = { ADMIN_MODE, CONFIG, ROOT_DIR, THEMES, adminApiKey, colors, getApiBaseUrl, saveUserConfig, userConfig };
