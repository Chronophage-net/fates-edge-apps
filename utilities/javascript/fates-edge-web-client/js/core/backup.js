/**
 * Backups: a filename you can tell apart, a check that a file really is a
 * Fate's Edge backup, and a summary to preview before an import replaces
 * anything. Pure functions; the Settings page does the downloading and the
 * dialog.
 */

/** What a backup holds, in the order the preview lists it. */
const SECTIONS = [
    ['characters', 'characters'],
    ['adventures', 'adventures'],
    ['encounters', 'encounters'],
    ['timers', 'timers'],
    ['npcs', 'NPCs'],
    ['wikiEntries', 'wiki entries'],
    ['archives', 'archived sessions'],
    ['diceHistory', 'dice rolls'],
    ['chatMessages', 'chat messages'],
];

const slug = text => String(text || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/** The running adventure, else the first one, else the room: what this campaign is called. */
export function campaignLabel(state = {}) {
    const adventures = Array.isArray(state.adventures) ? state.adventures : [];
    const adventure = adventures.find(a => a?.status === 'active') || adventures[0];
    return adventure?.title || state.settings?.wsRoom || '';
}

/**
 * fates-edge-the-lantern-at-dusk-2026-12-04-1530.json. It used to be the
 * date alone, so two campaigns' backups (or two from one day) looked alike.
 */
export function backupFilename(state = {}, date = new Date()) {
    const pad = n => String(n).padStart(2, '0');
    const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
    return `fates-edge-${slug(campaignLabel(state)) || 'campaign'}-${stamp}.json`;
}

/** The state as a backup file's contents, with when it was made. */
export function backupContents(state = {}, date = new Date()) {
    const { wsStatus, ...kept } = state;   // connection status is not data
    return { ...kept, exportedAt: date.toISOString() };
}

/**
 * Read a backup file's text. Throws a message a person can act on when it
 * is not JSON or not a Fate's Edge backup. Returns the data to import
 * (without the export stamp) and when it was made.
 */
export function parseBackup(text) {
    let data;
    try { data = JSON.parse(text); }
    catch { throw new Error('This file is not a backup: it could not be read as JSON.'); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('This file is not a Fate\'s Edge backup.');
    const known = ['characters', 'adventures', 'encounters', 'timers', 'campaign', 'settings', 'wikiEntries'];
    if (!known.some(key => key in data)) {
        throw new Error('This file is not a Fate\'s Edge backup. Use a file made with Export Data.');
    }
    const { exportedAt = null, version, ...rest } = data;
    return { data: rest, exportedAt };
}

/** Counts per section, the campaign's name and a few character names. */
export function summarizeBackup(data = {}) {
    const sections = SECTIONS
        .map(([key, label]) => ({ key, label, count: Array.isArray(data[key]) ? data[key].length : 0 }))
        .filter(section => section.count > 0);
    const characters = (Array.isArray(data.characters) ? data.characters : []).map(c => c?.name).filter(Boolean);
    return { label: campaignLabel(data), sections, characterNames: characters.slice(0, 6), moreCharacters: Math.max(0, characters.length - 6) };
}

/** Whether there is anything here worth keeping a copy of before it is replaced. */
export function hasContent(data = {}) {
    return SECTIONS.some(([key]) => Array.isArray(data[key]) && data[key].length > 0);
}
