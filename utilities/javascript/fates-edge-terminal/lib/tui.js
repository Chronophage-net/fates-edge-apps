/**
 * Pieces of the curses UI that don't need a screen: input history, tab
 * completion, timer bars, sidebar text and making ANSI art safe for a
 * scrolling pane. terminal-client.js wires them to blessed.
 */
'use strict';

/** Up/Down input history, shell-style: consecutive duplicates collapse, the draft is kept. */
class InputHistory {
    constructor(max = 200) { this.max = max; this.items = []; this.index = 0; this.draft = ''; }
    push(line) {
        const s = String(line || '');
        if (!s.trim()) return;
        if (this.items[this.items.length - 1] !== s) this.items.push(s);
        if (this.items.length > this.max) this.items.shift();
        this.index = this.items.length;
        this.draft = '';
    }
    /** Older entry; `current` is what is in the box now (kept as the draft). */
    prev(current = '') {
        if (!this.items.length) return current;
        if (this.index === this.items.length) this.draft = current;
        this.index = Math.max(0, this.index - 1);
        return this.items[this.index];
    }
    next() {
        if (this.index >= this.items.length) return this.draft;
        this.index++;
        return this.index === this.items.length ? this.draft : this.items[this.index];
    }
}

const commonPrefix = (words) => words.reduce((p, w) => { let i = 0; while (i < p.length && i < w.length && p[i] === w[i]) i++; return p.slice(0, i); }, words[0] || '');

/**
 * Tab completion for "/command sub" lines.
 * tree: { command: [subcommands] }. Returns { line, options }: the completed
 * line (unchanged if nothing fits) and the candidates when it's ambiguous.
 */
function complete(line, tree, names = []) {
    const s = String(line || '');
    if (!s.startsWith('/')) {
        // A bare word: complete a name at the table (for chatting at someone).
        const m = s.match(/(\S*)$/);
        const word = m ? m[1] : '';
        if (!word) return { line: s, options: [] };
        const hits = names.filter(n => n.toLowerCase().startsWith(word.toLowerCase()));
        if (hits.length === 1) return { line: s.slice(0, s.length - word.length) + hits[0] + ' ', options: [] };
        return { line: s, options: hits };
    }
    const parts = s.slice(1).split(' ');
    if (parts.length === 1) {
        const hits = Object.keys(tree).filter(c => c.startsWith(parts[0].toLowerCase())).sort();
        if (hits.length === 1) return { line: `/${hits[0]} `, options: [] };
        const prefix = commonPrefix(hits);
        return { line: prefix.length > parts[0].length ? `/${prefix}` : s, options: hits.length > 1 ? hits : [] };
    }
    const subs = tree[parts[0].toLowerCase()];
    const last = parts[parts.length - 1];
    let pool = [];
    const cmd = parts[0].toLowerCase();
    if (parts.length === 2 && Array.isArray(subs) && subs.length) pool = subs;
    else if (['w', 'whisper', 'msg'].includes(cmd) && parts.length === 2) pool = names;
    else if (['gm', 'admin'].includes(cmd) && parts.length === 3) pool = names; // /gm approve <name>
    const hits = pool.filter(x => x.toLowerCase().startsWith(last.toLowerCase()));
    if (hits.length === 1) return { line: s.slice(0, s.length - last.length) + hits[0] + ' ', options: [] };
    const prefix = commonPrefix(hits);
    if (prefix.length > last.length) return { line: s.slice(0, s.length - last.length) + prefix, options: hits };
    return { line: s, options: hits.length > 1 ? hits : [] };
}

/** "▰▰▱▱" for a timer, at most `width` cells (segments squeezed if wider). */
function bar(current, segments, width = 12) {
    const seg = Math.max(1, Number(segments) || 1);
    const cur = Math.max(0, Math.min(seg, Number(current) || 0));
    const cells = Math.min(seg, width);
    const filled = Math.round((cur / seg) * cells);
    return '▰'.repeat(filled) + '▱'.repeat(cells - filled);
}

/** Escape text for a blessed box with tags on, so a name like "{bold}" can't restyle the sidebar. */
function esc(s) { return String(s ?? '').replace(/[{}]/g, ch => (ch === '{' ? '{open}' : '{close}')); }

/** Cut to width with an ellipsis (characters, not cells: good enough for a sidebar). */
function clip(s, width) { const t = String(s ?? ''); return t.length > width ? t.slice(0, Math.max(1, width - 1)) + '…' : t; }

/**
 * Sidebar content (blessed tags). state: { version, connected, serverUrl,
 * roomCode, name, role, gmName, region, deck, clients:[{name,role,self}],
 * scene, encounter, timers:[timerView], rolls, crits, admin, scrolledBack, debug }
 */
