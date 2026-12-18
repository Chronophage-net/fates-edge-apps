// Every document on the Docs shelf carries a description. Runs only against
// the full library (see tests/runner.js), after the build has regenerated
// data/docs/manifest.json from it. Add new descriptions to
// js/tools/doc-descriptions.js.
import { readFileSync } from 'node:fs';
import { describe, it, assertDeepEqual } from '../runner.js';

describe('Docs library: shelf descriptions', () => {
    it('gives every document in the manifest a description', () => {
        const { documents } = JSON.parse(readFileSync(new URL('../../data/docs/manifest.json', import.meta.url), 'utf8'));
        const missing = documents
            .filter(doc => typeof doc.description !== 'string' || !doc.description.trim())
            .map(doc => `${doc.path}${doc.file}`);
        assertDeepEqual(missing, [], `No description: ${missing.join(', ')}`);
    });
});
