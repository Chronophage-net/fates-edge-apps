import { describe, it, assert, assertEqual } from '../runner.js';
import { characterTracks, canAct, skillRows, abilityGroups, complications, sceneSummary, recentRolls, SKILL_ATTR } from '../../js/features/player/summary.js';

const cantor = {
    name: 'Sila', body: 2, wits: 3, spirit: 2, presence: 1,
    harm: 1, fatigue: 2, fatigueMax: 3, boons: 2,
    magicPath: 'cantor', corruption: 1, corruptionMax: 3,
    skills: { lore: 2, sway: 1, melee: 0 },
    talents: [{ name: 'Lamplighter' }, 'Old Road'],
    repertoire: ['Lament of the Ford'],
    spellbook: [],
    complications: [{ name: 'Owes the Ferryman' }, ''],
};

describe('player view: condition', () => {
    it('shows Harm, Fatigue and Boons, plus only the track of the character\'s own path', () => {
        const tracks = characterTracks(cantor);
        assertEqual(tracks.map(t => t.key).join(), 'harm,fatigue,boons,corruption');
        assertEqual(tracks.find(t => t.key === 'fatigue').max, 3);
        assertEqual(tracks.find(t => t.key === 'corruption').value, 1);
    });
    it('gives a pathless character no magic track, and falls back to Body for the Fatigue limit', () => {
        const tracks = characterTracks({ body: 2, fatigue: 1 });
        assertEqual(tracks.map(t => t.key).join(), 'harm,fatigue,boons');
        assertEqual(tracks[1].max, 2);
    });
    it('Runekeepers and Invokers carry Obligation against Spirit + Presence unless a capacity is set', () => {
        assertEqual(characterTracks({ magicPath: 'invoker', spirit: 2, presence: 3, obligation: 4 }).at(-1).max, 5);
        assertEqual(characterTracks({ magicPath: 'runekeeper', obligationCapacity: 2 }).at(-1).max, 2);
    });
    it('Harm 3 takes the character out of the action, and marks the track full', () => {
        assert(canAct(cantor));
        assert(!canAct({ harm: 3 }));
        assert(characterTracks({ harm: 7 })[0].bad);
        assertEqual(characterTracks({ harm: 7 })[0].value, 3);
    });
    it('lists Complications by name, dropping blanks', () => {
        assertEqual(complications(cantor).join('|'), 'Owes the Ferryman');
    });
});

describe('player view: rolls and abilities', () => {
    it('offers every skill with attribute + skill dice, trained skills first', () => {
        const rows = skillRows(cantor);
        assertEqual(rows.length, Object.keys(SKILL_ATTR).length);
        assertEqual(rows[0].key, 'lore');
        assertEqual(rows[0].pool, 5);          // Wits 3 + Lore 2
        assertEqual(rows.find(r => r.key === 'melee').pool, 2); // Body 2 + 0
    });
    it('groups talents and path abilities, accepting names or objects, and drops empty groups', () => {
        const groups = abilityGroups(cantor);
        assertEqual(groups.map(g => g.key).join(), 'talents,repertoire');
        assertEqual(groups[0].items.join('|'), 'Lamplighter|Old Road');
    });
});

describe('player view: the scene and recent rolls', () => {
    const state = {
        campaign: { state: { sceneTags: ['DARK', 'CROWDED'] } },
        timers: [
            { id: 'a', name: 'Bridge burns', current: 1, segments: 4 },
            { id: 'b', name: 'Guards', current: 5, segments: 6 },
            { id: 'c', name: 'Shelved', current: 1, segments: 4, active: false },
            { id: 'd', name: 'Campaign', current: 1, segments: 8, scope: 'campaign' },
            { id: 'e', name: 'Full', current: 4, segments: 4 },
        ],
        diceHistory: [
            { characterName: 'Sila', outcome: 'partial', successes: 2, dv: 3, skillName: 'Lore', timestamp: '2026-12-19T10:00:00Z' },
            { characterName: 'Bram', outcome: 'clean', successes: 4, dv: 3, timestamp: 5 },
        ],
    };
    it('shows the scene tags and the clocks in play, nearest to full first', () => {
        const scene = sceneSummary(state);
        assertEqual(scene.tags.join(), 'DARK,CROWDED');
        assertEqual(scene.clocks.map(c => c.id).join(), 'b,a');
    });
    it('copes with an empty table', () => {
        const scene = sceneSummary({});
        assertEqual(scene.tags.length + scene.clocks.length, 0);
        assertEqual(recentRolls({}).length, 0);
    });
    it('lists recent rolls newest first, reading both timestamp shapes', () => {
        const rows = recentRolls(state, 5);
        assertEqual(rows[0].who, 'Sila');
        assert(rows[0].at > 0);
        assertEqual(rows[1].at, 5);
    });
});
