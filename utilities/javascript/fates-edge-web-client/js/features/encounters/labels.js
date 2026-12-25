/**
 * Translated labels shared by the encounter workspace, the encounter builder
 * and the NPC wizard.
 *
 * Every visible string in those files goes through a translator made here, so
 * its key and its English sit together at the call site:
 *
 *   const L = translator('wizard');
 *   L('next', 'Next →')                        // feature.encounters.wizard.next
 *   P('creatureCount', n, '{{count}} creature', '{{count}} creatures')
 *
 * The English is also the fallback when a catalogue lacks the key. Creature
 * names, descriptions and other authored bestiary content are data and stay
 * in the language they were written in.
 */

import { t, tn } from '@core/i18n.js';
import { OBJECTIVE_TYPES, DEFAULT_OBJECTIVE_TYPE } from '@core/objective-types.js';

/** A translator for keys under feature.encounters.<namespace>. */
export function translator(namespace) {
    return (key, fallback, params = null) => t(`feature.encounters.${namespace}.${key}`, params, fallback);
}

/**
 * A plural-aware translator for keys under feature.encounters.<namespace>.
 * The catalogue holds <key>.one and <key>.other (and whatever other
 * categories a language needs); {{count}} is always available.
 */
export function pluralTranslator(namespace) {
    return (key, count, one, other, params = null) =>
        tn(`feature.encounters.${namespace}.${key}`, count, params, count === 1 ? one : other);
}

const F = translator('fit');

/** The preview of a fitted fight, as list items. Plain text; the caller escapes. */
export function fitLines(fit) {
    const lines = [
        ...fit.tough.map(x => x.phases > 1
            ? F('toughPhases', '{{value0}}: {{value1}} Resilience per phase, not {{value2}}', { value0: x.name, value1: x.is, value2: x.was })
            : F('tough', '{{value0}}: {{value1}} Resilience, not {{value2}}', { value0: x.name, value1: x.is, value2: x.was })),
        ...fit.minor.map(x => F('minor', '{{value0}}: {{value1}} in the fight, not {{value2}}', { value0: x.name, value1: x.is, value2: x.was })),
    ];
    if (!lines.length) lines.push(F('asWritten', 'The foes stay as written.'));
    lines.push(fit.openingBeats
        ? F('openingBeats', 'You gain {{value0}} Story Beats when it starts.', { value0: fit.openingBeats })
        : F('noOpeningBeats', 'You gain no Story Beats when it starts.'));
    return lines;
}

const C = translator('common');

// SRD Threat Level roles. The keys predate this module; keep them.
const ROLE_EN = { 1: 'Rabble', 2: 'Minion', 3: 'Standard', 4: 'Elite', 5: 'Lieutenant', 6: 'Mini-boss', 7: 'Boss', 8: 'Greater boss', 9: 'Legendary', 10: 'Avatar or Power' };
export function roleLabel(tl) {
    return ROLE_EN[tl] ? t(`feature.encounters.workspace.role.${tl}`, null, ROLE_EN[tl]) : '';
}

// What each Threat Level is for (SRD, Rating an Adversary).
const TL_WHAT_EN = {
    1: 'frightened, untrained, dangerous in numbers only',
    2: 'a guard, a thug, a hungry animal',
    3: 'the competent professional; most of what fills a scene',
    4: 'a knight, a trained killer, a greater beast',
    5: 'named, and worth naming',
    6: 'anchors an encounter by itself',
    7: 'anchors a session',
    8: 'anchors an arc',
    9: 'anchors a campaign',
    10: 'the thing the campaign is about',
};
export function tlWhatLabel(tl) {
    return TL_WHAT_EN[tl] ? C(`tlWhat.${tl}`, TL_WHAT_EN[tl]) : '';
}

// Armor Step names, indexed by Step (SRD Equipment).
const ARMOR_EN = ['None', 'Light', 'Medium', 'Heavy', 'Superior', 'Mythic'];
export function armorStepLabel(step) {
    const i = Number(step);
    return ARMOR_EN[i] ? C(`armorStep.${i}`, ARMOR_EN[i]) : String(step ?? '');
}

const ATTRIBUTE_EN = { Body: 'Body', Wits: 'Wits', Spirit: 'Spirit', Presence: 'Presence' };
export function attributeLabel(name) {
    return ATTRIBUTE_EN[name] ? C(`attribute.${name.toLowerCase()}`, ATTRIBUTE_EN[name]) : String(name ?? '');
}

const SOURCE_EN = { custom: 'Your creatures', adventure: 'Adventure', pack: 'Expansion', published: 'Published library', srd: 'SRD' };
export function sourceLabel(kind) {
    return SOURCE_EN[kind] ? C(`source.${kind}`, SOURCE_EN[kind]) : String(kind ?? '');
}

// Creature categories the rules name. Pack and adventure categories outside
// this list are authored data: they are shown as written, made readable.
const CATEGORY_EN = {
    npc: 'NPC', humanoid: 'Humanoid', beast: 'Beast', spirit: 'Spirit', undead: 'Undead', fey: 'Fey',
    demon: 'Demon', giant: 'Giant', construct: 'Construct', lycanthrope: 'Lycanthrope', vampire: 'Vampire',
    'patron-avatar': 'Patron avatar',
};
/** "patron-avatar" -> "Patron avatar"; "npc" -> "NPC"; unknown -> readable as written. */
export function categoryLabel(category) {
    const value = String(category || '').trim();
    if (!value) return C('category.adversary', 'Adversary');
    const known = CATEGORY_EN[value.toLowerCase()];
    if (known) return C(`category.${value.toLowerCase()}`, known);
    const words = value.replace(/[-_]+/g, ' ');
    return words[0].toUpperCase() + words.slice(1);
}

// Objective type names (core/objective-types.js keeps the English and the
// mechanics; only the name is shown translated here).
const OBJECTIVE_EN = {
    combat: 'Combat', obstruction: 'Obstruction', skill_challenge: 'Skill Challenge', trap_ward: 'Trap / Ward',
    lockpick: 'Lockpick', heist: 'Heist', social: 'Social / Negotiation', custom: 'Custom / Freeform',
};
/** The translated name of an objective type id; unknown ids read as the default, as getObjectiveType does. */
export function objectiveLabel(id) {
    const key = Object.hasOwn(OBJECTIVE_TYPES, id) ? id : DEFAULT_OBJECTIVE_TYPE;
    return OBJECTIVE_EN[key] ? C(`objective.${key}`, OBJECTIVE_EN[key]) : OBJECTIVE_TYPES[key].label;
}

/** Encounter status as shown on a chip. */
const STATUS_EN = { draft: 'draft', active: 'active', resolved: 'resolved', archived: 'archived' };
export function statusLabel(status) {
    return STATUS_EN[status] ? C(`status.${status}`, STATUS_EN[status]) : String(status ?? '');
}
