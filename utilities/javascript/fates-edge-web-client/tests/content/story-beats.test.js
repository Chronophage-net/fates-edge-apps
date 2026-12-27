import { describe, it, assert, assertEqual } from '../runner.js';
import { spendBeats, endSceneBeats, openingSessionBeats, regionSpends, regionName, SB_MENU } from '../../js/features/gm-tools/story-beats.js';
import fs from 'node:fs';

const acasia = JSON.parse(fs.readFileSync(new URL('../../data/regions/acasia.json', import.meta.url)));

describe('story beats (SRD)', () => {
    it('spends from the bank and never past it; a scene has no limit', () => {
        assertEqual(JSON.stringify(spendBeats({ bank: 3, spent: 0 }, 2)), JSON.stringify({ ok: true, bank: 1, spent: 2 }));
        assertEqual(spendBeats({ bank: 1, spent: 0 }, 2).reason, 'bank');
        assertEqual(spendBeats({ bank: 9, spent: 40 }, 2).ok, true);
    });
    it('carries at most 4 unspent SB into the next scene', () => {
        assertEqual(JSON.stringify(endSceneBeats(7)), JSON.stringify({ bank: 4, spent: 0, dropped: 3 }));
        assertEqual(endSceneBeats(2).bank, 2);
    });
    it('opens a session with 1 SB for each player, plus starting Complications', () => {
        assertEqual(openingSessionBeats([{}, {}, {}, {}]), 4);
        assertEqual(openingSessionBeats([{ complicationSbPerScene: 2 }, {}, { complicationSbPerScene: 0 }]), 5);
        assertEqual(openingSessionBeats([]), 0);
        assertEqual(openingSessionBeats(undefined), 0);
    });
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
