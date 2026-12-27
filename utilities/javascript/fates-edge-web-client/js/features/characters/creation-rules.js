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

/**
 * Story Beats this character's starting Complications bank for the GM at the start
 * of a scene: 1 for each that counted at creation and isn't resolved yet.
 * A sheet that lists no Complications falls back to its stored number.
 */
export function complicationBeats(char) {
    const list = (char?.complications || []).filter(c => c && c.name);
    if (!list.length) return Math.max(0, Math.trunc(Number(char?.complicationSbPerScene) || 0));
    const counted = startingHooks(char.bonds || [], list).complications;
    return list.filter(c => c.start).slice(0, counted).filter(c => !c.resolved).length;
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
    return !!d.shieldType && d.shieldType !== 'none' && ['heavy', 'ranged', 'ranged-heavy'].includes(d.weaponClass);
}

/*
 * Followers (SRD 14). A Follower records one thematic skill for its passive
 * die, a second one if the PC took Cross-Trained, Loyalty and Fitness, an
 * optional Cap 3+ specialty, optional Guardian training with an Armor Step,
 * and who keeps it: the PC, another Follower (delegated) or a Player Trust.
 * A PC keeps up to Tier + 1 Followers; delegated and Trust Followers do not
 * count toward that limit.
 */
export const FOLLOWER_LOYALTY = ['faithful', 'strained', 'broken', 'devoted'];
export const FOLLOWER_FITNESS = ['ready', 'hurt', 'down'];
export const FOLLOWER_KEPT_BY = ['self', 'delegated', 'trust'];
const TIER_NUMERALS = ['I', 'II', 'III', 'IV', 'V'];

const pick = (value, allowed) => (allowed.includes(value) ? value : allowed[0]);
const skillOrBlank = value => (Object.hasOwn(SKILL_ATTRIBUTES, value) ? value : '');

/** A Follower with every field present and in range; unknown fields are kept. */
export function normalizeFollower(f = {}) {
    const cap = Math.max(1, Math.min(5, Number(f.cap) || 1));
    const guardian = !!f.guardian && cap >= 2;
    return {
        ...f,
        name: String(f.name ?? '').trim(),
        role: String(f.role ?? '').trim() || 'Follower',
        cap,
        skill: skillOrBlank(f.skill),
        secondSkill: cap >= 2 ? skillOrBlank(f.secondSkill) : '',
        loyalty: pick(f.loyalty, FOLLOWER_LOYALTY),
        fitness: pick(f.fitness, FOLLOWER_FITNESS),
        specialty: cap >= 3 ? String(f.specialty ?? '').trim() : '',
        guardian,
        armorStep: guardian ? Math.max(0, Math.min(5, Number(f.armorStep) || 0)) : 0,
        keptBy: pick(f.keptBy, FOLLOWER_KEPT_BY),
        notes: String(f.notes ?? '').trim(),
    };
}

/** Tier + 1: two Followers at Tier I up to six at Tier V. Takes 'I'..'V', 1..5 or a tier object. */
export function followerLimit(tier) {
    const key = typeof tier === 'object' && tier ? tier.tier : tier;
    const index = typeof key === 'number' ? key - 1 : TIER_NUMERALS.indexOf(String(key || '').toUpperCase());
    return Math.max(0, Math.min(4, index < 0 ? 0 : index)) + 2;
}

/** The Followers that count toward the limit: those the PC keeps personally. */
export function countedFollowers(followers = []) {
    return followers.filter(f => pick(f?.keptBy, FOLLOWER_KEPT_BY) === 'self');
}

/** { counted, limit, over } for a list of Followers at a Tier. */
export function followerLimitCheck(followers = [], tier = 'I') {
    const counted = countedFollowers(followers).length;
    const limit = followerLimit(tier);
    return { counted, limit, over: Math.max(0, counted - limit) };
}

/** The passive die applies only while the Follower is Faithful (or Devoted) and Ready. */
export function followerPassiveActive(f = {}) {
    const n = normalizeFollower(f);
    return !!n.skill && (n.loyalty === 'faithful' || n.loyalty === 'devoted') && n.fitness === 'ready';
}

/** Rule problems with the raw entry: codes the UI explains. */
export function followerIssues(f = {}) {
    const cap = Math.max(1, Math.min(5, Number(f.cap) || 1));
    const issues = [];
    if (!skillOrBlank(f.skill)) issues.push('no-skill');
    if (String(f.specialty ?? '').trim() && cap < 3) issues.push('specialty-cap');
    if (f.guardian && cap < 2) issues.push('guardian-cap');
    if (skillOrBlank(f.secondSkill) && cap < 2) issues.push('second-skill-cap');
    if (skillOrBlank(f.secondSkill) && f.secondSkill === f.skill) issues.push('second-skill-same');
    return issues;
}
