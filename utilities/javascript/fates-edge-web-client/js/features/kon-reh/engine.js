// ============================================================
//  KON'REH ENGINE — implementation of the official LaTeX rulebook
//  ("Corpus Canré Scholiatum" / Kon'reh Core Rules §1–9)
// ============================================================
//
// This route also hosts TOLL & VEIL, a second, unrelated mini-game
// (a 3-5 player trick-taking card game) — see the "ROUTER INTEGRATION"
// section near the bottom of this file for the landing panel that
// offers both, and ./toll-and-veil.js / ./toll-and-veil-connected.js /
// ./toll-veil-vtt-bridge.js for its implementation. It lives under
// this same #kon-reh route rather than a route of its own so players
// have one obvious place to look for "mini-games."
//
// Board: 8x8 grid, logical (x,y) both in [0,7].
//   Player 1 Home Apex = (0,0)   Player 2 Home Apex = (7,7)
//   Sanctums            = (0,7) and (7,0)
//   Central Four (Cross)= (3,3) (3,4) (4,3) (4,4)
//
// Movement (the defining mechanic of this ruleset): every piece has an
// ONWARD distance (exact — must travel the full distance, no shorter
// stop permitted) along the two lanes leading away from its own Home
// Apex, and a HOMEWARD distance (up to — may stop at any square from 1
// up to the max) along the two lanes leading back toward its own Home
// Apex. A move can never pass through an occupied square, and entering
// enemy Zone of Control (ZoC) — the four orthogonally-adjacent squares
// around every enemy piece — ends the move immediately, so an "exact"
// onward move that would be interrupted early by a blocker or ZoC
// simply has no legal destination in that lane at all.
//
// Red/Orange/Green capture by displacement (landing on the enemy
// square) on either lane. Blue's own onward/homeward slide can only
// land on EMPTY squares — Blue captures exclusively through its two
// per-life specials, Displacement and Hop.
//
// This file has ZERO DOM dependencies so it can be unit tested with
// plain Node, then reused verbatim inside the browser UI module.

export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export const ONWARD_DIST = { red: 2, orange: 3, green: 4, blue: 5 };
export const HOMEWARD_DIST = { red: 1, orange: 2, green: 3, blue: 4 };

export class KonrehEngine {
  constructor() { this.reset(); }

  reset() {
    this.board = Array(8).fill(null).map(() => Array(8).fill(null));
    this.pieces = [];
    this.turn = 1;
    this.winner = null;          // null | 1 | 2 | 'draw'
    this.winReason = null;       // human readable reason

    // --- Opening double-move (Player 2 only, once, at the very start) ---
    this.openingDoubleMoveDone = false; // becomes true forever once P2's opening double-move completes
    this.firstMoveDone = false;         // within the opening double-move: has move #1 happened?
    this.doubleMoveUsed = new Set();    // piece ids already used during the opening double-move

    this.reforgeCountdown = { 1: 0, 2: 0 };
    this.blueAlive = { 1: true, 2: true };
    this.greenCount = 0;
    this.moveHistory = [];
    this.pendingReforge = null;  // { player, options: [...] } while awaiting a UI choice

    this.setupDefaultBoard();
    this.startTurn();
  }

  // Official setup (Components & Setup): from each player's Home Apex
  // outward, four ranks of length 1-2-3-4:
  //   R1 (len 1): Blue on Home Apex
  //   R2 (len 2): 2 Oranges
  //   R3 (len 3): Red - Green - Red
  //   R4 (len 4): 4 Reds
  setupDefaultBoard() {
    // Player 1 — Home Apex (0,0), onward = +x / +y
    this.addPiece(1, 'blue', 0, 0);
    this.addPiece(1, 'orange', 1, 0);
    this.addPiece(1, 'orange', 0, 1);
    this.addPiece(1, 'red', 2, 0);
    this.addPiece(1, 'green', 1, 1);
    this.addPiece(1, 'red', 0, 2);
    this.addPiece(1, 'red', 3, 0);
    this.addPiece(1, 'red', 2, 1);
    this.addPiece(1, 'red', 1, 2);
    this.addPiece(1, 'red', 0, 3);

    // Player 2 — Home Apex (7,7), onward = -x / -y (mirrored)
    this.addPiece(2, 'blue', 7, 7);
    this.addPiece(2, 'orange', 6, 7);
    this.addPiece(2, 'orange', 7, 6);
    this.addPiece(2, 'red', 5, 7);
    this.addPiece(2, 'green', 6, 6);
    this.addPiece(2, 'red', 7, 5);
    this.addPiece(2, 'red', 4, 7);
    this.addPiece(2, 'red', 5, 6);
    this.addPiece(2, 'red', 6, 5);
    this.addPiece(2, 'red', 7, 4);
  }

  addPiece(player, type, x, y) {
    const p = {
      id: `p${this.pieces.length + 1}`,
      player, type, x, y, isAlive: true,
      crossStays: 0,
      crossExclusion: 0,
      crossExclusionJustSet: false, // internal: prevents the exclusion timer from being
                                     // decremented on the very turn it was set
      specialsUsed: [],             // e.g. ['S:D', 'S:H']
      rooted: false,
      mobilizationDelay: true,
      seedBanSanctum: null,         // e.g. '0,7' — set after a Reforge-to-Sanctum placement
    };
    this.pieces.push(p);
    this.board[y][x] = p.id;
    if (type === 'green') this.greenCount++;
    return p;
  }

  getPieceAt(x, y) {
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    const id = this.board[y][x];
    return id ? this.pieces.find(p => p.id === id) : null;
  }

  getBlue(player) {
    return this.pieces.find(p => p.type === 'blue' && p.player === player && p.isAlive);
  }

  // excludeId lets a walk ignore the ZoC contribution of one specific
  // piece — used so that a piece's own ZoC (projected onto the square
  // immediately before it) never blocks a straight-line slide from
  // reaching and capturing that very piece. Any OTHER piece's ZoC on
  // that same square still applies normally.
  isInEnemyZoc(x, y, player, excludeId) {
    for (const [dx, dy] of DIRS) {
      const p = this.getPieceAt(x + dx, y + dy);
      if (p && p.player !== player && p.isAlive && p.id !== excludeId) return true;
    }
    return false;
  }

  isCross(x, y) { return (x === 3 || x === 4) && (y === 3 || y === 4); }
  isSanctum(x, y) { return (x === 0 && y === 7) || (x === 7 && y === 0); }
  isHomeApex(x, y, player) {
    return (player === 1 && x === 0 && y === 0) ||
           (player === 2 && x === 7 && y === 7);
  }
  homeApexOf(player) { return player === 1 ? { x: 0, y: 0 } : { x: 7, y: 7 }; }
  enemyHomeApexOf(player) { return player === 1 ? { x: 7, y: 7 } : { x: 0, y: 0 }; }

  // The two Onward lanes (away from own Home Apex) and two Homeward
  // lanes (back toward own Home Apex) for a given player.
  lanesFor(player) {
    return player === 1
      ? { onward: [[1, 0], [0, 1]], homeward: [[-1, 0], [0, -1]] }
      : { onward: [[-1, 0], [0, -1]], homeward: [[1, 0], [0, 1]] };
  }

  // HOMEWARD ("up to") walk: a real slide with a genuine choice of how far
  // to travel, so ZoC behaves as normal — entering an enemy ZoC square
  // ends the move immediately (that square is still a legal landing spot,
  // it just can't be traveled past). Stops permanently on a friendly
  // blocker, the edge of the board, a capture (no passing through it), or
  // ZoC entry.
  walkHomeward(x, y, dx, dy, maxDist, player) {
    const results = [];
    for (let d = 1; d <= maxDist; d++) {
      const nx = x + dx * d, ny = y + dy * d;
      if (nx < 0 || nx > 7 || ny < 0 || ny > 7) break;
      const occ = this.getPieceAt(nx, ny);
      if (occ) {
        if (occ.player === player) break; // blocked by own piece — no passing through
        results.push({ x: nx, y: ny, dist: d, capture: true, targetId: occ.id, zoc: this.isInEnemyZoc(nx, ny, player) });
        break; // cannot pass through the captured square either
      }
      // An enemy occupying the very next square shouldn't have its own
      // ZoC (projected backward onto this empty square) block our
      // approach toward capturing it — see isInEnemyZoc's excludeId.
      // ZoC from any OTHER enemy on this square still ends the move.
      const aheadX = x + dx * (d + 1), aheadY = y + dy * (d + 1);
      const ahead = this.getPieceAt(aheadX, aheadY);
      const excludeId = (ahead && ahead.player !== player) ? ahead.id : null;
      const zoc = this.isInEnemyZoc(nx, ny, player, excludeId);
      results.push({ x: nx, y: ny, dist: d, capture: false, zoc });
      if (zoc) break; // entering ZoC ends the move immediately
    }
    return results;
  }

  // ONWARD ("exact") walk: there is only ever one legal distance, so there
  // is no notion of "choosing" to stop early. Only actual pieces (friendly
  // or enemy) block the path — "no passing through pieces" — for the
  // squares strictly before the required distance. ZoC does not force an
  // early stop here: since the penultimate square of ANY straight
  // approach is always orthogonally adjacent to (and so always inside the
  // ZoC of) whatever occupies the final square, treating ZoC as
  // path-blocking for exact-distance moves would make onward captures at
  // distance >= 2 impossible for every piece in the game — clearly not
  // the intent, since the rules explicitly describe onward captures.
  // ZoC still matters for whether Blue may chain a Special afterward
  // (tracked via the returned `zoc` flag on the result), just not for
  // whether the exact-distance square is reachable at all.
  // Returns the single landing point at exactDist if reachable, else null.
  walkOnwardExact(x, y, dx, dy, exactDist, player) {
    for (let d = 1; d < exactDist; d++) {
      const nx = x + dx * d, ny = y + dy * d;
      if (nx < 0 || nx > 7 || ny < 0 || ny > 7) return null;
      if (this.getPieceAt(nx, ny)) return null; // any piece — friend or foe — blocks passage
    }
    const fx = x + dx * exactDist, fy = y + dy * exactDist;
    if (fx < 0 || fx > 7 || fy < 0 || fy > 7) return null;
    const occ = this.getPieceAt(fx, fy);
    if (occ && occ.player === player) return null; // cannot land on / capture own piece
    return { x: fx, y: fy, dist: exactDist, capture: !!occ, targetId: occ ? occ.id : undefined, zoc: this.isInEnemyZoc(fx, fy, player) };
  }

