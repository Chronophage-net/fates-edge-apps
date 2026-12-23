import { describe, it, assertEqual, assertTrue, assertFalse } from '../runner.js';
import {
    runekeeperRiteXp, runekeeperWritingTime, invokerStudy, isFreeLowRite, studyResult,
    RUNEKEEPER_FREE_LOW_RITES, INVOKER_FREE_LOW_RITES_PER_SYMBOL
} from '../../js/features/spellcraft/rite-rules.js';

describe('Rite learning: Runekeeper', () => {
    it('prices Rites by tier at 2 / 4 / 6 XP', () => {
        assertEqual(runekeeperRiteXp('Low'), 2);
        assertEqual(runekeeperRiteXp('Standard'), 4);
        assertEqual(runekeeperRiteXp('High'), 6);
    });
    it('writes a bought Rite into the Codex in 1 day / 3 days / 1 week', () => {
        assertEqual(runekeeperWritingTime('Low'), '1 day');
        assertEqual(runekeeperWritingTime('Standard'), '3 days');
        assertEqual(runekeeperWritingTime('High'), '1 week');
    });
    it('gives two Low Rites free and no free Standard Rites', () => {
        assertEqual(RUNEKEEPER_FREE_LOW_RITES, 2);
        assertTrue(isFreeLowRite('runekeeper', 'Low', 0));
        assertTrue(isFreeLowRite('runekeeper', 'Low', 1));
        assertFalse(isFreeLowRite('runekeeper', 'Low', 2));
        assertFalse(isFreeLowRite('runekeeper', 'Standard', 0));
    });
});

describe('Rite learning: Invoker', () => {
    it('gives one Low Rite free per Symbol', () => {
        assertEqual(INVOKER_FREE_LOW_RITES_PER_SYMBOL, 1);
        assertTrue(isFreeLowRite('invoker', 'Low', 0));
        assertFalse(isFreeLowRite('invoker', 'Low', 1));
        assertFalse(isFreeLowRite('invoker', 'High', 0));
    });
    it('studies for 1 week / 2 weeks / 1 month at DV 2 / 3 / 4', () => {
        assertEqual(invokerStudy('Low').time, '1 week');
        assertEqual(invokerStudy('Low').dv, 2);
        assertEqual(invokerStudy('Standard').time, '2 weeks');
        assertEqual(invokerStudy('Standard').dv, 3);
        assertEqual(invokerStudy('High').time, '1 month');
        assertEqual(invokerStudy('High').dv, 4);
    });
    it('learns on a success, learns with 1 Obligation on a Partial, and banks +1 die on a Miss', () => {
        assertEqual(studyResult('clean').learned, true);
        assertEqual(studyResult('success_sb').obligation, 0);
        assertEqual(studyResult('partial').learned, true);
        assertEqual(studyResult('partial').obligation, 1);
        assertEqual(studyResult('miss').learned, false);
        assertEqual(studyResult('miss').nextBonus, 1);
    });
    it('gives other paths no free Rites', () => {
        assertFalse(isFreeLowRite('cantor', 'Low', 0));
    });
});
