import { describe, it, assertEqual, assertTrue, assertFalse } from '../runner.js';
import {
    customRite, beginRite, advance, resolveTask, resolveWorking, spendStoryBeat,
    interruptionLands, overlongInterval, beginCulmination, workingPosition,
    lendResonance, closeEarly, anchorStopsLeft, currentStage, DEFAULT_PROCEDURE
} from '../../js/features/spellcraft/greater-rites-rules.js';

const rite = () => customRite({
    name: 'Test Seal', dvs: [3, 4, 4, 5],
    resonances: ['Sealed Gate', 'Mykkiel'], concord: ['Sealed Gate', 'the Traveler']
});

describe('Greater Rites: the Unraveling', () => {
    it('starts empty at 8, or 2 higher for a Liturgy learned wrong', () => {
        assertEqual(beginRite(rite()).unraveling, 0);
        assertEqual(beginRite(rite()).max, 8);
        assertEqual(beginRite(rite(), { liturgyMiss: true }).unraveling, 2);
        assertEqual(beginRite(rite(), { echoOfClosing: true }).unraveling, 2);
    });
    it('skips the first stage where a completed rite left its Echo', () => {
        assertEqual(beginRite(rite(), { echoOfRite: true }).stageIndex, 1);
    });
    it('unravels the rite when the timer fills', () => {
        const s = advance(beginRite(rite()), 8);
        assertEqual(s.status, 'unraveled');
        assertEqual(s.unraveling, 8);
    });
    it('lets each Anchor stop one segment a stage', () => {
        let s = beginRite(rite(), { anchors: 2 });
        s = advance(s, 2, { anchors: 2 });
        assertEqual(s.unraveling, 0);
        assertEqual(anchorStopsLeft(s), 0);
        s = advance(s, 1, { anchors: 1 });
        assertEqual(s.unraveling, 1);
        s = resolveWorking(s, 'success');
        assertEqual(anchorStopsLeft(s), 2);
    });
    it('counts only one Story Beat a stage toward the Unraveling', () => {
        const first = spendStoryBeat(beginRite(rite()));
        assertTrue(first.allowed);
        assertEqual(first.state.unraveling, 1);
        const second = spendStoryBeat(first.state);
        assertFalse(second.allowed);
        assertEqual(second.state.unraveling, 1);
    });
    it('advances 2 for a landed interruption and 1 for an overlong interval', () => {
        assertEqual(interruptionLands(beginRite(rite())).unraveling, 2);
        assertEqual(overlongInterval(beginRite(rite())).unraveling, 1);
    });
});

describe('Greater Rites: Tasks and Workings', () => {
    it('costs a Task Partial 1 segment unless the Task names its own cost', () => {
        assertEqual(resolveTask(beginRite(rite()), 'partial').unraveling, 1);
        assertEqual(resolveTask(beginRite(rite()), 'partial', { namedCost: true }).unraveling, 0);
        assertEqual(resolveTask(beginRite(rite()), 'miss').unraveling, 1);
    });
    it('completes the stage on a Success or Partial and holds it on a Miss', () => {
        let s = resolveWorking(beginRite(rite()), 'success');
        assertEqual(s.stageIndex, 1);
        s = resolveWorking(s, 'partial', { gmChoice: 'cost' });
        assertEqual(s.stageIndex, 2);
        assertEqual(s.unraveling, 0);
        s = resolveWorking(s, 'miss');
        assertEqual(s.stageIndex, 2);
        assertEqual(s.unraveling, 2);
        s = resolveWorking(s, 'partial');
        assertEqual(s.stageIndex, 3);
        assertEqual(s.unraveling, 3);
    });
    it('completes the rite with the Culmination', () => {
        let s = beginRite(rite());
        for (let i = 0; i < 4; i++) s = resolveWorking(s, 'success');
        assertEqual(s.status, 'complete');
    });
    it('unravels rather than completes when a Culmination Partial fills the timer', () => {
        let s = beginRite(rite());
        for (let i = 0; i < 3; i++) s = resolveWorking(s, 'success');
        s = advance(s, 7);
        s = resolveWorking(s, 'partial');
        assertEqual(s.status, 'unraveled');
    });
});