  // ---------- Turn management ----------
  startTurn() {
    if (this.winner) return;
    const blue = this.getBlue(this.turn);
    if (blue && blue.rooted) blue.rooted = false;

    if (!this.pendingReforge) {
      // A side with zero pieces left on the board (their Blue was just
      // captured and it was their last piece) can never move and can
      // never Reforge either — Reforge requires walking a living piece
      // onto the enemy Home Apex. This is a decisive loss for them, NOT
      // a stalemate draw. Without this check, hasAnyLegalMove() below
      // trivially returns false for a side with no pieces, and the game
      // would call that a draw — which in turn taught every AI School's
      // search to actively AVOID capturing an opponent's last piece,
      // since a draw (score 0) looked worse than just sitting on a
      // material/mobility advantage forever.
      const aliveCount = this.pieces.filter(p => p.isAlive && p.player === this.turn).length;
      if (aliveCount === 0) {
        this.winner = this.turn === 1 ? 2 : 1;
        this.winReason = `Player ${this.turn} has no pieces remaining.`;
        return;
      }

      // Stalemate safety net: if the side to move has pieces but genuinely
      // no legal move anywhere, the game is declared a draw rather than
      // soft-locking.
      if (!this.hasAnyLegalMove(this.turn)) {
        this.winner = 'draw';
        this.winReason = `Player ${this.turn} has no legal move.`;
      }
    }
  }

  hasAnyLegalMove(player) {
    for (const p of this.pieces) {
      if (p.isAlive && p.player === player) {
        if (this.getValidMoves(p.id).length > 0) return true;
      }
    }
    return false;
  }

  // Called once, exactly when a player's turn truly concludes (i.e. NOT after
  // move #1 of Player 2's opening double-move).
  applyEndOfTurnUpkeep(player) {
    // Cross exclusion ticks down once per the owner's own completed turn,
    // but never on the very turn it was just set (that turn is turn zero
    // of the two-turn ban, not the first tick).
    const blue = this.getBlue(player);
    if (blue) {
      if (blue.crossExclusionJustSet) {
        blue.crossExclusionJustSet = false;
      } else if (blue.crossExclusion > 0) {
        blue.crossExclusion--;
      }

      // Cross Stay: counts consecutive OWN TURNS that end with Blue inside
      // the Cross — not consecutive turns on which Blue itself was the
      // piece moved. This must tick here, once per completed turn,
      // regardless of which piece moved: a player can otherwise camp Blue
      // in the Cross indefinitely just by moving something else instead,
      // since makeMove() (and therefore the old increment site) never
      // fires for Blue on those turns. Resets to 0 the moment Blue ends a
      // turn outside the Cross, so each fresh visit gets its own budget.
      if (this.isCross(blue.x, blue.y)) {
        blue.crossStays++;
      } else {
        blue.crossStays = 0;
      }
    }

    // Reforge countdown: the captured side gets exactly 5 of its own turns
    // to plant. Decrement at the END of each such turn (after the attempt),
    // so all 5 turns are genuinely usable.
    if (!this.blueAlive[player] && this.reforgeCountdown[player] > 0) {
      this.reforgeCountdown[player]--;
      if (this.reforgeCountdown[player] === 0) {
        this.winner = player === 1 ? 2 : 1;
        this.winReason = `Player ${player} failed to Reforge in time.`;
      }
    }
  }

  endTurn() {
    if (this.winner) return;

    // Player 2's opening double-move: move #1 doesn't end the turn.
    if (this.turn === 2 && !this.openingDoubleMoveDone && !this.firstMoveDone) {
      this.firstMoveDone = true;
      return;
    }
    if (this.turn === 2 && !this.openingDoubleMoveDone && this.firstMoveDone) {
      this.openingDoubleMoveDone = true; // opening double-move is now permanently spent
    }

    const concludingPlayer = this.turn;
    this.applyEndOfTurnUpkeep(concludingPlayer);
    if (this.winner) return;

    this.turn = this.turn === 1 ? 2 : 1;
    this.firstMoveDone = false;
    this.doubleMoveUsed.clear();
    this.startTurn();
  }

  // ---------- Move generation ----------
  getValidMoves(pieceId) {
    const piece = this.pieces.find(p => p.id === pieceId);
    if (!piece || !piece.isAlive || this.winner || this.pendingReforge) return [];
    if (piece.player !== this.turn) return [];
    if (piece.rooted) return [];

    // During P2's opening double-move, the same piece can't be used twice.
    if (this.turn === 2 && !this.openingDoubleMoveDone && this.doubleMoveUsed.has(piece.id)) {
      return [];
    }

    let moves = [];

    if (piece.type === 'blue') {
      const slideBasis = this.getBlueSlides(piece);           // includes the 0-length "stay" basis
      const specials = this.getBlueSpecials(piece, slideBasis);
      const actualSlides = slideBasis
        .filter(s => !(s.x === piece.x && s.y === piece.y))
        .map(s => ({ x: s.x, y: s.y, capture: false }));
      moves = [...actualSlides, ...specials];
      moves = moves.filter(m => this.isValidBlueCrossMove(piece, m));
    } else {
      moves = this.getPieceMoves(piece);
    }

    return moves;
  }

  // Red / Orange / Green: exact-distance Onward, up-to-distance Homeward,
  // capture by displacement on either lane.
  getPieceMoves(piece) {
    const { onward, homeward } = this.lanesFor(piece.player);
    const onwardDist = ONWARD_DIST[piece.type];
    const homewardDist = HOMEWARD_DIST[piece.type];
    const moves = [];

    for (const [dx, dy] of onward) {
      const landing = this.walkOnwardExact(piece.x, piece.y, dx, dy, onwardDist, piece.player);
      if (landing) moves.push({ x: landing.x, y: landing.y, capture: landing.capture, targetId: landing.targetId });
    }
    for (const [dx, dy] of homeward) {
      const path = this.walkHomeward(piece.x, piece.y, dx, dy, homewardDist, piece.player);
      for (const step of path) {
        moves.push({ x: step.x, y: step.y, capture: step.capture, targetId: step.targetId });
      }
    }
    return moves;
  }

  // Blue's own plain slide (Onward exact-5 / Homeward up-to-4). Blue's
  // plain slide can only end on an EMPTY square — capture is reserved
  // for the Displacement/Hop specials — so any capture entries returned
  // by walkLane are simply not usable as Blue slide destinations.
  getBlueSlides(piece) {
    const basis = [{ x: piece.x, y: piece.y, slideEnteredZoc: false }];
    const { onward, homeward } = this.lanesFor(piece.player);
    const onwardDist = ONWARD_DIST.blue, homewardDist = HOMEWARD_DIST.blue;

    for (const [dx, dy] of onward) {
      const landing = this.walkOnwardExact(piece.x, piece.y, dx, dy, onwardDist, piece.player);
      if (landing && !landing.capture) {
        basis.push({ x: landing.x, y: landing.y, slideEnteredZoc: landing.zoc });
      }
    }
    for (const [dx, dy] of homeward) {
      const path = this.walkHomeward(piece.x, piece.y, dx, dy, homewardDist, piece.player);
      for (const step of path) {
        if (step.capture) continue; // Blue cannot capture via plain slide
        basis.push({ x: step.x, y: step.y, slideEnteredZoc: step.zoc });
      }
    }
    return basis;
  }

  getBlueSpecials(piece, slideBasis) {
    const moves = [];
    const validBasis = slideBasis.filter(s => !s.slideEnteredZoc);

    for (const slide of validBasis) {
      for (const [dx, dy] of DIRS) {
        if (!piece.specialsUsed.includes('S:D')) {
          const tx = slide.x + dx;
          const ty = slide.y + dy;
          const target = this.getPieceAt(tx, ty);
          if (target && target.player !== piece.player && target.isAlive) {
            moves.push({
              x: tx, y: ty,
              capture: true,
              targetId: target.id,
              slideEnd: { x: slide.x, y: slide.y },
              special: 'S:D'
            });
          }
        }
        if (!piece.specialsUsed.includes('S:H')) {
          const mx = slide.x + dx, my = slide.y + dy;
          const lx = slide.x + dx * 2, ly = slide.y + dy * 2;
          if (lx < 0 || lx > 7 || ly < 0 || ly > 7) continue;
          const mid = this.getPieceAt(mx, my);
          const land = this.getPieceAt(lx, ly);
          if (mid && mid.player !== piece.player && mid.isAlive && !land) {
            moves.push({
              x: lx, y: ly,
              capture: true,
              targetId: mid.id,
              slideEnd: { x: slide.x, y: slide.y },
              special: 'S:H'
            });
          }
        }
      }
    }
    return moves;
  }

  isValidBlueCrossMove(piece, move) {
    const isInCross = this.isCross(move.x, move.y);
    const wasInCross = this.isCross(piece.x, piece.y);
    if (isInCross && !wasInCross) {
      if (piece.crossExclusion > 0) return false;
      if (piece.crossStays >= 3) return false;
    } else if (isInCross && wasInCross) {
      if (piece.crossStays >= 3) return false;
    }
    return true;
  }

