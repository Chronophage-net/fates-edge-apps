// The shared bestiary, the SRD fallback, the NPC wizard's rules, the
// encounter builder, and the Deck of Consequences' Hearts → NPC prefill.
import { describe, it, assert, assertEqual, assertTrue, assertFalse, assertDeepEqual } from '../runner.js';
import { mergeBestiary, srdCreatures, usingSrdFallback, adventureCreatures, packCreatures, customCreatures, saveCustomCreature, deleteCustomCreature, findByKey } from '../../js/features/encounters/bestiary-registry.js';
import { SRD_BESTIARY } from '../../js/features/encounters/srd-bestiary.js';
import {
    validateCreature, moveLabel, creatureFromDraft, draftFromCreature, bandDefaults, resilienceLabel,
    tlForCardRank, npcDraftFromHeartsCard, TL_BANDS, rosterToAdversaries, rosterReading, adversaryFromCreature,
} from '../../js/features/encounters/npc-rules.js';
import { addToRoster, changeCount, emptyBuilder, renderBuilderList, renderRoster, bestiarySourceLine } from '../../js/features/encounters/builder.js';
import { adversaryTrack } from '../../js/features/encounters/resolution.js';
import { npcDraftForCard } from '../../js/features/decks/index.js';
import { getState } from '../../js/core/state.js';

const published = [{ id: 'watcher', name: 'Watcher', tl: 4, sb_spends: [] }];

describe('Shared bestiary: which sources load', () => {
    it('serves the SRD templates when nothing else is loaded', () => {
        const merged = mergeBestiary({});
        assertEqual(merged.length, SRD_BESTIARY.length);
        assertTrue(usingSrdFallback(merged));
    });
    it('drops the SRD as soon as a published library, an adventure or a pack adds a creature', () => {
        assertDeepEqual(mergeBestiary({ published }).map(e => e.name), ['Watcher']);
        const adventure = adventureCreatures({ adventures: [{ id: 'a1', title: 'Lantern', bestiary: [{ id: 'duskwight', name: 'Duskwight', tl: 2 }] }] });
        assertDeepEqual(mergeBestiary({ adventure }).map(e => e.name), ['Duskwight']);
        assertEqual(adventure[0].source.label, 'Lantern');
        const previous = localStorage.getItem('fates-edge-packs');
        localStorage.setItem('fates-edge-packs', JSON.stringify([{ id: 'p', name: 'Horror', active: true, data: { bestiary: [{ name: 'Hollow Man', tl: 3 }] } }, { id: 'off', active: false, data: { bestiary: [{ name: 'Gone', tl: 1 }] } }]));
        try {
            const pack = packCreatures();
            assertDeepEqual(pack.map(e => e.name), ['Hollow Man']);
            assertFalse(usingSrdFallback(mergeBestiary({ pack })));
        } finally {
            if (previous === null) localStorage.removeItem('fates-edge-packs'); else localStorage.setItem('fates-edge-packs', previous);
        }
    });
    it('keeps the GM’s creatures beside the SRD, and lets them override a name', () => {
        const custom = customCreatures({ bestiary: [{ id: 'mine', name: 'Lurker', tl: 3 }, { id: 'my-guard', name: 'Guard', tl: 4 }] });
        const merged = mergeBestiary({ custom });
        assertEqual(merged.length, SRD_BESTIARY.length + 1);
        assertTrue(usingSrdFallback(merged));
        const guard = merged.find(e => e.name === 'Guard');
        assertEqual(guard.source.kind, 'custom');
        assertEqual(guard.tl, 4);
        assertEqual(findByKey(merged, 'custom:mine').name, 'Lurker');
        // Over a published library, custom still wins and the SRD stays out.
        const over = mergeBestiary({ published: [{ name: 'Guard', tl: 3 }], custom });
        assertDeepEqual(over.map(e => `${e.name}:${e.source.kind}`), ['Guard:custom', 'Lurker:custom']);
    });
    it('saves and deletes GM creatures in campaign state', () => {
        const state = getState(), previous = state.bestiary;
        state.bestiary = [];
        try {
            saveCustomCreature({ id: 'x', name: 'X', tl: 2, source: { kind: 'custom' }, key: 'custom:x' });
            saveCustomCreature({ id: 'x', name: 'X2', tl: 3 });
            assertEqual(state.bestiary.length, 1);
            assertEqual(state.bestiary[0].name, 'X2');
            assertFalse('key' in state.bestiary[0]);
            assertTrue(deleteCustomCreature('x'));
            assertFalse(deleteCustomCreature('x'));
        } finally { state.bestiary = previous; }
    });
});