function sidebarContent(st, width = 28) {
    const w = Math.max(10, width);
    const L = [];
    L.push(`{yellow-fg}{bold}Edge CLI v${esc(st.version)}{/bold}{/yellow-fg}`);
    L.push(st.connected ? '{green-fg}● Connected{/green-fg}' : '{red-fg}○ Disconnected{/red-fg}');
    if (st.connected) {
        L.push(`Room   ${esc(clip(st.roomCode, w - 7))}`);
        L.push(`You    ${esc(clip(st.name, w - 7))}`);
        L.push(`Role   ${st.role === 'gm' ? '{yellow-fg}👑 GM{/yellow-fg}' : esc(st.role)}`);
        L.push(`Region ${esc(clip(st.region, w - 7))}`);
        L.push(`Deck   ${Number(st.deck) || 0} cards`);
        L.push('');
        L.push(`{cyan-fg}{bold}At the table (${st.clients.length}){/bold}{/cyan-fg}`);
        for (const c of st.clients.slice(0, 12)) {
            const crown = c.role === 'gm' ? '👑 ' : c.role === 'co-gm' ? '⚜ ' : c.role === 'spectator' ? '👁 ' : '  ';
            L.push(`${crown}${esc(clip(c.name, w - 6))}${c.self ? ' {gray-fg}(you){/gray-fg}' : ''}`);
        }
        if (st.clients.length > 12) L.push(`{gray-fg}  … ${st.clients.length - 12} more{/gray-fg}`);
    } else {
        L.push('');
        L.push('{gray-fg}/connect [url] [room]{/gray-fg}');
    }
    if (st.scene || st.encounter) {
        L.push('');
        L.push('{magenta-fg}{bold}Scene{/bold}{/magenta-fg}');
        if (st.scene) L.push(esc(clip(st.scene, w)));
        if (st.encounter) L.push(`⚔ ${esc(clip(st.encounter, w - 2))}`);
    }
    const timers = (st.timers || []).filter(Boolean);
    if (timers.length) {
        const running = timers.filter(t => !t.shelved);
        const shelved = timers.filter(t => t.shelved);
        L.push('');
        L.push(`{cyan-fg}{bold}Timers{/bold}{/cyan-fg}`);
        for (const t of running) {
            const colour = t.full ? 'red' : t.kind === 'progress' ? 'green' : 'yellow';
            L.push(esc(clip(t.name, w)));
            L.push(` {${colour}-fg}${bar(t.current, t.segments, w - 8)}{/${colour}-fg} ${t.current}/${t.segments}${t.full ? ' 🔔' : ''}`);
        }
        if (shelved.length) L.push(`{gray-fg}⏸ ${esc(clip(shelved.map(t => t.name).join(', '), w - 2))}{/gray-fg}`);
    }
    L.push('');
    L.push(`{gray-fg}Rolls ${Number(st.rolls) || 0}${st.admin ? ' · admin' : ''}${st.debug ? ' · debug' : ''}{/gray-fg}`);
    if (st.scrolledBack) L.push('{yellow-fg}↓ new below · End{/yellow-fg}');
    L.push('{gray-fg}Tab complete · ↑↓ history{/gray-fg}');
    L.push('{gray-fg}PgUp/PgDn scroll · F1 help{/gray-fg}');
    L.push('{gray-fg}Ctrl+L clear · Ctrl+C quit{/gray-fg}');
    return L.join('\n');
}

/**
 * ANSI art drawn for a full-screen terminal moves the cursor about, which a
 * scrolling pane can't follow. Keep colour (SGR), turn "cursor forward"
 * into spaces, drop every other control sequence and the SAUCE record, and
 * clip each line to `width`.
 */
function ansiForPane(text, width = 200) {
    let s = String(text || '');
    const sauce = s.indexOf('\x1a');
    if (sauce >= 0) s = s.slice(0, sauce);
    s = s.replace(/\r\n?/g, '\n')
        .replace(/\x1b\[(\d*)C/g, (_, n) => ' '.repeat(Math.min(200, Number(n) || 1)))
        .replace(/\x1b\[[0-9;?]*[A-Za-ln-z]/g, '')   // CSI other than SGR ('m')
        .replace(/\x1b[^[]/g, '');
    return s.split('\n').map(line => clipAnsi(line, width)).join('\n');
}

/** Clip a line to `width` visible characters, keeping its colour codes. */
function clipAnsi(line, width) {
    let out = '', visible = 0;
    for (let i = 0; i < line.length; i++) {
        if (line[i] === '\x1b') {
            const m = line.slice(i).match(/^\x1b\[[0-9;]*m/);
            if (m) { out += m[0]; i += m[0].length - 1; continue; }
        }
        if (visible >= width) continue;
        out += line[i];
        visible++;
    }
    return out + (out.includes('\x1b[') ? '\x1b[0m' : '');
}

module.exports = { InputHistory, complete, bar, esc, clip, sidebarContent, ansiForPane };
