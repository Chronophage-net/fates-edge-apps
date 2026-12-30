// Every people in the wizard shows its rule; Beastfolk and Dragonfolk ask for their choices,
// and those reach the saved character and come back in the editor.
// Run with the local Vite server on port 5199 or set BASE_URL.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL || 'http://127.0.0.1:5199/';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`${base}?view=full#characters`, { waitUntil: 'networkidle' });
    await page.click('#wizardCharBtn');
    await page.waitForSelector('#wz-heritage');
    const ids = await page.$$eval('#wz-heritage option', os => os.map(o => o.value));
    for (const id of ids) {
        await page.selectOption('#wz-heritage', id);
        const [note, h] = await page.evaluate(async id => [document.getElementById('wz-heritage-note').textContent, (await import('/js/features/characters/peoples.js')).heritageById(id)], id);
        assert.ok(note.includes(h.adj) && note.includes(h.note), `${id}: ${note}`);
    }
    await page.selectOption('#wz-heritage', 'mixed');
    assert.ok(await page.isVisible('#wz-mixed-aff-attr'), 'Mixed Heritage shows its fields');
    await page.selectOption('#wz-heritage', 'dragonfolk');
    assert.ok(!(await page.isVisible('#wz-mixed-aff-attr')), 'and hides them again');
    await page.fill('#wz-name', 'Sella');
    await page.selectOption('#wz-region', 'Nihori');
    await page.selectOption('#wz-heritageChoice', 'Storm');
    await page.selectOption('#wz-heritageMark', 'Wards know you');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'wizard overflows a phone');
    if (process.env.SHOT) { await page.addStyleTag({ content: '[class*=toast]{display:none!important}' }); await page.locator('#wz-heritage').scrollIntoViewIfNeeded(); await page.evaluate(() => document.querySelector('#wz-heritage').scrollIntoView()); await page.screenshot({ path: process.env.SHOT }); }
    const kept = await page.evaluate(async () => {
        const state = await import('/js/core/state.js'), editor = await import('/js/features/characters/editor.js');
        const { id } = state.addCharacter({ name: 'Sella', body: 2, wits: 2, spirit: 2, presence: 3, totalXp: 32, talents: [], heritage: 'dragonfolk', heritageChoice: 'Storm', heritageMark: 'Wards know you', region: 'Nihori' });
        await editor.openEditor(id); editor.saveEditor();
        const c = state.getCharacter(id); const first = [c.heritage, c.heritageChoice, c.heritageMark, c.region];
        const blank = state.addCharacter({ name: 'Tam', body: 2, wits: 2, spirit: 2, presence: 3, totalXp: 32, talents: [], heritage: 'human', region: '' });
        await editor.openEditor(blank.id); editor.saveEditor();
        return [...first, state.getCharacter(blank.id).region];
    });
    assert.deepEqual(kept, ['dragonfolk', 'Storm', 'Wards know you', 'Nihori', '']);
    console.log(`peoples check passed (${ids.length} peoples)`);
} finally {
    await browser.close();
}
