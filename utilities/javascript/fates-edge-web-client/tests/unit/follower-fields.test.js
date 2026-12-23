import { describe, it, assertEqual, assertTrue, assertFalse } from '../runner.js';
import {
    normalizeFollower, followerLimit, followerLimitCheck, countedFollowers,
    followerPassiveActive, followerIssues,
} from '../../js/features/characters/creation-rules.js';
import { followerRowHTML, readFollowerRow, followerLimitHTML, followerSummary } from '../../js/features/characters/follower-row.js';
import { TIERS } from '../../js/core/tiers.js';
import { attentionItems } from '../../js/features/dashboard/summary.js';

describe('Followers: Tier + 1 limit (SRD 14)', () => {
    it('allows two at Tier I up to six at Tier V', () => {
        assertEqual(followerLimit('I'), 2);
        assertEqual(followerLimit('III'), 4);
        assertEqual(followerLimit('V'), 6);
        assertEqual(followerLimit(2), 3);
        assertEqual(followerLimit({ tier: 'IV' }), 5);
        assertEqual(followerLimit('nonsense'), 2);
    });
    it('matches the TIERS table', () => {
        for (const t of TIERS) assertEqual(t.maxFollowers, followerLimit(t.tier), `Tier ${t.tier}`);
    });
    it('does not count delegated or Trust Followers', () => {
        const list = [{ name: 'a' }, { name: 'b', keptBy: 'self' }, { name: 'c', keptBy: 'delegated' }, { name: 'd', keptBy: 'trust' }];
        assertEqual(countedFollowers(list).length, 2);
        assertEqual(followerLimitCheck(list, 'I').over, 0);
        assertEqual(followerLimitCheck([...list, { name: 'e' }], 'I').over, 1);
        assertEqual(followerLimitCheck([...list, { name: 'e' }], 'II').over, 0);
    });
});

describe('Followers: fields', () => {
    it('fills defaults and keeps unknown fields', () => {
        const f = normalizeFollower({ name: ' Pip ', cap: 9, extra: 7 });
        assertEqual(f.name, 'Pip'); assertEqual(f.cap, 5); assertEqual(f.role, 'Follower');
        assertEqual(f.loyalty, 'faithful'); assertEqual(f.fitness, 'ready'); assertEqual(f.keptBy, 'self');
        assertEqual(f.skill, ''); assertEqual(f.extra, 7);
    });
    it('drops what the Cap cannot carry', () => {
        const f = normalizeFollower({ name: 'Hound', cap: 1, specialty: 'Scout', guardian: true, armorStep: 2, secondSkill: 'lore', skill: 'stealth' });
        assertEqual(f.specialty, ''); assertFalse(f.guardian); assertEqual(f.armorStep, 0); assertEqual(f.secondSkill, '');
        assertEqual(f.skill, 'stealth');
        const g = normalizeFollower({ name: 'Sergeant', cap: 3, specialty: 'Shieldbearer', guardian: true, armorStep: 2 });
        assertEqual(g.specialty, 'Shieldbearer'); assertTrue(g.guardian); assertEqual(g.armorStep, 2);
    });
    it('rejects skills that are not one of the twelve', () => {
        assertEqual(normalizeFollower({ skill: 'cooking' }).skill, '');
    });
    it('names the rule problems', () => {
        const issues = followerIssues({ cap: 1, specialty: 'Scout', guardian: true, secondSkill: 'lore' });
        assertTrue(issues.includes('no-skill'));
        assertTrue(issues.includes('specialty-cap'));
        assertTrue(issues.includes('guardian-cap'));
        assertTrue(issues.includes('second-skill-cap'));
        assertTrue(followerIssues({ cap: 2, skill: 'lore', secondSkill: 'lore' }).includes('second-skill-same'));
        assertEqual(followerIssues({ cap: 3, skill: 'lore', specialty: 'Scribe' }).length, 0);
    });
});

