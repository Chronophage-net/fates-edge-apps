import { arrangeDocs, enterReader, finishReading, filterDocuments, groupDocuments, listSubcategories, isSaved, toggleSaved, readReadingState, chooseCategory, readCategory, writeCategory } from './workspace.js';
let documentRequest = 0;
let libraryPage = 0;
/**
 * Docs Module – Document Library with localStorage cache
 * 
 * Features:
 * - Refreshes /data/docs/manifest.json once on the first Docs visit
 * - Uses localStorage for later visits in the same page session
 * - Falls back to manifest-core.json if manifest.json is not found
 * - Dynamically discovers HTML files in /data/docs/ and subdirectories
 * - Documents organized by type: core, resources, adventures, expansions, etc.
 * - Uploader with type dropdown
 * - Document viewer with sanitized content
 * - Clean path resolution
 */

import { t as i18nText } from '@core/i18n.js';
import { escHtml } from '@core/utils.js';
import { showToast } from '@components/Toast.js';
import { printWithChromeHidden } from '@core/print.js';

// Docs that get a "Print" button (browser native print-to-PDF covers the
// "download as PDF" case for these -- see js/features/characters/
// character-pdf.js's header comment for why that's not true of the
// character sheet, which gets its own dedicated PDF export instead).
//
// Deliberately an allowlist of specific doc ids, not a doc "type"/folder
// check: the SRD and Essentials guide are CC BY-NC-SA 4.0, and Campfire
// Mode is explicitly written to be "free to print and share at the table"
// (see js/features/home/index.js). Every other doc -- adventures, patron
// lore, the bestiary, setting fiction, etc. -- is proprietary, distributed
// for personal use only (see the repo root README's license section), and
// intentionally gets no print/export affordance from inside the app. An
// allowlist by id keeps that boundary explicit even if a future doc lands
// in the same folder (e.g. "quickstart") without actually being covered by
// the same license.
// 'systems_reference_document' is the SRD's actual id as generated into
// data/docs/manifest.json by generate-manifests.js; 'srd' is also listed
// as a fallback since scanFilesystem()'s knownCoreFiles below would assign
// that id instead if the manifest ever didn't already have this file.
// 'the_paper_table' and 'the_peoples_die' are both CC BY-NC-SA 4.0 (the
// licence is stated in each document), and both exist specifically to be
// printed: The Paper Table replaces a set of dice with cut-out spinners and
// lookup tables for players who cannot use dice at all, and The People's Die
// converts the system to the d6s in a Yahtzee box. A document whose whole
// purpose is to be carried to a table on paper, and which is licensed to be
// copied and handed out, should not be missing the print button.
const PRINTABLE_DOC_IDS = new Set([
    'systems_reference_document', 'srd', 'essentials', 'campfire_mode',
    'the_paper_table', 'the_peoples_die', 'paper_import_reference',
    // The author also designates the GM screen as a printable table aid.
    'game_master_screen', 'essential_gm_screen', 'first_play_kit',
]);

// ============================================================
// CONSTANTS
// ============================================================

const DOCS_BASE_PATH = '/data/docs/';
const MANIFEST_PATH = '/data/docs/manifest.json';           // primary manifest (generated)
const MANIFEST_CORE_PATH = '/data/docs/manifest-core.json'; // fallback manifest
const CACHE_KEY = 'fates-edge-docs-cache';
const UPLOADED_DOCS_KEY = 'fates-edge-uploaded-docs';

// ─── Document Types (from build_config.toml) ────────────────
const DOC_TYPES = {
    de: {
        label: 'Deutsch',
        group: 'Localized',
        folder: 'de',
        icon: '🌐',
        description: 'Dokumente auf Deutsch'
    },
    fr: {
        label: 'Français',
        group: 'Localized',
        folder: 'fr',
        icon: '🌐',
        description: 'Documents en français'
    },
    es: {
        label: 'Español',
        group: 'Localized',
        folder: 'es',
        icon: '🌐',
        description: 'Documentos en español'
    },
    core: {
        label: '📘 Core',
        folder: 'core',
        icon: '📘',
        description: 'Core rulebooks and essential documents'
    },
    resources: {
        label: '📚 Resources',
        folder: 'resources',
        icon: '📚',
        description: 'Reference guides, character sheets, and GM aids'
    },
    adventures: {
        label: '🗡️ Adventures',
        folder: 'adventures',
        icon: '🗡️',
        description: 'Pre-written adventures and campaigns'
    },
    expansions: {
        label: '📦 Expansions',
        folder: 'expansions',
        icon: '📦',
        description: 'Expansion content and supplementary rules'
    },
    travel: {
        label: '🗺️ World',
        folder: 'travel',
        icon: '🗺️',
        description: 'The setting: worldbooks, regions, and journeys'
    },
    design: {
        label: '🎨 Design',
        folder: 'design',
        icon: '🎨',
        description: 'Game design documents and development notes'
    },
    'other-games': {
        label: '🎮 Other Games',
        folder: 'konreh',
        icon: '🎮',
        description: 'Standalone mini-games set in the Fate\'s Edge world (Kon\'reh, Toll & Veil, ...)'
    },
    quickstart: {
        label: '⚡ Quickstart',
        folder: 'quickstart',
        icon: '⚡',
        description: 'One-page quickstart guides for new players'
    },
    novels: {
        label: '📚 Novels & Novellas',
        folder: 'novels',
        icon: '📚',
        description: 'Standalone long-form fiction from the Fate’s Edge world'
    },
    anthology: {
        label: '📖 Anthology',
        folder: 'anthology',
        icon: '📖',
        description: 'Curated story collections and narrative fiction'
    },
    'players-guide': {
        label: '🎲 Player\'s Guide',
        folder: 'players-guide',
        icon: '🎲',
        description: 'The full Player\'s Guide, chapter by chapter'
    },
    'gm-guide': {
        label: '🎬 GM Guide',
        folder: 'gm-guide',
        icon: '🎬',
        description: 'The full GM Guide, chapters and appendices'
    },
    uploaded: {
        label: '📤 Uploaded',
        folder: 'uploaded',
        icon: '📤',
        description: 'User-uploaded documents'
    },
    other: {
        label: '📄 Other',
        folder: 'other',
        icon: '📄',
        description: 'Miscellaneous documents'
    }
};

// Reverse map: folder -> type id
const FOLDER_TO_TYPE = {};
for (const [id, type] of Object.entries(DOC_TYPES)) {
    FOLDER_TO_TYPE[type.folder] = id;
}
// Toll & Veil shares the 'other-games' type with Kon'reh but lives in its
// own folder, so it needs a second folder->type mapping the auto-built
// loop above (one folder per DOC_TYPES entry) can't express.
FOLDER_TO_TYPE['tollveil'] = 'other-games';

// ─── Type order for sorting ──────────────────────────────────
const TYPE_ORDER = ['core', 'quickstart', 'players-guide', 'gm-guide', 'resources', 'adventures', 'expansions', 'anthology', 'novels', 'travel', 'design', 'other-games', 'de', 'es', 'fr', 'uploaded', 'other'];

// ============================================================
// STATE
// ============================================================

let allDocs = [];
let currentDocPath = null;
let isDarkMode = false;
let container = null;
// The build writes the authoritative manifest. The browser rebuilds its
// local view from that manifest once per page load, so a stale localStorage
// entry cannot hide documents added by a newer deployment. Route changes
// after that first visit use memory/cache normally.
let refreshedManifestThisPage = false;
let docsLoadPromise = null;

// Multi-page "book" document state. currentBookDoc is the manifest entry
// (with its `pages` array); currentChapterIndex is -1 for the table of
// contents view, or an index into currentBookDoc.pages otherwise.
let currentBookDoc = null;
let currentChapterIndex = -1;

// ============================================================
// HELPERS
// ============================================================

function getDocTitle(file) {
    return file
        .replace(/\.html$/, '')
        .replace(/Fates_-_Edge_-_-/g, '')
        .replace(/_/g, ' ')
        .replace(/-/g, ' ')
        .replace(/\b\w/g, l => l.toUpperCase())
        .trim();
}

function getDocTypeFromFile(file) {
  const adventurePatterns = ['Saga', 'Dreams', 'Serpent', 'Blood', 'Carnival', 'Adventure', 'Coil', 'Lantern', 'Chronicle'];
  if (adventurePatterns.some(p => file.includes(p))) return 'adventures';
  if (file.includes('Screen') || file.includes('GM') || /invoker/i.test(file)) return 'resources';
  if (file.includes('Reference') || file.includes('SRD') || file.includes('Essentials') || file.includes('Essential')) return 'core';
  return 'other';
}

function resolveFullPath(doc) {
    if (!doc) return null;
    if (doc.fullPath) return doc.fullPath;

    // Prefer the manifest's own "path" field when present -- it's written
    // by generate-manifests.js from the actual folder a doc was found in,
    // so it's authoritative and doesn't depend on this file's DOC_TYPES map
    // staying manually in sync with that script's CATEGORY_MAP. Relying on
    // DOC_TYPES here instead (as this used to) silently dropped the
    // subfolder -- and therefore pointed at the wrong URL -- for any
    // category (e.g. "anthology") that had been added to the manifest
    // generator but not mirrored into DOC_TYPES below.
    if (doc.path && doc.file) {
        const path = doc.path.endsWith('/') ? doc.path : doc.path + '/';
        return path + doc.file.replace(/^\/+/, '');
    }

    if (doc.file) {
        const file = doc.file.replace(/^\/+|\/+$/g, '');
        let folder = doc.folder || '';
        if (doc.type && DOC_TYPES[doc.type]) {
            folder = DOC_TYPES[doc.type].folder;
        }
        if (!folder || folder === 'core') {
            return DOCS_BASE_PATH + file;
        }
        return DOCS_BASE_PATH + folder + '/' + file;
    }
    return null;
}

function normalizeFileName(file) {
    if (!file) return file;
    return file.trim().replace(/^\/+|\/+$/g, '').replace(/\s+/g, ' ');
}

function docsAreSame(docA, docB) {
    if (!docA || !docB) return false;
    if (docA.fullPath && docB.fullPath) {
        return docA.fullPath === docB.fullPath;
    }
    if (docA.file && docB.file) {
        return normalizeFileName(docA.file) === normalizeFileName(docB.file);
    }
    return false;
}

