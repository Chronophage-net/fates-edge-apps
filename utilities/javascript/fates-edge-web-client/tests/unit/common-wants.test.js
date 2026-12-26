import { describe, it, assert, assertEqual } from '../runner.js';
import { COMMON_WANTS, commonWant } from '../../js/features/encounters/common-wants.js';
import { SRD_BESTIARY } from '../../js/features/encounters/srd-bestiary.js';
import { readFileSync } from 'node:fs';

describe('common wants', () => {
    it('gives every SRD foe a want, except the boss with his own', () => {
        for (const foe of SRD_BESTIARY) if (foe.id !== 'srd-vessk-the-drowned-captain') assert(commonWant(foe), `${foe.name} has no want`);
        assertEqual(commonWant(SRD_BESTIARY.find(f => f.id === 'srd-guard')), COMMON_WANTS.guard);
    });
    it('stays out of the way of an entry with its own want or a Resolution', () => {
        assertEqual(commonWant({ category: 'beast', wants: 'Sleep' }), null);
        assertEqual(commonWant({ category: 'spirit', resolution: 'A witness' }), null);
        assertEqual(commonWant({ category: 'npc' }), null);
    });
    it('matches the SRD table', () => {
        const page = readFileSync(new URL('../../data/docs/srd/running-the-game.html', import.meta.url), 'utf8');
        for (const w of Object.values(COMMON_WANTS)) assert(page.includes(`<td>${w.name}</td><td>${w.wants}</td><td>${w.offers[0].toUpperCase()}${w.offers.slice(1)}</td>`), w.name);
    });
});
