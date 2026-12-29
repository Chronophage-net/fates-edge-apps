/**
 * Witchcraft rules (the merged Witchcraft book), kept pure for the UI and tests.
 *
 * Quick Working: name a threshold, a layer and a tag; set Position; set the DV
 * by scope (2 subtle, 3 situational, 4 scene-shaping); roll Wits + Lore,
 * Spirit + Insight, Presence + Sway, or Wits + Craft for one made by hand. A plain working pays the book's cost
 * column (a Miss starts a Promise Timer [4] and costs 1 Fatigue or a Condition;
 * a success with SB costs only the complication); an expanded working names one of the Three Prices before the roll
 * and pays it on a success or a partial, never on a Miss.
 *
 * Full Ritual: Spirit + Lore (or Spirit + Insight), DV 3-5 (6 only at Tier IV),
 * a witness, and a price stated before the roll, paid on a success or partial.
 *
 * The Three Prices: Shadow gives the GM 1 SB (it clears when spent); Shame is a
 * Condition; Identity marks 1 Identity Strain on a 4-segment track.
 * Push It, before the roll, once: an extra Shadow for +1 die, an extra Shame
 * for +1 Effect, or 1 Identity Strain for -1 DV (minimum 2).
 * A chosen witness grants +1 Position; hostile scrutiny is +1 DV.
 */

export const SCOPES = {
    subtle: { dv: 2, label: 'Subtle / personal', examples: 'a door sticks or opens; a candle gutters; blur attention' },
    situational: { dv: 3, label: 'Situational', examples: 'a knot tightens; a pursuer slips (hampered); bind a small promise' },
    scene: { dv: 4, label: 'Scene-shaping', examples: 'compel a confession; veil a crowd; make a gathering a threshold' },
};

export const APPROACHES = {
    'wits-lore': { attribute: 'wits', skill: 'lore', label: 'Wits + Lore' },
    'spirit-insight': { attribute: 'spirit', skill: 'insight', label: 'Spirit + Insight' },
    'presence-sway': { attribute: 'presence', skill: 'sway', label: 'Presence + Sway' },
    'wits-craft': { attribute: 'wits', skill: 'craft', label: 'Wits + Craft' },
};

export const RITUAL_APPROACHES = {
    'spirit-lore': { attribute: 'spirit', skill: 'lore', label: 'Spirit + Lore' },
    'spirit-insight': { attribute: 'spirit', skill: 'insight', label: 'Spirit + Insight' },
};

export const PRICES = {
    shadow: { label: 'Shadow', cost: 'The GM gains 1 SB for a shadow-tell; it clears when the GM spends it.' },
    shame: { label: 'Shame', cost: 'Take a Condition: a vow-compulsion, a visible hesitation, a ritual aversion.' },
    identity: { label: 'Identity', cost: 'Mark 1 Identity Strain: a memory dulled, a role surrendered, a bond weakened.' },
};

export const PUSHES = {
    shadow: { label: 'Extra Shadow: +1 die', dice: 1, dv: 0 },
    shame: { label: 'Extra Shame: +1 Effect', dice: 0, dv: 0, effect: 1 },
    identity: { label: '1 Identity Strain: –1 DV (minimum 2)', dice: 0, dv: -1 },
};

export const IDENTITY_MAX = 4;
const POSITIONS = ['desperate', 'controlled', 'dominant'];

/** Position after a chosen witness (+1 step, capped at Dominant). */
export function positionWith(position, witness) {
    const index = Math.max(0, POSITIONS.indexOf(position));
    return POSITIONS[Math.min(POSITIONS.length - 1, index + (witness ? 1 : 0))];
}

/** DV of a working: its scope, +1 under hostile scrutiny, -1 for an Identity push (min 2). */
export function workingDv(baseDv, { scrutiny = false, push = '' } = {}) {
    let dv = Number(baseDv) + (scrutiny ? 1 : 0);
    if (push === 'identity') dv = Math.max(2, dv - 1);
    return dv;
}

