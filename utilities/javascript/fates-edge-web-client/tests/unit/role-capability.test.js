import { describe, it, assertEqual, assertDeepEqual } from '../runner.js';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canActAsGM, isGmLikeRole } from '../../js/core/feature-toggles.js';

// Features each kept a copy of "is this client the GM?". The copies drifted:
// the Dashboard's had no local-play case, so solo play read "Player view"
// and End Scene / New Session were refused. One check now: canActAsGM().

const __dirname = dirname(fileURLToPath(import.meta.url));
const FEATURES = join(__dirname, '..', '..', 'js', 'features');

// Places that ask about the role at a shared table only (already connected).
const CONNECTED_ONLY = new Set(['vtt/vtt-connected.js']);

const stripComments = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

function walk(dir, out = []) {
    for (const e of readdirSync(dir)) {
        const full = join(dir, e);
        if (statSync(full).isDirectory()) walk(full, out);
        else if (e.endsWith('.js')) out.push(full);
    }
    return out;
}

describe('GM capability check', () => {
    it('local play (not connected) may run the table, whatever role was last stored', () => {
        localStorage.setItem('fates-edge-my-role', 'player');
        assertEqual(canActAsGM(), true);
        assertEqual(canActAsGM('spectator'), true);
        assertEqual(isGmLikeRole('player'), false);
        assertEqual(isGmLikeRole('co-gm'), true);
    });

    it('features use canActAsGM rather than their own role test', () => {
        const offenders = walk(FEATURES)
            .map(f => relative(FEATURES, f).split('\\').join('/'))
            .filter(rel => !CONNECTED_ONLY.has(rel))
            .filter(rel => /\bisGmLikeRole\s*\(/.test(stripComments(readFileSync(join(FEATURES, rel), 'utf8'))));
        assertDeepEqual(offenders, []);
    });
});
