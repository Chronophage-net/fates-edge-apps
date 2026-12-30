import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DOC_DESCRIPTIONS } from './doc-descriptions.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

// ─── Configuration ────────────────────────────────────────────────
const DATA_DIRS = [
  { dir: 'data/patrons', type: 'simple' },
  { dir: 'data/terrestrial', type: 'simple' },
  { dir: 'data/religions', type: 'simple' },
  { dir: 'data/adventures', type: 'simple' },
  { dir: 'data/factions', type: 'simple' },
  { dir: 'data/regions', type: 'simple' },
  { dir: 'data/docs', type: 'docs' },
];

const EXCLUDED_FILES = new Set(['manifest.json', 'manifest-core.json', 'manifest-core.json.tmp']);
// FIX: EXCLUDED_FILES only ever caught the exact name "manifest.json" --
// any *other* manifest-shaped file living alongside real data (e.g.
// data/factions/factions-manifest.json, a leftover/alternate manifest)
// slipped through the `f.endsWith('.json')` filter below and got listed
// as if it were a real faction/patron/etc. entry, which then 404s when
// something tries to fetch "factions-manifest.json" as actual content.
const EXCLUDED_FILE_PATTERN = /manifest.*\.json(\.tmp)?$/i;

// ─── Category mapping: subdir → category info ────────────────────
const CATEGORY_MAP = {
  'es': { id: 'es', label: 'Español', path: '/data/docs/es/' },
  'de': { id: 'de', label: 'Deutsch', path: '/data/docs/de/' },
  'fr': { id: 'fr', label: 'Français', path: '/data/docs/fr/' },
  'core': { id: 'core', label: 'Core', path: '/data/docs/core/' },
  'quickstart': { id: 'quickstart', label: 'Quickstart', path: '/data/docs/quickstart/' },
  'srd': { id: 'core', label: 'Core', path: '/data/docs/srd/', book: true },
  'players-guide': { id: 'players-guide', label: 'Player\'s Guide', path: '/data/docs/players-guide/', book: true },
  'gm-guide': { id: 'gm-guide', label: 'GM Guide', path: '/data/docs/gm-guide/', book: true },
  'resources': { id: 'resources', label: 'Resources', path: '/data/docs/resources/' },
  'adventures': { id: 'adventures', label: 'Adventures', path: '/data/docs/adventures/' },
  'expansions': { id: 'expansions', label: 'Expansions', path: '/data/docs/expansions/' },
  'novels': { id: 'novels', label: 'Novels & Novellas', path: '/data/docs/novels/' },
  'anthology': { id: 'anthology', label: 'Anthology', path: '/data/docs/anthology/' },
  'travel': { id: 'travel', label: 'World', path: '/data/docs/travel/' },
  'design': { id: 'design', label: 'Design', path: '/data/docs/design/' },
  // Kon'reh and Toll & Veil are each a single standalone mini-game
  // reference rather than a full expansion or line of their own -- they
  // share the 'other-games' category id/label so they land in one
  // "Other Games" section instead of each getting its own single-item
  // category tile.
  'konreh': { id: 'other-games', label: 'Other Games', path: '/data/docs/konreh/' },
  'tollveil': { id: 'other-games', label: 'Other Games', path: '/data/docs/tollveil/' },
  'uploaded': { id: 'uploaded', label: 'Uploaded', path: '/data/docs/uploaded/' },
  // Witnessed Prey and Saikou Compendium are Fate's Edge expansions, so
  // they share the 'expansions' category id/label with the rest of the
  // Expansions folder even though each lives in its own book directory.
  'witnessed-prey': { id: 'expansions', label: 'Expansions', path: '/data/docs/witnessed-prey/', book: true },
  'saikou-compendium': { id: 'expansions', label: 'Expansions', path: '/data/docs/saikou-compendium/', book: true },
  // Travel-category books are chaptered directories built by
  // fates-edge-docs/tools/build_travel_books.py.
  'complete-worldbook': { id: 'travel', label: 'World', path: '/data/docs/complete-worldbook/', book: true },
  'southern-realms': { id: 'travel', label: 'World', path: '/data/docs/southern-realms/', book: true },
  'way-of-silk': { id: 'travel', label: 'World', path: '/data/docs/way-of-silk/', book: true },
  'kingdoms-of-brass': { id: 'travel', label: 'World', path: '/data/docs/kingdoms-of-brass/', book: true },
  'eastern-realms': { id: 'travel', label: 'World', path: '/data/docs/eastern-realms/', book: true },
  'amaranthine': { id: 'travel', label: 'World', path: '/data/docs/amaranthine/', book: true },
};

const SUBDIRS = Object.keys(CATEGORY_MAP);

