import { describe, it, assert, assertEqual, assertDeepEqual } from '../runner.js';
import { readFileSync } from 'node:fs';
import { KonrehEngine, serializeGameState, solveTurn } from '../../js/features/kon-reh/engine.js';
import { createThinker } from '../../js/features/kon-reh/ai-thinker.js';

const task = { kind: 'move', player: 1, schoolId: 'ykrul', depth: 1 };
const legal = (game, answer) => game.getValidMoves(answer.pieceId).some(m => m.x === answer.move.x && m.y === answer.move.y);
const withWorkers = async run => {
    const had = globalThis.Worker;
    globalThis.Worker = class {};
    try { await run(); } finally { if (had) globalThis.Worker = had; else delete globalThis.Worker; }
};

describe("Kon'reh computer player", () => {
    it('answers from plain data with a legal move, and leaves the game alone', () => {
        const game = new KonrehEngine();
        const state = JSON.parse(JSON.stringify(serializeGameState(game)));
        assert(legal(game, solveTurn(task, state)));
        assertDeepEqual(JSON.parse(JSON.stringify(serializeGameState(game))), state);
    });
    it('thinks in the worker, and a cancelled thought never arrives', () => withWorkers(async () => {
        const made = [];
        const thinker = createThinker(() => { const w = { posted: [], ended: false, postMessage(m) { this.posted.push(m); }, terminate() { this.ended = true; } }; made.push(w); return w; });
        const game = new KonrehEngine(), got = [];
        thinker.think(task, game).then(a => got.push(a));
        thinker.cancel();
        assert(made[0].ended);
        thinker.think(task, game).then(a => got.push(a));
        made[0].onmessage({ data: { id: 1, answer: 'late' } });
        made[1].onmessage({ data: { id: made[1].posted[0].id, answer: 'now' } });
        await Promise.resolve();
        assertDeepEqual(got, ['now']);
    }));
    it('thinks on the page if the worker cannot start or fails', () => withWorkers(async () => {
        const game = new KonrehEngine();
        assert(legal(game, await createThinker(() => { throw new Error('blocked'); }).think(task, game)));
        const w = { postMessage() {}, terminate() {} };
        const answer = createThinker(() => w).think(task, game);
        w.onerror({});
        assert(legal(game, await answer));
    }));
    it('keeps the board where it is: top-aligned, with fixed room for the text above', () => {
        const read = f => readFileSync(new URL(`../../js/features/kon-reh/${f}`, import.meta.url), 'utf8');
        for (const f of ['index.js', 'toll-and-veil.js']) assert(!/align-items: center; justify-content: center;\s+font-family/.test(read(f)), f);
        assert(/\.kr-status\{min-height/.test(read('workspace.css')));
        assertEqual(/\bchooseAi\w+\(/.test(read('index.js')), false);
    });
});
