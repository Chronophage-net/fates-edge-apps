import { describe, it, assert, assertEqual, assertTrue, assertFalse } from '../runner.js';
import { castingOutcome, backlashText, castingOdds, dvCeiling, BACKLASH_MENU, elementalFlavor } from '../../js/features/spellcraft/casting.js';
import { generateId } from '../../js/core/utils.js';
import { ritualPaths, ritualMarks, ritualDv, ritualPool, resolveRitual } from '../../js/features/spellcraft/ritual-rules.js';
import { APPROACHES, workingDv, positionWith, resolveWorking, readPrices, payPrice, resolveIdentityCheck, IDENTITY_MAX } from '../../js/features/spellcraft/witchcraft-rules.js';

describe('witchcraft: Quick Working pools', () => {
    it('offers the four pools in the book, Craft for work done by hand', () => {
        assertEqual(Object.values(APPROACHES).map(a => a.label).join(', '), 'Wits + Lore, Spirit + Insight, Presence + Sway, Wits + Craft');
        assertEqual(APPROACHES['wits-craft'].skill, 'craft');
    });
});

describe('rituals: any path', () => {
    it('gives every saved entry an id of its own when a prefix is asked for', () => {
        const a = generateId('timer_'), b = generateId('timer_');
        assert(/^timer_\w{8}$/.test(a), a); assert(a !== b); assertEqual(generateId(6).length, 6);
    });
    it('lists the paths a character owns, the chosen one first', () => {
        const char = { magicPath: 'cantor', talents: ['Spellcraft', "Cantor's Path"], skills: {} };
        assertEqual(ritualPaths(char).join(','), 'cantor,free-caster');
        assertEqual(ritualPaths({ magicPath: 'witch', talents: ['Craft of the Hedge'] }).length, 0);
    });
    it('marks 1, 2, 3 or 4 by size, 1 less for a shown Symbol, and nothing for a caster', () => {
        assertEqual([3, 4, 5, 6].map(s => ritualMarks(s, 'runekeeper')).join(','), '1,2,3,4');
        assertEqual([3, 4, 5].map(s => ritualMarks(s, 'invoker')).join(','), '1,1,2');
        assertEqual(ritualMarks(5, 'free-caster'), 0);
    });
    it('lets helpers take 2 off the DV at most', () => {
        assertEqual(ritualDv(5, 1), 4); assertEqual(ritualDv(5, 9), 3); assertEqual(ritualDv(3, 2), 2);
    });
    it('rolls each path its own way', () => {
        const char = { body: 1, wits: 4, spirit: 3, presence: 2, fatigue: 2, skills: { arcana: 2, lore: 1, performance: 3, sway: 1, psionics: 2 } };
        assertEqual(ritualPool(char, 'free-caster', 'wits').dice, 6);
        assertEqual(ritualPool(char, 'free-caster', 'body').attribute, 'wits');
        assertEqual(ritualPool(char, 'cantor').dice, 5);
        assertEqual(ritualPool(char, 'summoner').dice, 3);
        assertEqual(ritualPool(char, 'psion', 'spirit').dice, 4);
    });
    it('pays on a Success or a Partial, never on a Miss, and gives only casters Backlash', () => {
        assertTrue(resolveRitual({ successes: 4, storyBeats: 0 }, 4, 'cantor').paysPrice);
        const partial = resolveRitual({ successes: 1, storyBeats: 0 }, 4, 'free-caster');
        assertTrue(partial.paysPrice && partial.flawed && !!partial.backlash);
        const miss = resolveRitual({ successes: 0, storyBeats: 1 }, 4, 'runekeeper');
        assertFalse(miss.paysPrice); assertEqual(miss.backlash, null); assertEqual(miss.boons, 2);
    });
});

