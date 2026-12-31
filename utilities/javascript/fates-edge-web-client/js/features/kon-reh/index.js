import { t as i18nText } from '@core/i18n.js';
import { showOutcomeOverlay, hideOutcomeOverlay } from './outcome-overlay.js';
import { konrehResult } from './results.js';
import { createThinker } from './ai-thinker.js';
import {
  ONWARD_DIST, HOMEWARD_DIST, KonrehEngine, SCHOOLS, TABLE_TALK_OPENING, randomSaying, PIECE_TITLES, serializeGameState, loadGameStateInto,
} from './engine.js';
export * from './engine.js'; // the rules and the computer live there; tests and the VTT import them from here
const boardPreviewUrl = new URL('./board-preview.jpg', import.meta.url).href;

// ============================================================
//  DESCRIPTION HELPERS
// ============================================================

const TYPE_LABEL = { blue: 'B', orange: 'O', red: 'R', green: 'G' };
const TYPE_NAME = { blue: 'Blue', orange: 'Orange', red: 'Red', green: 'Green' };

function describeMove(game, piece, move, titleFn) {
  const nameOf = (t) => (titleFn ? titleFn(t) : TYPE_NAME[t.type]);
  if (move.special === 'S:D') {
    const t = game.pieces.find(p => p.id === move.targetId);
    return `Displacement — capture ${t ? nameOf(t) : 'piece'} at (${move.x},${move.y})`;
  }
  if (move.special === 'S:H') {
    const t = game.pieces.find(p => p.id === move.targetId);
    return `Hop-capture — jump ${t ? nameOf(t) : 'piece'} at (${t ? t.x : '?'},${t ? t.y : '?'}), land (${move.x},${move.y})`;
  }
  if (move.capture) return `Slide & capture at (${move.x},${move.y})`;
  return `Slide to (${move.x},${move.y})`;
}

// The rulebook's own §State Tracking notation, emitted after every logged
// move. Without these the log is readable but not *auditable*: you can see
// that a move happened, but not whether the engine's Cross clock, special
// budget, Reforge countdown and Green dial agree with what the rules say
// they should be. Every field here is already tracked on the engine — this
// only surfaces it.
//
//   [CF:in 2/3]  Blue's Cross stay count      [Excl:1]  re-entry exclusion
//   [S:D S:H]    specials spent this life     [Rooted]  Crown Stagger
//   [RC 4/5]     Reforge countdown            [G:3-2]   Green dial, P1-P2
export function stateTags(game, player) {
  const parts = [];
  const blue = game.getBlue(player);

  if (blue) {
    if (blue.crossStays > 0) parts.push(`CF:in ${blue.crossStays}/3`);
    if (blue.crossExclusion > 0) parts.push(`Excl:${blue.crossExclusion}`);
    if (blue.specialsUsed.length) parts.push(blue.specialsUsed.join(' '));
    if (blue.rooted) parts.push('Rooted');
  }

  // The countdown is only meaningful for a side whose Blue is off the
  // board, and both sides can be racing at once, so label them.
  for (const pl of [1, 2]) {
    if (!game.blueAlive[pl] && game.reforgeCountdown[pl] > 0) {
      parts.push(`RC P${pl} ${game.reforgeCountdown[pl]}/5`);
    }
  }

  // The Green dial is global (capped at 6 across both players), so it is
  // always worth showing as a split.
  const g1 = game.pieces.filter(p => p.isAlive && p.type === 'green' && p.player === 1).length;
  const g2 = game.pieces.filter(p => p.isAlive && p.type === 'green' && p.player === 2).length;
  parts.push(`G:${g1}-${g2}`);

  return parts.map(t => `<span class="kr-tag">[${t}]</span>`).join('');
}

function moveKind(move) {
  if (move.special === 'S:D') return 'special-d';
  if (move.special === 'S:H') return 'special-h';
  if (move.capture) return 'capture';
  return 'slide';
}

// ============================================================
//  COACH HINTS (approximate SSI / XS, live)
// ============================================================
// These are simplified, single-ply approximations of the Concordance's
// own named heuristics — not the full multi-ply lookahead a strong human
// player would do. They're meant as a live, honest nudge in the stat
// panel, not a rigorous solver.

function computeExitCertainty(game, blue) {
  if (!blue || blue.rooted) return 0;
  const moves = game.getValidMoves(blue.id);
  return moves.filter(m => !game.isCross(m.x, m.y)).length;
}

function computeSeedSafety(game, blue) {
  const enemyPlayer = blue.player === 1 ? 2 : 1;
  const enemyBlue = game.getBlue(enemyPlayer);
  if (!enemyBlue) return 2; // enemy Blue is off the board (mid-Reforge) — safe
  const specialsLeft = 2 - enemyBlue.specialsUsed.length;
  const dist = Math.abs(enemyBlue.x - blue.x) + Math.abs(enemyBlue.y - blue.y);
  if (specialsLeft > 0 && dist <= 6) return 0;
  if (specialsLeft > 0 || dist <= 8) return 1;
  return 2;
}

const HINT_QUALIFIER = { 0: 'risky', 1: 'playable', 2: 'safe' };

// ============================================================
//  MODAL UI (with Coach glow and destination highlight)
// ============================================================

