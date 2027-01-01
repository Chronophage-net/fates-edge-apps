// Loads parties, scenarios, foes and prices. Foes, Harm and Story Beat costs
// are read from the client's SRD bestiary, and talent costs from its SRD pages,
// each time the suite runs.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, basename, extname, isAbsolute, resolve } from 'node:path';
import { SRD_BESTIARY } from '../../../utilities/javascript/fates-edge-web-client/js/features/encounters/srd-bestiary.js';
import { getTierFromXp } from '../../../utilities/javascript/fates-edge-web-client/js/core/tiers.js';
import { SUPPORTED_TALENTS } from './talents.mjs';

export const HERE = dirname(dirname(fileURLToPath(import.meta.url)));
const CLIENT = join(HERE, '../../utilities/javascript/fates-edge-web-client');
const SRD_DIR = join(CLIENT, 'data/docs/srd');
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const plain = html => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
const key = name => String(name).toLowerCase().replace(/[’']/g, "'").trim();
/** '[TIDE] Undertow' -> 'Undertow' */
const bare = name => name.replace(/^\[[^\]]+\]\s*/, '').replace(/’/g, "'");

/** Name -> file for the JSON files in a folder. */
export function listFiles(folder) {
  return Object.fromEntries(readdirSync(join(HERE, folder)).filter(f => f.endsWith('.json')).sort()
    .map(f => [basename(f, '.json'), join(HERE, folder, f)]));
}

/** Load by short name, or by path to a file of your own. */
export function load(folder, name) {
  const known = listFiles(folder);
  const file = known[name] || (extname(name) === '.json' && (isAbsolute(name) ? name : resolve(name)));
  if (!file || !existsSync(file)) {
    throw new Error(`No ${{ parties: 'party', scenarios: 'scenario', spreads: 'spread' }[folder]} named "${name}". Known: ${Object.keys(known).join(', ')}. A path to a .json file also works.`);
  }
  let data;
  try { data = json(file); } catch (error) { throw new Error(`${basename(file)} isn't valid JSON, so look for a missing or extra comma or quote. ${error.message}.`); }
  if (folder === 'parties') return { id: basename(file, '.json'), ...asParty(data, basename(file, '.json')) };
  return { id: basename(file, '.json'), ...data };
}

/** Accept a playtest party, or character sheets as the web client exports them. */
function asParty(data, name) {
  if (Array.isArray(data?.characters) && data.characters.every(c => c.attributes)) return data;
  const sheets = Array.isArray(data) ? data : data?.characters || (data?.body ? [data] : null);
  if (!sheets?.length) throw new Error(`${name}: expected a party file, or one or more character sheets from the web client.`);
  return { name, tier: sheets[0].tier || 'I', about: 'Imported character sheets.', characters: sheets.map(fromSheet) };
}

/** A web client character sheet -> a playtest character, with a guessed role. */
export function fromSheet(s) {
  const entries = (s.talents || []).map(t => (typeof t === 'string' ? { name: t } : t)).filter(t => t?.name);
  const talents = entries.map(t => t.name);
  const has = name => talents.some(t => t.startsWith(name));
  const skills = Object.fromEntries(Object.entries(s.skills || {}).map(([k, v]) => [k.toLowerCase(), Number(v) || 0]).filter(([, v]) => v > 0));
  const shield = !!s.shieldType && s.shieldType !== 'none';
  const shoots = (skills.ranged || 0) > (skills.melee || 0);
  const role = has("Cantor's Path") ? 'cantor' : has('Spellcraft') ? 'wizard' : has('Codex') ? 'runekeeper' : has('Greater Pactwright') ? 'summoner'
    : has('Backstab') ? 'rogue' : has('Inspire') || has('Field Dressing') || has('Tactical Relay') ? 'support' : shield ? 'protector' : shoots ? 'archer' : 'striker';
  const weapon = shoots ? 'bow' : has('Disciplined Body') ? 'unarmed' : { light: 'light', medium: 'medium', heavy: 'heavy' }[String(s.weaponClass || '').toLowerCase()] || 'none';
  const number = k => Number(s[k] ?? s.attributes?.[k] ?? 1);
  return {
    name: s.name, concept: s.tagline || s.concept || '', attributes: { body: number('body'), wits: number('wits'), spirit: number('spirit'), presence: number('presence') },
    skills, talents, costs: Object.fromEntries(entries.filter(t => Number.isFinite(t.cost)).map(t => [t.name, t.cost])),
    weapon, armor: ['light', 'medium', 'heavy'].includes(s.armorType) ? s.armorType : 'none', shield, role,
  };
}

// ─── Foes ────────────────────────────────────────────────────────

/** A bestiary entry in the engine's shape, with its Story Beat menu by name. */
export function foe(id, bestiary = SRD_BESTIARY) {
  const entry = bestiary.find(f => f.id === id || f.id === `srd-${id}` || key(f.name) === key(id));
  if (!entry) throw new Error(`No foe "${id}" in the SRD bestiary. Known: ${bestiary.map(f => f.id.replace(/^srd-/, '')).join(', ')}`);
  const moves = {};
  for (const spend of entry.sb_spends || []) {
    moves[bare(spend.name)] = { cost: Number(spend.cost), harm: Number(/Harm (\d+)/.exec(spend.effect || '')?.[1] || 0) };
  }
  // Its follow-through costs nothing; its big spend is bought once a scene. Vessk's Undertow is his own.
  const follow = (entry.sb_spends || []).find(s => s.follow_through);
  const big = /vessk/.test(entry.id) ? null : (entry.sb_spends || []).find(s => s.signature);
  const special = text => (entry.specials || []).some(s => s.name === text);
  // An ordinary attack is the first plain priced hit on the menu. A foe that
  // prints none (the Wolf) attacks for 1 SB at its listed Harm, at most 2 from TL 6.
  const notPlain = /^(Pile On|Ritual Chant|Rearing Charge|Maul|Lance Charge|Tremor|Burst|Undertow|Relentless Assault|Drowned Captain's Wrath|The Full Weight|Everything Burns|Bring It Down|Carry One Off)$/;
  const named = Object.entries(moves).find(([name, m]) => m.harm > 0 && !notPlain.test(name));
  const attack = named ? { name: named[0], ...named[1] } : { name: 'Attack', cost: 1, harm: entry.tl >= 6 ? Math.min(2, entry.harm) : entry.harm };
  return {
    id: entry.id, name: entry.name.replace(/ the Drowned Captain$/, '').replace(/^Greater Spirit[^A-Za-z]*/, '').replace(/[()]/g, ''),
    follow: follow && bare(follow.name), big: big && { name: bare(big.name), cost: Number(big.cost) },
    tl: entry.tl, armor: Number(entry.armor) || 0, fatigueCap: Number(entry.fatigue) || 3,
    resilience: parseInt(entry.resilience, 10) || 3, attack, moves,
    cowardly: special('Cowardly'), fanatic: special('Fanatic'),
    incorporeal: /half physical Harm/i.test(entry.gear || ''),
    boss: entry.tl >= 7, drownedCaptain: /vessk/.test(entry.id),
  };
}

// ─── Characters ──────────────────────────────────────────────────

let prices = null;
/** Talent name -> XP, from the client's talent files and SRD page. */
export function talentPrices() {
  if (prices) return prices;
  prices = new Map();
  const dir = join(CLIENT, 'data/talents');
  for (const f of readdirSync(dir).filter(f => f.endsWith('.json'))) {
    const t = json(join(dir, f));
    if (t.name && Number.isFinite(Number(t.cost))) prices.set(key(t.name), Number(t.cost));
  }
  const page = readFileSync(join(SRD_DIR, 'talents.html'), 'utf8');
  for (const m of page.matchAll(/<td>([^<]+?)\s*<span class="badge badge-gold">(\d+) XP<\/span>/g)) prices.set(key(plain(m[1])), Number(m[2]));
  // The full entries lower on the page: "<strong>Iron Skin</strong> · 2 XP · passive"
  for (const m of page.matchAll(/<strong>([^<]+)<\/strong>\s*(?:·|&middot;)\s*(\d+) XP/g)) if (!prices.has(key(m[1]))) prices.set(key(plain(m[1])), Number(m[2]));
  return prices;
}

const WEAPONS = ['none', 'unarmed', 'light', 'medium', 'heavy', 'bow'];
const ROLES = ['striker', 'protector', 'rogue', 'archer', 'support', 'runekeeper', 'wizard', 'summoner', 'cantor', 'witch', 'monk'];
const ARMOR = { none: 0, light: 1, medium: 2, heavy: 3 };
const ladder = (rating, step) => (rating * (rating + 1)) / 2 * step; // 1..rating, each new level costs step x level

/** XP a character's sheet adds up to, with anything the app has no price for. */
export function audit(c) {
  let xp = 0;
  const unknown = [], idle = [];
  for (const v of Object.values(c.attributes)) xp += ladder(v, 3) - 3;
  for (const v of Object.values(c.skills)) xp += ladder(v, 2);
  for (const name of c.talents) {
    const cost = c.costs?.[name] ?? talentPrices().get(key(name));
    if (cost === undefined) unknown.push(name); else xp += cost;
    if (!SUPPORTED_TALENTS.has(name)) idle.push(name);
  }
  for (const cost of Object.values(c.gear || {})) xp += cost;
  for (const f of c.followers || []) xp += f.cap ** 2;
  return { xp, tier: getTierFromXp(xp).tier, unknown, idle };
}

/** A fresh, playable copy of a character. */
export function ready(c, tier = 2) {
  const [body, wits, spirit, presence] = ['body', 'wits', 'spirit', 'presence'].map(a => c.attributes[a]);
  if (![body, wits, spirit, presence].every(v => v >= 1)) throw new Error(`${c.name}: attributes need body, wits, spirit and presence of 1 or more.`);
  if (!(c.armor in ARMOR)) throw new Error(`${c.name}: armor must be ${Object.keys(ARMOR).join(', ')}.`);
  if (!WEAPONS.includes(c.weapon)) throw new Error(`${c.name}: weapon must be ${WEAPONS.join(', ')}.`);
  if (!ROLES.includes(c.role)) throw new Error(`${c.name}: role must be ${ROLES.join(', ')}.`);
  const talents = new Set(c.talents);
  return {
    name: c.name, body, wits, spirit, presence, tier, skills: { ...c.skills }, talents, tactics: { ...c.tactics },
    role: c.role, weapon: c.weapon, armor: ARMOR[c.armor], shield: !!c.shield,
    fatigueCap: body + (talents.has('Conditioning') ? 1 : 0), fatigue: 0, knots: 0, harm: 0, boons: 0, obligation: 0, corruption: 0,
    guardian: (c.followers || []).filter(f => f.type === 'guardian').map(f => ({ cap: f.cap, armor: 2, fatigue: 0, wounds: 0, standFirm: !!f.standFirm }))[0] || null,
    hound: (c.followers || []).find(f => f.type === 'hound') || null,
    drill: (c.followers || []).some(f => f.passive === 'melee') ? 1 : 0,
  };
}

export const tierNumber = t => ({ I: 1, II: 2, III: 3, IV: 4, V: 5 }[t] || Number(t) || 2);
export const muster = party => party.characters.map(c => ready(c, tierNumber(party.tier)));

// ─── Has the rules text moved since the engine was last checked? ─

const LOCK = join(HERE, 'rules-lock.json');
const WATCHED = {
  'combat.html': ['Weapons by Weight Class', 'Ranged Weapons and Ammunition', 'Armor', 'Turn Structure', 'Move', 'Attack', 'Protect', 'Defend', 'Shove', 'Hiding', 'What Stacks', 'Margin Pierce', 'Effect of Fatigue', 'Taking Harm and Fatigue — The Procedure', 'Recovery'],
  'running-the-game.html': ['Scaling a Fight to the Party', 'Resolving an Adversary', 'Boss Activations and Phase Changes'],
};
const hash = text => createHash('sha256').update(text).digest('hex').slice(0, 12);

function section(html, title) {
  const heads = [...html.matchAll(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/g)];
  const at = heads.findIndex(h => plain(h[2]) === title);
  if (at < 0) return null;
  const end = heads.slice(at + 1).find(h => h[1] <= heads[at][1]);
  return plain(html.slice(heads[at].index, end ? end.index : undefined));
}

/** Fingerprints of every rule, talent and foe the engine models. */
export function fingerprints() {
  const out = {};
  for (const [file, titles] of Object.entries(WATCHED)) {
    const html = readFileSync(join(SRD_DIR, file), 'utf8');
    for (const title of titles) {
      const text = section(html, title);
      out[`rule: ${title}`] = text ? hash(text) : 'missing';
    }
  }
  const rows = new Map();
  for (const m of readFileSync(join(SRD_DIR, 'talents.html'), 'utf8').matchAll(/<tr><td>([^<]+?)\s*<span class="badge badge-gold">[\s\S]*?<\/tr>/g)) rows.set(plain(m[1]), plain(m[0]));
  for (const f of readdirSync(join(CLIENT, 'data/talents')).filter(f => f.endsWith('.json'))) {
    const t = json(join(CLIENT, 'data/talents', f));
    rows.set(t.name, `${t.cost} ${t.effect}`);
  }
  for (const name of [...SUPPORTED_TALENTS].sort()) if (rows.has(name)) out[`talent: ${name}`] = hash(rows.get(name));
  for (const f of SRD_BESTIARY) out[`foe: ${f.name}`] = hash(JSON.stringify([f.tl, f.harm, f.fatigue, f.armor, f.resilience, f.gear, f.specials, f.sb_spends]));
  return out;
}

export function drift() {
  const now = fingerprints();
  const was = existsSync(LOCK) ? json(LOCK) : {};
  return [...new Set([...Object.keys(was), ...Object.keys(now)])].filter(k => was[k] !== now[k]);
}
export const lockFile = LOCK;
