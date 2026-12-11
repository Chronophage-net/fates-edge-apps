import { defineConfig } from 'vite';
import { existsSync } from 'node:fs';
import { resolve } from 'path';
import { staticDataPlugin } from './js/tools/static-data-plugin.js';

/**
 * The locale loaders import each catalogue with `{ with: { type: 'json' } }`,
 * which plain Node (npm test) requires. The dev server turns a JSON import
 * into a JavaScript module but leaves the attribute on dynamic imports, so
 * the browser expects JSON, gets JavaScript, and refuses it: every language
 * but English failed to load under `vite` (the build was unaffected). This
 * strips the attribute in dev only.
 */
const devJsonImports = () => ({
    name: 'dev-json-import-attributes',
    apply: 'serve',
    transform(code, id) {
        if (!id.endsWith('/locales/index.js')) return null;
        return code.replace(/,\s*\{\s*with:\s*\{\s*type:\s*'json'\s*\}\s*\}/g, '');
    },
});

// Docs overlays the published library before the website build.
const hasStarter = ['data/pre-gens.json', 'data/adventures/lantern_at_dusk.json']
    .every(file => existsSync(resolve(import.meta.dirname, file)));

export default defineConfig({
    define: { 'import.meta.env.HAS_STARTER': JSON.stringify(hasStarter) },
    base: '/',
    server: {
        port: 5173,
        open: true,
        fs: {
            allow: ['.'],
        },
        watch: {
            usePolling: true,
            interval: 100,
        },
    },
    preview: {
        port: 4173,
        open: true,
    },
    build: {
        outDir: 'dist',
        emptyOutDir: true,
        rollupOptions: {
            input: {
                main: resolve(import.meta.dirname, 'index.html'),
            },
            output: {
                entryFileNames: 'assets/[name].[hash].js',
                chunkFileNames: 'assets/[name].[hash].js',
                assetFileNames: 'assets/[name].[hash].[ext]',
            },
        },
        assetsDir: 'assets',
        copyPublicDir: true,
        minify: 'esbuild',
        sourcemap: false,
    },
    resolve: {
        alias: {
            '@': resolve(import.meta.dirname, './'),
            '@js': resolve(import.meta.dirname, './js'),
            '@core': resolve(import.meta.dirname, './js/core'),
            '@components': resolve(import.meta.dirname, './js/components'),
            '@features': resolve(import.meta.dirname, './js/features'),
            '@tools': resolve(import.meta.dirname, './js/tools'),
            '@data': resolve(import.meta.dirname, './data'),
        },
    },
    optimizeDeps: {
        exclude: ['**/tests/**/*'],
    },

    plugins: [staticDataPlugin(import.meta.dirname), devJsonImports()],
});
