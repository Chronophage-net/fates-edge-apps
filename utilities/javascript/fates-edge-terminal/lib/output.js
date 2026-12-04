/**
 * Printing to the log or the terminal: system and chat lines, rolls,
 * cards, timers, adventure state and the help text. promptAgain() redraws
 * the prompt (classic) or the sidebar (curses).
 */
const proto = require('./protocol');
const tui = require('./tui');
const { ADMIN_MODE, CONFIG, THEMES, colors } = require('./config');
const S = require('./state');
const { updateSidebar } = require('./screen');
const { getCurrentGM } = require('./roster');

// Wipe the half-typed prompt line before printing (classic mode). In curses
// mode this wrote raw escape codes underneath blessed and garbled the screen.
function clearLine() { if (!S.TUI_MODE) process.stdout.write('\r\x1b[K'); }

function promptAgain(force) {
    if (S.TUI_MODE) { updateSidebar(); return; }
    if (S.rl) S.rl.prompt(force);
}

// ─── Print helpers ──────────────────────────────────────────────
function printSystemMessage(msg, color = colors.gray) {
    clearLine();
    console.log(`${color}[System] ${msg}${colors.reset}`);
    promptAgain(true);
}

function printChatMessage(sender, text) {
    clearLine();
    console.log(`${colors.cyan}[${sender}]: ${colors.reset}${text}`);
    promptAgain(true);
}

function printRollResult(sender, formula, result, details = '') {
    clearLine();
    const detailStr = details ? ` (${details})` : '';
    console.log(`${colors.yellow}🎲 ${sender} rolled ${formula}: ${colors.bold}${result}${colors.reset}${detailStr}`);
    promptAgain(true);
}

// The server sends camelCase card fields (rankName, suitName, isJoker); older ones snake_case.
function cardName(c) {
    if (!c) return '?';
    if (c.isJoker || c.is_joker) return `🃏 ${c.rankName || c.rank_name || 'Joker'}`;
    return `${c.rankName || c.rank_name || c.rank} of ${c.suitName || c.suit_name || c.suit}`;
}

function printDeckDraw(count, region, cards, synthesis) {
    clearLine();
    const cardNames = cards.map(cardName).join(', ');
    console.log(`${colors.magenta}🃏 Drew ${count} card${count > 1 ? 's' : ''} from ${region}:${colors.reset}`);
    console.log(`  ${cardNames}`);
    const text = typeof synthesis === 'string' ? synthesis : (synthesis && synthesis.synthesis) || '';
    if (text) console.log(`${colors.dim}${text}${colors.reset}`);
    console.log(`${colors.gray}Cards remaining: ${S.deckRemaining}${colors.reset}`);
    promptAgain(true);
}

function printCrownSpread(result) {
    clearLine();
    console.log(`${colors.magenta}👑 Crown Spread:${colors.reset}`);
    if (Array.isArray(result.cards) && result.cards.length) console.log(`  ${result.cards.map(cardName).join(' · ')}`);
    const r = result.result || result;
    if (typeof r.synthesis === 'string') console.log(r.synthesis.split('\n').filter(Boolean).map(l => `  ${l}`).join('\n'));
    else if (result.positions) {
        result.positions.forEach(p => {
            console.log(`  ${p.icon} ${p.label}: ${p.meaning}`);
        });
    }
    if (typeof r.synthesis !== 'string' && typeof result.wildcard === 'string') console.log(`  🌟 Wildcard: ${result.wildcard}`);
    promptAgain(true);
}

function printGMStatus() {
    const gm = getCurrentGM();
    const gmName = gm ? gm.name : 'None';
    clearLine();
    console.log(`${colors.yellow}👑 GM Status:${colors.reset}`);
    console.log(`  Current GM: ${gmName}`);
    console.log(`  Your role: ${S.myRole}`);
    if (S.pendingRequests.length > 0) {
        console.log(`  Pending requests (${S.pendingRequests.length}):`);
        S.pendingRequests.forEach(r => console.log(`    - ${r.requesterName} (ID: ${r.requesterId})`));
    } else {
        console.log(`  No pending requests.`);
    }
    promptAgain(true);
}

function printClientList() {
    const list = Object.values(S.clients);
    if (list.length === 0) { printSystemMessage('No clients in room.'); return; }
    clearLine();
    console.log(`${colors.cyan}👥 Clients (${list.length}):${colors.reset}`);
    list.forEach(c => {
        const isGM = c.id === S.gmId ? '👑 ' : '';
        const isSelf = c.id === S.myClientId ? ' (you)' : '';
        console.log(`  ${isGM}${c.name}${isSelf} — ${c.role || 'player'}`);
    });
    promptAgain(true);
}

