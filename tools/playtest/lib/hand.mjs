// One Hand, One Adventure (the Worldbook's Cartomancer's Compass): the highest card says what
// kind of story it is, and how it ends. Our own calls: every ending but a hearing is one roll at
// DV 4, and a Person's ending belongs to someone who isn't the party's talker.
import { pick } from './rules.mjs';

export const KINDS = { spade: 'Place', heart: 'Person', club: 'Event', diamond: 'Idea' };
export const kindOf = hand => { const top = Math.max(...Object.values(hand)); return pick(Object.keys(hand).filter(s => hand[s] === top)); };

export function ending(kind, { test, best, hearing }) {
  if (kind === 'club') return hearing();
  if (kind === 'spade') return test('body', 'athletics', 4) !== 'miss';
  if (kind === 'diamond') return test('wits', 'lore', 4) !== 'miss';
  return test('presence', 'insight', 4, best('presence', 'insight', best('presence', 'sway'))) !== 'miss';
}
