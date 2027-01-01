// The six cards of a Crown Spread, dealt from a region's own deck, and what kind of scene each one is.
import { rnd } from './rules.mjs';

export const SUITS = ['heart', 'spade', 'club', 'diamond'], RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const MARK = { heart: '♥', spade: '♠', club: '♣', diamond: '♦' };
export const PLACES = ['Root', 'Crest', 'Crown', 'Left Hand', 'Right Hand', 'Twist'];

/**
 * What each Club comes down to, 2 to Ace: f a fight, h a hearing, x a crossing or a chase, r a rite, q a question.
 * It's one reading of each card. A table can read it another way, and `--ending` tries one.
 * `file` is the module that names the region's cards.
 */
export const REGIONS = {
  acasia: { clubs: 'xhfhxfrqfhhxr' }, aelaerem: { clubs: 'xqrrxqxqxqhhf' }, aeler: { clubs: 'xxxqhxhhfxhhx' }, aelinnel: { clubs: 'xhxxrhrqrxhfx' },
  ashaan: { clubs: 'xhfrhhxfrrhfr' }, ayokha: { clubs: 'xqrqqqhhqrxrr' }, 'black-banners': { file: 'banners', clubs: 'hqxhfqfhxfhhf' }, 'brass-coast': { file: 'brass', clubs: 'xfrfhfxxfqhhx' }, 'crimson-valley': { file: 'crimson', clubs: 'xhxhfrqqhxhxr' },
  dhahara: { clubs: 'xhffqxrfhqhhf' }, dungeons: { file: 'delve', clubs: 'xxxqfxrxfxqxf' }, ecktoria: { clubs: 'rhhrhrqqfhqhr' }, fhara: { clubs: 'xhhqxhxxhrxqr' },
  himadri: { clubs: 'xxrxrxhrfhxfx' }, 'inland-sea': { file: 'inland', clubs: 'xfxrqrxqqqhxx' }, kahfagia: { clubs: 'xxxxhhfhrqhxx' }, kuvani: { clubs: 'qxxhxrqqhrrfr' },
  'lethai-al': { file: 'crossroads', clubs: 'ffxrxrrxffqfx' }, 'lethai-ar': { file: 'cord', clubs: 'xqrqrqhhhrqxh' }, 'lethai-thora': { file: 'copies', clubs: 'qqhxhqrqhrxhr' }, linn: { clubs: 'xxxfqhhxxfhfx' },
  'midh-akhaz': { file: 'midh', clubs: 'hfxqxqhhxhhfr' }, mistlands: { clubs: 'xqrrfrxfxhhfx' }, ngomebe: { clubs: 'qqxhqqxhhrxfr' }, nihori: { clubs: 'xffrqhrxfxqff' },
  oshiira: { clubs: 'xxfhqxqhhhhhq' }, pereshi: { clubs: 'hrhhrqrqrqxrf' }, sekogo: { clubs: 'rhhxrqhhhxfxr' }, sidhi: { clubs: 'qhfqhqhqfrrhx' },
  sihai: { clubs: 'qxrhhqhxrhxqh' }, silkstrand: { clubs: 'xhxqffhqhfhrr' }, taharka: { clubs: 'xqhfqxxhqrhhr' }, theona: { clubs: 'xxrqfrrrxhhxx' },
  thepyrgos: { clubs: 'xfxxqhhxxxhfr' }, tulkani: { clubs: 'hhqhxhqhhrhhr' }, ubral: { clubs: 'xfxhhxhxqhhfx' }, valewood: { clubs: 'xxrrrxrhqfhfr' },
  vhasia: { clubs: 'fhhxqhfhqfhfx' }, vilikari: { clubs: 'hhfhhhqrffhfx' }, viterra: { clubs: 'xhqhhhxfhxhff' }, 'ways-between': { file: 'stove', clubs: 'rqxqhxxxhqqxr' },
  wilds: { file: 'leave', clubs: 'xxfxhfxhxxrfx' }, yatsuno: { file: 'rota', clubs: 'qxhqqhrqqhqqr' }, ykrul: { clubs: 'xxqhhfxhxfhfr' }, zakov: { clubs: 'xfrxxhxhfhhfx' },
};
export const KIND = { f: 'fight', h: 'hearing', x: 'crossing', r: 'rite', q: 'question' };

/** A region's cards by name, with each Club's kind. */
export async function region(id) {
  const key = String(id).toLowerCase().replace(/[\s_']+/g, '-').replace(/^the-/, '');
  const known = REGIONS[key] ? key : Object.keys(REGIONS).find(k => REGIONS[k].file === key);
  if (!known) throw new Error(`No region "${id}". Known: ${Object.keys(REGIONS).join(', ')}.`);
  const { NAMES } = await import(`./${REGIONS[known].file || known}.mjs`);
  return { id: known, names: NAMES, clubs: [...REGIONS[known].clubs].map(c => KIND[c]) };
}

/** '10D' or 'AS' -> a card. */
export function card(text) {
  const m = /^(10|[2-9JQKA])([HSCD])$/.exec(String(text).trim().toUpperCase());
  if (!m) throw new Error(`"${text}" isn't a card. Write them as 7H, AS, 10D.`);
  return { suit: { H: 'heart', S: 'spade', C: 'club', D: 'diamond' }[m[2]], rank: RANKS.indexOf(m[1]) };
}

/** The first card of each suit, then the next two in order. `out` are cards already on the table. */
export function deal(out = []) {
  const deck = SUITS.flatMap(suit => RANKS.map((_, rank) => ({ suit, rank }))).filter(c => !out.some(x => x.suit === c.suit && x.rank === c.rank));
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const first = {};
  let i = 0;
  for (; Object.keys(first).length < 4; i++) first[deck[i].suit] ??= deck[i];
  return [first.heart, first.spade, first.club, first.diamond, deck[i], deck[i + 1]];
}

/** Six cards in order, Root to Twist, checked against the spread's own rules. */
export function fixed(cards) {
  if (cards.length !== 6) throw new Error(`A Crown Spread is six cards, ${PLACES.join(', ')}. That's ${cards.length}.`);
  const out = cards.map(card);
  ['heart', 'spade', 'club', 'diamond'].forEach((s, i) => { if (out[i].suit !== s) throw new Error(`The ${PLACES[i]} is a ${s}, and ${cards[i]} isn't.`); });
  if (new Set(out.map(c => c.suit + c.rank)).size < 6) throw new Error('The same card is there twice.');
  return out;
}

/** What a card's own scene is. A person is somebody to win over, a place is somewhere to get to, a lever is something to find. */
/** A card that came from an earlier campaign brings its own name and kind with it. */
export const pack = (c, land) => ({ ...c, name: nameOf(c, land), kind: kindOf(c, land) });
export const kindOf = (c, land) => c.kind || ({ heart: 'hearing', spade: 'crossing', diamond: 'question' }[c.suit] || land.clubs[c.rank]);
export const nameOf = (c, land) => c.name || land.names[c.suit][c.rank];
export const label = (c, land) => `${RANKS[c.rank]}${MARK[c.suit]} ${nameOf(c, land)}`;
/** Ace to 3, 4 to 6, 7 to 10, Jack to King. Ace is low when it sizes a challenge. */
export const band = c => (c.rank === 12 || c.rank <= 1 ? 0 : c.rank <= 4 ? 1 : c.rank <= 8 ? 2 : 3);
