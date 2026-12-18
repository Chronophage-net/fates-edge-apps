/**
 * The shared bestiary: one list of every creature the app knows about, built
 * from whatever is loaded right now.
 *
 *   published   data/bestiary.json (empty in the app repo; the Docs site build
 *               lays the published library over it), or one file per
 *               creature under data/bestiary/
 *   adventure   the bestiary of every adventure in this campaign
 *   pack        bestiary files from installed expansion packs
 *   custom      creatures the GM built here (the NPC wizard), kept in
 *               campaign state as state.bestiary
 *   srd         the SRD templates (srd-bestiary.js), served only when no
 *               published, adventure or pack creature exists
 *
 * When two sources carry a creature of the same name, the nearer one wins:
 * custom, then adventure, then pack, then published, then SRD. A GM who
 * copies "Guard" and changes it gets their Guard everywhere.
 *
 * Every entry is tagged with `source` ({ kind, label }) and a `key` unique
 * across sources. Consumers that used to find creatures by name keep working;
 * new ones should use the key.
 *
 * This module stays light (no UI, no feature imports) so the summoner, the
 * adventure manager and the tests can load it.
 */

import { BESTIARY_CACHE_KEY, parseBestiary, normalizeBestiaryRecord } from './bestiary-schema.js';
import { SRD_BESTIARY } from './srd-bestiary.js';
import { discoverBestiary } from '../../core/discovery.js';
import { getState, saveState } from '../../core/state.js';

export const BESTIARY_CHANGED_EVENT = 'fe-bestiary-changed';
// Mirrors core/pack-manager.js. Read directly so this module does not pull in
// the pack manager's router and module-loader imports.
const PACK_STORAGE_KEY = 'fates-edge-packs';
const PUBLISHED_PATHS = ['/data/bestiary.json', '/data/bestiary/bestiary.json', './data/bestiary.json', './data/bestiary/bestiary.json'];
const INDIVIDUAL_PATH = './data/bestiary/';
const PRIORITY = { custom: 0, adventure: 1, pack: 2, published: 3, srd: 4 };

export const SOURCE_LABELS = { custom: 'Your creatures', adventure: 'Adventure', pack: 'Expansion', published: 'Published library', srd: 'SRD' };

let published = null; // null = not loaded yet; [] = loaded, nothing published

// ─── Normalising ────────────────────────────────────────────────────────────

function normalize(raw) {
    const entry = normalizeBestiaryRecord(raw);
    if (!entry) return null;
    const description = entry.description;
    if (description && typeof description === 'object') {
        entry.description = description.description || description.lore || description.text || entry.summary || '';
    }
    return entry;
}

function tag(entry, kind, label, ref = '') {
    const normalized = normalize(entry);
    if (!normalized) return null;
    const id = normalized.id || normalized.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    return { ...normalized, source: { kind, label: label || SOURCE_LABELS[kind], ...(ref ? { ref } : {}) }, key: `${kind}:${ref ? `${ref}:` : ''}${id}` };
}

// ─── Sources ────────────────────────────────────────────────────────────────

async function fetchPublished() {
    for (const path of PUBLISHED_PATHS) {
        try {
            const response = await fetch(`${path}?t=${Date.now()}`, { cache: 'no-cache' });
            if (!response.ok) continue;
            const payload = await response.json();
            // An SRD-only installation ships the file with an empty list on purpose.
            if (Array.isArray(payload?.data) && payload.data.length === 0) return [];
            const entries = parseBestiary(payload);
            if (entries.length) return entries;
        } catch { /* try the next path */ }
    }
    return null;
}

async function fetchIndividualFiles() {
    const slugs = await discoverBestiary(INDIVIDUAL_PATH);
    const out = [];
    for (const slug of slugs) {
        try {
            const response = await fetch(`${INDIVIDUAL_PATH}${slug}.json?t=${Date.now()}`, { cache: 'no-cache' });
            if (!response.ok) continue;
            const entry = normalizeBestiaryRecord(await response.json());
            if (entry) out.push({ id: slug, ...entry });
        } catch { /* skip */ }
    }
    return out;
}

