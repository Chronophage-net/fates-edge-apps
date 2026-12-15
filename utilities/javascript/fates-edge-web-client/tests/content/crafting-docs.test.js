// Moved from tests/unit/crafting-projects.test.js: checks the published library, so it runs only
// where the full content is present (see tests/runner.js).
import { readFileSync } from 'node:fs';
import { describe, it, assert } from '../runner.js';

const read = path => readFileSync(new URL('../../data/docs/' + path, import.meta.url), 'utf8');
const GEAR_CHAPTER = 'players-guide/Players-_-Guide-_-18a-_-Gear-_-Magic-_-Items-_-and-_-Crafting.html';

describe('Crafting documentation', () => {
    // The SRD was pared down: crafting now lives in the Player's Guide (Gear chapter and
    // Downtime) and the GM Guide, and the SRD crafting page points readers there.
    it('the Player and GM guides retain the shared bench rules', () => {
        const paths = [GEAR_CHAPTER, 'players-guide/Players-_-Guide-_-11-_-Downtime.html', 'gm-guide/GM-_-Guide-_-09-_-Downtime.html'];
        for (const path of paths) {
            const text = read(path).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
            for (const rule of [/Attribute \+ Craft/, /Attribute \+ Arcana/, /2 segments/, /1 segment/, /Flaw/, /DV 4, Timer \[4\]/, /Minor 2.*Major 4.*Prestige 6.*Epic 8/, /Obligation/, /three.*Wonders/, /Maintained → Neglected → Compromised/, /Wits \+ Lore/, /Wits \+ Endurance/]) {
                assert(rule.test(text), `${path}: missing ${rule}`);
            }
        }
    });

    it('the SRD crafting page points to the Player’s Guide Gear chapter', () => {
        const html = read('srd/crafting.html');
        assert(html.includes(`href="../${GEAR_CHAPTER}"`), 'srd/crafting.html: missing link to the Gear chapter');
    });
});
