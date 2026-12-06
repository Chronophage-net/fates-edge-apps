import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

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
  'expansions/Fates_-_Edge_-_-The-_-Artificers-_-Codex.html': { title: "The Artificer's Codex" },
  'expansions/Fates_-_Edge_-_-Gray-_-Wanderers-_-Grimoire.html': { title: "The Gray Wanderer's Grimoire" },
  'expansions/Fates_-_Edge_-_-Dragons-_-Lair.html': { title: "Dragon's Lair" },
  'expansions/Fates_-_Edge_-_-Linns-_-Mists-_-and-_-Iron.html': { title: 'Linn: Mists and Iron' },
  'expansions/Fates_-_Edge_-_-The-_-Cartomancers-_-Compass.html': { title: "The Cartomancer's Compass" },
  'adventures/Fates_-_Edge_-_-Within-the-Demons-Eye-Saga.html': { title: "Within the Demon's Eye" },
  // Subtitles whose colon or comma the filename dropped, and Kon'reh's spelling.
  'expansions/Fates_-_Edge_-_-Malachai-_-the-_-Chained-_-Angel.html': { title: 'Malachai, the Chained Angel' },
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
    description: 'Romance, devotion, and dangerous promises: the Iron Rose, five practices, rival faiths, and a sanctuary adventure.',
    author: 'Nicholas A. Gasper',
  },
};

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
        documents.push(bookEntry);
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