describe('Greater Rites: the Hour', () => {
    const atCulmination = (opts) => {
        let s = beginRite(rite(), opts);
        for (let i = 0; i < 3; i++) s = resolveWorking(s, 'success');
        return s;
    };
    it('advances 2 when the Culmination begins outside the Hour, once', () => {
        let s = beginCulmination(atCulmination({ inHour: false }));
        assertEqual(s.unraveling, 2);
        s = beginCulmination(s);
        assertEqual(s.unraveling, 2);
        assertEqual(beginCulmination(atCulmination({})).unraveling, 0);
    });
    it('begins the Culmination when its Working is rolled first', () => {
        const s = resolveWorking(atCulmination({ inHour: false }), 'success');
        assertEqual(s.status, 'complete');
        assertEqual(s.unraveling, 2);
    });
    it('lifts the Culmination one step of Position, never past Controlled', () => {
        const s = atCulmination({});
        assertEqual(workingPosition(s, 'desperate'), 'controlled');
        assertEqual(workingPosition(s, 'controlled'), 'controlled');
        assertEqual(workingPosition(s, 'dominant'), 'dominant');
        assertEqual(workingPosition(beginRite(rite()), 'desperate'), 'desperate');
        assertEqual(workingPosition(atCulmination({ inHour: false }), 'desperate'), 'desperate');
    });
});

describe('Greater Rites: lending a Resonance', () => {
    it('gives +2 dice for 2 Obligation, 3 in the Culmination, +1 for an unlisted Patron', () => {
        const r = lendResonance(beginRite(rite()), { member: 'Asha', patron: 'Mykkiel' });
        assertTrue(r.allowed);
        assertEqual(r.dice, 2);
        assertEqual(r.obligation, 2);
        const u = lendResonance(beginRite(rite()), { member: 'Asha', patron: 'Thrysos' });
        assertEqual(u.dice, 1);
        let s = beginRite(rite());
        for (let i = 0; i < 3; i++) s = resolveWorking(s, 'success');
        assertEqual(lendResonance(s, { member: 'Asha', patron: 'Mykkiel' }).obligation, 3);
    });
    it('lets each member lend once per rite, and one Resonance per roll', () => {
        let r = lendResonance(beginRite(rite()), { member: 'Asha', patron: 'Mykkiel' });
        assertFalse(lendResonance(r.state, { member: 'Bren', patron: 'Sealed Gate' }).allowed);
        const next = resolveWorking(r.state, 'success');
        assertFalse(lendResonance(next, { member: 'asha', patron: 'Sealed Gate' }).allowed);
        assertTrue(lendResonance(next, { member: 'Bren', patron: 'Sealed Gate' }).allowed);
        const missed = resolveWorking(r.state, 'miss');
        assertTrue(lendResonance(missed, { member: 'Bren', patron: 'Sealed Gate' }).allowed);
    });
    it('strains the circle once when the second Concord Patron lends, and completes in Concord', () => {
        let s = lendResonance(beginRite(rite()), { member: 'Asha', patron: 'The Sealed Gate' }).state;
        assertEqual(s.unraveling, 0);
        s = resolveWorking(s, 'success');
        s = lendResonance(s, { member: 'Bren', patron: 'Traveler' }).state;
        assertEqual(s.unraveling, DEFAULT_PROCEDURE.concordSecondLendAdvance);
        for (let i = 0; i < 3; i++) s = resolveWorking(s, 'success');
        assertEqual(s.status, 'complete');
        assertTrue(s.inConcord);
    });
});

describe('Greater Rites: closing early', () => {
    it('closes between stages, but not once the Culmination has begun', () => {
        const c = closeEarly(resolveWorking(beginRite(rite()), 'success'));
        assertTrue(c.allowed);
        assertEqual(c.state.status, 'closed');
        let s = beginRite(rite());
        for (let i = 0; i < 3; i++) s = resolveWorking(s, 'success');
        s = beginCulmination(s);
        assertTrue(currentStage(s).culmination);
        assertFalse(closeEarly(s).allowed);
    });
});
