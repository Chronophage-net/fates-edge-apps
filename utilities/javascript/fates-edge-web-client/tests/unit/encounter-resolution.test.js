import { describe, it, assertEqual, assertTrue, assertFalse, assert } from '../runner.js';
import { convertHit, armorStep, resilienceProfile, adversaryTrack, hitAdversary, fatigueAdversary, characterTrack, hitCharacter, encounterThreat } from '../../js/features/encounters/resolution.js';
import { threatLine } from '../../js/features/encounters/workspace.js';

describe('encounters: armor conversion (SRD 6.3)', () => {
    it('covers stopped hits, all six Steps and hits beyond Mythic', () => {
        for (let step = 0; step <= 5; step++) {
            for (let harm = 0; harm <= 6; harm++) {
                const hit = convertHit(harm, step);
                assertEqual(hit.through, Math.max(0, harm - step));
                assertEqual(hit.fatigue, harm === 0 ? 0 : [1, 1, 1, 2, 3, 4][Math.min(harm, step)]);
            }
        }
    });
    it('matches the SRD examples', () => {
        assertEqual(JSON.stringify(convertHit(1, 1)), JSON.stringify({ through: 0, fatigue: 1 }));
        assertEqual(JSON.stringify(convertHit(2, 2)), JSON.stringify({ through: 0, fatigue: 1 }));
        assertEqual(JSON.stringify(convertHit(3, 3)), JSON.stringify({ through: 0, fatigue: 2 }));
        assertEqual(JSON.stringify(convertHit(3, 1)), JSON.stringify({ through: 2, fatigue: 1 }));
    });
    it('marks the minimum 1 Fatigue even unarmored, and reads Step names', () => {
        assertEqual(convertHit(2, 0).fatigue, 1);
        assertEqual(armorStep('Heavy'), 3);
        assertEqual(armorStep('mythic'), 5);
        assertEqual(armorStep(4), 4);
    });
});

describe('encounters: Resilience by TL', () => {
    it('uses 3, 8, 8 per phase, or a puzzle', () => {
        assertEqual(resilienceProfile(3).pool, 3);
        assertEqual(resilienceProfile(6).pool, 8);
        assertEqual(resilienceProfile(7).phases, 2);
        assertEqual(resilienceProfile(9).phases, 3);
        assertTrue(resilienceProfile(10).puzzle);
        assertTrue(resilienceProfile(2, null).puzzle);
        assertEqual(resilienceProfile(7, { value: 8, perPhase: true }).phases, 2);
    });
});

describe('encounters: minions (TL 1-3)', () => {
    it('never track Fatigue: an absorbed hit does nothing', () => {
        const guard = Object.assign(adversaryTrack({ tl: 3, armor: 2 }), { status: 'active' });
        for (let i = 0; i < 9; i++) hitAdversary(guard, 2);
        assertEqual(guard.fatigue, 0); assertEqual(guard.resilience, 3);
        hitAdversary(guard, 3);
        assertEqual(guard.resilience, 2);
    });
});

describe('encounters: Resolving an Adversary (the Silken Blade)', () => {
    const blade = () => Object.assign(adversaryTrack({ tl: 5, armor: 1, fatigue: 3, resilience: { value: 8 } }), { status: 'active' });
    it('absorbs a Harm 1 hit as 1 Fatigue', () => {
        const b = blade(); hitAdversary(b, 1);
        assertEqual(b.resilience, 8); assertEqual(b.fatigue, 1);
    });
    it('takes Harm 2 as 1 Resilience and 1 Fatigue, clearing old Fatigue', () => {
        const b = blade(); b.fatigue = 2; hitAdversary(b, 2);
        assertEqual(b.resilience, 7); assertEqual(b.fatigue, 1);
    });
    it('holds a full track, then loses 1 Resilience when a fourth Harm 1 hit passes it', () => {
        const b = blade(); hitAdversary(b, 1); hitAdversary(b, 1); hitAdversary(b, 1);
        assertEqual(b.resilience, 8); assertEqual(b.fatigue, 3);
        hitAdversary(b, 1);
        assertEqual(b.resilience, 7); assertEqual(b.fatigue, 1);
    });
    it('marks the excess of a large Fatigue lump on the cleared track', () => {
        const b = blade(); b.fatigue = 2;
        fatigueAdversary(b, 5); // 2 + 5 = 7: overflow, excess 4; overflow again, excess 1
        assertEqual(b.resilience, 6); assertEqual(b.fatigue, 1);
    });
    it('ignores armor entirely when told to', () => {
        const b = blade(); hitAdversary(b, 3, { ignoreArmor: true });
        assertEqual(b.resilience, 5);
    });
});