/** The published library: cached for the browser session, refetched on refresh. */
export async function loadPublishedBestiary({ refresh = false } = {}) {
    if (refresh) { published = null; try { sessionStorage.removeItem(BESTIARY_CACHE_KEY); } catch { /* ignore */ } }
    if (published && !refresh) return published;
    try {
        const cached = sessionStorage.getItem(BESTIARY_CACHE_KEY);
        if (cached && !refresh) {
            const data = JSON.parse(cached);
            if (Array.isArray(data)) return (published = parseBestiary(data));
        }
    } catch { /* ignore */ }
    let entries = await fetchPublished();
    if (entries === null) entries = await fetchIndividualFiles();
    published = entries || [];
    try { sessionStorage.setItem(BESTIARY_CACHE_KEY, JSON.stringify(published)); } catch { /* ignore */ }
    return published;
}

/** Creatures from every adventure in campaign state. */
export function adventureCreatures(state = getState()) {
    return (state?.adventures || []).flatMap(adventure => (Array.isArray(adventure?.bestiary) ? adventure.bestiary : [])
        .map(creature => tag(creature, 'adventure', adventure.title || 'Adventure', adventure.id || adventure.title || 'adventure'))
        .filter(Boolean));
}

/** Creatures from active installed packs (pack.json data.bestiary). */
export function packCreatures() {
    let packs = [];
    try { packs = JSON.parse(localStorage.getItem(PACK_STORAGE_KEY) || '[]'); } catch { packs = []; }
    return (Array.isArray(packs) ? packs : []).filter(pack => pack && pack.active !== false)
        .flatMap(pack => (Array.isArray(pack.data?.bestiary) ? pack.data.bestiary : [])
            .map(creature => tag(creature, 'pack', pack.name || 'Expansion', pack.id || pack.name || 'pack'))
            .filter(Boolean));
}

/** The GM's own creatures. */
export function customCreatures(state = getState()) {
    return (Array.isArray(state?.bestiary) ? state.bestiary : []).map(creature => tag(creature, 'custom')).filter(Boolean);
}

export const srdCreatures = () => SRD_BESTIARY.map(creature => tag(JSON.parse(JSON.stringify(creature)), 'srd')).filter(Boolean);

/**
 * Merge the sources. Pure: takes lists, returns the bestiary. The SRD set is
 * included only when published, adventure and pack lists are all empty.
 */
export function mergeBestiary({ published: pub = [], adventure = [], pack = [], custom = [], srd = srdCreatures() } = {}) {
    const loaded = [...pub.map(e => e.source ? e : tag(e, 'published')).filter(Boolean), ...adventure, ...pack];
    const all = [...custom, ...loaded, ...(loaded.length ? [] : srd)];
    const byName = new Map();
    for (const entry of all) {
        const name = entry.name.trim().toLowerCase();
        const current = byName.get(name);
        if (!current || PRIORITY[entry.source.kind] < PRIORITY[current.source.kind]) byName.set(name, entry);
    }
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Whether the SRD set is standing in because nothing else is loaded. */
export const usingSrdFallback = entries => entries.length > 0 && entries.every(e => ['srd', 'custom'].includes(e.source?.kind)) && entries.some(e => e.source?.kind === 'srd');

/** The whole bestiary, from what is loaded now. */
export async function loadBestiary({ refresh = false } = {}) {
    const pub = await loadPublishedBestiary({ refresh });
    return mergeBestiary({ published: pub, adventure: adventureCreatures(), pack: packCreatures(), custom: customCreatures() });
}

export const findByKey = (entries, key) => entries.find(e => e.key === key) || entries.find(e => e.name === key) || null;

// ─── Writing the GM's creatures ─────────────────────────────────────────────

function announce(detail) {
    try { document.dispatchEvent(new CustomEvent(BESTIARY_CHANGED_EVENT, { detail })); } catch { /* no DOM in tests */ }
}

/** Add or replace a GM-authored creature (matched by id). Returns the stored record. */
export function saveCustomCreature(record) {
    const state = getState();
    if (!Array.isArray(state.bestiary)) state.bestiary = [];
    const stored = JSON.parse(JSON.stringify(record));
    delete stored.source; delete stored.key;
    const index = state.bestiary.findIndex(e => e.id === stored.id);
    if (index >= 0) state.bestiary[index] = stored; else state.bestiary.push(stored);
    saveState();
    announce({ action: index >= 0 ? 'updated' : 'added', id: stored.id });
    return stored;
}

export function deleteCustomCreature(id) {
    const state = getState();
    const before = (state.bestiary || []).length;
    state.bestiary = (state.bestiary || []).filter(e => e.id !== id);
    if (state.bestiary.length === before) return false;
    saveState();
    announce({ action: 'deleted', id });
    return true;
}
