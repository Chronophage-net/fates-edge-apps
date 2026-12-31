/**
 * The SRD's adversary-building rules, kept pure so the NPC wizard, the
 * encounter builder and the tests share one reading of them.
 *
 * Sources (SRD, Running the Game): Rating an Adversary: Threat Level; SB
 * Moves; Move Tags; Filling In the Numbers; Template Format; Building Custom
 * NPCs. Errors are things the rules forbid. Warnings are departures from a
 * band default, which the SRD allows ("move any of them the moment the
 * fiction wants it moved") but a GM should do on purpose.
 */

import { defaultFatigueTrack, resilienceProfile } from './resolution.js';
import { translator, pluralTranslator, armorStepLabel } from './labels.js';

// Messages shown while building (feature.encounters.rules.*). Saved records
// stay in the language they were written in; only these readings translate.
const L = translator('rules');
const P = pluralTranslator('rules');

/** The Threat Level table. Harm and key-Attribute ranges are [low, high]. */
export const TL_BANDS = Object.freeze({
    1:  { role: 'Rabble',          what: 'frightened, untrained, dangerous in numbers only', attribute: [1, 2], harm: [1, 1], pool: [2, 2] },
    2:  { role: 'Minion',          what: 'a guard, a thug, a hungry animal',                 attribute: [2, 2], harm: [1, 2], pool: [3, 3] },
    3:  { role: 'Standard',        what: 'the competent professional; most of what fills a scene', attribute: [2, 3], harm: [2, 2], pool: [4, 4] },
    4:  { role: 'Elite',           what: 'a knight, a trained killer, a greater beast',      attribute: [3, 3], harm: [2, 3], pool: [5, 5] },
    5:  { role: 'Lieutenant',      what: 'named, and worth naming',                          attribute: [3, 4], harm: [3, 3], pool: [6, 6] },
    6:  { role: 'Mini-boss',       what: 'anchors an encounter by itself',                   attribute: [4, 4], harm: [3, 4], pool: [7, 7] },
    7:  { role: 'Boss',            what: 'anchors a session',                                attribute: [4, 5], harm: [4, 5], pool: [8, 8] },
    8:  { role: 'Greater boss',    what: 'anchors an arc',                                   attribute: [5, 5], harm: [5, 6], pool: [9, 9] },
    9:  { role: 'Legendary',       what: 'anchors a campaign',                               attribute: [5, 6], harm: [6, 7], pool: [10, 10] },
    10: { role: 'Avatar or Power', what: 'the thing the campaign is about',                  attribute: [6, 6], harm: [8, 8], pool: [11, 11] },
});

export const ATTRIBUTES = ['Body', 'Wits', 'Spirit', 'Presence'];
export const ARMOR_NAMES = ['None', 'Light', 'Medium', 'Heavy', 'Superior', 'Mythic'];
export const CATEGORIES = ['npc', 'humanoid', 'beast', 'spirit', 'undead', 'fey', 'demon', 'giant', 'construct', 'lycanthrope', 'vampire', 'patron-avatar'];

/** Function tags say what a move does (SRD, Move Tags). Flavor tags are free-form. */
export const FUNCTION_TAGS = ['TIMER', 'ENVIRONMENT', 'REINFORCEMENT', 'AMBUSH', 'SOCIAL', 'BARGAIN', 'HAUNT', 'POSSESSION', 'ILLUSION', 'MEMORY', 'CURSE', 'TRAP', 'TACTICS', 'OMEN'];

export const clampTl = tl => Math.max(1, Math.min(10, Math.trunc(Number(tl)) || 1));

/** "3 (standard)", "8 (advanced)", "8 per phase", or null at TL 10 (a puzzle). */
export function resilienceLabel(tl) {
    const n = clampTl(tl);
    if (n <= 3) return '3 (standard)';
    if (n <= 6) return '8 (advanced)';
    if (n <= 9) return '8 per phase';
    return null;
}

export const phasesForTl = tl => { const n = clampTl(tl); return n >= 8 && n <= 9 ? 3 : n === 7 ? 2 : 1; };

/** Leash Cap for a bound spirit: its TL halved, rounded up. */
export const spiritCap = tl => Math.ceil(clampTl(tl) / 2);

