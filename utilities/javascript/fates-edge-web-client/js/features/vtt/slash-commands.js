/**
 * VTT chat slash commands, shared by Local and Connected mode.
 *
 * Connected mode used to keep its own copy, which had lost every command but
 * /roll ("… other slash commands unchanged" was all that was left), so /help,
 * /timer, /status and the rest answered "Unknown command" whenever a server
 * was connected. One implementation now serves both.
 *
 * The parsing is pure; runSlash() does the work through a small context the
 * mode supplies (how to send a message, who is at the table, whether this
 * client is the GM), so it stays testable without a DOM.
 */
import { POSITIONS } from '@core/dice.js';
import { normalizeTimer, tickAmount, applyTick, TIMER_KINDS } from '../timers/rules.js';

const POSITION_ALIASES = { dom: 'dominant', con: 'controlled', ctl: 'controlled', des: 'desperate', desp: 'desperate' };

/** 'dominant' | 'controlled' | 'desperate', or null if the word isn't a Position. */
export function parsePosition(word = '') {
    const w = String(word).toLowerCase();
    if (POSITIONS.includes(w)) return w;
    if (POSITION_ALIASES[w]) return POSITION_ALIASES[w];
    return POSITIONS.find(p => w.length >= 3 && p.startsWith(w)) || null;
}

const int = (v, fallback) => {
    const n = Number.parseInt(v, 10);
    return Number.isFinite(n) ? n : fallback;
};

/**
 * /roll attr skill dv [position] [boons] [note…]
 * Position and Boons are optional; anything after them is the note.
 */
export function parseRollArgs(args = []) {
    const [a, s, d, ...rest] = args;
    if (a === undefined) return { error: 'usage' };
    const attr = int(a, NaN), skill = int(s ?? 0, NaN), dv = int(d ?? 3, NaN);
    if (![attr, skill, dv].every(Number.isFinite)) return { error: 'usage' };
    let i = 0;
    const pos = parsePosition(rest[0]);
    if (pos) i++;
    let boons = 0;
    if (rest[i] !== undefined && /^\d+$/.test(rest[i])) { boons = int(rest[i], 0); i++; }
    return {
        attr: Math.max(0, Math.min(10, attr)),
        skill: Math.max(0, Math.min(10, skill)),
        dv: Math.max(1, Math.min(10, dv)),
        pos: pos || 'controlled',
        boons: Math.max(0, Math.min(5, boons)),
        note: rest.slice(i).join(' '),
    };
}

/** The chat line for a roll, as both modes post it. */
export function rollLine(result, { attr, skill, dv, pos, note = '', range = '' } = {}) {
    let msg = `[${result.outcome}] ${attr}+${skill} vs DV${dv} (${pos})`;
    if (range) msg += ` @ ${range} range`;
    msg += ` → ${result.dice.join(' ')} | S:${result.successes} SB:${result.storyBeats}`;
    if (result.reRolls > 0 && Array.isArray(result.reRolledDice) && result.reRolledDice.length) {
        msg += ` | Re-rolls: ${result.reRolledDice.map(r => `${r.old}→${r.new}`).join(', ')}`;
    }
    if (result.critical) msg += ` | 💥 CRIT (${result.tens}×10)`;
    if (result.resultText) msg += ` — ${result.resultText}`;
    if (note) msg += ` — ${note}`;
    return msg;
}

/** rollData for the chat message. rollId lets GM Tools bank its Story Beats once. */
export function rollDataFor(result, extra = {}) {
    return {
        outcome: result.outcome,
        outcomeClass: result.outcomeClass,
        resultText: result.resultText,
        dice: result.dice,
        successes: result.successes,
        storyBeats: result.storyBeats,
        reRolls: result.reRolls,
        reRolledDice: result.reRolledDice,
        tens: result.tens,
        critical: result.critical,
        ...extra,
    };
}

/** A timer by id, exact name, the start of its name, or any part of it (case-insensitive). Running timers first. */
export function findTimer(timers = [], query = '') {
    const q = String(query).trim().toLowerCase();
    if (!q) return null;
    const list = [...timers].sort((a, b) => (b.active !== false) - (a.active !== false));
    return list.find(t => String(t.id) === query)
        || list.find(t => String(t.name || '').toLowerCase() === q)
        || list.find(t => String(t.name || '').toLowerCase().startsWith(q))
        || list.find(t => String(t.name || '').toLowerCase().includes(q))
        || null;
}

/**
 * /timer Name of timer [segments] [kind]   e.g. "/timer The bridge gives way 6 threat"
 * Segments and kind are read from the end, so the name can contain spaces.
 */
export function parseTimerArgs(args = []) {
    const words = [...args];
    let kind = 'clock';
    if (words.length && TIMER_KINDS[words.at(-1)?.toLowerCase()]) kind = words.pop().toLowerCase();
    let segments = 4;
    if (words.length && /^\d+$/.test(words.at(-1))) segments = int(words.pop(), 4);
    const name = words.join(' ').trim();
    if (!name) return { error: 'usage' };
    return { name: name.slice(0, 80), segments: Math.max(2, Math.min(12, segments)), kind };
}

/**
 * /tick Name [clean|partial|sb|back|+N|-N]   (default +1)
 * Returns { query, amount }.
 */
export function parseTickArgs(args = []) {
    const words = [...args];
    let amount = 1;
    const last = words.at(-1)?.toLowerCase();
    if (last && /^[+-]?\d+$/.test(last)) { amount = int(last, 1); words.pop(); }
    else if (last && ['clean', 'partial', 'sb', 'back'].includes(last)) { amount = tickAmount(last); words.pop(); }
    return { query: words.join(' '), amount };
}

