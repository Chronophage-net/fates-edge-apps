/**
 * Heritage Affinity and Limit (Player's Guide, Peoples: Mechanics).
 *
 * - Affinity (+1 Position): one Attribute and one Skill. A roll using either
 *   improves Position one step (using both is still one step).
 * - Limit (-1 Position): one Attribute. A roll using it worsens Position one step.
 * - A roll touching both cancels. A heritage shift never becomes dice: at
 *   Dominant an Affinity does nothing, at Desperate a Limit does nothing.
 * - Humans: Affinity on any Skill in which they have no ranks; no Limit.
 * - Mixed heritage: the character records the parent Affinity and Limit it
 *   chose (heritageAffinity: {attr, skill}, heritageLimit: attr).
 */
export const HERITAGE_TRAITS = {
    aelaerem: { affinity: { attr: 'presence', skill: 'stealth' }, limit: 'body' },
    aelinnel: { affinity: { attr: 'wits', skill: 'craft' }, limit: 'body' },
    aeler: { affinity: { attr: 'body', skill: 'craft' }, limit: 'presence' },
    'lethai-al': { affinity: { attr: 'wits', skill: 'stealth' }, limit: 'presence' },
    'lethai-thora': { affinity: { attr: 'wits', skill: 'lore' }, limit: 'body' },
    'lethai-ar': { affinity: { attr: 'presence', skill: 'deception' }, limit: 'spirit' },
    ykrul: { affinity: { attr: 'body', skill: 'endurance' }, limit: 'presence' },
    narethi: { affinity: { attr: 'spirit', skill: 'arcana' }, limit: 'body' },
};

const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';

/** Plain-language Affinity / Limit for a heritage id. */
export function heritageSummary(id) {
    if (id === 'human') return 'Affinity: any Skill you have no ranks in • No Limit';
    if (id === 'mixed') return "Affinity: one parent's • Limit: the other's";
    const t = HERITAGE_TRAITS[id];
    return t ? `Affinity: ${cap(t.affinity.attr)} or ${cap(t.affinity.skill)} • Limit: ${cap(t.limit)}` : '';
}

function traitsFor(char) {
    if (!char) return null;
    if (char.heritage === 'mixed') {
        return char.heritageAffinity || char.heritageLimit ? { affinity: char.heritageAffinity || {}, limit: char.heritageLimit || '' } : null;
    }
    return HERITAGE_TRAITS[char.heritage] || null;
}

/**
 * Net heritage step for a roll: +1, -1 or 0.
 * @returns {{steps:number, note:string}}
 */
export function heritageShift(char, attrKey, skillKey) {
    if (!char || !attrKey) return { steps: 0, note: '' };
    let affinity = false, limit = false;
    if (char.heritage === 'human') {
        affinity = !!skillKey && !(Number(char.skills?.[skillKey]) > 0);
    } else {
        const t = traitsFor(char);
        if (!t) return { steps: 0, note: '' };
        affinity = attrKey === t.affinity?.attr || (!!skillKey && skillKey === t.affinity?.skill);
        limit = attrKey === t.limit;
    }
    if (affinity && limit) return { steps: 0, note: 'Heritage: Affinity and Limit cancel' };
    if (affinity) return { steps: 1, note: 'Heritage Affinity: +1 step' };
    if (limit) return { steps: -1, note: 'Heritage Limit: −1 step' };
    return { steps: 0, note: '' };
}

const LADDER = ['desperate', 'controlled', 'dominant'];
/** Apply a heritage step to a Position without overflowing into dice. */
export function applyHeritage(position, steps) {
    const i = LADDER.indexOf(position);
    if (i < 0 || !steps) return position;
    return LADDER[Math.max(0, Math.min(2, i + steps))];
}