/** The band's starting numbers ("Filling In the Numbers"). */
export function bandDefaults(tl) {
    const n = clampTl(tl);
    return { harm: TL_BANDS[n].harm[0], fatigue: defaultFatigueTrack(n), armor: 0, puzzle: n === 10 };
}

/** What a move's button says: its price, or that it's free, and whether it is the Signature. */
export const moveLabel = (m, cost = Number(m.cost)) => m.follow_through ? L('freeMove', 'Free') : `${cost} SB${m.signature ? ` · ${L('signatureShort', 'Signature')}` : ''}`;

/** Most moves a creature should carry: five, or seven for a TL 7+ boss. */
export const maxMoves = tl => clampTl(tl) >= 7 ? 7 : 5;

const blank = value => !String(value ?? '').trim();

/**
 * Check a draft against the rules.
 * When the name is missing, its error comes first and nameMissing is true.
 * @returns {{errors: string[], warnings: string[], nameMissing: boolean}}
 */
export function validateCreature(draft = {}) {
    const errors = [], warnings = [];
    const tl = Number(draft.tl);
    const nameMissing = blank(draft.name);
    if (nameMissing) errors.push(L('needName', 'Give it a name.'));
    if (!Number.isInteger(tl) || tl < 1 || tl > 10) errors.push(L('tlRange', 'Threat Level must be a whole number from 1 to 10.'));
    const n = clampTl(tl);
    const band = TL_BANDS[n];
    const puzzle = !!draft.puzzle || n === 10;
    if (puzzle && blank(draft.resolution)) errors.push(n === 10 ? L('tl10Resolution', 'A TL 10 power is a puzzle: state its Resolution, the way it ends without Harm.') : L('needResolution', 'With no Resilience it must have a stated Resolution.'));

    const harm = Number(draft.harm);
    if (!Number.isInteger(harm) || harm < 0) errors.push(L('harmWhole', 'Harm must be a whole number, 0 or more.'));
    else if (harm < band.harm[0] || harm > band.harm[1]) warnings.push(L('harmOutside', 'Harm {{value0}} is outside the TL {{value1}} band ({{value2}}).', { value0: harm, value1: n, value2: `${band.harm[0] === band.harm[1] ? band.harm[0] : band.harm.join('–')}${n === 10 ? '+' : ''}` }));

    const armor = Number(draft.armor);
    if (!Number.isInteger(armor) || armor < 0 || armor > 5) errors.push(L('armorRange', 'Armor is a Step from 0 to 5.'));
    else if (armor >= 4) warnings.push(L('armorRare', 'Armor Step {{value0}} ({{value1}}) is Tier III or Guide+ material, not a default NPC’s kit.', { value0: armor, value1: armorStepLabel(armor) }));

    const fatigue = Number(draft.fatigue);
    if (!Number.isInteger(fatigue) || fatigue < 1) errors.push(L('fatigueMin', 'The Fatigue track needs at least 1 box.'));

    const moves = (draft.sb_spends || []).filter(m => !blank(m?.name) || !blank(m?.effect));
    const signatures = moves.filter(m => m.signature || Number(m.cost) >= 4);
    moves.forEach((m, i) => {
        const cost = Number(m.cost);
        const label = blank(m.name) ? L('moveN', 'Move {{value0}}', { value0: i + 1 }) : m.name;
        if (blank(m.name)) errors.push(L('moveNeedsName', '{{value0}} needs a name.', { value0: label }));
        if (!Number.isInteger(cost) || cost < (m.follow_through ? 0 : 1) || cost > 5) errors.push(L('moveCost', '{{value0}}: a move costs 1 to 3 SB, a Signature up to 5, and a Follow-through nothing.', { value0: label }));
        else if (cost >= 4 && n < 5) errors.push(L('signatureTl', '{{value0}}: a Signature move costs 3 SB below TL 5, and 4 or 5 from TL 5 up.', { value0: label }));
        else if (m.signature && cost < (n < 5 ? 3 : 4)) warnings.push(L('signatureCheap', '{{value0}} is marked Signature but costs {{value1}} SB; a Signature costs 3 at TL 1–4, and 4 or 5 from TL 5 up.', { value0: label, value1: cost }));
    });
    if (signatures.length > 1) errors.push(L('oneSignature', 'A creature gets one Signature move; there is no second.'));
    const priced = moves.filter(m => !m.follow_through); // a Follow-through is free and doesn't count
    if (priced.length === 1) warnings.push(L('fewMoves', 'Two to five SB moves is the norm; one leaves the GM little to buy.'));
    if (priced.length > maxMoves(n)) warnings.push(n >= 7 ? L('bossMoves', '{{value0}} moves: even a boss runs to seven at most.', { value0: priced.length }) : L('manyMoves', '{{value0}} moves is a lot below TL 7; five is generous and three is usually better.', { value0: priced.length }));
    if (!moves.length) warnings.push(L('noMoves', 'No SB moves yet: the GM falls back on the general complication menu.'));

    const specials = (draft.specials || []).filter(s => !blank(s?.name));
    if (specials.length > 2) warnings.push(L('manySpecials', 'Building Custom NPCs suggests one or two special abilities.'));
    return { errors, warnings, nameMissing };
}

