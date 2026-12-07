// Moved from tests/unit/bestiary-schema.test.js: checks the published library, so it runs only
// where the full content is present (see tests/runner.js).
import { readFileSync } from 'node:fs';
import { describe, it, assertEqual, assertTrue, assertDeepEqual } from '../runner.js';
import { parseBestiary } from '../../js/features/encounters/bestiary-schema.js';

describe('Published bestiary parsing: the full library', () => {
    it('loads every shipped creature from the licensed data envelope, across TL 1–10', () => {
        const payload = JSON.parse(readFileSync(new URL('../../data/bestiary.json', import.meta.url), 'utf8'));
        const entries = parseBestiary(payload);
        // bestiary.json ships as a bare array. It briefly shipped wrapped as
        // { _license, data: [...] } -- a copyright-stamping script rewrote
        // every top-level array in the repo that way -- and parseBestiary()
        // reads either (see the next test). Assert against whichever shape
        // the file is actually in rather than hardcoding the wrapper.
        const records = Array.isArray(payload) ? payload : payload.data;
        assertEqual(entries.length, records.length);
        assertTrue(entries.length > 250);
        assertDeepEqual([...new Set(entries.map(e => e.tl))].sort((a,b) => a-b), [1,2,3,4,5,6,7,8,9,10]);
        assertEqual(entries.find(e => e.name === 'Dragon (High Wyrm)').tl, 8);
        assertTrue(entries.every(e => typeof e.name === 'string' && Array.isArray(e.sb_spends)));
    });
});
