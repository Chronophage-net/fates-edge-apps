import { describe, it, assert, assertEqual } from '../runner.js';
import { readFileSync } from 'node:fs';
import { ROLES, introHtml, roleCardsHtml } from '../../js/features/home/intro.js';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const home = read('js/features/home/index.js');
const router = read('js/router.js');
const acts = html => [...html.matchAll(/data-intro="([^"]+)"/g)].map(m => m[1]);

describe('First-run intro', () => {
    it('asks who you are first, and can always be skipped', () => {
        const first = introHtml();
        assertEqual(acts(first).join(), 'role,role,role,tour,skip');
        for (const { key } of ROLES()) {
            const html = introHtml({ role: key });
            assertEqual((html.match(/class="intro-choice"/g) || []).length, 3, key);
            assert(acts(html).includes('back') && acts(html).includes('skip'), key);
        }
        assertEqual(introHtml({ role: 'nobody' }), first);
    });
    it('every choice is carried out, and every screen it opens exists', () => {
        for (const role of ROLES()) for (const c of role.choices) {
            assert(home.includes(`act === '${c.act}'`), c.act);
            if (c.id) assert(new RegExp(`['\\s]${c.id}'?:\\s+\\(\\) => import`).test(router), c.id);
        }
    });
    it('without the published library, offers only what the app ships with', () => {
        for (const { key } of ROLES()) {
            const html = introHtml({ role: key, starter: false });
            assert(!/Lantern|data-intro="starters"/.test(html), key);
            assertEqual([...html.matchAll(/href="([^"]+)"/g)].map(m => m[1]).join(), '/data/docs/srd/index.html');
            assert(/data-first/.test(html), key);
        }
    });
    it('opens on a phone too, where a visitor lands on the Player view', () => {
        assert(/export function checkWelcomeOverlay/.test(home));
        assert(/home\.checkWelcomeOverlay\(\)/.test(read('js/features/player/index.js')));
    });
    it('the landing page offers the same roles, and has its text in every language', () => {
        assert(home.includes('${roleCardsHtml()}') && acts(roleCardsHtml()).length === 3);
        const used = [...home.matchAll(/\bH\('([^']+)', '((?:[^'\\]|\\.)*)'/g)];
        assert(used.length > 40);
        for (const code of ['en', 'en-US', 'en-GB', 'es']) {
            const f = JSON.parse(read(`locales/${code}.json`)).feature;
            for (const [, key, text] of used) {
                assert(f[`home.landing.${key}`], `${code}: ${key}`);
                if (code !== 'es') assertEqual(f[`home.landing.${key}`], text);
            }
        }
    });
    it('every toolkit card opens a real screen', () => {
        const routes = [...home.matchAll(/buildToolkitCard\('([^']+)'/g)].map(m => m[1]);
        assertEqual(routes.length, 9);
        for (const r of routes) assert(new RegExp(`['\\s]${r}'?:\\s+\\(\\) => import`).test(router), r);
    });
});