const clean = value => String(value ?? '').trim();
const list = value => (Array.isArray(value) ? value : String(value ?? '').split(/[,;\n]/)).map(clean).filter(Boolean);

/** Turn a wizard draft into a bestiary record in the canonical stat-block shape. */
export function creatureFromDraft(draft, { now = Date.now(), id } = {}) {
    const tl = clampTl(draft.tl);
    const puzzle = !!draft.puzzle || tl === 10;
    const record = {
        id: id || draft.id || `custom-${slug(draft.name) || 'npc'}-${now.toString(36)}`,
        name: clean(draft.name),
        category: clean(draft.category) || 'npc',
        summary: clean(draft.summary),
        lore: clean(draft.lore),
        locations: list(draft.locations),
        connections: list(draft.connections),
        tl,
        key_attribute: ATTRIBUTES.includes(draft.key_attribute) ? draft.key_attribute : 'Body',
        dice: clean(draft.dice),
        harm: Math.max(0, Math.trunc(Number(draft.harm)) || 0),
        fatigue: Math.max(1, Math.trunc(Number(draft.fatigue)) || 1),
        armor: Math.max(0, Math.min(5, Math.trunc(Number(draft.armor)) || 0)),
        specials: (draft.specials || []).map(s => ({ name: clean(s?.name), text: clean(s?.text) })).filter(s => s.name),
        sb_spends: (draft.sb_spends || []).filter(m => clean(m?.name)).map(m => {
            const tag = clean(m.tag).replace(/^\[|\]$/g, '').toUpperCase();
            const move = { cost: m.follow_through ? 0 : Math.trunc(Number(m.cost)) || 1, name: tag ? `[${tag}] ${clean(m.name)}` : clean(m.name), effect: clean(m.effect) };
            if (m.follow_through) move.follow_through = true;
            else if (m.signature || move.cost >= 4) move.signature = true;
            return move;
        }),
        created: draft.created || now,
        updated: now,
    };
    if (puzzle) record.resolution = clean(draft.resolution);
    else record.resilience = resilienceLabel(tl);
    for (const key of ['secret', 'wants', 'carries', 'debt', 'price', 'timer']) if (clean(draft[key])) record[key] = clean(draft[key]);
    if (Array.isArray(draft.tags) && draft.tags.length) record.tags = draft.tags.map(clean).filter(Boolean);
    if (draft.origin) record.origin = { ...draft.origin };
    if (record.category === 'spirit') record.leash = `Your Spirit + ${spiritCap(tl)} (TL ${tl} converts to Cap ${spiritCap(tl)}).`;
    for (const key of Object.keys(record)) if (record[key] === '' || (Array.isArray(record[key]) && !record[key].length && !['sb_spends', 'specials'].includes(key))) delete record[key];
    return record;
}