// ─── Adventure helpers ──────────────────────────────────────────
function printAdventureState(state) {
    if (!state || !state.moduleId) {
        printSystemMessage('No adventure loaded.', colors.dim);
        return;
    }
    clearLine();
    console.log(`${colors.magenta}📖 Adventure: ${colors.bold}${state.title || state.moduleId}${colors.reset}`);
    console.log(`  Status: ${state.status || 'unknown'}`);
    if (state.currentAct) {
        console.log(`  Act: ${state.currentAct.title}`);
        if (state.currentScene) {
            console.log(`  Scene: ${state.currentScene.title}`);
            if (state.currentScene.description) {
                const desc = state.currentScene.description.length > 120
                    ? state.currentScene.description.slice(0, 120) + '…'
                    : state.currentScene.description;
                console.log(`    ${desc}`);
            }
        }
    }
    if (state.activeEncounter) {
        const enc = state.activeEncounter;
        const name = enc.name || enc.creatureId || 'Encounter';
        console.log(`  ⚔️ Active Encounter: ${name} (DV ${enc.dv || '?'}, ${enc.position || 'Controlled'})`);
        if (enc.creature) {
            console.log(`    Creature: ${enc.creature.name} (TL${enc.creature.tl})`);
        }
    }
    if (state.campaignTimers && state.campaignTimers.length) {
        console.log(`  ⏱️ Campaign Timers:`);
        state.campaignTimers.forEach(t => {
            const progress = t.current !== undefined ? `${t.current}/${t.segments}` : `${t.segments}`;
            console.log(`    - ${t.name}: ${progress}`);
        });
    }
    if (state.knowledge && state.knowledge.length) {
        const revealedCount = state.knowledge.filter(k => k.revealed).length;
        console.log(`  🗝️  Knowledge: ${revealedCount}/${state.knowledge.length} revealed (see /adventure knowledge)`);
    }
    if (state.log && state.log.length) {
        const last = state.log[state.log.length - 1];
        console.log(`  📜 Last log: ${last.message || last.type}`);
    }
    if (state.updatedAt) {
        console.log(`  🕐 Updated: ${new Date(state.updatedAt).toLocaleTimeString()}`);
    }
    promptAgain(true);
}

// NEW: ad-hoc timers (server/timers.js) -- see the adhocTimers doc
// comment above for why these print independent of printAdventureState().
function printAdhocTimers(list) {
    clearLine();
    if (!list || !list.length) {
        printSystemMessage('No active ad-hoc timers.', colors.dim);
        return;
    }
    console.log(`${colors.cyan}⏱️ Ad-Hoc Timers:${colors.reset}`);
    list.map(proto.timerView).filter(Boolean).forEach(t => {
        const tag = t.full ? ` ${colors.yellow}(FULL)${colors.reset}` : '';
        const shelved = t.shelved ? ` ${colors.gray}(shelved)${colors.reset}` : '';
        console.log(`  - ${t.name}: ${tui.bar(t.current, t.segments)} ${t.current}/${t.segments}${tag}${shelved}${t.description ? ` — ${t.description}` : ''}`);
    });
    if (list.some(t => t && t.active === false)) console.log(`${colors.dim}  Shelved timers keep their progress; /timer activate <name> brings one back (no more than three run at once).${colors.reset}`);
    promptAgain(true);
}

function printAdventureReference(ref) {
    if (!ref || !ref.moduleId) {
        printSystemMessage('No adventure loaded or no reference data available.', colors.dim);
        return;
    }
    clearLine();
    console.log(`${colors.magenta}📚 Adventure Reference: ${ref.moduleId}${colors.reset}`);
    if (ref.bestiary && ref.bestiary.length) {
        console.log(`  🐉 Bestiary (${ref.bestiary.length}):`);
        ref.bestiary.slice(0, 5).forEach(b => {
            console.log(`    - ${b.name} (TL${b.tl}, ${b.class || b.category || ''})`);
        });
        if (ref.bestiary.length > 5) console.log(`      ... and ${ref.bestiary.length - 5} more`);
    }
    if (ref.npcs && ref.npcs.length) {
        console.log(`  👤 NPCs (${ref.npcs.length}):`);
        ref.npcs.slice(0, 5).forEach(n => {
            console.log(`    - ${n.name} (${n.role || 'NPC'})`);
        });
        if (ref.npcs.length > 5) console.log(`      ... and ${ref.npcs.length - 5} more`);
    }
    if (ref.locations && ref.locations.length) {
        console.log(`  📍 Locations (${ref.locations.length}):`);
        ref.locations.slice(0, 5).forEach(l => {
            console.log(`    - ${l.name}${l.description ? ': ' + l.description.slice(0, 60) + '…' : ''}`);
        });
        if (ref.locations.length > 5) console.log(`      ... and ${ref.locations.length - 5} more`);
    }
    if (ref.factions && ref.factions.length) {
        console.log(`  ⚑ Factions (${ref.factions.length}):`);
        ref.factions.forEach(f => {
            console.log(`    - ${f.name} (${f.goals || ''})`);
        });
    }
    if (ref.notes) {
        console.log(`  📝 Notes: ${ref.notes.slice(0, 200)}${ref.notes.length > 200 ? '…' : ''}`);
    }
    // NEW: full GM/AI-eyes-only knowledge view -- `ref` comes from
    // GET/'adventure-reference-request', the same GM-only fetch npcs/
    // bestiary/notes above already come from, so it's safe to print the
    // raw `gm` secret text here (unlike printAdventureKnowledge() below,
    // which only ever sees the player-safe subset).
    if (ref.knowledge && ref.knowledge.length) {
        console.log(`  🗝️  Knowledge (${ref.knowledge.length}, GM view):`);
        ref.knowledge.forEach(k => {
            const lock = k.revealed ? '🔓' : '🔒';
            console.log(`    ${lock} ${k.id}${k.subject ? ` (${k.subject})` : ''} — ${k.revealed ? 'REVEALED' : 'secret'}`);
            console.log(`        gm: ${(k.gm || '').slice(0, 140)}${(k.gm || '').length > 140 ? '…' : ''}`);
            if (!k.revealed) console.log(`        players know: ${k.player ?? '(nothing yet)'}`);
        });
    }
    promptAgain(true);
}

