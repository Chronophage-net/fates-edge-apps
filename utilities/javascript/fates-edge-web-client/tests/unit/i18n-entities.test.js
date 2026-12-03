import { describe, it, assertEqual } from '../runner.js';
import fs from 'node:fs';

// Catalogue strings are applied with textContent, so an HTML entity such as
// "&amp;" shows on screen literally ("Toll &amp; Veil"). Write the character.
describe('i18n: catalogues hold plain text, not HTML entities', () => {
    for (const loc of fs.readdirSync(new URL('../../locales/', import.meta.url)).filter(f => f.endsWith('.json'))) {
        it(`${loc} has no &amp; &lt; &gt; &quot; &#39; &nbsp;`, () => {
            const cat = JSON.parse(fs.readFileSync(new URL(`../../locales/${loc}`, import.meta.url), 'utf8'));
            const bad = [];
            const walk = (o, path) => {
                for (const [k, v] of Object.entries(o)) {
                    if (v && typeof v === 'object') walk(v, `${path}${k}.`);
                    else if (typeof v === 'string' && /&(amp|lt|gt|quot|#39|nbsp);/.test(v)) bad.push(`${path}${k}`);
                }
            };
            walk(cat, '');
            assertEqual(bad.join(', '), '');
        });
    }
});
