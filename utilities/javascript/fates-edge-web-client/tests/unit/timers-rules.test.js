import { describe, it, assertEqual, assertTrue, assertFalse, assert } from '../runner.js';
import { normalizeTimer, tickAmount, applyTick, fillText, contestRival, loadWarning } from '../../js/features/timers/rules.js';

describe('timers: SRD rules', () => {
    it('ticks 2 on a Clean Success, 1 on a Partial or SB, and can step back', () => {
        assertEqual(tickAmount('clean'), 2); assertEqual(tickAmount('partial'), 1); assertEqual(tickAmount('sb'), 1); assertEqual(tickAmount('back'), -1);
    });
    it('fills once and clamps', () => {
        const t = normalizeTimer({ name: 'Bridge', segments: 4, current: 3, kind: 'threat' });
        assertTrue(applyTick(t, 2).justFilled); assertEqual(t.current, 4);
        assertFalse(applyTick(t, 1).justFilled);
        applyTick(t, -9); assertEqual(t.current, 0);
    });
    it('migrates older timers as active named clocks', () => {
        const t = normalizeTimer({ name: 'Old', segments: 6, current: 2 });
        assertEqual(t.kind, 'clock'); assertTrue(t.active);
    });
    it('says what happens when it fills', () => {
        assertEqual(fillText({ kind: 'threat', consequence: 'The bridge falls' }), 'The bridge falls');
        assertEqual(fillText({ kind: 'progress' }), 'They get what they were working for.');
    });
    it('links contest rivals and warns past three active timers', () => {
        const timers = [{ id: 'a', kind: 'contest', contestWith: 'b' }, { id: 'b', name: 'Them' }];
        assertEqual(contestRival(timers[0], timers).id, 'b');
        const many = [1, 2, 3, 4].map(i => ({ id: String(i), segments: 4, current: 0 }));
        assert(/4 timers/.test(loadWarning(many)));
        assertEqual(loadWarning([...many.slice(0, 3), { segments: 4, current: 0, active: false }]), '');
    });
});

import { renderScene } from '../../js/features/encounters/workspace.js';
describe('timers: shown in the encounter they belong to', () => {
    it('lists the scene’s timers and offers the GM a new one', () => {
        const e = { id: 'e1', title: 'Ambush', adversaries: [] };
        const timers = [{ id: 't', name: 'Reinforcements <b>', kind: 'threat', segments: 6, current: 2, encounterId: 'e1' }, { id: 'u', name: 'Elsewhere', encounterId: 'e2' }];
        const gm = renderScene(e, true, timers);
        assert(gm.includes('Reinforcements &lt;b&gt;')); assert(gm.includes('2/6')); assertFalse(gm.includes('Elsewhere'));
        assert(gm.includes('data-enc-action="add-timer"'));
        assertFalse(renderScene(e, false, timers).includes('data-enc-action="add-timer"'));
    });
});

describe('timers: one store for the tracker and the Timers page', () => {
    it('the tracker no longer keeps its own timer state', async () => {
        const { readFileSync } = await import('node:fs');
        const src = readFileSync(new URL('../../js/features/encounters/combat.js', import.meta.url), 'utf8');
        assertFalse(/let timerSegments|let timerMax|let timerName/.test(src));
        assert(src.includes('function sceneTimers()') && src.includes('migrateSessionTimer'));
    });
});
