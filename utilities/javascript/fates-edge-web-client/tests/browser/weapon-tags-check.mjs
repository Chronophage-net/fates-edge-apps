// Run with the local Vite server on port 5199 or set BASE_URL.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL || 'http://127.0.0.1:5199/';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const errors = [];
try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}?view=full#characters`, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
        const { getState } = await import('/js/core/state.js');
        getState().characters = [{ id: 'ada', name: 'Ada', body: 3, wits: 3, spirit: 2, presence: 2, skills: { melee: 3 }, totalXp: 60, weaponClass: 'medium', weaponTags: ['Reach'], talents: [] }];
    });
    const edit = () => page.evaluate(async () => (await import('/js/features/characters/editor.js')).openEditor('ada'));
    const checked = () => page.$$eval('.ce-weapon-tag:checked', els => els.map(e => e.value).join());
    await edit();
    await page.waitForSelector('.ce-weapon-tag', { state: 'attached' });
    assert.equal(await checked(), 'Hafted', 'an old Reach tag opens as Hafted');
    await page.locator('.ce-weapon-tag[value="Tripping"]').check();
    assert.match(await page.locator('#ce-weapon-tag-info').textContent(), /Tripping: On a hit/);
    await page.locator('.ce-weapon-tag[value="Brutal"]').click();
    assert.equal(await checked(), 'Hafted,Tripping', 'a third tag is refused');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'no sideways scroll');
    await page.locator('.ce-weapon-tag[value="Tripping"]').scrollIntoViewIfNeeded();
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
    await page.evaluate(async () => (await import('/js/features/characters/editor.js')).saveEditor());
    const saved = () => page.evaluate(async () => (await import('/js/core/state.js')).getCharacter('ada').weaponTags.join());
    assert.equal(await saved(), 'Hafted,Tripping');
    await edit();
    assert.equal(await checked(), 'Hafted,Tripping', 'tags survive a reopen');
    assert.deepEqual(errors, []);
    console.log('weapon tags check passed');
} finally {
    await browser.close();
}
