import { describe, it, assert, assertEqual } from '../runner.js';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const html = readFileSync(join(root, 'index.html'), 'utf8');
// Repeat until stable: one pass would leave a comment opener behind from '<!-<!---->-'.
const withoutComments = s => {
    let out = s, before;
    do { before = out; out = out.replace(/<!--[\s\S]*?-->/g, ''); } while (out !== before);
    return out;
};

function policy() {
    const m = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/);
    assert(m, 'index.html has no Content-Security-Policy');
    return Object.fromEntries(m[1].split(';').map(d => d.trim().split(/\s+/)).filter(d => d[0]).map(([k, ...v]) => [k, v]));
}

function jsFiles(dir) {
    return readdirSync(dir).flatMap(name => {
        const p = join(dir, name);
        return statSync(p).isDirectory() ? (name === 'tools' ? [] : jsFiles(p)) : name.endsWith('.js') ? [p] : [];
    });
}
const stripJsComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

describe('Content-Security-Policy', () => {
    it('forbids inline script and eval, plugins and base rewriting', () => {
        const p = policy();
        for (const bad of ["'unsafe-inline'", "'unsafe-eval'", '*', 'data:', 'https:', 'http:']) {
            assert(!p['script-src'].includes(bad), `script-src allows ${bad}`);
        }
        assertEqual(p['object-src'].join(' '), "'none'");
        assertEqual(p['base-uri'].join(' '), "'self'");
        assertEqual(p['default-src'].join(' '), "'self'");
    });

    it('comes before any script or stylesheet, so it governs them all', () => {
        const at = html.indexOf('Content-Security-Policy" content=');
        assert(at < html.indexOf('<script') && at < html.indexOf('<link rel="stylesheet"'));
    });

    it('index.html has no inline script and no event-handler attributes', () => {
        const page = withoutComments(html);
        const inline = [...page.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/g)].map(m => m[0]);
        assertEqual(inline.length, 0, inline.join(' '));
        assert(!/\son[a-z]+\s*=/i.test(page), 'an on*= attribute is back in index.html');
    });

    it('every script and stylesheet the page loads is from an allowed origin', () => {
        const p = policy();
        const page = withoutComments(html);
        for (const [, src] of page.matchAll(/<script[^>]*\bsrc="(https?:\/\/[^/"]+)/g)) assert(p['script-src'].includes(src), `script-src lacks ${src}`);
        for (const [, href] of page.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="(https?:\/\/[^/"]+)/g)) assert(p['style-src'].includes(href), `style-src lacks ${href}`);
    });

    it('no module builds inline handlers, evaluates strings or loads a script from an unlisted host', () => {
        const p = policy();
        const problems = [];
        for (const file of jsFiles(join(root, 'js'))) {
            const src = stripJsComments(readFileSync(file, 'utf8'));
            const rel = file.slice(root.length);
            // An on*="..." attribute in generated markup: the CSP would block it.
            if (/<[a-z][^<>]*\son(click|change|input|submit|load|error|mouse\w+|pointer\w+|key\w+|focus|blur)\s*=\s*["'\\]/i.test(src)) problems.push(`${rel}: inline handler`);
            if (/\beval\(|new Function\(|set(Timeout|Interval)\(\s*['"`]/.test(src)) problems.push(`${rel}: evaluates a string`);
            for (const [, host] of src.matchAll(/\.src\s*=\s*['"`](https?:\/\/[^/'"`]+)/g)) {
                if (!p['script-src'].includes(host) && /createElement\(['"]script/.test(src)) problems.push(`${rel}: script from ${host}`);
            }
        }
        assertEqual(problems.join('\n'), '');
    });
});
