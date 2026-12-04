/**
 * Start-up banners: a small cache of ANSI art (banner_cache.json),
 * topped up from the web in the background.
 */
const fs = require('fs');
const path = require('path');
const { CONFIG, ROOT_DIR, colors } = require('./config');
const S = require('./state');

// ─── Banners (unchanged) ──────────────────────────────────────
const BANNER_CACHE_FILE = path.join(ROOT_DIR, 'banner_cache.json');
const MAX_CACHE_SIZE = 20;
const MIN_CACHE_SIZE = 5;

const DEFAULT_BANNER = `
${colors.magenta}╔══════════════════════════════════════════════════════════╗
║                                                          ║
${colors.green}               __====-_  _-====___
        _--^^^#####//      \\\\#####^^^--_
     _-^##########// (    ) \\\\##########^-_
    -############//  |\\^^/|  \\\\############-
  _/############//   (@::@)   \\\\############\\_
 /#############((     \\\\//     ))#############\\
-###############\\    (oo)    //###############-
-#################\\  / UUU \\ //#################-
-###################\\/  (_)  \\//###################-
_#/|##########/\\#(   (_)   )#/\\##########|\\#_
|/ |#/\\#/\\#/\\/  \\#  |_|  #/  \\/\\/#/\\#/\\#| \\|
\`  |/  V  V  \`   V  )#(   V   '  V  V  \\|  '
                \`|  \`'   |
                 \\       |
                  \\  |  |
                  (  | |
                 ___)(___)
${colors.reset}
${colors.yellow}        ⚔️  Edge CLI v${CONFIG.version} – Where fate meets stone  ⚔️${colors.reset}
${colors.magenta}╚══════════════════════════════════════════════════════════╝${colors.reset}
`;

const REMOTE_BANNER_URLS = [
    'https://ansi.hrtk.in/ungenannt_motherofsorrows.ans',
    'https://ansi.hrtk.in/us-die2.ans',
    'https://ansi.hrtk.in/fil-blaq.ans',
    'https://ansi.hrtk.in/shark-side-of-the-block.ans',
    'https://ansi.hrtk.in/NOIR014.ans',
    'https://ansi.hrtk.in/gdr-mim2.ans',
    'https://ansi.hrtk.in/SHD-UNCR.ans',
    'https://ansi.hrtk.in/22-NVR4.ans',
    'https://ansi.hrtk.in/VLDMULTI.ans',
    'https://ansi.hrtk.in/gr-zeit.ans'
];

function loadBannerCache() {
    try {
        const data = fs.readFileSync(BANNER_CACHE_FILE, 'utf8');
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed) && parsed.every(item => typeof item === 'string')) {
            S.bannerCache = parsed.slice(0, MAX_CACHE_SIZE);
            return true;
        }
    } catch (e) {}
    S.bannerCache = [DEFAULT_BANNER];
    saveBannerCache();
    return false;
}

function saveBannerCache() {
    try {
        fs.writeFileSync(BANNER_CACHE_FILE, JSON.stringify(S.bannerCache, null, 2), 'utf8');
    } catch (e) {}
}

function addToCache(banner) {
    if (!banner || typeof banner !== 'string') return;
    if (S.bannerCache.includes(banner)) return;
    S.bannerCache.push(banner);
    if (S.bannerCache.length > MAX_CACHE_SIZE) {
        S.bannerCache = S.bannerCache.slice(-MAX_CACHE_SIZE);
    }
    saveBannerCache();
}

async function fetchRemoteBanner() {
    const maxAttempts = 3;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const url = REMOTE_BANNER_URLS[Math.floor(Math.random() * REMOTE_BANNER_URLS.length)];
        try {
            const response = await fetch(url);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const text = await response.text();
            if (!text.includes('\x1b') || text.length < 20) {
                throw new Error('Not a valid ANSI art file');
            }
            return text;
        } catch (err) {
            if (attempt === maxAttempts - 1) throw err;
        }
    }
}

async function ensureBannerCache() {
    if (S.bannerCache.length >= MIN_CACHE_SIZE) return;
    const needed = MIN_CACHE_SIZE - S.bannerCache.length;
    let fetched = 0;
    for (let i = 0; i < needed * 2; i++) {
        if (fetched >= needed) break;
        try {
            const banner = await fetchRemoteBanner();
            addToCache(banner);
            fetched++;
        } catch (err) {}
    }
    if (S.bannerCache.length === 0) {
        S.bannerCache.push(DEFAULT_BANNER);
        saveBannerCache();
    }
}

function getRandomBanner() {
    if (!S.bannerCache.length) {
        S.bannerCache.push(DEFAULT_BANNER);
        saveBannerCache();
    }
    return S.bannerCache[Math.floor(Math.random() * S.bannerCache.length)];
}

module.exports = { addToCache, ensureBannerCache, fetchRemoteBanner, getRandomBanner, loadBannerCache };
