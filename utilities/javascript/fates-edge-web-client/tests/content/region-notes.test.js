// Moved from tests/unit/decks.test.js: checks the published library, so it runs only
// where the full content is present (see tests/runner.js).
import { readFileSync, readdirSync } from 'node:fs';
import { describe, it, assert } from '../runner.js';

describe('Region data: the esoteric notes the Decks tab renders', () => {
    it('every gm_note in the shipped regions is attached to a real entry and has text', () => {
        const dir = new URL('../../data/regions/', import.meta.url);
        const files = readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'manifest.json');
        let notes = 0;
        for (const f of files) {
            const doc = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
            for (const key of ['places', 'people_and_factions', 'complications', 'rewards']) {
                for (const entry of (doc[key] || [])) {
                    if (!entry || !entry.gm_note) continue;
                    notes++;
                    assert(typeof entry.rank === 'number', `${f} ${key}: a note needs a rank to be looked up by`);
                    assert(entry.gm_note.trim().length > 40, `${f} ${key} ${entry.rank}: note is too short to be guidance`);
                    assert(!/\\\\|``|---/.test(entry.gm_note), `${f} ${key} ${entry.rank}: TeX artifacts in a note`);
                }
            }
        }
        assert(notes >= 40, `expected the full per-region pass, found ${notes} notes`);
    });
});