/**
 * Resolve a working's roll.
 * @param {{successes:number, storyBeats:number}} result
 * @param {number} dv
 * @param {{price?: string, ritual?: boolean}} options  price: '' for a plain Quick Working
 */
export function resolveWorking(result, dv, { price = '', ritual = false } = {}) {
    const successes = Number(result?.successes) || 0;
    const ones = Number(result?.storyBeats) || 0;
    const outcome = successes >= dv ? (ones ? 'sb' : 'clean') : successes > 0 ? 'partial' : 'miss';
    const paysPrice = outcome !== 'miss';
    const boons = outcome === 'partial' ? 1 : outcome === 'miss' ? 2 : 0;
    let cost;
    if (ritual) {
        cost = paysPrice ? 'Pay the price you stated.' : 'The working fails or twists. You pay nothing.';
    } else if (price) {
        cost = paysPrice ? `Pay ${PRICES[price]?.label || price}: ${PRICES[price]?.cost || ''}` : 'The working fails or twists. You pay nothing.';
    } else {
        cost = { clean: 'None.', sb: 'No cost beyond the complication the GM spends the SB on.',
            partial: 'The effect works partially or briefly. The threshold remembers you.',
            miss: 'The effect fails. Start a Promise Timer [4], and mark 1 Fatigue or accept a Condition.' }[outcome];
    }
    return { outcome, label: { clean: 'Clean Success', sb: 'Success with SB', partial: 'Partial', miss: 'Miss' }[outcome],
        paysPrice: !!(price || ritual) && paysPrice, boons, cost, promiseTimer: !price && !ritual && outcome === 'miss' };
}

/**
 * The price tracks live in top-level character fields (shadow, shame,
 * identityStrain), which the trackers, sheet and PDF read. Older saves of this
 * tool kept them under char.witch.prices; fold those in once.
 */
export function readPrices(char) {
    const legacy = char.witch?.prices;
    for (const key of ['shadow', 'shame', 'identityStrain']) {
        const value = Math.max(Number(char[key]) || 0, Number(legacy?.[key]) || 0);
        char[key] = key === 'identityStrain' ? Math.min(IDENTITY_MAX, value) : value;
    }
    if (legacy) delete char.witch.prices;
    if (!Array.isArray(char.witch?.shameConditions)) (char.witch ||= {}).shameConditions = [];
    // An older Shame count has no names; keep it as unnamed Conditions.
    while (char.witch.shameConditions.length < char.shame) char.witch.shameConditions.push('Shame (unnamed)');
    char.shame = char.witch.shameConditions.length;
    return { shadow: char.shadow, shame: char.shame, identityStrain: char.identityStrain };
}

/** Apply one price (from a working or a push). Returns a short note. */
export function payPrice(char, price, condition = '') {
    readPrices(char);
    if (price === 'shadow') { char.shadow += 1; return 'The GM gains 1 SB (Shadow).'; }
    if (price === 'shame') {
        const name = String(condition || '').trim().slice(0, 120) || 'Shame (unnamed)';
        char.witch.shameConditions.push(name);
        char.shame = char.witch.shameConditions.length;
        return `Shame: take the Condition “${name}”.`;
    }
    if (price === 'identity') {
        char.identityStrain = Math.min(IDENTITY_MAX, char.identityStrain + 1);
        return char.identityStrain >= IDENTITY_MAX
            ? 'Identity Strain is at 4: at the end of the scene, roll Spirit + Endurance vs DV 4.'
            : `Identity Strain ${char.identityStrain}/${IDENTITY_MAX}.`;
    }
    return '';
}

/** End-of-scene check at 4 Strain: Spirit + Endurance vs DV 4; success clears 1. */
export function resolveIdentityCheck(char, result) {
    readPrices(char);
    if (char.identityStrain < IDENTITY_MAX) throw new Error('The check is made only at 4 Identity Strain.');
    const cleared = (Number(result?.successes) || 0) >= 4;
    if (cleared) char.identityStrain -= 1;
    return cleared;
}
