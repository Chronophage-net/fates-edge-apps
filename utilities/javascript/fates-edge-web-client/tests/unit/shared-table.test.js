import { describe, it, assertEqual, assertTrue } from '../runner.js';
import { tableRoster, fromRoom } from '../../js/core/share-status.js';
import { endSceneFor, sceneEndChanges } from '../../js/core/scene-end.js';

const names = list => list.map(c => c.name).join(',');

describe('Shared table roster', () => {
    it('keeps the players\' characters beside the GM\'s own', () => {
        const room = [fromRoom({ name: 'Ada', boons: 1 })];
        assertEqual(names(tableRoster(room, [])), 'Ada');
        assertEqual(names(tableRoster(room, [{ id: 'v', name: 'Villain' }])), 'Ada,Villain');
        assertEqual(names(tableRoster(null, [{ id: 'v', name: 'Villain' }])), 'Villain');
    });
    it('shows a shared character from this device\'s sheet, and any other from the room', () => {
        const room = [fromRoom({ name: 'Ada', boons: 1 })];
        const mine = [{ id: 'a1', name: 'ada', boons: 3 }];
        assertEqual(tableRoster(room, mine, ['Ada'])[0].boons, 3);
        const other = tableRoster(room, mine)[0];
        assertEqual(other.boons, 1);
        assertEqual(other.id, 'a1', 'a selection survives');
    });
    it('reads the server\'s capitalized attributes and gives a steady id', () => {
        const c = fromRoom({ name: 'Ada', attributes: { Body: 3, Wits: 4, Spirit: 1, Presence: 2 } });
        assertEqual([c.body, c.wits, c.spirit, c.presence].join(), '3,4,1,2');
        assertEqual(c.id, fromRoom({ name: 'Ada' }).id);
    });
});

describe('Scene end', () => {
    it('trims Boons to 2 and brings back only once-per-scene talents', () => {
        const talentUses = { overreach: { spent: true, scope: 'once-scene' }, luck: { spent: true, scope: 'once-session' } };
        const change = sceneEndChanges({ boons: 4, talentUses });
        assertEqual(change.boons, 2);
        assertTrue(!change.talentUses.overreach && !!change.talentUses.luck);
        assertEqual(sceneEndChanges({}).boons, 0);
        assertEqual(endSceneFor([{ boons: 4 }, { boons: 1 }]), 2);
    });
});
