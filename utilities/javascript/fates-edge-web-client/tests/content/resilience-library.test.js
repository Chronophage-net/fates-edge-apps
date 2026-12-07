// Moved from tests/unit/resilience-rename.test.js: checks the published library, so it runs only
// where the full content is present (see tests/runner.js).
import { parseBestiary } from '../../js/features/encounters/bestiary-schema.js';
import { describe, it, assertEqual, assertTrue } from '../runner.js';
import { resilienceOf } from '../../js/features/encounters/bestiary.js';

describe('Resilience rename: shipped data', () => {
    const loadBestiary = async () => {
        const { readFileSync } = await import('node:fs');
        const { fileURLToPath } = await import('node:url');
        const path = await import('node:path');
        const here = path.dirname(fileURLToPath(import.meta.url));
        return JSON.parse(readFileSync(path.resolve(here, '..', '..', 'data', 'bestiary.json'), 'utf8'));
    };

    it('every adversary has a wound pool or a puzzle resolution, without the old key', async () => {
        const raw = await loadBestiary();
        const entries = parseBestiary(raw);
        assertTrue(entries.length > 200, `expected the full bestiary, got ${entries.length}`);
        const missing = entries.filter(e => !resilienceOf(e));
        const stale = entries.filter(e => e.harm_levels !== undefined);
        assertEqual(missing.length, 0, `${missing.length} entries have no resilience`);
        assertEqual(stale.length, 0, `${stale.length} entries still carry harm_levels`);
    });

    it('resilience values stay on the vocabulary the books use', async () => {
        const raw = await loadBestiary();
        const entries = parseBestiary(raw);
        const odd = entries.filter(e => !/^(3 \(standard\)|8 \(advanced\)|8 per phase|None \(puzzle\))/.test(String(resilienceOf(e))));
        assertEqual(odd.length, 0,
            `unexpected resilience vocabulary in ${odd.length} entries, e.g. ${odd.slice(0, 3).map(e => resilienceOf(e)).join(' | ')}`);
    });
});