  // ---------- Execute a move ----------
  makeMove(pieceId, move) {
    if (this.winner || this.pendingReforge) return false;
    const piece = this.pieces.find(p => p.id === pieceId);
    if (!piece || !piece.isAlive || piece.rooted) return false;
    if (piece.player !== this.turn) return false;

    const withinOpeningDoubleMove = this.turn === 2 && !this.openingDoubleMoveDone;
    if (withinOpeningDoubleMove) this.doubleMoveUsed.add(piece.id);

    const prevX = piece.x, prevY = piece.y;
    const wasInCross = this.isCross(prevX, prevY);
    const runnerWasGreenBeforeCapture = piece.type === 'green';

    // 1. Slide (Blue specials pivot through an intermediate slide-end square)
    //
    // getBlueSpecials() only ever builds specials on a slide basis that did
    // NOT enter ZoC (a Blue whose slide ends in ZoC has spent its move and
    // cannot chain). makeMove trusts whatever move it is handed, though, so
    // a bug upstream — or a move replayed from a stale/remote source — could
    // smuggle an illegal special through. Cheap insurance:
    // Re-derive the basis rather than recomputing ZoC by hand here: the
    // ZoC bookkeeping for a slide end is subtle (walkHomeward deliberately
    // excludes the piece being approached), and getBlueSlides is the single
    // authority on it. Hand-rolling the check a second time is how the two
    // copies drift.
    if (move.slideEnd && move.special) {
      const basis = this.getBlueSlides(piece).find(
        b => b.x === move.slideEnd.x && b.y === move.slideEnd.y
      );
      if (!basis || basis.slideEnteredZoc) return false;
    }

    if (move.slideEnd) {
      this.board[piece.y][piece.x] = null;
      piece.x = move.slideEnd.x;
      piece.y = move.slideEnd.y;
      this.board[piece.y][piece.x] = piece.id;
    }

    // 2. Capture
    if (move.capture) {
      const target = this.pieces.find(p => p.id === move.targetId);
      if (target && target.isAlive) {
        this.board[target.y][target.x] = null;
        target.isAlive = false;
        if (target.type === 'green') this.greenCount--;
        if (target.type === 'blue') {
          this.blueAlive[target.player] = false;
          this.reforgeCountdown[target.player] = 5;
        }
      }
    }

    // 3. Move to final square
    this.board[piece.y][piece.x] = null;
    piece.x = move.x;
    piece.y = move.y;
    this.board[piece.y][piece.x] = piece.id;

    // 4. Blue post-move effects
    if (piece.type === 'blue') {
      if (move.special) {
        if (!piece.specialsUsed.includes(move.special)) piece.specialsUsed.push(move.special);
        if (piece.specialsUsed.length >= 2) piece.rooted = true; // Crown Stagger
      }

      const home = this.homeApexOf(piece.player);
      const wasMobilizationDelay = piece.mobilizationDelay;
      if (piece.mobilizationDelay && (piece.x !== home.x || piece.y !== home.y)) {
        piece.mobilizationDelay = false; // this Blue has now made its first departure from Home
      }

      // Cross exclusion: triggers the instant Blue's move carries it OUT of
      // the Cross. (crossStays — turns Blue spends *sitting* in the Cross —
      // is tracked once per completed turn in applyEndOfTurnUpkeep instead,
      // since Blue can remain in the Cross on turns where a different piece
      // is moved, and the clock must still tick on those turns too.)
      const nowInCross = this.isCross(piece.x, piece.y);
      piece.crossExclusionJustSet = false;
      if (wasInCross && !nowInCross) {
        piece.crossExclusion = 2;
        piece.crossExclusionJustSet = true;
      }

      // Twin Apex Seed
      if (this.isSanctum(piece.x, piece.y)) {
        const oppX = piece.x === 0 ? 7 : 0;
        const oppY = piece.y === 7 ? 0 : 7;
        const oppEmpty = !this.getPieceAt(oppX, oppY);
        const canSeed =
          !wasMobilizationDelay &&
          this.greenCount < 6 &&
          piece.seedBanSanctum !== `${piece.x},${piece.y}` &&
          oppEmpty;
        if (canSeed) {
          this.addPiece(piece.player, 'green', oppX, oppY);
          piece.rooted = true;
        }
      }
    }

    // 5. Reforge planting: any piece (not just Blue) ending on the enemy Home
    //    Apex while its own Blue is dead plants the banner.
    if (!this.blueAlive[piece.player]) {
      const enemyHome = this.enemyHomeApexOf(piece.player);
      if (piece.x === enemyHome.x && piece.y === enemyHome.y) {
        piece.isAlive = false;
        this.board[piece.y][piece.x] = null;
        if (piece.type === 'green') this.greenCount--;

        const options = this.getReforgeOptions(piece.player, enemyHome, runnerWasGreenBeforeCapture);
        this.pendingReforge = { player: piece.player, options };
        this.moveHistory.push({ pieceId, move, plant: true });
        return true; // turn does NOT end until the Reforge placement is chosen
      }
    }

    this.moveHistory.push({ pieceId, move });
    this.endTurn();
    return true;
  }

  getReforgeOptions(player, enemyHomeSquare, runnerWasGreen) {
    const options = [];

    const greens = this.pieces.filter(p => p.isAlive && p.player === player && p.type === 'green');
    if (runnerWasGreen || greens.length > 0) {
      options.push({
        key: 'opposing',
        label: 'Opposing Apex (costs 1 Green)',
        x: enemyHomeSquare.x, y: enemyHomeSquare.y,
        costGreenId: runnerWasGreen ? null : greens[0].id,
      });
    }

    const home = this.homeApexOf(player);
    if (!this.getPieceAt(home.x, home.y)) {
      options.push({ key: 'home', label: 'Home Apex (free)', x: home.x, y: home.y });
    }

    for (const [sx, sy] of [[0, 7], [7, 0]]) {
      if (!this.getPieceAt(sx, sy)) {
        options.push({
          key: `sanctum:${sx},${sy}`,
          label: `Sanctum (${sx},${sy}) — no future Seed from here`,
          x: sx, y: sy,
          sanctum: `${sx},${sy}`,
        });
      }
    }

    // Safety net: this should not happen in normal play, but guarantee the
    // game can never soft-lock with a dead Blue and nowhere legal to return.
    if (options.length === 0) {
      options.push({ key: 'home', label: 'Home Apex (forced)', x: home.x, y: home.y, forced: true });
    }
    return options;
  }

  resolveReforge(optionKey) {
    if (!this.pendingReforge) return false;
    const { player, options } = this.pendingReforge;
    const opt = options.find(o => o.key === optionKey);
    if (!opt) return false;

    const blue = this.pieces.find(p => p.type === 'blue' && p.player === player);
    if (!blue) return false;

    if (opt.forced) {
      const occupant = this.getPieceAt(opt.x, opt.y);
      if (occupant) {
        occupant.isAlive = false;
        this.board[occupant.y][occupant.x] = null;
        if (occupant.type === 'green') this.greenCount--;
      }
    }

    if (opt.costGreenId) {
      const g = this.pieces.find(p => p.id === opt.costGreenId);
      if (g && g.isAlive) {
        g.isAlive = false;
        this.board[g.y][g.x] = null;
        this.greenCount--;
      }
    }

    blue.isAlive = true;
    blue.x = opt.x; blue.y = opt.y;
    blue.specialsUsed = [];
    blue.crossStays = 0;
    blue.crossExclusion = 0;
    blue.crossExclusionJustSet = false;
    blue.rooted = false;
    blue.mobilizationDelay = true;
    blue.seedBanSanctum = opt.sanctum || null;
    this.board[blue.y][blue.x] = blue.id;

    this.blueAlive[player] = true;
    this.reforgeCountdown[player] = 0;

    this.pendingReforge = null;
    this.endTurn();
    return true;
  }

  // ---------- Cloning (for AI search — cheap, avoids re-running setup) ----------
  clone() {
    const copy = Object.create(KonrehEngine.prototype);
    copy.board = this.board.map(row => row.slice());
    copy.pieces = this.pieces.map(p => ({ ...p, specialsUsed: [...p.specialsUsed] }));
    copy.turn = this.turn;
    copy.winner = this.winner;
    copy.winReason = this.winReason;
    copy.openingDoubleMoveDone = this.openingDoubleMoveDone;
    copy.firstMoveDone = this.firstMoveDone;
    copy.doubleMoveUsed = new Set(this.doubleMoveUsed);
    copy.reforgeCountdown = { ...this.reforgeCountdown };
    copy.blueAlive = { ...this.blueAlive };
    copy.greenCount = this.greenCount;
    copy.moveHistory = []; // not needed for search; skip for speed
    copy.pendingReforge = this.pendingReforge
      ? { player: this.pendingReforge.player, options: this.pendingReforge.options.map(o => ({ ...o })) }
      : null;
    return copy;
  }

  // ---------- Status helpers ----------
  getStatus() {
    if (this.winner === 'draw') return `🤝 Draw — ${this.winReason || 'no legal moves'}`;
    if (this.winner) return `🏆 Player ${this.winner} Wins! ${this.winReason || ''}`.trim();
    if (this.pendingReforge) return `Player ${this.pendingReforge.player}: choose where Blue returns…`;

    let text = `Player ${this.turn}'s Turn`;
    if (this.turn === 2 && !this.openingDoubleMoveDone) {
      text += this.firstMoveDone ? ' (Move 2 of 2)' : ' (Move 1 of 2)';
    }
    if (!this.blueAlive[1]) text += ` | P1 Reforge: ${this.reforgeCountdown[1]} turns`;
    if (!this.blueAlive[2]) text += ` | P2 Reforge: ${this.reforgeCountdown[2]} turns`;
    const blue = this.getBlue(this.turn);
    if (blue) {
      text += ` | Cross ${blue.crossStays}/3${blue.crossExclusion ? `, excl ${blue.crossExclusion}` : ''}`;
      text += ` | Green ${this.greenCount}/6`;
      text += ` | Specials: ${blue.specialsUsed.join(',') || 'none'}`;
      if (blue.rooted) text += ' | ROOTED';
    }
    return text;
  }
}

// ============================================================
//  KON'REH AI — "Schools" opponent
// ============================================================
//
// Implements alpha-beta search with iterative deepening, move ordering,
// and a quiescence extension on captures, whose leaf evaluation is
// weighted differently per "School," so that each School plays with a
// genuinely different style rather than just a different name. The
// core rules never change — only how a School *values* a position:
// how much it cares about material, mobility/denial, forcing threats,
// its own Blue's safety, Central Four presence and control, piece
// advancement, and Reforge urgency. This mirrors the Concordance's own
// framing of Schools as doctrines, not rule variants.
//
// STRATEGY UPGRADES over the previous version:
//   1. Move ordering (captures/specials/advances scored and searched
//      first) so alpha-beta prunes far more of the tree.
//   2. Iterative deepening: search depth 1, 2, 3... up to the target
//      depth, re-using the previous iteration's best move as the first
//      move tried (principal-variation ordering) at the next depth.
//   3. Quiescence search: when the main search bottoms out, capturing
//      sequences are extended a few more plies so a piece that looks
//      "free" only because the horizon cut the search early is still
//      seen to be lost. This fixes the classic horizon-effect blunder
//      where the AI walks a piece into a capture it "didn't see."
//   4. Richer evaluation: threats are weighted by the VALUE of the
//      piece threatened (not just counted), a Blue under attack from
//      multiple pieces at once is treated as more dangerous than one
//      attacker, non-Blue pieces are rewarded for controlling/occupying
//      the Cross and its border, and pieces are rewarded for advancing
//      down the board toward the enemy Home Apex (rather than the AI
//      being indifferent between a piece sitting at home and one
//      pressing forward).
//   5. Game-phase awareness: Kon'reh plays as three distinct phases —
//      an OPENING Sanctum-tempo race (the shared 6-Green cap means every
//      Seed you land is one the opponent can never have), a MIDGAME of
//      tactical/material pressure once both Blues are developed, and an
//      ENDGAME dominated by Reforge math the instant a Blue falls. A
//      single static weight blend for the whole game undervalues Seed
//      tempo early and undervalues Reforge urgency late. `gamePhase()`
//      classifies the current position and `PHASE_MULTIPLIER` re-weights
//      evaluate()'s terms accordingly — on top of, not instead of, each
//      School's own doctrine. NOTE: Blue is not a king to be hidden away.
//      It is the only piece that can Seed, the only piece the Cross's
//      special stay/exclusion rules even apply to, and (per the
//      rulebook) the piece a strong player spends most actively — the
//      evaluation below treats it that way: an asset to deploy for
//      tempo and center leverage, with `blueSafety` pricing the real
//      risk of that instead of arguing for permanent caution.
//
// This file has zero DOM dependencies (pure logic over KonrehEngine),
// so it can be unit tested the same way as engine.mjs.

