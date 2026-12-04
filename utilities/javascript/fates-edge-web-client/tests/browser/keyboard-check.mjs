// Browser check: keyboard focus at phone width. A dialog and the nav drawer
// give focus back to their opener on Escape, and nothing is left under the
// X-card button once a screen is scrolled to the end.
//   npm run dev -- --port 5199     (in another terminal)
//   npm run check:keyboard
import { chromium } from 'playwright-core';
const BASE = process.env.BASE_URL || 'http://localhost:5199/';
let failures = 0;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const active = () => page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName.toLowerCase()}${a.id ? '#' + a.id : ''} "${(a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 30)}"` : null; });

// 1. Creature dialog: open from keyboard, Escape, focus back on the opener.
await page.goto(BASE + '#encounters', { waitUntil: 'networkidle' });
await page.click('[data-enc-action="view"][data-id="bestiary"]');
await page.waitForSelector('#bestiary-list .enc-card');
const opener = page.locator('#bestiary-list .enc-card button').first();
await opener.focus();
const before = await active();
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
const inDialog = await active();
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
const afterEsc = await active();
console.log('creature: opener', before, '| in dialog', inDialog, '| after Esc', afterEsc);
if (afterEsc !== before || inDialog === before) failures++;

// 2. Mobile nav drawer: open, Escape, focus back on the toggle.
await page.goto(BASE + '#docs', { waitUntil: 'networkidle' });
const toggle = page.locator('.mobile-nav-toggle').first();
if (await toggle.isVisible()) {
  await page.waitForTimeout(1000); // let the router's own focus move land first
  await toggle.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  const inNav = await active();
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  const back = await active();
  console.log('drawer: in drawer', inNav, '| after Esc', back);
  if (!inNav.startsWith('button#mobileNavClose') || !back.startsWith('button#mobileNavToggle')) failures++;
}

// 3. X-card clearance: scroll each page to the bottom; is any control under the button?
for (const h of ['#home', '#join', '#characters', '#docs', '#encounters', '#dice', '#vtt']) {
  await page.goto(BASE + h, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => {
    const x = document.getElementById('xcard-toggle');
    if (!x) return 'no x-card';
    for (const s of [document.scrollingElement, ...document.querySelectorAll('*')]) {
      if (s && s.scrollHeight > s.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(s).overflowY)) s.scrollTop = s.scrollHeight;
    }
    document.scrollingElement.scrollTop = document.scrollingElement.scrollHeight;
    const xr = x.getBoundingClientRect();
    const hit = [];
    for (const el of document.querySelectorAll('button, a[href], input, select, textarea')) {
      if (el === x || x.contains(el) || el.closest('[hidden],nav.player-nav,#xcard-panel')) continue;
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height || getComputedStyle(el).visibility === 'hidden') continue;
      if (b.left < xr.right && b.right > xr.left && b.top < xr.bottom && b.bottom > xr.top) hit.push(`${el.tagName.toLowerCase()} "${(el.textContent || el.placeholder || '').trim().slice(0, 25)}"`);
    }
    return { xcard: [Math.round(xr.left), Math.round(xr.top), Math.round(xr.width)], coveredAtBottom: hit };
  });
  console.log('x-card', h, JSON.stringify(r));
  if (r.coveredAtBottom?.length) failures++;
}
if (errors.length) { console.log('errors', errors.slice(0, 4)); failures++; }
await browser.close();
console.log(failures ? `${failures} check(s) failed.` : 'All keyboard checks pass.');
process.exitCode = failures ? 1 : 0;
