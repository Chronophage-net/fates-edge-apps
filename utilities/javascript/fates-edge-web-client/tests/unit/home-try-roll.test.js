import { describe, it, assert, assertEqual } from '../runner.js';
import { clampSetup, setupOdds, tryRollHtml, resultHtml, OUTCOME_ROW } from '../../js/features/home/try-roll.js';
import { tableStripHtml } from '../../js/features/home/table-strip.js';

describe('home: try a roll', () => {
    it('keeps the setup inside the rules (1-10 dice, DV 2-5, three Positions)', () => {
        assertEqual(JSON.stringify(clampSetup({ pool: 14, dv: 9, position: 'heroic' })), JSON.stringify({ pool: 10, dv: 3, position: 'controlled' }));
        assertEqual(clampSetup({ pool: 0 }).pool, 1);
    });
    it('shows odds that add up and favour a bigger pool', () => {
        const o = setupOdds({ pool: 4, dv: 3 });
        const total = o.clean + o.sb + o.partial + o.miss;
        assert(total >= 98 && total <= 102, `total ${total}`);
        assert(setupOdds({ pool: 7, dv: 3 }).success > o.success);
        assert(setupOdds({ pool: 4, dv: 3, position: 'dominant' }).success > setupOdds({ pool: 4, dv: 3, position: 'desperate' }).success);
    });
    it('maps every engine outcome onto a row of the Outcome Matrix', () => {
        assertEqual(Object.values(OUTCOME_ROW).join(), 'clean,sb,partial,miss');
    });
    it('describes a Miss with its two Boons', () => {
        const html = resultHtml({ dice: [1, 3, 4], successes: 0, dv: 3, storyBeats: 1, outcomeCode: 'miss' });
        assert(/Miss/.test(html) && /Boons gained: 2/.test(html) && /Story Beats: 1/.test(html));
    });
    it('marks the chosen DV and Position as pressed', () => {
        const html = tryRollHtml({ pool: 5, dv: 4, position: 'dominant' });
        assert(/data-value="4" aria-pressed="true"/.test(html));
        assert(/data-value="dominant" aria-pressed="true"/.test(html));
        assert(/Roll 5 dice/.test(html));
    });
});

describe("home: tonight's table", () => {
    it('stays hidden with no game going', () => {
        assertEqual(tableStripHtml({}), '');
    });
    it('shows a running fight, clocks and what needs attention', () => {
        const html = tableStripHtml({
            characters: [{ id: 'a', name: 'Bram', harm: 2 }],
            timers: [{ id: 't', name: 'Guards <wake>', current: 2, segments: 6 }],
            encounters: [{ id: 'e', title: 'Ambush', trackerSession: { round: 3 } }],
        });
        assert(/Ambush/.test(html) && /round 3/.test(html), 'fight');
        assert(/Guards &lt;wake&gt; 2\/6/.test(html), 'clock escaped');
        assert(/Needs attention: 1/.test(html), 'attention');
        assert(/data-action="resume-encounter" data-id="e"/.test(html), 'resume');
    });
});