// Curated shelf copy; keep filename-derived IDs stable for saved reading links.
const DOC_METADATA = {
  'novels/index.html': {
    id: 'novels_catalog',
    title: 'Novels & Novellas — Catalog',
    description: 'Browse the complete long-form fiction collection.',
    author: 'Nicholas A. Gasper',
  },
  // Display titles for possessives the filename cannot carry. Only `title`
  // changes; the id is still derived from the filename, so saved links hold.
  'expansions/Fates_-_Edge_-_-The-_-Artificers-_-Codex.html': { title: "The Artificer's Codex", description: "Designing, crafting, and playing wonders, argued by two brothers: workshops, components, project timers, flaws, and sample creations." },
  'expansions/Fates_-_Edge_-_-The-_-Unbalanced-_-Ledger.html': { title: "The Unbalanced Ledger", description: "A campaign toolkit for trade as regional pressure: bargains, markets, caravan scores, regional Diamond suites, Zakov, and the City of Cinder." },
  'expansions/Fates_-_Edge_-_-Gray-_-Wanderers-_-Grimoire.html': { title: "The Gray Wanderer's Grimoire", description: "A traveler’s guide to the six magical roads: how peoples see magic, Patrons, free casting, summoning, invocation, witchcraft, and psionics." },
  'expansions/Fates_-_Edge_-_-Dragons-_-Lair.html': { title: "Dragon's Lair", description: "Lair, hoard, and allegiance generators, named elder dragons, dragon cults, draconic rites, and artifacts for Tier III–V play." },
  'expansions/Fates_-_Edge_-_-Linns-_-Mists-_-and-_-Iron.html': { title: 'Linn: Mists and Iron', description: "A campaign companion for the Linn seafarers of the north: clan and ship sheets, a season wheel, raids, oath-law, and blood-silver." },
  'expansions/Fates_-_Edge_-_-The-_-Cartomancers-_-Compass.html': { title: "The Cartomancer's Compass", description: "Cards as scene generator and as witchcraft: suits, ranks, court cards, regional meanings, and GM tools for reading any draw." },
  'adventures/Fates_-_Edge_-_-Within-the-Demons-Eye-Saga.html': { title: "Within the Demon's Eye", description: "Tier II–III · four linked modules. A legacy saga of House Fenwood across five centuries; Book Four also runs alone." },
  // Subtitles whose colon or comma the filename dropped, and Kon'reh's spelling.
  'expansions/Fates_-_Edge_-_-Malachai-_-the-_-Chained-_-Angel.html': { title: 'Malachai, the Chained Angel', description: "The Chained Angel and Mother of Monsters: the Worn, the first vampires, cursed lineages, follower options, rites, and the rivalry with the Daughters of the Cord." },
  'resources/Fates_-_Edge_-_-Sample_-_Playthrough_-_-The_-_Broken_-_Caravan.html': { title: 'Sample Playthrough: The Broken Caravan' },
  'tollveil/Toll-_-Veil-_-The-_-Definitive-_-Guide.html': { title: 'Toll & Veil: The Definitive Guide' },
  "konreh/Kon'reh-_-The-_-Definitive-_-Guide.html": { title: "Kon'reh: The Definitive Guide" },
  // Kon'reh is a different game: shelve its quickstart with its definitive guide.
  "quickstart/Kon'reh-_-Quickstart.html": { title: "Kon'reh Quickstart", category: 'other-games', categoryLabel: 'Other Games' },
  // The core shelf has two SRD editions; name the long single page plainly.
  'Fates_-_Edge_-_-Systems_-_Reference_-_Document.html': {
    title: 'SRD — Single-Page Edition',
    description: 'The whole Systems Reference Document on one page, for searching and printing. The chaptered reader edition is the easier read.',
  },
  // Root-level files are keyed by bare filename.
  'Fates_-_Edge_-_-The-_-Invokers-_-Guide.html': { title: "The Invoker's Guide" },
  'expansions/Fates_-_Edge_-_-The-_-Five-_-Daughters-_-of-_-Inaea.html': {
    title: 'The Five Daughters of Inaea',
    description: "Romance and devotion: the Iron Rose, Inaea’s four daughters and the contested fifth seat, practices, rival faiths, and a sanctuary adventure.",
    author: 'Nicholas A. Gasper',
  },
  // Shelf descriptions for the Expansions category. Titles here restore
  // punctuation the filename cannot carry; ids still come from the filename.
  'expansions/Fates_-_Edge_-_-Advanced-_-Campaigns.html': { description: "A GM toolkit for long campaigns: a session-zero builder, threat and momentum tracking, Player Agency Points, and legacy workshops." },
  'expansions/Fates_-_Edge_-_-Amaranthine-_-Sea.html': { description: "Maritime campaigns: ships and crews, voyages and heists, sea magic, harbor credit, and ready adventure outlines." },
  'expansions/Fates_-_Edge_-_-Art-_-of-_-War.html': { description: "Command, battle, and campaigns: choose a theater of war, rate units, resolve battles, and run sieges and supply with clocks." },
  'expansions/Fates_-_Edge_-_-Assets-_-Allies-_-and-_-Adversaries.html': { title: "Assets, Allies, and Adversaries", description: "Holdings, companions, and organizations: asset sheets, worldly Patrons, upkeep and betrayal timers, and market shocks." },
  'expansions/Fates_-_Edge_-_-Black-_-Banners.html': { description: "Mercenary companies: condotta contracts, loyalty and camp life, followers, and a war-table wargame extension." },
  'expansions/Fates_-_Edge_-_-Character-_-Options-_-Compendium.html': { description: "The earlier collection of monk, pact-wright, witch, and artificer options, kept for reference." },
  'expansions/Fates_-_Edge_-_-Builds-_-Archetypes-_-and-_-Talents.html': { title: "The Fourth Chair", description: "An Edgewalker's guide to builds and party composition: five regional companies, 57 builds from Tier I to Tier V, and a catalog of playable talents." },
  'expansions/Fates_-_Edge_-_-Daughters-_-of-_-the-_-Unbroken-_-Cord.html': { description: "A mendicant coven bound to the High Mother: Cord obligations, player options, rites, and a conspiracy that props up and culls dynasties." },
  'expansions/Fates_-_Edge_-_-Horror-_-Campaigns.html': { description: "Horror play with safety tools first: Dread, horror conditions, environmental pressure, campaign timers, and deck generators." },
  'expansions/Fates_-_Edge_-_-Modern-_-Noir.html': { description: "A modern-noir campaign frame: case clocks, networks and leverage, heat timers, magic in the city, and card generators." },
  'expansions/Fates_-_Edge_-_-Peoples-_-and-_-Cultures.html': { title: "Peoples and Cultures, Volume I", description: "Stone, root, and threshold: the Aeler, the Lethai, the threshold folk, and beastfolk and dragonfolk, with customs, backgrounds, and rites." },
  'expansions/Fates_-_Edge_-_-Peoples-_-and-_-Cultures-_-Volume-_-II.html': { title: "Peoples and Cultures, Volume II", description: "Beyond the paved roads: the Ykrul of the Violet Steppe, the Vilikari road people, the Mistlands, and the Deep Roads." },
  'expansions/Fates_-_Edge_-_-Peoples-_-and-_-Cultures-_-Volume-_-III.html': { title: "Peoples and Cultures, Volume III", description: "Courts, cities, and coasts: Viterra, Thepyrgos, the Narethi of the deep desert, and Zakov and the Drowned Court." },
  'expansions/Fates_-_Edge_-_-Peoples-_-and-_-Cultures-_-Volume-_-IV.html': { title: "Peoples and Cultures, Volume IV", description: "Twelve more cultures, from Ecktorians and Silkstranders to the Trow and Morag’s Ash Hags, each with an Affinity, a Limit, Gifts, and a String." },
  'expansions/Fates_-_Edge_-_-Political-_-Intrigue.html': { description: "Factions, courts, and conspiracies: Favor, Leverage, and Exposure, running a noble household, and the adventure Blood on the Belworth." },
  'expansions/Fates_-_Edge_-_-Psionics.html': { description: "The Silent Art: a Psionics skill and Mental Strain, psionic Arts and talents, the silent orders, their history, and a psychic bestiary." },
  'expansions/Fates_-_Edge_-_-Rites-_-by-_-Patron.html': { description: "A catalog of rites for every Patron, each with its tier, XP cost, invocation cost, duration, and Obligation." },
  'expansions/Fates_-_Edge_-_-Roads-_-Caravans-_-and-_-Cities.html': { title: "Roads, Caravans, and Cities", description: "Three play modes: wilderness expeditions, desert caravans, and city play, with Moira’s journals of the wilds." },
  'expansions/Fates_-_Edge_-_-Sand-_-and-_-Seal.html': { title: "Sand and Seal: Ashaan", description: "Ashaan and the south: the fallen Ashaani Empire, its people and factions, the Kalrantha Amulet, fear as a resource, and a campaign frame." },
  'expansions/Fates_-_Edge_-_-Tactical-_-Play.html': { description: "An optional grid overlay for combat: movement, zones of control, cover, flanking, weapon tags, and a cheat sheet." },
  'expansions/Fates_-_Edge_-_-The-_-Complete-_-Guide-_-to-_-Monks.html': { description: "Brother Tarn’s guide to the still point: monk talents, monastic traditions, the psionic monk, the Three-Temples Monastery, and a sample adventure." },
  'expansions/Fates_-_Edge_-_-The-_-Knaves-_-Regret.html': { title: "Vhasia: The Knave's Regret", description: "Vhasia’s fractured cantons: knights and factions, Patrons of the armored, chivalric talents, jousts and raids, and a political primer." },
  'expansions/Fates_-_Edge_-_-The-_-Ninth-_-Taboo.html': { description: "Field notes on the empty place at the table: how different peoples name and keep the Ninth, and how to bring the taboo into play." },
  'expansions/Fates_-_Edge_-_-The-_-Peoples-_-Die.html': { title: "The People's Die", description: "A tongue-in-cheek community variant that converts the core rules to d6s, with its own economy, sample characters, and FAQ." },
  'expansions/Fates_-_Edge_-_-The-_-Threadweavers-_-Spellbook.html': { title: "The Threadweaver's Spellbook", description: "Lysandra of the Amber Gate’s grammar of the raw Weave: cantrips, defensive and elemental arts, recoil, talents, builds, and tags." },
  'expansions/Fates_-_Edge_-_-The-_-Three-_-Reckonings.html': { description: "Calendars of the Amaranthine world: the Old Count, the Civil Count, and the Seven Wells, with a concordance and a guide to saying dates." },
  'expansions/Fates_-_Edge_-_-The-_-Two-_-Fires.html': { description: "The Everflame and the Temple of Light: their doctrines, the Chain-Lanterns, the Patrons they share, the quiet war between them, and campaign frames." },
  'expansions/Fates_-_Edge_-_-The-_-Velvet-_-Touch.html': { description: "Heists, secrets, and the Velvet Court: thief talents, rogue builds, forgery, fences, rogue Cantors, and Court jobs and NPCs." },
  'expansions/Fates_-_Edge_-_-Way-_-of-_-Warrior.html': { title: "The Way of the Warrior", description: "Master Tarian Ironhand’s notebooks: warrior talents, martial archetypes, cultural and runic warriors, encounter tactics, and arms and armor." },
  'expansions/Fates_-_Edge_-_-Witchcraft.html': { description: "Hedge magic from the SRD, then expanded witchcraft with its three prices, Identity Strain, rites, witch orders, and familiars." },
  'witnessed-prey/index.html': { description: "A hunter’s bestiary: mortal adversaries, the unquiet dead, beasts, fae, giants, dragons, demons, unique bosses, and adversary templates." },
  'saikou-compendium/index.html': { description: "Saikou Ira’s field investigation of the unquiet dead, the hungry, the cursed, and the bound, with stat blocks and adventure seeds." },
  // Adventure shelf descriptions lead with the tier and length each adventure states.
  // "only" and "playable up to" are shelf recommendations where the book gives one tier;
  // "Recommended" marks a tier the book itself does not state.
  'adventures/Fates_-_Edge_-_-In-_-Absentia.html': { description: "Tier V · 3–4 sessions, or 1 as a one-shot. The heirs of the Covenant's first respondent appeal its founding verdict; until someone takes the empty seat, every Covenant oath is suspended." },
  'adventures/Fates_-_Edge_-_-Ashes-_-of-_-the-_-Infernal-_-Accord.html': { description: "Tier III (playable up to IV) · 3–4 sessions. Descend to the City of Cinder and broker an infernal bargain that starves Mor’iraath of the deals he needs to grow." },
  'adventures/Fates_-_Edge_-_-Between-_-Knot-_-and-_-Gate.html': { description: "Tier II–III · 3–4 sessions. A duchy’s gate for the dead is failing; Morag and the Pale Shepherd offer rival orders, and the party decides what replaces the old one." },
  'adventures/Fates_-_Edge_-_-Black-_-Barrow-_-Keep.html': { description: "Tier IV–V · 4 sessions. Clockwork horror: King Lagan’s broken covenant let demons into his household, and the seals over the catacombs are failing." },
  'adventures/Fates_-_Edge_-_-Blood-_-and-_-Silk-_-Saga.html': { description: "Tier I–III · 3–5 sessions. A saga for exiles, from the Velvet War of Silkstrand through the defense of Millhaven and the Valvano Ford to the Bronze Gate." },
  'adventures/Fates_-_Edge_-_-Carnival-_-of-_-Broken-_-Dreams.html': { description: "Tier I–III · 3–6 sessions. Folk horror: a traveling night-market grants wishes precisely and charges in things a town didn’t know it valued." },
  'adventures/Fates_-_Edge_-_-Factions-of-the-Fractured-Sun.html': { description: "Reference, no tier. The eight factions of the Vhasian and Viterran succession crisis, 838–841 AR, with their figureheads, power bases, and aims." },
  'adventures/Fates_-_Edge_-_-Fenwood-Everblood-Chronicles.html': { description: "Reference, no tier. Chronology, succession, families, and calendars behind the Fenwood-Everblood adventures and novels." },
  'adventures/Fates_-_Edge_-_-Hollowed-_-Hunger.html': { description: "Tier IV–V · 3–4 sessions. Sequel to The Hollowed Plague: depending on how the plague ended, the Worn Tide or the silver-eyed Hollowed now threaten the frontier." },
  'adventures/Fates_-_Edge_-_-Into-_-the-_-Direwood.html': { description: "Tier III–IV · 8–12 sessions. Survival horror: cross a forest that remembers instead of forgives to recover the Chord and face the Nameless Heroine." },
  'adventures/Fates_-_Edge_-_-Lantern-_-at-_-Dusk.html': { description: "Tier I only · 1–2 sessions. Starter adventure: carry a cursed lantern from a blighted barrow to the stone circle that can break the curse." },
  'adventures/Fates_-_Edge_-_-Mist-_-Walker.html': { description: "Tier II (playable up to III) · 3–4 sessions. Folk-horror investigation in the Mistlands, where something from the Ways Between is teaching the warning bells to lie." },
  'adventures/Fates_-_Edge_-_-Shadows-_-of-_-Broken-_-Memory.html': { description: "Tier III–IV (scales to V) · 4–5 sessions, or 1 as a one-shot. Noir horror in the Valewood: the Qaarath Spheres teach a beautiful letting-go, and the money sending scholars to listen traces to a necromancer in debt to Varnek Karn." },
  "adventures/Fates_-_Edge_-_-The-_-Censor's-_-Daughter.html": { description: "Tier III (playable up to IV) · 1–2 sessions. In Ecktoria, a possessed girl faces the Inquisition’s fire in three days; her father’s ledgers hide the demon’s name as a debt." },
  'adventures/Fates_-_Edge_-_-The-_-Court-_-of-_-the-_-Silent-_-Shepherds.html': { description: "Tier III (playable up to IV) · 2–3 sessions. Social intrigue: the Aelinnel elders’ court has frozen in silence, and whoever speaks first will pay a price." },
  'adventures/Fates_-_Edge_-_-The-_-Cursed-_-Caravan.html': { description: "Tier II (playable up to III) · 3 sessions. Folk horror and survival: escort a cursed caravan across the Pale Causeway and uncover what feeds on its suffering." },
  'adventures/Fates_-_Edge_-_-The-_-Dwarven-_-Debt.html': { description: "Tier II–III · 4–5 sessions. An old oath to House Khaz-Vurim comes due, and keeping it means descending the Spine Underway." },
  'adventures/Fates_-_Edge_-_-The-_-Forge-_-of-_-Souls.html': { description: "Tier III–IV · 4–6 sessions. Tactical war underground: the Hollow Anvil is forging the dead into soldiers, and House Khaz-Vurim can barely field a watch." },
  'adventures/Fates_-_Edge_-_-The-_-Grumbling-_-Vault.html': { description: "Tier II only · 1 session; stronger parties walk through the wards. Dungeon delve: retrieve the Keystone of Unmaking from a senile Aeler vault for a bitter old drunk who says it’s owed to him." },
  'adventures/Fates_-_Edge_-_-The-_-Guest-_-Who-_-Brought-_-Death.html': { description: "Tier I–II · 2–3 sessions. Social mystery at an Ubral wedding: a guest dies under guest-right, and a sealed passage begins admitting those the hall once refused." },
  'adventures/Fates_-_Edge_-_-The-_-Hazel-_-Root.html': { description: "Tier II–III · 4 sessions. Folk-horror investigation: help Lerris Fenwood cross the Thornwood, bargain with the Hazel Queen, and survive the Huntsman." },
  'adventures/Fates_-_Edge_-_-The-_-Hollowed-_-Plague.html': { description: "Tier III–IV · 3–4 sessions. Body horror: Malachai wakes the Cord’s silent Hollowed to collect every debt they witnessed, and every cure costs something." },
  'adventures/Fates_-_Edge_-_-The-_-Nameless.html': { description: "Tier II–IV · 8–12 sessions, or 1–2 as a one-shot. A thirty-floor penitential megadungeon beneath a sealed archive: hold the Penitent Lich to account, or free him." },
  'adventures/Fates_-_Edge_-_-The-_-Ninth-_-Proof.html': { description: "Tier II–III · 3–4 sessions. Cosmic horror at the University of Thepyrgos: a missing scholar, a secret society, and Kon’reh, a game that may be a doorway." },
  'adventures/Fates_-_Edge_-_-The-_-Recursive-_-Garden.html': { description: "Tier II–III · 3 sessions. Fae logic horror in Aelinnel: out-think a garden that proves its own beauty and has begun looping back on itself." },
  "adventures/Fates_-_Edge_-_-The-_-Serpent's-_-Coil.html": { description: "Tier II only · 3 sessions; the joke needs heroes who can still fail. Comic sword and sorcery: not-very-sharp heroes stumble into a serpent cult in Midh-Akhaz." },
  "adventures/Fates_-_Edge_-_-The-_-Usurper's-_-Gambit.html": { description: "Tier III (playable up to IV) · 4–5 sessions. Court intrigue in Ecktoria: a popular pretender and a lawful heir contest the Mandate of Everflame, and the party decides who deserves the crown." },
  'adventures/Fates_-_Edge_-_-Whispers-_-in-_-the-_-Tunnels.html': { description: "Tier II–III · 3 sessions. Cosmic horror beneath Thepyrgos: trapped in the flooded tunnels as the Deep Drake stirs and the whispers multiply." },
};

