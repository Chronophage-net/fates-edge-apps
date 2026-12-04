/**
 * Every packaged data file, read by the loader its feature actually uses.
 *
 * The bestiary and the starter characters both stopped loading when the
 * files were wrapped in a licence envelope, because each reader had its own
 * idea of the shape. These tests run each shipped file through the real
 * reader, check that every manifest entry resolves to a readable file, and
 * then wrap every list file the way the copyright stamp did and read it again.
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { describe, it, assert, assertEqual, assertDeepEqual } from '../runner.js';
import { packagedEntries } from '../../js/core/packaged-data.js';
import { parseBestiary } from '../../js/features/encounters/bestiary-schema.js';
import { parsePregens } from '../../js/features/home/pregens.js';
import { spiritsFromBestiary, SUMMONABLE_CATEGORIES } from '../../js/features/spellcraft/summoning-rules.js';
import { loadTalentCatalog } from '../../js/core/talent-loader.js';
import { getState, clearState } from '../../js/core/state.js';

const DATA = new URL('../../data/', import.meta.url);
const read = path => JSON.parse(readFileSync(new URL(path, DATA), 'utf8'));
const has = path => existsSync(new URL(path, DATA));
const wrap = list => ({ _license: 'Copyright notice', schemaVersion: 2, data: list });

/** The wiki's own reader accepts these wrapper keys (features/wiki/index.js). */
const WIKI_KEYS = ['data', 'entries', 'items', 'wiki', 'docs'];

/** Directories read through manifest.json, with the fallback directory a slug may live in. */
const MANIFESTS = {
    patrons: [],
    terrestrial: ['factions'],
    religions: [],
    adventures: [],
    factions: [],
    regions: [],
};

describe('packaged data: the shared reader', () => {
    it('reads bare lists, licensed envelopes and named wrappers, and nothing else', () => {
        assertDeepEqual(packagedEntries([1, 2]), [1, 2]);
        assertDeepEqual(packagedEntries(wrap([1])), [1]);
        assertDeepEqual(packagedEntries({ slugs: ['a'] }, ['data', 'slugs']), ['a']);
        assertEqual(packagedEntries({ slugs: ['a'] }), null, 'only the keys asked for');
        assertEqual(packagedEntries({ _license: 'x' }), null);
        assertEqual(packagedEntries(null), null);
        assertEqual(packagedEntries('text'), null);
    });
});

describe('packaged data: each file through its feature\'s loader', () => {
    it('bestiary: Encounters and the Summoner read the same creatures', () => {
        const file = read('bestiary.json');
        const creatures = parseBestiary(file);
        assertEqual(creatures.length, packagedEntries(file).length, 'every record has a name');
        const spirits = spiritsFromBestiary(file);
        assertEqual(spirits.length, creatures.filter(c => SUMMONABLE_CATEGORIES.has(c.category)).length, 'the Summoner offers only summonable creatures');
        assert(!spirits.some(s => s.category === 'humanoid' || s.category === 'beast'), 'no bandits or wolves');
        assertEqual(spiritsFromBestiary([{ name: 'Hand-made', tl: 2 }]).length, 1, 'uncategorized pack entries are kept');
        // The Summoner read the envelope as a name → details map and listed
        // "schemaVersion" and "data" as two spirits.
        assert(!spirits.some(s => s.name === 'schemaVersion' || s.name === 'data'), 'envelope keys are not spirits');
        assert(spirits.every(s => s.id && s.name), 'every spirit has an id and a name');
        assert(spirits.some(s => s.tl >= 1 && s.tl <= 3), 'there is something a summoner can bind');
    });

    it('starter characters: Quick Start reads all of them', () => {
        const characters = parsePregens(read('pre-gens.json'));
        assert(characters.length >= 3, `${characters.length} starters`);
        assert(characters.every(c => c.id), 'stable ids, so setup run twice does not duplicate them');
    });

    it('wiki: the entries the wiki, spellcraft and crafting read', () => {
        const entries = packagedEntries(read('wiki.json'), WIKI_KEYS);
        assert(entries && entries.length > 100, 'wiki entries present');
        assert(entries.every(e => e && typeof e.title === 'string'), 'every entry has a title');
    });

    it('talents: the loader adds every talent the manifest lists', async () => {
        const realFetch = globalThis.fetch;
        globalThis.fetch = async path => {
            const file = String(path).replace(/^\/?data\//, '');
            return has(file)
                ? { ok: true, json: async () => read(file) }
                : { ok: false, status: 404, json: async () => null };
        };
        try {
            clearState();
            const before = getState().talents?.length || 0;
            await loadTalentCatalog(true);
            const slugs = packagedEntries(read('talents-manifest.json'));
            assertEqual(getState().talents.length - before, slugs.length, 'one talent per manifest entry');
        } finally {
            globalThis.fetch = realFetch;
            clearState();
        }
    });

    it('starter adventure: has the id and title the auto-loader requires', () => {
        const adventure = read('adventures/lantern_at_dusk.json');
        assert(adventure.id && adventure.title, 'id and title');
    });

    it('patron rivalries: has its pairs', () => {
        assert(Array.isArray(read('patron-rivalries.json').pairs), 'pairs list');
    });

    for (const [dir, fallbacks] of Object.entries(MANIFESTS)) {
        it(`${dir}: every manifest entry is a readable file`, () => {
            const slugs = packagedEntries(read(`${dir}/manifest.json`));
            assert(slugs && slugs.length > 0, `${dir}/manifest.json lists something`);
            const missing = [];
            for (const entry of slugs) {
                const slug = typeof entry === 'string' ? entry : entry.slug;
                const found = [dir, ...fallbacks].map(d => `${d}/${slug}.json`).find(has);
                if (!found) { missing.push(slug); continue; }
                const record = read(found);
                assert(record && typeof record === 'object', `${found} holds a record`);
            }
            assertDeepEqual(missing, [], `${dir}: listed but not shipped`);
        });
    }

    it('manifests list every file shipped beside them', () => {
        for (const dir of Object.keys(MANIFESTS)) {
            const listed = new Set(packagedEntries(read(`${dir}/manifest.json`)).map(e => typeof e === 'string' ? e : e.slug));
            const unlisted = readdirSync(new URL(`${dir}/`, DATA))
                .filter(f => f.endsWith('.json') && f !== 'manifest.json')
                .map(f => f.slice(0, -5))
                .filter(slug => !listed.has(slug));
            assertDeepEqual(unlisted, [], `${dir}: shipped but not in the manifest`);
        }
    });
});

describe('packaged data: survives being wrapped in a licence envelope', () => {
    it('every list file reads the same wrapped as bare', () => {
        const bare = read('bestiary.json').data;
        assertEqual(parseBestiary(wrap(bare)).length, parseBestiary(bare).length, 'bestiary');
        assertEqual(spiritsFromBestiary(wrap(bare)).length, spiritsFromBestiary(bare).length, 'summoner');
        const pregens = packagedEntries(read('pre-gens.json'));
        assertEqual(parsePregens(wrap(pregens)).length, parsePregens(pregens).length, 'starter characters');
        const wiki = packagedEntries(read('wiki.json'), WIKI_KEYS);
        assertEqual(packagedEntries(wrap(wiki), WIKI_KEYS).length, wiki.length, 'wiki');
        for (const dir of Object.keys(MANIFESTS)) {
            const slugs = read(`${dir}/manifest.json`);
            assertEqual(packagedEntries(wrap(slugs)).length, slugs.length, `${dir} manifest`);
        }
    });
});
