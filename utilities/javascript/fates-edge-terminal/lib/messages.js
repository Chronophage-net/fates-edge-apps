/**
 * Everything the server sends: updates the state and prints what
 * happened. See lib/protocol.js for the payload shapes.
 */
const proto = require('./protocol');
const tui = require('./tui');
const { CONFIG, colors } = require('./config');
const S = require('./state');
const { updateSidebar } = require('./screen');
const { updateClients, updateGmFromClients } = require('./roster');
const { clearLine, printAdventureReference, printAdventureState, printCrownSpread, printDeckDraw, printRollResult, printSystemMessage, promptAgain } = require('./output');

// ─── Message handler (updated for adventure events) ────────────
function handleMessage(msg) {
    // ─── Adventure Engine events ──────────────────────────────
    if (msg.type === 'adventure-loaded') {
        S.adventureState = { ...msg }; // overwrite with full state
        printSystemMessage(`📖 Adventure loaded: ${msg.title || msg.moduleId}`, colors.magenta);
        printAdventureState(S.adventureState);
        return;
    }
    if (msg.type === 'scene-changed') {
        S.adventureState = { ...S.adventureState, ...msg };
        printSystemMessage(`🎭 Scene changed`, colors.magenta);
        printAdventureState(S.adventureState);
        return;
    }
    if (msg.type === 'encounter-started') {
        S.adventureState = { ...S.adventureState, ...msg };
        printSystemMessage(`⚔️ Encounter started: ${msg.activeEncounter?.name || 'Unknown'}`, colors.yellow);
        printAdventureState(S.adventureState);
        return;
    }
    if (msg.type === 'encounter-resolved') {
        S.adventureState = { ...S.adventureState, ...msg };
        const encName = msg.lastResolution?.encounter || 'Encounter';
        const outcome = msg.lastResolution?.outcome || '?';
        printSystemMessage(`⚔️ ${encName} resolved: ${outcome}`, colors.yellow);
        printAdventureState(S.adventureState);
        return;
    }
    if (msg.type === 'timer-ticked') {
        S.adventureState = { ...S.adventureState, ...msg };
        if (msg.tickedTimer) {
            const t = msg.tickedTimer;
            printSystemMessage(`⏱️ Timer "${t.name}" advanced: ${t.current}/${t.segments}${t.full ? ' (FULL)' : ''}`, colors.cyan);
        } else {
            printSystemMessage(`⏱️ Timer ticked.`, colors.cyan);
        }
        return;
    }

    // NEW: ad-hoc timers (server/timers.js) -- separate event names
    // ('adhoc-timer-*') so they never collide with the adventure-module
    // 'timer-ticked' handler above. See the adhocTimers doc comment.
    if (typeof msg.type === 'string' && msg.type.startsWith('adhoc-timer-') && Array.isArray(msg.timers)) {
        S.adhocTimers = msg.timers;
        const t = msg.tickedTimer && proto.timerView(msg.tickedTimer);
        if (msg.type === 'adhoc-timer-created') {
            printSystemMessage(`⏱️ Timer created.`, colors.cyan);
        } else if (msg.type === 'adhoc-timer-ticked' && t) {
            printSystemMessage(`⏱️ "${t.name}" ${tui.bar(t.current, t.segments)} ${t.current}/${t.segments}${t.full ? ' — FULL! ' + (t.description || '') : ''}`, t.full ? colors.yellow : colors.cyan);
            if (t.full && !S.TUI_MODE) process.stdout.write('\x07');
        } else if (msg.type === 'adhoc-timer-removed') {
            printSystemMessage(`⏱️ Timer removed.`, colors.cyan);
        } else if (msg.type === 'adhoc-timer-resolved') {
            printSystemMessage(`⏱️ Timer resolved.`, colors.cyan);
        }
        if (Array.isArray(msg.shelvedTimers) && msg.shelvedTimers.length) {
            printSystemMessage(`⏸ Shelved to keep three running: ${msg.shelvedTimers.map(x => x.name || x).join(', ')}`, colors.gray);
        }
        updateSidebar();
        return;
    }
    if (msg.type === 'adventure-log') {
        S.adventureState = { ...S.adventureState, ...msg };
        if (msg.log && msg.log.length) {
            const last = msg.log[msg.log.length - 1];
            printSystemMessage(`📝 Log: ${last.message || last.text || last.type}`, colors.gray);
        }
        return;
    }
    if (msg.type === 'adventure-state') {
        S.adventureState = { ...S.adventureState, ...msg };
        printSystemMessage(`📋 Adventure state received.`, colors.magenta);
        printAdventureState(S.adventureState);
        return;
    }
    if (msg.type === 'adventure-reference') {
        printSystemMessage(`📚 Reference data received.`, colors.magenta);
        printAdventureReference(msg);
        return;
    }
    if (msg.type === 'adventure-reset') {
        S.adventureState = { ...S.adventureState, ...msg };
        printSystemMessage(`🔄 Adventure reset.`, colors.magenta);
        printAdventureState(S.adventureState);
        return;
    }
    // NEW: knowledge-state reveal/hide broadcasts (see server/adventure.js's
    // revealKnowledge()/hideKnowledge() and the matching WS cases in
    // ws-handlers.js). Payload spreads getPublicState() same as every other
    // Adventure Engine broadcast, so this also refreshes
    // adventureState.knowledge with the player-safe view.
    if (msg.type === 'adventure-knowledge-revealed') {
        S.adventureState = { ...S.adventureState, ...msg };
        printSystemMessage(`🔓 Knowledge revealed: ${msg.id}`, colors.magenta);
        return;
    }
    if (msg.type === 'adventure-knowledge-hidden') {
        S.adventureState = { ...S.adventureState, ...msg };
        printSystemMessage(`🔒 Knowledge hidden again: ${msg.id}`, colors.magenta);
        return;
    }

    // ─── Existing events (unchanged) ──────────────────────────
    switch (msg.type) {
        case 'handshake_ack':
            S.myClientId = msg.clientId || S.myClientId;
            if (msg.clientRole) S.myRole = msg.clientRole;
            if (msg.gmSeatToken) S.gmSeat = { room: S.roomCode, token: msg.gmSeatToken };
            else if (S.myRole !== 'gm') S.gmSeat = { room: null, token: null };
            printSystemMessage(`Joined ${S.roomCode} as ${S.clientName} (${S.myRole}).`, colors.green);
            if (msg.activeClients) {
                updateClients(msg.activeClients);
                const others = msg.activeClients.filter(c => c.id !== S.myClientId).map(c => c.name);
                printSystemMessage(others.length ? `At the table: ${others.join(', ')}` : 'Nobody else is here yet.');
            }
            break;

        case 'chat-message': {
            const c = proto.chatFrom(msg);
            if (!c.text) break;
            // The server echoes a whisper to its sender; it was printed when sent.
            if (c.whisper && msg.clientId && msg.clientId === S.myClientId) break;
            clearLine();
            if (c.whisper) console.log(`${colors.magenta}[whisper] ${c.sender}: ${colors.reset}${c.text}`);
            else if (c.emote) console.log(`${colors.cyan}${c.text}${colors.reset}`);
            else if (c.rollData) {
                const r = c.rollData;
                const colour = r.outcomeClass === 'success' || r.outcomeClass === 'critical' ? colors.green : r.outcomeClass === 'partial' ? colors.yellow : colors.red;
                console.log(`${colour}🎲 ${c.sender} ${c.text}${colors.reset}`);
            } else console.log(`${colors.cyan}[${c.verifiedGM ? '👑 ' : ''}${c.sender}]: ${colors.reset}${c.text}`);
            promptAgain(true);
            break;
        }

        case 'player-joined':
        case 'client-joined':
            if (msg.clients) updateClients(msg.clients);
            printSystemMessage(`${msg.clientName || 'Someone'} joined${msg.role && msg.role !== 'player' ? ` (${msg.role})` : ''}.`);
            break;

        case 'player-left':
        case 'client-left':
            if (msg.clients) updateClients(msg.clients);
            else if (msg.clientId) { delete S.clients[msg.clientId]; if (S.gmId === msg.clientId) updateGmFromClients(); }
            printSystemMessage(`${msg.clientName || 'Someone'} left.`);
            break;

        case 'deck-drawn-success':
            S.deckRemaining = msg.remaining || 0;
            S.sessionStats.cardsDrawn += (msg.cards || []).length;
            printDeckDraw((msg.cards || []).length, msg.region || S.defaultRegion, msg.cards || [], msg.synthesis || '');
            break;

        case 'crown-spread-success':
            S.deckRemaining = msg.remaining || 0;
            printCrownSpread(msg);
            break;

        case 'role_update': {
            const id = msg.targetId;
            if (S.clients[id]) S.clients[id].role = msg.role;
            if (id === S.myClientId) {
                S.myRole = msg.role;
                printSystemMessage(`Your role is now ${String(msg.role).toUpperCase()}${msg.persist ? '' : ' for this session'}.`, colors.green);
            } else {
                printSystemMessage(`${S.clients[id]?.name || 'Someone'} is now ${String(msg.role).toUpperCase()}.`, colors.yellow);
            }
            break;
        }

        // NEW: optional AI GM voice narration (see the AI GM Bot's
        // TTS_ENABLED/TTS_URL). This terminal client has no audio
        // playback of its own -- deliberately not implemented here (see
        // the web client's js/features/vtt/tts-narration.js and the
        // Foundry bridge/Discord bot for the clients that do play it).
        // The narration TEXT already arrived via the 'chat-message'
        // above; this just avoids the event silently falling through to
        // "unhandled".
        case 'tts-audio':
            printSystemMessage('🔊 AI GM narration audio available (not played in this terminal client).', colors.dim);
            break;

        // NEW: optional Reactive Soundscape -- acknowledge-only, same as
        // tts-audio above; this terminal client has no audio playback.
        case 'soundboard-ambience':
            printSystemMessage(`🎵 Ambience shifting to "${msg.mood || '?'}" (not played in this terminal client).`, colors.dim);
            break;

        case 'roll-result':
            printRollResult(msg.sender, msg.formula || 'dice', msg.result || 0, (msg.rolls || []).join(', '));
            break;

        case 'presence':
            // Sent often (every join, leave, view change): the sidebar shows it, the log doesn't.
            if (msg.clients) updateClients(msg.clients);
            if (!S.TUI_MODE && S.debugMode && msg.clients) printSystemMessage(`Presence: ${msg.clients.length} online.`, colors.dim);
            break;

        case 'roll-dice':
            // Older terminal clients and other tools; current ones post rolls as chat.
            if (msg.outcome || msg.total !== undefined || msg.result !== undefined) {
                printRollResult(msg.sender || 'Someone', msg.formula || msg.roll || 'dice', msg.outcome || msg.total || msg.result || '?', (msg.rolls || msg.dice || []).join(', '));
            }
            break;

        case 'sync-state': {
            const state = msg.state || {};
            const keys = Object.keys(state);
            const summary = keys.length ? keys.join(', ') : 'empty';
            printSystemMessage(`📋 State sync: ${summary}`, colors.cyan);
            if (state.gridCombat) {
                const gc = state.gridCombat;
                printSystemMessage(`   Grid Combat: ${gc.enabled ? 'enabled' : 'disabled'}, tokens: ${gc.tokens?.length || 0}`, colors.dim);
            }
            break;
        }

        case 'deck-drawn':
            S.deckRemaining = msg.remaining || 0;
            S.sessionStats.cardsDrawn += (msg.cards || []).length;
            printDeckDraw((msg.cards || []).length, msg.region || S.defaultRegion, msg.cards || [], msg.synthesis || '');
            break;

        case 'deck-shuffled':
            S.deckRemaining = msg.remaining || 54;
            printSystemMessage(`🔀 Deck shuffled. ${S.deckRemaining} cards remaining.`);
            break;

        case 'crown-spread':
            S.deckRemaining = msg.remaining || 0;
            printCrownSpread(msg);
            break;

        // The server answers /modules list with 'module-list-response'
        // ('module-list' was never sent back, so the list never printed).
        case 'module-list-response':
        case 'module-list': {
            const mods = msg.modules || [];
            if (mods.length) {
                const names = mods.map(m => m.name || m.id).join(', ');
                printSystemMessage(`📦 Loaded modules: ${names}`);
            } else {
                printSystemMessage('No modules loaded.');
            }
            break;
        }

        case 'module-push': {
            const mod = msg.module || {};
            printSystemMessage(`📦 Module pushed: ${mod.manifest?.name || mod.id || 'Unknown'}`);
            break;
        }

        case 'module-cleanup':
            printSystemMessage(`🧹 Module cleanup: ${msg.moduleId || 'Unknown'}`);
            break;

        // Replies to this client's own /modules push|cleanup (the room
        // broadcast above goes to everyone else).
        case 'module-push-response':
            if (msg.error) printSystemMessage(`📦 Push failed: ${msg.error}`, colors.red);
            else printSystemMessage(`📦 Pushed ${msg.module?.manifest?.name || msg.module?.id || 'module'} to the table.`, colors.green);
            break;

        case 'module-cleanup-response':
            if (msg.error) printSystemMessage(`🧹 Cleanup failed: ${msg.error}`, colors.red);
            else printSystemMessage(`🧹 Cleanup sent for ${msg.moduleId}.`, colors.green);
            break;

        // Safety tool: any participant may pause the table. Web players see
        // an overlay; a terminal player must not miss it either.
        case 'x-card-raised':
            printSystemMessage(`🛑 X-card raised${msg.from ? ` by ${msg.from}` : ''}. The scene is paused: talk it over before going on.`, colors.yellow);
            if (!S.TUI_MODE) process.stdout.write('\x07');
            break;

        case 'x-card-resumed':
            printSystemMessage(`▶️ The table resumes${msg.from ? ` (${msg.from})` : ''}.`, colors.green);
            break;

        case 'region-updated':
            if (msg.region) {
                S.defaultRegion = msg.region;
                printSystemMessage(`📍 Region updated to: ${S.defaultRegion}`);
            }
            break;

        case 'gm_vote_request':
            if (S.myRole === 'gm' && msg.currentGmId === S.myClientId) {
                if (!S.pendingRequests.find(r => r.requesterId === msg.requesterId)) {
                    S.pendingRequests.push({ requesterId: msg.requesterId, requesterName: msg.requesterName });
                }
                printSystemMessage(`👑 ${msg.requesterName} requests GM. Use /gm approve|reject.`, colors.yellow);
            }
            break;

        case 'gm_role_update': {
            // Sent straight to the client whose seat changed, without a clientId.
            const id = proto.roleUpdateTarget(msg, S.myClientId);
            if (S.clients[id]) S.clients[id].role = msg.role;
            if (msg.role === 'gm') S.gmId = id;
            else if (S.gmId === id) updateGmFromClients();
            if (id === S.myClientId) {
                S.myRole = msg.role;
                if (msg.role === 'gm' && msg.seatToken) S.gmSeat = { room: S.roomCode, token: msg.seatToken };
                if (msg.role !== 'gm') S.gmSeat = { room: null, token: null };
                printSystemMessage(`Your role is now ${String(msg.role).toUpperCase()}.`, colors.green);
            } else {
                printSystemMessage(`${S.clients[id]?.name || 'Someone'} is now ${String(msg.role).toUpperCase()}.`, colors.yellow);
            }
            break;
        }

        case 'server_announcement':
            printSystemMessage(`📢 ${msg.message}`, colors.cyan);
            break;

        case 'room-state': {
            if (msg.clients) updateClients(msg.clients);
            if (msg.deckRemaining !== undefined) S.deckRemaining = msg.deckRemaining;
            if (msg.region || msg.data?.region) S.defaultRegion = msg.region || msg.data.region;
            if (Array.isArray(msg.timers)) S.adhocTimers = msg.timers;
            if (msg.adventure) S.adventureState = { ...S.adventureState, ...msg.adventure };
            // Catch up on the conversation: the last few lines of the room's chat.
            const recent = (msg.chatHistory || []).map(proto.chatFrom).filter(c => c.text && !c.whisper).slice(-8);
            if (recent.length) {
                clearLine();
                console.log(`${colors.dim}── earlier ──${colors.reset}`);
                recent.forEach(c => console.log(`${colors.dim}[${c.sender}]: ${c.text}${colors.reset}`));
                console.log(`${colors.dim}─────────────${colors.reset}`);
                promptAgain(true);
            }
            updateSidebar();
            break;
        }

        case 'state-updated':
            if (Array.isArray(msg.timers) && S.debugMode) printSystemMessage(`Table timers synced (${msg.timers.length}).`, colors.dim);
            updateSidebar();
            break;

        case 'error':
            printSystemMessage(`Server: ${msg.message || msg.code || 'error'}`, msg.code === 'GM_CONFLICT' ? colors.yellow : colors.red);
            break;

        // The server refused a command this role can't use (e.g. timers, deck
        // or adventure commands as a Player). It used to vanish silently.
        case 'permission-denied':
            printSystemMessage(`⛔ ${msg.message || `Not allowed: ${msg.event}`}`, colors.red);
            break;

        case 'kicked':
            printSystemMessage(`⚠️ You were removed from the room: ${msg.reason || 'no reason given'}.`, colors.red);
            S.reconnectAttempts = CONFIG.maxReconnectAttempts;   // don't bounce straight back in
            break;

        case 'room-closed':
            printSystemMessage('⚠️ Room closed by server.', colors.red);
            require('./connection').disconnect();
            break;

        case 'pong':
            // ignore
            break;

        default:
            // Events with no view here (whiteboard, voice, cursor pings…) stay
            // out of the log unless /debug is on.
            if (!S.debugMode) break;
            clearLine();
            console.log(`${colors.gray}[${msg.type || 'event'}] ${JSON.stringify(msg).slice(0, 300)}${colors.reset}`);
            promptAgain(true);
    }
    updateSidebar();
}

module.exports = { handleMessage };