describe('free casting: Backlash', () => {
    it('gives no Backlash on a clean success or a single 1', () => {
        assertEqual(castingOutcome({ successes: 3, storyBeats: 0 }, 3).consequences, 0);
        const one = castingOutcome({ successes: 3, storyBeats: 1 }, 3);
        assertEqual(one.outcome, 'sb');
        assertFalse(one.fallout);
    });
    it('brings elemental fallout on a success with two or more 1s', () => {
        assertTrue(castingOutcome({ successes: 4, storyBeats: 2 }, 3).fallout);
        assert(/fallout/.test(backlashText(castingOutcome({ successes: 4, storyBeats: 2 }, 3))));
    });
    it('costs one consequence and 1 Boon on a Partial, two and 2 Boons on a Miss', () => {
        const partial = castingOutcome({ successes: 1, storyBeats: 0 }, 3);
        assertEqual(partial.consequences, 1); assertEqual(partial.boons, 1);
        const miss = castingOutcome({ successes: 0, storyBeats: 3 }, 3);
        assertEqual(miss.consequences, 2); assertEqual(miss.boons, 2);
    });
    it('keeps Corruption off the Backlash menu', () => {
        assertEqual(BACKLASH_MENU.length, 5);
        assertFalse(BACKLASH_MENU.some(item => /corruption/i.test(item)));
    });
    it('ignores unknown tags when coloring Backlash', () => {
        assertEqual(elementalFlavor(['NO_SUCH_TAG']).length, 0);
    });
});

describe('free casting: odds and DV ceiling', () => {
    it('sums to 1 and matches a one-die pool exactly', () => {
        const one = castingOdds(1, 1);
        assert(Math.abs(one.success - 0.5) < 1e-9);
        assert(Math.abs(one.miss - 0.5) < 1e-9);
        const five = castingOdds(5, 3);
        assert(Math.abs(five.success + five.partial + five.miss - 1) < 1e-9);
        assert(Math.abs(five.miss - 0.5 ** 5) < 1e-9);
    });
    it('opens DV 6-8 only from Tier IV (151 XP)', () => {
        assertEqual(dvCeiling(150), 5);
        assertEqual(dvCeiling(151), 8);
    });
});

describe('witchcraft: workings', () => {
    it('sets DV by scope, scrutiny and an Identity push (minimum 2)', () => {
        assertEqual(workingDv(3, { scrutiny: true }), 4);
        assertEqual(workingDv(3, { push: 'identity' }), 2);
        assertEqual(workingDv(2, { push: 'identity' }), 2);
    });
    it('raises Position one step for a chosen witness', () => {
        assertEqual(positionWith('desperate', true), 'controlled');
        assertEqual(positionWith('dominant', true), 'dominant');
        assertEqual(positionWith('controlled', false), 'controlled');
    });
    it('pays a named price on a success or partial, never on a Miss', () => {
        assertTrue(resolveWorking({ successes: 1 }, 3, { price: 'shadow' }).paysPrice);
        const miss = resolveWorking({ successes: 0 }, 3, { price: 'shadow' });
        assertFalse(miss.paysPrice);
        assertFalse(miss.promiseTimer);
        assertEqual(miss.boons, 2);
    });
    it('starts a Promise Timer only on a plain Miss', () => {
        assertTrue(resolveWorking({ successes: 0 }, 3).promiseTimer);
        assertFalse(resolveWorking({ successes: 0 }, 4, { ritual: true }).promiseTimer);
    });
});

describe('witchcraft: the Three Prices', () => {
    it('folds legacy witch.prices into the top-level fields', () => {
        const char = { shadow: 1, witch: { prices: { shadow: 2, shame: 1, identityStrain: 7 } } };
        const prices = readPrices(char);
        assertEqual(prices.shadow, 2);
        assertEqual(prices.identityStrain, IDENTITY_MAX);
        assertEqual(char.witch.shameConditions.length, 1);
        assertEqual(char.witch.prices, undefined);
    });
    it('records Shame as named Conditions and caps Identity Strain at 4', () => {
        const char = { identityStrain: 3 };
        payPrice(char, 'shame', 'cannot cross running water');
        assertEqual(char.shame, 1);
        assertEqual(char.witch.shameConditions[0], 'cannot cross running water');
        assert(/end of the scene/.test(payPrice(char, 'identity')));
        payPrice(char, 'identity');
        assertEqual(char.identityStrain, 4);
    });
    it('clears 1 Strain on a successful end-of-scene check, only at 4', () => {
        const char = { identityStrain: 4 };
        assertFalse(resolveIdentityCheck(char, { successes: 3 }));
        assertTrue(resolveIdentityCheck(char, { successes: 4 }));
        assertEqual(char.identityStrain, 3);
        let threw = false;
        try { resolveIdentityCheck(char, { successes: 5 }); } catch { threw = true; }
        assertTrue(threw);
    });
});

