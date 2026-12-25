// Scaling a Fight to the Party (SRD, Encounters).
import { readFileSync } from 'node:fs';
import { describe, it, assertEqual, assertTrue, assertFalse, assertDeepEqual } from '../runner.js';
import { fitFoes, fitFoe, fitSummary, fitsParty, openingStoryBeats, clampPlayers } from '../../js/features/encounters/fight-scaling.js';
import { SRD_BESTIARY } from '../../js/features/encounters/srd-bestiary.js';
import { rosterToAdversaries } from '../../js/features/encounters/npc-rules.js';
import { previewFoes } from '../../js/features/encounters/fit-view.js';
import { emptyBuilder, renderReading } from '../../js/features/encounters/builder.js';
import { renderScene } from '../../js/features/encounters/workspace.js';

const srd = id => SRD_BESTIARY.find(e => e.id === `srd-${id}`);
const cast = roster => rosterToAdversaries(Object.entries(roster).map(([key, count]) => ({ key, count })), srd);
const fight = roster => previewFoes(cast(roster));
const shape = foes => foes.map(f => `${f.name}:${f.resilienceMax}`);
const bear = { 'dire-bear': 1, wolf: 3 };

describe('Scaling a Fight to the Party', () => {
    it('matches the table in the SRD', () => {
        const html = readFileSync(new URL('../../data/docs/srd/running-the-game.html', import.meta.url), 'utf8');
        const table = html.slice(html.indexOf('id="scaling-a-fight"')).match(/<tbody>([\s\S]*?)<\/tbody>/)[1];
        const rows = [...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(r => [...r[1].matchAll(/<td>(.*?)<\/td>/g)].map(c => c[1]));
        assertEqual(rows.length, 5);
        for (const [players, pool, minors, beats] of rows) {
            const n = Number(players), fitted = fitFoes(fight({ 'dire-bear': 1, wolf: 5 }), n);
            assertEqual(fitted[0].resilienceMax, Number(pool));
            const change = minors === 'as written' ? 0 : Number(minors[0]) * (minors.endsWith('fewer') ? -1 : 1);
            assertEqual(fitted.length - 1, 5 + change);
            assertEqual(openingStoryBeats(n), Number(beats));
        }
    });
    it('fits the SRD example: three players, a Dire Bear and three Wolves', () => {
        assertDeepEqual(shape(fitFoes(fight(bear), 3)), ['Dire Bear:6', 'Wolf 1:3', 'Wolf 2:3']);
        assertDeepEqual(shape(fitFoes(fight(bear), 5)), ['Dire Bear:10', 'Wolf 1:3', 'Wolf 2:3', 'Wolf 3:3', 'Wolf 4:3']);
        assertDeepEqual(shape(fitFoes(fight(bear), 4)), shape(fight(bear)));
    });
    it('gives a boss its Resilience in each phase', () => {
        const [vessk] = fitFoes(fight({ 'vessk-the-drowned-captain': 1 }), 6);
        assertEqual(vessk.resilienceMax, 12); assertEqual(vessk.phases, 2);
    });
    it('always leaves a foe, and leaves puzzles and obstacles alone', () => {
        assertEqual(fitFoes(fight({ wolf: 1 }), 2).length, 1);
        const puzzle = { name: 'Echo', tl: 2, puzzle: true, resilienceMax: 0 }, wall = { name: 'Wall', tl: 5, type: 'obstacle', resilienceMax: 8 };
        assertDeepEqual(fitFoes([puzzle, wall], 6), [puzzle, wall]);
    });
    it('gives an extra foe its own copy and the next number', () => {
        let id = 0;
        const out = fitFoes([{ ...fight({ wolf: 1 })[0], id: 'a' }], 6, f => ({ ...f, id: `new${++id}` }));
        assertDeepEqual(out.map(f => [f.id, f.name]).sort(), [['a', 'Wolf'], ['new1', 'Wolf 2'], ['new2', 'Wolf 3']]);
    });
    it('scales an unusual printed value in proportion', () => {
        assertEqual(fitFoe({ name: 'X', tl: 5, resilienceMax: 12, maxHarm: 12 }, 3).maxHarm, 9);
    });
    it('changes only fights that ask for it', () => {
        assertFalse(fitsParty({ type: 'combat', partySize: 5 })); // saved before the rule
        assertTrue(fitsParty({ scaleToParty: true }));
        assertFalse(fitsParty({ type: 'heist', scaleToParty: true }));
        assertEqual(clampPlayers('0'), 4); assertEqual(clampPlayers(40), 12); assertEqual(clampPlayers('x'), 4);
    });
    it('reports only what changes', () => {
        const fit = fitSummary(fight(bear), 5);
        assertDeepEqual(fit.tough.map(t => [t.name, t.was, t.is]), [['Dire Bear', 8, 10]]);
        assertDeepEqual(fit.minor, [{ name: 'Wolf', was: 3, is: 4 }]);
        assertEqual(fit.openingBeats, 4);
        const four = fitSummary(fight(bear), 4);
        assertEqual(four.tough.length + four.minor.length, 0); assertEqual(four.openingBeats, 2);
    });
    it('previews the fitted fight in the builder, and as written with the switch off', () => {
        const builder = { ...emptyBuilder(), partySize: 5, roster: [{ key: 'dire-bear', count: 1 }, { key: 'wolf', count: 3 }] };
        const on = renderReading(builder, srd);
        assertTrue(on.includes('5 against a party of 5') && on.includes('22 in all') && on.includes('Dire Bear: 10 Resilience, not 8') && on.includes('Wolf: 4 in the fight, not 3') && on.includes('4 Story Beats'));
        const off = renderReading({ ...builder, scaleToParty: false }, srd);
        assertTrue(off.includes('4 against a party of 5') && off.includes('17 in all') && !off.includes('Fitted for'));
        assertFalse(renderReading({ ...builder, type: 'heist' }, srd).includes('Fitted for'));
    });
    it('offers the switch on a draft fight, to the GM, until it is running', () => {
        const draft = { id: 'x', title: 'Bear', type: 'combat', status: 'draft', partySize: 3, scaleToParty: true, adversaries: cast(bear) };
        assertTrue(renderScene(draft, true).includes('id="scene-fit"') && renderScene(draft, true).includes('Dire Bear: 6 Resilience, not 8'));
        assertFalse(renderScene(draft, false).includes('id="scene-fit"'));
        assertFalse(renderScene({ ...draft, status: 'resolved' }, true).includes('id="scene-fit"'));
        assertFalse(renderScene({ ...draft, type: 'heist' }, true).includes('id="scene-fit"'));
    });
});
