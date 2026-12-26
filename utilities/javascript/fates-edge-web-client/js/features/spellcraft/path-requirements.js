/**
 * What each magic path needs, from the SRD's "Six Paths at a Glance" and the
 * Psionics and Monks expansions, and whether a character has it.
 *
 *   Caster (free casting)  Spellcraft (6 XP). Without it, no Weave & Cast.
 *   Runekeeper             a Patron, Thiasos/Familiar (2 XP) + Codex (4 XP)
 *   Familiar only          a Patron, Thiasos/Familiar (2 XP)
 *   Invoker                one or more Patron's Symbols (4 XP each, Minor Asset)
 *   Cantor                 Cantor's Path (8 XP); Presence 2+, Performance 2+, Lore 1+
 *   Witchcraft / Hedge     Craft of the Hedge (4 XP); Lore 1+ or Insight 1+
 *   Summoner               Pact-Whisperer (4 XP)
 *   Psion                  the Psionics skill at 1+ (no talent; it is a skill)
 *   Monk                   any Monk talent; Disciplined Body (3 XP) is the way in
 *
 * A path is never a free grant of its talents: choosing it means owning them,
 * and their XP is spent like any other talent's. Pure (no DOM).
 */

import { followerCost } from '../characters/creation-rules.js';

const slug = s => String(s || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Talent records added to a character when a path is learned.
export const PATH_TALENTS = {
    spellcraft: { id: 'spellcraft', name: 'Spellcraft', cost: 6, tier: 'major', category: 'magic-access', effect: 'Weave & Cast freeform spellcasting with the Eight Elements. Without it, a character cannot free cast.' },
    familiar: { id: 'familiar', name: 'Familiar', cost: 2, tier: 'minor', category: 'magic-access', effect: 'A Thiasos, a familiar spirit of your Patron: enables the Patron\'s Gift.', aliases: ['thiasos'] },
    codex: { id: 'codex', name: 'Codex', cost: 4, tier: 'major', category: 'magic-access', effect: 'Your Patron\'s Rites, and the Obligation ledger that comes with them.' },
    'cantors-path': { id: 'cantors-path', name: 'Cantor\'s Path', cost: 8, tier: 'prestige', category: 'magic-access', effect: 'Perform Low Rites as Songs. Tracks Corruption instead of Obligation.' },
    'craft-of-the-hedge': { id: 'craft-of-the-hedge', name: 'Craft of the Hedge', cost: 4, tier: 'major', category: 'magic-access', effect: 'Learn two Hedge Gifts and perform Quick Workings; once per session, mark 1 Fatigue to turn a failed Quick Working into a Partial.' },
    'pact-whisperer': { id: 'pact-whisperer', name: 'Pact-Whisperer', cost: 4, tier: 'major', category: 'magic-access', effect: 'Call, bind and command one Cap 1 spirit.' },
    'disciplined-body': { id: 'disciplined-body', name: 'Disciplined Body', cost: 3, tier: 'minor', category: 'monk-unarmed', effect: '+1 die to unarmed attacks; once a scene turn Harm 1 into Fatigue; once a scene improve Position one step.' },
};

// Any of these makes a character a monk.
export const MONK_TALENTS = ['disciplined-body', 'open-hand-technique', 'iron-fist-way', 'flowing-spirit-way', 'perfect-timing-way', 'untouchable-form', 'inevitable-way', 'transcendent-harmony', 'monks-breath'];

/**
 * talents: all required. anyTalent: one of. attrs / skills: minimums.
 * anySkill: one of the listed minimums. patron: needs a Patron. symbols: needs n Symbols.
 * grant: talents to buy when anyTalent is missing.
 */
export const PATH_REQUIREMENTS = {
    none: {},
    'free-caster': { talents: ['spellcraft'] },
    runekeeper: { talents: ['familiar', 'codex'], patron: true },
    'familiar-only': { talents: ['familiar'], patron: true },
    invoker: { symbols: 1 },
    cantor: { talents: ['cantors-path'], attrs: { presence: 2 }, skills: { performance: 2, lore: 1 } },
    witch: { talents: ['craft-of-the-hedge'], anySkill: { lore: 1, insight: 1 } },
    'hedge-gifts': { talents: ['craft-of-the-hedge'], anySkill: { lore: 1, insight: 1 } },
    summoner: { talents: ['pact-whisperer'] },
    psion: { skills: { psionics: 1 } },
    monk: { anyTalent: MONK_TALENTS, grant: ['disciplined-body'], attrs: { body: 2 }, skills: { melee: 1 } },
};

export const SYMBOL_COST = 4;
const ATTRS = ['body', 'wits', 'spirit', 'presence'];
const cap = s => s[0].toUpperCase() + s.slice(1);

export function attributeCost(from, to) { let c = 0; for (let i = from + 1; i <= to; i++) c += i * 3; return c; }
export function skillCost(from, to) { let c = 0; for (let i = from + 1; i <= to; i++) c += i * 2; return c; }

const skillOf = (char, s) => Number(s === 'psionics' ? (char?.skills?.psionics ?? char?.psionics) : char?.skills?.[s]) || 0;
const attrOf = (char, a) => Number(char?.[a]) || 1;

/** Does the character own this talent (on the sheet, or learned through a path's own tools)? */
export function hasTalent(char = {}, id) {
    const want = [id, ...(PATH_TALENTS[id]?.aliases || [])];
    const learned = (char.learnedTalents || []).map(slug);
    if (want.some(w => learned.includes(w))) return true;
    return (char.talents || []).some(t => {
        const keys = typeof t === 'string' ? [slug(t)] : [slug(t?.id), slug(t?.name)];
        return keys.some(k => want.includes(k));
    });
}

/** Free casting (Weave & Cast, and casting from a grimoire) needs Spellcraft — the path alone is not enough. */
export function canFreeCast(char) { return !!char && hasTalent(char, 'spellcraft'); }

function symbolsOf(char) { return (char.symbols || []).filter(Boolean); }

/**
 * Check a path against a character.
 * @returns {{ ok:boolean, missing:object[], met:object[], xp:number }}
 *   Each item: { type:'talent'|'anyTalent'|'attr'|'skill'|'anySkill'|'patron'|'symbol', key, label, cost, from?, to? }.
 *   `xp` is the cost of everything missing that XP can buy (talents, ratings, Symbols).
 */
export function checkPath(char = {}, pathId = 'none') {
    const req = PATH_REQUIREMENTS[pathId] || {};
    const missing = [], met = [];
    const put = (ok, item) => (ok ? met : missing).push(item);

    for (const id of req.talents || []) put(hasTalent(char, id), { type: 'talent', key: id, label: PATH_TALENTS[id]?.name || id, cost: PATH_TALENTS[id]?.cost || 0 });
    if (req.anyTalent) {
        const owned = req.anyTalent.find(id => hasTalent(char, id));
        const grant = req.grant || [req.anyTalent[0]];
        put(!!owned, { type: 'anyTalent', key: owned || grant[0], label: owned ? (PATH_TALENTS[owned]?.name || owned) : grant.map(id => PATH_TALENTS[id]?.name || id).join(' + '), cost: owned ? 0 : grant.reduce((s, id) => s + (PATH_TALENTS[id]?.cost || 0), 0), grant });
    }
    // Ratings only matter for a talent you still have to buy, or for paths with no talent (Cantor's and the Psion's are always checked).
    const needTalent = req.anyTalent ? !req.anyTalent.some(id => hasTalent(char, id)) : true;
    for (const [a, min] of Object.entries(req.attrs || {})) {
        if (!needTalent && req.anyTalent) continue;
        const have = attrOf(char, a);
        put(have >= min, { type: 'attr', key: a, label: `${cap(a)} ${min}+`, from: have, to: min, cost: have >= min ? 0 : attributeCost(have, min) });
    }
    for (const [s, min] of Object.entries(req.skills || {})) {
        if (!needTalent && req.anyTalent) continue;
        const have = skillOf(char, s);
        put(have >= min, { type: 'skill', key: s, label: `${cap(s)} ${min}+`, from: have, to: min, cost: have >= min ? 0 : skillCost(have, min) });
    }
    if (req.anySkill) {
        const entries = Object.entries(req.anySkill);
        const ok = entries.find(([s, min]) => skillOf(char, s) >= min);
        const [s, min] = ok || entries[0];
        const have = skillOf(char, s);
        put(!!ok, { type: 'anySkill', key: s, label: entries.map(([k, m]) => `${cap(k)} ${m}+`).join(' or '), from: have, to: min, cost: ok ? 0 : skillCost(have, min) });
    }
    if (req.patron) put(!!(char.patron || char.boundPatron), { type: 'patron', key: 'patron', label: 'A Patron', cost: 0 });
    if (req.symbols) {
        const have = symbolsOf(char).length;
        put(have >= req.symbols, { type: 'symbol', key: 'symbol', label: 'A Patron\'s Symbol', cost: have >= req.symbols ? 0 : (req.symbols - have) * SYMBOL_COST });
    }
    return { ok: missing.length === 0, missing, met, xp: missing.reduce((s, m) => s + (m.cost || 0), 0) };
}

/** Skill caps: a rating raised for a path may not pass its Attribute (SRD). Returns the attribute a skill rides on. */
export const SKILL_ATTRIBUTE = { melee: 'body', ranged: 'wits', athletics: 'body', stealth: 'wits', endurance: 'body', craft: 'wits', sway: 'presence', deception: 'presence', performance: 'presence', insight: 'wits', lore: 'wits', arcana: 'wits', psionics: 'spirit' };

/**
 * XP the character has spent, counted the way the editor counts it
 * (Attributes, the twelve Skills plus Psionics, talents, assets, equipment, Followers).
 */
export function xpSpent(char = {}) {
    let spent = ATTRS.reduce((s, a) => s + attributeCost(1, attrOf(char, a)), 0);
    for (const [s, v] of Object.entries(char.skills || {})) spent += skillCost(0, Number(v) || 0);
    if (char.skills?.psionics === undefined && char.psionics) spent += skillCost(0, Number(char.psionics) || 0);
    for (const t of char.talents || []) spent += typeof t === 'object' ? Number(t?.cost) || 0 : 0;
    for (const a of char.assets || []) spent += Number(a?.cost) || 0;
    for (const e of char.equipment || []) spent += Number(e?.cost) || 0;
    for (const f of char.followers || []) spent += followerCost(f?.cap);
    return spent;
}

/**
 * XP spent on things the sheet does not price: Wonders and their upkeep,
 * Codex Rites, Songs, monk talents and techniques bought in Spellcraft.
 * It lives in `xpOffSheet`, so editing the sheet cannot lose it. Characters
 * saved before that field existed carried it inside `xpSpent`.
 */
export function xpOffSheet(char = {}) {
    if (Number.isFinite(char.xpOffSheet)) return char.xpOffSheet;
    const projects = (char.crafting?.projects || [])
        .reduce((s, p) => s + (p.status === 'complete' ? Number(p.cost) || 0 : 0), 0);
    return Math.max(0, projects, (Number(char.xpSpent) || 0) - xpSpent(char));
}

export function xpAvailable(char = {}) {
    return Math.max(0, (Number(char.totalXp) || 32) - xpSpent(char) - xpOffSheet(char));
}

/** Spend XP on something off the sheet. Mutates; returns the fields to save. */
export function spendXp(char, amount) {
    char.xpOffSheet = xpOffSheet(char) + (Number(amount) || 0);
    char.xpSpent = xpSpent(char) + char.xpOffSheet;
    return { xpSpent: char.xpSpent, xpOffSheet: char.xpOffSheet };
}

/**
 * The changes that would give a character everything a path needs that XP can buy.
 * Patrons and Symbols are chosen by the player, so `choices` supplies them:
 * { patron, symbols:[patronId,…] }. Returns { updates, spend, unresolved }.
 */
export function planPath(char = {}, pathId, choices = {}) {
    const check = checkPath(char, pathId);
    const updates = { magicPath: pathId };
    const talents = [...(char.talents || [])];
    const learned = [...(char.learnedTalents || [])];
    const skills = { ...(char.skills || {}) };
    const unresolved = [];
    let spend = 0;

    const addTalent = id => {
        const rec = PATH_TALENTS[id];
        if (!rec || hasTalent({ talents, learnedTalents: learned }, id)) return;
        const { aliases, ...record } = rec;
        talents.push({ ...record, source: 'path', learnedFor: pathId });
        if (!learned.includes(id)) learned.push(id);
        spend += rec.cost;
    };

    for (const m of check.missing) {
        if (m.type === 'talent') addTalent(m.key);
        else if (m.type === 'anyTalent') m.grant.forEach(addTalent);
        else if (m.type === 'attr') { updates[m.key] = m.to; spend += m.cost; }
        else if (m.type === 'skill' || m.type === 'anySkill') {
            const attr = SKILL_ATTRIBUTE[m.key];
            const attrRating = updates[attr] ?? attrOf(char, attr);
            if (m.to > attrRating) { unresolved.push({ ...m, reason: 'cap', attr }); continue; }
            skills[m.key] = m.to; spend += m.cost;
        } else if (m.type === 'patron') {
            if (choices.patron) updates.patron = choices.patron; else unresolved.push(m);
        } else if (m.type === 'symbol') {
            const picked = (choices.symbols || []).filter(Boolean);
            if (!picked.length) { unresolved.push(m); continue; }
            updates.symbols = [...new Set([...(char.symbols || []), ...picked])];
            const added = updates.symbols.length - (char.symbols || []).length;
            const assets = [...(char.assets || [])];
            for (const id of picked.filter(p => !(char.symbols || []).includes(p))) assets.push({ name: `Patron's Symbol (${id})`, tier: 'Minor', cost: SYMBOL_COST, symbolFor: id });
            updates.assets = assets;
            spend += added * SYMBOL_COST;
        }
    }
    updates.talents = talents;
    updates.learnedTalents = learned;
    updates.skills = skills;
    if (skills.psionics !== undefined) updates.psionics = skills.psionics;
    return { updates, spend, unresolved, check };
}

export function requirementSummary(pathId) {
    const req = PATH_REQUIREMENTS[pathId] || {};
    const parts = [];
    for (const id of req.talents || []) parts.push(`${PATH_TALENTS[id].name} (${PATH_TALENTS[id].cost} XP)`);
    if (req.anyTalent) parts.push(`a Monk talent, e.g. ${(req.grant || []).map(id => `${PATH_TALENTS[id].name} (${PATH_TALENTS[id].cost} XP)`).join(' + ')}`);
    if (req.patron) parts.push('a Patron');
    if (req.symbols) parts.push(`a Patron's Symbol (${SYMBOL_COST} XP each)`);
    for (const [a, m] of Object.entries(req.attrs || {})) parts.push(`${cap(a)} ${m}+`);
    for (const [s, m] of Object.entries(req.skills || {})) parts.push(`${cap(s)} ${m}+`);
    if (req.anySkill) parts.push(Object.entries(req.anySkill).map(([s, m]) => `${cap(s)} ${m}+`).join(' or '));
    return parts;
}

// Path-access talents that older versions put in learnedTalents just for
// choosing a path, without the talent on the sheet or its XP. Also the ids of
// talents that exist in no book.
const ACCESS_IDS = ['spellcraft', 'familiar', 'thiasos', 'codex', 'cantors-path', 'craft-of-the-hedge', 'pact-whisperer'];
const INVENTED_IDS = ['psionic-training', 'monastic-training', 'craft-of-the-psion'];

/**
 * Remove path talents a character was given for free. A learned id stays only
 * if the talent itself is on the sheet. Returns the ids removed (and mutates).
 */
export function stripFreePathTalents(char) {
    if (!char || !Array.isArray(char.learnedTalents) || !char.learnedTalents.length) return [];
    const onSheet = id => (char.talents || []).some(t => {
        const keys = typeof t === 'string' ? [slug(t)] : [slug(t?.id), slug(t?.name)];
        return keys.includes(id) || (id === 'thiasos' && keys.includes('familiar')) || (id === 'familiar' && keys.includes('thiasos'));
    });
    const removed = char.learnedTalents.filter(id => {
        const s = slug(id);
        return INVENTED_IDS.includes(s) || (ACCESS_IDS.includes(s) && !onSheet(s));
    });
    if (removed.length) char.learnedTalents = char.learnedTalents.filter(id => !removed.includes(id));
    return removed;
}
