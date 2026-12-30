/**
 * Heritage Affinity and Limit (Player's Guide, Peoples: Mechanics).
 *
 * - Affinity (+1 Position): one Attribute and one Skill. A roll using either
 *   improves Position one step (using both is still one step).
 * - Limit (-1 Position): one Attribute. A roll using it worsens Position one step.
 * - A roll touching both cancels. A heritage shift never becomes dice: at
 *   Dominant an Affinity does nothing, at Desperate a Limit does nothing.
 * - Humans: Affinity on any Skill in which they have no ranks; no Limit.
 * - Branches (Mazereth, Umbral Kin...) roll as the people they come from.
 * - Most peoples in Peoples and Cultures have an Affinity and Limit that depend
 *   on the scene. `when` names the rolls it might touch: those get a reminder in
 *   the note and no step, because only the table knows if it applies.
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

    // Peoples and Cultures I: these use another people's baseline
    'umbral-kin': { as: 'aelaerem' }, mazereth: { as: 'aelinnel' }, 'archive-keepers': { as: 'aelinnel' },
    'winged-kin': { as: 'aelinnel' }, 'sundered-elves': { as: 'lethai-thora' },
    // Peoples and Cultures I: the three oaths of the Lethai-ar
    'web-sworn': { affinity: { skill: 'insight' }, up: 'Insight, or tracing a network of people', down: 'Body when acting without preparation', when: { down: { attr: 'body' } } },
    'coil-sworn': { affinity: { skill: 'endurance' }, up: 'Endurance, or anything to do with toxins', down: 'Presence with anyone who knew you before your last shedding', when: { down: { attr: 'presence' } } },
    'shade-sworn': { affinity: { skill: 'stealth' }, up: 'Stealth, or going unremarked where you are entitled to be', down: 'Presence in daylight, or in a room told you are coming', when: { down: { attr: 'presence' } } },
    // Peoples and Cultures II
    ostkin: { affinity: { skill: 'endurance' }, up: 'Endurance, or acting as a go-between', down: "Presence in an assembly that is formally one people's", when: { down: { attr: 'presence' } } },
    ghyll: { up: 'Athletics in confined ground, or finding a way through', down: 'Presence with a chartered authority', when: { up: { skills: ['athletics'] }, down: { attr: 'presence' } } },
    kuvani: { up: 'Insight for anything seen from height or distance, or reading weather', down: 'Body when required to stay in one place', when: { up: { skills: ['insight'] }, down: { attr: 'body' } } },
    ashen: { up: 'Stealth or Deception where nobody knows who you are', down: 'any roll that depends on being formally recognized', when: { up: { skills: ['stealth', 'deception'] } } },
    // Peoples and Cultures III
    pereshi: { up: 'Craft at a forge, kiln or furnace, or resisting heat', down: 'Body in genuine cold', when: { up: { skills: ['craft'] }, down: { attr: 'body' } } },
    tideborn: { up: 'Endurance in or under water, or working by touch in the dark', down: 'Athletics on dry land over a long day', when: { up: { skills: ['endurance'] }, down: { skills: ['athletics'] } } },
    unledgered: { up: 'Craft or Insight where a record is falsified, lost or destroyed', down: 'Presence in a chartered Aeler hall', when: { up: { skills: ['craft', 'insight'] }, down: { attr: 'presence' } } },
    brasswrought: { up: 'Endurance against poison, exposure or exhaustion', down: 'healing or Arcana performed on you by anyone not of the Forge', when: { up: { skills: ['endurance'] } } },
    // Peoples and Cultures IV
    trow: { up: 'Insight to notice a threshold, an omission, or a change in a bargain', down: 'relying on being overlooked in a crowded public place', when: { up: { skills: ['insight'] }, down: { skills: ['stealth', 'deception'] } } },
};

/** Beastfolk, Dragonfolk and Others have a move of their own in place of an Affinity and Limit. */
const MOVES = {
    beastfolk: '+1 die once per scene when you act on your Instinct • No Affinity or Limit',
    dragonfolk: '+1 die once per scene when you invoke your Echo • No Affinity or Limit',
    others: '+1 die when you act on your Liminal Axis • No Affinity or Limit',
};
const traitsOf = id => (HERITAGE_TRAITS[id]?.as ? HERITAGE_TRAITS[HERITAGE_TRAITS[id].as] : HERITAGE_TRAITS[id]) || null;

const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';

/** Plain-language Affinity / Limit for a heritage id. */
export function heritageSummary(id) {
    if (id === 'human') return 'Affinity: any Skill you have no ranks in • No Limit';
    if (id === 'mixed') return "Affinity: one parent's • Limit: the other's";
    if (MOVES[id]) return MOVES[id];
    const t = traitsOf(id);
    if (t?.up) return `Affinity: ${t.up} • Limit: ${t.down}`;
    return t ? `Affinity: ${cap(t.affinity.attr)} or ${cap(t.affinity.skill)} • Limit: ${cap(t.limit)}` : '';
}

function traitsFor(char) {
    if (!char) return null;
    if (char.heritage === 'mixed') {
        return char.heritageAffinity || char.heritageLimit ? { affinity: char.heritageAffinity || {}, limit: char.heritageLimit || '' } : null;
    }
    return traitsOf(char.heritage);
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
    const t = traitsFor(char), touches = w => !!w && (w.attr === attrKey || !!w.skills?.includes(skillKey));
    if (touches(t?.when?.up)) return { steps: 0, note: `Heritage: +1 step if this is ${t.up}` };
    if (touches(t?.when?.down)) return { steps: 0, note: `Heritage: −1 step if this is ${t.down}` };
    return { steps: 0, note: '' };
}

const LADDER = ['desperate', 'controlled', 'dominant'];
/** Apply a heritage step to a Position without overflowing into dice. */
export function applyHeritage(position, steps) {
    const i = LADDER.indexOf(position);
    if (i < 0 || !steps) return position;
    return LADDER[Math.max(0, Math.min(2, i + steps))];
}
