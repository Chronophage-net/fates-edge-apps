import { describe, it, assertEqual } from '../runner.js';
import { cellDistance, cellsToBand, leftCloseOf, columnLabel } from '../../js/features/whiteboard/modules/range.js';

describe('whiteboard: range bands', () => {
    it('measures in cells, diagonals counting one', () => {
        assertEqual(cellDistance({ x: 0, y: 0 }, { x: 80, y: 80 }, 40), 2);
        assertEqual(cellDistance({ x: 0, y: 0 }, { x: 120, y: 40 }, 40), 3);
    });
    it('maps cells to Close, Near, Reach, Far and Absent, with table overrides', () => {
        assertEqual([0, 1, 2, 3, 7, 13].map(c => cellsToBand(c)).join(','), 'close,close,near,reach,far,absent');
        assertEqual(cellsToBand(4, { bandCells: { close: 1, near: 3, reach: 5, far: 20 } }), 'reach');
    });
    it('flags leaving an enemy’s Close range, not an ally’s', () => {
        const hero = { id: 'h', faction: 'ally', x: 160, y: 0 };
        const tokens = [hero, { id: 'o', faction: 'enemy', x: 40, y: 0, label: 'Orc' }, { id: 'a', faction: 'ally', x: 40, y: 40 }];
        assertEqual(leftCloseOf(hero, { x: 80, y: 0 }, tokens, {}, 40).map(t => t.id).join(), 'o');
        assertEqual(leftCloseOf({ ...hero, x: 80 }, { x: 80, y: 40 }, tokens, {}, 40).length, 0);
    });
    it('labels columns past Z', () => {
        assertEqual(columnLabel(0), 'A'); assertEqual(columnLabel(25), 'Z'); assertEqual(columnLabel(26), 'AA');
    });
});

import { trackerBadge } from '../../js/features/whiteboard/modules/combat.js';
describe('whiteboard: tokens linked to the tracker', () => {
    it('shows Resilience, puzzles, PC Harm and who has yet to act', () => {
        assertEqual(trackerBadge({ type: 'adversary', status: 'active', resilience: 2, resilienceMax: 3 }).text, 'R2/3');
        assertEqual(trackerBadge({ type: 'adversary', status: 'defeated', resilienceMax: 3, resilience: 0 }).down, true);
        assertEqual(trackerBadge({ type: 'adversary', status: 'active', puzzle: true }).text, '🧩');
        const pc = trackerBadge({ type: 'player', status: 'active', harm: 1, acted: false });
        assertEqual(pc.text, 'H1'); assertEqual(pc.waiting, true);
        assertEqual(trackerBadge(null), null);
    });
});
