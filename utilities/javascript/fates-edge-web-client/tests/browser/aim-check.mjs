// Run with the local Vite server on port 5199 or set BASE_URL.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
    const page = await browser.newPage();
    await page.goto((process.env.BASE_URL || 'http://127.0.0.1:5199/') + '?view=full#vtt', { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
        const { vttStore } = await import('/js/core/vtt-store.js');
        const { getState } = await import('/js/core/state.js');
        const chars = [{ id: 'archer', name: 'Ada', wits: 4, skills: { ranged: 3 }, boons: 0 }];
        getState().characters = chars;
        vttStore.updateCharacters(chars);
        vttStore.selectCharacter('archer');
    });
    const click = selector => page.locator(selector).evaluate(button => button.click());
    for (const [seed, dv, expected] of [[45, 1, 'base Harm 2 becomes 3'], [45, 8, 'Aim spent'], [149, 3, 'Aim spent']]) {
        await page.locator('#aim-target').evaluate(input => {
            input.value = 'Bear';
            input.dispatchEvent(new Event('input'));
        });
        await click('.combat-action-btn[data-action="aim"]');
        await click('#aim-advance');
        await page.waitForFunction(() => document.querySelector('#aim-advance')?.textContent === 'End turn');
        await click('.combat-attack-btn[data-skill="ranged"]');
        await page.evaluate(async ([seed, dv]) => {
            const { setSeed } = await import('/js/core/dice.js');
            setSeed(seed);
            document.querySelector('#vtt-dv').value = dv;
        }, [seed, dv]);
        await click('#vtt-roll-only-btn');
        await page.waitForSelector('#aim-advance', { state: 'detached' });
        const text = await page.locator('#vtt-roll-output').textContent();
        assert.ok(text.includes(expected), text);
        if (seed === 149) assert.match(text, /Successes:\s*0/);
        await click('#vtt-roll-only-btn');
        assert.doesNotMatch(await page.locator('#vtt-roll-output').textContent(), /Aim/);
    }
    console.log('Aim passed on hit, partial, miss and repeat rolls.');
} finally {
    await browser.close();
}
