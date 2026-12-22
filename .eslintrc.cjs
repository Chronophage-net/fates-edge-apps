/**
 * ESLint for the whole monorepo (`npm run lint`, run by `npm run ci`).
 *
 * The baseline is eslint:recommended: real mistakes (undefined names,
 * unreachable code, duplicate keys), not style. Each package declares its
 * module system in its package.json; the overrides below follow it.
 */
module.exports = {
    root: true,
    extends: ['eslint:recommended'],
    env: { es2024: true, node: true },
    parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    ignorePatterns: [
        '**/node_modules/**',
        '**/dist/**',
        '**/build/**',
        '**/coverage/**',
        '**/*.min.js',
        'logs/**',
        '**/venv/**',
        // The desktop client's renderer/ is a build copy of the web client (git-ignored).
        'utilities/javascript/fates-edge-desktop-client/renderer/**',
        // Import attributes (`import x from './a.json' with { type: 'json' }`)
        // need ESLint 9's parser; these four files are checked by the test
        // suite and the Vite build instead.
        'utilities/javascript/fates-edge-web-client/js/core/i18n.js',
        'utilities/javascript/fates-edge-web-client/locales/en-x-pseudo.js',
        'utilities/javascript/fates-edge-web-client/locales/index.js',
        'utilities/javascript/fates-edge-web-client/tests/unit/i18n.test.js',
    ],
    rules: {
        // Errors are things that break at runtime. Leftovers that only cost
        // readability (unused locals, needless escapes) are warnings: visible
        // in every run, without failing CI on cleanup work.
        'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
        'no-useless-escape': 'warn',
        // `catch {}` around optional browser storage is deliberate throughout.
        'no-empty': ['error', { allowEmptyCatch: true }],
        // Grouped case labels with comments between them are not fallthrough bugs.
        'no-fallthrough': ['error', { allowEmptyCase: true }],
        // `while (true)` read loops are intentional; constant `if`s are still errors.
        'no-constant-condition': ['error', { checkLoops: false }],
        // ANSI escapes and control-character filters match control characters on purpose.
        'no-control-regex': 'off',
        // Block-level function declarations are valid ES2015+ (ESLint 9 dropped this rule).
        'no-inner-declarations': 'off',
    },
    overrides: [
        {
            // Browser code: the web client and the manager dashboard.
            files: [
                'utilities/javascript/fates-edge-web-client/**/*.js',
                'utilities/javascript/fates-edge-manager/public/**/*.js',
            ],
            env: { browser: true },
            // Loaded from the CDN by index.html.
            globals: { Fuse: 'readonly', JSZip: 'readonly' },
        },
        {
            // Node-side tooling and tests inside the web client.
            files: [
                'utilities/javascript/fates-edge-web-client/js/tools/**/*.js',
                'utilities/javascript/fates-edge-web-client/tests/**/*.{js,mjs}',
                'utilities/javascript/fates-edge-web-client/*.config.js',
            ],
            env: { node: true, browser: true },
        },
        {
            // CommonJS packages (no "type": "module" in their package.json).
            files: [
                'utilities/javascript/fates-edge-socket-server/**/*.js',
                'utilities/javascript/fates-edge-desktop-client/**/*.js',
                'utilities/javascript/fates-edge-terminal/**/*.js',
                'utilities/vtt_mods_bots/**/*.js',
            ],
            parserOptions: { sourceType: 'script' },
            env: { node: true, commonjs: true },
        },
        {
            // Electron preload and renderer bridge scripts run with a window.
            files: [
                'utilities/javascript/fates-edge-desktop-client/preload.js',
                'utilities/javascript/fates-edge-desktop-client/scripts/electron-bridge.js',
            ],
            env: { browser: true },
        },
        {
            // Node 22 provides WebSocket as a global.
            files: ['tools/**/*.mjs', 'tests/**/*.mjs'],
            globals: { WebSocket: 'readonly' },
        },
        {
            // The Foundry bridge tests install a fake `game` on globalThis.
            files: ['utilities/vtt_mods_bots/tests/**/*.js'],
            globals: { game: 'writable' },
        },
        {
            // Explicit module files inside CommonJS packages.
            files: ['**/*.mjs'],
            parserOptions: { sourceType: 'module' },
        },
        {
            // Foundry VTT module: ES modules run inside Foundry's browser globals.
            files: ['utilities/vtt_mods_bots/foundry_fates-edge-bridge/**/*.js'],
            parserOptions: { sourceType: 'module' },
            env: { browser: true, node: false, commonjs: false },
            globals: { game: 'readonly', Hooks: 'readonly', ui: 'readonly', CONFIG: 'readonly', foundry: 'readonly', ChatMessage: 'readonly', Roll: 'readonly', Actor: 'readonly', Scene: 'readonly', canvas: 'readonly', Dialog: 'readonly', FormApplication: 'readonly', Application: 'readonly', mergeObject: 'readonly', duplicate: 'readonly', renderTemplate: 'readonly', AudioHelper: 'readonly', JournalEntry: 'readonly', $: 'readonly' },
        },
        {
            // Roll20 API sandbox.
            files: ['utilities/vtt_mods_bots/fates-edge-roll20/**/*.js'],
            env: { browser: false, node: false, commonjs: false },
            globals: { on: 'readonly', sendChat: 'readonly', getObj: 'readonly', findObjs: 'readonly', createObj: 'readonly', state: 'writable', log: 'readonly', randomInteger: 'readonly', playerIsGM: 'readonly', getAttrByName: 'readonly', _: 'readonly' },
        },
    ],
};