import { summonerProfile, splitFocus, leashCapacity, boonFinesse, classForTl } from '../../js/features/spellcraft/summoning-rules.js';
import { riteDv, riteTierRank, obligationCapacity, overflowFatigue } from '../../js/features/spellcraft/rite-rules.js';
import { songDv, songPool, noteSong, isTicked, markCorruption, bloomReset, tierNumber } from '../../js/features/spellcraft/cantor-rules.js';
import { strainMax, payStrain, unpaidCost, psionicDv, fatiguePenalty, psionicStrainCost, restStrain, availableStrikes, dvScaledStrain, artSb, sbText } from '../../js/features/spellcraft/psionics-rules.js';

describe('summoning: the Leash', () => {
    it('separates grade and slots, capped by Spirit', () => {
        const char = { spirit: 3, talents: ['Pact-Whisperer'] };
        assertEqual(summonerProfile(char).slots, 1);
        assertEqual(summonerProfile(char).maxTL, 2);
        char.talents.push('Dual Pactwright', 'Dual Pactwright', 'Dual Pactwright');
        assertEqual(summonerProfile(char).slots, 3);
        assertEqual(summonerProfile(char).maxTL, 2);
        char.talents.push('Greater Pactwright', 'Spirit Link');
        assertEqual(summonerProfile(char).maxTL, 6);
        assertEqual(summonerProfile(char).link, true);
    });
    it('taxes only secondary spirits and checks breaks before orders', () => {
        const team = ['a','b','c'].map(id => ({id, currentLeash: 3, leashMax: 4}));
        for (const n of [1,2,3]) {
            assertEqual(splitFocus(team.slice(0, n), 'a').filter(x => x.broken).length, n - 1);
        }
        assertEqual(splitFocus(team, 'a', 'b', true).map(x => x.currentLeash).join(), '3,3,4');
        let rejected = false;
        try { splitFocus(team, 'a', 'b', false); } catch { rejected = true; }
        assertEqual(rejected, true);
    });
    it('sets capacity to the binder’s Spirit + the spirit’s Cap', () => {
        assertEqual(leashCapacity(3, 1), 4);
        assertEqual(leashCapacity(2, 3), 4);
        assertEqual(leashCapacity(3, 6), 6);
        assertEqual(classForTl(3), 'III');
    });
    it('lets Boon Finesse clear 1 tick, but not on a full or empty Leash', () => {
        assertEqual(boonFinesse(3, 5, 1), 2);
        let threw = 0;
        for (const args of [[5, 5, 1], [0, 5, 1], [2, 5, 0]]) { try { boonFinesse(...args); } catch { threw++; } }
        assertEqual(threw, 3);
    });
});

describe('rites: DV and Obligation capacity', () => {
    it('sets DV to max(cost - Spirit, Rite Tier)', () => {
        assertEqual(riteTierRank('Standard'), 2);
        assertEqual(riteDv(6, 2, 'Low'), 4);
        assertEqual(riteDv(1, 3, 'High'), 3);
    });
    it('charges 1 Fatigue per segment newly over Spirit + Presence', () => {
        assertEqual(obligationCapacity({ spirit: 3, presence: 2 }), 5);
        assertEqual(overflowFatigue(4, 7, 5), 2);
        assertEqual(overflowFatigue(6, 7, 5), 1);
        assertEqual(overflowFatigue(1, 3, 5), 0);
    });
});

