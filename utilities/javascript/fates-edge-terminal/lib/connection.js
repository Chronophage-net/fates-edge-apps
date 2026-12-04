/**
 * The WebSocket connection: connect with the handshake (and the GM seat
 * token), reconnect with backoff, disconnect, send.
 */
const WebSocket = require('ws');
const { CONFIG, colors, getApiBaseUrl, userConfig } = require('./config');
const S = require('./state');
const proto = require('./protocol');
const { printSystemMessage, promptAgain } = require('./output');
const { handleMessage } = require('./messages');

// ─── WebSocket connection ───────────────────────────────────────
function connectToServer(url = S.serverUrl, room = S.roomCode) {
    if (S.connected) { printSystemMessage('Already connected.'); return; }

    S.serverUrl = url;
    S.roomCode = room;
    S.apiBaseUrl = getApiBaseUrl(S.serverUrl);

    const wsUrl = `${S.serverUrl}?room=${encodeURIComponent(S.roomCode)}`;
    printSystemMessage(`Connecting to ${wsUrl}...`);

    try {
        S.ws = new WebSocket(wsUrl);

        S.ws.on('open', () => {
            S.connected = true;
            S.reconnectAttempts = 0;
            S.sessionStats.sessionStart = Date.now();
            printSystemMessage('Connected! Sending handshake...');
            S.ws.send(JSON.stringify({
                type: 'handshake',
                campaignCode: S.roomCode,
                password: S.password || undefined,
                // NEW: optional -- omitted/invalid tokens just mean an
                // anonymous join, exactly as before. See /login, /register.
                authToken: userConfig.authToken || undefined,
                clientName: S.clientName,
                // A GM whose connection dropped asks for the seat back with its token.
                ...(S.gmSeat.token && S.gmSeat.room === S.roomCode ? { role: 'gm', gmSeatToken: S.gmSeat.token } : { role: 'player' }),
                version: CONFIG.version
            }));
        });

        S.ws.on('message', (data) => {
            try {
                const msg = JSON.parse(data.toString());
                handleMessage(msg);
            } catch (e) {
                printSystemMessage(`Failed to parse message: ${e.message}`, colors.red);
            }
        });

        S.ws.on('close', (code, reason) => {
            S.connected = false;
            S.myClientId = null;
            printSystemMessage(`Disconnected (${code} - ${reason || 'No reason'})`);
            if (proto.isFinalClose(code)) {
                if (/password/i.test(String(reason))) printSystemMessage('Set the room password with /password <password> (or /connect <url> <room> <password>) and connect again.', colors.yellow);
                return;   // refused: retrying can't help
            }
            if (code !== 1000) scheduleReconnect();
        });

        S.ws.on('error', (err) => {
            printSystemMessage(`WebSocket error: ${err.message || err}`, colors.red);
        });

    } catch (err) {
        printSystemMessage(`Failed to connect: ${err.message}`, colors.red);
        scheduleReconnect();
    }
}

function disconnect() {
    if (S.reconnectTimer) { clearTimeout(S.reconnectTimer); S.reconnectTimer = null; }
    if (S.ws) { S.ws.close(1000, 'Disconnected by user'); S.ws = null; }
    S.connected = false;
    S.myClientId = null;
    S.gmSeat = { room: null, token: null };   // leaving on purpose gives the seat up
    S.clients = {};
    S.gmId = null;
    S.pendingRequests = [];
    S.myRole = 'player';
    printSystemMessage('Disconnected.');
    promptAgain(true);
}

function scheduleReconnect() {
    if (S.reconnectAttempts >= CONFIG.maxReconnectAttempts) {
        printSystemMessage('Max reconnection attempts reached. Use /connect to try again.', colors.red);
        return;
    }
    const delay = Math.min(CONFIG.reconnectDelay * Math.pow(1.5, S.reconnectAttempts), 30000);
    S.reconnectAttempts++;
    printSystemMessage(`Reconnecting in ${delay}ms (attempt ${S.reconnectAttempts}/${CONFIG.maxReconnectAttempts})...`);
    S.reconnectTimer = setTimeout(() => {
        if (!S.connected) connectToServer(S.serverUrl, S.roomCode);
    }, delay);
}

function sendMessage(type, data = {}) {
    if (!S.connected || !S.ws || S.ws.readyState !== WebSocket.OPEN) {
        printSystemMessage('Not connected.', colors.red);
        return false;
    }
    try {
        S.ws.send(JSON.stringify({ type, ...data }));
        return true;
    } catch (e) {
        printSystemMessage(`Send failed: ${e.message}`, colors.red);
        return false;
    }
}

module.exports = { connectToServer, disconnect, sendMessage };
