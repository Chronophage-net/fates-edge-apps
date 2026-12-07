import { describe, it, assert, assertEqual } from '../runner.js';
import { sceneBudget, spendBeats, endSceneBeats, regionSpends, regionName, SB_MENU } from '../../js/features/gm-tools/story-beats.js';
import fs from 'node:fs';

const acasia = JSON.parse(fs.readFileSync(new URL('../../data/regions/acasia.json', import.meta.url)));

describe('story beats (SRD)', () => {
    it('budgets 4 + the highest Tier per scene, capped at 12 or 16', () => {
        assertEqual(sceneBudget([{ totalXp: 36 }]), 5);
        assertEqual(sceneBudget([{ totalXp: 36 }, { totalXp: 400 }]) >= 7, true);
        assertEqual(sceneBudget([]), 5);
        assert(sceneBudget([{ totalXp: 99999 }]) <= 12);
    });
    it('spends from the bank, but not past the bank or the scene budget', () => {
        assertEqual(JSON.stringify(spendBeats({ bank: 3, spent: 0, budget: 5 }, 2)), JSON.stringify({ ok: true, bank: 1, spent: 2 }));
        assertEqual(spendBeats({ bank: 1, spent: 0, budget: 5 }, 2).reason, 'bank');
        assertEqual(spendBeats({ bank: 9, spent: 4, budget: 5 }, 2).reason, 'budget');
    });
    it('carries at most 4 unspent SB into the next scene', () => {
        assertEqual(JSON.stringify(endSceneBeats(7)), JSON.stringify({ bank: 4, spent: 0, dropped: 3 }));
        assertEqual(endSceneBeats(2).bank, 2);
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
