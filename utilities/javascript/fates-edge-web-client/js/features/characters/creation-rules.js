/**
 * Character creation rules (Player's Guide, Character Creation), pure.
 *
 * - 32 XP; up to two Bonds and/or Complications in total, any mix, +2 XP
 *   each; maximum 36. Each unresolved starting Complication gives the GM +1
 *   banked SB at the start of every scene.
 * - Attributes 1-5 at new rating x 3; Skills 0-5 at new level x 2.
 * - A Skill cannot be rated above its Attribute (Attribute Limits).
 * - Followers cost Cap^2 XP.
 * - A shield is off-hand: Light or Medium weapon only.
 */
export const SKILL_ATTRIBUTES = {
    melee: 'body', ranged: 'wits', athletics: 'body', stealth: 'wits',
    endurance: 'body', craft: 'wits', sway: 'presence', deception: 'presence',
    performance: 'presence', insight: 'wits', lore: 'wits', arcana: 'wits',
};

/** Starting hooks that count for XP: the first two checked, Bonds and Complications together. */
export function startingHooks(bonds = [], complications = []) {
    const checked = [...bonds.filter(b => b.start).map(() => 'bond'), ...complications.filter(c => c.start).map(() => 'complication')];
    const counted = checked.slice(0, 2);
    return { bonds: counted.filter(k => k === 'bond').length, complications: counted.filter(k => k === 'complication').length, counted: counted.length, extra: Math.max(0, checked.length - 2) };
}

export function startingXp(bonds = [], complications = []) {
    return 32 + startingHooks(bonds, complications).counted * 2;
}

export function followerCost(cap) {
    const c = Math.max(1, Math.min(5, Number(cap) || 1));
    return c * c;
}

/** Skills rated above their Attribute: [{skill, attr, skillValue, attrValue}] */
export function skillCapViolations(d = {}) {
    return Object.entries(SKILL_ATTRIBUTES)
        .map(([skill, attr]) => ({ skill, attr, skillValue: Number(d.skills?.[skill]) || 0, attrValue: Number(d[attr]) || 1 }))
        .filter(v => v.skillValue > v.attrValue);
}

export function shieldConflict(d = {}) {
    return !!d.shieldType && d.shieldType !== 'none' && ['heavy', 'ranged'].includes(d.weaponClass);
}