/** A wizard draft from an existing record, for editing or copying. */
export function draftFromCreature(entry = {}) {
    const tl = clampTl(entry.tl ?? 3);
    const defaults = bandDefaults(tl);
    const puzzle = tl === 10 || (entry.resilience === undefined && !!entry.resolution) || /^none/i.test(String(entry.resilience ?? ''));
    const armor = Number.isFinite(Number(entry.armor)) && String(entry.armor).trim() !== ''
        ? Number(entry.armor) : Math.max(0, ARMOR_NAMES.findIndex(name => String(entry.armor || '').toLowerCase().startsWith(name.toLowerCase())));
    return {
        id: entry.id, created: entry.created,
        name: entry.name || '', category: entry.category || 'npc',
        summary: entry.summary || (typeof entry.description === 'string' ? entry.description : ''),
        lore: typeof entry.lore === 'string' ? entry.lore : '',
        locations: (entry.locations || []).join(', '), connections: (entry.connections || []).join(', '),
        tl, puzzle, resolution: entry.resolution || '',
        key_attribute: ATTRIBUTES.includes(entry.key_attribute) ? entry.key_attribute : 'Body',
        dice: entry.dice || '',
        harm: Number.isFinite(Number(entry.harm)) ? Number(entry.harm) : defaults.harm,
        fatigue: Number(entry.fatigue) > 0 ? Number(entry.fatigue) : defaults.fatigue,
        armor: armor > 0 ? armor : 0,
        specials: (entry.specials || []).map(s => ({ name: s.name || '', text: s.text || '' })),
        sb_spends: (entry.sb_spends || []).map(m => {
            const [, tag = '', name = ''] = String(m.name || m.label || '').match(/^\s*(?:\[([^\]]+)\])?\s*(.*)$/) || [];
            return { cost: m.follow_through ? 0 : Number(m.cost) || 1, tag, name, effect: m.effect || m.description || '', signature: !!m.signature, ...(m.follow_through ? { follow_through: true } : {}) };
        }),
        secret: entry.secret || '', wants: entry.wants || '', carries: entry.carries || '', debt: entry.debt || '', price: typeof entry.price === 'string' ? entry.price : '',
        tags: entry.tags || [], origin: entry.origin || null,
    };
}

export function slug(value) {
    return String(value || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
}

// ─── The deck ───────────────────────────────────────────────────────────────

const RANK_NAMES = { A: 'Ace', 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', 10: 'Ten', J: 'Jack', Q: 'Queen', K: 'King' };

/**
 * A starting TL for an Actor drawn from Hearts. The deck already reads rank as
 * weight (2–5 Minor, 6–10 Medium, J–K Major, Ace); this spreads those tiers
 * across the TL table so a Two is someone on the road and a King anchors a
 * session. Only a suggestion: the wizard leaves it editable.
 */
export function tlForCardRank(rank) {
    const r = String(rank ?? '').toUpperCase();
    const table = { 2: 1, 3: 2, 4: 2, 5: 3, 6: 3, 7: 4, 8: 4, 9: 5, 10: 5, J: 5, Q: 6, K: 6, A: 7, 1: 7, 11: 5, 12: 6, 13: 6, 14: 7 };
    return table[r] ?? 3;
}

/**
 * A wizard draft from a Hearts card. Takes a region deck's people_and_factions
 * record ({ rank, title, subtitle, description, flavor, what_they_carry,
 * what_they_ask, debt, price, gm_note, mechanical_hook }) or, for a legacy
 * deck that keeps only a meaning string, { rank, meaning }.
 */
export function npcDraftFromHeartsCard(card = {}, { region = '' } = {}) {
    const rank = String(card.rank ?? '').toUpperCase();
    let name = clean(card.title), summary = clean(card.description);
    if (!name && card.meaning) {
        const text = String(card.meaning).replace(/<[^>]+>/g, '').replace(/\s*\[[^\]]*\]/g, '');
        const colon = text.indexOf(':');
        name = colon > 0 && colon < 60 ? text.slice(0, colon).trim() : '';
        summary = (colon > 0 && colon < 60 ? text.slice(colon + 1) : text).trim();
    }
    const tl = tlForCardRank(rank);
    const defaults = bandDefaults(tl);
    const tags = (String(card.subtitle || '').match(/\[([^\]]+)\]/g) || []).map(tag => tag.slice(1, -1).trim()).filter(Boolean);
    const rankName = RANK_NAMES[rank] || rank;
    const secret = [clean(card.gm_note), card.mechanical_hook ? `Mechanic: ${clean(card.mechanical_hook)}` : ''].filter(Boolean).join('\n\n');
    return {
        name, category: 'npc', summary,
        lore: clean(card.flavor),
        locations: region, connections: region,
        tl, puzzle: false, resolution: '',
        key_attribute: 'Presence', dice: '',
        harm: defaults.harm, fatigue: defaults.fatigue, armor: 0,
        specials: [], sb_spends: [],
        wants: clean(card.what_they_ask), carries: clean(card.what_they_carry),
        debt: clean(card.debt), price: clean(card.price), secret,
        tags,
        origin: { kind: 'deck', card: `${rankName} of Hearts`, rank, region },
    };
}