// NEW: player-safe knowledge view -- from adventureState.knowledge, which
// comes off getPublicState()'s filtered `{ id, subject, revealed, text }`
// shape (see server/adventure.js). `text` is already the correct thing
// to show regardless of revealed state, so this never needs to branch on
// it the way printAdventureReference()'s GM view does above.
function printAdventureKnowledge(knowledge) {
    if (!knowledge || !knowledge.length) {
        printSystemMessage('This adventure defines no knowledge/secret entries (or none is loaded).', colors.dim);
        return;
    }
    clearLine();
    console.log(`${colors.magenta}🗝️  Knowledge State (${knowledge.length}):${colors.reset}`);
    knowledge.forEach(k => {
        const lock = k.revealed ? '🔓' : '🔒';
        const status = k.revealed ? colors.green + 'REVEALED' + colors.reset : colors.dim + 'secret' + colors.reset;
        console.log(`  ${lock} ${k.id}${k.subject ? ` (${k.subject})` : ''} — ${status}`);
        console.log(`      ${k.text ?? '(nothing to tell yet)'}`);
    });
    console.log(`${colors.dim}Use /adventure reveal <id> or /adventure hide <id> to change one (GM only).${colors.reset}`);
    promptAgain(true);
}

// ─── Help command ──────────────────────────────────────────────
function printHelp() {
    clearLine();
    console.log(`
${colors.magenta}╔══════════════════════════════════════════════════════════════╗
║  Edge CLI v${CONFIG.version} - Commands                                    ║
╚══════════════════════════════════════════════════════════════╝${colors.reset}

${colors.yellow}Connection:${colors.reset}
  /connect [url] [room] [password]  Connect (e.g., /connect ws://localhost:3000 AIGM)
  /password <password|clear>  Room password for the next /connect
  /disconnect                 Disconnect
  /status                     Show status

${colors.yellow}Account (optional):${colors.reset}
  /register <user> <pass>      Create an account and log in
  /login <user> <pass>         Log in to an existing account
  /logout                      Log out (local only)
  /whoami                      Show login status
  Logging in is optional -- takes effect on your next /connect. Lets a
  GM skip re-asking for a room password once you've joined, and makes
  bans against you survive reconnects.

${colors.yellow}Saved Characters (requires /login):${colors.reset}
  /mychar list                 List your saved characters (max 5)
  /mychar save <name> <json>   Save a character (json = character data)
  /mychar delete <id>          Delete a saved character

${colors.yellow}Chat & Dice:${colors.reset}
  <message>                   Send chat
  /w <name|gm> <message>      Whisper to someone at the table, or the GM
  /me <action>                Describe what your character does
  /ooc <message>              Out of character
  /check <attr> <skill> <dv> [position] [boons] [note]
                              A Fate's Edge action roll (e.g., /check 3 2 3 desperate)
  /roll <dice> [adv|dis] [reason]  Roll any dice (e.g., /roll 2d6 "Damage")
  /history                    Show your last 10 rolls
  /name <name>                Change your name

${colors.yellow}Deck:${colors.reset}
  /draw [count] [region]      Draw cards (1-5)
  /crown [region]             Crown Spread
  /shuffle                    Shuffle deck
  /deck-status                Remaining cards

${colors.yellow}Adventure Engine:${colors.reset}
  /adventure help             This adventure command help
  /adventure status           Show current adventure state
  /adventure load <moduleId>  Load an adventure module
  /adventure scene [actIdx] [sceneIdx]  Advance to a specific scene (omit both to advance sequentially)
  /adventure encounter start <ref>      Start an encounter by index or name/creatureId
  /adventure encounter resolve <outcome>  Resolve active encounter (clean|partial|miss)
  /adventure timer <name> [amount]      Tick a timer (default +1)
  /adventure log <text>       Add a narrative beat to the log
  /adventure reference         Show reference data (bestiary, NPCs, locations, factions)
  /adventure knowledge         Show this adventure's knowledge/secret state (player-safe view)
  /adventure reveal <id>       Mark a knowledge entry revealed, safe to share (GM only)
  /adventure hide <id>         Mark a knowledge entry secret again (GM only)

${colors.yellow}Ad-Hoc Timers (independent of any loaded adventure):${colors.reset}
  /timer add <name> <segments> [description]  Create a timer
  /timer tick <name> [amount]                  Tick a timer (default +1)
  /timer shelve <name>                         Shelve it (keeps progress; three run at once)
  /timer activate <name>                       Bring a shelved timer back
  /timer remove <name>                         Remove a timer
  /timer list                                  Show active ad-hoc timers

${colors.yellow}GM Management:${colors.reset}
  /gm request                 Request GM
  /gm approve <id|name>       Approve GM request (GM only)
  /gm reject <id|name>        Reject GM request (GM only)
  /gm status                  Show GM and pending
  /gm list                    List clients

${colors.yellow}Modules:${colors.reset}
  /modules list               List modules
  /modules push <moduleId>    Push module
  /modules cleanup <moduleId> Cleanup module
  /soundsearch <query>        Search Freesound for sounds (admin, preview only)

${colors.yellow}Region:${colors.reset}
  /region [name]              Set or show default region

${colors.yellow}You:${colors.reset}
  /whoami                      Show your identity card
  /stats                       Show session stats
  /theme [name]                Show/switch color theme (${Object.keys(THEMES).join(', ')})

${colors.yellow}Extras:${colors.reset}
  /time                        Real time + in-world Reckoning date
  /fortune                     A short fortune
  /ascii <text>                Render text as ASCII art
  /matrix                      ...you'll see
  /party                       🎉
  /who                         Request presence update
  /banner [reload|fetch]       Show a random banner; reload from cache, fetch new
  /clear                       Clear the screen (curses: the log)
  /debug [on|off]              Show server events this client has no view for
  /help                        This help
  /quit / exit                 Quit
${S.TUI_MODE
    ? `${colors.dim}Keys: Tab completes · ↑/↓ history · PgUp/PgDn, Shift+↑/↓, Home/End scroll · Esc clears the line · Ctrl+L clears the log · F1 help · Ctrl+C quits${colors.reset}`
    : `${colors.dim}(Launch with "node terminal-client.js --curses" for a full-screen curses UI. Tab completes commands here too.)${colors.reset}`}
${ADMIN_MODE ? `
${colors.yellow}Admin (API Key Active):${colors.reset}
  /admin players              List clients
  /admin kick <name|id> [reason]
  /admin ban <name|id> [reason]
  /admin unban <clientId>
` : ''}
${colors.dim}(Some commands aren't listed here. Curiosity is rewarded.)${colors.reset}
`);
    promptAgain(true);
}

