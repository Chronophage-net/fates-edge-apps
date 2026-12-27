// Ending a scene banks 1 SB for each unresolved starting Complication, and
// ticking Resolved in the editor stops it.
// Run with the local Vite server on port 5199 or set BASE_URL.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL || 'http://127.0.0.1:5199/';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}?view=full#characters`, { waitUntil: 'networkidle' });
    const id = await page.evaluate(async () => {
        const state = await import('/js/core/state.js');
        const c = state.addCharacter({ name: 'Ada', body: 2, wits: 2, spirit: 2, presence: 2, totalXp: 36, talents: [], bonds: [],
            complications: [{ name: 'Hunted', desc: '', start: true }, { name: 'Debt', desc: '', start: true }] });
        await (await import('/js/features/characters/editor.js')).openEditor(c.id);
        return c.id;
    });
    const boxes = page.locator('.ce-complication-resolved');
    assert.equal(await boxes.count(), 2);
    await boxes.first().check();
    const row = await page.locator('.ce-complication-row').first().boundingBox();
    assert.ok(row.x + row.width <= 390, 'the row fits a phone');
    if (process.env.SHOT) await page.locator('.ce-complication-row').first().screenshot({ path: process.env.SHOT });
    const seen = await page.evaluate(async id => {
        (await import('/js/features/characters/editor.js')).saveEditor();
        const state = await import('/js/core/state.js');
        const { endSceneBeats, openingSessionBeats } = await import('/js/features/gm-tools/story-beats.js');
        const c = state.getCharacter(id);
        return { list: c.complications.map(x => x.resolved), scene: endSceneBeats(3, [c]).bank, session: openingSessionBeats([c]) };
    }, id);
    assert.deepEqual(seen, { list: [true, false], scene: 4, session: 2 });
    assert.deepEqual(errors, []);
    console.log('complication beats check passed');
} finally {
    await browser.close();
}