describe('cantor: Songs and the Corruption bloom', () => {
    it('rolls Presence + Performance at DV 2 (Low) or 3 (Standard)', () => {
        assertEqual(songDv('Low'), 2);
        assertEqual(songDv('Standard'), 3);
        const pool = songPool({ presence: 4, skills: { lore: 1, performance: 2 }, bloomCount: 7 });
        assertEqual(pool.presence + pool.performance, 7);
    });
    it('marks a Repeated Refrain only when a Song comes round again', () => {
        const char = {};
        assertFalse(noteSong(char, 'Lay on Hands'));
        assertFalse(noteSong(char, 'Stay the Tide'));
        assertTrue(noteSong(char, 'Lay on Hands'));
        assertTrue(isTicked(char, 'Stay the Tide'));
        assertFalse(isTicked(char, 'Kindle Vow'));
        assertFalse(isTicked({}, 'Lay on Hands'));
        char.songsThisScene = [];
        assertFalse(noteSong(char, 'Lay on Hands'));
    });
    it('blooms when the timer fills and resets, leaving at least three empty segments', () => {
        const char = { spirit: 3, corruption: 2, totalXp: 100 };
        assertEqual(tierNumber(100), 3);
        const bloom = markCorruption(char, 1, 'ikasha');
        assertTrue(bloom.bloomed);
        assertEqual(char.corruption, 0);
        assertEqual(char.bloomCount, 1);
        assertEqual(char.lastSongPatron, 'ikasha');
        const low = { spirit: 2, corruption: 2, totalXp: 0 }; // minimum size 3
        markCorruption(low, 1);
        assertEqual(low.corruption, 0);
    });
    it('resets to one mark for every two Tiers above I, leaving three empty', () => {
        const xp = [0, 60, 120, 200, 300];
        xp.forEach((totalXp, i) => {
            for (let spirit = 1; spirit <= 6; spirit++) {
                assertEqual(bloomReset({ spirit, totalXp }), Math.max(0, Math.min(Math.floor(i / 2), spirit - 3)), `Tier ${i + 1}, Spirit ${spirit}`);
            }
        });
    });
    it('follows the book example: Tier V, Spirit 5, four marks', () => {
        const char = { spirit: 5, corruption: 4, totalXp: 300 };
        markCorruption(char, 1); assertEqual(char.corruption, 2); assertEqual(char.bloomCount, 1);
        markCorruption(char, 1); markCorruption(char, 1);
        assertEqual(char.corruption, 4); assertEqual(char.bloomCount, 1);
        assertTrue(markCorruption(char, 1).bloomed);
    });
    it('puts marks left over after a bloom on the reset timer', () => {
        const char = { spirit: 3, corruption: 2, totalXp: 60 };
        const bloom = markCorruption(char, 3);
        assertEqual(bloom.resetTo, 0); assertEqual(char.corruption, 2); assertEqual(char.bloomCount, 1);
        markCorruption(char, -5);
        assertEqual(char.corruption, 0);
    });
});

describe('psionics: Mental Strain', () => {
    it('sizes the track at Spirit (min 2), +2 with Psychic Reservoir', () => {
        assertEqual(strainMax({ spirit: 1 }), 2);
        assertEqual(strainMax({ spirit: 3, learnedTalents: ['psychic-reservoir'] }), 5);
        assertEqual(strainMax({ spirit: 2, wits: 2, learnedTalents: ['mind-over-body'] }), 6);
    });
    it('turns unpaid Strain into +2 Fatigue or +1 Harm each, and the Art still happens', () => {
        assertEqual(payStrain(2, 2, 3).unpaid, 1);
        assertEqual(payStrain(2, 2, 3).strain, 3);
        assertEqual(unpaidCost(2, 'fatigue').fatigue, 4);
        assertEqual(unpaidCost(2, 'harm').harm, 2);
    });
    it('adds +1 DV for the alternate attribute and -1 die at 2+ Fatigue', () => {
        assertEqual(psionicDv(3, true), 4);
        assertEqual(fatiguePenalty(2), 1);
        assertEqual(fatiguePenalty(1), 0);
    });
    it('charges no Strain at DV 2 and the listed cost above it', () => {
        assertEqual(psionicStrainCost(2, 1), 0);
        assertEqual(psionicStrainCost(3, 1), 1);
        assertEqual(psionicStrainCost(5, 3), 3);
    });
    it('clears 1 Strain on a short rest (2 with Psychic Reservoir) and all on a full rest', () => {
        assertEqual(restStrain(3, 'short'), 2);
        assertEqual(restStrain(3, 'short', ['psychic-reservoir']), 1);
        assertEqual(restStrain(0, 'short'), 0);
        assertEqual(restStrain(4, 'full'), 0);
    });
    it('unlocks the Spike with Mind Spike and the Lance with Psychic Lance', () => {
        assertEqual(availableStrikes([]).map(s => s.key).join(), 'base');
        assertEqual(availableStrikes(['mind-spike']).map(s => s.harm).join(), '1,2');
        assertEqual(availableStrikes(['mind-spike', 'psychic-lance']).at(-1).dv, 5);
    });
    it('scales Clairvoyance and Precognition Strain by DV', () => {
        assertEqual(dvScaledStrain(2), 0);
        assertEqual(dvScaledStrain(3), 1);
        assertEqual(dvScaledStrain(4), 2);
        assertEqual(dvScaledStrain(6), 3);
    });
    it('charges an Art its own SB by outcome and says so in plain words', () => {
        assertEqual(artSb([1, 2, 2], 'clean'), 1);
        assertEqual(artSb([1, 2, 2], 'sb'), 1);
        assertEqual(artSb([0, 1, 1], 'partial'), 1);
        assertEqual(artSb([0, 0, 1], 'miss'), 1);
        assertEqual(sbText([0, 1, 1]), '+1 SB on Partial/Miss');
        assertEqual(sbText([1, 2, 2]), '+1 SB on Success, +2 SB on Partial/Miss');
        assertEqual(sbText([2, 2, 2]), '+2 SB');
        assertEqual(sbText([0, 0, 1]), '+1 SB on a Miss');
        assertEqual(sbText([0, 0, 0]), '');
    });
});