// ─── The encounter builder ──────────────────────────────────────────────────

const SOURCE_FIELDS = ['source', 'key', '_migration', 'created', 'updated', 'origin'];

/** One encounter adversary from a bestiary record, carrying its whole stat block. */
export function adversaryFromCreature(creature, name = creature?.name) {
    const copy = JSON.parse(JSON.stringify(creature || {}));
    for (const key of SOURCE_FIELDS) delete copy[key];
    const body = [copy.summary || (typeof copy.description === 'string' ? copy.description : ''), copy.lore].filter(Boolean).join('\n\n');
    return { ...copy, name, body, bestiaryId: creature?.id || creature?.key || undefined };
}

/**
 * Expand a builder roster ([{ key, count }]) into encounter adversaries,
 * numbering duplicates so the tracker can tell "Bandit 1" from "Bandit 2".
 */
export function rosterToAdversaries(roster, lookup) {
    const out = [];
    for (const row of roster || []) {
        const creature = lookup(row.key);
        const count = Math.max(1, Math.min(99, Math.trunc(Number(row.count)) || 1));
        if (!creature) continue;
        for (let i = 1; i <= count; i++) out.push(adversaryFromCreature(creature, count > 1 ? `${creature.name} ${i}` : creature.name));
    }
    return out;
}

/**
 * What a roster puts on the table, in the rules' own terms. No budget maths:
 * the SRD rates adversaries, not encounters, so this reports and advises.
 */
export function rosterReading(creatures, { partySize = 4 } = {}) {
    const foes = creatures.filter(Boolean);
    const notes = [];
    if (!foes.length) return { count: 0, notes };
    const tls = foes.map(c => clampTl(c.tl));
    const top = Math.max(...tls);
    const bosses = foes.filter(c => clampTl(c.tl) >= 7);
    const puzzles = foes.filter(c => clampTl(c.tl) === 10 || (c.resilience === undefined && c.resolution) || /^none/i.test(String(c.resilience ?? '')));
    const signatures = foes.filter(c => (c.sb_spends || []).some(m => m.signature || Number(m.cost) >= 4));
    let resilience = 0;
    for (const c of foes) {
        if (puzzles.includes(c)) continue;
        const profile = resilienceProfile(c.tl, c.resilience);
        resilience += profile.pool * profile.phases;
    }
    if (bosses.length) notes.push(P('bossTempo', bosses.length, 'The boss gets one offensive activation per exchange; Relentless Assault opens in the final phase.', 'Each TL 7+ boss gets one offensive activation per exchange; Relentless Assault opens in the final phase.'));
    if (bosses.length > 1) notes.push(L('severalBosses', 'Several bosses in one scene: each anchors a session on its own. Consider running them as phases or separate scenes.'));
    if (puzzles.length) notes.push(P('puzzleNote', puzzles.length, '{{count}} adversary is a puzzle: Harm cannot end it. Make sure the Resolution is reachable in this scene.', '{{count}} adversaries are a puzzle: Harm cannot end them. Make sure the Resolution is reachable in this scene.'));
    if (signatures.length) notes.push(L('signaturesInPlay', 'Signature moves in play: {{value0}}.', { value0: signatures.map(c => c.name).join(', ') }));
    const rabble = foes.filter(c => clampTl(c.tl) <= 2).length;
    if (rabble > Math.max(1, Number(partySize) || 4) * 2) notes.push(L('crowd', 'A crowd of TL 1–2 foes: consider a timer or a single “mob” entry rather than tracking each one.'));
    if (top >= 5 && foes.length === 1 && top < 7) notes.push(L('loneLieutenant', 'A lone Lieutenant or Mini-boss: minions or terrain give it room to use its moves.'));
    return { count: foes.length, top, role: TL_BANDS[top].role, resilience, puzzles: puzzles.length, harm: Math.max(...foes.map(c => Number(c.harm) || 0)), bosses: bosses.length, notes };
}
