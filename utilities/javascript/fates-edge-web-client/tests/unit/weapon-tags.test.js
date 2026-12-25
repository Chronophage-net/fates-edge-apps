import { describe, it, assertEqual, assertTrue, assertFalse } from '../runner.js';
import { WEAPON_TAGS, normalizeWeaponTags } from '../../js/core/weapon-tags.js';
import { collectEquipmentModifiers } from '../../js/core/talent-effects.js';
import { weaponAtRange } from '../../js/features/vtt/combat-rules.js';

describe('weapon tags', () => {
    it('lists Tripping and the book names, and carries old names over', () => {
        assertTrue(WEAPON_TAGS.some(t => t.id === 'Tripping'));
        assertEqual(normalizeWeaponTags(['Reach', 'Close']).join(), 'Hafted,Infighting');
        assertEqual(normalizeWeaponTags(['Reach', 'Hafted', 'Hook', 'Brutal', 'nonsense']).join(), 'Hafted,Hook');
        assertEqual(normalizeWeaponTags(null).length, 0);
    });
    it('lets a hafted Light or Medium weapon threaten Reach at +0d', () => {
        for (const c of ['light', 'medium']) {
            assertTrue(weaponAtRange(c, 'reach').blocked);
            assertEqual(weaponAtRange(c, 'reach', ['Hafted', 'Tripping']).bonus, 0);
            assertFalse(weaponAtRange(c, 'reach', ['Hafted']).blocked);
        }
        assertEqual(weaponAtRange('medium', 'near', ['Hafted']).bonus, 2);
        assertTrue(weaponAtRange('medium', 'far', ['Hafted']).blocked);
        const mods = collectEquipmentModifiers({ weaponClass: 'medium', weaponTags: ['Hafted'], range: 'reach' }, true);
        assertEqual(mods.diceBonus, 0);
        assertFalse(mods.notes[0].includes('out of effective reach'));
        assertEqual(collectEquipmentModifiers({ weaponClass: 'medium', range: 'reach' }, true).diceBonus, -3);
    });
    it('drops the Heavy penalty at Close with Infighting', () => {
        assertEqual(weaponAtRange('heavy', 'close', ['Infighting']).bonus, 0);
        assertEqual(weaponAtRange('light', 'close', ['Infighting']).bonus, 2);
    });
});
