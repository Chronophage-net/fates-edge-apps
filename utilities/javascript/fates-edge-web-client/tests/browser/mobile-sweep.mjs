// Browser check: the main screens at phone width (360px, touch) and at 200%
// zoom (a 1280x900 window = 640x450 CSS px). Fails on sideways page
// overflow, controls under 24px, unlabelled controls or page errors, and
// saves a screenshot of each screen.
//   npm run dev -- --port 5199     (in another terminal)
//   npm run check:mobile [-- <screenshot dir> [screen id]]
// Needs the headless browser once: npx playwright-core install --only-shell chromium
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const out = process.argv[2] || join(tmpdir(), 'fates-edge-mobile');
mkdirSync(out, { recursive: true });
const only = process.argv[3];
const BASE = process.env.BASE_URL || 'http://localhost:5199/';
let failures = 0;

const VIEWPORTS = [
  { name: 'phone', width: 360, height: 740, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: 'zoom200', width: 640, height: 450, deviceScaleFactor: 2 },
];

const dismiss = async page => {
  for (const label of ['Skip tour', 'Skip', 'Not now', 'Dismiss', 'Got it']) {
    const b = page.getByRole('button', { name: label, exact: true }).first();
    if (await b.isVisible().catch(() => false)) await b.click().catch(() => {});
  }
};

const SCREENS = [
  { id: 'welcome', hash: '', fresh: true },
  { id: 'join', hash: '#join' },
  { id: 'characters', hash: '#characters' },
  { id: 'docs', hash: '#docs' },
  { id: 'encounters', hash: '#encounters' },
  { id: 'creature', hash: '#encounters', act: async page => {
      await page.click('[data-enc-action="view"][data-id="bestiary"]');
      await page.waitForSelector('#bestiary-list .enc-card', { timeout: 15000 });
      await page.locator('#bestiary-list .enc-card button').first().click();
      await page.waitForTimeout(600);
  } },
];

const audit = () => {
  const vw = document.documentElement.clientWidth;
  const visible = el => {
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !el.closest('[hidden],[aria-hidden="true"],[inert]');
  };
  const label = el => {
    const t = el.tagName.toLowerCase();
    const id = el.id ? '#' + el.id : '';
    const cls = el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    return `${t}${id}${cls}` + (el.textContent ? ` "${el.textContent.trim().replace(/\s+/g, ' ').slice(0, 30)}"` : '');
  };
  const overflowX = document.documentElement.scrollWidth - vw;
  // Elements poking past the right edge whose ancestors don't clip/scroll them.
  const wide = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right <= vw + 1 || r.left >= vw) continue;
    let clipped = false;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if (ox !== 'visible') { clipped = true; break; }
    }
    if (!clipped) wide.push(`${label(el)} right=${Math.round(r.right)}`);
  }
  // Leaf-most offenders only.
  const wideLeaf = wide.slice(-12);
  const small = [];
  for (const el of document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], summary')) {
    if (!visible(el)) continue;
    // A checkbox inside its <label> is tapped through the whole label.
    const hit = el.matches('input[type=checkbox], input[type=radio]') && el.closest('label') || el;
    const r = hit.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight * 3) continue;
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue; // links in prose are exempt
    if (el.classList.contains('sr-only')) continue; // skip link: visually hidden until focused
    if (r.width < 24 || r.height < 24) small.push(`${label(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  const unlabelled = [];
  for (const el of document.querySelectorAll('input:not([type=hidden]), select, textarea, button')) {
    if (!visible(el)) continue;
    const name = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.title ||
      (el.labels && el.labels.length && el.labels[0].textContent.trim()) ||
      (el.tagName === 'BUTTON' && el.textContent.trim()) || (el.placeholder && 'placeholder-only:' + el.placeholder);
    if (!name || String(name).startsWith('placeholder-only:')) unlabelled.push(`${label(el)} ${name || ''}`);
  }
  return { vw, overflowX, wide: wideLeaf, small: small.slice(0, 15), smallCount: small.length, unlabelled: unlabelled.slice(0, 10) };
};

const browser = await chromium.launch();
for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch, deviceScaleFactor: vp.deviceScaleFactor });
  for (const sc of SCREENS) {
    if (only && sc.id !== only) continue;
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    if (sc.fresh) await ctx.clearCookies();
    await page.goto(BASE + sc.hash, { waitUntil: 'networkidle' });
    if (sc.fresh) { await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); }
    else await dismiss(page);
    await page.waitForTimeout(500);
    if (sc.act) { try { await sc.act(page); } catch (e) { errors.push('act: ' + e.message.split('\n')[0]); } }
    const res = await page.evaluate(audit);
    await page.screenshot({ path: `${out}/${vp.name}-${sc.id}.png` });
    console.log(`\n== ${vp.name} ${sc.id}: overflowX=${res.overflowX} small=${res.smallCount}`);
    if (res.wide.length) console.log('  wide:', res.wide.join('\n        '));
    if (res.small.length) console.log('  small:', res.small.join('\n         '));
    if (res.unlabelled.length) console.log('  unlabelled:', res.unlabelled.join('\n              '));
    if (errors.length) console.log('  errors:', errors.slice(0, 4));
    if (res.overflowX > 0 || res.smallCount || res.unlabelled.length || errors.length) failures++;
    await page.close();
  }
  await ctx.close();
}
await browser.close();
console.log(`\nScreenshots in ${out}. ${failures ? failures + ' screen(s) need attention.' : 'All screens pass.'}`);
process.exitCode = failures ? 1 : 0;
