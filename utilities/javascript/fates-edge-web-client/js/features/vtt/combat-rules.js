/**
 * Table-side combat rules for the VTT (SRD 7.11 actions, 8.3 range bands,
 * 8.11 combat options, Resolving an Adversary: Reactions). Pure, for the
 * Combat Actions panel and the tests.
 */
import { RANGE_BONUS_TABLE } from '@core/talent-effects.js';
import { taggedRangeBonus } from '@core/weapon-tags.js';

export const RANGE_BANDS = [
    { key: 'close', label: 'Close', color: 'var(--red)' },
    { key: 'near', label: 'Near', color: 'var(--gold)' },
    { key: 'reach', label: 'Reach', color: 'var(--orange)' },
    { key: 'far', label: 'Far', color: 'var(--blue)' },
    { key: 'absent', label: 'Absent', color: 'var(--text3)' },
];

/** The twelve skills with the attribute each usually rolls with. */
export const SKILL_ATTRIBUTES = {
    melee: 'body', ranged: 'wits', athletics: 'body', stealth: 'wits',
    endurance: 'body', craft: 'wits', sway: 'presence', deception: 'presence',
    performance: 'presence', insight: 'wits', lore: 'wits', arcana: 'wits',
};

/**
 * SRD actions. `roll` actions fill the Quick Roller; the rest are declared
 * to the table in chat. `costs` is what the action spends.
 */
export const SRD_ACTIONS = [
    { id: 'charge', label: 'Charge', icon: '🐗', roll: { attr: 'body', skill: 'melee' }, needs: 'melee', costs: 'Full turn · 1 Fatigue',
        effect: 'Move up to two bands toward an enemy and make one melee attack. Your next defense is Desperate. Needs open ground.' },
    { id: 'aim', label: 'Aim', icon: '🎯', needs: 'ranged', costs: 'Action',
        effect: 'With a Standard (Medium) ranged weapon, choose a visible target. On your next turn, your first ranged attack against it raises base Harm 2 to 3. Moving or being disrupted loses the Aim. Strike Deeper still applies. Aim never stacks and expires on that attack, even on a miss, or at turn end.' },
    { id: 'skirmish', label: 'Skirmish', icon: '🏃', roll: { attr: 'wits', skill: 'ranged' }, needs: 'ranged', costs: 'Full turn · 1 Fatigue',
        effect: 'Move up to two bands away from an enemy and make one ranged attack. Your next defense is Desperate. Needs open ground.' },
    { id: 'sidestep', label: 'Sidestep Strike', icon: '↪️', roll: { attr: 'body', skill: 'melee' }, needs: 'melee', costs: 'Action', worsens: true,
        effect: 'Move one band as part of a melee attack; your Position worsens by one step. Leaving Close provokes an opportunity attack unless you Disengaged.' },
    { id: 'shove', label: 'Shove', icon: '🫸', roll: { attr: 'body', skill: 'athletics' }, costs: 'Action',
        effect: "Opposed Body + Athletics. On success, push the target back one band; they take –1 Position on their next action." },
    { id: 'trip', label: 'Trip', icon: '🦵', roll: { attr: 'body', skill: 'athletics' }, costs: 'Action',
        effect: 'Body + Athletics or Body + Melee against the DV for an NPC, or opposed Body + Athletics for a player. On success the target falls Prone: the GM’s next move with a Prone adversary costs 1 SB more. No Harm.' },
    { id: 'grapple', label: 'Grapple', icon: '🤼', roll: { attr: 'body', skill: 'melee' }, costs: 'Action',
        effect: 'Opposed Body + Melee vs. Body + Athletics. On success you are both engaged; the target takes –1 die on all actions until it breaks free.' },
    { id: 'observe', label: 'Observe', icon: '👁️', costs: 'Move', effect: 'Use your Move instead of moving: your Action this turn gets +1 Position (not past Dominant).' },
    { id: 'setup', label: 'Setup', icon: '🧩', costs: 'Action', effect: "Create an advantage: on a success, an ally's next action gets +1 Position." },
    { id: 'assist', label: 'Assist', icon: '🤝', costs: '1 Boon', effect: "Give an ally +1 die on the roll they're making now." },
    { id: 'defend', label: 'Defend', icon: '🛡️', costs: 'Action', effect: 'Until your next turn, roll against each hit you can oppose (DV = its Harm) at +1 Position (+1 die if already Dominant).' },
    { id: 'protect', label: 'Protect', icon: '🫂', costs: 'Action', effect: 'Guard a nearby ally: until your next turn you may intercept one hit on them and roll to resist it.' },
    { id: 'dash', label: 'Dash', icon: '💨', costs: 'Action', effect: 'Use your Action as a second Move: two bands this turn. Your next defense is Desperate.' },
    { id: 'disengage', label: 'Disengage', icon: '🚪', costs: 'Action', effect: "This turn's Move provokes no opportunity attacks; you cannot Attack this turn." },
    { id: 'interact', label: 'Interact', icon: '🔧', costs: 'Action', effect: 'Work the scene: a door, a lever, a hiding place, a search.' },
];

export function actionsFor(skills = {}, weaponClass = '') {
    // Aim needs a Standard (Medium) ranged weapon: not a Light or Heavy ranged one.
    const noAim = weaponClass === 'ranged-light' || weaponClass === 'ranged-heavy';
    return SRD_ACTIONS.filter(a => (!a.needs || (Number(skills[a.needs]) || 0) > 0) && !(noAim && a.id === 'aim'));
}

/** Dice from weapon weight class at a range band, and whether it can reach. */
export function weaponAtRange(weaponClass, range, tags) {
    const row = RANGE_BONUS_TABLE[weaponClass];
    if (!row || row[range] === undefined) return null;
    const bonus = taggedRangeBonus(weaponClass, range, row[range], tags);
    return { bonus, blocked: bonus <= -3 };
}

const POSITIONS = ['desperate', 'controlled', 'dominant'];
export function worsenPosition(position) {
    return POSITIONS[Math.max(0, POSITIONS.indexOf(position) - 1)] || 'desperate';
}

/** A Reaction's defense DV is the adversary's Harm on this hit. */
export function defenseDv(harm) {
    return Math.max(1, Math.min(8, Math.trunc(Number(harm) || 0) || 1));
}

/** Common rolls for a character: every skill, trained ones first. */
export function commonRolls(char = {}) {
    return Object.entries(SKILL_ATTRIBUTES)
        .map(([skill, attr]) => ({ skill, attr, label: skill[0].toUpperCase() + skill.slice(1), attrValue: Number(char[attr]) || 1, skillValue: Number(char.skills?.[skill]) || 0 }))
        .sort((a, b) => (b.skillValue > 0) - (a.skillValue > 0));
}

// SRD Aim needs a Standard ranged weapon: the Medium 'ranged' class only.
// Light ranged (Fast) and Heavy ranged (Slow) cannot Aim.
// One pending shot per archer. Tables without a tracker advance turns manually.
export function aimStatus(aim, encounter, round) {
    if (!aim || aim.encounter !== encounter) return 'expired';
    if (round === aim.round) return 'waiting';
    return round === aim.round + 1 ? 'ready' : 'expired';
}

export function consumeAim(aims, id, encounter, round, target, weapon) {
    const aim = aims.get(id);
    const status = aimStatus(aim, encounter, round);
    if (status === 'expired') aims.delete(id);
    if (status !== 'ready' || weapon !== 'ranged' || aim.target !== target) return false;
    aims.delete(id);
    return true;
}
