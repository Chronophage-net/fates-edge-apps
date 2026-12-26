// Saving the character editor must not clear what the form has no field for:
// tracks, Rites, Songs, gifts, arts, spirits, tags, or a Patron it can't list.
// Run with the local Vite server on port 5199 or set BASE_URL.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL || 'http://127.0.0.1:5199/';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const keep = {
    harm: 1, fatigue: 1, boons: 4, obligation: 2, corruption: 1, leash: 1, mentalStrain: 1, breathState: 'holding',
    monasticTradition: 'homebrew-saint', patron: 'homebrew-saint', symbols: ['homebrew-saint', 'the-traveler'],
    rites: ['a::b'], repertoire: ['Lay on Hands'], hedgeGifts: ['x'], psionicArts: ['y'], boundSpirits: [{ name: 'Wisp' }], knownTags: ['FIRE'], xpOffSheet: 7,
};
try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`${base}?view=full#characters`, { waitUntil: 'networkidle' });
    const after = await page.evaluate(async keep => {
        const state = await import('/js/core/state.js');
        const { id } = state.addCharacter({ name: 'Ada', body: 3, wits: 3, spirit: 3, presence: 2, totalXp: 120, magicPath: 'invoker', talents: [], ...keep });
        const editor = await import('/js/features/characters/editor.js');
        await editor.openEditor(id);
        editor.saveEditor();
        const c = state.getCharacter(id);
        return Object.fromEntries(Object.keys(keep).map(k => [k, c[k]]));
    }, keep);
    assert.deepEqual(after, keep);
    console.log('editor keeps check passed');
} finally {
    await browser.close();
}
