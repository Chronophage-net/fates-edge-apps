// Some feature files write each string as L('key', 'English') or
// P('key', n, 'one', 'other') at the call site, under one key prefix per file.
// These checks keep the catalogues in step with the code: every key exists in
// every shipped catalogue, English matches the in-code fallback, and the
// placeholders a translation uses are the ones the code supplies. Add a file
// here when it adopts the pattern.
import { describe, it, assert, assertEqual } from '../runner.js';
import { readFileSync } from 'node:fs';

const FILES = {
    'about/index.js': 'about',
    'solo/index.js': 'solo',
    'home/intro.js': 'home.intro',
    'encounters/workspace.js': 'encounters.workspace',
    'encounters/builder.js': 'encounters.builder',
    'encounters/index.js': 'encounters.builder',
    'encounters/npc-rules.js': 'encounters.rules',
    'encounters/npc-wizard.js': 'encounters.wizard',
    'spellcraft/components/greater-rites.js': 'spellcraft.greater-rites',
    'spellcraft/components/rituals.js': 'spellcraft.rituals',
    'characters/talent-chains.js': 'characters.talent-chains',
    'characters/follower-row.js': 'characters.followers',
    'kon-reh/outcome-overlay.js': 'kon-reh.outcome-overlay',
};
const STR = String.raw`'((?:[^'\\]|\\.)*)'`;
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const catalog = code => JSON.parse(read(`../../locales/${code}.json`)).feature;
const placeholders = text => [...new Set(String(text).match(/\{\{\s*\w+\s*\}\}/g) || [])].sort().join(',');

function usedKeys() {
    const keys = new Map();
    for (const [file, ns] of Object.entries(FILES)) {
        const src = read(`../../js/features/${file}`);
        for (const m of src.matchAll(new RegExp(String.raw`\bL\(\s*${STR}\s*,\s*${STR}`, 'g'))) keys.set(`${ns}.${m[1]}`, m[2]);
        for (const m of src.matchAll(new RegExp(String.raw`\bP\(\s*${STR}\s*,\s*[^,]+?,\s*${STR}\s*,\s*${STR}`, 'g'))) {
            keys.set(`${ns}.${m[1]}.one`, m[2]);
            keys.set(`${ns}.${m[1]}.other`, m[3]);
        }
    }
    return keys;
}

describe('Feature translation keys', () => {
    const keys = usedKeys();

    it('finds the translated strings in every listed file', () => {
        for (const ns of new Set(Object.values(FILES))) assert([...keys.keys()].some(k => k.startsWith(`${ns}.`)), `no keys found for ${ns}`);
        assert(keys.size > 350, `only ${keys.size} keys found; has the call pattern changed?`);
    });

    it('keeps en.json identical to the English written in the code', () => {
        const en = catalog('en');
        for (const [key, english] of keys) assertEqual(en[key], english, `feature.${key}`);
    });

    it('has every key in each shipped catalogue, with matching placeholders', () => {
        for (const code of ['en-US', 'en-GB', 'es']) {
            const cat = catalog(code);
            for (const [key, english] of keys) {
                assert(typeof cat[key] === 'string' && cat[key].trim(), `${code} is missing feature.${key}`);
                assertEqual(placeholders(cat[key]), placeholders(english), `${code} placeholders for feature.${key}`);
            }
        }
    });

    it('covers the encounter labels: armor steps, roles, categories, sources, objectives and statuses', () => {
        const en = catalog('en'), es = catalog('es');
        for (const group of ['armorStep.0', 'armorStep.5', 'tlWhat.1', 'tlWhat.10', 'attribute.wits', 'category.npc', 'category.patron-avatar', 'source.custom', 'objective.skill_challenge', 'status.archived']) {
            assert(en[`encounters.common.${group}`], `en lacks encounters.common.${group}`);
            assert(es[`encounters.common.${group}`], `es lacks encounters.common.${group}`);
        }
        assertEqual(catalog('en-GB')['encounters.wizard.armorStep'], 'Armour Step');
    });
});