function printAdventureHelp() {
    clearLine();
    console.log(`
${colors.magenta}📖 Adventure Commands${colors.reset}
  /adventure status            Show current adventure state
  /adventure load <moduleId>   Load an adventure module by its ID (from /modules list)
  /adventure scene [actIndex] [sceneIndex]  Advance to a specific scene (omit both to advance sequentially)
  /adventure encounter start <ref>   Start an encounter in the current scene (ref = index or name/creatureId)
  /adventure encounter resolve <outcome>  Resolve active encounter (clean|partial|miss)
  /adventure timer <name> [amount]  Tick a timer by name (amount defaults to +1)
  /adventure log <text>        Append a narrative beat to the adventure log
  /adventure reference          Show reference data (bestiary, NPCs, locations, factions)
  /adventure knowledge          Show this adventure's knowledge/secret state (player-safe view)
  /adventure reveal <id>        Mark a knowledge entry revealed, safe to share (GM only)
  /adventure hide <id>          Mark a knowledge entry secret again (GM only)
${colors.dim}All adventure commands require a connection and GM role (or admin).${colors.reset}
`);
    promptAgain(true);
}

module.exports = { clearLine, printAdhocTimers, printAdventureHelp, printAdventureKnowledge, printAdventureReference, printAdventureState, printChatMessage, printClientList, printCrownSpread, printDeckDraw, printGMStatus, printHelp, printRollResult, printSystemMessage, promptAgain };
