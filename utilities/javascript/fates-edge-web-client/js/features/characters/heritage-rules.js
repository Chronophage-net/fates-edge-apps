/**
 * Heritage Affinity and Limit (Player's Guide, Peoples: Mechanics).
 *
 * - Affinity (+1 Position): a people's way of going about things, and one Skill
 *   it practices. Using both is still one step.
 * - Limit (-1 Position): going about it against the grain.
 * - A roll touching both cancels. A heritage shift never becomes dice: at
 *   Dominant an Affinity does nothing, at Desperate a Limit does nothing.
 * - Only the table knows how somebody goes about a thing, so the player says so
 *   on the roll: `stance` is 'with', 'against' or nothing. The Skill is automatic.
 * - Humans: their Skill is any in which they have no ranks.
 * - Lethai-al and Lethai-thora: a Gift (Peoples and Cultures I) takes the place of
 *   the one Skill, and brings a Skill of its own to the Limit. The Bridge-Born
 *   have both Gifts and neither loss.
 * - Branches (Mazereth, Umbral Kin...) roll as the people they come from.
 * - Most peoples in Peoples and Cultures have an Affinity and Limit that depend
 *   on the scene. `when` names the rolls they might touch: those get a reminder
 *   in the note until the player picks a stance.
 * - Mixed heritage: the character records whose way it follows and which Skill
 *   (heritageAffinity: {way: peopleId, skill}), and whose Limit (heritageLimit: peopleId).
 */
const GIFTS = {
    'gift-body': { name: 'Gift of the Body', skills: ['melee', 'athletics', 'endurance'], loses: 'lore' },
    'gift-mind': { name: 'Gift of the Mind', skills: ['lore', 'insight', 'arcana'], loses: 'athletics' },
    'gift-both': { name: 'both Gifts', skills: ['melee', 'athletics', 'endurance', 'lore', 'insight', 'arcana'], loses: '' },
};

/** The Gifts a Mixed heritage can take in place of a Skill: [id, name]. */
export const GIFT_CHOICES = ['gift-body', 'gift-mind'].map(id => [id, GIFTS[id].name]);

const hasTalent = (char, name) => (char?.talents || []).some(t => String(typeof t === 'string' ? t : t?.name || '').startsWith(name));
const bridgeBorn = char => hasTalent(char, 'Bridge-Born Birthright');
/** Worn Smooth (2 XP): they've learned to work across the grain, so the Limit costs nothing. */
const wornSmooth = char => hasTalent(char, 'Worn Smooth');

