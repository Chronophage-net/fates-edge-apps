// The computer's turn, off the page's own thread: a deep search can take
// seconds, and on the main thread that froze scrolling and every button.
import { solveTurn } from './engine.js';

self.onmessage = ({ data: { id, task, state } }) => {
  self.postMessage({ id, answer: solveTurn(task, state) });
};
