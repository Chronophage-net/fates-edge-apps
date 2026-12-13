/**
 * Talent Loader
 *
 * Loads the built-in talent catalog from /data/talents-manifest.json + /data/talents/*.json
 * (the same manifest + individual-file convention already used by data/factions and
 * data/regions) and merges it into state.talents — the same global catalog array the
 * character editor's talent catalog and the talent editor modal already read from.
 *
 * This only ever ADDS talents the player hasn't already got in their catalog (matched
 * by id); it never overwrites a talent a GM/player has since customized locally, so
 * re-running this after an update to the built-in data won't clobber house rules.
 */

import { packagedEntries } from './packaged-data.js';
import { getState, saveState } from './state.js';
import { ensureTalentEffects } from './talent-effects.js';

const MANIFEST_PATH = '/data/talents-manifest.json';
const TALENTS_BASE_PATH = '/data/talents/';

let loaded = false;
let loadingPromise = null;
let talentFlavor = {};

export function getTalentFlavor(talent) {
    return talent.flavorText || Object.getOwnPropertyDescriptor(talentFlavor, talent.clonedFrom ?? talent.id)?.value || '';
}

async function fetchJSON(path) {
    try {
        const res = await fetch(path);
        if (!res.ok) return null;
        return await res.json();
    } catch (e) {
        console.warn('[TalentLoader] Failed to fetch', path, e);
        return null;
    }
}

/**
 * Load the built-in talent catalog into state.talents, once per session unless
 * `force` is passed. Safe to call repeatedly (e.g. every time the character editor
 * or talent editor opens) — it no-ops after the first successful load.
 */
export async function loadTalentCatalog(force = false) {
    if (loaded && !force) return;
    if (loadingPromise) return loadingPromise;

    loadingPromise = (async () => {
        const [manifest, flavor] = await Promise.all([
            fetchJSON(MANIFEST_PATH),
            fetchJSON('/data/talent-flavor.json'),
        ]);
        if (flavor && typeof flavor === 'object' && !Array.isArray(flavor)) {
            talentFlavor = flavor;
        }
        const slugs = packagedEntries(manifest);
        // A missing or malformed manifest is a failed load, not an empty
        // catalog. Leave `loaded` false so opening the editor again can retry.
        if (!slugs) {
            console.warn('[TalentLoader] Talent manifest is unavailable or invalid; will retry on next open.');
            return;
        }
        if (slugs.length === 0) {
            loaded = true;
            return;
        }

        const state = getState();
        if (!Array.isArray(state.talents)) state.talents = [];
        const existingIds = new Set(state.talents.map(t => t.id).filter(Boolean));

        // Fetch the per-talent files together. Fetching 50+ files serially
        // kept the character editor waiting on the entire network waterfall
        // before it could render its catalog.
        const entries = await Promise.all(slugs.map(async slug => ({
            slug,
            data: await fetchJSON(`${TALENTS_BASE_PATH}${slug}.json`),
        })));

        let added = 0;
        let failed = 0;
        for (const { slug, data } of entries) {
            if (!data || !data.id) {
                failed++;
                console.warn(`[TalentLoader] Talent file unavailable or invalid: ${slug}.json`);
                continue;
            }
            if (existingIds.has(data.id)) continue; // don't clobber local customizations
            ensureTalentEffects(data);
            state.talents.push(data);
            existingIds.add(data.id);
            added++;
        }

        if (added > 0) {
            saveState();
            console.log(`[TalentLoader] Loaded ${added} built-in talent(s) into the catalog.`);
        }
        // If one or more files failed, keep the loader retryable. Existing
        // entries are deduplicated by id, so a retry only adds recovered data.
        loaded = failed === 0;
    })();

    try {
        await loadingPromise;
    } finally {
        loadingPromise = null;
    }
}

/**
 * Filter helpers so feature modules (Cantor, Monk, character editor filter bar,
 * etc.) can key off a talent's tags/category instead of hardcoding name lists.
 * Both accept the full catalog array (e.g. state.talents) plus a bare filter value.
 */
export function talentsByTag(talents, tag) {
    if (!Array.isArray(talents) || !tag) return [];
    const t = String(tag).toLowerCase();
    return talents.filter(talent => Array.isArray(talent.tags) && talent.tags.includes(t));
}

export function talentsByCategory(talents, category) {
    if (!Array.isArray(talents) || !category) return [];
    return talents.filter(talent => talent.category === category);
}

/**
 * Every distinct tag present across a talent list, sorted — used to populate
 * tag-filter dropdowns without maintaining a separate hardcoded tag list.
 */
export function collectTalentTags(talents) {
    if (!Array.isArray(talents)) return [];
    const set = new Set();
    for (const t of talents) {
        if (Array.isArray(t.tags)) t.tags.forEach(tag => set.add(tag));
    }
    return Array.from(set).sort();
}

export default { loadTalentCatalog, talentsByTag, talentsByCategory, collectTalentTags };