export const HERITAGE_TRAITS = {
    human: { name: 'Human', affinity: { skill: 'untrained' }, way: 'making an old thing new', limit: 'leaning on what’s older than living memory' },
    aelaerem: { name: 'Aelaerem', affinity: { skill: 'stealth' }, way: 'working through table, guest and threshold', limit: 'treating a host as a stranger' },
    aelinnel: { name: 'Aelinnel', affinity: { skill: 'craft' }, way: 'counting a thing, and finding what was missed', limit: 'taking a thing whole, on trust' },
    aeler: { name: 'Aeler', affinity: { skill: 'craft' }, way: 'giving a promise a body (cord, mark, witness)', limit: 'relying on a bare word' },
    'lethai-al': { name: 'Lethai-al', affinity: { skill: 'gift-body' }, way: 'dealing with the land as a party present', limit: 'dealing with living land as property' },
    'lethai-thora': { name: 'Lethai-thora', affinity: { skill: 'gift-mind' }, way: 'giving a claim its history and its argument', limit: 'acting on a feeling as it stands' },
    'lethai-ar': { name: 'Lethai-ar', affinity: { skill: 'deception' }, way: 'finding the room inside an oath’s wording', limit: 'setting an oath aside' },
    ykrul: { name: 'Ykrul', affinity: { skill: 'endurance' }, way: 'naming a hard truth and standing in it', limit: 'hiding what’s true to keep the peace' },
    narethi: { name: 'Narethi', affinity: { skill: 'arcana' }, way: 'showing rather than saying, or letting silence carry the meaning', limit: 'relying on words alone' },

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

const skillText = s => {
    if (s === 'untrained') return 'any Skill you have no ranks in';
    const gift = GIFTS[s], names = gift?.skills.map(cap);
    return gift ? `any roll using ${names.slice(0, -1).join(', ')} or ${names.at(-1)} (${gift.name})` : `any roll using ${cap(s)}`;
};
const limitText = t => [t.limit, GIFTS[t.affinity?.skill]?.loses && skillText(GIFTS[t.affinity.skill].loses)].filter(Boolean).join(', or ');

/** The core peoples, for a Mixed heritage to choose from: [id, name]. */
export const CORE_PEOPLES = Object.entries(HERITAGE_TRAITS).filter(([, t]) => t.way).map(([id, t]) => [id, t.name]);

/** Plain-language Affinity / Limit for a heritage id. */
export function heritageSummary(id) {
    if (id === 'mixed') return "Affinity: one parent's • Limit: the other's";
    if (MOVES[id]) return MOVES[id];
    const t = traitsOf(id);
    if (t?.up) return `Affinity: ${t.up} • Limit: ${t.down}`;
    return t ? `Affinity: ${t.way}, or ${skillText(t.affinity.skill)} • Limit: ${limitText(t)}` : '';
}

/** The same for a character, with a Mixed heritage's own choices filled in. */
export function characterHeritageSummary(char) {
    const smooth = wornSmooth(char) && hasStance(char) ? ' (Worn Smooth: no penalty)' : '';
    if (char?.heritage !== 'mixed') return heritageSummary(char?.heritage) + smooth;
    const t = traitsFor(char);
    if (!t) return heritageSummary('mixed');
    const affinity = [t.way, t.affinity.skill && skillText(t.affinity.skill)].filter(Boolean).join(', or ');
    return `Affinity: ${affinity || '—'} • Limit: ${limitText(t) || '—'}${smooth}`;
}

function traitsFor(char) {
    if (!char) return null;
    if (char.heritage === 'mixed') {
        const way = HERITAGE_TRAITS[char.heritageAffinity?.way]?.way || '', limit = HERITAGE_TRAITS[char.heritageLimit]?.limit || '';
        const skill = bridgeBorn(char) ? 'gift-both' : char.heritageAffinity?.skill || '';
        return way || skill || limit ? { affinity: { skill }, way, limit } : null;
    }
    return traitsOf(char.heritage);
}

/** Does this character have a way, or a Limit, for the player to call on? */
export function hasStance(char) {
    const t = traitsFor(char);
    return !!t && !!(t.way || t.limit || t.up || t.down);
}

/**
 * Net heritage step for a roll: +1, -1 or 0.
 * @param {'with'|'against'|''} [stance] how the player says they're going about it
 * @returns {{steps:number, note:string}}
 */
export function heritageShift(char, attrKey, skillKey, stance = '') {
    const t = traitsFor(char);
    if (!t || !attrKey) return { steps: 0, note: '' };
    const attr = String(attrKey).toLowerCase(), skill = t.affinity?.skill, gift = GIFTS[skill];
    const practiced = !!skillKey && (skill === 'untrained' ? !(Number(char.skills?.[skillKey]) > 0) : gift ? gift.skills.includes(skillKey) : skillKey === skill);
    const affinity = practiced || (stance === 'with' && !!(t.way || t.up));
    const smooth = wornSmooth(char);
    const limit = !smooth && ((stance === 'against' && !!(t.limit || t.down)) || (!!skillKey && gift?.loses === skillKey));
    if (affinity && limit) return { steps: 0, note: 'Heritage: Affinity and Limit cancel' };
    if (affinity) return { steps: 1, note: 'Heritage Affinity: +1 step' };
    if (limit) return { steps: -1, note: 'Heritage Limit: −1 step' };
    if (smooth && stance === 'against') return { steps: 0, note: 'Heritage Limit: Worn Smooth, no penalty' };
    const touches = w => !!w && (w.attr === attr || !!w.skills?.includes(skillKey));
    if (touches(t.when?.up)) return { steps: 0, note: `Heritage: +1 step if this is ${t.up}` };
    if (!smooth && touches(t.when?.down)) return { steps: 0, note: `Heritage: −1 step if this is ${t.down}` };
    return { steps: 0, note: '' };
}

const LADDER = ['desperate', 'controlled', 'dominant'];
/** Apply a heritage step to a Position without overflowing into dice. */
export function applyHeritage(position, steps) {
    const i = LADDER.indexOf(position);
    if (i < 0 || !steps) return position;
    return LADDER[Math.max(0, Math.min(2, i + steps))];
}