export const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// ---- School definitions with their weight vectors ----
// All Schools have `reforge: 4.0` so they urgently race to save their
// Blue the moment it dies, rather than drifting toward the enemy Home
// Apex only once the countdown is nearly out.
//
// Two new weights have been added to every School:
//   control  — how much the School values occupying/bordering the Cross
//              with non-Blue pieces (denying the center to the enemy)
//   advance  — how much the School values pushing pieces forward along
//              the board rather than leaving them undeveloped at home
export const SCHOOLS = {
  ykrul: {
    name: 'Ykrul',
    tagline: 'Control before contact — count exits, not victims.',
    weights: { material: 0.8, mobility: 2.0, aggression: 0.5, blueSafety: 1.5, cross: -1.5, cap: 0.5, reforge: 4.0, rooted: 1.0, control: 1.5, advance: 0.6 },
  },
  vilikari: {
    name: 'Vilikari',
    tagline: 'Tempo theft and misdirection — sell them the hour you stole.',
    weights: { material: 0.8, mobility: 1.0, aggression: 2.0, blueSafety: 0.8, cross: 1.2, cap: 0.6, reforge: 4.0, rooted: 0.6, control: 0.6, advance: 1.2 },
  },
  thepyrgosi: {
    name: 'Thepyrgosi',
    tagline: 'Proof and parity — refuse noise, prove inevitability.',
    weights: { material: 1.0, mobility: 1.5, aggression: 0.3, blueSafety: 2.0, cross: -0.8, cap: 0.7, reforge: 4.0, rooted: 1.5, control: 0.8, advance: 0.5 },
  },
  aeler: {
    name: 'Aeler',
    tagline: 'Ledger and toll — every square pays, or closes.',
    weights: { material: 1.2, mobility: 0.8, aggression: 0.7, blueSafety: 1.0, cross: -0.3, cap: 2.0, reforge: 4.0, rooted: 0.8, control: 1.0, advance: 0.7 },
  },
  lethai: {
    name: 'Lethai',
    tagline: 'Single-Stroke — win by inevitability, not attrition.',
    weights: { material: 0.5, mobility: 1.8, aggression: 0.2, blueSafety: 1.8, cross: -1.0, cap: 0.4, reforge: 4.0, rooted: 1.2, control: 0.7, advance: 1.0 },
  },
  vhasian: {
    name: 'Vhasian',
    tagline: 'Honor as bait — polish the helm in public, strike in private.',
    weights: { material: 0.7, mobility: 0.8, aggression: 1.6, blueSafety: 0.7, cross: 1.5, cap: 0.6, reforge: 4.0, rooted: 0.5, control: 0.5, advance: 1.3 },
  },
};

// NEW: Table Talk — a pool of in-character lines per School, used instead
// of always repeating the same tagline whenever the AI speaks up. A mix of
// verbatim (or lightly trimmed) lines from the Concordance's own School
// writings, plus a few new lines written to match each School's voice.
// See TABLE_TALK_OPENING for the one-off line said at game start.
export const TABLE_TALK = {
  ykrul: [
    'Count exits, not victims.',
    'A house with one door is already mine.',
    'I did not chase your Blue. I closed the road it needed.',
    'Close the corridor, spare the village.',
    'The stone that never moves controls more than the one that runs.',
    'Every square you cannot reach is a square I already own.',
  ],
  vilikari: [
    'Sell them the hour you stole.',
    "By the third beat, the lane you needed is already for sale.",
    "I don't take pieces. I take minutes.",
    'You blinked. I moved twice.',
    'A gale ignores charts.',
    'Tempo spends the same as material — I just spend it faster.',
  ],
  thepyrgosi: [
    'Q.E.D.',
    'Brush the sand until only one path remains.',
    'Inevitability needs no applause.',
    'The proof finished three moves ago. This is just the reading aloud.',
    'I do not gamble. I demonstrate.',
    'Refuse the noise. Prove the silence.',
  ],
  aeler: [
    'Every square pays, or closes.',
    'I weigh your step like coin.',
    'I do not bleed for a road. I bankrupt it first.',
    'Patience is the only currency that never depreciates.',
    'The toll is due, one way or another.',
    "Every profitable road already belongs to me.",
  ],
  lethai: [
    'One clean stroke ends the poem.',
    'The pond holds its face until the moon moves.',
    "I have said nothing all game. Now I don't need to.",
    'When it breaks once, everything is already over.',
    'Win by inevitability, not attrition.',
    'Mud the water, then hold still.',
  ],
  vhasian: [
    'The helm is for the crowd. The blade is for you.',
    'Polish the helm in public, strike in shadow.',
    'You admired the pageant. You missed the alley.',
    'No pageants. Only blades.',
    'Honor is the bait. The knife was never lost.',
    'Bright brass up top; the true cut lands where no one is looking.',
  ],
};

// One-off greeting said at the start of a vs-Computer game, before any
// captures have happened — keeps Table Talk from feeling purely reactive.
export const TABLE_TALK_OPENING = {
  ykrul: "Let's see how many exits you think you have.",
  vilikari: "Clock's already running. Try to keep up.",
  thepyrgosi: 'State your opening. I will state the refutation.',
  aeler: "Every move you make from here on out, I'm billing you for.",
  lethai: 'Play quietly. I only need one stroke.',
  vhasian: 'Welcome to the table — mind the pageantry.',
};

export function randomSaying(schoolId) {
  const pool = TABLE_TALK[schoolId] || [];
  if (!pool.length) return SCHOOLS[schoolId]?.tagline || '';
  return pool[Math.floor(Math.random() * pool.length)];
}

const PIECE_VALUE = { red: 100, orange: 180, green: 140, blue: 300 };

// School-flavored piece titles, drawn directly from the Concordance's
// "Quick reference: piece titles per school" table. Purely cosmetic — used
// by the UI in move logs and descriptions for whichever side a School is
// controlling; gameplay never depends on these.
export const PIECE_TITLES = {
  ykrul:      { blue: 'Warlord',      orange: 'Shaman',      red: 'Picket',       green: 'Raider' },
  vilikari:   { blue: 'Boss',         orange: 'Barker',      red: 'Stall',        green: 'Runner' },
  thepyrgosi: { blue: 'Arbiter',      orange: 'Corollary',   red: 'Lemma',        green: 'Q.E.D.' },
  aeler:      { blue: 'Auditor',      orange: 'Factor',      red: 'Roadwright',   green: 'Courier' },
  lethai:     { blue: 'Quiet Stroke', orange: 'Waiting Lid', red: "Alder's Knot", green: "Sparrow's Flight" },
  vhasian:    { blue: 'Champion',     orange: 'Herald',      red: 'Retainer',     green: 'Duelist' },
};

// Move generation identical to engine.getValidMoves, but turn-agnostic —
// used so the evaluator can measure BOTH sides' mobility/threats at a
// given node regardless of whose turn it technically is.
function pseudoMoves(engine, piece) {
  if (!piece.isAlive || piece.rooted) return [];
  if (piece.type === 'blue') {
    const slideBasis = engine.getBlueSlides(piece);
    const specials = engine.getBlueSpecials(piece, slideBasis);
    const actualSlides = slideBasis
      .filter(s => !(s.x === piece.x && s.y === piece.y))
      .map(s => ({ x: s.x, y: s.y, capture: false }));
    let moves = [...actualSlides, ...specials];
    moves = moves.filter(m => engine.isValidBlueCrossMove(piece, m));
    return moves;
  }
  return engine.getPieceMoves(piece);
}

// How far a piece has progressed from its own Home Apex toward the
// enemy Home Apex, as a 0..1 fraction of the total board diagonal (14
// squares). 0 = still at home, 1 = sitting on the enemy Apex. Used to
// reward development/advancement instead of the AI being indifferent
// between a piece that never left home and one pressing the attack.
function pieceProgress(engine, p) {
  const home = engine.homeApexOf(p.player);
  const enemyHome = engine.enemyHomeApexOf(p.player);
  const total = Math.abs(enemyHome.x - home.x) + Math.abs(enemyHome.y - home.y); // 14
  const remaining = Math.abs(p.x - enemyHome.x) + Math.abs(p.y - enemyHome.y);
  return total > 0 ? Math.max(0, Math.min(1, (total - remaining) / total)) : 0;
}

// Whether a square is inside the Cross or orthogonally borders it —
// used for the new "control" evaluation term, which rewards non-Blue
// pieces for contesting the center rather than only Blue caring about it.
function isNearCross(engine, x, y) {
  if (engine.isCross(x, y)) return true;
  for (const [dx, dy] of DIRS4) {
    if (engine.isCross(x + dx, y + dy)) return true;
  }
  return false;
}

