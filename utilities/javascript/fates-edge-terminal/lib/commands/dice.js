/**
 * Dice: /check (Fate's Edge action rolls), /roll (any dice) and /history.
 * Each handler gets { cmd, args, argStr }; returning true means it prints
 * its own prompt (async work), otherwise the caller redraws it.
 */
const proto = require('../protocol');
const S = require('../state');
const { clearLine, printRollResult, printSystemMessage, promptAgain } = require('../output');
const { colors } = require('../config');
const { loadFatesEdgeDice, rollDice } = require('../dice');
const { sendMessage } = require('../connection');

const MAX_ROLL_HISTORY = 20;

// Fate's Edge action roll
// The web client's own rules (js/core/dice.js), posted in the
// web VTT's format with rollData, so GM Tools banks its Story Beats.
function checkCommand({ args }) {
    const parsed = proto.parseCheckArgs(args);
    if (parsed.error) { printSystemMessage('Usage: /check <attr> <skill> <dv> [dominant|controlled|desperate] [boons] [note]', colors.red); return; }
    loadFatesEdgeDice().then(dice => {
        const r = dice.performRoll(parsed.attr, parsed.skill, parsed.dv, parsed.pos, parsed.boons);
        const line = proto.rollLine(r, parsed);
        const rollId = `term_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
        if (S.connected && !sendMessage('chat-message', { text: line, sender: S.clientName, timestamp: Date.now(), rollData: proto.rollDataFor(r, rollId) })) return;
        S.sessionStats.rollsMade++;
        if (r.critical) S.sessionStats.crits++;
        const colour = r.outcomeClass === 'success' || r.outcomeClass === 'critical' ? colors.green : r.outcomeClass === 'partial' ? colors.yellow : colors.red;
        clearLine();
        console.log(`${colour}🎲 ${S.clientName} ${line}${colors.reset}`);
        if (!S.connected) console.log(`${colors.dim}  (not connected: rolled here only)${colors.reset}`);
        promptAgain(true);
    }).catch(e => printSystemMessage(`/check needs the web client's dice rules (${e.message}). Set EDGE_DICE_PATH to fates-edge-web-client/js/core/dice.js.`, colors.red));
}

function rollCommand({ args, argStr }) {
    if (!argStr) { printSystemMessage('Usage: /roll <dice> [adv|dis] [reason]'); return; }
    
    let mode = 'normal';
    const modeArgs = args.filter(a => {
        const lower = a.toLowerCase();
        if (lower === 'adv' || lower === 'advantage') { mode = 'adv'; return false; }
        if (lower === 'dis' || lower === 'disadvantage') { mode = 'dis'; return false; }
        return true;
    });
    const cleanedArgStr = modeArgs.join(' ');
    
    const match = cleanedArgStr.match(/^([^\s"]+(?:\s+[^\s"]+)*?)(?:\s+(.+))?$/);
    let diceExpr = cleanedArgStr, reason = '';
    if (match) { diceExpr = match[1]; reason = match[2] || ''; }
    
    const rollData = rollDice(diceExpr, mode);
    if (rollData.error) { printSystemMessage(rollData.error, colors.red); return; }
    
    const isD20 = rollData.count === 1 && rollData.sides === 20;
    const natRoll = isD20 ? rollData.rolls[0] : null;
    const isCrit = isD20 && natRoll === 20;
    const isFumble = isD20 && natRoll === 1;
    
    let extraText = '';
    if (mode !== 'normal') extraText += ` [${mode === 'adv' ? 'ADV' : 'DIS'}, other roll: ${rollData.alternateTotal}]`;
    if (isCrit) extraText += ' ⭐ CRITICAL!';
    if (isFumble) extraText += ' 💀 FUMBLE!';
    // Posted as chat so the web VTT, other terminals and the AI GM all see the
    // number: 'roll-dice' carried only the formula.
    const rollText = `🎲 rolled ${diceExpr}: ${rollData.total} (${rollData.rolls.join(', ')})${extraText}${reason ? ` — ${reason}` : ''}`;
    if (sendMessage('chat-message', { text: rollText, sender: S.clientName, timestamp: Date.now(), freeRoll: { formula: diceExpr, total: rollData.total, rolls: rollData.rolls, mode } })) {
        S.sessionStats.rollsMade++;
        S.sessionStats.diceTotal += rollData.total;
        if (isCrit) S.sessionStats.crits++;
        if (isFumble) S.sessionStats.fumbles++;
        S.rollHistory.push({ formula: diceExpr, total: rollData.total, crit: isCrit, fumble: isFumble, mode });
        if (S.rollHistory.length > MAX_ROLL_HISTORY) S.rollHistory.shift();
    
        let extra = '';
        if (mode !== 'normal') extra += ` [${mode === 'adv' ? 'ADV' : 'DIS'}, other roll: ${rollData.alternateTotal}]`;
        if (isCrit) extra += ` ${colors.green}${colors.bold}⭐ CRITICAL!${colors.reset}${colors.yellow}`;
        if (isFumble) extra += ` ${colors.red}💀 FUMBLE!${colors.reset}${colors.yellow}`;
        if (Math.random() < 0.02) extra += ` ${colors.magenta}✨ Fate intervenes...${colors.reset}${colors.yellow}`;
        printRollResult(S.clientName, diceExpr, rollData.total, rollData.rolls.join(', ') + extra);
    }
}
rollCommand.subcommands = ['adv', 'dis'];

function historyCommand() {
    if (!S.rollHistory.length) { printSystemMessage('No rolls yet this session.'); return; }
    clearLine();
    console.log(`${colors.yellow}🎲 Recent Rolls:${colors.reset}`);
    S.rollHistory.slice(-10).reverse().forEach(r => {
        const tag = r.crit ? ` ${colors.green}⭐ CRIT${colors.reset}` : r.fumble ? ` ${colors.red}💀 FUMBLE${colors.reset}` : '';
        const modeTag = r.mode && r.mode !== 'normal' ? ` (${r.mode})` : '';
        console.log(`  ${r.formula}${modeTag} → ${colors.bold}${r.total}${colors.reset}${tag}`);
    });
    promptAgain(true);
}

module.exports.commands = {
    check: checkCommand,
    roll: rollCommand,
    r: rollCommand,
    history: historyCommand,
};
