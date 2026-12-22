/**
 * Page boot: what index.html used to run in inline <script> blocks. Moved
 * here so the Content-Security-Policy can forbid inline script. Loaded as a
 * module right before js/app.js, so it runs first.
 */

// Static/demo sites roll from a published seed (see js/tools/generate-seed.js).
(function loadSeed() {
    if (window.__RANDOM_SEED) return;
    try {
        const stored = localStorage.getItem('fates-edge-seed');
        if (stored) { window.__RANDOM_SEED = stored; return; }
    } catch { /* storage blocked */ }
    fetch('.seed/random-seed.json')
        .then(r => r.json())
        .then(data => {
            if (data && data.seed) {
                window.__RANDOM_SEED = data.seed;
                try { localStorage.setItem('fates-edge-seed', data.seed); } catch { /* storage blocked */ }
            }
        })
        .catch(() => fetch('data/seed.json')
            .then(r => r.json())
            .then(data => { if (data && data.seed) window.__RANDOM_SEED = data.seed; })
            .catch(() => {}));
})();

// feature-toggles.js's presenceUpdate listener reads this.
window.__vttClientId = null;

// The CDN scripts in index.html carry integrity hashes. If one was bumped
// without regenerating its hash, the browser blocks it and features quietly
// degrade; say so loudly instead.
window.addEventListener('load', () => {
    const expected = [
        ['DOMPurify', 'DOMPurify', 'HTML sanitising falls back to a weaker filter'],
        ['marked', 'marked', 'Markdown rendering'],
        ['Fuse', 'Fuse', 'search'],
        ['JSZip', 'JSZip', 'module import & export'],
    ];
    const missing = expected.filter(([global]) => typeof window[global] === 'undefined');
    if (missing.length) {
        console.error(
            `[fates-edge] ${missing.length} third-party script(s) did not load. If the version in index.html was changed without regenerating its integrity hash, the browser blocked it. Affected: ${missing.map(([, name, what]) => `${name} (${what})`).join(', ')}`
        );
    }
});
