import { readFileSync } from 'node:fs';
import { describe, it, assertEqual, assertTrue, assertDeepEqual } from '../runner.js';
import { parseBestiary, normalizeBestiaryRecord } from '../../js/features/encounters/bestiary-schema.js';

describe('Published bestiary parsing', () => {
    it('keeps bare arrays and wrapped legacy records readable without losing moves', () => {
        const move = { cost: 0, name: 'Watch', effect: 'Remain still.' };
        const entries = parseBestiary([{ Watcher: { 'Threat Level': 'IV', sb_spends: [move], summary: 'Waiting.' } }]);
        assertEqual(entries[0].tl, 4);
        assertDeepEqual(entries[0].sb_spends, [move]);
        assertEqual(entries[0].description, 'Waiting.');
    });
    it('keeps spirit taxonomy distinct from Threat Level', () => {
        assertEqual(normalizeBestiaryRecord({ name: 'Echo', class: 'I', tl: 3 }).tl, 3);
        assertEqual(normalizeBestiaryRecord({ name: 'Echo', class: 'II', tier: 'IV' }).tl, null);
    });
    it('handles explicit rating aliases and rejects invalid ratings and metadata', () => {
        for (const key of ['tl', 'threatLevel', 'threat_level', 'Threat Level']) {
            assertEqual(normalizeBestiaryRecord({ name: 'Giant', [key]: 'TL 7' }).tl, 7);
        }
        assertDeepEqual(parseBestiary({ _license: 'notice' }), []);
        assertDeepEqual(parseBestiary([null, 'invalid', { tl: 3 }]), []);
        assertEqual(normalizeBestiaryRecord({ name: 'Unknown', tl: 'garbage' }).tl, null);
    });
});

describe('Bestiary loader integration', () => {
    it('uses the published envelope on the first fetch and really reloads on Refresh', async () => {
        const { loadBestiaryData } = await import('../../js/features/encounters/bestiary.js');
        const { BESTIARY_CACHE_KEY } = await import('../../js/features/encounters/bestiary-schema.js');
        const { getState } = await import('../../js/core/state.js');
        // A published library, as the Docs site build lays it over data/.
        const payload = { schemaVersion: 2, data: [{ id: 'watcher', name: 'Watcher', tl: 4, sb_spends: [] }, { id: 'echo', name: 'Echo', tl: 1, resolution: 'Witness it.', sb_spends: [] }] };
        const previousFetch = globalThis.fetch;
        const previousCache = sessionStorage.getItem(BESTIARY_CACHE_KEY);
        const state = getState(), saved = { adventures: state.adventures, bestiary: state.bestiary };
        state.adventures = []; state.bestiary = [];
        let calls = 0;
        globalThis.fetch = async () => { calls++; return { ok: true, json: async () => payload }; };
        try {
            assertEqual((await loadBestiaryData({ refresh: true })).length, payload.data.length);
            assertEqual(calls, 1);
            assertEqual((await loadBestiaryData()).length, payload.data.length);
            assertEqual(calls, 1);
            assertEqual((await loadBestiaryData({ refresh: true })).length, payload.data.length);
            assertEqual(calls, 2);
        } finally {
            globalThis.fetch = previousFetch;
            Object.assign(state, saved);
            if (previousCache === null) sessionStorage.removeItem(BESTIARY_CACHE_KEY);
            else sessionStorage.setItem(BESTIARY_CACHE_KEY, previousCache);
        }
    });
    it('serves the SRD templates when the shipped catalog is empty and nothing else is loaded', async () => {
        const { loadBestiaryData } = await import('../../js/features/encounters/bestiary.js');
        const { BESTIARY_CACHE_KEY } = await import('../../js/features/encounters/bestiary-schema.js');
        const { SRD_BESTIARY } = await import('../../js/features/encounters/srd-bestiary.js');
        const { getState } = await import('../../js/core/state.js');
        const payload = JSON.parse(readFileSync(new URL('../../data/bestiary.json', import.meta.url), 'utf8'));
        if (parseBestiary(payload).length) return; // a Docs-backed checkout carries the full library
        const previousFetch = globalThis.fetch;
        const previousCache = sessionStorage.getItem(BESTIARY_CACHE_KEY);
        const state = getState(), saved = { adventures: state.adventures, bestiary: state.bestiary };
        state.adventures = []; state.bestiary = [];
        globalThis.fetch = async () => ({ ok: true, json: async () => payload });
        try {
            const entries = await loadBestiaryData({ refresh: true });
            assertEqual(entries.length, SRD_BESTIARY.length);
            assertTrue(entries.every(e => e.source.kind === 'srd'));
        } finally {
            globalThis.fetch = previousFetch;
            Object.assign(state, saved);
            if (previousCache === null) sessionStorage.removeItem(BESTIARY_CACHE_KEY);
            else sessionStorage.setItem(BESTIARY_CACHE_KEY, previousCache);
        }
    });
});
