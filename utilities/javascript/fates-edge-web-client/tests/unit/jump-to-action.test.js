import { parsePregens } from '../../js/features/home/pregens.js';
import { describe, it, assert, assertEqual } from '../runner.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_CLIENT_ROOT = path.join(__dirname, '..', '..');

describe('Jump to the Action: welcome overlay wiring (source guard)', () => {
    const homeSrc = fs.readFileSync(path.join(WEB_CLIENT_ROOT, 'js', 'features', 'home', 'index.js'), 'utf8');

    it('the welcome overlay offers a "Jump to the Action" button', () => {
        assert(/Jump to the Action/.test(homeSrc));
        assert(/data-action="quick-start"/.test(homeSrc));
    });

    it('quickStart() fetches pre-gens.json from the path the data file actually lives at', () => {
        assert(/PREGENS_URL\s*=\s*'\/data\/pre-gens\.json'/.test(homeSrc));
        assert(/fetch\(PREGENS_URL\)/.test(homeSrc));
    });

    it('quickStart() singles out one featured character for the confirmation pane', () => {
        assert(/recommendedFor === 'Jump to the Action'/.test(homeSrc));
    });

    it('the post-launch confirmation pane links to the Essentials quickstart doc', () => {
        assert(/ESSENTIALS_DOC_URL\s*=\s*'\/data\/docs\/resources\/Fates_-_Edge_-_-Essentials\.html'/.test(homeSrc));
        assert(/href="\$\{ESSENTIALS_DOC_URL\}"/.test(homeSrc));
    });

    it('has a confirmation pane with an explicit "Enter the Game" continue action', () => {
        assert(/data-action="enter-game"/.test(homeSrc));
        assert(/Enter the Game/.test(homeSrc));
    });

    it('guards against double-firing quick-start (delegated container handler + the overlay\'s own direct listener both match [data-action="quick-start"])', () => {
        assert(/quickStartInFlight/.test(homeSrc), 'expected an in-flight guard flag');
        assert(/if \(quickStartInFlight\) return;/.test(homeSrc));
        // The delegated container-level handler must not unconditionally
        // re-run quick-start when the overlay (which handles its own click)
        // is present.
        assert(/if \(!document\.getElementById\('welcome-overlay'\)\)/.test(homeSrc));
    });

    it('quickStart() returns a result object instead of navigating directly, so the overlay can show its own confirmation step', () => {
        assert(/return \{ character: featuredCharacter, adventure \};/.test(homeSrc));
    });
});

describe('Starter pack compatibility', () => {
    it('accepts licensed envelopes and legacy arrays while returning normalized copies', () => {
        const character = { name: 'Traveler', skills: { lore: 1 }, talents: [] };
        const fromEnvelope = parsePregens({ _license: 'notice', data: [character] })[0];
        const fromArray = parsePregens([character])[0];
        assert(fromEnvelope !== character && fromArray !== character);
        assertEqual(fromEnvelope.body, 1);
        assertEqual(fromEnvelope.skills.lore, 1);
        assertEqual(Object.keys(fromEnvelope.skills).length, 12);
        assertEqual(character.body, undefined, 'normalization must not mutate the downloaded object');
    });
    it('rejects malformed packs so setup can show an actionable warning', () => {
        for (const payload of [null, {}, { data: [] }, { data: [null, { name: 'Incomplete' }] }]) {
            let rejected = false;
            try { parsePregens(payload); } catch { rejected = true; }
            assert(rejected, 'invalid pack must not silently succeed');
        }
    });
});

describe('Starter roster identity', () => {
    it('recognizes a renamed starter character by stable ID', async () => {
        const { findExistingPregen } = await import('../../js/features/home/pregens.js');
        const renamed = { id: 'pregen-kessa', name: 'My own Kessa' };
        assert(findExistingPregen([renamed], { id: 'pregen-kessa', name: 'Kessa' }) === renamed);
    });
    it('does not overwrite another character just because the names match', async () => {
        const { findExistingPregen } = await import('../../js/features/home/pregens.js');
        assert(!findExistingPregen([{ id: 'custom', name: 'Kessa' }], { id: 'pregen-kessa', name: 'Kessa' }));
        const legacy = { name: 'Kessa' };
        assert(findExistingPregen([legacy], { id: 'pregen-kessa', name: 'Kessa' }) === legacy);
    });
});
