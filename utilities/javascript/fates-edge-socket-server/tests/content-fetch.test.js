const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { fetchContent, contentFetchEnabled } = require('../server/content-fetch.js');

const SITE = {
    '/data/regions/manifest.json': ['acasia', 'the_wilds', '../escape', 'bad:name'],
    '/data/regions/acasia.json': { id: 'acasia', title: 'Acasia' },
    '/data/regions/the_wilds.json': { id: 'the_wilds', title: 'The Wilds' },
    '/data/adventures/manifest.json': ['lantern_at_dusk'],
    '/data/adventures/lantern_at_dusk.json': { id: 'lantern_at_dusk', title: 'The Lantern at Dusk' },
};

function fakeFetch(requests) {
    return async url => {
        const route = new URL(url).pathname;
        requests.push(route);
        if (!(route in SITE)) return { ok: false, status: 404, json: async () => ({}) };
        return { ok: true, status: 200, json: async () => SITE[route] };
    };
}

const quiet = { log() {}, warn() {} };

describe('content-fetch: filling data/ from the website', () => {
    test('downloads listed files, skips unsafe names, writes no manifest', async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fe-content-'));
        try {
            const requests = [];
            const s = await fetchContent({ dataDir: dir, base: 'https://example.test/', fetchImpl: fakeFetch(requests), log: quiet });
            assert.equal(s.fetched, 3);
            assert.deepEqual(s.errors, []);
            assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'regions', 'acasia.json'), 'utf8')).title, 'Acasia');
            assert.deepEqual(fs.readdirSync(path.join(dir, 'regions')).sort(), ['acasia.json', 'the_wilds.json']);
            assert.ok(!requests.some(r => r.includes('escape') || r.includes('bad:name')));
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    test('never overwrites a file already on disk', async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fe-content-'));
        try {
            fs.mkdirSync(path.join(dir, 'regions'), { recursive: true });
            fs.writeFileSync(path.join(dir, 'regions', 'acasia.json'), '{"title":"Our Acasia"}');
            const requests = [];
            const s = await fetchContent({ dataDir: dir, base: 'https://example.test', fetchImpl: fakeFetch(requests), log: quiet });
            assert.equal(s.present, 1);
            assert.ok(!requests.includes('/data/regions/acasia.json'));
            assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'regions', 'acasia.json'), 'utf8')).title, 'Our Acasia');
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    test('an unreachable site is reported, not thrown', async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fe-content-'));
        try {
            const s = await fetchContent({ dataDir: dir, fetchImpl: async () => { throw new Error('offline'); }, log: quiet });
            assert.equal(s.fetched, 0);
            assert.equal(s.errors.length, 2);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    test('FATES_EDGE_CONTENT_FETCH=0 turns it off', () => {
        assert.equal(contentFetchEnabled({ FATES_EDGE_CONTENT_FETCH: '0' }), false);
        assert.equal(contentFetchEnabled({}), true);
    });
});