// Shelf descriptions live in doc-descriptions.js. Merge them under any
// curated entry above so a title or description set here still wins.
for (const [key, description] of Object.entries(DOC_DESCRIPTIONS)) {
  DOC_METADATA[key] = { description, ...DOC_METADATA[key] };
}

// ─── Helpers ──────────────────────────────────────────────────────
/**
 * Reads an existing manifest.json, returning null if absent or unparseable.
 * Used only to carry a previous `generated` timestamp forward when the
 * manifest is otherwise byte-identical — see the call site.
 */
function readExistingManifest(manifestPath) {
  try {
    return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    return null;
  }
}

function getFileSlug(filename) {
  return filename.replace(/\.(json|html|pdf)$/i, '');
}

function getDocTitle(file) {
  return file
    .replace(/\.(html|pdf)$/i, '')
    .replace(/Fates_-_Edge_-_-/g, '')
    .replace(/_/g, ' ')
    .replace(/-/g, ' ')
    // the source filenames use "-_-" as a word separator, which the two
    // replaces above turn into runs of spaces ("The   Hearth   Cord").
    .replace(/\s{2,}/g, ' ')
    .replace(/\b\w/g, l => l.toUpperCase())
    // \b also fires after an apostrophe: "Censor's" must not become "Censor'S".
    .replace(/(['’])([A-Z])\b/g, (_, mark, letter) => mark + letter.toLowerCase())
    .trim()
    // Title case: short articles, conjunctions and prepositions stay lowercase
    // except as the first word. Ids are lowercased, so this never changes one.
    .replace(/(?!^)\b(A|An|And|As|At|But|By|For|From|In|Into|Nor|Of|On|Or|The|To|Vs|Via|With)\b/g, w => w.toLowerCase());
}

function generateId(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

function ensureDirectory(dirPath) {
  const fullPath = path.resolve(rootDir, dirPath);
  if (!fs.existsSync(fullPath)) {
    fs.mkdirSync(fullPath, { recursive: true });
    console.log(`📁 Created directory: ${dirPath}`);
  }
  return fullPath;
}

// ─── Multi-page "book" documents ──────────────────────────────────
// A book directory (gm-guide/, players-guide/, ...) holds one chapter per
// .html file plus a book.json written by tools/generate_book_index.py in
// the docs repo (and propagated here by sync_data_to_consumers.py). Such
// a directory becomes ONE manifest entry -- pointing at its index.html --
// carrying a `pages` array so the UI can present it as a single document
// with internal chapter navigation, instead of one manifest row per
// chapter (which is what made the doc list unwieldy as guides were added).
function readBookManifestEntry(subPath, category) {
  const bookJsonPath = path.join(subPath, 'book.json');
  if (!fs.existsSync(bookJsonPath)) {
    console.warn(`⚠️  ${category.id} is marked as a book but has no book.json (run tools/generate_book_index.py in fates-edge-docs and re-sync) -- falling back to one entry per file`);
    return null;
  }

  let book;
  try {
    book = JSON.parse(fs.readFileSync(bookJsonPath, 'utf8'));
  } catch (err) {
    console.error(`❌ Failed to parse ${bookJsonPath}:`, err.message);
    return null;
  }

  const pages = (book.chapters || []).map(c => ({
    file: c.file,
    label: c.label,
    title: c.title,
  }));

  if (pages.length === 0) return null;

  return {
    id: book.id || category.id,
    title: book.title || category.label,
    subtitle: book.subtitle || '',
    file: book.index || 'index.html',
    path: category.path,
    category: category.id,
    categoryLabel: category.label,
    core: ['core', 'players-guide', 'gm-guide', 'quickstart'].includes(category.id),
    active: true,
    book: true,
    pages: pages,
  };
}

// ─── Generate Docs Manifest ──────────────────────────────────────
// ─── Subcategories ───────────────────────────────────────────────
// Any category directory may carry a series.json describing its shelves:
//
//   { "series": [ { "id", "label", "order", "files": ["a.html", ...] }, ... ] }
//
// fates-edge-docs writes data/docs/novels/series.json from its fiction
// catalog (tools/build_long_fiction.py), so novels arrive grouped by series in
// reading order. Each listed document gains subcategory, subcategoryLabel,
// subcategoryOrder and order; the library shows a category with
// subcategories as headed sections and offers a second filter for them.
// Documents a series.json does not list simply have no subcategory.
function applySubcategories(documents, docsRoot) {
  for (const [subdir, category] of Object.entries(CATEGORY_MAP)) {
    const seriesPath = path.join(docsRoot, subdir, 'series.json');
    if (!fs.existsSync(seriesPath)) continue;
    let shelves;
    try {
      shelves = JSON.parse(fs.readFileSync(seriesPath, 'utf8')).series;
    } catch (err) {
      console.warn(`⚠️  ${subdir}/series.json is not valid JSON (${err.message}) -- no subcategories`);
      continue;
    }
    if (!Array.isArray(shelves)) continue;
    let listed = 0;
    shelves.forEach((shelf, shelfIndex) => {
      (shelf.files || []).forEach((file, i) => {
        const doc = documents.find(d => d.path === category.path && d.file === file);
        if (!doc) {
          console.warn(`⚠️  ${subdir}/series.json lists ${file}, which is not in the manifest`);
          return;
        }
        doc.subcategory = shelf.id;
        doc.subcategoryLabel = shelf.label;
        doc.subcategoryOrder = Number.isFinite(shelf.order) ? shelf.order : shelfIndex;
        doc.order = i + 1;
        listed++;
      });
    });
    const unlisted = documents.filter(d => d.path === category.path && !d.subcategory);
    if (unlisted.length) {
      console.warn(`⚠️  ${subdir}/series.json does not list: ${unlisted.map(d => d.file).join(', ')}`);
    }
    console.log(`📚 ${subdir}: ${listed} documents in ${shelves.length} subcategories`);
  }
}

function generateDocsManifest(docsPath) {
  const fullPath = ensureDirectory(docsPath);
  const documents = [];

  let rootFiles = [];
  try {
    rootFiles = fs.readdirSync(fullPath);
  } catch (_) { return null; }

  // ─── Scan subdirectories ──────────────────────────────────────────
  for (const subdir of SUBDIRS) {
    const subPath = path.join(fullPath, subdir);
    if (!fs.existsSync(subPath)) continue;

    const category = CATEGORY_MAP[subdir];

    if (category.book) {
      const bookEntry = readBookManifestEntry(subPath, category);
      if (bookEntry) {
        documents.push({ ...bookEntry, ...DOC_METADATA[`${subdir}/${bookEntry.file}`] });
        continue;
      }
      // else: no book.json found yet -- fall through and list chapters
      // individually so the docs still show up somehow.
    }

    const files = fs.readdirSync(subPath);

    for (const file of files) {
      if (!/\.(html|pdf)$/i.test(file)) continue;
      if (EXCLUDED_FILES.has(file)) continue;
      if (file.toLowerCase() === 'index.html' && !DOC_METADATA[`${subdir}/${file}`]) continue;

      // Fiction titles may change while their filenames and saved document IDs stay stable.
      // Translated editions also carry their accented reader-facing title in the HTML.
      const localizedTitle = ['es', 'de', 'fr', 'novels', 'design'].includes(subdir) && file.endsWith('.html')
        ? fs.readFileSync(path.join(subPath, file), 'utf8').match(/<title>([^<]+)<\/title>/i)?.[1]
        : null;
      const title = localizedTitle
        ? localizedTitle.replace(/&#(x[0-9a-f]+|[0-9]+);|&(amp|quot|apos|lt|gt|nbsp);/gi, (entity, numeric, named) => {
            if (numeric) return String.fromCodePoint(numeric[0].toLowerCase() === 'x' ? parseInt(numeric.slice(1), 16) : parseInt(numeric, 10));
            return { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' }[named.toLowerCase()];
          })
        : getDocTitle(file);
      // Keep saved reading references when a volume receives its final filename.
      const legacyFictionIds = {
        'Fates_-_Edge_-_-The-_-Belworth-_-War-_-Part-_-I-_-Tributary.html': 'the_belworth_war',
        'Fates_-_Edge_-_-The-_-Belworth-_-War-_-Part-_-II-_-Estuary.html': 'after_the_belworth_war',
      };
      const id = (subdir === 'novels' && legacyFictionIds[file])
        || (['de', 'fr'].includes(subdir) && `${subdir}_${generateId(title)}`)
        || generateId(['novels', 'design'].includes(subdir) ? getDocTitle(file) : title);
      const isCore = subdir === 'core';

      documents.push({
        id: id,
        title: title,
        file: file,
        path: category.path,
        category: category.id,
        categoryLabel: category.label,
        core: isCore,
        active: true,
        ...DOC_METADATA[`${subdir}/${file}`],
        ...(file.toLowerCase().endsWith('.pdf') ? { isPDF: true } : {})
      });
    }
  }

  // ─── Scan root directory ──────────────────────────────────────────
  // Only process files that aren't in a subdirectory
  for (const file of rootFiles) {
    if (!/\.(html|pdf)$/i.test(file)) continue;
    if (EXCLUDED_FILES.has(file)) continue;

    // Check if this file is already in a subdirectory (shouldn't happen)
    const alreadyIndexed = documents.some(d => d.file === file);
    if (alreadyIndexed) continue;

    const title = getDocTitle(file);
    const id = generateId(title);

    // Root files: try to infer category from filename, default to 'other'
    let category = 'other';
    let label = '📄 Other';
    let path = '/data/docs/';
    let core = false;

    // Simple filename-based inference for root files
    const lower = file.toLowerCase();
    if (lower.includes('srd') || lower.includes('reference')) {
      category = 'core';
      label = 'Core';
      path = '/data/docs/';
      core = true;
    } else if (lower.includes('screen') || lower.includes('gm') || lower.includes('essential') || lower.includes('invoker')) {
      category = 'resources';
      label = 'Resources';
      path = '/data/docs/';
    } else if (lower.includes('saga') || lower.includes('dreams') || lower.includes('serpent') || lower.includes('adventure') || lower.includes('chronicle')) {
      category = 'adventures';
      label = 'Adventures';
      path = '/data/docs/';
    }

    documents.push({
      id: id,
      title: title,
      file: file,
      path: path,
      category: category,
      categoryLabel: label,
      core: core,
      active: true,
      ...DOC_METADATA[file],
      ...(file.toLowerCase().endsWith('.pdf') ? { isPDF: true } : {})
    });
  }

  applySubcategories(documents, fullPath);

  // ─── Sort: core first, then by title ─────────────────────────────
  // (The library groups and orders subcategories itself; see
  // filterDocuments/groupDocuments in js/features/docs/workspace.js.)
  documents.sort((a, b) => {
    if (a.core && !b.core) return -1;
    if (!a.core && b.core) return 1;
    return a.title.localeCompare(b.title);
  });

  if (documents.length === 0) {
    console.log(`📭 No HTML documents found in ${docsPath}`);
    return null;
  }

  return {
    version: '1.0',
    generated: new Date().toISOString(),
    documents: documents,
    total_count: documents.length,
    active_count: documents.filter(d => d.active !== false).length,
    _license: "Fate's Edge Copyright – © 2024 - 2026 Nicholas A. Gasper. Used with permission, All rights reserved."
  };
}

// ─── Generate Simple Manifest (slugs only) ──────────────────────
function generateSimpleManifest(dirPath) {
  const fullPath = ensureDirectory(dirPath);

  let files = [];
  try {
    files = fs.readdirSync(fullPath);
  } catch (_) { return null; }

  const slugs = files
    .filter(f => f.endsWith('.json') && !EXCLUDED_FILES.has(f) && !EXCLUDED_FILE_PATTERN.test(f))
    .map(f => getFileSlug(f));

  if (slugs.length === 0) {
    console.log(`📭 No JSON files found in ${dirPath}`);
    return [];
  }

  return slugs;
}

// ─── Main Execution ──────────────────────────────────────────────
console.log('📄 Generating manifests...\n');

for (const entry of DATA_DIRS) {
  const { dir, type } = entry;
  const fullPath = path.resolve(rootDir, dir);

  let manifestData;
  let count = 0;

  if (type === 'docs') {
    manifestData = generateDocsManifest(dir);
    if (manifestData) {
      count = manifestData.documents.length;
    }
  } else {
    manifestData = generateSimpleManifest(dir);
    if (Array.isArray(manifestData)) {
      count = manifestData.length;
    }
  }

  if (manifestData !== null && manifestData !== undefined) {
    const manifestPath = path.join(fullPath, 'manifest.json');
    try {
      // Preserve the previous `generated` timestamp when nothing else changed.
      // These manifests are committed, and a pre-commit hook regenerates them,
      // so a fresh timestamp on every run left the working tree permanently
      // dirty with a one-line diff that could never be committed away.
      const existing = readExistingManifest(manifestPath);
      if (existing && manifestData.generated) {
        const sameBar = (a, b) => {
          const { generated: _a, ...restA } = a || {};
          const { generated: _b, ...restB } = b || {};
          return JSON.stringify(restA) === JSON.stringify(restB);
        };
        if (sameBar(existing, manifestData)) {
          manifestData.generated = existing.generated;
        }
      }
      fs.writeFileSync(manifestPath, JSON.stringify(manifestData, null, 2) + '\n');
      console.log(`✅ Generated manifest for ${dir} (${count} entries)`);
    } catch (err) {
      console.error(`❌ Failed to write manifest to ${dir}:`, err.message);
    }
  } else {
    const manifestPath = path.join(fullPath, 'manifest.json');
    try {
      fs.writeFileSync(manifestPath, JSON.stringify([], null, 2) + '\n');
      console.log(`📭 Created empty manifest for ${dir} (no entries)`);
    } catch (err) {
      console.error(`❌ Failed to write empty manifest to ${dir}:`, err.message);
    }
  }
}

console.log('\n🎯 All manifests generated successfully.');
