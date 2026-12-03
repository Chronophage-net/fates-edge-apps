import { describe, it, assert, assertEqual } from '../runner.js';
import { ensureIds, campaignTimers, clockFor, makeCampaignClock, clockForThreat, clockForOpportunity } from '../../js/features/gm-tools/campaign.js';
import { migrateCampaignTimers, loadWarning, isCampaignTimer } from '../../js/features/timers/rules.js';
import { clocksInPlay, campaignClocks } from '../../js/features/dashboard/summary.js';

describe('GM Tools campaign clocks', () => {
    it('moves old campaign timers into state.timers once', () => {
        const state = { timers: [], campaign: { state: { campaignTimers: [{ name: 'Winter', segments: 6, current: 2 }] } } };
        assertEqual(migrateCampaignTimers(state), 1);
        assertEqual(state.timers.length, 1);
        assertEqual(state.timers[0].scope, 'campaign');
        assertEqual(state.timers[0].current, 2);
        assertEqual(state.campaign.state.campaignTimers.length, 0);
        assertEqual(migrateCampaignTimers(state), 0);
        // An older peer syncing the list back does not duplicate it.
        state.campaign.state.campaignTimers = [{ name: 'Winter', segments: 6, current: 2 }];
        migrateCampaignTimers(state);
        assertEqual(state.timers.length, 1);
    });

    it('keeps campaign clocks out of the three-in-play count and the scene list', () => {
        const scene = [1, 2, 3].map(i => ({ id: `s${i}`, segments: 6, current: 1, active: true }));
        const camp = makeCampaignClock({ name: 'Levy', segments: 8 });
        assert(isCampaignTimer(camp));
        assert(!loadWarning([...scene, camp]));
        assertEqual(clocksInPlay([...scene, camp]).length, 3);
        assertEqual(campaignClocks([...scene, camp]).length, 1);
    });

    it('links a clock to a threat or opportunity', () => {
        const threats = [{ name: 'The duke marches', severity: 'high', description: 'The town burns' }];
        assert(ensureIds(threats, 'threat'));
        assert(!ensureIds(threats, 'threat'));
        const clock = clockForThreat(threats[0]);
        assertEqual(clock.kind, 'threat');
        assertEqual(clock.segments, 4);
        assertEqual(clock.consequence, 'The town burns');
        assertEqual(clockFor([clock], threats[0].id), clock);
        assertEqual(clockFor([clock], 'nope'), null);
        assertEqual(clockForOpportunity({ id: 'o1', name: 'Guild charter' }).kind, 'progress');
    });

    it('lists running campaign clocks before full ones and skips shelved', () => {
        const a = makeCampaignClock({ name: 'A', segments: 4 }); a.current = 4;
        const b = makeCampaignClock({ name: 'B', segments: 4 });
        const c = makeCampaignClock({ name: 'C', segments: 4 }); c.active = false;
        assertEqual(campaignTimers([a, b, c, { id: 'x', segments: 4 }]).map(t => t.name).join(), 'B,A');
    });
});
