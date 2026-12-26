import { describe, it, assertEqual } from '../runner.js';
import { xpAvailable, xpOffSheet, spendXp } from '../../js/features/spellcraft/path-requirements.js';
import { invokerRiteCost } from '../../js/features/spellcraft/rite-rules.js';
import { completeProject, clearWonderObligation, createProject } from '../../js/features/crafting/projects.js';
import { availableXp } from '../../js/features/crafting/state.js';
import { totalObligation } from '../../js/core/obligation.js';

// Attributes 2/3/2/2 cost 33, Craft 2 costs 6: 39 XP on the sheet.
const maker = extra => ({ id: 'm', body: 2, wits: 3, spirit: 2, presence: 2, skills: { craft: 2 }, totalXp: 60, xpSpent: 0, ...extra });

describe('XP spent off the sheet', () => {
    it('counts the sheet and off-sheet spending once each, everywhere', () => {
        const char = maker();
        assertEqual(xpAvailable(char), 21);
        spendXp(char, 4);
        assertEqual(char.xpOffSheet, 4); assertEqual(char.xpSpent, 43);
        assertEqual(xpAvailable(char), 17); assertEqual(availableXp(char), 17);
        char.skills.lore = 1; // raising the sheet does not refund it
        assertEqual(xpAvailable(char), 15);
    });
    it('recovers off-sheet spending from an older save', () => {
        assertEqual(xpOffSheet(maker({ xpSpent: 44 })), 5);
        assertEqual(xpOffSheet(maker({ xpSpent: 4, crafting: { projects: [{ status: 'complete', cost: 4 }] } })), 4);
        assertEqual(xpOffSheet(maker()), 0);
    });
});

describe('Obligation owed for Wonders', () => {
    const finish = (char, owed) => {
        const p = createProject(char, { kind: 'wonder', name: 'Lantern', tier: 'major' }, 'p');
        p.status = 'ready';
        return completeProject(char, p, owed);
    };
    it('adds to what is owed to Patrons, and overflows into Fatigue', () => {
        const char = maker({ obligation: 0, fatigue: 0 });
        assertEqual(finish(char, 3), 1); // 3 + 2 against Spirit 2 + Presence 2
        assertEqual(char.fatigue, 1); assertEqual(char.obligation, 2);
        assertEqual(totalObligation(char, { patrons: { obligation: { m: { ikasha: 3 } } } }), 5);
    });
    it('clears 1 for an act of service, or for 1 XP', () => {
        const char = maker({ obligation: 2 });
        clearWonderObligation(char, 'service'); assertEqual(char.obligation, 1); assertEqual(xpAvailable(char), 21);
        clearWonderObligation(char, 'xp'); assertEqual(char.obligation, 0); assertEqual(xpAvailable(char), 20);
        let threw = false; try { clearWonderObligation(char, 'service'); } catch { threw = true; } assertEqual(threw, true);
    });
});

describe('a second Patron in the same scene', () => {
    it('marks +1 on the first Rite only', () => {
        const cost = extra => invokerRiteCost({ listedCost: 2, tier: 'Low', spirit: 2, ...extra }).obligation;
        assertEqual(cost(), 1);
        assertEqual(cost({ otherPatronThisScene: true }), 2);
        assertEqual(cost({ otherPatronThisScene: true, priorThisScene: 1 }), 2); // the repeat, not the switch
    });
});