// FIX: turn-agnostic Exit Certainty (XS), used by evaluate()'s Cross term
// below. This mirrors computeExitCertainty() (used for the live Coach
// hint) but drives it off pseudoMoves() instead of getValidMoves(), so it
// works regardless of whose turn the evaluated node happens to be on —
// exactly like pieceProgress()/isNearCross() already do for their terms.
// Per the rulebook's own "XS (Exit Certainty)" heuristic: "count legal
// exits before entering the Cross. One is playable; two is safe."
// CONTRACT: this counts the moves Blue *could* make if it were Blue's
// turn, which is only the same thing as "exits" when Blue is currently
// standing in the Cross. evaluate() only calls it inside its
// isCross(myBlue.x, myBlue.y) branch, so that holds — but the assertion
// is cheap and the next caller will not know, so it is checked here
// rather than left as a comment nobody reads.
function blueExitCertainty(engine, blue) {
  if (!blue || blue.rooted) return 0;
  if (!engine.isCross(blue.x, blue.y)) return 0; // outside the Cross, "exits" is meaningless
  return pseudoMoves(engine, blue).filter(m => !engine.isCross(m.x, m.y)).length;
}

// ============================================================
//  REFORGE REACHABILITY
// ============================================================
// The old Reforge term was a Manhattan-distance gradient: "be nearer the
// enemy Home Apex." That is a slope, not a plan, and in practice the AI
// shuffled sideways for five turns and lost the race without ever
// contesting the banner. Manhattan distance is the wrong metric here for
// four separate reasons:
//
//   1. It ignores ZoC, which is the whole point of Kon'reh's endgame — a
//      piece six squares out can be completely sealed in.
//   2. It ignores lane geometry. A Red at (0,6) and a Red at (6,0) are
//      equidistant from (0,0) but only one of them has a clean onward
//      lane; the other is pinned against the edge.
//   3. It only ever looked at the single closest piece, so opening a
//      second approach with a second piece scored exactly zero.
//   4. Its feasibility cliff (`bestDist > turnsLeft * 5`) used 5 — Blue's
//      Onward distance — as the per-turn ceiling for every piece. A Red
//      covers 2. The cliff was so lenient it only ever fired once the
//      race was already lost.
//
// What follows replaces the slope with a plan: a breadth-first search in
// TURNS (not squares) from each candidate runner to the enemy Home Apex,
// using that piece's own Onward/Homeward rules and the real ZoC on the
// board. "Can this piece get there in the breaths I have left?" is the
// question the rulebook's five-breath framing actually asks.
//
// Two deliberate approximations, both documented so nobody mistakes them
// for bugs:
//   * The board is treated as static — enemy pieces do not move out of
//     the way, and do not move into it. Over a 5-turn horizon inside an
//     alpha-beta search that the search itself will refine, this is the
//     right trade; a full joint search here would be exponential.
//   * The runner is lifted off its own origin square for the duration of
//     the walk, so it cannot block itself on a lane it starts on.

// Only ever called with a non-Blue runner: by construction a side racing
// to Reforge has no Blue on the board.
function reforgeStepsFrom(engine, type, player, x, y) {
    const { onward, homeward } = engine.lanesFor(player);
    const out = [];
    for (const [dx, dy] of onward) {
        const landing = engine.walkOnwardExact(x, y, dx, dy, ONWARD_DIST[type], player);
        if (landing) out.push(landing);
    }
    for (const [dx, dy] of homeward) {
        for (const step of engine.walkHomeward(x, y, dx, dy, HOMEWARD_DIST[type], player)) out.push(step);
    }
    return out;
}

// Turns for this piece to stand on `goal`, or null if it cannot within
// `maxTurns`. maxTurns is the live Reforge countdown, so it is never
// more than 5 and the search is bounded at 5 * 64 states.
// `optimistic` lifts every ENEMY piece off the board for the duration of
// the walk, which also removes their ZoC. That answers a different and
// equally necessary question: "could this runner make it if the wall in
// front of it were cleared?" When the strict answer is "no path", the
// optimistic answer is what distinguishes a move that opens the lane —
// capturing the blocker on the approach square — from aimless drift. It
// is what turns a lost race into a played one.
function reforgeTurnsToApex(engine, piece, goal, maxTurns, optimistic = false) {
    if (piece.x === goal.x && piece.y === goal.y) return 0;
    if (maxTurns <= 0) return null;

    // Lift the runner off the board so it does not block its own lane.
    const originId = engine.board[piece.y][piece.x];
    engine.board[piece.y][piece.x] = null;
    const lifted = [];
    if (optimistic) {
        for (const q of engine.pieces) {
            if (q.isAlive && q.player !== piece.player) {
                lifted.push([q.y, q.x, engine.board[q.y][q.x]]);
                engine.board[q.y][q.x] = null;
            }
        }
    }
    try {
        const seen = new Set([piece.y * 8 + piece.x]);
        let frontier = [{ x: piece.x, y: piece.y }];
        for (let turn = 1; turn <= maxTurns; turn++) {
            const next = [];
            for (const sq of frontier) {
                for (const step of reforgeStepsFrom(engine, piece.type, piece.player, sq.x, sq.y)) {
                    if (step.x === goal.x && step.y === goal.y) return turn;
                    const key = step.y * 8 + step.x;
                    if (seen.has(key)) continue;
                    seen.add(key);
                    next.push({ x: step.x, y: step.y });
                }
            }
            if (next.length === 0) break;
            frontier = next;
        }
        return null;
    } finally {
        for (const [ly, lx, id] of lifted) engine.board[ly][lx] = id;
        engine.board[piece.y][piece.x] = originId;
    }
}

// Running the BFS for every piece at every leaf of the search is more
// than the eval can afford, and it is also unnecessary: a runner twelve
// squares out is not the one that decides the race. Sort by Manhattan
// distance — a cheap, admissible-enough proxy for "worth examining" —
// and only walk the nearest few properly.
const REFORGE_BFS_MAX_RUNNERS = 4;

// { turns, runners, bestManhattan } — `turns` is the fastest feasible
// plan in turns (null if there is none), `runners` how many distinct
// pieces have a feasible plan, so the eval can value redundancy.
export function reforgeOutlook(engine, player) {
    const goal = engine.enemyHomeApexOf(player);
    const turnsLeft = engine.reforgeCountdown[player];

    const candidates = [];
    let bestManhattan = Infinity;
    for (const p of engine.pieces) {
        if (!p.isAlive || p.player !== player || p.type === 'blue') continue;
        const md = Math.abs(p.x - goal.x) + Math.abs(p.y - goal.y);
        if (md < bestManhattan) bestManhattan = md;
        candidates.push({ piece: p, md });
    }
    if (candidates.length === 0) return { turns: null, runners: 0, bestManhattan: Infinity };

    candidates.sort((a, b) => a.md - b.md);
    let turns = null, runners = 0;
    for (const c of candidates.slice(0, REFORGE_BFS_MAX_RUNNERS)) {
        const t = reforgeTurnsToApex(engine, c.piece, goal, turnsLeft);
        if (t === null) continue;
        runners++;
        if (turns === null || t < turns) turns = t;
    }

    // Only pay for the optimistic pass when the strict one found nothing —
    // that is the only case where the answer changes a decision.
    let optimisticTurns = turns;
    if (turns === null) {
        for (const c of candidates.slice(0, REFORGE_BFS_MAX_RUNNERS)) {
            const t = reforgeTurnsToApex(engine, c.piece, goal, turnsLeft, true);
            if (t === null) continue;
            if (optimisticTurns === null || t < optimisticTurns) optimisticTurns = t;
        }
    }

    return { turns, optimisticTurns, runners, bestManhattan };
}

// ---- Apex threats, counted by LANE ----
//
// Measured, against a defender playing at the same depth: one runner is
// never enough. A Green one move from the banner gets its lane re-plugged
// for free —
//
//     P2 green(4,4)->(0,4)     one move from planting
//     P1 green(1,1)->(0,1)     re-plugs the lane
//
// — and the defender can go on doing that every turn, forever, because
// plugging costs one move and so does threatening.
//
// But the apex is reachable along exactly TWO straight lanes, and those
// lanes are disjoint except at the apex square itself. No single defensive
// move can answer two runners that are each one Onward move from the apex
// on DIFFERENT lanes: a piece occupies one square, and there is no square
// that sits on both lanes. Two lane-distinct threats is therefore a forced
// Reforge, and that — not proximity — is the structure the search needs to
// be hunting for.
//
// The second thing this fixes is subtler. A blocked threat still has
// value: the defender is spending a piece to hold that lane and cannot
// spend it anywhere else. reforgeOutlook() reports `turns: null` for a
// plugged lane, which used to make the whole position read as flat — so
// the AI would walk a runner AWAY from a square the opponent was paying to
// contest (observed: a Green retreating (0,4) -> (2,4) -> (5,4) -> (7,4)
// after the plug). Scoring the standing threat itself is what anchors it.
//
// A piece is a standing threat when it sits at exactly its own Onward
// distance from the apex along a lane, whether or not the path is
// currently clear. It is LIVE when the path is also clear, i.e. it plants
// next turn if left alone.
export function apexThreats(engine, player) {
    const goal = engine.enemyHomeApexOf(player);
    const { onward } = engine.lanesFor(player);
    const liveLanes = new Set();
    const threatLanes = new Set();
    const pinners = new Set();

    for (const p of engine.pieces) {
        if (!p.isAlive || p.player !== player || p.type === 'blue') continue;
        const dist = ONWARD_DIST[p.type];
        for (const [dx, dy] of onward) {
            // Standing on the lane at exactly Onward distance means one
            // Onward move lands on the apex — the direction is implied,
            // since Onward always points at the enemy apex.
            if (p.x + dx * dist !== goal.x || p.y + dy * dist !== goal.y) continue;
            const lane = dx !== 0 ? 'x' : 'y';
            threatLanes.add(lane);
            const landing = engine.walkOnwardExact(p.x, p.y, dx, dy, dist, player);
            if (landing && landing.x === goal.x && landing.y === goal.y) {
                liveLanes.add(lane);
            } else {
                // Not live, so something is sitting in the way. Those
                // pieces are PINNED: they are spending their existence
                // holding this lane shut and cannot be used elsewhere
                // while the threat stands. Counting them is what stops a
                // blocked runner from reading as a dead runner — the
                // failure that had a Green retreating (0,4) -> (2,4) ->
                // (5,4) -> (7,4) away from a square the defender was
                // paying every turn to contest.
                for (let k = 1; k < dist; k++) {
                    const occ = engine.getPieceAt(p.x + dx * k, p.y + dy * k);
                    if (occ && occ.isAlive && occ.player !== player) pinners.add(occ.id);
                }
            }
        }
    }
    return { live: liveLanes.size, standing: threatLanes.size, pinned: pinners.size };
}