describe('SRD bestiary', () => {
    it('every template obeys the rules it comes from', () => {
        for (const entry of SRD_BESTIARY) {
            const { errors } = validateCreature(draftFromCreature(entry));
            assertDeepEqual(errors, [], `${entry.name}: ${errors.join(' ')}`);
            assertEqual(entry.resilience, resilienceLabel(entry.tl), `${entry.name} Resilience follows TL`);
            assertTrue(Array.isArray(entry.sb_spends));
        }
    });
    it('builds tracker tracks from the printed numbers', () => {
        const vessk = srdCreatures().find(e => e.name.startsWith('Vessk'));
        const track = adversaryTrack(vessk);
        assertEqual(track.resilienceMax, 8);
        assertEqual(track.phases, 2);
        assertTrue(vessk.specials.some(s => s.name === 'Parley'));
        assertEqual(track.armorStep, 2);
        assertEqual(track.fatigueMax, 4);
        assertEqual(track.dealsHarm, 4);
        assertEqual(vessk.sb_spends.filter(m => m.signature).length, 1);
    });
    it('gives every fighting template a priced move list', () => {
        for (const e of srdCreatures().filter(c => c.tl)) assertTrue(e.sb_spends.length > 0, `${e.name} has no SB moves`);
    });
    it('gives the beasts their SRD moves', () => {
        const bear = srdCreatures().find(e => e.name === 'Dire Bear');
        assertEqual(adversaryTrack(bear).resilienceMax, 8);
        assertDeepEqual(bear.sb_spends.map(m => [m.name.replace(/^\[\w+\] /, ''), m.cost]), [['Claw', 1], ['Rearing Charge', 2], ['Terrifying Roar', 2], ['Maul', 3], ['Rake It Loose', 0], ['Carry One Off', 3]]);
        const wolf = srdCreatures().find(e => e.name === 'Wolf');
        assertTrue(wolf.specials[0].text.length > 0);
        assertTrue(wolf.sb_spends.some(m => /Drag Down/.test(m.name)));
    });
    it('gives every template a Follow-through or a common move, and one Signature', () => {
        for (const e of srdCreatures().filter(c => c.tl)) {
            assertTrue(e.sb_spends.some(m => m.follow_through || /Shove|Disarm/.test(m.name)), `${e.name} has nothing to follow through with`);
            const big = e.sb_spends.filter(m => m.signature);
            assertEqual(big.length, 1, `${e.name} has one Signature`);
            assertTrue(e.tl < 5 ? big[0].cost === 3 : big[0].cost >= 4, `${e.name} Signature price`);
            assertDeepEqual(validateCreature(draftFromCreature(e)).warnings.filter(w => /Signature|moves is a lot/.test(w)), [], e.name);
        }
    });
    it('keeps a Follow-through free through the wizard and on its button', () => {
        const wolf = srdCreatures().find(e => e.name === 'Wolf');
        const again = creatureFromDraft(draftFromCreature(wolf), { now: 1, id: 'w' });
        const drag = again.sb_spends.find(m => m.name === 'Drag Down');
        assertEqual(drag.cost, 0);
        assertTrue(drag.follow_through);
        assertEqual(moveLabel(drag), 'Free');
    });
});

