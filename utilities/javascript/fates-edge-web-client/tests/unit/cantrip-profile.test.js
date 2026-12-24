import { describe, it, assertEqual, assertTrue, assertFalse } from '../runner.js';
import { spellProfile } from '../../js/features/spellcraft/tags.js';
import { riteMinimumTier } from '../../js/features/spellcraft/rite-rules.js';
import { readFileSync } from 'node:fs';

// SRD 10, Cantrip and Harm from Spells (2026-12 balance pass).
describe('Cantrips and spell Harm', () => {
    it('makes one element alone, or [HEAL], a DV 2 one-action cantrip', () => {
        for (const tags of [['FIRE'], ['FATE'], ['DEATH'], ['HEAL']]) {
            const p = spellProfile(tags);
            assertTrue(p.cantrip, `${tags} is a cantrip`);
            assertEqual(p.dv, 2);
            assertEqual(p.actions, 1);
        }
        assertFalse(spellProfile(['FIRE', 'STRIKE']).cantrip);
        assertFalse(spellProfile(['VEIL']).cantrip, 'an effect tag alone is not a cantrip');
    });
    it('deals Harm 1 from a physical element and +1 per [STRIKE]', () => {
        assertEqual(spellProfile(['FIRE']).harm, 1);
        assertEqual(spellProfile(['FIRE', 'STRIKE']).harm, 2);
        assertEqual(spellProfile(['FIRE', 'STRIKE', 'STRIKE']).harm, 3);
        assertEqual(spellProfile(['FIRE', 'STRIKE', 'STRIKE']).dv, 4);
        assertFalse(spellProfile(['FIRE', 'STRIKE']).ignoresArmor);
    });
    it('gives metaphysical elements no cantrip Harm, and armor-piercing [STRIKE]s', () => {
        assertEqual(spellProfile(['FATE']).harm, 0);
        const rebuke = spellProfile(['FATE', 'STRIKE', 'STRIKE']);
        assertEqual(rebuke.harm, 2);
        assertTrue(rebuke.ignoresArmor);
        assertEqual(rebuke.dv, 4);
    });
    it('takes two actions unless Battlemage meets a [STRIKE]-only spell', () => {
        assertEqual(spellProfile(['FIRE', 'STRIKE']).actions, 2);
        assertEqual(spellProfile(['FIRE', 'STRIKE'], { battlemage: true }).actions, 1);
        assertEqual(spellProfile(['FIRE', 'STRIKE', 'STRIKE'], { battlemage: true }).actions, 1);
        assertEqual(spellProfile(['FIRE', 'STRIKE', 'AREA'], { battlemage: true }).actions, 2);
        assertEqual(spellProfile(['AIR', 'DEFEND'], { battlemage: true }).actions, 2);
    });
    it('offers Spark as the [FIRE] cantrip and Firebolt as [FIRE][STRIKE]', () => {
        const src = readFileSync(new URL('../../js/features/spellcraft/components/calculator.js', import.meta.url), 'utf8');
        assertTrue(src.includes("name: '🔥 Spark (Cantrip)', tags: ['FIRE'],"));
        assertTrue(src.includes("name: '🔥 Firebolt', tags: ['FIRE', 'STRIKE'],"));
    });
});

describe('Rite tiers by character Tier', () => {
    it('opens Low at Tier I, Standard at Tier II and High at Tier III', () => {
        assertEqual(riteMinimumTier('Low'), 'I');
        assertEqual(riteMinimumTier('Standard'), 'II');
        assertEqual(riteMinimumTier('High'), 'III');
        assertEqual(riteMinimumTier('Epic'), 'III');
    });
});
