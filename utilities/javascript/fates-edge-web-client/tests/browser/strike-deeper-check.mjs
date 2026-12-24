// Run with the local Vite server on port 5199 or set BASE_URL.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL || 'http://127.0.0.1:5199/';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const errors = [];
try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.on('pageerror', e => errors.push(e.message));
    const open = async hash => {
        await page.goto('about:blank');
        await page.goto(`${base}?view=full#${hash}`, { waitUntil: 'networkidle' });
        await page.evaluate(async () => {
            const { vttStore } = await import('/js/core/vtt-store.js');
            const { getState } = await import('/js/core/state.js');
            const talents = [{ id: 'overreach', name: 'Overreach', useLimit: 'once-scene' }];
            const chars = [{ id: 'ada', name: 'Ada', body: 3, wits: 3, spirit: 2, presence: 2, skills: { melee: 3, ranged: 2, lore: 3 }, boons: 2, fatigue: 0, harm: 0, talents }];
            getState().characters = chars;
            vttStore.updateCharacters(chars);
            vttStore.selectCharacter('ada');
        });
    };
    const sheet = () => page.evaluate(async () => {
        const { getCharacter } = await import('/js/core/state.js');
        const c = getCharacter('ada');
        return [c.boons, c.fatigue];
    });
    const click = selector => page.locator(selector).first().evaluate(b => b.click());
    const set = (selector, value) => page.locator(selector).evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, String(value));
    // Roll until the wanted outcome, so the check does not depend on seeds.
    const rollUntil = async (roll, out, want) => {
        for (let i = 0; i < 60; i++) {
            await roll();
            if (want.test(await page.locator(out).textContent())) return;
        }
        throw new Error(`never saw ${want}`);
    };
    const offers = root => page.locator(`${root} [data-strike-deeper]`).count();

    // Table: Quick Roller
    await open('vtt');
    const out = '#vtt-roll-output';
    const attack = async () => { await click('.combat-attack-btn[data-skill="melee"]'); await set('#vtt-dv', 1); await click('#vtt-roll-only-btn'); };
    await attack();
    assert.equal(await page.locator('#vtt-boons').inputValue(), '0');
    await rollUntil(attack, out, /Successes:\s*[1-9]/);
    assert.equal(await offers(out), 2);
    await click(`${out} [data-strike-deeper="boon"]`);
    assert.deepEqual(await sheet(), [1, 0]);
    assert.equal(await offers(out), 0);
    assert.match(await page.locator(out).textContent(), /\+1 Harm/);
    await rollUntil(attack, out, /Successes:\s*[1-9]/);
    await click(`${out} [data-strike-deeper="overreach"]`);
    assert.deepEqual(await sheet(), [1, 1]);
    await rollUntil(attack, out, /Successes:\s*[1-9]/);
    assert.equal(await page.locator(`${out} [data-strike-deeper="overreach"]`).count(), 0, 'Overreach is once a scene');
    assert.equal(await offers(out), 1);
    // A Boon on the roll, a miss, and a non-attack offer nothing.
    await rollUntil(async () => { await click('.combat-attack-btn[data-skill="melee"]'); await set('#vtt-dv', 1); await set('#vtt-boons', 1); await click('#vtt-roll-only-btn'); }, out, /Successes:\s*[1-9]/);
    assert.equal(await offers(out), 0);
    await rollUntil(async () => { await click('.combat-attack-btn[data-skill="melee"]'); await set('#vtt-dv', 8); await click('#vtt-roll-only-btn'); }, out, /Partial|Miss/);
    assert.equal(await offers(out), 0);
    await click('.combat-attack-btn[data-skill="melee"]'); await set('#vtt-attack-type', ''); await set('#vtt-attr', 5); await set('#vtt-skill', 5); await set('#vtt-dv', 1); await click('#vtt-roll-only-btn');
    assert.equal(await offers(out), 0);

    // Dice page, rolling from a sheet
    await open('home');
    await page.evaluate(() => { location.hash = '#dice'; });
    await page.waitForSelector('#roll-character option[value="ada"]', { state: 'attached' });
    await set('#roll-character', 'ada');
    const slot = '#roll-strike-deeper';
    const dice = async skill => { await set('#roll-attr-name', 'body'); await set('#roll-skill-name', skill); await set('#roll-dv', 1); };
    await dice('melee');
    for (let i = 0; i < 30; i++) { await click('#roll-btn'); await page.waitForTimeout(700); if (await offers(slot)) break; }
    assert.equal(await offers(slot), 2);
    const held = (await sheet())[0];
    await click(`${slot} [data-strike-deeper="boon"]`);
    assert.equal((await sheet())[0], held - 1);
    assert.equal(await offers(slot), 0);
    assert.match(await page.locator('.dice-roll-for-note').textContent(), new RegExp(`Boons: ${held - 1}`));
    await dice('lore');
    for (let i = 0; i < 4; i++) { await click('#roll-btn'); await page.waitForTimeout(700); assert.equal(await offers(slot), 0); }

    // Player page
    await open('home');
    await page.evaluate(() => { location.hash = '#player'; });
    await page.waitForSelector('[data-roll-skill]', { state: 'attached' });
    await rollUntil(() => click('[data-roll-skill="melee"]'), '.player-result', /Success|Critical/i);
    const before = await sheet();
    assert.ok(await offers('.player-result') >= 1);
    await click('.player-result [data-strike-deeper="boon"]');
    assert.equal((await sheet())[0], before[0] - 1);
    assert.equal(await offers('.player-result'), 0);
    assert.deepEqual(errors, []);
    console.log('Strike deeper passed on the Table, Dice page and Player page.');
} finally {
    await browser.close();
}