// The whole Reforge picture for one side, as a positive score: high is
// good FOR that side. evaluate() adds it for `me` and subtracts it for
// `opp`, so the shape only has to be written once.
function reforgeScore(engine, player, pm) {
    // THE BANNER IS ALREADY PLANTED.
    //
    // A pending Reforge means this player's runner reached the enemy Home
    // Apex and the only thing left is choosing where Blue comes back. That
    // is the win condition for the race — but planting CONSUMES the runner
    // (makeMove sets isAlive = false on it), and blueAlive stays false
    // until the placement resolves. So a naive reading of the position is
    // "Blue dead, no runner left, clock still running" — catastrophe — and
    // the search learns to avoid the exact move it is supposed to be
    // hunting for. Measured: the winning plant scored -2640 and a sideways
    // shuffle scored -360, so the AI shuffled.
    //
    // This is the same shape as the last-piece/draw bug already documented
    // in startTurn(): an evaluation that misreads a terminal state teaches
    // the search to throw the game away. Check it before anything else.
    if (engine.pendingReforge && engine.pendingReforge.player === player) {
        return 1400 * pm.reforge;
    }

    const turnsLeft = engine.reforgeCountdown[player];
    const { turns, optimisticTurns, runners, bestManhattan } = reforgeOutlook(engine, player);
    let s = 0;

    if (bestManhattan === Infinity) {
        // No piece left to run at all — the Reforge cannot be made.
        return -1200 * pm.reforge;
    }

    // Lane structure, scored BEFORE and independently of path feasibility —
    // see apexThreats(). Two live lane-distinct threats cannot both be
    // plugged by one move, so that is very nearly a won race; a single one
    // is real but answerable. Standing (currently blocked) threats are
    // scored too, because holding the square is what forces the defender to
    // keep paying, and because dropping them to zero is what taught the
    // runner to wander off.
    const { live, standing, pinned } = apexThreats(engine, player);
    if (live >= 2) s += 1200;
    else if (live === 1) s += 350;
    if (standing >= 2) s += 400;
    else if (standing === 1) s += 120;
    // Each enemy piece nailed to blocking duty is board the defender does
    // not get to use. If you are forcing more commitment than you are
    // spending, you are winning the Reforge even while every lane is shut.
    s += pinned * 90;

    if (turns === null) {
        // No feasible plan inside the clock. Say so loudly — this is the
        // cliff the old term was trying and failing to express.
        s -= 800;

        // But "losing" is not "indifferent". A race can be sealed purely by
        // enemy pieces sitting on the approach squares, and the move that
        // captures one of them turns `turns` from null into a number on the
        // very next node — a swing of well over a thousand. Rewarding a
        // short OPTIMISTIC path is what makes the search look for that move
        // instead of drifting, which is exactly what the logged game showed
        // it doing: Stall to (0,6), then (0,7), then (1,7), away from the
        // banner, because every option scored the same flat nothing.
        //
        // Note that "no plan" is often the honest verdict rather than a
        // bug. Exact-distance Onward fixes a piece's parity along its lane:
        // a Red moves exactly 2 per Onward move, so from an odd rank it can
        // only reach odd ranks, and the apex at 0 is unreachable until it
        // spends a whole turn on a Homeward step to change parity — a turn
        // it also spends moving the wrong way. Worse, measured on an empty
        // board, NO piece starting in its own home cluster can reach the
        // enemy apex inside five turns at all (Red reaches it from 38 of 64
        // squares, Orange 49, Green 55 — and the home ranks are outside all
        // three). Losing your Blue before you have developed is simply
        // fatal in this ruleset. The AI should then play the best try, not
        // pretend it has a race.
        if (optimisticTurns !== null) {
            s += 300;
            s += Math.max(0, turnsLeft - optimisticTurns) * 40;
        }
        s += (14 - bestManhattan) * 6;
    } else {
        // There IS a path. The flat bonus is what makes "a plan" beat "a
        // slightly shorter shuffle"; the slack term prefers arriving with
        // breaths to spare, which is what survives an opponent's blocking
        // move; redundancy prefers two runners over one, because a single
        // runner can be sealed by a single enemy piece.
        s += 600;
        s += Math.max(0, turnsLeft - turns) * 120;
        s += (14 - bestManhattan) * 8;
        if (runners > 1) s += Math.min(runners - 1, 3) * 80;
        if (turns === 0) s += 1000; // already standing on the Apex, ready to plant
    }

    return s * pm.reforge;
}

// ---- Game phase detection ----
// The rulebook itself is structured as three phases even though the core
// rules never branch on a turn counter: an OPENING Sanctum-tempo race
// (the 6-Green cap is GLOBAL and shared, so every Seed you land is one
// the opponent can never have — see KonrehEngine.addPiece/makeMove), a
// MIDGAME of tactical/material pressure once both Blues are developed,
// and an ENDGAME dominated entirely by Reforge math the instant a Blue
// falls ("Reforge math beats material"). `evaluate()` used to apply one
// static blend of a School's weights for the whole game, which is why
// the AI both under-raced the opening Seed window and under-prioritized
// Reforge once it actually mattered. `gamePhase()` classifies the
// current position; `PHASE_MULTIPLIER` re-weights specific evaluation
// terms on top of (never instead of) each School's own doctrine.
export function gamePhase(engine) {
  // ENDGAME: either side's Blue is already down and racing the 5-turn
  // Reforge clock, or the board has thinned out enough (rulebook's own
  // "as material thins, hunting the enemy Blue matters more" heuristic)
  // that every remaining piece and every remaining turn counts far more
  // than opening-style development ever could.
  if (!engine.blueAlive[1] || !engine.blueAlive[2]) return 'endgame';
  const totalNonBlue = engine.pieces.filter(p => p.isAlive && p.type !== 'blue').length;
  if (totalNonBlue <= 8) return 'endgame';

  // OPENING: neither side has Seeded yet (greenCount is still at the
  // starting 2 — one Green per side) and the game is still young by move
  // count. This is the window where reaching a Sanctum first actually
  // denies the opponent a Green they can never get back, per the shared
  // global cap — the single highest-leverage tempo play early on.
  if (engine.greenCount <= 2 && engine.moveHistory.length < 16) return 'opening';

  return 'midgame';
}

const PHASE_MULTIPLIER = {
  // Opening: Seed tempo and Cross leverage matter most; go easy on
  // all-out aggression and on babying Blue's safety before there's even
  // been contact.
  opening: { cap: 1.8, control: 1.4, advance: 1.3, cross: 1.3, reforge: 1.0, aggression: 0.8, blueSafety: 0.9 },
  // Midgame: this is the tactical/material fight — threats, mobility,
  // and Blue danger dominate; Seed tempo matters less once the race is
  // largely decided (either the cap is close to full or both sides have
  // already banked their early Seeds).
  midgame: { cap: 1.0, control: 1.0, advance: 1.0, cross: 1.0, reforge: 1.1, aggression: 1.25, blueSafety: 1.15 },
  // Endgame: Reforge math swamps everything else the moment a Blue
  // falls, and Blue's own safety/positioning matters more with fewer
  // pieces left to cover for a mistake. Seed tempo is nearly worthless
  // this late — there usually isn't time left to enjoy it.
  endgame: { cap: 0.5, control: 0.7, advance: 0.8, cross: 0.8, reforge: 2.2, aggression: 1.1, blueSafety: 1.3 },
};

