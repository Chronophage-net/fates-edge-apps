// Build a fight, fit it to the party, run it and reopen it.
// Run with the local Vite server on port 5199 or set BASE_URL.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL || 'http://127.0.0.1:5199/';
const shots = process.env.SHOTS;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const errors = [];
try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', d => d.accept());
    await page.goto(`${base}?view=full#encounters`, { waitUntil: 'networkidle' });
    const click = selector => page.locator(selector).first().evaluate(b => b.click());
    const reading = () => page.locator('#builder-reading').innerText();
    const bank = () => page.evaluate(() => Number(localStorage.getItem('fates-edge-gm-sb-bank') || 0));
    const shot = async (name, selector) => { if (shots) { await page.locator(selector).first().scrollIntoViewIfNeeded(); await page.screenshot({ path: `${shots}/${name}.png` }); } };

    await page.evaluate(() => localStorage.setItem('fates-edge-gm-sb-bank', '1'));
    await click('[data-enc-action="view"][data-id="build"]');
    await page.waitForSelector('[data-enc-action="builder-add"]');
    const add = async (name, times) => {
        await page.fill('#builder-search', name);
        for (let i = 0; i < times; i++) await click('[data-enc-action="builder-add"]');
    };
    await add('Dire Bear', 1);
    await add('Wolf', 3);
    await page.fill('#builder-party', '5');
    assert.match(await reading(), /Fitted for 5[\s\S]*Dire Bear: 10 Resilience, not 8[\s\S]*Wolf: 4 in the fight, not 3[\s\S]*4 Story Beats/);
    await shot('builder', '#builder-fit');
    await page.uncheck('#builder-fit');
    assert.doesNotMatch(await reading(), /Fitted for/);
    await page.check('#builder-fit');
    await page.fill('#builder-title', 'Bear country');
    await click('[data-enc-action="builder-save-new"]');

    // The scene page: change the party before the fight, nothing is scaled twice.
    await page.waitForSelector('#scene-party');
    assert.equal(await page.inputValue('#scene-party'), '5');
    await page.fill('#scene-party', '3'); await page.locator('#scene-party').blur();
    await page.waitForFunction(() => document.querySelector('.enc-fit')?.textContent.includes('6 Resilience'));
    await page.fill('#scene-party', '5'); await page.locator('#scene-party').blur();
    await page.waitForFunction(() => document.querySelector('.enc-fit')?.textContent.includes('10 Resilience'));
    await shot('scene', '.enc-fit');

    const session = () => page.evaluate(async () => {
        const { getState } = await import('/js/core/state.js');
        const e = getState().encounters.find(x => x.title === 'Bear country');
        return { stored: e.adversaries.length, foes: e.trackerSession?.combatants.map(c => [c.name, c.resilience, c.resilienceMax, c.maxHarm]), ids: new Set(e.trackerSession?.combatants.map(c => c.id)).size, log: e.trackerSession?.combatLog.map(l => l.message) };
    });
    await click('[data-enc-action="track"]');
    await page.waitForSelector('.enc-tracker');
    const first = await session();
    assert.equal(first.stored, 4, 'the encounter stays stored as written');
    assert.deepEqual(first.foes, [['Dire Bear', 10, 10, 10], ['Wolf 1', 3, 3, 3], ['Wolf 2', 3, 3, 3], ['Wolf 3', 3, 3, 3], ['Wolf 4', 3, 3, 3]]);
    assert.equal(first.ids, 5);
    assert.match(first.log.join(' '), /Fitted for 5/);
    assert.equal(await bank(), 5, 'four opening Story Beats join the one already banked');
    assert.equal(await page.inputValue('#sb-bank-input'), '5');
    await shot('tracker', '.enc-tracker');

    // Reopening resumes the fight and grants nothing more.
    await page.reload({ waitUntil: 'networkidle' });
    await page.evaluate(async () => {
        const { getState } = await import('/js/core/state.js');
        const { openTracker } = await import('/js/features/encounters/combat.js');
        await openTracker(getState().encounters.find(x => x.title === 'Bear country').id);
    });
    await page.waitForSelector('.enc-tracker');
    assert.equal(await bank(), 5);
    assert.equal((await session()).foes.length, 5);

    // An encounter saved before the rule opens as it always did.
    const old = await page.evaluate(async () => {
        const { getState } = await import('/js/core/state.js');
        const { openTracker } = await import('/js/features/encounters/combat.js');
        const e = { id: 'old', title: 'Old fight', type: 'combat', status: 'draft', adversaries: [{ name: 'Old Knight', tl: 5 }] };
        getState().encounters.push(e);
        await openTracker('old');
        return e.trackerSession.combatants.map(c => c.resilienceMax);
    });
    assert.deepEqual(old, [8]);
    assert.equal(await bank(), 5);
    assert.deepEqual(errors, []);
    console.log('fight scaling check passed');
} finally { await browser.close(); }
