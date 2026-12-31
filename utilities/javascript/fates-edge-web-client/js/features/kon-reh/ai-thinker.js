import { serializeGameState, solveTurn } from './engine.js';

/**
 * Asks ai-worker.js for the computer's move. One question at a time: a new one
 * drops the old. After cancel() the old promise never settles, so a finished or
 * abandoned game can't receive a late move. Falls back to thinking on the page
 * if the browser can't start the worker.
 */
export function createThinker(makeWorker = () => new Worker(new URL('./ai-worker.js', import.meta.url), { type: 'module' })) {
  let worker = null, pending = null, lastId = 0, onPage = typeof Worker === 'undefined';

  const giveUpOnWorker = () => {
    onPage = true;
    worker?.terminate();
    worker = null;
    const p = pending;
    pending = null;
    p?.resolve(solveTurn(p.task, p.state));
  };

  function start() {
    if (worker || onPage) return;
    try {
      worker = makeWorker();
      worker.onmessage = ({ data }) => {
        if (data.id !== pending?.id) return;
        const { resolve } = pending;
        pending = null;
        resolve(data.answer);
      };
      worker.onerror = event => { event.preventDefault?.(); giveUpOnWorker(); };
    } catch { onPage = true; }
  }

  function cancel() {
    if (!pending) return;
    pending = null;
    worker?.terminate(); // the only way to stop a search that has begun
    worker = null;
  }

  function think(task, game) {
    cancel();
    const state = serializeGameState(game);
    start();
    if (onPage) return Promise.resolve(solveTurn(task, state));
    return new Promise(resolve => {
      pending = { id: ++lastId, resolve, task, state };
      worker.postMessage({ id: lastId, task, state });
    });
  }

  /** For closing the game: also lets go of an idle worker. */
  return { think, cancel, stop() { cancel(); worker?.terminate(); worker = null; } };
}