// FIX: this used to flag any document containing the loose prose phrase
// "Fate's Edge Toolkit" as "the SPA shell, not a real document" -- but
// several real documents (like the Kon'reh Definitive Guide, whose own
// subtitle reads "Fate's Edge Toolkit Edition") legitimately contain that
// phrase in their own text. That was a raw substring search over the
// whole HTML string, which is fragile in both directions: it can
// false-positive on a doc that merely *mentions* the shell's markers in
// its own prose or an unescaped code sample, and it can false-negative
// the moment the shell's markup changes shape without every indicator
// string being updated to match (one of the three indicators here,
// `<div id="app">`, doesn't actually exist anywhere in index.html --
// the real mount point is `id="app-content"` -- so that check has
// silently never matched anything).
//
// This now parses the fetched HTML with DOMParser and looks for the
// shell's actual structural elements (by id/selector, not string
// position), and requires at least two independent signals to agree
// before calling it the SPA shell. Parsing as an inert DOM document also
// means a doc that merely *prints* these markers as escaped text in a
// code sample can't trigger a false positive the way substring matching
// could, since escaped text never becomes a real element node.
function isSpaContent(html) {
    if (!html) return false;
    try {
        const parsed = new DOMParser().parseFromString(html, 'text/html');
        const hasAppMount = !!parsed.getElementById('app-content');
        const hasToastHost = !!parsed.getElementById('toast-container');
        const hasAppScript = !!parsed.querySelector('script[type="module"][src*="app.js"]');
        const signals = [hasAppMount, hasToastHost, hasAppScript].filter(Boolean).length;
        return signals >= 2;
    } catch (_) {
        // If it doesn't even parse as HTML, it's not the SPA shell.
        return false;
    }
}

// ─── HTML sanitization ───────────────────────────────────────────
// Documents rendered here can come from three places: the build's own
// /data/docs/ tree (trusted), a user's "Upload Doc" action (untrusted --
// any local file the user picks), and localStorage replay of a previous
// upload. All three go through this before ever touching innerHTML.
//
// This used to only strip <script> and <base> tags via regex, which
// leaves the door wide open to inline event handlers
// (onerror/onload/onclick/...), javascript: URLs, <iframe>/<object>/
// <embed>/<link>/<meta http-equiv="refresh">/<form> content, and is
// generally unreliable since regex can't correctly parse nested or
// malformed HTML. This now parses with DOMParser (inert -- nothing in
// it executes or loads network resources during parsing) and removes
// disallowed elements and attributes structurally instead.
const SANITIZE_DISALLOWED_TAGS = ['script', 'iframe', 'object', 'embed', 'link', 'base', 'meta', 'applet', 'form'];
const SANITIZE_URL_ATTRS = ['href', 'src', 'action', 'formaction', 'xlink:href'];

function isDangerousUrl(value) {
    const v = (value || '').trim().toLowerCase();
    if (v.startsWith('javascript:') || v.startsWith('vbscript:')) return true;
    // data: URIs are legitimate for embedded images/fonts in a
    // self-contained doc; only block the executable/document kinds.
    if (v.startsWith('data:') && !/^data:(image\/|font\/|application\/font)/.test(v)) return true;
    return false;
}

// A published document's own CSS lives in its <head>. Returning only
// body.innerHTML dropped every one of those rules, so component classes the
// documents define themselves -- .roll/.die in the annotated play session,
// .tag and .badge in the expansions -- rendered as bare adjacent inline spans
// and ran together ("64183" instead of "6 4 1 8 3").
//
// The CSS is carried across, but scoped to .integrated-document so a document
// can never restyle the application around it. Page-level selectors are
// remapped onto the container rather than dropped, and the viewer's own token
// block is emitted AFTER this, so light/dark still wins over a document's
// hardcoded palette.
const SCOPE = '.integrated-document';

export function scopeSelector(sel) {
    return sel.split(',').map(part => {
        const p = part.trim();
        if (!p) return '';
        if (/^(:root|html|body)$/i.test(p)) return SCOPE;
        if (p === '*') return SCOPE + ' *';
        if (/^(:root|html|body)\b/i.test(p)) return SCOPE + p.replace(/^(:root|html|body)/i, '');
        return SCOPE + ' ' + p;
    }).filter(Boolean).join(', ');
}

export function scopeCss(css) {
    let out = '';
    let i = 0;
    while (i < css.length) {
        const brace = css.indexOf('{', i);
        if (brace === -1) break;
        const prelude = css.slice(i, brace).trim();
        // find the matching close brace
        let depth = 1, j = brace + 1;
        while (j < css.length && depth > 0) {
            if (css[j] === '{') depth++;
            else if (css[j] === '}') depth--;
            j++;
        }
        const body = css.slice(brace + 1, j - 1);
        if (/^@(media|supports|layer|container)/i.test(prelude)) {
            out += prelude + '{' + scopeCss(body) + '}';
        } else if (/^@(font-face|keyframes|-webkit-keyframes|charset|import|namespace|page)/i.test(prelude)) {
            out += prelude + '{' + body + '}';
        } else if (prelude) {
            out += scopeSelector(prelude) + '{' + body + '}';
        }
        i = j;
    }
    return out;
}

export function sanitizeHtml(html) {
    if (!html) return '';
    let parsed;
    try {
        parsed = new DOMParser().parseFromString(html, 'text/html');
    } catch (_) {
        // Parsing itself failed -- don't render anything rather than
        // fall back to unsanitized raw HTML.
        return '';
    }

    SANITIZE_DISALLOWED_TAGS.forEach(tag => {
        parsed.querySelectorAll(tag).forEach(el => el.remove());
    });

    parsed.querySelectorAll('*').forEach(el => {
        Array.from(el.attributes).forEach(attr => {
            const name = attr.name.toLowerCase();
            if (name.startsWith('on')) {
                el.removeAttribute(attr.name);
                return;
            }
            if (name === 'srcdoc') {
                el.removeAttribute(attr.name);
                return;
            }
            if (SANITIZE_URL_ATTRS.includes(name) && isDangerousUrl(attr.value)) {
                el.removeAttribute(attr.name);
            }
        });
    });

    const css = Array.from(parsed.querySelectorAll('style'))
        .map(el => el.textContent || '').join('\n');
    parsed.querySelectorAll('style').forEach(el => el.remove());
    const body = parsed.body ? parsed.body.innerHTML : '';
    if (!css.trim()) return body;
    let scoped = '';
    try { scoped = scopeCss(css); } catch (_) { scoped = ''; }
    return scoped ? `<style>${scoped}</style>${body}` : body;
}

function getDocType(doc) {
    if (doc.type && DOC_TYPES[doc.type]) return doc.type;
    if (doc.folder && FOLDER_TO_TYPE[doc.folder]) return FOLDER_TO_TYPE[doc.folder];
    if (doc.fullPath) {
        const pathParts = doc.fullPath.split('/');
        for (const part of pathParts) {
            if (FOLDER_TO_TYPE[part]) return FOLDER_TO_TYPE[part];
        }
    }
    if (doc.file) {
        return getDocTypeFromFile(doc.file);
    }
    return 'other';
}

function getTypeLabel(typeId) {
    return DOC_TYPES[typeId]?.label || DOC_TYPES.other.label;
}

function getTypeIcon(typeId) {
    return DOC_TYPES[typeId]?.icon || DOC_TYPES.other.icon;
}

function getTypeClass(typeId) {
    return typeId || 'other';
}

// ============================================================
// RENDER
// ============================================================

