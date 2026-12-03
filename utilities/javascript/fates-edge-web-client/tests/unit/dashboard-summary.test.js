import { describe, it, assert, assertEqual } from '../runner.js';
import { clocksInPlay, encountersInPlay, obligationRows, allFollowers, attentionItems } from '../../js/features/dashboard/summary.js';

const state = {
    characters: [
        { id: 'a', name: 'Bram', body: 3, spirit: 1, presence: 1, harm: 2, fatigue: 3, fatigueMax: 3, boons: 4, totalXp: 36, followers: [{ name: 'Ash', cap: 1 }] },
        { id: 'b', name: 'Sila', body: 1, spirit: 1, presence: 2, harm: 0, fatigue: 0, boons: 1, totalXp: 36 },
    ],
    patrons: { obligation: { b: { ikasha: 2, witness: 2 } } },
    timers: [
        { id: 't1', name: 'Guards wake', kind: 'threat', current: 5, segments: 6 },
        { id: 't2', name: 'Shelved', current: 1, segments: 4, active: false },
        { id: 't3', name: 'Done', current: 4, segments: 4 },
        { id: 't4', name: 'Persuade', kind: 'progress', current: 1, segments: 6 },
    ],
    encounters: [
        { id: 'e1', title: 'Draft', status: 'draft', created: 2 },
        { id: 'e2', title: 'Fight', status: 'active', trackerSession: { round: 3 }, created: 1 },
        { id: 'e3', title: 'Old', status: 'resolved' },
        { id: 'e4', title: 'Gone', archived: true },
    ],
    factions: { followers: [{ name: 'Herald', cap: 1 }] },
};

describe('dashboard: what is in play', () => {
    it('lists clocks in play, nearest to full first, without shelved or full ones', () => {
        assertEqual(clocksInPlay(state.timers).map(t => t.id).join(), 't1,t4');
    });
    it('lists running encounters first and leaves out resolved and archived ones', () => {
        assertEqual(encountersInPlay(state.encounters).map(e => e.id).join(), 'e2,e1');
    });
    it('totals Obligation across patrons against Spirit + Presence', () => {
        const [row] = obligationRows(state);
        assertEqual(row.name, 'Sila'); assertEqual(row.total, 4); assertEqual(row.capacity, 3); assertEqual(row.over, true);
    });
    it('merges party and faction Followers', () => {
        assertEqual(allFollowers(state).map(f => `${f.name}:${f.owner}`).join(), 'Ash:Bram,Herald:');
    });
});

describe('dashboard: needs attention', () => {
    it('flags wounds, full Fatigue, Boons over the scene cap, Obligation, near-full clocks and running fights', () => {
        const keys = attentionItems(state).map(i => i.key);
        for (const k of ['harm2', 'fatigueFull', 'boonsOverScene', 'obligationOver', 'clockNearFull', 'encounterRunning']) assert(keys.includes(k), `missing ${k}`);
        assertEqual(attentionItems(state)[0].level, 'danger');
    });
    it('is quiet when nothing needs doing', () => {
        assertEqual(attentionItems({ characters: [{ id: 'x', name: 'Calm', body: 2, boons: 1 }] }).length, 0);
    });
});