/** A character (or "gm") to whisper to, by name or the start of it. */
export function findRecipient(roster = [], word = '') {
    const w = String(word).toLowerCase();
    if (!w) return null;
    if (w === 'gm') return { value: 'gm', label: 'GM' };
    const c = roster.find(x => String(x.name || '').toLowerCase() === w)
        || roster.find(x => String(x.name || '').toLowerCase().startsWith(w))
        || roster.find(x => String(x.name || '').toLowerCase().split(/\s+/)[0] === w);
    return c ? { value: c.id || String(c.name).toLowerCase().replace(/\s+/g, '-'), label: c.name } : null;
}

export const HELP_LINES = [
    '📖 Commands:',
    '/roll attr skill dv [position] [boons] [note] — a roll (also /r). Position: dominant, controlled, desperate.',
    '/me text — describe what your character does',
    '/w name text — whisper to a character, or "/w gm …"',
    '/ooc text — out of character',
    '/timer name [segments] [kind] — a new timer (GM). Kind: progress, threat, contest, clock.',
    '/tick name [clean|partial|sb|back|+N] — tick a timer (GM)',
    '/status — the party\'s Harm, Fatigue and Boons',
    '/clear — clear the chat on this screen',
    '/help — this list',
];

/**
 * Run a slash command.
 * ctx: {
 *   sender, roster: () => chars, isGM: boolean, modeLabel: string,
 *   send(text, sender, recipient = 'all', metadata = {}),
 *   roll(args) -> result | null      (rolls, posts and records; the mode owns that),
 *   getTimers() -> timers, saveTimers(timers), clearChat(), toast(text, type),
 *   note(text)                        (a System line on this screen only),
 *   t(key, fallback, params)          (i18n)
 * }
 * Returns true if the command was known.
 */
export function runSlash(text, ctx) {
    const say = ctx.t || ((k, f, p) => (p ? f.replace(/\{\{(\w+)\}\}/g, (_, x) => p[x] ?? '') : f));
    const [rawCmd = '', ...args] = String(text).slice(1).trim().split(/\s+/).filter(Boolean);
    const cmd = rawCmd.toLowerCase();
    const sender = ctx.sender;
    const gmOnly = () => {
        if (ctx.isGM) return true;
        ctx.toast(say('gmOnly', 'Only the GM can do that.'), 'error');
        return false;
    };

    switch (cmd) {
        case 'r':
        case 'roll': {
            const parsed = parseRollArgs(args);
            if (parsed.error) { ctx.toast(say('rollUsage', 'Try /roll 3 2 3 controlled — attribute, skill, DV, then Position.'), 'error'); return true; }
            ctx.roll(parsed);
            return true;
        }
        case 'me':
        case 'emote': {
            const body = args.join(' ');
            if (body) ctx.send(`✦ ${sender} ${body}`, sender, 'all', { emote: true });
            return true;
        }
        case 'w':
        case 'whisper':
        case 'msg': {
            const to = findRecipient(ctx.roster(), args[0]);
            const body = args.slice(1).join(' ');
            if (!to || !body) { ctx.toast(say('whisperUsage', 'Try /w name message, or /w gm message.'), 'error'); return true; }
            ctx.send(body, sender, to.value);
            return true;
        }
        case 'ooc': {
            const body = args.join(' ');
            if (body) ctx.send(body, 'OOC', 'all');
            return true;
        }
        case 'timer': {
            if (!gmOnly()) return true;
            const parsed = parseTimerArgs(args);
            if (parsed.error) { ctx.toast(say('timerUsage', 'Try /timer The bridge gives way 6 threat.'), 'error'); return true; }
            const timer = normalizeTimer({ id: `timer_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, ...parsed, current: 0, active: true, createdAt: new Date().toISOString() });
            ctx.saveTimers([...(ctx.getTimers() || []), timer]);
            ctx.send(say('timerCreated', '⏱ New timer: {{value0}} [{{value1}}]', { value0: timer.name, value1: timer.segments }), 'System', 'all');
            return true;
        }
        case 'tick': {
            if (!gmOnly()) return true;
            const { query, amount } = parseTickArgs(args);
            const timers = ctx.getTimers() || [];
            const timer = findTimer(timers, query);
            if (!timer) { ctx.toast(say('noTimer', 'No timer called “{{value0}}”.', { value0: query }), 'error'); return true; }
            const { justFilled } = applyTick(timer, amount);
            ctx.saveTimers(timers);
            ctx.send(justFilled
                ? say('timerFilled', '⏱ {{value0}} has filled! {{value1}}', { value0: timer.name, value1: timer.consequence || '' }).trim()
                : say('timerTicked', '⏱ {{value0}}: {{value1}}/{{value2}}', { value0: timer.name, value1: timer.current, value2: timer.segments }), 'System', 'all');
            return true;
        }
        case 'status': {
            const chars = ctx.roster();
            const line = chars.length
                ? chars.map(c => `${c.name}: ❤️${c.harm || 0} ⚡${c.fatigue || 0} 🎲${c.boons || 0}`).join(' | ')
                : say('noCharacters', 'No characters at the table.');
            ctx.send(`📊 ${line}${ctx.modeLabel ? ` | ${ctx.modeLabel}` : ''}`, 'System', 'all');
            return true;
        }
        case 'clear': {
            ctx.clearChat();
            ctx.toast(say('chatCleared', 'Chat cleared.'), 'success');
            return true;
        }
        case 'help':
        case '?': {
            // Shown on this screen only: no need to post the command list to the whole room.
            (ctx.note || (x => ctx.send(x, 'System', 'all')))([...HELP_LINES, ctx.modeLabel || ''].filter(Boolean).join('\n'));
            return true;
        }
        default:
            ctx.toast(say('unknown', 'Unknown command “/{{value0}}”. Try /help.', { value0: cmd }), 'error');
            return false;
    }
}