export function render(el) {
    container = el || document.getElementById('tab-docs');
    if (!container) return;

    isDarkMode = document.documentElement.classList.contains('light') ? false : true;

    container.innerHTML = `
        <style>
            /* Fit columns to the pane's available width, including when
               the app sidebar leaves less space than the viewport. */
            .doc-grid {
                display: grid;
                grid-template-columns: repeat(auto-fill, minmax(min(100%, 180px), 1fr));
                grid-auto-rows: minmax(160px, auto);
                gap: 0.75rem;
                padding: 0.5rem 0.2rem 1rem 0.2rem;
                max-height: calc(160px * 2 + 0.75rem + 1.5rem);
                overflow-y: auto;
                overflow-x: hidden;
            }
            .doc-grid .doc-card { width: 100%; min-width: 0; max-width: none; box-sizing: border-box; }
        </style>
        <h1 class="page-title" data-i18n="feature.docs.documentLibrary">📄 Document Library</h1>
        <p class="page-sub" data-i18n="feature.docs.browseUploadAndManageYourFateS">Browse, upload, and manage your Fate's Edge documents.</p>

        <p><button class="btn btn-primary" id="doc-reading-guide" data-i18n="feature.docs.readingGuide">🧭 Reading guide — where to start</button>
            <a class="btn btn-ghost" href="#about" data-i18n="feature.docs.aboutLink">ℹ️ About Fate's Edge</a></p>
        <!-- Toolbar -->
        <div class="docs-toolbar" style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;padding:0.6rem 0.8rem;background:var(--bg3);border-radius:var(--radius);border:1px solid var(--border);margin-bottom:1rem;">
            <button class="btn btn-sm btn-primary" id="doc-upload-btn" data-i18n="feature.docs.uploadDoc">📤 Upload Doc</button>
            <button class="btn btn-sm btn-utility" id="doc-refresh-btn" data-i18n="feature.docs.refresh">🔄 Refresh</button>
            <button class="btn btn-sm btn-secondary" id="doc-rebuild-btn" data-i18n="feature.docs.scanFilesystem">📋 Scan Filesystem</button>
            <span style="flex:1;"></span>
            <span id="docsTotalCount" style="font-size:0.75rem;color:var(--text3);"></span>
        </div>

        <!-- Category + Search Bar -->
        <div class="docs-filter-bar" style="display:flex;flex-wrap:wrap;gap:0.8rem 1rem;align-items:flex-end;padding:0.6rem 0.8rem;background:var(--bg2);border-radius:var(--radius);border:1px solid var(--border);margin-bottom:1rem;">
            <div class="filter-group" style="display:flex;flex-wrap:wrap;gap:0.4rem;align-items:center;flex:1 1 200px;">
                <label style="margin:0;font-size:0.8rem;font-weight:600;color:var(--text2);white-space:nowrap;" data-i18n="feature.docs.category">Category</label>
                <select id="docsTypeFilter" style="padding:0.35rem 0.6rem;font-size:0.9rem;background:var(--bg2);border:1px solid var(--border);border-radius:var(--radius);color:var(--text);flex:0 1 220px;"></select>
            </div>
            <!-- Subcategory: shown only when the chosen category has them
                 (e.g. Novels & Novellas by series). -->
            <div class="filter-group" id="docsSubFilterGroup" style="display:none;flex-wrap:wrap;gap:0.4rem;align-items:center;flex:1 1 200px;">
                <label for="docsSubFilter" id="docsSubFilterLabel" style="margin:0;font-size:0.8rem;font-weight:600;color:var(--text2);white-space:nowrap;" data-i18n="feature.docs.series">Series</label>
                <select id="docsSubFilter" style="padding:0.35rem 0.6rem;font-size:0.9rem;background:var(--bg2);border:1px solid var(--border);border-radius:var(--radius);color:var(--text);flex:0 1 260px;"></select>
            </div>
            <div class="filter-group" style="display:flex;flex-wrap:wrap;gap:0.4rem;align-items:center;flex:1 1 200px;">
                <label style="margin:0;font-size:0.8rem;font-weight:600;color:var(--text2);white-space:nowrap;" data-i18n="feature.docs.search">Search</label>
                <input type="text" id="docsSearchInput" placeholder="Filter by title…" style="padding:0.35rem 0.6rem;font-size:0.9rem;background:var(--bg2);border:1px solid var(--border);border-radius:var(--radius);color:var(--text);flex:1 1 180px;min-width:120px;" / data-i18n-attr="placeholder:feature.docs.filterByTitle">
            </div>
            <div class="filter-actions" style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                <button class="btn btn-sm" id="docsClearFiltersBtn" style="padding:0.35rem 0.8rem;font-size:0.8rem;" data-i18n="feature.docs.clear">✕ Clear</button>
            </div>
            <span id="docsFilterStats" style="font-size:0.8rem;color:var(--text2);padding:0.2rem 0 0 0.2rem;"></span>
        </div>

        <!-- Document Selection Pane -- shows only the tiles for the
             category currently chosen in the dropdown above. -->
        <div id="doc-list" class="doc-sections">
            <div class="empty-state" style="color:var(--text2);text-align:center;padding:2rem;font-style:italic;" data-i18n="feature.docs.loadingDocuments">📄 Loading documents…</div>
        </div>

        <!-- Document Viewer -->
        <div id="doc-viewer-container" style="display:none;margin-top:1.5rem;border-top:2px solid var(--border);padding-top:1rem;transition:all 0.3s ease;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.6rem;margin-bottom:0.8rem;">
                <h3 id="doc-viewer-title" style="color:var(--gold);margin:0;font-size:1.2rem;"></h3>
                <div style="display:flex;gap:0.4rem;">
                    <!-- Hidden by default; shown only for docs in
                         PRINTABLE_DOC_IDS -- see loadDocument(). -->
                    <button class="btn btn-sm" id="doc-print-btn" style="display:none;" title="Print this document" data-i18n-attr="title:feature.docs.printThisDocument" data-i18n="feature.docs.print">🖨️ Print</button>
                    <button class="btn btn-sm btn-primary" id="doc-copy-url" data-i18n="feature.docs.copyLink">🔗 Copy Link</button>
                    <button class="btn btn-sm" id="doc-close-viewer" data-i18n="feature.docs.close">✕ Close</button>
                </div>
            </div>
            <!-- Chapter nav -- only populated/shown for multi-page ("book") documents,
                 so a whole guide reads as one document with internal navigation
                 rather than as dozens of separate library entries. -->
            <div id="doc-chapter-nav" style="display:none;align-items:center;gap:0.5rem;flex-wrap:wrap;background:var(--bg3);border:1px solid var(--border);border-radius:var(--radius);padding:0.5rem 0.7rem;margin-bottom:0.8rem;">
                <button class="btn btn-sm" id="doc-chapter-prev" title="Previous chapter" data-i18n-attr="title:feature.docs.previousChapter">⬅</button>
                <select id="doc-chapter-select" style="flex:1 1 220px;padding:0.35rem 0.5rem;background:var(--bg2);border:1px solid var(--border);border-radius:var(--radius);color:var(--text);font-size:0.85rem;"></select>
                <button class="btn btn-sm" id="doc-chapter-next" title="Next chapter" data-i18n-attr="title:feature.docs.nextChapter">➡</button>
            </div>
            <div id="doc-viewer" class="doc-viewer" style="background:var(--bg2);border:1px solid var(--border);border-radius:var(--radius);padding:1.5rem;min-height:500px;height:70vh;max-height:800px;overflow-y:auto;position:relative;">
                <div class="loading" style="display:flex;align-items:center;justify-content:center;height:100%;min-height:400px;color:var(--text2);font-style:italic;padding:2rem;">Select a document to view.</div>
            </div>
        </div>
    `;

    arrangeDocs(container, () => {libraryPage=0;applyDocsFilter();});
    loadDocs();
    attachDocEvents();
    setupThemeObserver();
}

// ============================================================
// LOAD DOCS
// ============================================================

function readCachedDocs() {
    try {
        const cached = localStorage.getItem(CACHE_KEY);
        if (!cached) return [];
        const data = JSON.parse(cached);
        return Array.isArray(data.docs) ? data.docs : [];
    } catch (_) {
        return [];
    }
}

function readUploadedDocs() {
    try {
        const uploaded = JSON.parse(localStorage.getItem(UPLOADED_DOCS_KEY) || '[]');
        return Array.isArray(uploaded) ? uploaded : [];
    } catch (_) {
        return [];
    }
}

function mergeUploadedDocs(docs) {
    const merged = docs.slice();
    for (const uploaded of readUploadedDocs()) {
        if (!uploaded.fullPath) uploaded.fullPath = resolveFullPath(uploaded);
        if (!merged.some(doc => docsAreSame(doc, uploaded))) merged.push(uploaded);
    }
    return merged;
}

function applyLoadedDocs(docs, source) {
    allDocs = mergeUploadedDocs(docs);
    saveCache();
    console.log(`📚 Loaded ${allDocs.length} documents from ${source}`);
    populateTypeFilter(allDocs);
    populateSubcategoryFilter();
    applyDocsFilter();
    updateDocStats(allDocs.length);
    updateTotalCount();
}

function manifestUrl(path, refreshManifest) {
    if (!refreshManifest) return path;
    const separator = path.includes('?') ? '&' : '?';
    return `${path}${separator}manifest_refresh=${Date.now()}`;
}

async function fetchManifest(path, refreshManifest) {
    const res = await fetch(manifestUrl(path, refreshManifest), refreshManifest ? { cache: 'no-store' } : undefined);
    if (!res.ok) throw new Error(`${path} not found`);
    return res.json();
}

function docsFromPrimaryManifest(manifest) {
    if (Array.isArray(manifest)) {
        return manifest.map(slug => {
            const file = slug + '.html';
            const title = getDocTitle(file);
            const type = getDocTypeFromFile(file);
            return {
                id: slug,
                title,
                file,
                type,
                folder: DOC_TYPES[type]?.folder || '',
                path: '/data/docs/',
                category: type,
                categoryLabel: getTypeLabel(type),
                core: type === 'core',
                active: true,
                fullPath: '/data/docs/' + file
            };
        });
    }

    if (manifest.documents && Array.isArray(manifest.documents)) {
        return manifest.documents.map(rawDoc => {
            const doc = { ...rawDoc };
            const type = doc.category || doc.type || 'other';
            doc.type = type;
            doc.folder = DOC_TYPES[type]?.folder || '';
            doc.fullPath = doc.fullPath || resolveFullPath(doc);
            return doc;
        });
    }
    return [];
}

function docsFromCoreManifest(manifest) {
    return (manifest.documents || []).map(rawDoc => {
        const doc = { ...rawDoc };
        const type = doc.category || doc.section || 'other';
        doc.type = type;
        doc.folder = DOC_TYPES[type]?.folder || '';
        doc.fullPath = resolveFullPath(doc);
        return doc;
    });
}

export function loadDocs(options = {}) {
    const container = document.getElementById('doc-list');
    if (!container) return Promise.resolve();

    // `render()` and the router's immediate `onActivate()` can both reach
    // this function. Share their request instead of fetching twice.
    if (docsLoadPromise) return docsLoadPromise;

    const refreshManifest = options.refreshManifest === true || !refreshedManifestThisPage;
    refreshedManifestThisPage = true;
    const cachedDocs = readCachedDocs();

    // After the one deployment-aware refresh, ordinary calls may use the
    // rebuilt browser cache without another request.
    if (!refreshManifest && cachedDocs.length > 0) {
        console.log(`📄 Using cached doc list (${cachedDocs.length} items)`);
        applyLoadedDocs(cachedDocs, 'browser cache');
        return Promise.resolve(allDocs);
    }

    console.log(refreshManifest
        ? '📄 Refreshing the document manifest for this page load…'
        : '📄 No cache found, loading manifest.json…');

    docsLoadPromise = (async () => {
        try {
            const manifest = await fetchManifest(MANIFEST_PATH, refreshManifest);
            const docs = docsFromPrimaryManifest(manifest);
            if (docs.length === 0) throw new Error('No documents in manifest');
            applyLoadedDocs(docs, 'manifest.json');
            return allDocs;
        } catch (_) {
            try {
                console.log('📄 manifest.json not found, falling back to manifest-core.json…');
                const manifest = await fetchManifest(MANIFEST_CORE_PATH, refreshManifest);
                const docs = docsFromCoreManifest(manifest);
                if (docs.length === 0) throw new Error('No documents in fallback manifest');
                applyLoadedDocs(docs, 'manifest-core.json (fallback)');
                return allDocs;
            } catch (_) {
                // A deployment may briefly serve the application shell before
                // its static data. Keep the last known list in that case.
                if (cachedDocs.length > 0) {
                    console.warn('📄 Manifest refresh failed; keeping the last cached document list.');
                    applyLoadedDocs(cachedDocs, 'browser cache (manifest unavailable)');
                    return allDocs;
                }
                console.warn('📄 No manifest found, showing empty state.');
                showEmptyState();
                return [];
            }
        } finally {
            docsLoadPromise = null;
        }
    })();

    return docsLoadPromise;
}

function showEmptyState() {
    const container = document.getElementById('doc-list');
    if (!container) return;
    container.innerHTML = `
        <div class="empty-state" style="color:var(--text2);text-align:center;padding:2rem;font-style:italic;min-width:100%;">
            <div style="font-size:2rem;">📭</div>
            <p>No documents found.</p>
            <p class="text-muted" style="font-size:0.85rem;" data-i18n="feature.docs.useScanFilesystemToDiscoverHTMLDocuments">Use "Scan Filesystem" to discover HTML documents in /data/docs/ and its subdirectories.</p>
        </div>
    `;
    allDocs = [];
    updateDocStats(0);
    updateTotalCount();
}

// ============================================================
// SAVE CACHE
// ============================================================

function saveCache() {
    try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({
            docs: allDocs,
            timestamp: Date.now()
        }));
    } catch (_) {}
}

// ============================================================
// SCAN FILESYSTEM – Discover HTML documents in /data/docs/ and subdirectories
// ============================================================