// ---- Evaluation function ----
// Material, mobility, threat-value-weighted aggression, multi-attacker
// Blue danger, Cross control, piece advancement, Cross/Rooted status for
// Blue specifically, Green cap parity, Sanctum Seed tempo/anti-camping,
// and a steep Reforge-urgency term (including a large bonus for already
// standing on the enemy Apex, ready to plant immediately) — all of it
// re-weighted per `gamePhase()` above.
export function evaluate(engine, weights, me) {
  if (engine.winner === me) return 1_000_000;
  if (engine.winner === 'draw') return 0;
  if (engine.winner) return -1_000_000;

  const opp = me === 1 ? 2 : 1;
  let score = 0;

  // Phase-aware re-weighting — see gamePhase()/PHASE_MULTIPLIER above.
  const phase = gamePhase(engine);
  const pm = PHASE_MULTIPLIER[phase];

  let myMobility = 0, oppMobility = 0;
  let myThreatValue = 0, oppThreatValue = 0;
  let myBlueAttackers = 0, oppBlueAttackers = 0;
  let myCrossControl = 0, oppCrossControl = 0;
  const myBlue = engine.getBlue(me);
  const oppBlue = engine.getBlue(opp);

  // FIX: "struggles with the endgame" — as material thins out, hunting the
  // enemy Blue and actually firing off Blue's own specials matter more
  // (fewer pieces means fewer future chances, and the rulebook's own
  // heuristics say to trade freely once a Reforge race is in reach). Scale
  // the two new bonuses below up when few non-Blue pieces remain. This is
  // now folded into phase detection too (`phase === 'endgame'` covers the
  // same threshold) but kept as its own factor since it should ramp with
  // material count rather than snap on/off at the phase boundary.
  const totalNonBluePieces = engine.pieces.filter(p => p.isAlive && p.type !== 'blue').length;
  // A smooth ramp rather than the old `<= 8 ? 1.6 : 1.0` snap, which put a
  // 60% discontinuity across a single capture: trading the ninth piece was
  // worth far more than trading the eighth or the tenth, for no reason in
  // the rules. Same endpoints (1.0 with a full board, 1.6 when the board
  // is bare), reached gradually.
  const endgameFactor = 1 + 0.075 * Math.max(0, 8 - totalNonBluePieces);

  for (const p of engine.pieces) {
    if (!p.isAlive) continue;
    const val = PIECE_VALUE[p.type] * weights.material;
    score += p.player === me ? val : -val;

    if (isNearCross(engine, p.x, p.y)) {
      if (p.player === me) myCrossControl++; else oppCrossControl++;
    }

    if (p.type !== 'blue') {
      const progress = pieceProgress(engine, p) * 25;
      score += p.player === me ? weights.advance * pm.advance * progress : -weights.advance * pm.advance * progress;
    }

    const moves = pseudoMoves(engine, p);
    const mobility = moves.length;
    if (p.player === me) myMobility += mobility; else oppMobility += mobility;

    for (const m of moves) {
      if (!m.capture) continue;
      const target = engine.pieces.find(pp => pp.id === m.targetId);
      const targetValue = target ? PIECE_VALUE[target.type] : 0;
      if (p.player === me) myThreatValue += targetValue; else oppThreatValue += targetValue;

      // FIX: "not taking blues" — capturing/threatening the enemy Blue is
      // worth far more than its raw material value suggests, since it
      // forces a whole Reforge race (rulebook: "Reforge math beats
      // material — if you can force a failed Reforge, trade pieces
      // freely"). The generic material-weighted threatValue term above
      // already counts it once at PIECE_VALUE.blue; this adds a large,
      // aggression-scaled bonus on top so even low-aggression Schools
      // still go looking for it.
      if (target && target.type === 'blue') {
        const blueHuntBonus = weights.aggression * pm.aggression * 90 * endgameFactor;
        score += p.player === me ? blueHuntBonus : -blueHuntBonus;
      }

      // FIX: "not USING the blue (it's a tactical nuke)" — Blue's S:D/S:H
      // specials are its only way to ever capture anything, each usable
      // once per life. A cautious School (low `aggression`) would
      // otherwise happily sit on both specials forever purely to dodge
      // the Crown Stagger `rooted` penalty below. Give any available
      // special-capture its own explicit incentive, independent of that
      // caution, so the piece actually gets used as the powerful (if
      // risky) weapon it is rather than hoarded.
      if (m.special) {
        const specialBonus = weights.aggression * pm.aggression * 30 * endgameFactor;
        score += p.player === me ? specialBonus : -specialBonus;
      }

      if (p.player === opp && myBlue && m.targetId === myBlue.id) myBlueAttackers++;
      if (p.player === me && oppBlue && m.targetId === oppBlue.id) oppBlueAttackers++;
    }
  }

  score += weights.mobility * (myMobility - oppMobility);
  // Threats are now weighted by the value of what's threatened, not just
  // counted — a School that "sees" it can win a Blue for a Red values
  // that far more than winning a Red for a Red.
  score += weights.aggression * pm.aggression * (myThreatValue - oppThreatValue) / 40;

  // A doubly (or triply) attacked Blue is meaningfully more dangerous
  // than a singly attacked one — extra attackers mean fewer safe replies.
  if (myBlueAttackers > 0) score -= weights.blueSafety * pm.blueSafety * 250 * myBlueAttackers;
  if (oppBlueAttackers > 0) score += weights.blueSafety * pm.blueSafety * 250 * oppBlueAttackers;

  // FIX: "not utilizing the cross" — this used to be a blanket bonus/
  // penalty from weights.cross alone, and most Schools carry a NEGATIVE
  // cross weight, which coded in blanket avoidance of the center. But the
  // rulebook treats the Cross as "leverage with a fuse": valuable to
  // occupy for the lane pressure it gives Blue, risky only if you don't
  // have a safe way back out ("Enter to pivot, not to pose" / "enter only
  // with XS >= 1"). So instead of a flat weight, scale by exit certainty
  // (XS): a Blue holding the Cross with a certified exit is a real asset;
  // one with none is a real liability. |weights.cross| now just controls
  // how much a School cares about Cross outcomes at all, not which way.
  // Scaled by pm.cross so this actually matters most in the opening/
  // midgame tempo fight, not equally throughout the whole game.
  if (myBlue) {
    if (engine.isCross(myBlue.x, myBlue.y)) {
      const xs = Math.min(blueExitCertainty(engine, myBlue), 2);
      score += Math.abs(weights.cross) * pm.cross * (10 + xs * 20 - myBlue.crossStays * 8);
    }
    if (myBlue.rooted) score -= weights.rooted * pm.blueSafety * 60;
  }
  if (oppBlue) {
    if (engine.isCross(oppBlue.x, oppBlue.y)) {
      const xs = Math.min(blueExitCertainty(engine, oppBlue), 2);
      score -= Math.abs(weights.cross) * pm.cross * (10 + xs * 20 - oppBlue.crossStays * 8);
    }
    if (oppBlue.rooted) score += weights.rooted * pm.blueSafety * 60;
  }

  // Central control: non-Blue presence in/around the Cross, contesting
  // the board's most valuable real estate rather than leaving it open.
  score += weights.control * pm.control * 15 * (myCrossControl - oppCrossControl);

  const myGreens = engine.pieces.filter(p => p.isAlive && p.player === me && p.type === 'green').length;
  const oppGreens = engine.pieces.filter(p => p.isAlive && p.player === opp && p.type === 'green').length;
  score += weights.cap * pm.cap * 30 * (myGreens - oppGreens);

  // FIX: "Blue should be incentivized to out-spawn Greens and utilize the
  // Cross" — the green-count differential above only rewards Seeding
  // AFTER it already happened. Because the 6-Green cap is GLOBAL (shared
  // by both players — see KonrehEngine.makeMove's Twin Apex Seed check),
  // reaching a live Sanctum first is a genuine race: every Green you Seed
  // is one the opponent can never have, not just one more piece for you.
  // Give this real lookahead pressure instead of leaving it to be
  // discovered only once it's already on the board:
  //   - `canSeedNow`: a direct, large bonus when Blue could Seed THIS
  //     ply (a real Seed opportunity available right now beats "material
  //     is roughly equal" in most opening positions).
  //   - `sanctumTempo`: a smaller, distance-graded bonus for closing on
  //     ANY Sanctum that's still live to Seed from, so the search has a
  //     gradient to climb turns before the opportunity is actually there.
  // Both reuse weights.cap (the School's existing "green race" weight)
  // rather than adding a new per-School tunable, and are phase-scaled via
  // pm.cap so they matter most during the opening race and taper off
  // once the cap is nearly spent or the game has moved on.
  function blueCanSeedNow(blue) {
    if (!blue || blue.rooted || engine.greenCount >= 6) return false;
    return pseudoMoves(engine, blue).some(m => {
      if (!engine.isSanctum(m.x, m.y)) return false;
      const oppX = m.x === 0 ? 7 : 0, oppY = m.y === 7 ? 0 : 7;
      return !engine.getPieceAt(oppX, oppY) && blue.seedBanSanctum !== `${m.x},${m.y}` && !blue.mobilizationDelay;
    });
  }
  function sanctumTempo(blue) {
    if (!blue || blue.mobilizationDelay || engine.greenCount >= 6) return null;
    let best = Infinity;
    for (const [sx, sy] of [[0, 7], [7, 0]]) {
      if (blue.seedBanSanctum === `${sx},${sy}`) continue;
      const oppX = sx === 0 ? 7 : 0, oppY = sy === 7 ? 0 : 7;
      if (engine.getPieceAt(oppX, oppY)) continue; // opposite corner occupied — not live right now
      const d = Math.abs(blue.x - sx) + Math.abs(blue.y - sy);
      if (d < best) best = d;
    }
    return best === Infinity ? null : best;
  }
  if (myBlue && blueCanSeedNow(myBlue)) score += weights.cap * pm.cap * 45;
  if (oppBlue && blueCanSeedNow(oppBlue)) score -= weights.cap * pm.cap * 45;
  const myTempo = myBlue ? sanctumTempo(myBlue) : null;
  const oppTempo = oppBlue ? sanctumTempo(oppBlue) : null;
  if (myTempo !== null) score += weights.cap * pm.cap * Math.max(0, 10 - myTempo) * 2.5;
  if (oppTempo !== null) score -= weights.cap * pm.cap * Math.max(0, 10 - oppTempo) * 2.5;

  // FIX: "Blue shouldn't just be able to camp — there's a limit to how
  // safe it is in its Sanctum." Sanctum squares carry NO special
  // protection from ordinary capture (the myBlueAttackers/blueSafety
  // terms above already apply there exactly as anywhere else), and the
  // rulebook is explicit that treating a Sanctum as a hideout is a
  // mistake ("no camping," "Seed on a pull, not a push"). Without this
  // term the search had no reason to ever move Blue OFF a Sanctum once
  // it got there and wasn't under immediate attack — Seed tempo alone
  // doesn't punish idling. Penalize a Blue parked on a Sanctum with no
  // live Seed available (cap maxed, opposite occupied, or still under
  // Mobilization Delay): it isn't accomplishing anything and isn't any
  // safer than the open board.
  function sanctumIdle(blue) {
    if (!blue || !engine.isSanctum(blue.x, blue.y)) return false;
    return !blueCanSeedNow(blue);
  }
  if (myBlue && sanctumIdle(myBlue)) score -= weights.cap * pm.cap * 25;
  if (oppBlue && sanctumIdle(oppBlue)) score += weights.cap * pm.cap * 25;

  // --- Reforge urgency: quadratic penalty for the player whose Blue is dead ---
  // FIX: changed from urgency^2 to (urgency+1)^2 so the very first turn
  // after a Blue capture already carries a meaningful swing (80 instead of
  // 30 at urgency=1), not just once the countdown is nearly out. Capturing
  // Blue should look clearly good to the AI immediately, not only in
  // hindsight a few turns later — see "Reforge math beats material" above.
  // Now also scaled by pm.reforge (2.2x in the endgame phase), on top of
  // the quadratic urgency curve, so nothing else in the evaluation can
  // ever outweigh actually racing the clock once it's running.
  if (!engine.blueAlive[me]) {
    const urgency = 6 - engine.reforgeCountdown[me]; // 1 at start, 5 at last turn
    score -= weights.reforge * pm.reforge * (urgency + 1) * (urgency + 1) * 20;
  }
  if (!engine.blueAlive[opp]) {
    const urgency = 6 - engine.reforgeCountdown[opp];
    score += weights.reforge * pm.reforge * (urgency + 1) * (urgency + 1) * 20;
  }

  // --- Reforge planning: is there an actual path to the banner? ---
  // Replaces the old Manhattan-distance gradient, which rewarded stepping
  // vaguely nearer the enemy Home Apex and produced a five-turn shuffle
  // rather than a race. See reforgeOutlook()/reforgeScore() above for why
  // distance was the wrong metric and what replaced it.
  if (!engine.blueAlive[me]) score += reforgeScore(engine, me, pm);
  if (!engine.blueAlive[opp]) score -= reforgeScore(engine, opp, pm);

  return score;
}

function candidateMoves(engine, player) {
  const out = [];
  for (const piece of engine.pieces) {
    if (!piece.isAlive || piece.player !== player) continue;
    for (const mv of engine.getValidMoves(piece.id)) out.push({ pieceId: piece.id, move: mv });
  }
  return out;
}