export function openKonrehModal(netConfig = null) {
  const existing = document.getElementById('konreh-modal');
  if (existing) existing._dispose?.();
  document.getElementById('konreh-style')?.remove();

  // ---- Injected styles ----
  const style = document.createElement('style');
  style.id = 'konreh-style';
  style.textContent = `
    #konreh-modal * { box-sizing: border-box; }
    #konreh-modal { --gold:#d4af37; --bg:#14151c; --panel:#1b1c26; --line:#2c2d3a;
                    --ink:#e8e6df; --muted:#9a9aa8; }
    #konreh-modal .kr-btn { background:#2a2b38; color:#e8e6df; border:1px solid #3a3b4a;
                    padding:7px 14px; border-radius:6px; cursor:pointer; font-size:13px;
                    transition: background .15s ease; }
    #konreh-modal .kr-btn:hover { background:#34364a; }
    #konreh-modal .kr-btn.primary { background:var(--gold); color:#1a1400; border-color:var(--gold); font-weight:600; }
    #konreh-modal .kr-btn.primary:hover { background:#e6c250; }
    #konreh-modal .kr-choice { display:block; width:100%; text-align: start; margin-bottom:6px; }
    #konreh-modal .kr-badge { display:inline-block; font-size:11px; padding:1px 6px; border-radius:10px;
                    background:#2a2b38; color:var(--muted); margin-inline-start:6px; }
    #konreh-modal .kr-log { font-family: ui-monospace, Menlo, Consolas, monospace; font-size:11.5px;
                    line-height:1.55; color:#b9b8c8; }
    #konreh-modal .kr-log .p1 { color:#e9c46a; }
    #konreh-modal .kr-log .p2 { color:#e18a95; }
    #konreh-modal .kr-scroll::-webkit-scrollbar { width:8px; }
    #konreh-modal .kr-scroll::-webkit-scrollbar-thumb { background:#3a3b4a; border-radius:4px; }
    #konreh-modal .kr-coach-tip { background:#1a2a1a; border-inline-start: 3px solid #4ecdc4; padding: 6px 10px; border-radius: 4px; font-size: 12px; color: #b8e6e0; margin-top: 6px; }
  `;
  document.head.appendChild(style);

  // ---- Inline editor screen (not a pop-up) ----
  const modal = document.createElement('div');
  modal.id = 'konreh-modal';
  modal.className = 'editor-screen-host';
  modal.style.cssText = `
    display: flex; align-items: center; justify-content: flex-start;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 16px 0;
  `;

  let konrehHiddenSiblings = null;
  let aiTimer = null;
  const thinker = createThinker();
  let disposed = false;
  const closeKonrehModal = () => {
    hideOutcomeOverlay();
    disposed = true;
    clearTimeout(aiTimer);
    thinker.stop();
    wideScreen.removeEventListener('change', placePanels);
    stopCoachAnimation();
    style.remove();
    modal.remove();
    if (konrehHiddenSiblings) {
      konrehHiddenSiblings.forEach(ch => { ch.style.display = ''; });
      konrehHiddenSiblings = null;
    }
  };

  modal._dispose = closeKonrehModal;
  const content = document.createElement('div');
  content.className = 'kr-game-content';
  content.style.cssText = `
    background: var(--panel); border: 1px solid var(--line); border-radius: 12px;
    padding: 20px; display: flex; gap: 20px; max-width: 980px; width: 100%; color: var(--ink);
    box-shadow: 0 20px 60px rgba(0,0,0,0.5); max-height: 92vh; overflow: auto; flex-wrap: wrap;
  `;

  // ---- Game column ----
  const gameArea = document.createElement('div');
  gameArea.className = 'kr-game-column';
  gameArea.style.cssText = 'flex: 1 1 480px; display: flex; flex-direction: column; align-items: center; min-width: 340px;';

  // Title row with close button
  const titleRow = document.createElement('div');
  titleRow.style.cssText = 'width:100%; display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;';
  const title = document.createElement('h2');
  title.textContent = i18nText("feature.kon-reh.konReh", null, "Kon'reh");
  title.style.cssText = 'color: var(--gold); margin:0; font-size:20px; letter-spacing:0.02em;';
  const subtitle = document.createElement('span');
  subtitle.textContent = i18nText("feature.kon-reh.apexSanctumAndReforge", null, "Apex, Sanctum, and Reforge");
  subtitle.style.cssText = 'color: var(--muted); font-size:12px;';
  title.style.lineHeight = '1.2';
  const titleWrap = document.createElement('div');
  titleWrap.appendChild(title);
  titleWrap.appendChild(subtitle);
  titleRow.appendChild(titleWrap);

  const closeBtnTop = document.createElement('button');
  closeBtnTop.className = 'kr-btn';
  closeBtnTop.textContent = i18nText("feature.kon-reh.backToGames", null, "Back to games");
  closeBtnTop.title = 'Close';
  closeBtnTop.setAttribute('aria-label','Back to game library');
  closeBtnTop.onclick = () => { stopCoachAnimation(); closeKonrehModal(); };
  titleRow.appendChild(closeBtnTop);
  gameArea.appendChild(titleRow);

  // ---- Setup screen (choose mode) ----
  const setupScreen = document.createElement('div');
  setupScreen.className = 'kr-setup';
  setupScreen.style.cssText = 'width:100%; display:flex; flex-direction:column; align-items:center; gap:14px; padding: 18px 0 8px;';

  const setupIntro = document.createElement('div');
  setupIntro.style.cssText = 'text-align:center; color:var(--muted); font-size:13px;';
  setupIntro.textContent = i18nText("feature.kon-reh.chooseHowToPlay", null, "Choose how to play.");
  setupScreen.appendChild(setupIntro);

  const modeRow = document.createElement('div');
  modeRow.className = 'kr-mode-row';
  modeRow.style.cssText = 'display:flex; gap:10px;';
  const twoPlayerBtn = document.createElement('button');
  twoPlayerBtn.className = 'kr-btn primary';
  twoPlayerBtn.textContent = i18nText("feature.kon-reh.twoPlayers", null, "👥 Two Players");
  const vsAiBtn = document.createElement('button');
  vsAiBtn.className = 'kr-btn';
  vsAiBtn.textContent = i18nText("feature.kon-reh.vsComputer", null, "🤖 vs Computer");
  modeRow.appendChild(twoPlayerBtn);
  modeRow.appendChild(vsAiBtn);
  setupScreen.appendChild(modeRow);

  // ---- Coach Mode panel (always visible) ----
  const coachPanel = document.createElement('div');
  coachPanel.style.cssText = 'width:100%; max-width:460px; display:flex; flex-direction:column; gap:8px; align-items:center; padding: 4px 0;';
  const coachToggleRow = document.createElement('div');
  coachToggleRow.style.cssText = 'display:flex; align-items:center; gap:8px; font-size:12px; color:var(--muted);';
  const coachCheck = document.createElement('input');
  coachCheck.type = 'checkbox';
  coachCheck.id = 'kr-coach-toggle';
  const coachLabelEl = document.createElement('label');
  coachLabelEl.htmlFor = 'kr-coach-toggle';
  coachLabelEl.style.cursor = 'pointer';
  coachLabelEl.textContent = i18nText("feature.kon-reh.coachModeLiveMoveSuggestionsTeaching", null, "💡 Coach Mode — live move suggestions & teaching");
  coachToggleRow.appendChild(coachCheck);
  coachToggleRow.appendChild(coachLabelEl);
  coachPanel.appendChild(coachToggleRow);

  const coachSchoolRow = document.createElement('div');
  coachSchoolRow.style.cssText = 'display:flex; align-items:center; gap:8px; font-size:12px; color:var(--muted);';
  const coachSchoolLabel = document.createElement('span');
  coachSchoolLabel.textContent = i18nText("feature.kon-reh.coachedBy", null, "Coached by:");
  const coachSchoolSelect = document.createElement('select');
  coachSchoolSelect.id = 'kr-coach-school';
  coachSchoolSelect.setAttribute('aria-label','Coach school');
  coachSchoolSelect.disabled = true;
  coachSchoolSelect.style.cssText = 'background:#101119; color:var(--ink); border:1px solid var(--line); border-radius:6px; padding:5px 8px; font-size:12px;';
  Object.entries(SCHOOLS).forEach(([id, school]) => {
    const opt = document.createElement('option');
    opt.value = id;
    opt.textContent = i18nText("feature.kon-reh.valueValue", { value0: school.name, value1: school.tagline }, "{{value0}} — {{value1}}");
    coachSchoolSelect.appendChild(opt);
  });
  coachSchoolRow.appendChild(coachSchoolLabel);
  coachSchoolRow.appendChild(coachSchoolSelect);
  coachPanel.appendChild(coachSchoolRow);

  coachCheck.addEventListener('change', () => {
    coachSchoolSelect.disabled = !coachCheck.checked;
  });

  setupScreen.appendChild(coachPanel);

  // ---- School selection panel (hidden until vs AI clicked) ----
  const schoolPanel = document.createElement('div');
  schoolPanel.style.cssText = 'width:100%; max-width:460px; display:none; flex-direction:column; gap:12px; align-items:center;';
  setupScreen.appendChild(schoolPanel);

  const schoolLabel = document.createElement('div');
  schoolLabel.style.cssText = 'color:var(--gold); font-size:12px; font-weight:700; letter-spacing:0.04em; text-transform:uppercase; align-self:flex-start;';
  schoolLabel.textContent = i18nText("feature.kon-reh.chooseASchool", null, "Choose a School");
  schoolPanel.appendChild(schoolLabel);

  const schoolGrid = document.createElement('div');
  schoolGrid.className = 'kr-school-grid';
  schoolGrid.style.cssText = 'display:grid; grid-template-columns:1fr 1fr; gap:8px; width:100%;';
  schoolPanel.appendChild(schoolGrid);

  let chosenSchool = 'ykrul';
  let chosenAiPlayer = 2;
  let aiDepth = 3; // default medium
  let coachMode = false;
  let coachSchoolId = 'ykrul';
  const schoolCards = {};
  Object.entries(SCHOOLS).forEach(([id, school]) => {
    const card = document.createElement('button');
    card.className = 'kr-btn';
    card.setAttribute('aria-pressed', String(id === chosenSchool));
    card.style.cssText = 'text-align: start; padding:10px 12px; display:flex; flex-direction:column; gap:3px; border:1px solid #3a3b4a;';
    card.innerHTML = `<div style="font-weight:700; color:var(--gold);">${school.name}</div><div style="font-size:11px; color:var(--muted); font-weight:400;">${school.tagline}</div>`;
    card.onclick = () => {
      chosenSchool = id;
      Object.values(schoolCards).forEach(c => c.style.borderColor = '#3a3b4a');
      Object.values(schoolCards).forEach(c => c.setAttribute('aria-pressed', String(c === card)));
      card.style.borderColor = 'var(--gold)';
    };
    schoolGrid.appendChild(card);
    schoolCards[id] = card;
  });
  schoolCards[chosenSchool].style.borderColor = 'var(--gold)';

  // Depth selector
  const depthRow = document.createElement('div');
  depthRow.className='kr-depth-row';
  depthRow.style.cssText = 'display:flex; gap:16px; align-items:center; font-size:12px; color:var(--muted); width:100%; justify-content:center; padding:4px 0;';
  depthRow.innerHTML = `
    <span style="font-weight:600;">Difficulty:</span>
    <label><input type="radio" name="kr-depth" value="2"> Easy</label>
    <label><input type="radio" name="kr-depth" value="3" checked> Medium</label>
    <label><input type="radio" name="kr-depth" value="4"> Hard</label>
    <label><input type="radio" name="kr-depth" value="5"> Expert</label>
  `;
  schoolPanel.appendChild(depthRow);

  // Side selection for AI
  const sideRow = document.createElement('div');
  sideRow.style.cssText = 'display:flex; align-items:center; gap:8px; font-size:12px; color:var(--muted); flex-wrap:wrap; justify-content:center;';
  const sideLabel = document.createElement('span');
  sideLabel.textContent = i18nText("feature.kon-reh.computerPlays", null, "Computer plays:");
  const p1SideBtn = document.createElement('button');
  p1SideBtn.className = 'kr-btn';
  p1SideBtn.textContent = i18nText("feature.kon-reh.player1First", null, "Player 1 (first)");
  const p2SideBtn = document.createElement('button');
  p2SideBtn.className = 'kr-btn primary';
  p2SideBtn.textContent = i18nText("feature.kon-reh.player2SecondOpeningDoubleMove", null, "Player 2 (second, opening double-move)");
  p1SideBtn.onclick = () => { chosenAiPlayer = 1; p1SideBtn.className = 'kr-btn primary'; p2SideBtn.className = 'kr-btn'; };
  p2SideBtn.onclick = () => { chosenAiPlayer = 2; p2SideBtn.className = 'kr-btn primary'; p1SideBtn.className = 'kr-btn'; };
  sideRow.appendChild(sideLabel);
  sideRow.appendChild(p1SideBtn);
  sideRow.appendChild(p2SideBtn);
  schoolPanel.appendChild(sideRow);

  const startBtn = document.createElement('button');
  startBtn.className = 'kr-btn primary';
  startBtn.textContent = i18nText("feature.kon-reh.startGame", null, "▶ Start Game");
  startBtn.style.cssText = 'margin-top:4px;';
  schoolPanel.appendChild(startBtn);

  gameArea.appendChild(setupScreen);

  // ---- Board container (hidden until game starts) ----
  const boardContainer = document.createElement('div');
  boardContainer.style.cssText = 'width:100%; display:none; flex-direction:column; align-items:center;';

  const canvas = document.createElement('canvas');
  canvas.width = 520; canvas.height = 520;
  canvas.className = 'kr-board';
  canvas.style.cssText = 'border: 1px solid var(--line); background: #0c0d12; cursor: pointer; border-radius: 8px;';
  boardContainer.appendChild(canvas);

  const statusDiv = document.createElement('div');
  statusDiv.style.cssText = 'font-size: 13.5px; color: var(--ink); text-align: center; font-weight:600;';
  statusDiv.className = 'kr-status';
  statusDiv.setAttribute('role','status');
  boardContainer.insertBefore(statusDiv,canvas);
  const moveGuide = document.createElement('div');
  moveGuide.className = 'kr-move-guide';
  moveGuide.setAttribute('aria-live', 'polite');
  boardContainer.insertBefore(moveGuide,canvas);

  // Coach tip div – shows the suggestion and also the selected piece coordinates
  const coachTipDiv = document.createElement('div');
  coachTipDiv.className = 'kr-coach-tip';
  coachTipDiv.textContent = i18nText("feature.kon-reh.coachWillSuggestMovesWhenItS", null, "💡 Coach will suggest moves when it's your turn.");
  coachTipDiv.style.display = 'none';
  boardContainer.appendChild(coachTipDiv);

  // Info grid for stats
  const infoGrid = document.createElement('div');
  infoGrid.style.cssText = 'width:100%; display:none; grid-template-columns:1fr 1fr; gap:8px; font-size:12px;';

  // Choice panel (for multiple moves on same square)
  const choicePanel = document.createElement('div');
  choicePanel.className = 'kr-choices';
  choicePanel.style.cssText = 'width:100%; display:none;';

  // Controls row
  const controlsRow = document.createElement('div');
  controlsRow.style.cssText = 'width:100%; display:flex; gap:8px; margin-top:14px; justify-content:center;';
  const resetBtn = document.createElement('button');
  resetBtn.className = 'kr-btn';
  resetBtn.textContent = i18nText("feature.kon-reh.newGame", null, "🔄 New Game");
  controlsRow.appendChild(resetBtn);
  boardContainer.appendChild(controlsRow);

  gameArea.appendChild(boardContainer);

  // ---- Sidebar ----
  const sidebar = document.createElement('div');
  sidebar.className='kr-game-sidebar';
  sidebar.style.cssText = 'flex: 1 1 260px; min-width:240px; display: flex; flex-direction: column; gap: 12px; max-height: 84vh;';

  const logHeader = document.createElement('div');
  logHeader.textContent = i18nText("feature.kon-reh.moveLog", null, "Move Log");
  logHeader.style.cssText = 'color:var(--gold); font-size:12px; font-weight:700; letter-spacing:0.04em; text-transform:uppercase;';
  sidebar.appendChild(logHeader);

  const logDiv = document.createElement('div');
  logDiv.className = 'kr-log kr-scroll';
  logDiv.style.cssText = 'background:#101119; border:1px solid var(--line); border-radius:6px; padding:8px 10px; height:150px; overflow-y:auto;';
  sidebar.appendChild(logDiv);

  const talkHeader = document.createElement('div');
  talkHeader.style.cssText = 'display:flex; justify-content:space-between; align-items:center; cursor:pointer; user-select:none;';
  talkHeader.innerHTML = `<span style="color:var(--gold); font-size:12px; font-weight:700; letter-spacing:0.04em; text-transform:uppercase;">Table Talk</span><span id="kr-talk-caret" style="color:var(--muted); font-size:11px;">▸ show</span>`;
  sidebar.appendChild(talkHeader);

  const talkBody = document.createElement('div');
  talkBody.style.cssText = 'display:none; flex-direction:column; gap:6px;';
  sidebar.appendChild(talkBody);

  const talkLog = document.createElement('div');
  talkLog.className = 'kr-log kr-scroll';
  talkLog.style.cssText = 'background:#101119; border:1px solid var(--line); border-radius:6px; padding:8px 10px; height:90px; overflow-y:auto; font-size:11.5px;';
  talkBody.appendChild(talkLog);

  const talkInputRow = document.createElement('div');
  talkInputRow.style.cssText = 'display:flex; gap:6px;';
  const talkInput = document.createElement('input');
  talkInput.type = 'text';
  talkInput.placeholder = 'Say something…';
  talkInput.maxLength = 140;
  talkInput.style.cssText = 'flex:1; min-width:0; background:#101119; border:1px solid var(--line); border-radius:6px; padding:6px 8px; color:var(--ink); font-size:12px;';
  const talkSendBtn = document.createElement('button');
  talkSendBtn.className = 'kr-btn';
  talkSendBtn.textContent = i18nText("feature.kon-reh.send", null, "Send");
  talkInputRow.appendChild(talkInput);
  talkInputRow.appendChild(talkSendBtn);
  talkBody.appendChild(talkInputRow);

  let talkOpen = false;
  const talkCaret = talkHeader.querySelector('#kr-talk-caret');
  talkHeader.addEventListener('click', () => {
    talkOpen = !talkOpen;
    talkBody.style.display = talkOpen ? 'flex' : 'none';
    talkCaret.textContent = talkOpen ? '▾ hide' : '▸ show';
  });

  const rulesHeader = document.createElement('div');
  rulesHeader.textContent = i18nText("feature.kon-reh.quickRules", null, "Quick Rules");
  rulesHeader.style.cssText = 'color:var(--gold); font-size:12px; font-weight:700; letter-spacing:0.04em; text-transform:uppercase; margin-top:4px;';
  sidebar.appendChild(rulesHeader);

  const rulesDiv = document.createElement('div');
  rulesDiv.className = 'kr-scroll';
  rulesDiv.style.cssText = 'font-size: 12px; line-height: 1.55; overflow-y: auto; background: #101119; padding: 10px 12px; border-radius: 6px; border: 1px solid var(--line); flex:1;';
  rulesDiv.innerHTML = getRulesText();
  const rulesDisclosure = document.createElement('details');
  const rulesSummary = document.createElement('summary');
  rulesSummary.textContent = i18nText("feature.kon-reh.rulesPieceReference", null, "Rules & piece reference");
  rulesSummary.style.cssText = 'cursor:pointer;color:var(--gold);padding:10px 0;font-weight:600;';
  rulesDisclosure.append(rulesSummary,rulesDiv);
  rulesHeader.remove();
  sidebar.appendChild(rulesDisclosure);

  // Beside the board there's room for the choices, the coach and the numbers at the top of
  // the sidebar. In one column, choices go right under the board you just tapped.
  const wideScreen = window.matchMedia('(min-width: 821px)');
  function placePanels() {
    if (wideScreen.matches) sidebar.prepend(choicePanel, coachTipDiv, infoGrid);
    else { canvas.after(choicePanel, coachTipDiv); sidebar.prepend(infoGrid); }
  }
  placePanels();
  wideScreen.addEventListener('change', placePanels);

  content.appendChild(gameArea);
  content.appendChild(sidebar);
  modal.appendChild(content);
  const konrehHost = document.getElementById('app-content') || document.body;
  konrehHiddenSiblings = Array.from(konrehHost.children);
  konrehHiddenSiblings.forEach(ch => { ch.style.display = 'none'; });
  konrehHost.appendChild(modal);
  window.scrollTo({ top: 0 });

  // ---- Game Engine & UI state ----
  const ctx = canvas.getContext('2d');
  const scale = 29;
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;

  let game = new KonrehEngine();
  let selectedPiece = null;
  let validMoves = [];
  let pendingChoice = null;
  let aiConfig = null;      // { schoolId, player, depth }
  let aiThinking = false;
  let outcomeGame = null;

  // Coach: a cached { piece, move } suggestion, keyed off the current
  // game state so we only re-run the search when something actually
  // changed, plus a rAF handle so the on-screen arrow can pulse smoothly
  // without re-searching every frame.
  let coachHint = null;
  let coachHintKey = null;
  let coachThinking = false;
  let coachAnimHandle = null;

  const isNetworked = !!netConfig;
  const localPlayer = netConfig ? netConfig.localPlayer : null;
  let localSeq = 0;

  // ---- Helper functions ----
  function pieceTitle(piece) {
    if (aiConfig && aiConfig.player === piece.player && PIECE_TITLES[aiConfig.schoolId]) {
      return PIECE_TITLES[aiConfig.schoolId][piece.type];
    }
    return TYPE_NAME[piece.type];
  }

  function log(html) {
    const line = document.createElement('div');
    line.innerHTML = html;
    logDiv.appendChild(line);
    logDiv.scrollTop = logDiv.scrollHeight;
  }

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function talkLine(html) {
    const line = document.createElement('div');
    line.innerHTML = html;
    talkLog.appendChild(line);
    talkLog.scrollTop = talkLog.scrollHeight;
  }

  function sendTalk(text) {
    text = (text || '').trim();
    if (!text) return;
    const who = isNetworked ? `Player ${localPlayer}` : 'You';
    talkLine(`<span class="p${isNetworked ? localPlayer : game.turn}">${who}</span>: ${escapeHtml(text)}`);
    talkInput.value = '';
    if (isNetworked && netConfig.onLocalChat) netConfig.onLocalChat(text);
  }

  talkSendBtn.addEventListener('click', () => sendTalk(talkInput.value));
  talkInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendTalk(talkInput.value);
  });

  function beginGame() {
    clearTimeout(aiTimer);
    thinker.cancel();
    game = new KonrehEngine();
    selectedPiece = null; validMoves = []; pendingChoice = null; aiThinking = false;
    coachHint = null; coachHintKey = null;
    logDiv.innerHTML = '';
    setupScreen.style.display = 'none';
    boardContainer.style.display = 'flex';
    coachTipDiv.style.display = coachMode ? 'block' : 'none';
    if (aiConfig) {
      const depthLabel = aiConfig.depth === 2 ? 'Easy' : aiConfig.depth === 3 ? 'Medium' : aiConfig.depth === 4 ? 'Hard' : 'Expert';
      log(`<i>Game started — vs computer (${SCHOOLS[aiConfig.schoolId].name}, ${depthLabel}).</i>`);
      const opening = TABLE_TALK_OPENING[aiConfig.schoolId];
      if (opening) talkLine(`<i style="color:var(--muted);">${SCHOOLS[aiConfig.schoolId].name}: "${opening}"</i>`);
    } else {
      log('<i>Game started — Player 1 to move.</i>');
    }
    render();
    maybeTriggerAiMove();
  }

  function maybeTriggerAiMove() {
    if (!aiConfig || game.winner || aiThinking) return;
    const activePlayer = game.pendingReforge ? game.pendingReforge.player : game.turn;
    if (activePlayer !== aiConfig.player) return;

    aiThinking = true;
    statusDiv.textContent = i18nText("feature.kon-reh.valueIsThinking", { value0: SCHOOLS[aiConfig.schoolId].name }, "{{value0}} is thinking…");
    aiTimer = setTimeout(async () => {
      if (disposed || !modal.isConnected) return;
      if (game.winner) { aiThinking = false; render(); return; }
      if (game.pendingReforge) {
        const player = game.pendingReforge.player;
        const reforgeDepth = aiConfig.depth <= 2 ? 1 : aiConfig.depth === 3 ? 2 : aiConfig.depth === 4 ? 3 : 4;
        const opt = await thinker.think({ kind: 'reforge', schoolId: aiConfig.schoolId, depth: reforgeDepth }, game);
        if (disposed || !modal.isConnected) return;
        if (opt) {
          game.resolveReforge(opt.key);
          log(`<span class="p${player}">P${player} (${SCHOOLS[aiConfig.schoolId].name})</span> Reforge → <b>${opt.label}</b>`);
        }
        aiThinking = false;
        render();
        maybeTriggerAiMove();
        return;
      }
      const player = game.turn;
      // FIX: "the endgame needs refinement" — a fixed search depth can be
      // too shallow to actually see the Reforge path once a Blue is down
      // (the enemy Home Apex can be up to 14 squares away, and the
      // per-square Reforge-proximity gradient in evaluate() only steers
      // the search toward it if the search is deep enough to notice it
      // moving). Search one ply deeper, capped at 5, whenever either
      // Blue is dead so the AI reliably finds/commits to the beeline.
      const isReforgeRace = !game.blueAlive[1] || !game.blueAlive[2];
      const moveDepth = isReforgeRace ? Math.min(5, aiConfig.depth + 1) : aiConfig.depth;
      const cand = await thinker.think({ kind: 'move', player, schoolId: aiConfig.schoolId, depth: moveDepth }, game);
      if (disposed || !modal.isConnected) return;
      aiThinking = false;
      if (!cand) { render(); return; }
      const piece = game.pieces.find(p => p.id === cand.pieceId);
      executeMove(cand.move, piece);
    }, 450);
  }

  // ---- Coordinate conversions ----
  function gridToScreen(x, y) {
    return { sx: cx + (x - y) * scale, sy: cy + (x + y - 7) * scale };
  }
  function screenToGrid(sx, sy) {
    const dx = (sx - cx) / scale, dy = (sy - cy) / scale;
    return { x: Math.round((dx + dy + 7) / 2), y: Math.round((dy - dx + 7) / 2) };
  }

  // ---- Drawing helpers ----
  function diamondPath(x, y) {
    const { sx, sy } = gridToScreen(x, y);
    ctx.beginPath();
    ctx.moveTo(sx, sy - scale);
    ctx.lineTo(sx + scale, sy);
    ctx.lineTo(sx, sy + scale);
    ctx.lineTo(sx - scale, sy);
    ctx.closePath();
  }

  function drawCell(x, y, fill, edge) {
    diamondPath(x, y);
    ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = edge || '#2c2d3a'; ctx.lineWidth = 1; ctx.stroke();
  }

  function drawHighlight(x, y, color, dashed) {
    diamondPath(x, y);
    ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    if (dashed) ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawLabel(x, y, text, color) {
    const { sx, sy } = gridToScreen(x, y);
    ctx.fillStyle = color || 'rgba(255,255,255,0.35)';
    ctx.font = '9px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, sx, sy);
  }

  function drawPiece(p) {
    const { sx, sy } = gridToScreen(p.x, p.y);
    const isP1 = p.player === 1;
    const resolvedFill = isP1 ? '#e9c46a' : '#c1495a';
    const resolvedEdge = isP1 ? '#5c4413' : '#5c1c26';
    const resolvedText = isP1 ? '#241a05' : '#fbeee9';

    if (p.type === 'blue') {
      ctx.beginPath();
      ctx.arc(sx, sy, scale * 0.82, 0, Math.PI * 2);
      ctx.strokeStyle = '#d4af37'; ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(sx, sy, scale * 0.6, 0, Math.PI * 2);
    ctx.fillStyle = resolvedFill;
    ctx.fill();
    ctx.strokeStyle = resolvedEdge;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = resolvedText;
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(TYPE_LABEL[p.type], sx, sy);

    if (p.rooted) {
      ctx.beginPath();
      ctx.arc(sx, sy, scale * 0.95, 0, Math.PI * 2);
      ctx.strokeStyle = '#888'; ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // ---- Small rounded label pill used by the coach overlay (e.g. "MOVE THIS", "TO HERE") ----
  function drawPillLabel(sx, sy, text, color) {
    ctx.save();
    ctx.font = 'bold 10px sans-serif';
    const paddingX = 6;
    const textWidth = ctx.measureText(text).width;
    const w = textWidth + paddingX * 2, h = 15;
    const rx = sx - w / 2, ry = Math.max(2, sy) - h / 2, r = 6;
    ctx.fillStyle = 'rgba(10,11,16,0.9)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rx + r, ry);
    ctx.arcTo(rx + w, ry, rx + w, ry + h, r);
    ctx.arcTo(rx + w, ry + h, rx, ry + h, r);
    ctx.arcTo(rx, ry + h, rx, ry, r);
    ctx.arcTo(rx, ry, rx + w, ry, r);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, sx, ry + h / 2 + 1);
    ctx.restore();
  }

  // ---- Coach overlay: one unambiguous "move THIS piece to HERE" visual —
  // a pulsing ring + tag on the source piece, a pulsing target + tag on
  // the destination square, and an arrow connecting the two so there's
  // never any doubt about which piece goes where. ----
  function drawCoachOverlay(hint, pulsePhase) {
    const { piece, move } = hint;
    const p = 0.7 + 0.3 * Math.sin(pulsePhase); // 0.4..1.0 pulse factor
    const from = gridToScreen(piece.x, piece.y);
    const to = gridToScreen(move.x, move.y);

    ctx.save();

    const dist = Math.hypot(to.sx - from.sx, to.sy - from.sy) || 1;
    const angle = Math.atan2(to.sy - from.sy, to.sx - from.sx);
    const trimStart = Math.min(scale * 0.85, dist * 0.3);
    const trimEnd = Math.min(scale * 1.05, dist * 0.3);
    const x1 = from.sx + Math.cos(angle) * trimStart, y1 = from.sy + Math.sin(angle) * trimStart;
    const x2 = to.sx - Math.cos(angle) * trimEnd, y2 = to.sy - Math.sin(angle) * trimEnd;

    // Connecting arrow shaft
    ctx.strokeStyle = `rgba(255,215,0,${0.5 + 0.35 * p})`;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.setLineDash([2, 7]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Arrowhead
    const headLen = Math.min(11 + 3 * p, dist * 0.22);
    ctx.fillStyle = `rgba(255,215,0,${0.55 + 0.4 * p})`;
    ctx.beginPath();
    ctx.moveTo(x2 + Math.cos(angle) * 5, y2 + Math.sin(angle) * 5);
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();

    // Source marker: pulsing gold ring around the piece to move
    ctx.shadowColor = '#ffd700';
    ctx.shadowBlur = 20 * p;
    ctx.beginPath();
    ctx.arc(from.sx, from.sy, scale * 0.88, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,215,0,${0.85 * p + 0.15})`;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.shadowBlur = 0;
    drawPillLabel(from.sx, from.sy - scale - 13, 'MOVE THIS', '#ffd700');

    // Destination marker: pulsing cyan target on the landing square
    ctx.shadowColor = '#4ecdc4';
    ctx.shadowBlur = 20 * p;
    diamondPath(move.x, move.y);
    ctx.strokeStyle = `rgba(78,205,196,${0.85 * p + 0.15})`;
    ctx.lineWidth = 3.5;
    ctx.setLineDash([4, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(to.sx, to.sy, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#4ecdc4';
    ctx.fill();
    drawPillLabel(to.sx, to.sy - scale - 13, 'TO HERE', '#4ecdc4');

    ctx.restore();
  }

  // ---- Coach hint: recompute only when the game state actually changed
  // (turn, move count, or coached school), never on every animation frame ----
  function updateCoachHint() {
    if (!coachMode) { coachHint = null; coachHintKey = null; return; }
    const isHumanTurn = !aiConfig || game.turn !== aiConfig.player;
    const isLocalTurn = !isNetworked || game.turn === localPlayer;
    if (game.winner || game.pendingReforge || aiThinking || !isHumanTurn || !isLocalTurn) {
      coachHint = null; coachHintKey = null;
      return;
    }
    const key = `${game.moveHistory.length}:${game.turn}:${coachSchoolId}`;
    if (key === coachHintKey) return; // this position has been asked about already
    coachHintKey = key;
    coachHint = null;
    coachThinking = true;
    // FIX: "the coach doesn't seem to understand the need to re-forge" —
    // the coach used to always search at a flat depth of 3, which is
    // often too shallow to see far enough toward the enemy Home Apex once
    // your own Blue is down (a Reforge run can be up to 14 squares).
    // Search one ply deeper during a Reforge race so the suggested move
    // actually commits to the beeline instead of defaulting to whatever
    // ordinary tactical move happens to look best 3 plies out.
    const isReforgeRace = !game.blueAlive[1] || !game.blueAlive[2];
    const coachDepth = isReforgeRace ? 4 : 3;
    thinker.think({ kind: 'move', player: game.turn, schoolId: coachSchoolId, depth: coachDepth }, game).then(result => {
      if (disposed || key !== coachHintKey) return; // the game has moved on
      coachThinking = false;
      const piece = result && game.pieces.find(p => p.id === result.pieceId);
      coachHint = piece ? { piece, move: result.move } : null;
      coachTipDiv.textContent = coachTipText();
      drawBoardOnly();
      syncCoachAnimation();
    });
  }

  function coachTipText() {
    if (!coachMode) return '💡 Coach will suggest moves when it\'s your turn.';
    const isHumanTurn = !aiConfig || game.turn !== aiConfig.player;
    const isLocalTurn = !isNetworked || game.turn === localPlayer;
    if (game.winner || game.pendingReforge || aiThinking || !isHumanTurn || !isLocalTurn) {
      return '⏳ Waiting for your turn...';
    }
    if (!coachHint) return coachThinking ? '🤔 The coach is looking at the board…' : '🤔 No strong suggestions available.';
    const { piece, move } = coachHint;
    const coachSchool = SCHOOLS[coachSchoolId] || SCHOOLS.ykrul;
    // FIX: "the coach doesn't seem to understand the need to re-forge" —
    // surface the Reforge race explicitly in the coach's own reasoning,
    // not just in its move choice, so a player watching the hint text
    // actually understands WHY the suggested move heads where it does.
    if (!game.blueAlive[game.turn]) {
      const turnsLeft = game.reforgeCountdown[game.turn];
      const enemyHome = game.enemyHomeApexOf(game.turn);
      const dist = Math.abs(move.x - enemyHome.x) + Math.abs(move.y - enemyHome.y);
      let urgent = `💡 ${coachSchool.name}: your Blue is down — Reforge race, ${turnsLeft} turn${turnsLeft === 1 ? '' : 's'} left. `;
      urgent += `Run the ${TYPE_NAME[piece.type]} at (${piece.x},${piece.y}) to (${move.x},${move.y})`;
      urgent += dist === 0
        ? ` — plants the banner on the enemy Home Apex right now!`
        : ` — ${dist} square${dist === 1 ? '' : 's'} left to the enemy Home Apex.`;
      return urgent;
    }
    let reason = `${coachSchool.name}: move the ${TYPE_NAME[piece.type]} at (${piece.x},${piece.y}) to (${move.x},${move.y})`;
    if (move.capture) {
      const target = game.pieces.find(p => p.id === move.targetId);
      if (target) reason += ` — captures ${TYPE_NAME[target.type]}!`;
    }
    if (move.special === 'S:D') reason += ` — Displacement (steps onto an adjacent enemy).`;
    if (move.special === 'S:H') reason += ` — Hop (jumps an adjacent enemy to the square beyond).`;
    if (piece.type === 'blue' && game.isCross(move.x, move.y) && !game.isCross(piece.x, piece.y)) {
      reason += ` — enters the Cross (up to 3 consecutive turns, then a 2‑turn ban).`;
    }
    if (piece.type === 'blue' && game.isSanctum(move.x, move.y)) reason += ` — lands on a Sanctum (may Seed a Green).`;
    if (piece.type !== 'blue') {
      const onwardLane = (game.lanesFor(piece.player).onward).some(([dx, dy]) => move.x === piece.x + dx * ONWARD_DIST[piece.type] && move.y === piece.y + dy * ONWARD_DIST[piece.type]);
      reason += onwardLane ? ` — full Onward distance (exact, no shorter stop allowed).` : ` — Homeward (chose to stop partway).`;
    }
    return `💡 ${reason}`;
  }

  // ---- Board drawing split into small pieces so the coach animation loop
  // can redraw just the canvas (fast) without touching DOM stats/log ----
  function drawBoardCells() {
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        let fill = ((x + y) % 2 === 0) ? '#1c1d28' : '#181923';
        if (game.isHomeApex(x, y, 1) || game.isHomeApex(x, y, 2)) fill = '#3a331a';
        if (game.isSanctum(x, y)) fill = '#173535';
        if (game.isCross(x, y)) fill = '#2c2818';
        drawCell(x, y, fill);
      }
    }
    drawLabel(0, 0, 'P1');
    drawLabel(7, 7, 'P2');
    drawLabel(0, 7, 'S');
    drawLabel(7, 0, 'S');
  }

  function drawSelectionHighlights() {
    if (!selectedPiece) return;
    const byKind = { slide: 'rgba(90,200,120,0.28)', capture: 'rgba(217,74,74,0.35)',
                     'special-d': 'rgba(180,110,230,0.35)', 'special-h': 'rgba(120,150,240,0.35)' };
    const grouped = {};
    for (const m of validMoves) {
      const key = `${m.x},${m.y}`;
      grouped[key] = grouped[key] || [];
      grouped[key].push(m);
    }
    for (const key in grouped) {
      const list = grouped[key];
      const [mx, my] = key.split(',').map(Number);
      const kind = moveKind(list[0]);
      drawHighlight(mx, my, byKind[kind] || 'rgba(255,255,255,0.2)', list.length > 1);
      if (list.length > 1) drawLabel(mx, my, `${list.length}`, '#fff');
    }
    diamondPath(selectedPiece.x, selectedPiece.y);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.stroke();
  }

  function drawAllPieces() {
    for (const p of game.pieces) if (p.isAlive) drawPiece(p);
  }

  function coachPulsePhase() { return Date.now() / 450; }

  function drawBoardOnly() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawBoardCells();
    drawSelectionHighlights();
    drawAllPieces();
    if (coachMode && coachHint) drawCoachOverlay(coachHint, coachPulsePhase());
  }

  // ---- Keeps the coach arrow gently pulsing via requestAnimationFrame,
  // WITHOUT re-running the AI search every frame (that only happens in
  // updateCoachHint, which is cached). Starts/stops itself as needed. ----
  function syncCoachAnimation() {
    const shouldAnimate = coachMode && !!coachHint && !game.winner;
    if (shouldAnimate && coachAnimHandle == null) {
      const tick = () => {
        if (!coachMode || !coachHint || game.winner) { coachAnimHandle = null; return; }
        drawBoardOnly();
        coachAnimHandle = requestAnimationFrame(tick);
      };
      coachAnimHandle = requestAnimationFrame(tick);
    } else if (!shouldAnimate && coachAnimHandle != null) {
      cancelAnimationFrame(coachAnimHandle);
      coachAnimHandle = null;
    }
  }

  function stopCoachAnimation() {
    if (coachAnimHandle != null) {
      cancelAnimationFrame(coachAnimHandle);
      coachAnimHandle = null;
    }
  }

  // ---- Main render function ----
  function render() {
    updateCoachHint();
    drawBoardOnly();
    renderStatus();
    syncCoachAnimation();

    // Update status with selected piece coords (if any)
    if (selectedPiece) {
      statusDiv.textContent += i18nText("feature.kon-reh.selectedValueValue", { value0: selectedPiece.x, value1: selectedPiece.y }, "  |  Selected: ({{value0}}, {{value1}})");
    }
    describeSquare();
    if (!game.winner) outcomeGame = null;
    if (game.winner && outcomeGame !== game) {
      outcomeGame = game;
      showOutcomeOverlay({
        ...konrehResult(game, isNetworked ? localPlayer : aiConfig ? (aiConfig.player === 1 ? 2 : 1) : null),
        buttons: [
          ...(!isNetworked ? [{ label: 'New contest', primary: true, onClick: () => resetBtn.click() }] : []),
          { label: 'Back to games', onClick: closeKonrehModal },
        ],
      });
    }
    const waiting = (aiConfig && game.turn === aiConfig.player) || (isNetworked && game.turn !== localPlayer);
    moveGuide.textContent = game.winner ? 'Match complete. Review the log or start a new game.'
      : game.pendingReforge ? 'Reforge: choose a return square from the options below.'
      : waiting ? 'Your opponent is considering their move.'
      : selectedPiece ? `${TYPE_LABEL[selectedPiece.type]} · onward exactly ${ONWARD_DIST[selectedPiece.type]}, homeward up to ${HOMEWARD_DIST[selectedPiece.type]}. ${validMoves.length ? 'Choose a highlighted destination.' : 'No legal moves here — choose another piece.'}`
      : 'Select one of your pieces to reveal legal moves. In the opening, try an outer Red.';
  }

  // ---- Status rendering (DOM only — drawing happens in drawBoardOnly) ----
  function renderStatus() {
    let statusText = game.getStatus();
    if (aiConfig && !game.winner && !game.pendingReforge && game.turn === aiConfig.player) {
      statusText = statusText.replace(`Player ${game.turn}'s Turn`, `Player ${game.turn}'s Turn (${SCHOOLS[aiConfig.schoolId].name})`);
    }
    statusDiv.textContent = statusText;

    coachTipDiv.style.display = coachMode ? 'block' : 'none';
    coachTipDiv.textContent = coachTipText();

    infoGrid.innerHTML = '';
    infoGrid.style.display = 'grid';
    const addStat = (label, value, cls) => {
      const box = document.createElement('div');
      box.style.cssText = 'background:#101119; border:1px solid var(--line); border-radius:6px; padding:6px 8px;';
      box.innerHTML = `<div style="color:var(--muted); font-size:10px; text-transform:uppercase; letter-spacing:0.04em;">${label}</div>
                        <div style="margin-top:2px; font-weight:600;" class="${cls || ''}">${value}</div>`;
      infoGrid.appendChild(box);
    };

    if (!game.winner && !game.pendingReforge) {
      const activeBlue = game.getBlue(game.turn);
      const turnLabel = (aiConfig && game.turn === aiConfig.player)
        ? `Player ${game.turn} (${SCHOOLS[aiConfig.schoolId].name})`
        : `Player ${game.turn}`;
      addStat('Turn', turnLabel);
      addStat('Green Pool', `${game.greenCount} / 6`);
      if (activeBlue) {
        addStat('Cross Stay', `${activeBlue.crossStays} / 3${activeBlue.crossExclusion ? ` (excl ${activeBlue.crossExclusion})` : ''}`);
        addStat('Specials Used', activeBlue.specialsUsed.length ? activeBlue.specialsUsed.join(', ') : 'none');

        const nearCross = game.isCross(activeBlue.x, activeBlue.y) ||
          game.getValidMoves(activeBlue.id).some(m => game.isCross(m.x, m.y));
        if (nearCross) {
          const xs = computeExitCertainty(game, activeBlue);
          addStat('Exit Certainty (XS)', `${xs} — ${HINT_QUALIFIER[Math.min(xs, 2)]}`);
        }
        if (game.isSanctum(activeBlue.x, activeBlue.y)) {
          const ssi = computeSeedSafety(game, activeBlue);
          addStat('Seed Safety (SSI)', `${ssi} — ${HINT_QUALIFIER[ssi]}`);
        }
      }
      if (!game.blueAlive[1]) addStat('P1 Reforge', `${game.reforgeCountdown[1]} turns left`);
      if (!game.blueAlive[2]) addStat('P2 Reforge', `${game.reforgeCountdown[2]} turns left`);
    }

    // Reforge choice panel
    if (game.pendingReforge) {
      choicePanel.style.display = 'block';
      const isAiReforge = aiConfig && game.pendingReforge.player === aiConfig.player;
      const isRemoteReforge = isNetworked && game.pendingReforge.player !== localPlayer;
      if (isAiReforge) {
        choicePanel.innerHTML = `<div style="color:var(--gold); font-weight:700; text-align:center;">
            ${SCHOOLS[aiConfig.schoolId].name} is choosing where Blue returns…</div>`;
      } else if (isRemoteReforge) {
        choicePanel.innerHTML = `<div style="color:var(--gold); font-weight:700; text-align:center;">
            Player ${game.pendingReforge.player} is choosing where Blue returns…</div>`;
      } else {
        choicePanel.innerHTML = `<div style="color:var(--gold); font-weight:700; margin-bottom:8px; text-align:center;">
            Player ${game.pendingReforge.player}: choose where Blue returns</div>`;
        for (const opt of game.pendingReforge.options) {
          const btn = document.createElement('button');
          btn.className = 'kr-btn primary kr-choice';
          btn.textContent = opt.label;
          btn.onclick = () => {
            const player = game.pendingReforge.player;
            game.resolveReforge(opt.key);
            log(`<span class="p${player}">P${player}</span> Reforge → <b>${opt.label}</b>`);
            selectedPiece = null; validMoves = [];
            choicePanel.style.display = 'none';
            localSeq++;
            if (isNetworked && netConfig.onLocalReforge) netConfig.onLocalReforge(opt.key, localSeq);
            render();
            maybeTriggerAiMove();
          };
          choicePanel.appendChild(btn);
        }
      }
    } else if (!pendingChoice) {
      choicePanel.style.display = 'none';
      choicePanel.innerHTML = '';
    }

    if (pendingChoice) {
      choicePanel.style.display = 'block';
      choicePanel.innerHTML = `<div style="color:var(--gold); font-weight:700; margin-bottom:8px; text-align:center;">
          Multiple moves to (${pendingChoice.x},${pendingChoice.y}) — choose one</div>`;
      for (const mv of pendingChoice.moves) {
        const btn = document.createElement('button');
        btn.className = 'kr-btn choice-btn kr-choice';
        btn.textContent = describeMove(game, selectedPiece, mv, pieceTitle);
        btn.onclick = () => { executeMove(mv); };
        choicePanel.appendChild(btn);
      }
      const cancel = document.createElement('button');
      cancel.className = 'kr-btn kr-choice';
      cancel.textContent = i18nText("feature.kon-reh.cancel", null, "Cancel");
      cancel.onclick = () => { pendingChoice = null; render(); };
      choicePanel.appendChild(cancel);
    }
  }

  // ---- Execute a move ----
  function executeMove(move, movingPiece, moveOpts = {}) {
    const { isRemote = false } = moveOpts;
    const piece = movingPiece || selectedPiece;
    const player = piece.player;
    const greenBefore = game.greenCount;
    const blueAliveBefore = { 1: game.blueAlive[1], 2: game.blueAlive[2] };

    game.makeMove(piece.id, move);

    const isAiMove = aiConfig && aiConfig.player === player;
    const schoolTag = isAiMove ? ` <span class="kr-badge">${SCHOOLS[aiConfig.schoolId].name}</span>` : '';
    const moverName = isAiMove ? pieceTitle(piece) : TYPE_LABEL[piece.type];
    let entry = `<span class="p${player}">P${player} ${moverName}</span>${schoolTag} ${describeMove(game, piece, move, pieceTitle)}`;
    if (game.greenCount > greenBefore) entry += ' <span class="kr-badge">Seed</span>';
    const blueJustCaptured = blueAliveBefore[player === 1 ? 2 : 1] && !game.blueAlive[player === 1 ? 2 : 1];
    if (blueJustCaptured) {
      entry += ' <span class="kr-badge">Blue captured!</span>';
    }
    if (game.pendingReforge) entry += ' <span class="kr-badge">Banner planted</span>';
    entry += ` ${stateTags(game, player)}`;
    log(entry);

    if (isAiMove) {
      // Capturing the enemy Blue is the biggest moment in the game — always
      // say something, and prefer a dedicated line if the School has one.
      if (blueJustCaptured) {
        talkLine(`<i style="color:var(--muted);">${SCHOOLS[aiConfig.schoolId].name}: "${randomSaying(aiConfig.schoolId)}"</i>`);
      } else if ((move.capture || move.special) && Math.random() < 0.35) {
        talkLine(`<i style="color:var(--muted);">${SCHOOLS[aiConfig.schoolId].name}: "${randomSaying(aiConfig.schoolId)}"</i>`);
      }
    }

    selectedPiece = null; validMoves = []; pendingChoice = null;
    localSeq++;
    if (isNetworked && !isRemote && netConfig.onLocalMove) netConfig.onLocalMove(piece.id, move, localSeq);
    render();
    if (!isRemote) maybeTriggerAiMove();
  }

  // Both pointer play and accessible square controls use the same rule checks.
  function activateSquare(x, y) {
    if (game.winner || game.pendingReforge) return;
    if (aiConfig && game.turn === aiConfig.player) return;
    if (isNetworked && game.turn !== localPlayer) return;

    if (pendingChoice) { pendingChoice = null; render(); return; }

    if (x < 0 || x > 7 || y < 0 || y > 7) {
      selectedPiece = null; validMoves = []; render(); return;
    }

    if (selectedPiece) {
      if (x === selectedPiece.x && y === selectedPiece.y) {
        selectedPiece = null; validMoves = []; render(); return;
      }
      const matches = validMoves.filter(m => m.x === x && m.y === y);
      if (matches.length === 1) {
        executeMove(matches[0]);
        return;
      } else if (matches.length > 1) {
        pendingChoice = { x, y, moves: matches };
        render();
        return;
      } else {
        const piece = game.getPieceAt(x, y);
        if (piece && piece.player === game.turn && !piece.rooted) {
          selectedPiece = piece;
          validMoves = game.getValidMoves(piece.id);
        } else {
          selectedPiece = null; validMoves = [];
        }
        render();
        return;
      }
    } else {
      const piece = game.getPieceAt(x, y);
      if (piece && piece.player === game.turn && !piece.rooted) {
        selectedPiece = piece;
        validMoves = game.getValidMoves(piece.id);
      }
      render();
    }
  }
  canvas.setAttribute('aria-label',"Kon’reh board. Select a piece and a highlighted destination, or use the square controls below.");
  canvas.addEventListener('click', e => {
    const rect=canvas.getBoundingClientRect();
    const square=screenToGrid((e.clientX-rect.left)*canvas.width/rect.width,(e.clientY-rect.top)*canvas.height/rect.height);
    activateSquare(square.x,square.y);
  });
  const squareControls=document.createElement('div'); squareControls.className='kr-square-controls';
  squareControls.innerHTML='<label>Column<select id="kr-square-x">'+Array.from({length:8},(_,i)=>'<option value="'+i+'">'+i+'</option>').join('')+'</select></label><label>Row<select id="kr-square-y">'+Array.from({length:8},(_,i)=>'<option value="'+i+'">'+i+'</option>').join('')+'</select></label><button class="kr-btn" type="button">Select / move</button><p class="kr-square-description" role="status"></p>';
  boardContainer.insertBefore(squareControls,controlsRow);
  const squareX=squareControls.querySelector('#kr-square-x'),squareY=squareControls.querySelector('#kr-square-y');
  function describeSquare() {
    const piece=game.getPieceAt(Number(squareX.value),Number(squareY.value));
    const destinations=selectedPiece ? [...new Set(validMoves.map(move=>`(${move.x}, ${move.y})`))].join(', ') : '';
    squareControls.querySelector('p').textContent=i18nText("feature.kon-reh.valueValue_1v8ba", { value0: piece ? `Player ${piece.player} · ${pieceTitle(piece)}${piece.rooted?' · rooted':''}` : 'Empty square', value1: selectedPiece ? `. Legal destinations: ${destinations || 'none'}.` : '. Select one of your pieces to see its legal destinations.' }, "{{value0}}{{value1}}");
  }
  squareX.onchange=describeSquare; squareY.onchange=describeSquare;
  squareControls.querySelector('button').onclick=()=>{activateSquare(Number(squareX.value),Number(squareY.value));describeSquare();};


  // ---- UI event handlers ----
  function readCoachSettings() {
    coachMode = coachCheck.checked;
    coachSchoolId = coachSchoolSelect.value;
  }

  twoPlayerBtn.addEventListener('click', () => {
    aiConfig = null;
    readCoachSettings();
    beginGame();
  });

  vsAiBtn.addEventListener('click', () => {
    schoolPanel.style.display = schoolPanel.style.display === 'none' ? 'flex' : 'none';
  });

  startBtn.addEventListener('click', () => {
    const depthRadios = document.querySelectorAll('input[name="kr-depth"]');
    for (const r of depthRadios) if (r.checked) aiDepth = parseInt(r.value, 10);
    readCoachSettings();
    aiConfig = { schoolId: chosenSchool, player: chosenAiPlayer, depth: aiDepth };
    beginGame();
  });

  resetBtn.addEventListener('click', () => {
    hideOutcomeOverlay();
    clearTimeout(aiTimer);
    thinker.cancel();
    aiThinking = false;
    stopCoachAnimation();
    if (isNetworked) {
      game = new KonrehEngine();
      selectedPiece = null; validMoves = []; pendingChoice = null; localSeq = 0;
      coachHint = null; coachHintKey = null;
      logDiv.innerHTML = '';
      log(`<i>New game started — you are Player ${localPlayer}.</i>`);
      if (netConfig.onLocalNewGame) netConfig.onLocalNewGame();
      render();
      return;
    }
    boardContainer.style.display = 'none';
    infoGrid.style.display = choicePanel.style.display = coachTipDiv.style.display = 'none';
    setupScreen.style.display = 'flex';
    schoolPanel.style.display = 'none';
  });

  // ---- Networked mode initialisation ----
  if (isNetworked) {
    setupScreen.style.display = 'none';
    boardContainer.style.display = 'flex';
    if (netConfig.initialState) {
      loadGameStateInto(game, netConfig.initialState);
      localSeq = netConfig.initialSeq || 0;
      log(`<i>Connected — synced to the current game. You are Player ${localPlayer}.</i>`);
    } else {
      log(`<i>Connected — new game started. You are Player ${localPlayer}.</i>`);
    }
    render();

    return {
      applyRemoteMove(pieceId, move) {
        const piece = game.pieces.find(p => p.id === pieceId);
        if (!piece || !piece.isAlive) return false;
        executeMove(move, piece, { isRemote: true });
        return true;
      },
      applyRemoteReforge(optionKey) {
        if (!game.pendingReforge) return false;
        const opt = game.pendingReforge.options.find(o => o.key === optionKey);
        if (!opt) return false;
        const player = game.pendingReforge.player;
        game.resolveReforge(optionKey);
        log(`<span class="p${player}">P${player}</span> Reforge → <b>${opt.label}</b>`);
        localSeq++;
        render();
        return true;
      },
      applyRemoteNewGame() {
        game = new KonrehEngine();
        selectedPiece = null; validMoves = []; pendingChoice = null; localSeq = 0;
        coachHint = null; coachHintKey = null;
        logDiv.innerHTML = '';
        log(`<i>Opponent started a new game. You are Player ${localPlayer}.</i>`);
        render();
      },
      applyRemoteChat(text, fromPlayer) {
        const p = fromPlayer || (localPlayer === 1 ? 2 : 1);
        talkLine(`<span class="p${p}">Player ${p}</span>: ${escapeHtml(String(text || ''))}`);
      },
      getState() { return serializeGameState(game); },
      loadState(state, seq) {
        loadGameStateInto(game, state);
        localSeq = typeof seq === 'number' ? seq : localSeq;
        selectedPiece = null; validMoves = []; pendingChoice = null;
        render();
      },
      getSeq() { return localSeq; },
      destroy() { stopCoachAnimation(); closeKonrehModal(); },
    };
  }
}

// ============================================================
//  RULES TEXT (for sidebar)
// ============================================================

function getRulesText() {
  return `
    <p><b>Goal:</b> Capture the enemy Blue. Losing yours doesn't end the game — see <b>Reforge</b> below.</p>
    <p><b>Setup:</b> each side starts with 1 Blue, 2 Oranges, 6 Reds, and 1 Green in a tight 4-rank pyramid at its Home Apex. Almost everything starts boxed in, so the first move or two usually comes from an outer Red.</p>
    <p><b>Turn order:</b> Player 1 moves once. Player 2 then gets <b>two</b> moves (two different pieces) on their very first turn only. After that, players alternate one move per turn.</p>
    <p><b>How pieces move — the core rhythm:</b> every piece has two lanes pointing <i>away</i> from its own Home Apex (Onward) and two lanes pointing <i>back</i> toward it (Homeward). The two directions behave differently:</p>
    <ul>
      <li><b>Onward = exact distance.</b> You must travel the piece's full Onward distance, in one straight line, along one of its two Onward lanes — you can't stop early. If something blocks that exact square (or the path to it), that lane simply has no legal move this turn.</li>
      <li><b>Homeward = up to that distance.</b> You may stop anywhere from 1 square up to the piece's Homeward distance, like a normal slide — stopping short is fine.</li>
      <li><b>Distances by piece</b> (Onward / Homeward): Red 2 / 1 &nbsp;•&nbsp; Orange 3 / 2 &nbsp;•&nbsp; Green 4 / 3 &nbsp;•&nbsp; Blue 5 / 4.</li>
    </ul>
    <p><b>Zone of Control (ZoC):</b> every piece "controls" the 4 squares directly next to it. A Homeward slide that crosses into an enemy-controlled square must stop there — it's still a legal landing, you just can't continue past it. No piece, friend or foe, can ever be moved through (jumped over), except for Blue's Hop special below.</p>
    <p><b>Capturing:</b> Red, Orange, and Green capture the normal way — land on a square an enemy occupies, on either an Onward or Homeward move. <b>Blue is different: its slide alone never captures.</b> Blue can only remove enemy pieces using one of its two Specials, below.</p>
    <p><b>Blue's turn:</b> Blue may slide (Onward 5 exact, or Homeward up to 4), then optionally use <b>one</b> Special — each of the two is usable only once per Blue "life" (i.e., until it's captured and later Reforged):</p>
    <ul>
      <li><b>Displacement:</b> step onto an adjacent enemy square, capturing it.</li>
      <li><b>Hop:</b> jump over an adjacent enemy into the empty square just beyond it, capturing the piece jumped.</li>
      <li>A Special isn't available if Blue's slide that turn ended by entering enemy ZoC. Using <i>both</i> Specials across the same life Roots Blue (it can't move) until your next turn — this is called Crown Stagger.</li>
    </ul>
    <p><b>Seeding new Greens:</b> if Blue ends its move on a Sanctum (one of the two side-corner squares) and the opposite Sanctum is empty, a new Green spawns there (there's a cap of 6 Greens total) and Blue becomes Rooted for a turn. This can't happen on the very first turn Blue ever leaves Home.</p>
    <p><b>The Cross:</b> the central 2×2 block of squares. Blue may spend up to 3 <i>consecutive</i> turns sitting there; leaving resets that counter for its next visit. Once Blue leaves the Cross, it's barred from re-entering for the next 2 full turns — so don't drift in without a way back out.</p>
    <p><b>Reforge — losing your Blue isn't fatal:</b> once your Blue is captured, you have <b>5 of your own turns</b> to plant any piece on the enemy's Home Apex and bring it back. You choose where it returns: Home (free, no cost), a Sanctum (free, but blocks future Seeding there), or the enemy's Apex itself (costs one Green). If the 5 turns run out with no piece planted, the game is over.</p>
    <p><b>Playing against the computer:</b> pick a School — Ykrul, Vilikari, Thepyrgosi, Aeler, Lethai, or Vhasian — and the computer plays that side in that School's style. The rules never change; only how the AI weighs risk, tempo, material, and the Cross changes from School to School.</p>
    <p style="color:var(--muted); font-size:11px;">To move: click a piece, then click a highlighted destination square. If a square has more than one legal move onto it, it shows a number — click it to pick which one.</p>
  `;
}

// ============================================================
//  ROUTER INTEGRATION – default export
// ============================================================

let currentModal = null;          // DOM element of the modal
let currentModalAPI = null;       // API object returned by openKonrehModal

function closeModal() {
  if (currentModal) {
    currentModal._dispose?.();
    currentModal = null;
    currentModalAPI = null;
  }
  // Also ensure any leftover modal is gone
  const existing = document.getElementById('konreh-modal');
  if (existing) { existing._dispose?.(); existing.remove(); }
}

function launchModal() {
  closeModal();
  try {
    currentModalAPI = openKonrehModal(null);
  } catch (error) {
    console.error('[Konreh] Could not initialize game:', error);
    closeModal();
    return;
  }
  setTimeout(() => {
    const el = document.getElementById('konreh-modal');
    if (el) currentModal = el;
  }, 50);
}

// ---- Toll & Veil launch (lazy-imported: this file shouldn't pay for
// the second game's code until someone actually clicks it) ----
async function launchTollVeil() {
  try {
    const { openTollVeilModal } = await import('./toll-and-veil.js');
    openTollVeilModal({});
  } catch (err) {
    console.error('[Toll & Veil] Failed to open:', err);
    alert(i18nText("feature.kon-reh.tollVeilFailedToOpenValueSee", { value0: err.message }, "Toll & Veil failed to open: {{value0}}\n(See browser console for details.)"));
  }
}

function getTollVeilRulesText() {
  return `
    <p><b>Goal:</b> bid how many of this hand's 10 tricks you'll take, then try to take exactly that many (or more). First to the target score wins the game.</p>
    <p><b>Setup:</b> 3-5 seats, a standard 52-card deck, 10 tricks dealt to each seat. The top card of what's left over sets <b>trump</b> for the hand — red trump (♡/♢) is called "Toll," black trump (♣/♠) is called "Veil."</p>
    <p><b>Bidding:</b> starting left of the dealer, each seat bids 0-5 tricks. The last bidder (the dealer) can't bid a number that would make everyone's bids add up to exactly 10 — someone is always guaranteed to miss.</p>
    <p><b>Trump-breaking:</b> like Spades, you can't <i>lead</i> a trick with trump, or play trump when void of the lead suit, until trump has been "broken" (played because someone couldn't follow suit) — unless your whole hand is trump, or you spend Leap.</p>
    <p><b>Markers (once per hand each):</b> <b>Cut</b> ✂️ adds +1 to a played card's value (never on an Ace). <b>Leap</b> 🦘 lets you bypass the trump-breaking rule for one card. Spend both in the same hand and you're <b>Rooted</b> — the next trick you win, you must immediately pass the lead.</p>
    <p><b>Scoring a hand:</b> meet or beat your bid: 2 points + 1 per trick over. Miss your bid: -1 per trick short. Win trick 5 but not trick 6: +1 (the "Cross"). Bid 0 and take exactly 0 tricks: +3 (a "Perfect Veil").</p>
    <p><b>Stakes (multiplayer tables only, host's choice):</b> <b>Points only</b> (default) — just the scoreboard. <b>XP wager</b> — opt-in, capped by the host; losers transfer the capped amount of XP to the winner. <b>String</b> — losers owe the winner a narrative debt (a favor, a secret, a story) instead of anything mechanical — the table gets a story out of it, not just a number.</p>
  `;
}

export default {
  /**
   * Called by the router when the user navigates to #kon-reh.
   *
   * Renders an actual in‑tab landing panel (title, blurb, rules, Play
   * button) instead of just popping a full‑screen modal with nothing
   * behind it. That way, if the player closes the modal's ✕ while still
   * on this tab, they land back on a real panel — not a blank page with
   * no way to get the game back short of switching tabs and returning.
   */
  render(container) {
    if (!container) return;

    container.innerHTML = `
      <section class="kr-lobby"><header><p class="play-eyebrow">FATE’S EDGE / THE GAMES ROOM</p><h1 data-i18n="feature.kon-reh.aSeatAtTheTable">A seat at the table.</h1><p>Outthink a rival. Risk a bid. Two ways to spend the hours between adventures.</p></header>
      <div class="kr-lobby-cards"><article class="panel kr-game-card"><div class="kr-board-preview"><img src="${boardPreviewUrl}" alt="Kon’reh starting board: gold and red pieces at opposite Apexes, with the Cross in the center." width="522" height="522"></div><div class="kr-card-copy"><p class="play-eyebrow">01 / THE STRATEGY BOARD</p><h2 data-i18n="feature.kon-reh.konReh_7ef2e">Kon’reh</h2><p>Guard your Blue. Control the Cross. Turn a desperate position into a Reforge.</p><ul class="kr-game-tags"><li>2 sides</li><li>Shared screen or AI</li><li>6 rival Schools</li></ul><button id="konreh-play-btn" class="btn btn-gold">Play Kon’reh <span aria-hidden="true">↗</span></button><p class="kr-start-tip">First game? Turn on Coach Mode for live suggestions and explanations.</p></div></article>
      <article class="panel kr-game-card"><div class="tv-deck-preview" aria-hidden="true"><span>9<br>♣</span><span>A<br>♡</span><span>K<br>♠</span></div><div class="kr-card-copy"><p class="play-eyebrow">02 / THE ROADSIDE CARD GAME</p><h2 data-i18n="feature.kon-reh.tollVeil_b112k">Toll &amp; Veil</h2><p>Read the trump. Name your bid. Make every trick and one-use marker count.</p><ul class="kr-game-tags"><li>3–5 seats</li><li>Pass &amp; play or AI</li><li>10 tricks per hand</li></ul><button id="tollveil-play-btn" class="btn btn-gold">Play Toll &amp; Veil <span aria-hidden="true">↗</span></button><p class="kr-start-tip">Pass-and-play keeps each hand covered until its player is ready.</p></div></article></div>
      <aside class="kr-room-note"><div><h3 data-i18n="feature.kon-reh.friendsAtAnotherScreen">Friends at another screen?</h3><p>Connect to the same room, then challenge a player or host a Toll &amp; Veil table from Whiteboard.</p></div><a class="btn" href="#whiteboard" data-i18n="feature.kon-reh.openWhiteboard">Open Whiteboard →</a></aside>
      <details id="konreh-rules-panel"><summary data-i18n="feature.kon-reh.konRehRulesReference">Kon’reh · rules &amp; reference</summary>${getRulesText()}</details>
      <details id="tollveil-rules-panel"><summary data-i18n="feature.kon-reh.tollVeilRulesReference">Toll &amp; Veil · rules &amp; reference</summary>${getTollVeilRulesText()}</details>
      <p>Local matches last while the game is open. Leaving the game ends the local match.</p></section>
    `;

    const playBtn = container.querySelector('#konreh-play-btn');
    playBtn?.addEventListener('click', () => launchModal());
    const tvPlayBtn = container.querySelector('#tollveil-play-btn');
    tvPlayBtn?.addEventListener('click', () => launchTollVeil());
  },

  /**
   * Called when the route becomes active. The landing panel is already
   * in the DOM from render(); nothing to re‑launch automatically.
   */
  onActivate() {},

  /**
   * Called when the route is deactivated – close whichever modal the
   * player left open (Kon'reh or Toll & Veil), so it doesn't linger
   * over other tabs.
   */
  onDeactivate() {
    closeModal();
    import('./toll-and-veil.js').then(m => m.closeTollVeilModal()).catch(() => {});
  },

  /**
   * Refresh – just re‑render the landing panel.
   */
  refresh() {
    const container = document.getElementById('tab-kon-reh');
    if (container) this.render(container);
  }
};