export async function scanFilesystem() {
    const discoveredDocs = [];
    const existingDocs = allDocs.slice();
    const existingFileNames = new Set(existingDocs.map(d => d.file));

    // ─── Step 1: Known core files (in /data/docs/) ────────────────
    const knownCoreFiles = [
        { id: 'srd', title: "Fate's Edge Systems Reference Document", file: 'Fates_-_Edge_-_-Systems_-_Reference_-_Document.html', type: 'core' },
        { id: 'essentials', title: "Fate's Edge Essentials", file: 'Fates_-_Edge_-_-Essentials.html', type: 'core' },
        { id: 'essential_gm_screen', title: "Fate's Edge Essential GM Screen", file: 'Fates_-_Edge_-_-Game_-_Master_-_Screen.html', type: 'resources' }
    ];

    for (const known of knownCoreFiles) {
        const path = DOCS_BASE_PATH + known.file;
        try {
            const res = await fetch(path, { method: 'HEAD' });
            if (res.ok) {
                const exists = existingDocs.some(d => d.file === known.file);
                if (!exists) {
                    const type = known.type || 'core';
                    const doc = {
                        id: known.id,
                        title: known.title,
                        file: known.file,
                        type: type,
                        folder: DOC_TYPES[type]?.folder || '',
                        path: DOCS_BASE_PATH,
                        category: type,
                        categoryLabel: getTypeLabel(type),
                        categoryClass: getTypeClass(type),
                        core: type === 'core',
                        active: true,
                        adventure: type === 'adventures',
                        tier: null,
                        sessions: null,
                        type_label: null
                    };
                    doc.fullPath = resolveFullPath(doc);
                    discoveredDocs.push(doc);
                    console.log(`📄 Discovered: ${known.file} (${type})`);
                }
            }
        } catch (_) { /* ignore */ }
    }

    // ─── Step 2: Known adventure files ────────────────────────────
    const knownAdventureFiles = [
        { id: 'blood_silk_saga', title: 'Blood and Silk: The Complete Saga', file: 'Fates_-_Edge_-_-Bloood-_-and-_-Silk-_-Saga.html' },
        { id: 'carnival_broken_dreams', title: 'The Carnival of Broken Dreams', file: 'Fates_-_Edge_-_-Canival-_-of-_-Broken-_-Dreams.html' },
        { id: 'serpents_coil', title: "The Serpent's Coil", file: "Fates_-_Edge_-_-The-_-Serpent's-_-Coil.html" }
    ];

    for (const known of knownAdventureFiles) {
        const path = DOCS_BASE_PATH + 'adventures/' + known.file;
        try {
            const res = await fetch(path, { method: 'HEAD' });
            if (res.ok) {
                const exists = existingDocs.some(d => d.file === known.file);
                if (!exists) {
                    const type = 'adventures';
                    const doc = {
                        id: known.id,
                        title: known.title,
                        file: known.file,
                        type: type,
                        folder: DOC_TYPES[type]?.folder || '',
                        path: DOCS_BASE_PATH,
                        category: type,
                        categoryLabel: getTypeLabel(type),
                        categoryClass: getTypeClass(type),
                        core: false,
                        active: true,
                        adventure: true,
                        tier: null,
                        sessions: null,
                        type_label: null
                    };
                    doc.fullPath = resolveFullPath(doc);
                    discoveredDocs.push(doc);
                    console.log(`📄 Discovered adventure: ${known.file}`);
                }
            }
        } catch (_) { /* ignore */ }
    }

    // ─── Step 3: Try directory listing for subdirectories ──────────
    const subdirs = ['core', 'resources', 'adventures', 'expansions', 'travel', 'design', 'konreh', 'tollveil'];

    for (const subdir of subdirs) {
        try {
            const res = await fetch(DOCS_BASE_PATH + subdir + '/');
            if (res.ok) {
                const html = await res.text();
                const regex = /href="([^"]+\.html?)"/gi;
                let match;
                while ((match = regex.exec(html)) !== null) {
                    let fileName = match[1];
                    fileName = decodeURIComponent(fileName).replace(/^\/+/, '');
                    if (fileName === 'index.html' || fileName === 'manifest.json' || fileName === 'manifest-core.json') continue;
                    if (existingFileNames.has(fileName)) continue;
                    if (discoveredDocs.some(d => d.file === fileName)) continue;

                    const type = FOLDER_TO_TYPE[subdir] || 'other';
                    const title = fileName
                        .replace('.html', '')
                        .replace('.htm', '')
                        .replace(/_/g, ' ')
                        .replace(/-/g, ' ')
                        .replace(/\b\w/g, l => l.toUpperCase());

                    const doc = {
                        id: 'discovered_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
                        title: title,
                        file: fileName,
                        type: type,
                        folder: subdir,
                        path: DOCS_BASE_PATH + subdir + '/',
                        category: type,
                        categoryLabel: getTypeLabel(type),
                        categoryClass: getTypeClass(type),
                        core: type === 'core',
                        active: true,
                        adventure: type === 'adventures',
                        tier: null,
                        sessions: null,
                        type_label: null
                    };
                    doc.fullPath = resolveFullPath(doc);
                    discoveredDocs.push(doc);
                    console.log(`📄 Discovered from ${subdir}/: ${fileName}`);
                }
            }
        } catch (_) { /* ignore */ }
    }

    // ─── Step 4: Uploaded files from localStorage ────────────────
    try {
        const uploaded = localStorage.getItem(UPLOADED_DOCS_KEY);
        if (uploaded) {
            const parsed = JSON.parse(uploaded);
            for (const doc of parsed) {
                if (!doc.fullPath) {
                    doc.fullPath = resolveFullPath(doc);
                }
                const exists = allDocs.some(d => docsAreSame(d, doc));
                if (!exists && !discoveredDocs.some(d => docsAreSame(d, doc))) {
                    discoveredDocs.push(doc);
                    console.log(`📄 Found uploaded: ${doc.title}`);
                }
            }
        }
    } catch (_) { /* ignore */ }

    // ─── Step 5: Apply discoveries ─────────────────────────────────
    if (discoveredDocs.length > 0) {
        allDocs = [...allDocs, ...discoveredDocs];
        const seen = new Set();
        allDocs = allDocs.filter(d => {
            const key = d.fullPath || d.file;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
        saveCache();
        refreshView();
        showToast(i18nText("feature.docs.addedValueDocumentsToLibrary", { value0: discoveredDocs.length }, "📄 Added {{value0}} documents to library."), 'success');
        console.log(`📚 Rebuilt cache: ${allDocs.length} total documents`);
    } else {
        if (allDocs.length === 0) {
            try {
                const res = await fetch(MANIFEST_CORE_PATH);
                if (res.ok) {
                    const coreManifest = await res.json();
                    const coreDocs = coreManifest.documents || [];
                    if (coreDocs.length > 0) {
                        allDocs = coreDocs.map(d => {
                            const type = d.category || d.section || 'other';
                            d.type = type;
                            d.folder = DOC_TYPES[type]?.folder || '';
                            d.fullPath = resolveFullPath(d);
                            return d;
                        });
                        saveCache();
                        refreshView();
                        showToast(i18nText("feature.docs.loadedValueCoreDocuments", { value0: allDocs.length }, "📄 Loaded {{value0}} core documents."), 'success');
                        console.log(`📚 Loaded ${allDocs.length} core documents as fallback.`);
                        return;
                    }
                }
            } catch (_) { /* ignore */ }
        }
        showToast(i18nText("feature.docs.noNewDocumentsFound", null, "No new documents found."), 'info');
    }
}

// ============================================================
// THEME OBSERVER
// ============================================================

function setupThemeObserver() {
    if (window._themeObserver) {
        window._themeObserver.disconnect();
    }
    const observer = new MutationObserver(() => {
        const isLight = document.documentElement.classList.contains('light');
        isDarkMode = !isLight;
        if (currentBookDoc) {
            loadBookChapter(currentBookDoc, currentChapterIndex, true);
        } else if (currentDocPath) {
            loadDocument(currentDocPath, true);
        }
    });
    observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class']
    });
    window._themeObserver = observer;
}

// ============================================================
// EVENT LISTENERS
// ============================================================

function attachDocEvents() {
    document.getElementById('doc-reading-guide')?.addEventListener('click', () => loadDocument('/data/docs/resources/Reading-Guide.html'));
    const typeFilter = document.getElementById('docsTypeFilter');
    const searchInput = document.getElementById('docsSearchInput');
    const clearBtn = document.getElementById('docsClearFiltersBtn');
    const copyBtn = document.getElementById('doc-copy-url');
    const closeBtn = document.getElementById('doc-close-viewer');
    const refreshBtn = document.getElementById('doc-refresh-btn');
    const uploadBtn = document.getElementById('doc-upload-btn');
    const rebuildBtn = document.getElementById('doc-rebuild-btn');
    const chapterSelect = document.getElementById('doc-chapter-select');
    const chapterPrev = document.getElementById('doc-chapter-prev');
    const chapterNext = document.getElementById('doc-chapter-next');

    if (chapterSelect) {
        chapterSelect.addEventListener('change', function() {
            if (currentBookDoc) loadBookChapter(currentBookDoc, parseInt(this.value, 10));
        });
    }
    if (chapterPrev) {
        chapterPrev.addEventListener('click', function() {
            if (currentBookDoc && currentChapterIndex > 0) {
                loadBookChapter(currentBookDoc, currentChapterIndex - 1);
            }
        });
    }
    if (chapterNext) {
        chapterNext.addEventListener('click', function() {
            if (currentBookDoc && currentChapterIndex < currentBookDoc.pages.length - 1) {
                loadBookChapter(currentBookDoc, currentChapterIndex + 1);
            }
        });
    }

    if (typeFilter) typeFilter.addEventListener('change', () => {writeCategory(typeFilter.value);libraryPage=0;populateSubcategoryFilter();applyDocsFilter();});
    document.getElementById('docsSubFilter')?.addEventListener('change', () => {libraryPage=0;applyDocsFilter();});
    if (searchInput) searchInput.addEventListener('input', () => {libraryPage=0;applyDocsFilter();});

    if (clearBtn) {
        clearBtn.addEventListener('click', function() {
            // "Clear" returns the library to its starting view: no search,
            // the full shelf, and the default category (the core rules).
            if (searchInput) searchInput.value = '';
            if (typeFilter) {
                const available = Array.from(typeFilter.options).map(o => o.value).filter(v => v !== 'all');
                typeFilter.value = chooseCategory(available, null, null);
                writeCategory(typeFilter.value);
            }
            populateSubcategoryFilter();
            const shelf=document.getElementById('docsShelf');if(shelf)shelf.value='all';
            libraryPage=0;
            applyDocsFilter();
            if (searchInput) searchInput.focus();
        });
    }

    if (copyBtn) copyBtn.addEventListener('click', copyDocUrl);
    if (closeBtn) closeBtn.addEventListener('click', closeDocViewer);

    const printBtn = document.getElementById('doc-print-btn');
    if (printBtn) printBtn.addEventListener('click', () => {
        if (document.querySelector('#doc-viewer .gm-print-sheets') && currentDocPath) {
            // Print the original document: the reader has a clipped scrolling viewport
            // and scopes document CSS, including rules intended for the printed page.
            const printWindow = window.open(currentDocPath, '_blank');
            if (printWindow) {
                printWindow.addEventListener('load', async () => {
                    await printWindow.document.fonts.ready;
                    printWindow.focus();
                    printWindow.print();
                }, { once: true });
            } else {
                showToast(i18nText("feature.docs.allowThisDocumentToOpenInA", null, "Allow this document to open in a new tab, then use Print."), 'warning');
            }
            return;
        }
        printWithChromeHidden();
    });

    if (refreshBtn) {
        refreshBtn.addEventListener('click', function() {
            localStorage.removeItem(CACHE_KEY);
            allDocs = [];
            loadDocs({ refreshManifest: true });
            showToast(i18nText("feature.docs.refreshedDocumentList", null, "🔄 Refreshed document list"), 'info');
        });
    }

    if (uploadBtn) {
        uploadBtn.addEventListener('click', openUploadDialog);
    }

    if (rebuildBtn) {
        rebuildBtn.addEventListener('click', function() {
            if (confirm(i18nText("feature.docs.scanTheFilesystemForHTMLDocumentsIn", null, "Scan the filesystem for HTML documents in /data/docs/ and its subdirectories?"))) {
                scanFilesystem();
            }
        });
    }
}