// Cheap static score used purely to ORDER moves before searching them,
// so alpha-beta sees the strongest-looking moves first and prunes far
// more of the tree. This is not the real evaluation — it never touches
// the engine state — just a fast heuristic guess (MVV-LVA-flavored: a
// big capture by a small piece ranks above a small capture by a big one).
function moveOrderScore(engine, cand) {
  const piece = engine.pieces.find(p => p.id === cand.pieceId);
  if (!piece) return 0;
  let s = 0;
  if (cand.move.capture) {
    const target = engine.pieces.find(p => p.id === cand.move.targetId);
    const targetVal = target ? PIECE_VALUE[target.type] : 0;
    const moverVal = PIECE_VALUE[piece.type];
    s += 1000 + targetVal * 2 - moverVal / 10;
    // FIX: always examine a shot at the enemy Blue first — alpha-beta
    // prunes far more when the actually-best move (which a Blue capture
    // almost always is) is searched first at each node.
    if (target && target.type === 'blue') s += 500;
  }
  // FIX: bumped from 50 — Blue's own specials are rare, decisive, and
  // easy for a shallow search to underrate against ordinary captures.
  if (cand.move.special) s += 150;
  const enemyHome = engine.enemyHomeApexOf(piece.player);
  const dPrev = Math.abs(piece.x - enemyHome.x) + Math.abs(piece.y - enemyHome.y);
  const dNew = Math.abs(cand.move.x - enemyHome.x) + Math.abs(cand.move.y - enemyHome.y);
  s += (dPrev - dNew); // small nudge toward moves that advance
  return s;
}

function orderedCandidateMoves(engine, player) {
  const moves = candidateMoves(engine, player);
  moves.sort((a, b) => moveOrderScore(engine, b) - moveOrderScore(engine, a));
  return moves;
}

const QUIESCENCE_DEPTH = 3;

// Quiescence search: once the main search bottoms out, keep extending
// through CAPTURES ONLY for a few more plies before trusting the static
// evaluation. This is the standard fix for the "horizon effect," where a
// fixed-depth search stops looking exactly one ply before a piece it
// just moved gets recaptured, making a bad trade look free. Non-capture
// moves are never extended here — only forcing sequences.
function quiescence(engine, alpha, beta, weights, me, qDepth) {
  const standPat = evaluate(engine, weights, me);
  if (engine.winner || qDepth <= 0 || engine.pendingReforge) return standPat;

  const maximizing = engine.turn === me;
  if (maximizing) {
    if (standPat >= beta) return standPat;
    alpha = Math.max(alpha, standPat);
  } else {
    if (standPat <= alpha) return standPat;
    beta = Math.min(beta, standPat);
  }

  const player = engine.turn;
  const captureMoves = candidateMoves(engine, player).filter(c => c.move.capture);
  if (captureMoves.length === 0) return standPat;
  captureMoves.sort((a, b) => moveOrderScore(engine, b) - moveOrderScore(engine, a));

  let best = standPat;
  for (const cand of captureMoves) {
    const clone = engine.clone();
    clone.makeMove(cand.pieceId, cand.move);
    const val = quiescence(clone, alpha, beta, weights, me, qDepth - 1);
    if (maximizing) {
      best = Math.max(best, val);
      alpha = Math.max(alpha, best);
    } else {
      best = Math.min(best, val);
      beta = Math.min(beta, best);
    }
    if (beta <= alpha) break;
  }
  return best;
}

export function search(engine, depth, alpha, beta, weights, me) {
  if (engine.winner) return evaluate(engine, weights, me);
  if (depth <= 0) return quiescence(engine, alpha, beta, weights, me, QUIESCENCE_DEPTH);

  if (engine.pendingReforge) {
    const player = engine.pendingReforge.player;
    const maximizing = player === me;
    let best = maximizing ? -Infinity : Infinity;
    for (const opt of engine.pendingReforge.options) {
      const clone = engine.clone();
      clone.resolveReforge(opt.key);
      const val = search(clone, depth - 1, alpha, beta, weights, me);
      if (maximizing) { best = Math.max(best, val); alpha = Math.max(alpha, val); }
      else { best = Math.min(best, val); beta = Math.min(beta, val); }
      if (beta <= alpha) break;
    }
    return best;
  }

  const player = engine.turn;
  const maximizing = player === me;
  const moves = orderedCandidateMoves(engine, player);
  if (moves.length === 0) return evaluate(engine, weights, me);

  let best = maximizing ? -Infinity : Infinity;
  for (const cand of moves) {
    const clone = engine.clone();
    clone.makeMove(cand.pieceId, cand.move);
    const val = search(clone, depth - 1, alpha, beta, weights, me);
    if (maximizing) { best = Math.max(best, val); alpha = Math.max(alpha, val); }
    else { best = Math.min(best, val); beta = Math.min(beta, val); }
    if (beta <= alpha) break;
  }
  return best;
}

// Picks a move for `player`, styled by `schoolId`. Uses iterative
// deepening: it searches depth 1, then 2, ... up to the requested depth,
// each time trying the previous iteration's best move first. This gives
// alpha-beta a strong first guess to prune against at every depth, so
// the search explores its time budget far more efficiently than a single
// fixed-depth pass with arbitrary move order. Returns null if the player
// genuinely has no legal move anywhere (shouldn't normally be called in
// that case — the engine itself declares a draw first).
export function chooseAiMove(engine, player, schoolId, depth = 3) {
  const school = SCHOOLS[schoolId] || SCHOOLS.ykrul;
  const weights = school.weights;
  let moves = orderedCandidateMoves(engine, player);
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0];

  let bestMoves = [moves[0]];
  let pv = null;

  for (let d = 1; d <= depth; d++) {
    if (pv) {
      const idx = moves.findIndex(c => c.pieceId === pv.pieceId && c.move.x === pv.move.x && c.move.y === pv.move.y && c.move.special === pv.move.special);
      if (idx > 0) {
        const [found] = moves.splice(idx, 1);
        moves.unshift(found);
      }
    }

    let bestScore = -Infinity;
    let iterBestMoves = [];

    for (const cand of moves) {
      const clone = engine.clone();
      clone.makeMove(cand.pieceId, cand.move);
      // FULL WINDOW at the root, deliberately.
      //
      // This loop used to raise alpha across siblings the way an interior
      // node does, and then collect every score within 1e-6 of the best as
      // a "tie" to pick from at random. Those two things cannot both be
      // true: under alpha-beta a sibling that is worse than alpha returns a
      // BOUND, not its real value, and that bound is frequently exactly
      // alpha -- so a cut-off move landed in the tie set and got played a
      // third of the time.
      //
      // That is what made the Reforge fix look like it had not worked: the
      // evaluation correctly scored the runner's move to (0,4) some 880
      // points above a sideways shuffle, the search pruned the shuffle,
      // the shuffle came back reading exactly alpha, and the root picked
      // between them by coin flip. The AI's five-turn drift was a search
      // bug wearing an evaluation bug's clothes.
      //
      // Interior nodes still prune normally; only the root pays for an
      // exact score per move, and the root is the one place we need one.
      const score = search(clone, d - 1, -Infinity, Infinity, weights, player);
      if (score > bestScore + 1e-6) {
        bestScore = score;
        iterBestMoves = [cand];
      } else if (Math.abs(score - bestScore) <= 1e-6) {
        iterBestMoves.push(cand);
      }
    }

    if (iterBestMoves.length > 0) {
      bestMoves = iterBestMoves;
      pv = bestMoves[0];
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

// Picks a Reforge placement for the pending player, styled by schoolId.
export function chooseAiReforgeChoice(engine, schoolId, depth = 2) {
  if (!engine.pendingReforge) return null;
  const school = SCHOOLS[schoolId] || SCHOOLS.ykrul;
  const weights = school.weights;
  const player = engine.pendingReforge.player;

  let bestScore = -Infinity;
  let bestOpt = null;
  for (const opt of engine.pendingReforge.options) {
    const clone = engine.clone();
    clone.resolveReforge(opt.key);
    const score = search(clone, depth, -Infinity, Infinity, weights, player);
    if (score > bestScore) { bestScore = score; bestOpt = opt; }
  }
  return bestOpt;
}

// ============================================================
//  NETWORK STATE (SERIALIZE / LOAD) — used by connected mode
// ============================================================
// Plain-data snapshot of everything a KonrehEngine needs to resume from,
// safe to JSON.stringify (the only non-JSON-safe field, doubleMoveUsed,
// is a Set — converted to/from a plain array here).

export function serializeGameState(game) {
  return {
    board: game.board,
    pieces: game.pieces,
    turn: game.turn,
    winner: game.winner,
    winReason: game.winReason,
    openingDoubleMoveDone: game.openingDoubleMoveDone,
    firstMoveDone: game.firstMoveDone,
    doubleMoveUsed: [...game.doubleMoveUsed],
    reforgeCountdown: game.reforgeCountdown,
    blueAlive: game.blueAlive,
    greenCount: game.greenCount,
    pendingReforge: game.pendingReforge,
  };
}

export function loadGameStateInto(game, state) {
  game.board = state.board.map(row => row.slice());
  game.pieces = state.pieces.map(p => ({ ...p, specialsUsed: [...p.specialsUsed] }));
  game.turn = state.turn;
  game.winner = state.winner;
  game.winReason = state.winReason;
  game.openingDoubleMoveDone = state.openingDoubleMoveDone;
  game.firstMoveDone = state.firstMoveDone;
  game.doubleMoveUsed = new Set(state.doubleMoveUsed);
  game.reforgeCountdown = { ...state.reforgeCountdown };
  game.blueAlive = { ...state.blueAlive };
  game.greenCount = state.greenCount;
  game.moveHistory = [];
  game.pendingReforge = state.pendingReforge
    ? { player: state.pendingReforge.player, options: state.pendingReforge.options.map(o => ({ ...o })) }
    : null;
}

/** One request to the computer: `{ kind: 'move', player, schoolId, depth }` or
 *  `{ kind: 'reforge', schoolId, depth }`. Takes and returns plain data, so it
 *  can run in ai-worker.js or, where workers aren't available, right here. */
export function solveTurn(task, state) {
  const game = new KonrehEngine();
  loadGameStateInto(game, state);
  return task.kind === 'reforge'
    ? chooseAiReforgeChoice(game, task.schoolId, task.depth)
    : chooseAiMove(game, task.player, task.schoolId, task.depth);
}