describe('NPC rules', () => {
    const base = { name: 'Toll-keeper', tl: 3, harm: 2, fatigue: 2, armor: 1, sb_spends: [{ cost: 1, name: 'Raise the toll' }, { cost: 2, name: 'Call the watch' }] };
    it('accepts a stat block that keeps to the band', () => {
        assertDeepEqual(validateCreature(base), { errors: [], warnings: [], nameMissing: false });
    });
    it('flags a missing name first, so the wizard can hold it back mid-step', () => {
        const result = validateCreature({ ...base, name: '  ' });
        assertTrue(result.nameMissing);
        assertTrue(/name/.test(result.errors[0]));
    });
    it('enforces Signature moves, puzzles and Armor Steps', () => {
        assertTrue(validateCreature({ ...base, sb_spends: [{ cost: 4, name: 'Big' }] }).errors.some(e => /TL 5/.test(e)));
        assertTrue(validateCreature({ ...base, tl: 6, sb_spends: [{ cost: 4, name: 'A' }, { cost: 5, name: 'B' }] }).errors.some(e => /one Signature/.test(e)));
        assertTrue(validateCreature({ ...base, puzzle: true }).errors.some(e => /Resolution/.test(e)));
        assertTrue(validateCreature({ ...base, tl: 10, harm: 8 }).errors.some(e => /TL 10/.test(e)));
        assertTrue(validateCreature({ ...base, armor: 4 }).warnings.some(e => /Tier III/.test(e)));
        assertTrue(validateCreature({ ...base, armor: 6 }).errors.length > 0);
        assertTrue(validateCreature({ ...base, harm: 5 }).warnings.some(e => /outside the TL 3 band/.test(e)));
    });
    it('writes the canonical record: Resilience from TL, or a Resolution for a puzzle', () => {
        const fight = creatureFromDraft({ ...base, sb_spends: [{ cost: 1, tag: 'tactics', name: 'Flank' }] }, { now: 1, id: 'k' });
        assertEqual(fight.resilience, '3 (standard)');
        assertFalse('resolution' in fight);
        assertEqual(fight.sb_spends[0].name, '[TACTICS] Flank');
        const puzzle = creatureFromDraft({ ...base, tl: 2, puzzle: true, resolution: 'Pay the toll.' }, { now: 1, id: 'p' });
        assertFalse('resilience' in puzzle);
        assertEqual(adversaryTrack(puzzle).puzzle, true);
        const spirit = creatureFromDraft({ ...base, category: 'spirit', tl: 5 }, { now: 1 });
        assertTrue(spirit.leash.includes('Cap 3'));
    });
    it('round-trips a record through the wizard draft', () => {
        const record = creatureFromDraft({ ...base, sb_spends: [{ cost: 2, tag: 'SOCIAL', name: 'Shame them', effect: 'x' }] }, { now: 5, id: 'r' });
        const again = creatureFromDraft(draftFromCreature(record), { now: 5, id: 'r' });
        assertDeepEqual(again, record);
    });
    it('puts TL 4 in the advanced band, with pools of TL + 1', () => {
        assertEqual(resilienceLabel(3), '3 (standard)');
        assertEqual(resilienceLabel(4), '8 (advanced)');
        for (let tl = 1; tl <= 10; tl++) assertDeepEqual(TL_BANDS[tl].pool, [tl + 1, tl + 1]);
    });
    it('follows the band defaults', () => {
        assertDeepEqual(bandDefaults(5), { harm: 3, fatigue: 3, armor: 0, puzzle: false });
        assertTrue(bandDefaults(10).puzzle);
    });
});