// ============================================================
// UPLOAD DIALOG
// ============================================================

let uploadHiddenSiblings = null;
function closeUploadDialog(modal) {
    modal.remove();
    if (uploadHiddenSiblings) {
        uploadHiddenSiblings.forEach(ch => { ch.style.display = ''; });
        uploadHiddenSiblings = null;
    }
}

function openUploadDialog() {
    // Inline editor screen — not a pop-up. Takes over the page in place of
    // whatever's currently shown.
    const modal = document.createElement('div');
    modal.className = 'editor-screen-host';
    modal.style.cssText = `
        display: flex; align-items: center; justify-content: center;
        padding: 1rem 0; animation: fadeIn 0.2s ease;
    `;

    const content = document.createElement('div');
    content.className = 'editor-screen';
    content.style.cssText = `
        max-width: 500px;
        width: 90%;
    `;

    const typeOptions = Object.entries(DOC_TYPES).map(([id, type]) => {
        const selected = id === 'adventures' ? 'selected' : '';
        return `<option value="${id}" ${selected}>${type.label}</option>`;
    }).join('');

    content.innerHTML = `
        <h3 style="color:var(--gold);margin-top:0;" data-i18n="feature.docs.uploadDocument">📤 Upload Document</h3>
        <p style="color:var(--text2);font-size:0.85rem;">Upload a PDF or HTML document to add to the library.</p>

        <div style="margin:1rem 0;">
            <label style="display:block;font-size:0.85rem;font-weight:600;margin-bottom:0.3rem;" data-i18n="feature.docs.documentTitle_zmjom">Document Title</label>
            <input id="upload-title" type="text" placeholder="Document title" style="width:100%;padding:0.4rem;background:var(--bg2);border:1px solid var(--border);border-radius:var(--radius);color:var(--text);" / data-i18n-attr="placeholder:feature.docs.documentTitle">
        </div>

        <div style="margin:1rem 0;">
            <label style="display:block;font-size:0.85rem;font-weight:600;margin-bottom:0.3rem;" data-i18n="feature.docs.documentType">Document Type</label>
            <select id="upload-type" style="width:100%;padding:0.4rem;background:var(--bg2);border:1px solid var(--border);border-radius:var(--radius);color:var(--text);">
                ${typeOptions}
            </select>
            <div style="font-size:0.65rem;color:var(--text3);margin-top:0.15rem;" id="upload-type-help">Documents are organized into subdirectories by type.</div>
        </div>

        <div style="margin:1rem 0;">
            <label style="display:block;font-size:0.85rem;font-weight:600;margin-bottom:0.3rem;" data-i18n="feature.docs.filePDFOrHTML">File (PDF or HTML)</label>
            <input id="upload-file" type="file" accept=".html,.htm,.pdf" style="width:100%;padding:0.4rem;background:var(--bg2);border:1px solid var(--border);border-radius:var(--radius);color:var(--text);" />
            <div style="font-size:0.7rem;color:var(--text3);margin-top:0.2rem;">Accepted formats: .html, .htm, .pdf</div>
        </div>

        <div style="display:flex;gap:0.5rem;margin-top:1rem;">
            <button id="upload-confirm-btn" class="btn btn-primary" data-i18n="feature.docs.upload">📤 Upload</button>
            <button id="upload-cancel-btn" class="btn btn-secondary" data-i18n="feature.docs.cancel">Cancel</button>
        </div>
    `;

    modal.appendChild(content);
    const hostContainer = document.getElementById('app-content') || document.body;
    uploadHiddenSiblings = Array.from(hostContainer.children);
    uploadHiddenSiblings.forEach(ch => { ch.style.display = 'none'; });
    hostContainer.appendChild(modal);
    window.scrollTo({ top: 0 });

    if (!document.getElementById('upload-modal-styles')) {
        const style = document.createElement('style');
        style.id = 'upload-modal-styles';
        style.textContent = `
            @keyframes fadeIn {
                from { opacity: 0; transform: scale(0.95); }
                to { opacity: 1; transform: scale(1); }
            }
        `;
        document.head.appendChild(style);
    }

    const typeSelect = content.querySelector('#upload-type');
    if (typeSelect) {
        typeSelect.addEventListener('change', function() {
            const helpEl = document.getElementById('upload-type-help');
            if (helpEl && DOC_TYPES[this.value]) {
                helpEl.textContent = DOC_TYPES[this.value].description;
            }
        });
    }

    const cancelBtn = content.querySelector('#upload-cancel-btn');
    cancelBtn.addEventListener('click', () => closeUploadDialog(modal));

    const confirmBtn = content.querySelector('#upload-confirm-btn');
    confirmBtn.addEventListener('click', async () => {
        const title = document.getElementById('upload-title').value.trim();
        const type = document.getElementById('upload-type').value;
        const fileInput = document.getElementById('upload-file');

        if (!title) {
            showToast(i18nText("feature.docs.pleaseEnterATitle", null, "Please enter a title."), 'error');
            return;
        }

        if (!fileInput.files || fileInput.files.length === 0) {
            showToast(i18nText("feature.docs.pleaseSelectAFile", null, "Please select a file."), 'error');
            return;
        }

        const file = fileInput.files[0];
        const ext = file.name.split('.').pop().toLowerCase();

        if (!['html', 'htm', 'pdf'].includes(ext)) {
            showToast(i18nText("feature.docs.onlyHTMLAndPDFFilesAreAccepted", null, "Only HTML and PDF files are accepted."), 'error');
            return;
        }

        try {
            let content = null;
            if (ext === 'html' || ext === 'htm') {
                content = await file.text();
            }

            const safeName = title
                .toLowerCase()
                .replace(/[^a-z0-9]/g, '_')
                .replace(/_+/g, '_')
                .substring(0, 50) + '.' + ext;

            const typeInfo = DOC_TYPES[type] || DOC_TYPES.other;
            const folder = typeInfo.folder || '';

            const doc = {
                id: 'uploaded_' + Date.now(),
                title: title,
                file: safeName,
                type: type,
                folder: folder,
                path: DOCS_BASE_PATH + (folder ? folder + '/' : ''),
                category: type,
                categoryLabel: typeInfo.label,
                categoryClass: getTypeClass(type),
                core: type === 'core',
                active: true,
                uploaded: true,
                uploadedAt: new Date().toISOString(),
                adventure: type === 'adventures',
                tier: null,
                sessions: null,
                type_label: null,
                _content: content
            };
            doc.fullPath = resolveFullPath(doc);

            if (ext === 'pdf') {
                doc.isPDF = true;
            }

            const exists = allDocs.some(d => docsAreSame(d, doc));
            if (exists) {
                showToast(i18nText("feature.docs.aDocumentWithThisFileAlreadyExists", null, "A document with this file already exists."), 'warning');
                closeUploadDialog(modal);
                return;
            }

            allDocs.push(doc);
            saveUploadedDoc(doc);
            saveCache();
            refreshView();
            closeUploadDialog(modal);
            showToast(i18nText("feature.docs.uploadedValueToValue", { value0: title, value1: typeInfo.label }, "📤 Uploaded \"{{value0}}\" to {{value1}}"), 'success');

        } catch (err) {
            showToast(i18nText("feature.docs.uploadFailedValue", { value0: err.message }, "Upload failed: {{value0}}"), 'error');
        }
    });
}

function saveUploadedDoc(doc) {
    try {
        let uploaded = JSON.parse(localStorage.getItem(UPLOADED_DOCS_KEY) || '[]');
        uploaded = uploaded.filter(d => d.file !== doc.file);
        uploaded.push(doc);
        localStorage.setItem(UPLOADED_DOCS_KEY, JSON.stringify(uploaded));
    } catch (_) {}
}

// ============================================================
// APPLY FILTERS
// ============================================================