describe('encounters: phases, defeat and puzzles', () => {
    it('starts the next phase with a fresh pool and no carried damage', () => {
        const boss = Object.assign(adversaryTrack({ tl: 7, armor: 0, fatigue: 4 }), { status: 'active' });
        boss.resilience = 1; hitAdversary(boss, 5);
        assertEqual(boss.phase, 2); assertEqual(boss.resilience, 8); assertEqual(boss.fatigue, 0);
        boss.resilience = 1; hitAdversary(boss, 2);
        assertEqual(boss.status, 'defeated');
    });
    it('cannot hit a puzzle down; it keeps its Resolution', () => {
        const echo = Object.assign(adversaryTrack({ tl: 1, resilience: null, resolution: 'A witness speaks the truth.' }), { status: 'active' });
        const result = hitAdversary(echo, 3);
        assertEqual(result.through, 0);
        assert(/witness/.test(result.notes[0]));
        assertEqual(fatigueAdversary(echo, 2).length, 0);
    });
});

describe('encounters: a PC takes Harm (SRD 9)', () => {
    it('clears Fatigue on a wound, then overflows into Harm', () => {
        const pc = Object.assign(characterTrack({ body: 2, armor: 1 }), { status: 'active' });
        hitCharacter(pc, 1);
        assertEqual(pc.harmLevel, 0); assertEqual(pc.fatigue, 1);
        hitCharacter(pc, 3);
        assertEqual(pc.harmLevel, 2); assertEqual(pc.fatigue, 1);
        hitCharacter(pc, 1);
        assertEqual(pc.harmLevel, 2); assertEqual(pc.fatigue, 2); // a full track holds
        hitCharacter(pc, 1);
        assertEqual(pc.harmLevel, 3); assertEqual(pc.fatigue, 1); assertEqual(pc.status, 'defeated');
    });
    it('never lets Fatigue exceed Body: overflow, clear, then mark the excess', () => {
        const pc = Object.assign(characterTrack({ body: 3, armor: 5 }), { status: 'active' });
        pc.fatigue = 1;
        hitCharacter(pc, 4); // H <= S: 3 Fatigue, 0 Harm
        assertEqual(pc.harmLevel, 1); assertEqual(pc.fatigue, 1);
    });
});

describe('encounters: preparation summary', () => {
    it('totals foes, Resilience and puzzles, ignoring obstacles', () => {
        const list = [{ tl: 3, harm: 2 }, { tl: 5, harm: 3 }, { tl: 2, resilience: null }, { type: 'obstacle', tl: 4 }];
        const threat = encounterThreat(list);
        assertEqual(threat.count, 3); assertEqual(threat.resilience, 11); assertEqual(threat.puzzles, 1); assertEqual(threat.highestTl, 5);
        assert(/Lieutenant/.test(threatLine(list)));
        assertFalse(/Resilience/.test(threatLine([])));
    });
});

describe('encounters: bestiary puzzles', () => {
    it('reads a Resolution with no Resilience field as a puzzle', () => {
        assertTrue(adversaryTrack({ tl: 1, resolution: 'Witness it.' }).puzzle);
        assertEqual(encounterThreat([{ tl: 1, resolution: 'Witness it.' }]).puzzles, 1);
    });
});
