import { describe, it, assert, assertEqual } from '../runner.js';
import { regionSpends, regionName, SB_MENU } from '../../js/features/gm-tools/story-beats.js';
import fs from 'node:fs';

const acasia = JSON.parse(fs.readFileSync(new URL('../../data/regions/acasia.json', import.meta.url)));

describe('story beats (SRD)', () => {
    it('offers the region table for each tier of the spend menu', () => {
        assertEqual(SB_MENU.map(m => m.cost).join(), '1,2,3,4');
        const minor = regionSpends(acasia, 1);
        assert(minor.length >= 3 && !minor[0].includes('**'));
        assert(regionSpends(acasia, 4).length > regionSpends(acasia, 3).length, 'region-specific turns join 4+');
    });
    it('names people from the region file', () => {
        const n = regionName(acasia, () => 0);
        assertEqual(n.name, 'Alboin da Ponte'); assertEqual(n.epithet, 'the Stiff');
        assertEqual(regionName({}), null);
    });
});
