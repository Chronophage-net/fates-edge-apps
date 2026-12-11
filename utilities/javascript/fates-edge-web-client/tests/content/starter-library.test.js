import { parsePregens } from '../../js/features/home/pregens.js';
import { describe, it, assert, assertEqual } from '../runner.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_CLIENT_ROOT = path.join(__dirname, '..', '..');

/**
 * Regression + wiring coverage for the "Jump to the Action" welcome-overlay
 * flow (js/features/home/index.js).
 *
 * Before this change, quickStart() fetched `/data/pre-gens.json` and tried
 * to load the `lantern_at_dusk` adventure, but data/pre-gens.json did not
 * exist anywhere in the repo -- the pre-gen step silently failed every
 * time (caught, non-fatal, logged a console.warn) and the welcome overlay
 * never actually handed the player a character. These tests pin down both
 * the data file's existence/shape and the source wiring of the new flow so
 * neither regresses silently again.
 */
describe('Jump to the Action: pre-gen data', () => {
    const pregensPath = path.join(WEB_CLIENT_ROOT, 'data', 'pre-gens.json');

    it('data/pre-gens.json exists and is valid JSON (regression: this file never existed before)', () => {
        assert(fs.existsSync(pregensPath), 'data/pre-gens.json should exist');
        const raw = fs.readFileSync(pregensPath, 'utf8');
        const parsed = parsePregens(JSON.parse(raw));
        assert(Array.isArray(parsed) && parsed.length > 0, 'pre-gens.json should be a non-empty array');
    });

    it('every pregen has the fields quickStart()/the character roster depend on', () => {
        const chars = parsePregens(JSON.parse(fs.readFileSync(pregensPath, 'utf8')));
        for (const c of chars) {
            assert(typeof c.id === 'string' && c.id.length > 0, `pregen missing id: ${JSON.stringify(c).slice(0, 80)}`);
            assert(typeof c.name === 'string' && c.name.length > 0, `pregen missing name: ${c.id}`);
            assert(c.skills && typeof c.skills === 'object', `pregen ${c.id} missing skills object`);
            assert(Array.isArray(c.talents), `pregen ${c.id} missing talents array`);
            assert(['I', 'II', 'III', 'IV', 'V'].includes(c.tier), `pregen ${c.id} has an invalid tier: ${c.tier}`);
        }
    });

    it('exactly one pregen is flagged as the "Jump to the Action" default character', () => {
        const chars = parsePregens(JSON.parse(fs.readFileSync(pregensPath, 'utf8')));
        const featured = chars.filter(c => c.recommendedFor === 'Jump to the Action');
        assert(featured.length === 1, `expected exactly 1 featured pregen, found ${featured.length}`);
    });

    it('the published starter adventure (lantern_at_dusk) that quickStart() loads actually exists', () => {
        const adventurePath = path.join(WEB_CLIENT_ROOT, 'data', 'adventures', 'lantern_at_dusk.json');
        assert(fs.existsSync(adventurePath), 'data/adventures/lantern_at_dusk.json should exist');
        const adventure = JSON.parse(fs.readFileSync(adventurePath, 'utf8'));
        assert(typeof adventure.title === 'string' && adventure.title.length > 0);
        assert(Array.isArray(adventure.acts) && adventure.acts.length > 0, 'starter adventure should have at least one act');
    });
});

import { bestPool } from '../../js/features/home/character-cards.js';
import { readFileSync } from 'node:fs';

const pregens = JSON.parse(readFileSync(new URL('../../data/pre-gens.json', import.meta.url), 'utf8'));
const SA = { melee: 'body', ranged: 'wits', athletics: 'body', stealth: 'wits', endurance: 'body', craft: 'wits', sway: 'presence', deception: 'presence', performance: 'presence', insight: 'wits', lore: 'wits', arcana: 'wits' };
const xp = c => ['body', 'wits', 'spirit', 'presence'].reduce((s, a) => { for (let i = 2; i <= c[a]; i++) s += i * 3; return s; }, 0)
    + Object.values(c.skills).reduce((s, r) => { for (let i = 1; i <= r; i++) s += i * 2; return s; }, 0)
    + c.talents.reduce((s, t) => s + (Number(t.cost) || 0), 0) + (c.followers || []).reduce((s, f) => s + f.cap * f.cap, 0);

describe('landing page: starter characters follow the Player’s Guide', () => {
    it('each spends exactly 32 + their two starting hooks, and rolls five dice at their best', () => {
        for (const c of pregens) {
            const hooks = [...(c.bonds || []), ...(c.complications || [])].filter(h => h.start).length;
            assertEqual(xp(c), 32 + Math.min(2, hooks) * 2, `${c.name} XP`);
            assertEqual(c.totalXp, xp(c), `${c.name} totalXp`);
            assertEqual(bestPool(c).dice, 5, `${c.name} best pool`);
            for (const [s, r] of Object.entries(c.skills)) assert(r <= c[SA[s]], `${c.name}: ${s} above its Attribute`);
            for (const e of c.equipment || []) assertEqual(e.cost, 0, `${c.name}: ${e.name} should be free kit`);
        }
    });
});

import { checkPath } from '../../js/features/spellcraft/path-requirements.js';
describe('Published starter paths', () => {
    it('the starter characters meet their own paths', () => {
        const pregens = JSON.parse(fs.readFileSync(new URL('../../data/pre-gens.json', import.meta.url)));
        for (const p of pregens) assert(checkPath(p, p.magicPath || 'none').ok, `${p.name} ${p.magicPath}`);
    });
});