function renderDocCard(doc) {
    const isPDF = doc.isPDF || doc.file?.toLowerCase().endsWith('.pdf');
    const icon = doc.book ? '📖' : (isPDF ? '📄' : '📜');
    const typeInfo = DOC_TYPES[doc.type] || DOC_TYPES.other;
    const typeIcon = typeInfo.icon || '📄';
    const typeLabel = typeInfo.label || 'Other';
    const tierBadge = doc.tier ? `<span style="font-size:0.55rem;padding:0.05rem 0.3rem;border-radius:6px;background:var(--gold)33;color:var(--gold);border:1px solid var(--gold);">Tier ${escHtml(String(doc.tier))}</span>` : '';
    const sessionsBadge = doc.sessions ? `<span style="font-size:0.55rem;padding:0.05rem 0.3rem;border-radius:6px;background:var(--blue)33;color:var(--blue);border:1px solid var(--blue);">${escHtml(String(doc.sessions))} sessions</span>` : '';
    const pagesBadge = doc.book && Array.isArray(doc.pages) ? `<span style="font-size:0.6rem;color:var(--text2);">${doc.pages.length} chapters</span>` : '';

    return `
        <div class="doc-card" data-fullpath="${escHtml(doc.fullPath || '#')}"
             style="background:var(--bg3);border:1px solid var(--border);border-radius:var(--radius);padding:0.8rem;cursor:pointer;transition:all 0.15s;display:flex;flex-direction:column;justify-content:space-between;min-height:100%;">
            <div>
                <div style="font-size:1.5rem;margin-bottom:0.2rem;">${icon}</div>
                <h4 style="color:var(--gold);margin-bottom:0.3rem;font-size:0.95rem;font-weight:600;word-break:break-word;"><button class="doc-open" aria-label="Read ${escHtml(doc.title)}">${escHtml(doc.title)}</button></h4>
            </div>
            <div>
                <div class="doc-meta" style="font-size:0.75rem;color:var(--text2);display:flex;flex-wrap:wrap;gap:0.3rem;align-items:center;margin-top:0.3rem;">
                    <span class="doc-category-badge ${escHtml(doc.type || 'other')}"
                          style="display:inline-block;padding:0.05rem 0.5rem;border-radius:12px;font-size:0.6rem;font-weight:600;background:var(--bg4);color:var(--text2);letter-spacing:0.02em;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;">
                        ${typeIcon} ${escHtml(typeLabel)}
                    </span>
                    ${doc.core ? '<span style="font-size:0.6rem;color:var(--gold);font-weight:600;">⭐ Core</span>' : ''}
                    ${doc.uploaded ? '<span style="font-size:0.6rem;color:var(--green);font-weight:600;">📤</span>' : ''}
                    ${tierBadge}
                    ${sessionsBadge}
                    ${pagesBadge}
                </div>
                ${doc.description ? `<div class="doc-description" style="font-size:0.65rem;color:var(--text3);margin-top:0.2rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(doc.description)}</div>` : ''}
            </div>
            <button class="btn doc-save" data-save-path="${escHtml(doc.fullPath || '')}" aria-label="${isSaved(doc.fullPath)?'Unsave':'Save'} ${escHtml(doc.title)}" aria-pressed="${isSaved(doc.fullPath)}">${isSaved(doc.fullPath)?'★ Saved':'☆ Save'}</button>
        </div>
    `;
}

function attachDocCardEvents(container) {
    container.querySelectorAll('.doc-card').forEach(card => {
        card.querySelector('[data-save-path]')?.addEventListener('click', event => {
            event.stopPropagation();
            if(!toggleSaved(card.dataset.fullpath)) showToast(i18nText("feature.docs.couldNotSaveYourReadingPreferenceBrowser", null, "Could not save your reading preference. Browser storage may be full."),'warning');
            applyDocsFilter();
        });
        card.addEventListener('click', function() {
            const fullPath = this.dataset.fullpath;
            if (!fullPath || fullPath === '#') {
                showToast(i18nText("feature.docs.invalidDocumentPath", null, "Invalid document path."), 'error');
                return;
            }
            const doc = allDocs.find(d => (d.fullPath || '#') === fullPath);
            if (doc && doc.book) {
                openBookDocument(doc);
            } else {
                loadDocument(fullPath);
            }
        });

        card.addEventListener('mouseenter', function() {
            this.style.borderColor = 'var(--gold)';
            this.style.transform = 'translateY(-2px)';
        });
        card.addEventListener('mouseleave', function() {
            this.style.borderColor = 'var(--border)';
            this.style.transform = 'translateY(0)';
        });
    });
}

// ============================================================
// SINGLE-CATEGORY TILE PANE
// ============================================================
// One flat row (or one section per category, stacked) both turn into an
// unscannable/ever-taller wall as more guides/adventures/expansions are
// added. Instead there's one dropdown -- pick a category and the pane
// below swaps to just that category's tiles (6 wide, ~2 rows visible,
// scrolling internally past that) -- so the page height never depends on
// how many documents or categories exist.

function applyDocsFilter() {
    const typeFilter = document.getElementById('docsTypeFilter');
    const searchInput = document.getElementById('docsSearchInput');
    const container = document.getElementById('doc-list');
    if (!container) return;

    const type = typeFilter ? typeFilter.value : '';
    const search = searchInput ? searchInput.value.toLowerCase().trim() : '';

    const subcategory = document.getElementById('docsSubFilter')?.value || 'all';
    const filtered=filterDocuments(allDocs,{type,query:search,shelf:document.getElementById('docsShelf')?.value || 'all',subcategory});
    const pageSize=24;
    libraryPage=Math.min(libraryPage,Math.max(0,Math.ceil(filtered.length/pageSize)-1));
    updateDocStats(filtered.length);

    if (filtered.length === 0) {
        // A search that finds nothing in this category may still match
        // elsewhere: offer those instead of a dead end.
        const shelf = document.getElementById('docsShelf')?.value || 'all';
        const elsewhere = search && type && type !== 'all'
            ? filterDocuments(allDocs, {type: 'all', query: search, shelf}).length : 0;
        container.innerHTML = `
            <div class="empty-state" style="color:var(--text2);text-align:center;padding:2rem;font-style:italic;">
                <div style="font-size:1.4rem;">🔍</div>
                <p>No documents match your filters.</p>
                ${elsewhere
                    ? `<p><button class="btn btn-sm btn-primary" id="docsSearchEverywhere">Show ${elsewhere} match${elsewhere === 1 ? '' : 'es'} from all categories</button></p>`
                    : '<p class="text-muted" style="font-size:0.85rem;" data-i18n="feature.docs.tryAdjustingTheCategoryOrSearchTerm">Try adjusting the category or search term.</p>'}
            </div>
        `;
        document.getElementById('docsSearchEverywhere')?.addEventListener('click', () => {
            if (typeFilter) typeFilter.value = 'all';
            libraryPage = 0;
            populateSubcategoryFilter();
            applyDocsFilter();
        });
        return;
    }

    // A category with subcategories (e.g. novels by series) renders as
    // headed sections in order, unpaged: the sections are the structure.
    const groups = type && type !== 'all' ? groupDocuments(filtered) : [];
    if (groups.length) {
        container.innerHTML = groups.map(group => `
            <section class="doc-subcategory" aria-labelledby="doc-sub-${escHtml(group.id || 'other')}">
                <h3 id="doc-sub-${escHtml(group.id || 'other')}" class="doc-subcategory-title" style="color:var(--gold);font-size:1rem;margin:1.2rem 0 0.5rem;display:flex;gap:0.5rem;align-items:baseline;">
                    ${escHtml(group.label)}
                    <span style="font-size:0.75rem;color:var(--text3);font-weight:400;">${group.docs.length}</span>
                </h3>
                <div class="doc-grid">${group.docs.map(renderDocCard).join('')}</div>
            </section>
        `).join('');
        attachDocCardEvents(container);
        return;
    }

    container.innerHTML = `
        <div class="doc-grid">
            ${filtered.slice(libraryPage*pageSize,(libraryPage+1)*pageSize).map(renderDocCard).join('')}
        </div>
    `;

    if(filtered.length>pageSize) {
        const pager=document.createElement('div');pager.className='docs-pagination';
        pager.innerHTML='<button class="btn" data-page="-1" '+(libraryPage===0?'disabled':'')+'>Previous</button><span>Page '+(libraryPage+1)+' of '+Math.ceil(filtered.length/pageSize)+'</span><button class="btn" data-page="1" '+((libraryPage+1)*pageSize>=filtered.length?'disabled':'')+'>Next</button>';
        pager.querySelectorAll('button').forEach(button=>button.onclick=()=>{libraryPage+=Number(button.dataset.page);applyDocsFilter();document.getElementById('doc-list')?.scrollIntoView({block:'start'});});
        container.append(pager);
    }
    attachDocCardEvents(container);
}

// ============================================================
// CATEGORY DROPDOWN POPULATE
// ============================================================

function populateTypeFilter(docs) {
    const sel = document.getElementById('docsTypeFilter');
    if (!sel) return;

    const types = new Set();
    docs.forEach(d => { if (d.type) types.add(d.type); });

    const currentValue = sel.value;
    sel.innerHTML = '<option value="all">All categories</option>';

    const sortedTypes = Array.from(types).sort((a, b) => {
        const ia = TYPE_ORDER.indexOf(a);
        const ib = TYPE_ORDER.indexOf(b);
        if (ia === -1 && ib === -1) return a.localeCompare(b);
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
    });

    const groups = new Map();
    sortedTypes.forEach(type => {
        const info = DOC_TYPES[type] || DOC_TYPES.other;
        const opt = document.createElement('option');
        opt.value = type;
        opt.textContent = info.label || type;
        if (info.group) {
            if (!groups.has(info.group)) {
                const group = document.createElement('optgroup');
                group.label = info.group;
                sel.appendChild(group);
                groups.set(info.group, group);
            }
            groups.get(info.group).appendChild(opt);
        } else {
            sel.appendChild(opt);
        }
    });

    // Showing every category at once is overwhelming, so the library opens
    // on one: keep a still-valid current choice, else the reader's last
    // category, else the core rules (the SRD). "All categories" stays
    // available in the dropdown for browsing everything.
    sel.value = chooseCategory(sortedTypes, currentValue, readCategory());
}

// The second dropdown: the chosen category's subcategories, if it has any.
// Hidden otherwise. Keeps the current choice when it is still offered.
const SUBCATEGORY_NAMES = { novels: 'Series' };
function populateSubcategoryFilter() {
    const group = document.getElementById('docsSubFilterGroup');
    const sel = document.getElementById('docsSubFilter');
    const type = document.getElementById('docsTypeFilter')?.value || 'all';
    if (!group || !sel) return;
    const subs = type === 'all' ? [] : listSubcategories(allDocs, type);
    if (!subs.length) {
        group.style.display = 'none';
        sel.innerHTML = '<option value="all"></option>';
        sel.value = 'all';
        return;
    }
    const name = SUBCATEGORY_NAMES[type] || 'Section';
    const label = document.getElementById('docsSubFilterLabel');
    if (label) label.textContent = name;
    const current = sel.value;
    sel.innerHTML = `<option value="all">All ${escHtml(name.toLowerCase())}</option>` +
        subs.map(s => `<option value="${escHtml(s.id)}">${escHtml(s.label)} (${s.count})</option>`).join('');
    sel.value = subs.some(s => s.id === current) ? current : 'all';
    group.style.display = 'flex';
}

function updateDocStats(count) {
    const statsEl = document.getElementById('docsFilterStats');
    if (statsEl) {
        const total = allDocs.length;
        statsEl.textContent = count === total ? `${total} documents` : `${count} of ${total} documents`;
    }
}

function updateTotalCount() {
    const el = document.getElementById('docsTotalCount');
    if (el) {
        el.textContent = i18nText("feature.docs.valueDocuments", { value0: allDocs.length }, "{{value0}} documents");
    }
}

// ============================================================
// BOOK DOCUMENTS (multi-page: GM Guide, Player's Guide, ...)
// ============================================================
// A book's manifest entry carries a `pages` array (from book.json, written
// by tools/generate_book_index.py in the docs repo). Opening one shows a
// single document view with a chapter nav bar instead of dozens of
// separate library rows -- clicking "GM Guide" reads as opening one book,
// not choosing among 25 unrelated documents.

function openBookDocument(doc) {
    currentBookDoc = doc;
    const recent=readReadingState().recent.find(item=>item.path===doc.fullPath);
    const base=doc.path.endsWith('/')?doc.path:doc.path+'/';
    const chapter=doc.pages.findIndex(page=>base+page.file===recent?.chapter);
    loadBookChapter(doc, Math.max(0,chapter));
}

function updateChapterNav(doc, chapterIndex) {
    const nav = document.getElementById('doc-chapter-nav');
    const select = document.getElementById('doc-chapter-select');
    const prevBtn = document.getElementById('doc-chapter-prev');
    const nextBtn = document.getElementById('doc-chapter-next');
    if (!nav || !select || !prevBtn || !nextBtn) return;

    nav.style.display = 'flex';
    select.innerHTML = doc.pages.map((p, i) =>
        `<option value="${i}">${escHtml(p.label ? `${p.label}: ${p.title}` : p.title)}</option>`
    ).join('');
    select.value = String(chapterIndex);

    prevBtn.disabled = chapterIndex <= 0;
    nextBtn.disabled = chapterIndex >= doc.pages.length - 1;
    prevBtn.style.opacity = prevBtn.disabled ? '0.4' : '1';
    nextBtn.style.opacity = nextBtn.disabled ? '0.4' : '1';
}

function hideChapterNav() {
    const nav = document.getElementById('doc-chapter-nav');
    if (nav) nav.style.display = 'none';
}

// Resolve chapter links against their document, not the toolkit's index URL.
function wireDocumentLinks(viewer, docPath) {
    const base = new URL(docPath, window.location.href);
    viewer.querySelectorAll('a[href]').forEach(link => {
        const raw = link.getAttribute('href');
        let target;
        try { target = new URL(raw, base); } catch { return; }
        if (!['http:', 'https:'].includes(target.protocol)) return;
        link.href = target.href;
        if (target.origin !== base.origin) return;
        link.addEventListener('click', event => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            let anchor;
            try { anchor = decodeURIComponent(target.hash.slice(1)); } catch { return; }
            if (target.pathname === base.pathname) {
                event.preventDefault();
                scrollDocumentAnchor(viewer, anchor);
                return;
            }
            const book = allDocs.find(item => item.book && item.pages?.some(page =>
                new URL(item.path + page.file, base).pathname === target.pathname));
            if (!book) {
                if (target.pathname.startsWith(DOCS_BASE_PATH) && /\.html?$/i.test(target.pathname)) {
                    event.preventDefault();
                    loadDocument(target.pathname, false, anchor);
                }
                return;
            }
            const index = book.pages.findIndex(page => new URL(book.path + page.file, base).pathname === target.pathname);
            event.preventDefault();
            loadBookChapter(book, index, false, anchor);
        });
    });
}

function scrollDocumentAnchor(viewer, anchor) {
    const target = anchor ? Array.from(viewer.querySelectorAll('[id]')).find(el => el.id === anchor) : viewer;
    target?.scrollIntoView({ block: 'start' });
}

function loadBookChapter(doc, chapterIndex, preserveTheme = false, anchor = '') {
    const request=++documentRequest;
    if (!doc || !Array.isArray(doc.pages) || !doc.pages[chapterIndex]) return;

    currentBookDoc = doc;
    currentChapterIndex = chapterIndex;
    const chapter = doc.pages[chapterIndex];

    const viewerContainer = document.getElementById('doc-viewer-container');
    const viewer = document.getElementById('doc-viewer');
    const titleEl = document.getElementById('doc-viewer-title');
    if (!viewerContainer || !viewer || !titleEl) return;

    const basePath = doc.path.endsWith('/') ? doc.path : doc.path + '/';
    const chapterPath = basePath + chapter.file;
    currentDocPath = chapterPath;

    viewerContainer.style.display = 'block';
    enterReader(container);
    updateChapterNav(doc, chapterIndex);
    const printBtn = document.getElementById('doc-print-btn');
    if (printBtn) printBtn.style.display = PRINTABLE_DOC_IDS.has(doc.id) ? '' : 'none';
    titleEl.textContent = preserveTheme ? titleEl.textContent : 'Loading…';
    if (!preserveTheme) {
        viewer.innerHTML = '<div class="loading" style="display:flex;align-items:center;justify-content:center;height:100%;min-height:400px;color:var(--text2);font-style:italic;padding:2rem;">Loading chapter…</div>';
    }

    fetch(chapterPath)
        .then(res => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.text();
        })
        .then(html => {
            if(request!==documentRequest || !viewer.isConnected)return;
            if (isSpaContent(html)) {
                viewer.innerHTML = `
                    <div class="empty-state" style="color:var(--text2);text-align:center;padding:2rem;">
                        <div style="font-size:2rem;">🚫</div>
                        <p>Could not load chapter.</p>
                        <p class="text-muted" style="font-size:0.75rem;">Path: ${escHtml(chapterPath)}</p>
                    </div>
                `;
                titleEl.textContent = i18nText("feature.docs.error", null, "Error");
                return;
            }
            const sanitized = sanitizeHtml(html);
            viewer.innerHTML = injectThemeAndStyles(sanitized, chapterPath);
            wireDocumentLinks(viewer, chapterPath);
            finishReading(viewer,chapterPath,doc.fullPath);
            if (anchor || !preserveTheme) scrollDocumentAnchor(viewer, anchor);
            titleEl.textContent = i18nText("feature.docs.valueValueValue", { value0: doc.title, value1: chapter.label ? `${chapter.label}: ` : '', value2: chapter.title }, "{{value0}} — {{value1}}{{value2}}");
            if (!preserveTheme) {
                showToast(i18nText("feature.docs.loadedValue", { value0: chapter.title }, "📖 Loaded: {{value0}}"), 'success');
            }
        })
        .catch(err => {
            if(request!==documentRequest || !viewer.isConnected)return;
            console.error('Chapter load error:', err);
            viewer.innerHTML = `
                <div class="empty-state" style="color:var(--text2);text-align:center;padding:2rem;">
                    <div style="font-size:2rem;">❌</div>
                    <p>Could not load chapter.</p>
                    <p class="text-muted" style="font-size:0.85rem;">${escHtml(err.message)}</p>
                </div>
            `;
            titleEl.textContent = i18nText("feature.docs.error", null, "Error");
            showToast(i18nText("feature.docs.failedToLoadChapterValue", { value0: err.message }, "Failed to load chapter: {{value0}}"), 'error');
        });
}

// ============================================================
// LOAD DOCUMENT
// ============================================================

export function loadDocument(docPath, preserveTheme = false, anchor = '') {
    const request=++documentRequest;
    currentDocPath = docPath;
    currentBookDoc = null;
    currentChapterIndex = -1;
    hideChapterNav();
    const viewerContainer = document.getElementById('doc-viewer-container');
    const viewer = document.getElementById('doc-viewer');
    const titleEl = document.getElementById('doc-viewer-title');
    if (!viewerContainer || !viewer || !titleEl) return;

    viewerContainer.style.display = 'block';
    enterReader(container);
    titleEl.textContent = i18nText("feature.docs.loading", null, "Loading…");
    viewer.innerHTML = '<div class="loading" style="display:flex;align-items:center;justify-content:center;height:100%;min-height:400px;color:var(--text2);font-style:italic;padding:2rem;">Loading document…</div>';

    let doc = allDocs.find(d => d.fullPath === docPath || d.file === docPath);
    if (!doc) {
        const fileName = docPath.split('/').pop();
        doc = allDocs.find(d => d.file === fileName);
        if (!doc) {
            doc = allDocs.find(d => d.fullPath && d.fullPath.endsWith(docPath));
        }
    }

    // Show the Print button only for the docs it's actually meant for --
    // see PRINTABLE_DOC_IDS's comment above. Set once here (rather than in
    // each render branch below) so it stays correct regardless of which
    // branch ends up rendering this doc.
    const printBtn = document.getElementById('doc-print-btn');
    if (printBtn) {
        printBtn.style.display = (doc && PRINTABLE_DOC_IDS.has(doc.id)) ? '' : 'none';
    }

    if (doc && doc.isPDF) {
        let pdfUrl = doc.fullPath || docPath;
        if (pdfUrl && !pdfUrl.startsWith('http') && !pdfUrl.startsWith('/')) {
            pdfUrl = '/' + pdfUrl.replace(/^\.?\/+/, '');
        }
        // Manifest paths become an iframe src and link hrefs: never a script URL.
        if (!/^(https?:\/\/|\/)/i.test(pdfUrl || '')) pdfUrl = '';

        viewer.innerHTML = `
            <div style="display:flex;flex-direction:column;height:100%;min-height:500px;">
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;padding:0.5rem 0;border-bottom:1px solid var(--border);margin-bottom:0.5rem;">
                    <div style="display:flex;gap:0.5rem;align-items:center;">
                        <span style="font-size:1.2rem;">📄</span>
                        <span style="font-weight:600;font-size:1rem;">${escHtml(doc.title)}</span>
                        <span class="badge badge-blue" data-i18n="feature.docs.pdf">PDF</span>
                    </div>
                    <div style="display:flex;gap:0.3rem;">
                        <a class="btn btn-sm btn-primary" href="${escHtml(pdfUrl)}" target="_blank" rel="noopener noreferrer">📤 Open in New Tab</a>
                        <a class="btn btn-sm btn-secondary" href="${escHtml(pdfUrl)}" download>💾 Download</a>
                    </div>
                </div>
                <div style="flex:1;min-height:450px;background:var(--bg3);border-radius:var(--radius);overflow:hidden;">
                    <iframe
                        src="${escHtml(pdfUrl)}"
                        style="width:100%;height:100%;min-height:450px;border:none;background:var(--bg3);"
                        allow="fullscreen"
                        sandbox="allow-same-origin"
                        loading="lazy"
                    ></iframe>
                    <!-- Sandbox note: only allow-same-origin is granted, so the
                         browser's built-in PDF viewer can actually fetch/render
                         a same-origin file. allow-scripts is deliberately
                         omitted -- the PDF viewer doesn't need script execution
                         to render, and allow-same-origin + allow-scripts
                         together is the combination that lets sandboxed
                         content script its way back out of the sandbox. -->
                </div>
                <div style="font-size:0.65rem;color:var(--text3);padding:0.3rem 0;text-align:center;">
                    If the PDF does not display, your browser may not support embedded PDF viewing. 
                    Use the "Open in New Tab" button above.
                </div>
            </div>
        `;
        finishReading(viewer,docPath,doc.fullPath);
        titleEl.textContent = i18nText("feature.docs.valuePDF", { value0: doc.title }, "{{value0}} (PDF)");
        return;
    }

    if (doc && doc._content) {
        const sanitized = sanitizeHtml(doc._content);
        if (isSpaContent(sanitized)) {
            viewer.innerHTML = `
                <div class="empty-state" style="color:var(--text2);text-align:center;padding:2rem;min-width:100%;">
                    <div style="font-size:2rem;">🚫</div>
                    <p>Could not load document.</p>
                    <p class="text-muted" style="font-size:0.85rem;" data-i18n="feature.docs.theCachedContentAppearsToBeThe">The cached content appears to be the application page, not a document.</p>
                    <p class="text-muted" style="font-size:0.75rem;">Document: ${escHtml(doc.title)}</p>
                    <button class="btn btn-sm btn-primary" data-call="$reload" style="margin-top:0.5rem;" data-i18n="feature.docs.reload">🔄 Reload</button>
                </div>
            `;
            titleEl.textContent = i18nText("feature.docs.error", null, "Error");
            showToast(i18nText("feature.docs.cachedContentIsInvalidPleaseRefresh", null, "Cached content is invalid – please refresh."), 'error');
            return;
        }
        const themedHtml = injectThemeAndStyles(sanitized, docPath);
        viewer.innerHTML = themedHtml;
        wireDocumentLinks(viewer,docPath);
        finishReading(viewer,docPath,doc.fullPath);
        titleEl.textContent = doc.title;
        showToast(i18nText("feature.docs.loadedValue_10jeg", { value0: titleEl.textContent }, "📄 Loaded: {{value0}}"), 'success');
        return;
    }

    let fetchPath = doc ? doc.fullPath : docPath;

    if (fetchPath && !fetchPath.startsWith('http') && !fetchPath.startsWith('/')) {
        fetchPath = '/' + fetchPath.replace(/^\.?\/+/, '');
    }

    if (fetchPath) {
        fetchPath = fetchPath.replace(/\/+/g, '/').replace(/\s/g, '');
    }

    if (!fetchPath || fetchPath === '/' || fetchPath === DOCS_BASE_PATH) {
        if (doc && doc.file) {
            const folder = doc.folder ? doc.folder + '/' : '';
            fetchPath = DOCS_BASE_PATH + folder + doc.file.replace(/^\/+/, '');
        } else {
            showToast(i18nText("feature.docs.couldNotDetermineDocumentPath", null, "Could not determine document path."), 'error');
            return;
        }
    }

    console.log(`📄 Loading: ${fetchPath}`);

    fetch(fetchPath)
        .then(res => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.text();
        })
        .then(html => {
            if(request!==documentRequest || !viewer.isConnected)return;
            if (isSpaContent(html)) {
                viewer.innerHTML = `
                    <div class="empty-state" style="color:var(--text2);text-align:center;padding:2rem;min-width:100%;">
                        <div style="font-size:2rem;">🚫</div>
                        <p>Could not load document.</p>
                        <p class="text-muted" style="font-size:0.85rem;" data-i18n="feature.docs.theServerReturnedTheApplicationPageInstead">The server returned the application page instead of the document.</p>
                        <p class="text-muted" style="font-size:0.75rem;">Path: ${escHtml(fetchPath)}</p>
                        <p class="text-muted" style="font-size:0.75rem;" data-i18n="feature.docs.makeSureTheFileExistsInData">Make sure the file exists in /data/docs/ and is accessible.</p>
                        <button class="btn btn-sm btn-primary" data-call="$reload" style="margin-top:0.5rem;" data-i18n="feature.docs.reload">🔄 Reload</button>
                    </div>
                `;
                titleEl.textContent = i18nText("feature.docs.error", null, "Error");
                showToast(i18nText("feature.docs.failedToLoadDocumentServerReturnedSPA", null, "Failed to load document – server returned SPA."), 'error');
                return;
            }

            const sanitized = sanitizeHtml(html);
            const themedHtml = injectThemeAndStyles(sanitized, fetchPath);
            viewer.innerHTML = themedHtml;
            wireDocumentLinks(viewer, fetchPath);
            finishReading(viewer,fetchPath,doc?.fullPath || fetchPath);
            if (anchor || !preserveTheme) scrollDocumentAnchor(viewer, anchor);

            if (doc) {
                titleEl.textContent = doc.title;
            } else {
                const filename = fetchPath.split('/').pop().replace('.html', '').replace(/_/g, ' ');
                titleEl.textContent = filename;
            }

            showToast(i18nText("feature.docs.loadedValue_10jeg", { value0: titleEl.textContent }, "📄 Loaded: {{value0}}"), 'success');
        })
        .catch(err => {
            if(request!==documentRequest || !viewer.isConnected)return;
            console.error('Document load error:', err);
            viewer.innerHTML = `
                <div class="empty-state" style="color:var(--text2);text-align:center;padding:2rem;min-width:100%;">
                    <div style="font-size:2rem;">❌</div>
                    <p>Could not load document.</p>
                    <p class="text-muted" style="font-size:0.85rem;">${escHtml(err.message)}</p>
                    <p class="text-muted" style="font-size:0.75rem;">Path: ${escHtml(fetchPath)}</p>
                    <button class="btn btn-sm btn-primary" data-call="$reload" style="margin-top:0.5rem;" data-i18n="feature.docs.reload">🔄 Reload</button>
                </div>
            `;
            titleEl.textContent = i18nText("feature.docs.error", null, "Error");
            showToast(i18nText("feature.docs.failedToLoadDocumentValue", { value0: err.message }, "Failed to load document: {{value0}}"), 'error');
        });
}

// ============================================================
// THEME INJECTION
// ============================================================

function injectThemeAndStyles(content, docPath) {
    const isLight = document.documentElement.classList.contains('light');
    const themeClass = isLight ? 'light' : 'dark';

    return `
        <div class="integrated-document ${themeClass}" style="
            font-family: var(--font-ui, 'Georgia', serif);
            line-height: 1.7;
            color: var(--text, #222);
            background: var(--bg, #fafaf6);
            padding: 0.5rem;
            max-width: 100%;
        ">
            <style>
                .integrated-document {
                    --bg: ${isLight ? '#fafafa' : '#0d0b0f'};
                    --bg2: ${isLight ? '#eaeaea' : '#18141c'};
                    --bg3: ${isLight ? '#dfdfdf' : '#231e29'};
                    --bg4: ${isLight ? '#d3d3d3' : '#2f2838'};
                    --text: ${isLight ? '#212121' : '#e6dce8'};
                    --text2: ${isLight ? '#555555' : '#b8aabf'};
                    --gold: ${isLight ? '#b8860b' : '#d4af37'};
                    --border: ${isLight ? '#bbbbbb' : '#3a3242'};
                    --accent: ${isLight ? '#8b5e3c' : '#c99a6b'};
                }
                .integrated-document h1 { font-size: 2.2rem; margin-top: 0; border-bottom: 2px solid var(--border); padding-bottom: 0.3rem; color: var(--text); }
                .integrated-document h2 { font-size: 1.8rem; margin-top: 1.5rem; border-bottom: 1px solid var(--border); padding-bottom: 0.2rem; color: var(--text); }
                .integrated-document h3 { font-size: 1.4rem; margin-top: 1.2rem; color: var(--text); }
                .integrated-document h4 { font-size: 1.2rem; margin-top: 1rem; color: var(--text); }
                .integrated-document p { margin: 0.8rem 0; color: var(--text); }
                .integrated-document ul, .integrated-document ol { margin: 0.8rem 0 0.8rem 1.5rem; color: var(--text); }
                .integrated-document li { margin: 0.3rem 0; }
                .integrated-document blockquote { margin: 1rem 0; padding: 0.5rem 1.5rem; border-inline-start: 4px solid var(--gold); background: var(--bg3); color: var(--text2); }
                .integrated-document table { border-collapse: collapse; width: 100%; margin: 1rem 0; font-size: 0.95rem; }
                .integrated-document th, .integrated-document td { border: 1px solid var(--border); padding: 0.5rem 0.8rem; text-align: start; color: var(--text); }
                .integrated-document th { background: var(--bg3); color: var(--gold); }
                .integrated-document code { background: var(--bg3); padding: 0.2rem 0.4rem; border-radius: 4px; font-size: 0.9rem; color: var(--text); }
                .integrated-document pre { background: var(--bg3); padding: 1rem; border-radius: 6px; overflow-x: auto; font-size: 0.9rem; color: var(--text); }
                .integrated-document img { max-width: 100%; height: auto; }
                .integrated-document a { color: var(--gold); text-decoration: none; }
                .integrated-document a:hover { text-decoration: underline; }
                @media (max-width: 768px) {
                    .integrated-document h1 { font-size: 1.8rem; }
                    .integrated-document h2 { font-size: 1.5rem; }
                    .integrated-document h3 { font-size: 1.2rem; }
                }
            </style>
            <div class="document-content">${content}</div>
        </div>
    `;
}

// ============================================================
// CLOSE VIEWER
// ============================================================

export function closeDocViewer() {
    documentRequest++;
    document.getElementById('tab-docs')?.classList.remove('docs-reading');
    document.querySelector('.docs-workspace')?.classList.remove('docs-reading');
    document.getElementById('docsSearchInput')?.focus();
    const container = document.getElementById('doc-viewer-container');
    const viewer = document.getElementById('doc-viewer');
    if (container) container.style.display = 'none';
    if (viewer) viewer.innerHTML = '<div class="loading" style="display:flex;align-items:center;justify-content:center;height:100%;min-height:400px;color:var(--text2);font-style:italic;padding:2rem;">Select a document to view.</div>';
    currentDocPath = null;
    currentBookDoc = null;
    currentChapterIndex = -1;
    hideChapterNav();
}

// ============================================================
// COPY URL
// ============================================================

export function copyDocUrl() {
    if (!currentDocPath) {
        showToast(i18nText("feature.docs.noDocumentLoaded", null, "No document loaded."), 'error');
        return;
    }

    let url = currentDocPath;
    if (url && !url.startsWith('http')) {
        if (!url.startsWith('/')) {
            url = '/' + url.replace(/^\.?\/+/, '');
        }
        url = window.location.origin + url;
    }

    navigator.clipboard.writeText(url)
        .then(() => showToast(i18nText("feature.docs.documentURLCopied", null, "Document URL copied!"), 'success'))
        .catch(() => {
            prompt(i18nText("feature.docs.copyThisURL", null, "Copy this URL:"), url);
        });
}

// ============================================================
// REFRESH VIEW
// ============================================================

function refreshView() {
    const list = document.getElementById('doc-list');
    if (list) {
        populateTypeFilter(allDocs);
        populateSubcategoryFilter();
        applyDocsFilter();
        updateTotalCount();
    }
}

// ============================================================
// LIFECYCLE
// ============================================================

export function onActivate() {
    console.log('[Docs] Activated');
    if (allDocs.length === 0) {
        loadDocs();
    } else {
        refreshView();
    }
}

export function onDeactivate() {
    console.log('[Docs] Deactivated');
}

export function refresh() {
    localStorage.removeItem(CACHE_KEY);
    allDocs = [];
    loadDocs({ refreshManifest: true });
}

export function destroy() {
    documentRequest++;
    if (window._themeObserver) {
        window._themeObserver.disconnect();
        window._themeObserver = null;
    }
    allDocs = [];
    currentDocPath = null;
    container = null;
}