describe('Hearts → NPC', () => {
    const card = { rank: 'Q', title: 'Roadside Prior', subtitle: '[FAITH] [RELIC]', description: 'Three lay brothers guarding a relic.', flavor: 'The relic is a finger bone.', what_they_ask: 'A shared meal.', what_they_carry: 'A finger bone.', gm_note: 'The saint was a missionary.' };
    it('reads rank as weight and keeps every field editable', () => {
        assertEqual(tlForCardRank('2'), 1);
        assertEqual(tlForCardRank('K'), 6);
        assertEqual(tlForCardRank('A'), 7);
        const draft = npcDraftFromHeartsCard(card, { region: 'Acasia' });
        assertEqual(draft.name, 'Roadside Prior');
        assertEqual(draft.tl, 6);
        assertEqual(draft.harm, bandDefaults(6).harm);
        assertDeepEqual(draft.tags, ['FAITH', 'RELIC']);
        assertEqual(draft.wants, 'A shared meal.');
        assertEqual(draft.secret, 'The saint was a missionary.');
        assertEqual(draft.origin.card, 'Queen of Hearts');
        assertEqual(draft.locations, 'Acasia');
    });
    it('the deck offers it only for Hearts, from the region record or its meaning text', () => {
        const data = { name: 'Acasia', hearts: { 5: 'Hedge Witch: Sells cures. <em>Never twice.</em> [Asks: a name]' }, heartsCards: { Q: card } };
        assertEqual(npcDraftForCard({ suit: 'hearts', rank: 'Q' }, data, 'Acasia').name, 'Roadside Prior');
        const legacy = npcDraftForCard({ suit: 'hearts', rank: '5' }, data, 'Acasia');
        assertEqual(legacy.name, 'Hedge Witch');
        assertEqual(legacy.summary, 'Sells cures. Never twice.');
        assertEqual(npcDraftForCard({ suit: 'clubs', rank: 'Q' }, data), null);
        assertEqual(npcDraftForCard({ suit: 'joker', rank: 'Red', isJoker: true }, data), null);
    });
    it('stores each Hearts record when a region deck loads', async () => {
        const { readFileSync } = await import('node:fs');
        const source = readFileSync(new URL('../../js/features/decks/index.js', import.meta.url), 'utf8');
        assert(source.includes("if (suit === 'hearts') transformed.heartsCards[rankKey]"));
        assert(source.includes('renderNpcOffers(cards)'));
    });
});

describe('Encounter builder', () => {
    const entries = mergeBestiary({});
    const lookup = key => findByKey(entries, key);
    const bandit = entries.find(e => e.name === 'Bandit');
    const knight = entries.find(e => e.name === 'Knight');
    it('counts, numbers duplicates and carries the stat block', () => {
        const builder = emptyBuilder();
        addToRoster(builder, bandit.key); addToRoster(builder, bandit.key); addToRoster(builder, knight.key);
        changeCount(builder, knight.key, -1);
        assertDeepEqual(builder.roster, [{ key: bandit.key, count: 2 }]);
        addToRoster(builder, knight.key);
        const adversaries = rosterToAdversaries(builder.roster, lookup);
        assertDeepEqual(adversaries.map(a => a.name), ['Bandit 1', 'Bandit 2', 'Knight']);
        assertEqual(adversaries[2].armor, 3);
        assertFalse('source' in adversaries[0]);
        assertTrue(adversaries[0].specials.length > 0);
    });
    it('reads the roster in the rules’ terms', () => {
        const reading = rosterReading([bandit, bandit, knight], { partySize: 4 });
        assertEqual(reading.count, 3);
        assertEqual(reading.top, 5);
        assertEqual(reading.resilience, 3 + 3 + 8);
        const boss = { name: 'Wyrm', tl: 8, harm: 5, sb_spends: [{ cost: 5, signature: true, name: 'Hoarfrost' }] };
        const puzzle = { name: 'Avatar', tl: 10, resolution: 'Bargain.' };
        const hard = rosterReading([boss, puzzle]);
        assertEqual(hard.resilience, 24);
        assertEqual(hard.puzzles, 1);
        assertTrue(hard.notes.some(n => /one offensive activation/.test(n)));
        assertTrue(hard.notes.some(n => /Signature moves in play: Wyrm/.test(n)));
    });
    it('renders sources, escapes names and flags creatures that are no longer loaded', () => {
        const hostile = [{ ...bandit, name: '<img src=x>', key: 'custom:<x>', source: { kind: 'custom', label: 'Your creatures' } }];
        const html = renderBuilderList(hostile, emptyBuilder());
        assertFalse(html.includes('<img src=x>'));
        assertTrue(html.includes('Your creatures'));
        assertTrue(renderRoster({ roster: [{ key: 'adventure:gone:x', count: 1 }] }, () => null).includes('Missing creature'));
        assertTrue(bestiarySourceLine(entries).includes('SRD templates stand in'));
    });
    it('adversaryFromCreature strips bookkeeping but keeps a pointer home', () => {
        const a = adversaryFromCreature(knight);
        assertEqual(a.bestiaryId, knight.id);
        assertFalse('key' in a);
    });
});