import { invokerRiteCost } from '../../js/features/spellcraft/rite-rules.js';
import { patronNameMatcher } from '../../js/features/patrons/index.js';

describe('Invoker Rite costs (SRD Rites and Invokers)', () => {
    it('takes 1 off the DV and the Obligation for a displayed Symbol', () => {
        const low = invokerRiteCost({ listedCost: 1, tier: 'Low', spirit: 1 });
        assertEqual(low.obligation, 0);
        assertEqual(low.dv, 1);
        const high = invokerRiteCost({ listedCost: 2, tier: 'High', spirit: 3 });
        assertEqual(high.obligation, 1);
        assertEqual(high.dv, 2);
    });
    it('adds 1 for each earlier invocation of the Patron this scene', () => {
        assertEqual(invokerRiteCost({ listedCost: 1, tier: 'Low', spirit: 2, priorThisScene: 1 }).obligation, 1);
        assertEqual(invokerRiteCost({ listedCost: 1, tier: 'Low', spirit: 2, priorThisScene: 2 }).obligation, 2);
    });
    it('adds 1 to the first ritual each scene with four or more Symbols', () => {
        assertEqual(invokerRiteCost({ listedCost: 1, tier: 'Low', spirit: 2, symbolCount: 4 }).obligation, 1);
        assertEqual(invokerRiteCost({ listedCost: 1, tier: 'Low', spirit: 2, symbolCount: 4, ritualThisScene: true }).obligation, 0);
        assertEqual(invokerRiteCost({ listedCost: 1, tier: 'Low', spirit: 2, symbolCount: 3 }).obligation, 0);
    });
    it('adds 1 to the first Rite of a Patron each scene while a rival Symbol is carried', () => {
        const first = invokerRiteCost({ listedCost: 1, tier: 'Low', spirit: 2, rivalCarried: true });
        assertEqual(first.obligation, 1);
        assertTrue(first.parts.some(p => p.key === 'rival'));
        assertEqual(invokerRiteCost({ listedCost: 1, tier: 'Low', spirit: 2, rivalCarried: true, priorThisScene: 1 }).obligation, 1);
    });
    it('doubles the listed cost for Crack the Seal and waives the repeat surcharge', () => {
        const crack = invokerRiteCost({ listedCost: 1, tier: 'Low', spirit: 2, priorThisScene: 3, crack: true });
        assertEqual(crack.obligation, 2);
        assertEqual(crack.dv, null);
        assertEqual(invokerRiteCost({ listedCost: 1, tier: 'High', crack: true }).obligation, 3);
        assertEqual(invokerRiteCost({ listedCost: 1, tier: 'Low', crack: true, rivalCarried: true }).obligation, 3);
    });
});

describe('rival Symbols: matching a patron to the rivalry table', () => {
    it('matches a patron by its leading name and its other names', () => {
        const witness = patronNameMatcher({ id: 'the-witness', title: 'The Witness' });
        assertTrue(witness('The Witness'));
        assertEqual(witness('Nidhoggr'), false);
        const ninth = patronNameMatcher({ id: 'the-ninth', title: 'The Ninth — Beyond Comprehension', also_known_as: ['Ninth Rim'] });
        assertTrue(ninth('Ninth Rim'));
    });
});