describe('Followers: passive die', () => {
    it('applies while Faithful or Devoted and Ready, with a skill recorded', () => {
        assertTrue(followerPassiveActive({ skill: 'stealth' }));
        assertTrue(followerPassiveActive({ skill: 'stealth', loyalty: 'devoted' }));
        assertFalse(followerPassiveActive({ skill: 'stealth', loyalty: 'strained' }));
        assertFalse(followerPassiveActive({ skill: 'stealth', fitness: 'hurt' }));
        assertFalse(followerPassiveActive({}));
    });
});

describe('Followers: row round trip', () => {
    it('reads back what it wrote, keeping fields it does not edit', () => {
        const original = { name: 'Mara', role: 'Scout', cap: 3, skill: 'stealth', secondSkill: 'athletics', loyalty: 'strained', fitness: 'hurt', specialty: 'Scout', guardian: true, armorStep: 2, keptBy: 'delegated', notes: 'Owes a debt', harm: 1 };
        const html = followerRowHTML('ce', 0, original);
        const attr = cls => {
            const m = html.match(new RegExp(`class="ce-follower-${cls}"[^>]*?value="([^"]*)"`));
            return m ? m[1] : '';
        };
        const selected = cls => {
            const block = html.split(`class="ce-follower-${cls}"`)[1] || '';
            const m = block.split('</select>')[0].match(/<option value="([^"]*)" selected/);
            return m ? m[1] : '';
        };
        const values = {
            name: attr('name'), role: attr('role'), notes: attr('notes'), specialty: attr('specialty'), 'armor-step': attr('armor-step'),
            cap: selected('cap'), skill: selected('skill'), 'second-skill': selected('second-skill'),
            loyalty: selected('loyalty'), fitness: selected('fitness'), 'kept-by': selected('kept-by'),
        };
        const row = {
            dataset: { original: JSON.stringify(original) },
            querySelector(sel) {
                const cls = sel.replace('.ce-follower-', '');
                if (cls === 'guardian') return { checked: /class="ce-follower-guardian" checked/.test(html) };
                return cls in values ? { value: values[cls] } : null;
            },
        };
        const back = readFollowerRow(row, 'ce');
        for (const k of ['name', 'role', 'cap', 'skill', 'secondSkill', 'loyalty', 'fitness', 'specialty', 'guardian', 'armorStep', 'keptBy', 'notes', 'harm']) {
            assertEqual(back[k], original[k], k);
        }
    });
    it('limits the Cap choices at creation', () => {
        const html = followerRowHTML('wz', 0, { name: 'x', cap: 5 }, { maxCap: 3, removeClass: 'wizard-remove-btn' });
        assertFalse(html.includes('Cap 4'));
        assertTrue(html.includes('<option value="3" selected'));
    });
    it('reports the count and warns when over', () => {
        assertTrue(followerLimitHTML([{ name: 'a' }, { name: 'b', keptBy: 'trust' }], 'I').includes('1 of 2'));
        assertTrue(followerLimitHTML([{ name: 'a' }, { name: 'b' }, { name: 'c' }], 'I').includes('⚠'));
        assertTrue(followerSummary({ name: 'Hound', cap: 1, skill: 'stealth' }).startsWith('Hound (Cap 1'));
    });
});

describe('Followers: dashboard', () => {
    it('flags a PC over Tier + 1', () => {
        const three = [{ name: 'a' }, { name: 'b' }, { name: 'c' }];
        const over = attentionItems({ characters: [{ id: '1', name: 'Ada', totalXp: 32, followers: three }] });
        assertTrue(over.some(i => i.key === 'followersOver' && i.value === 3 && i.cap === 2));
        const ok = attentionItems({ characters: [{ id: '1', name: 'Ada', totalXp: 32, followers: [...three.slice(0, 2), { name: 'c', keptBy: 'delegated' }] }] });
        assertFalse(ok.some(i => i.key === 'followersOver'));
    });
});
