// Browser check: what local play, a GM, a player and a spectator can do.
// Three browsers join one room through Settings, as a person would; a
// fourth stays local. GM controls must show for local play and the GM and
// nowhere else, and each seat must hold the role the server gave it.
//   npm run dev -- --port 5199                 (web client)
//   PORT=10077 npm start                       (socket server, in its folder)
//   npm run check:roles [-- <socket url> [screenshot dir]]
import { chromium } from 'playwright-core';
const APP = (process.env.BASE_URL || 'http://localhost:5199/') + '?view=full';
const SERVER = process.argv[2] || 'http://127.0.0.1:10077';
const SHOTS = process.argv[3];
const ROOM = 'ROLE' + Math.floor(Math.random() * 90 + 10);

const browser = await chromium.launch();

async function client(name, role) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.dismiss());
  await page.goto(APP + '#settings', { waitUntil: 'networkidle' });
  const dismiss = page.locator('[data-action="dismiss-welcome"]');
  if (await dismiss.isVisible().catch(() => false)) await dismiss.click();
  if (role) {
    await page.fill('#sync-user-name', name);
    await page.selectOption('#sync-user-role', role);
    await page.fill('#sync-server-url', SERVER);
    await page.fill('#sync-campaign-code', ROOM);
    await page.click('#sync-connect-btn');
    await page.waitForFunction(() => /🟢|\bConnected to\b/.test(document.getElementById('sync-status')?.textContent || ''), null, { timeout: 15000 })
      .catch(async () => errors.push('connect: ' + await page.evaluate(() => document.getElementById('sync-status')?.textContent)));
    await page.waitForTimeout(1500);
  }
  return { name, role: role || 'local', page, errors };
}

const probe = async ({ page }) => {
  const out = { storedRole: await page.evaluate(() => localStorage.getItem('fates-edge-my-role')) };
  const go = async h => { await page.evaluate(h => { location.hash = h; }, h); await page.waitForTimeout(900); };
  await go('#dashboard');
  out.dashboard = await page.evaluate(() => ({ badge: document.querySelector('.status-badge')?.textContent, endScene: !!document.querySelector('[data-action="end-scene"]') }));
  await go('#timers');
  out.timers = await page.evaluate(() => ({ add: !!document.getElementById('add-timer-btn') }));
  await go('#encounters');
  out.encounters = await page.evaluate(() => ({ new: !!document.querySelector('[data-enc-action="new"]'), readOnly: document.querySelector('.enc-chip')?.textContent || null }));
  await go('#adventure-manager');
  out.adventures = await page.evaluate(() => ({ create: !!document.getElementById('adv-create-btn'), badge: document.querySelector('.adv-badge')?.textContent || null }));
  out.nav = await page.evaluate(() => [...document.querySelectorAll('.sidebar-nav [data-tab]')]
    .filter(b => b.disabled || b.getAttribute('aria-disabled') === 'true' || b.classList.contains('locked') || b.classList.contains('feature-locked') || /🔒/.test(b.textContent))
    .map(b => `${b.dataset.tab}${b.title ? ' (' + b.title + ')' : ''}`));
  return out;
};

const gm = await client('Ana', 'gm');
const player = await client('Bram', 'player');
const spectator = await client('Cal', 'spectator');
const local = await client('Solo', null);
let failures = 0;
const expect = (ok, what) => { if (!ok) { failures++; console.log('  ✗', what); } };
for (const c of [local, gm, player, spectator]) {
  const r = await probe(c);
  const runsTable = c.role === 'local' || c.role === 'gm';
  console.log(`== ${c.role} (${c.name}): ${r.dashboard.badge}; locked: ${r.nav.join(', ') || 'none'}`);
  if (c.role !== 'local') expect(r.storedRole === c.role, `stored role ${r.storedRole}, expected ${c.role}`);
  expect(r.dashboard.endScene === runsTable, `End Scene ${r.dashboard.endScene ? 'shown' : 'hidden'}`);
  expect(r.timers.add === runsTable, `New Timer ${r.timers.add ? 'shown' : 'hidden'}`);
  expect(r.encounters.new === runsTable, `New encounter ${r.encounters.new ? 'shown' : 'hidden'}`);
  expect(r.adventures.create === runsTable, `New adventure ${r.adventures.create ? 'shown' : 'hidden'}`);
  expect(runsTable || r.encounters.readOnly, 'encounters not marked read-only');
  if (SHOTS) await c.page.screenshot({ path: `${SHOTS}/role-${c.role}.png` });
  if (c.errors.length) { failures++; console.log('  errors:', c.errors.slice(0, 4)); }
}
await browser.close();
console.log(failures ? `${failures} check(s) failed.` : 'All role checks pass.');
process.exitCode = failures ? 1 : 0;
