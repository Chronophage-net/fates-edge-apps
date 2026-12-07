/**
 * Fetch published game content from the website into data/.
 *
 * This repo ships only the core set (the SRD, the quickstart and the starter
 * adventure). The full published library -- every region deck and adventure
 * module -- lives on fates-edge.com, built from the fates-edge-docs content
 * repo. The server reads two content folders, data/regions (Deck of
 * Consequences draws) and data/adventures (adventure modules), so on start
 * those are filled in from the site.
 *
 * No local manifest is written: the server lists these folders directly, and
 * would take a manifest.json in data/adventures for a module.
 *
 * Only missing files are downloaded: a file already in data/ is never
 * overwritten, so a self-hosted table can keep its own edits or its own
 * content. Failure is never fatal -- without the files, region draws fall
 * back to placeholder cards and the module list shows what is on disk.
 *
 *   FATES_EDGE_CONTENT_URL    site to fetch from (default https://fates-edge.com)
 *   FATES_EDGE_CONTENT_FETCH  set to 0 to turn this off (offline or private tables)
 *
 * Run by hand: node server/content-fetch.js [data-dir]
 */

const fs = require('fs');
const path = require('path');

const DEFAULT_BASE = 'https://fates-edge.com';
const CATEGORIES = ['regions', 'adventures'];
const SAFE_STEM = /^[A-Za-z0-9_-]+$/;

async function getJson(fetchImpl, url, timeoutMs) {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return res.json();
}

/**
 * @returns {Promise<{fetched: number, present: number, errors: string[]}>}
 */
async function fetchContent({
    dataDir = path.resolve(process.cwd(), 'data'),
    base = process.env.FATES_EDGE_CONTENT_URL || DEFAULT_BASE,
    categories = CATEGORIES,
    fetchImpl = globalThis.fetch,
    timeoutMs = 15000,
    log = console,
} = {}) {
    const summary = { fetched: 0, present: 0, errors: [] };
    const root = base.replace(/\/+$/, '');
    for (const cat of categories) {
        const dir = path.join(dataDir, cat);
        let stems;
        try {
            const manifest = await getJson(fetchImpl, `${root}/data/${cat}/manifest.json`, timeoutMs);
            stems = Array.isArray(manifest) ? manifest : manifest?.data;
            if (!Array.isArray(stems)) throw new Error(`${cat}/manifest.json is not a list`);
        } catch (e) {
            summary.errors.push(`${cat}: ${e.message}`);
            continue;
        }
        fs.mkdirSync(dir, { recursive: true });
        for (const stem of stems) {
            if (typeof stem !== 'string' || !SAFE_STEM.test(stem)) continue;
            const file = path.join(dir, `${stem}.json`);
            if (fs.existsSync(file)) {
                summary.present++;
                continue;
            }
            try {
                const body = await getJson(fetchImpl, `${root}/data/${cat}/${stem}.json`, timeoutMs);
                const tmp = `${file}.part`;
                fs.writeFileSync(tmp, JSON.stringify(body, null, 2) + '\n');
                fs.renameSync(tmp, file);
                summary.fetched++;
            } catch (e) {
                summary.errors.push(`${cat}/${stem}: ${e.message}`);
            }
        }
    }
    if (summary.fetched || summary.errors.length) {
        log.log(`[content] ${summary.fetched} file(s) fetched from ${root}, ${summary.present} already present`);
    }
    for (const err of summary.errors) log.warn(`[content] ${err}`);
    return summary;
}

function contentFetchEnabled(env = process.env) {
    return env.FATES_EDGE_CONTENT_FETCH !== '0';
}

module.exports = { fetchContent, contentFetchEnabled, CATEGORIES, DEFAULT_BASE };

if (require.main === module) {
    fetchContent({ dataDir: process.argv[2] ? path.resolve(process.argv[2]) : undefined })
        .then(s => { process.exitCode = s.errors.length ? 1 : 0; });
}
