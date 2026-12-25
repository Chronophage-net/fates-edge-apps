// Weapon tags: Player's Guide, Weapon Tags (optional, at most two, no XP).
// Hafted and Infighting change dice by range; the rest are applied by hand.

export const MAX_WEAPON_TAGS = 2;

export const WEAPON_TAGS = [
    { id: 'Hafted', desc: 'A Light or Medium weapon threatens Reach, at +0d.' },
    { id: 'Infighting', desc: 'No penalty at Close; a Heavy weapon loses its −1d there.' },
    { id: 'Accurate', desc: '+1 die when you Aim.' },
    { id: 'Brutal', desc: '+1 Effect on a hit, but each 1 rolled gives the GM an extra SB.' },
    { id: 'Hook', desc: 'On a hit, you may worsen the target’s Position one step instead of taking extra Effect.' },
    { id: 'Tripping', desc: 'On a hit, you may lower the Harm by 1 to knock the target Prone as well.' },
    { id: 'Concealable', desc: 'Easy to carry hidden; drawing it costs nothing.' },
    { id: 'Quickdraw', desc: '+1 die on the first attack you make in a scene.' },
    { id: 'Two-Handed', desc: 'Needs both hands; cannot be used with a shield.' },
    { id: 'Off-Hand', desc: 'With a weapon in each hand, +1 die to one attack per round.' },
];

// Older sheets may carry the names these two tags had before the book renamed them.
const RENAMED = { Reach: 'Hafted', Close: 'Infighting' };

export function normalizeWeaponTags(tags) {
    const known = new Set(WEAPON_TAGS.map(t => t.id));
    const list = (Array.isArray(tags) ? tags : []).map(t => RENAMED[t] || t).filter(t => known.has(t));
    return [...new Set(list)].slice(0, MAX_WEAPON_TAGS);
}

/** The dice a melee weapon gets at a band once its tags are counted. */
export function taggedRangeBonus(weaponClass, range, bonus, tags) {
    const has = normalizeWeaponTags(tags);
    if (range === 'reach' && has.includes('Hafted') && (weaponClass === 'light' || weaponClass === 'medium')) return 0;
    if (range === 'close' && has.includes('Infighting') && weaponClass === 'heavy') return Math.max(0, bonus);
    return bonus;
}
