// Browser check: Strike deeper and Scene End at a shared table. A GM, a player
// and a spectator join one room; the player pays, and the others must see it
// once. The GM must keep seeing the player's character, and ending the scene
// must reach the player's own sheet.
//   npm run dev -- --port 5199                 (web client)
//   PORT=10077 npm start                       (socket server, in its folder)
//   CHROMIUM_PATH=... node tests/browser/shared-table-check.mjs [socket url]
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const APP = (process.env.BASE_URL || 'http://127.0.0.1:5199/') + '?view=full';
const SERVER = process.argv[2] || 'http://127.0.0.1:10077';
const ROOM = 'LIVE' + Math.floor(Math.random() * 90 + 10);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

async function join(name, role) {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', d => d.dismiss());
    await page.goto(APP + '#settings', { waitUntil: 'networkidle' });
    const dismiss = page.locator('[data-action="dismiss-welcome"]');
    if (await dismiss.isVisible().catch(() => false)) await dismiss.click();
    if (role === 'player') await page.evaluate(async () => {
        const { addCharacter } = await import('/js/core/state.js');
        addCharacter({ id: 'ada', name: 'Ada', body: 3, wits: 3, spirit: 2, presence: 2, skills: { melee: 3 }, boons: 2, fatigue: 0, harm: 0, talents: [{ id: 'overreach', name: 'Overreach', useLimit: 'once-scene' }] });
    });
    await page.fill('#sync-user-name', name);
    await page.selectOption('#sync-user-role', role);
    await page.fill('#sync-server-url', SERVER);
    await page.fill('#sync-campaign-code', ROOM);
    await page.click('#sync-connect-btn');
    await page.waitForFunction(() => /🟢|\bConnected to\b/.test(document.getElementById('sync-status')?.textContent || ''), null, { timeout: 15000 });
    return { page, errors, name };
}
const go = async (page, hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(1500); };
const click = (page, sel) => page.locator(sel).first().evaluate(b => b.click());
const set = (page, sel, v) => page.locator(sel).evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, String(v));
const sheet = page => page.evaluate(async () => { const c = (await import('/js/core/state.js')).getState().characters.find(c => c.name === 'Ada'); return c && [c.boons, c.fatigue || 0]; });
const table = page => page.evaluate(async () => { const c = (await import('/js/core/vtt-store.js')).vttStore.state.characters.find(c => c.name === 'Ada'); return c && [c.boons, c.fatigue || 0]; });
const chatLines = page => page.evaluate(async () => (await import('/js/core/vtt-store.js')).vttStore.state.chatMessages.filter(m => /Strike deeper/.test(JSON.stringify(m))).length);

try {
    const gm = await join('Ana', 'gm');
    const player = await join('Bram', 'player');
    const watcher = await join('Cal', 'spectator');
    const all = [gm, player, watcher];
    for (const c of all) await go(c.page, '#vtt');
    const p = player.page;
    await p.evaluate(async () => (await import('/js/core/vtt-store.js')).vttStore.selectCharacter('ada'));
    await p.waitForTimeout(3000);

    const hit = async (roll, sel) => { for (let i = 0; i < 40; i++) { await roll(); if (await p.locator(sel).count()) return; } throw new Error('no offer at ' + sel); };
    const attack = async () => { await click(p, '.combat-attack-btn[data-skill="melee"]'); await set(p, '#vtt-dv', 1); await click(p, '#vtt-roll-post-btn'); await p.waitForTimeout(500); };
    const steps = [
        ['Table, 1 Boon', () => hit(attack, '#vtt-roll-output [data-strike-deeper="boon"]'), '#vtt-roll-output [data-strike-deeper="boon"]'],
        ['Table, Overreach', () => hit(attack, '#vtt-roll-output [data-strike-deeper="overreach"]'), '#vtt-roll-output [data-strike-deeper="overreach"]'],
        ['Player page, 1 Boon', async () => { await go(p, '#player'); await hit(() => click(p, '[data-roll-skill="melee"]'), '.player-result [data-strike-deeper="boon"]'); }, '.player-result [data-strike-deeper="boon"]'],
    ];
    let lines = 0;
    for (const [name, offer, button] of steps) {
        await offer();
        await click(p, button);
        lines++;
        await p.waitForTimeout(4000); // past the 1.5 s share delay
        const own = await sheet(p);
        const seen = { own, gmTable: await table(gm.page), watcherTable: await table(watcher.page), chat: await Promise.all(all.map(c => chatLines(c.page))) };
        console.log(name, JSON.stringify(seen));
        assert.deepEqual(seen.gmTable, own);
        assert.deepEqual(seen.watcherTable, own);
        assert.deepEqual(seen.chat, [lines, lines, lines]);
    }

    // The party stays on the GM's screen past the 5 s refresh.
    await go(p, '#vtt');
    await p.waitForTimeout(6000);
    assert.deepEqual(await table(gm.page), await sheet(p));
    assert.match(await gm.page.locator('#main-content').innerText(), /Ada/);

    // Scene End reaches the player's sheet, and Overreach comes back.
    const uses = () => p.evaluate(async () => Object.keys((await import('/js/core/state.js')).getCharacter('ada').talentUses || {}).length);
    await p.evaluate(async () => (await import('/js/core/state.js')).updateCharacter('ada', { boons: 4 }));
    assert.equal(await uses(), 1);
    // A GM with a character of their own must not push the player's off the table.
    await gm.page.evaluate(async () => (await import('/js/core/state.js')).addCharacter({ id: 'v', name: 'Villain', body: 3 }));
    await p.waitForTimeout(3000);
    await click(gm.page, '#vtt-scene-end');
    await p.waitForTimeout(4000);
    assert.equal((await sheet(p))[0], 2);
    assert.equal(await uses(), 0);
    assert.equal((await table(gm.page))[0], 2);
    // The dashboard's button does the same, and a player can't send it.
    await p.evaluate(async () => {
        (await import('/js/core/state.js')).updateCharacter('ada', { boons: 3 });
        (await import('/js/core/websocket.js')).sendEvent({ type: 'scene-ended' });
    });
    await p.waitForTimeout(2500);
    assert.equal((await sheet(p))[0], 3);
    await go(gm.page, '#dashboard');
    await click(gm.page, '[data-action="end-scene"]');
    await p.waitForTimeout(3000);
    assert.equal((await sheet(p))[0], 2);

    // The GM reopening the table, and someone arriving late, see everyone.
    await go(gm.page, '#vtt');
    const late = await join('Dee', 'spectator');
    await go(late.page, '#vtt');
    await late.page.waitForTimeout(6000);
    for (const c of [gm, late]) {
        const names = await c.page.evaluate(async () => (await import('/js/core/vtt-store.js')).vttStore.state.characters.map(x => x.name));
        assert.ok(names.includes('Ada') && names.includes('Villain'), `${c.name} sees ${names}`);
    }
    if (process.env.SHOT) await gm.page.screenshot({ path: process.env.SHOT });
    for (const c of all) assert.deepEqual(c.errors, [], c.name);
    console.log('Strike deeper and Scene End passed at a shared table.');
} finally {
    await browser.close();
}
