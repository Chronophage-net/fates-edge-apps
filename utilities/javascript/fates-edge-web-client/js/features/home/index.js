import { parsePregens, findExistingPregen } from './pregens.js';
import { characterCard, partyHeading } from './character-cards.js';
import { tryRollHtml, clampSetup, OUTCOME_ROW } from './try-roll.js';
import { tableStripHtml } from './table-strip.js';
import { introHtml, roleCardsHtml, docsHtml } from './intro.js';
import { performRoll } from '@core/dice.js';
/**
 * Home feature module – Modern Reactive Landing Page
 * Provides a scrollable, single-page introduction to the game.
 * Includes first‑start welcome overlay with Quick Start.
 */

import { t as i18nText } from '@core/i18n.js';
import { showToast } from '@components/Toast.js';
import { getState, saveState } from '@core/state.js';
import { escHtml } from '@core/utils.js';
import { isConnectedToServer } from '@core/websocket.js';

// ─── State ─────────────────────────────────────────────────────────────

let container = null;
let stylesInjected = false;
let overlayShown = false; // prevent duplicate overlays
let quickStartInFlight = false; // guard against double-fire (delegated handler + direct listener both match [data-action="quick-start"])

const ESSENTIALS_DOC_URL = '/data/docs/resources/Fates_-_Edge_-_-Essentials.html';
const CAMPFIRE_DOC_URL = '/data/docs/quickstart/Fates_-_Edge_-_-Campfire_Mode.html';

// ─── Render Functions ──────────────────────────────────────────────────

const H = (key, fallback, params = null) => escHtml(i18nText(`feature.home.landing.${key}`, params, fallback));

/** Build the full HTML string */
function buildHTML() {
  const starter = import.meta.env.HAS_STARTER;
  return `
    <!-- HERO -->
    <section class="home-slide home-hero" id="slide-hero" role="region" aria-label="Hero" data-i18n-attr="aria-label:feature.home.hero">
      <div class="slide-content">
        <div class="hero-badge" data-i18n="feature.home.aRoleplayingGameOfTheAmaranthine">A roleplaying game of the Amaranthine</div>
        <h1 class="hero-title"><span class="gold">Fate's</span> Edge</h1>
        <p class="hero-subtitle">${H('subtitle', 'Dice and cards settle the danger. What you owe one another is harder.')}</p>
        <div id="home-table-strip"></div>
        <div class="hero-actions">
          ${starter ? `<button class="btn btn-primary btn-large" data-action="quick-start" data-i18n="feature.home.beginTheLanternAtDusk">Begin — The Lantern at Dusk</button>` : ``}
          <button class="btn ${starter ? 'btn-secondary' : 'btn-primary btn-large'}" data-action="new-char">${H('makeSomebody', 'Make somebody')}</button>
          <a href="#join" class="btn btn-secondary">${H('join', 'Join a table')}</a>
        </div>
        <p class="hero-links">
          <button class="intro-link" data-action="rules-link">${H('rulesLink', 'How it plays')}</button>
          <button class="intro-link" data-action="toolkit-link">${H('toolsLink', 'What’s in the toolkit')}</button>
          <button class="intro-link" data-action="product-tour" data-i18n="feature.home.takeTheTour">Take the tour</button>
        </p>
        <p class="hero-attribution">${H('free', 'Free rules and a free toolkit. No account: your table is saved in this browser.')}</p>
      </div>
    </section>

    <!-- WHERE TO START: the intro's three roles -->
    <section class="home-slide home-start" id="slide-start" role="region" aria-labelledby="home-start-title">
      <div class="slide-content">
        <div class="section-header">
          <h2 id="home-start-title">${H('startTitle', 'Where to start')}</h2>
          <p>${H('startLead', 'It depends which side of the table you’re on tonight.')}</p>
        </div>
        ${roleCardsHtml()}
      </div>
    </section>

    <!-- CHARACTERS: the player's own party, or the starters -->
    <section class="home-slide home-party" id="slide-party" role="region" aria-labelledby="home-party-title">
      <div class="slide-content">
        <div class="section-header">
          <h2 id="home-party-title"></h2>
          <p id="home-party-lead"></p>
        </div>
        <div id="home-party-grid" class="hc-grid" aria-live="polite"><p class="text-muted">…</p></div>
        <div class="hc-footer" id="home-party-footer"></div>
      </div>
    </section>

    <!-- HOW IT PLAYS -->
    <section class="home-slide home-rules" id="slide-rules" role="region" aria-labelledby="home-rules-title">
      <div class="slide-content">
        <div class="section-header">
          <h2 id="home-rules-title">${H('rulesTitle', 'How it plays')}</h2>
          <p>${H('rulesLead', 'One roll answers two questions: did you do it, and what did it set loose?')}</p>
        </div>
        <ol class="home-steps">
          <li><strong>${H('step1', 'Say what you do, and how.')}</strong> ${H('step1Text', '“I slip past the guard, using Wits + Stealth.”')}</li>
          <li><strong>${H('step2', 'The GM says how hard, and how risky.')}</strong> ${H('step2Text', 'Hard is the DV, from 2 to 5, and usually 3. Risky is your Position: Dominant, Controlled or Desperate.')}</li>
          <li><strong>${H('step3', 'Roll that many ten-sided dice.')}</strong> ${H('step3Text', 'A 6 or more is a success, and a 10 is two. Every 1 gives the GM a Story Beat, to spend on trouble.')}</li>
        </ol>
        <div class="matrix-section tr-section">
          <h3 id="home-try-roll-title">${escHtml(i18nText('feature.home.tryRoll.title', null, 'Try a roll'))}</h3>
          <div id="home-try-roll"></div>
        </div>
        ${buildOutcomeMatrix()}
        ${docsHtml(['campfire', 'quickstart', 'essentials'], starter, i18nText('feature.home.landing.keepBy', null, 'Rules to keep by you'))}
      </div>
    </section>

    <!-- MAKING SOMEBODY -->
    <section class="home-slide home-characters" id="slide-characters" role="region" aria-labelledby="home-characters-title">
      <div class="slide-content">
        <div class="section-header">
          <h2 id="home-characters-title">${H('makeTitle', 'Making somebody')}</h2>
          <p>${H('makeLead', 'Start with a person, then spend 32 XP on what they can do. Aim for five dice in the thing they’re best at.')}</p>
        </div>
        <div class="creation-grid">
          ${buildCreationCard('', H('who', 'Who they are'), H('whoText', 'A people, a home and a trade. Every people and region in the books is in the wizard, beastfolk and dragonfolk included.'), H('whoExample', 'An Aeler road-guard who won’t go back underground'))}
          ${buildCreationCard('', H('can', 'What they can do'), H('canText', 'Four Attributes and twelve Skills. You roll one of each, added together.'), H('canExample', 'Body 3 + Melee 2 is five dice'))}
          ${buildCreationCard('', H('talents', 'What sets them apart'), H('talentsText', 'Talents, from a knack to a calling. Magic is here too, and every path has its own way of going wrong.'), H('talentsExample', 'Keen Senses · Craft of the Hedge · Weapon Mastery'))}
          ${buildCreationCard('', H('owe', 'Who they owe'), H('oweText', 'Up to two Bonds and Complications, for 2 more XP each. A Complication gives the GM a Story Beat every scene until it’s settled.'), H('oweExample', '“I left my brother at the gate.”'))}
        </div>
        <div class="creation-actions">
          <button class="btn btn-primary btn-large" data-action="new-char">${H('openWizard', 'Open the character wizard')}</button>
        </div>
      </div>
    </section>

    <!-- THE TOOLKIT: every card opens its screen -->
    <section class="home-slide home-toolkit" id="slide-toolkit" role="region" aria-labelledby="home-toolkit-title">
      <div class="slide-content">
        <div class="section-header">
          <h2 id="home-toolkit-title" data-i18n="feature.home.theToolkit">The toolkit</h2>
          <p>${H('toolsLead', 'The things most likely to slow a session down, kept in one place. Pick one to open it.')}</p>
        </div>
        <div class="toolkit-grid">
          ${buildToolkitCard('characters', '👤', H('toolSheets', 'Character sheets'), H('toolSheetsText', 'A wizard, an editor, and a sheet you can print or save as a PDF.'))}
          ${buildToolkitCard('dice', '🎲', H('toolDice', 'Dice'), H('toolDiceText', 'Set the DV and Position, see your odds, and roll.'))}
          ${buildToolkitCard('encounters', '⚔️', H('toolFights', 'Encounters'), H('toolFightsText', 'Foes that each fight their own way, sized to your party, and a tracker to run them.'))}
          ${buildToolkitCard('decks', '🃏', H('toolCards', 'Cards'), H('toolCardsText', 'Draw trouble, make a stranger, or lay a Crown Spread and find the whole adventure in it.'))}
          ${buildToolkitCard('travel-planner', '🗺️', H('toolTravel', 'Travel'), H('toolTravelText', 'Draw each leg of the road: a place, a person, a pressure, and something to gain.'))}
          ${buildToolkitCard('solo', '🌙', H('toolSolo', 'Solo play'), H('toolSoloText', 'No GM tonight? The cards and the dice will answer.'))}
          ${buildToolkitCard('vtt', '💬', H('toolTable', 'The shared table'), H('toolTableText', 'Rolls, scenes, clocks and chat, seen by everyone at once.'))}
          ${buildToolkitCard('kon-reh', '⚪', H('toolGames', 'Tavern games'), H('toolGamesText', 'Kon’reh on the board and Toll & Veil with cards, alone or together.'))}
          ${buildToolkitCard('docs', '📖', H('toolBooks', 'The books'), H('toolBooksText', 'Rules, regions, adventures and stories, all searchable.'))}
        </div>
        <p class="toolkit-cta"><a href="#about" class="intro-link" data-i18n="feature.home.aboutLink">What it plays like, and who made it →</a></p>
      </div>
    </section>

  `;
}

/** Helper: creation card */
function buildCreationCard(icon, title, desc, example) {
  return `
    <div class="creation-card">
      ${icon ? `<span class="creation-icon">${icon}</span>` : ''}
      <h3>${title}</h3>
      <p>${desc}</p>
      <span class="creation-example">${example}</span>
    </div>
  `;
}

/** Helper: toolkit card. Text arrives escaped (see H). */
function buildToolkitCard(route, icon, title, desc) {
  return `
    <a class="toolkit-card" href="#${route}">
      <span class="toolkit-icon" aria-hidden="true">${icon}</span>
      <span><strong>${title}</strong><span>${desc}</span></span>
    </a>
  `;
}

/** Build the Outcome Matrix HTML */
function buildOutcomeMatrix() {
  return `
    <div class="matrix-section">
      <h3 data-i18n="feature.home.outcomeMatrix">Outcome Matrix</h3>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th data-i18n="feature.home.result">Result</th>
              <th data-i18n="feature.home.outcome">Outcome</th>
              <th data-i18n="feature.home.whatHappens">What Happens</th>
            </tr>
          </thead>
          <tbody>
            <tr data-outcome-row="clean">
              <td class="result-symbol">S ≥ DV, SB = 0</td>
              <td><strong>${escHtml(i18nText('feature.home.tryRoll.clean', null, 'Clean Success'))}</strong></td>
              <td>${H('cleanText', 'You get what you want.')}</td>
            </tr>
            <tr data-outcome-row="sb">
              <td class="result-symbol">S ≥ DV, SB &gt; 0</td>
              <td><strong>${escHtml(i18nText('feature.home.tryRoll.sb', null, 'Success with SB'))}</strong></td>
              <td>${H('sbText', 'You get it, and something else happens too.')}</td>
            </tr>
            <tr data-outcome-row="partial">
              <td class="result-symbol">0 &lt; S &lt; DV</td>
              <td><strong>${escHtml(i18nText('feature.home.tryRoll.partial', null, 'Partial'))}</strong></td>
              <td>${H('partialText', 'You get part of the way, and gain 1 Boon. If you were Desperate, what happens on a Miss happens too.')}</td>
            </tr>
            <tr data-outcome-row="miss">
              <td class="result-symbol">S = 0</td>
              <td><strong>${escHtml(i18nText('feature.home.tryRoll.miss', null, 'Miss'))}</strong></td>
              <td>${H('missText', 'You don’t, and it gets worse. You gain 2 Boons.')}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="matrix-tip">${H('boons', 'S is your successes and SB is Story Beats. A Boon is a coin of luck: spend one to re-roll a die, to improve your Position before you roll, or to help a friend.')}</p>
    </div>
  `;
}

// ─── Style Injection ────────────────────────────────────────────────────

function injectStyles() {
  if (stylesInjected) return;
  const styleId = 'home-modern-styles';
  if (document.getElementById(styleId)) {
    stylesInjected = true;
    return;
  }

  const styles = document.createElement('style');
  styles.id = styleId;
  styles.textContent = `
    /* ===== SLIDE CONTAINER ===== */
    .home-slide {
      min-height: auto;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 3rem 1.5rem;
      scroll-margin-top: 60px;
      position: relative;
      border-bottom: 1px solid var(--border);
      animation: slideFadeIn 0.45s ease;
    }

    @keyframes slideFadeIn {
      from { opacity: 0; transform: translateY(12px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .slide-content {
      max-width: 1100px;
      width: 100%;
      margin: 0 auto;
    }

    /* ===== BUTTONS ===== */
    #tab-home .btn {
      display: inline-block;
      padding: 0.6rem 1.4rem;
      border-radius: var(--radius);
      font-weight: 600;
      text-decoration: none;
      transition: all 0.2s ease;
      border: 1px solid transparent;
      cursor: pointer;
      font-size: 0.9rem;
    }
    #tab-home .btn-primary {
      background: var(--gold);
      color: var(--text-inverse);
    }
    #tab-home .btn-primary:hover {
      background: var(--gold-light);
      transform: translateY(-2px);
      box-shadow: 0 4px 20px rgba(201,168,76,0.3);
    }
    #tab-home .btn-gold {
      background: transparent;
      border-color: var(--gold);
      color: var(--gold);
    }
    #tab-home .btn-gold:hover {
      background: rgba(201,168,76,0.1);
      transform: translateY(-2px);
    }
    #tab-home .btn-secondary {
      background: var(--bg2);
      border-color: var(--border);
      color: var(--text);
    }
    #tab-home .btn-secondary:hover {
      background: var(--bg3);
      border-color: var(--gold);
      transform: translateY(-2px);
    }
    #tab-home .btn-large {
      padding: 0.8rem 2.5rem;
      font-size: 1.05rem;
    }

    /* ===== HERO SLIDE ===== */
    .home-hero {
      background: radial-gradient(ellipse at 30% 20%, rgba(201,168,76,0.06) 0%, transparent 70%);
      text-align: center;
      padding-block: clamp(2.5rem, 6vw, 4.5rem);
    }
    .hero-badge {
      display: inline-block;
      background: rgba(201,168,76,0.12);
      border: 1px solid rgba(201,168,76,0.2);
      padding: 0.4rem 1.2rem;
      border-radius: 100px;
      font-size: 0.7rem;
      font-weight: 600;
      letter-spacing: 0.15em;
      text-transform: uppercase;
      color: var(--gold);
      margin-bottom: 1.2rem;
    }
    .hero-title {
      font-size: clamp(3rem, 10vw, 5.5rem);
      line-height: 1.1;
      font-weight: 700;
      color: var(--text);
      margin-bottom: 0.5rem;
    }
    .hero-title .gold { color: var(--gold); }
    .hero-subtitle {
      font-size: clamp(1rem, 1.6vw, 1.3rem);
      color: var(--text2);
      max-width: 620px;
      margin: 0 auto 1.5rem;
    }
    .hero-attribution {
      display: block;
      font-size: 0.8rem;
      color: var(--text3);
      margin-top: 0.2rem;
    }
    .hero-actions {
      margin: 1.8rem 0;
      display: flex;
      flex-wrap: wrap;
      gap: 0.8rem;
      justify-content: center;
      align-items: center;
    }
    /* ===== RULES SLIDE ===== */
    #tab-home .section-header { display: block; text-align: center; margin: 0 0 1.6rem; }
    .section-header h2 {
      font-size: clamp(1.8rem, 4vw, 2.6rem);
      color: var(--gold);
      margin-bottom: 0.4rem;
    }
    .section-header p { color: var(--text2); font-size: 1.05rem; }

    /* Outcome Matrix */
    .matrix-section { margin: 2rem 0; }
    .matrix-section h3 {
      text-align: center;
      font-size: 1.2rem;
      color: var(--gold);
      margin-bottom: 1rem;
    }
    .table-wrap { overflow-x: auto; margin: 1rem 0; }
    .table-wrap table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
    .table-wrap th {
      padding: 0.6rem 1rem;
      border: 1px solid var(--border);
      text-align: start;
      background: rgba(201,168,76,0.06);
      font-weight: 600;
      color: var(--gold);
    }
    .table-wrap td {
      padding: 0.6rem 1rem;
      border: 1px solid var(--border);
      text-align: start;
    }
    .result-symbol { color: var(--gold-light); font-weight: 500; }
    .matrix-tip {
      margin: 1rem 0;
      padding: .8rem 1rem;
      background: var(--bg3);
      border-radius: var(--radius);
      border-inline-start: 2px solid var(--gold);
      font-size: 0.85rem;
      color: var(--text2);
    }
    .tip-sub {
      display: block;
      margin-top: 0.4rem;
      font-size: 0.78rem;
      color: var(--text3);
    }
    .rules-nav { text-align: center; margin-top: 2rem; }

    /* ===== CHARACTER SLIDE ===== */
    .creation-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 1.2rem;
      margin: 1.5rem 0;
    }
    .creation-card {
      background: var(--bg2);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 1.2rem;
      transition: all 0.3s ease;
    }
    .creation-card:hover {
      transform: translateY(-4px);
      border-color: rgba(201,168,76,0.2);
      box-shadow: 0 8px 30px rgba(0,0,0,0.15);
    }
    .creation-icon { font-size: 2rem; display: block; margin-bottom: 0.4rem; }
    .creation-card h3 { color: var(--gold); font-size: 1.05rem; margin-bottom: 0.4rem; }
    .creation-card p { color: var(--text2); font-size: 0.88rem; margin-bottom: 0.3rem; }
    .creation-example { font-size: 0.75rem; color: var(--text3); display: block; }

    .creation-actions { text-align: center; margin-top: 1.5rem; }

    .hero-links { display: flex; flex-wrap: wrap; justify-content: center; gap: .3rem 1.4rem; margin: 0 0 1rem; }
    .home-steps { max-width: 46rem; margin: 0 auto 1.5rem; padding: 0; list-style: none; counter-reset: step; display: grid; gap: .7rem; }
    .home-steps li { counter-increment: step; position: relative; padding-inline-start: 2.6rem; color: var(--text2); line-height: 1.55; }
    .home-steps li::before { content: counter(step); position: absolute; inset-inline-start: 0; top: .1rem; width: 1.7rem; height: 1.7rem; display: grid; place-items: center; border-radius: 50%; border: 1px solid var(--gold); color: var(--gold); font-weight: 700; font-size: .85rem; }
    .home-steps strong { color: var(--text); }

    /* ===== TOOLKIT: each card is a way in ===== */
    .toolkit-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .9rem; }
    .toolkit-card { display: flex; gap: .9rem; align-items: flex-start; padding: 1rem 1.1rem; background: var(--bg2); border: 1px solid var(--border); border-radius: var(--radius); color: var(--text2); text-decoration: none; font-size: .9rem; line-height: 1.5; transition: border-color .15s ease, transform .15s ease; }
    .toolkit-card:hover, .toolkit-card:focus-visible { border-color: var(--gold); transform: translateY(-2px); }
    .toolkit-card strong { display: block; color: var(--gold); font-size: 1.02rem; }
    .toolkit-icon { font-size: 1.4rem; line-height: 1.3; }
    .toolkit-cta { text-align: center; margin: 1.4rem 0 0; }

    /* ===== INTRO: used in the first-run card and on this page ===== */
    .intro-choices { display: grid; gap: .7rem; text-align: start; }
    #tab-home .intro-roles { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .intro-choice { display: flex; align-items: center; gap: .9rem; width: 100%; min-height: 64px; padding: .85rem 1rem; text-align: start; font: inherit; color: var(--text2); background: var(--bg2); border: 1px solid var(--border); border-radius: 12px; cursor: pointer; transition: border-color .15s ease, background .15s ease; }
    .intro-choice:hover, .intro-choice:focus-visible { border-color: var(--gold); background: var(--bg3); }
    .intro-choice[data-first] { border-color: var(--gold); box-shadow: inset 3px 0 0 var(--gold); }
    [dir=rtl] .intro-choice[data-first] { box-shadow: inset -3px 0 0 var(--gold); }
    .intro-choice:disabled { opacity: .6; cursor: progress; }
    .intro-icon { font-size: 1.6rem; line-height: 1; }
    .intro-text { flex: 1; min-width: 0; line-height: 1.45; font-size: .92rem; }
    .intro-text strong { display: block; color: var(--text); font-size: 1.05rem; }
    .intro-go { color: var(--gold); font-size: 1.5rem; line-height: 1; }
    [dir=rtl] .intro-go { transform: scaleX(-1); }
    .intro-step { margin: 0; color: var(--gold); font-size: .75rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
    .intro-lead { margin: .3rem auto 1.2rem; max-width: 34rem; color: var(--text2); line-height: 1.55; }
    .welcome-card h1:focus { outline: none; }
    .welcome-card h1 + .intro-choices { margin-top: 1.1rem; }
    .intro-docs { margin: 1.2rem 0 0; text-align: start; font-size: .9rem; color: var(--text2); }
    .intro-docs p { margin: 0 0 .3rem; font-weight: 600; color: var(--text); }
    .intro-docs ul { margin: 0; padding: 0; list-style: none; display: grid; gap: .3rem; }
    .intro-docs a { color: var(--gold); font-weight: 600; }
    #tab-home .intro-docs { max-width: 46rem; margin-inline: auto; }
    .intro-note { margin: 1rem 0 0; font-size: .8rem; color: var(--text3); }
    .intro-foot { display: flex; flex-wrap: wrap; justify-content: center; gap: .3rem 1.4rem; margin-top: 1.1rem; }
    .intro-link { min-height: 44px; padding: .3rem .2rem; font: inherit; font-size: .9rem; color: var(--gold); background: none; border: 0; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }

    /* ===== WELCOME SCREEN (inline, not a pop-up) ===== */
    .welcome-overlay {
      display: flex; align-items: center; justify-content: center;
      animation: welcomeFadeIn 0.4s ease;
      padding: 1rem 0;
      width: 100%;
    }
    @keyframes welcomeFadeIn {
      from { opacity: 0; transform: scale(0.96); }
      to { opacity: 1; transform: scale(1); }
    }
    .welcome-card {
      background: var(--bg); color: var(--text);
      max-width: 640px; width: 100%; max-height: 90vh;
      padding: 2rem; border-radius: 16px;
      border: 1px solid var(--border);
      box-shadow: 0 20px 60px rgba(0,0,0,0.6);
      overflow-y: auto;
      text-align: center;
    }
    .welcome-card h1 {
      color: var(--gold); margin: 0.2rem 0;
    }
    .welcome-card .welcome-docs {
      background: var(--bg3); padding: 1rem; border-radius: 8px;
      border-inline-start: 4px solid var(--gold); margin: 1.2rem 0;
      text-align: start;
    }
    .welcome-card .welcome-docs ul {
      margin: 0.5rem 0 0 1.2rem; padding: 0; color: var(--text2);
    }
    .welcome-card .welcome-docs a {
      color: var(--gold);
    }
    .welcome-card .welcome-actions {
      display: flex; flex-direction: column; gap: 0.75rem; margin: 1.2rem 0;
    }
    .welcome-card .welcome-actions .btn {
      width: 100%;
    }
    .welcome-card .welcome-subtext {
      font-size: 0.85rem; color: var(--text3); margin: -0.25rem 0 0;
    }
    .welcome-card .welcome-dismiss {
      color: var(--text3); font-size: 0.85rem; cursor: pointer;
      background: none; border: none; text-decoration: underline;
    }
    .welcome-card .welcome-footer {
      font-size: 0.75rem; color: var(--text3); margin: 0;
    }

    /* ===== RESPONSIVE ===== */
    @media (prefers-reduced-motion: reduce) {
      .home-slide { animation: none; }
      #tab-home .btn { transition: none; }
    }
    @media (max-width: 768px) {
      .home-slide { padding: 3rem 1rem; min-height: auto; }
      .home-hero { min-height: auto; padding-top: 2rem; }
      .creation-grid { grid-template-columns: 1fr 1fr; }
      .toolkit-grid { grid-template-columns: 1fr 1fr; }
      #tab-home .intro-roles { grid-template-columns: 1fr; }
      .table-wrap { font-size: 0.75rem; }
      .table-wrap th, .table-wrap td { padding: 0.4rem 0.6rem; }
    }
    @media (max-width: 600px) {
      .welcome-card { padding: 1.4rem 1.1rem; }
    }
    @media (max-width: 480px) {
      .creation-grid { grid-template-columns: 1fr; }
      .toolkit-grid { grid-template-columns: 1fr; }
      .hero-title { font-size: 2.4rem; }
      .hero-actions { flex-direction: column; align-items: center; }
      .hero-actions .btn { width: 100%; max-width: 280px; }
    }
  `;
  document.head.appendChild(styles);
  stylesInjected = true;
}

// ─── WELCOME OVERLAY ──────────────────────────────────────────────────

/** The intro (./intro.js). With a role, it opens at that role's choices. */
function showWelcomeOverlay(role = null) {
  if (overlayShown) return;
  overlayShown = true;

  injectStyles(); // on a phone the intro opens over the Player view, before Home has ever rendered
  const starter = import.meta.env.HAS_STARTER;
  const overlay = document.createElement('div');
  overlay.className = 'welcome-overlay';
  overlay.id = 'welcome-overlay';
  overlay.innerHTML = '<div class="welcome-card"></div>';
  const card = overlay.firstElementChild;
  const showStep = step => {
    card.innerHTML = introHtml({ role: step, starter });
    card.scrollTop = 0;
    const heading = card.querySelector('h1');
    heading.tabIndex = -1;
    heading.focus();
  };

  // Inline screen — takes over the home view in place instead of floating
  // above it as a pop-up.
  const hostContainer = document.getElementById('app-content') || document.body;
  const welcomeHiddenSiblings = Array.from(hostContainer.children).map(element => ({ element, display: element.style.display }));
  welcomeHiddenSiblings.forEach(({ element }) => { element.style.display = 'none'; });
  overlay.restoreWelcomeView = () => welcomeHiddenSiblings.forEach(({ element, display }) => { element.style.display = display; });
  hostContainer.appendChild(overlay);
  window.scrollTo({ top: 0 });

  const closeWelcome = () => {
    overlay.remove();
    overlayShown = false;
    welcomeHiddenSiblings.forEach(({ element, display }) => { element.style.display = display; });
  };

  showStep(role);
  overlay.addEventListener('click', event => {
    const choice = event.target.closest('[data-intro]');
    if (!choice) return;
    const { intro: act, id } = choice.dataset;
    if (act === 'role') { role = id; rememberRole(id); showStep(id); return; }
    if (act === 'back') { showStep(null); return; }
    if (act === 'quick-start') { runQuickStart(overlay); return; } // stays open to show who you're playing
    closeWelcome();
    markWelcomeSeen();
    if (act === 'join') window.location.hash = 'join';
    if (act === 'go') goTo(id);
    if (act === 'new-char') handlePartyAction('new-char');
    if (act === 'tour') openTour(role);
    if (act === 'starters') {
      if (window.location.hash.slice(1) !== 'home') goTo('home');
      setTimeout(() => scrollToSlide('slide-party'), 350);
    }
  });
}

/** What someone said brings them here; the tour uses it to pick its stops. */
function rememberRole(role) {
  const state = getState();
  (state.app ||= {}).introRole = role;
  saveState();
}

function openTour(role = getState().app?.introRole) {
  import('@core/product-tour.js')
    .then(module => module.startProductTour({ role }))
    .catch(() => showToast(i18nText("feature.home.theTourCouldNotBeOpened", null, "The tour could not be opened."), 'error'));
}

/**
 * Runs the "Jump to the Action" flow and, on success, swaps the welcome
 * card's content in place for a short confirmation pane (character name +
 * a link to the Essentials quickstart doc) instead of silently navigating
 * away. Safe to call more than once concurrently (e.g. if the delegated
 * container click handler and this direct listener both fire for the same
 * click) — only the first call actually runs.
 */
async function runQuickStart(overlayEl) {
  if (quickStartInFlight) return;
  quickStartInFlight = true;
  const button = overlayEl?.querySelector('[data-intro="quick-start"]');
  const label = button?.querySelector('strong');
  const originalLabel = label?.textContent;
  if (button) { button.disabled = true; label.textContent = i18nText("feature.home.preparingYourAdventure", null, "Preparing your adventure…"); }
  overlayEl?.setAttribute('aria-busy', 'true');
  try {
    const result = await quickStart();
    if (result && overlayEl?.isConnected) {
      renderQuickStartConfirmation(overlayEl, result);
    }
  } finally {
    quickStartInFlight = false;
    overlayEl?.removeAttribute('aria-busy');
    if (button?.isConnected) { button.disabled = false; label.textContent = originalLabel; }
  }
}

/** Replace the welcome card's contents with a short "you're playing as X" confirmation + doc link. */
function renderQuickStartConfirmation(overlayEl, { character, adventure }) {
  const card = overlayEl.querySelector('.welcome-card');
  if (!card) return;
  const strong = text => `<strong>${escHtml(text)}</strong>`;
  // A GM is handing the characters out, not playing one.
  const running = getState().app?.introRole === 'gm';
  if (running) character = null;
  const charLine = running
    ? i18nText('feature.home.landing.gmReady', { value0: strong(adventure.title) }, '{{value0}} is loaded, and its three characters are ready to hand out.')
    : character
    ? `${i18nText('feature.home.characterReadyFor', { value0: strong(character.name), value1: strong(adventure.title) }, '{{value0}} is ready for {{value1}}.')} ${escHtml(character.tagline || '')}`
    : i18nText('feature.home.adventureLoadedChoose', { value0: strong(adventure.title) }, '{{value0}} is loaded. Choose or make a character when you are ready.');
  card.innerHTML = `
    <span style="font-size:3rem;">🏮</span>
    <h1 data-i18n="feature.home.theTableIsSet">The table is set.</h1>
    <p style="color:var(--text2);font-size:1.05rem;margin:0;">
      ${charLine}
    </p>
    <div class="welcome-docs">
      <p style="margin:0;font-weight:500;" data-i18n="feature.home.keepOneNearby">Keep one of these nearby:</p>
      <ul>
        <li><a href="${ESSENTIALS_DOC_URL}" target="_blank" rel="noopener" data-i18n="feature.home.linkEssentials">Essentials</a> <span data-i18n="feature.home.linkEssentialsShortDesc">— the short rules reference</span></li>
        <li><a href="${CAMPFIRE_DOC_URL}" target="_blank" rel="noopener" data-i18n="feature.home.linkCampfire">Campfire Mode</a> <span data-i18n="feature.home.linkCampfireShortDesc">— the rules on a handful of pages</span></li>
      </ul>
    </div>
    <div class="welcome-actions">
      <button class="btn btn-gold btn-large" data-action="enter-game" style="font-weight:700;border-width:2px;" data-i18n="feature.home.enterTheGame">Enter the Game</button>
      ${running
        ? `<button class="btn btn-secondary" data-setup-route="roster">${H('gmRoster', 'See the characters')}</button>`
        : character
        ? '<button class="btn btn-secondary" data-setup-route="characters" data-i18n="feature.home.readYourCharacter">Read your character</button>'
        : '<button class="btn btn-secondary" data-setup-route="characters" data-i18n="feature.home.makeACharacter">Make a character</button>'}
      <button class="btn btn-secondary" data-setup-route="dice" data-i18n="feature.home.makeAPracticeRoll">Make a practice roll</button>
      <p class="welcome-subtext" data-i18n="feature.home.setupRoutesHelp">The character roster contains the ready-made characters. The dice roller lets you try the core mechanic before opening a scene.</p>
    </div>
  `;
  const confirmationHeading = card.querySelector('h1');
  confirmationHeading.tabIndex = -1;
  confirmationHeading.focus();
  card.querySelectorAll('[data-setup-route]').forEach(button => {
    button.addEventListener('click', () => {
      overlayEl.remove();
      overlayShown = false;
      overlayEl.restoreWelcomeView?.();
      markWelcomeSeen();
      // Both routes start with the character just handed over: "Read your
      // character" opens their sheet, not the roster, and the practice roll
      // is rolled for them. With no starter loaded, it opens the wizard.
      const route = button.dataset.setupRoute;
      if (route === 'roster') {
        goTo('characters');
      } else if (character?.id) {
        selectForTable(character.id);
        handlePartyAction(route === 'characters' ? 'open-sheet' : 'roll-as', character.id);
      } else if (route === 'characters') {
        handlePartyAction('new-char');
      } else {
        window.location.hash = route;
      }
    });
  });
  card.querySelector('[data-action="enter-game"]')?.addEventListener('click', () => {
    // The character just handed over is who this player is playing.
    if (character?.id) selectForTable(character.id);
    overlayEl.remove();
    overlayShown = false;
    overlayEl.restoreWelcomeView?.();
    markWelcomeSeen();
    window.location.hash = 'adventure-manager';
  });
}

function markWelcomeSeen() {
  const state = getState();
  if (!state.app) state.app = {};
  state.app.welcomeSeen = true;
  saveState();
}

/** Shows the intro once, on whichever page a new visitor lands: Home, or the Player view on a phone. */
export function checkWelcomeOverlay() {
  const state = getState();
  const welcomeSeen = state.app?.welcomeSeen || false;
  // Already seated at a table: the card's "Join a session" is done, and it
  // covered the screen when a player was sent Home from a GM-only page.
  if (!welcomeSeen && !overlayShown && !isConnectedToServer()) {
    // Delay a bit so the home page renders first
    setTimeout(() => showWelcomeOverlay(), 400);
  }
}

// ─── QUICK START LOGIC ───────────────────────────────────────────────

// js/features/home/index.js

const PREGENS_URL = '/data/pre-gens.json';

/**
 * "Jump to the Action" — loads the pre-bundled one-shot adventure (The
 * Lantern at Dusk), makes sure the pre-generated characters exist in the
 * roster, starts the adventure, and marks the welcome tour seen.
 *
 * Returns `{ character, adventure }` on success (character is the one
 * pregen flagged `recommendedFor: "Jump to the Action"` in pre-gens.json,
 * falling back to the first pregen loaded/found if that flag is missing)
 * so the caller can show a confirmation naming who you're playing, or
 * `null`/`undefined` on failure (a toast has already been shown either way).
 */
async function quickStart() {
    console.log('[QuickStart] Starting quick start...');
    try {
        const state = getState();

        // 1. Import adventure manager early so we can sync its cache
        const advModule = await import('@features/adventure-manager/index.js');

        // 2. Ensure the adventure is loaded into state
        let adventure = state.adventures?.find(a => a.id === 'lantern_at_dusk');
        if (!adventure) {
            console.log('[QuickStart] Adventure not in state, loading from file...');
            const loaded = await advModule.loadAdventureFromFile('lantern_at_dusk');
            if (!loaded) {
                console.error('[QuickStart] loadAdventureFromFile failed.');
                showToast(i18nText("feature.home.couldNotLoadTheStarterAdventureCheck", null, "The starter adventure could not load. Check your connection and try again, or open Adventure Manager to choose an adventure."), 'error');
                return null;
            }
            // Re-fetch state after load
            const newState = getState();
            adventure = newState.adventures?.find(a => a.id === 'lantern_at_dusk');
            if (!adventure) {
                console.error('[QuickStart] Adventure still not found after loading.');
                showToast(i18nText("feature.home.starterAdventureNotFoundAfterLoading", null, "Starter adventure not found after loading."), 'error');
                return null;
            }
            console.log('[QuickStart] Adventure loaded successfully:', adventure.title);
        } else {
            console.log('[QuickStart] Adventure already in state.');
        }

        // ─── ROBUST FIX: Sync the adventure-manager's internal cache ────
        advModule.loadAdventuresFromState();
        console.log('[QuickStart] Adventure manager cache synced with state.');

        // 3. Load pre‑generated characters if any are missing from the roster,
        // and figure out which one to hand the player by default.
        if (!state.characters) state.characters = [];
        let featuredCharacter = null;
        console.log('[QuickStart] Checking pre-gens...');
        try {
            const response = await fetch(PREGENS_URL);
            if (response.ok) {
                const chars = parsePregens(await response.json());
                if (Array.isArray(chars) && chars.length > 0) {
                    let added = 0;
                    chars.forEach(char => {
                        const existing = findExistingPregen(state.characters, char);
                        if (!existing) {
                            if (!char.id) char.id = 'pregen-' + Date.now() + '-' + Math.random().toString(36).substr(2, 6);
                            state.characters.push(char);
                            added++;
                        }
                        if (char.recommendedFor === 'Jump to the Action') {
                            featuredCharacter = existing || char;
                        }
                    });
                    if (!featuredCharacter) featuredCharacter = state.characters.find(c => chars.some(pc => pc.name === c.name)) || chars[0];
                    if (added > 0) {
                        saveState();
                        console.log(`[QuickStart] Added ${added} pre-gens.`);
                    }
                }
            } else {
                console.warn('[QuickStart] Pre-gen fetch failed with status:', response.status);
                showToast(i18nText("feature.home.couldNotLoadPreGensHTTPValue", { value0: response.status }, "Could not load pre‑gens (HTTP {{value0}})."), 'warning');
            }
        } catch (e) {
            console.warn('[QuickStart] Pre‑gen load error:', e);
            showToast(i18nText("feature.home.theAdventureIsAvailableButStarterCharacters", null, "The adventure is available, but starter characters could not load. Retry when connected, or create a character from Characters."), 'warning');
            // Non-fatal: the adventure remains usable without a pregen.
        }

        // 4. Start the adventure
        console.log('[QuickStart] Calling startAdventure...');
        const started = advModule.startAdventure('lantern_at_dusk');
        console.log('[QuickStart] startAdventure returned:', started);
        if (!started) {
            console.error('[QuickStart] startAdventure failed.');
            showToast(i18nText("feature.home.failedToStartAdventureCheckConsoleFor", null, "The adventure could not start. Try again, or open Adventure Manager to continue setup."), 'error');
            return null;
        }

        console.log('[QuickStart] Quick start completed successfully.');
        return { character: featuredCharacter, adventure };

    } catch (error) {
        console.error('[QuickStart] Unhandled error:', error);
        showToast(i18nText("feature.home.quickStartFailedValue", { value0: error.message || i18nText('common.unknownError', null, 'unknown error') }, "Quick Start failed: {{value0}}"), 'error');
        return null;
    }
}

/**
 * Fallback path for triggering Jump to the Action somewhere the welcome
 * overlay isn't present to show its own confirmation pane (e.g. a future
 * button elsewhere in the app) — does the same setup, then falls back to a
 * toast + direct navigation instead of the in-overlay confirmation step.
 */
async function quickStartAndGo() {
    const result = await quickStart();
    if (!result) return;
    markWelcomeSeen();
    window.location.hash = 'adventure-manager';
    const who = result.character ? ` as ${result.character.name}` : '';
    showToast(i18nText("feature.home.underwayValueValue", { value0: result.adventure.title, value1: who }, "Underway — \"{{value0}}\"{{value1}}"), 'success');
}
// ─── Event Handling ──────────────────────────────────────────────────

/** Navigate to the character tab */
function navigateToCharacters() {
  const charBtn = document.querySelector('.sidebar-nav button[data-tab="characters"]');
  if (charBtn) {
    charBtn.click();
    return;
  }
  // Fallback: use router
  import('@js/router.js')
    .then(module => module.navigate('characters'))
    .catch(() => showToast(i18nText("feature.home.characterEditorNotAvailable", null, "Character editor not available"), 'error'));
}

/** Scroll to any slide by its ID */
function scrollToSlide(id) {
  const target = document.getElementById(id);
  if (target) {
    target.scrollIntoView({ behavior: 'smooth' });
  }
}

/** Handle click events via delegation */
function handleContainerClick(e) {
  const roleCard = e.target.closest('[data-intro="role"]');
  if (roleCard) { rememberRole(roleCard.dataset.id); showWelcomeOverlay(roleCard.dataset.id); return; }
  const tr = e.target.closest('[data-tr]');
  if (tr) { e.preventDefault(); handleTryRoll(tr.dataset.tr, tr.dataset.value, tr.dataset.focus); return; }
  const target = e.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;

  if (handlePartyAction(action, target.dataset.id)) { e.preventDefault(); return; }
  if (action === 'create-char') {
    e.preventDefault();
    navigateToCharacters();
  } else if (action === 'rules-link') {
    e.preventDefault();
    scrollToSlide('slide-rules');
  } else if (action === 'toolkit-link') {
    e.preventDefault();
    scrollToSlide('slide-toolkit');
  } else if (action === 'quick-start') {
    e.preventDefault();
    // The overlay's own click listener (added in showWelcomeOverlay) already
    // handles this exact click since the overlay lives inside this same
    // delegated container — don't also fire it here, or Jump to the Action
    // runs twice. runQuickStart()'s quickStartInFlight guard makes this a
    // no-op if it somehow does double-fire, but avoid it outright: only
    // handle this action here for the case where the quick-start button
    // was reached some other way (no overlay present).
    if (!document.getElementById('welcome-overlay')) {
      quickStartAndGo();
    }
  } else if (action === 'product-tour') {
    e.preventDefault();
    openTour();
  } else if (action === 'dismiss-welcome') {
    e.preventDefault();
    const overlay = document.getElementById('welcome-overlay');
    if (overlay) {
      overlay.remove();
      overlayShown = false;
    }
    markWelcomeSeen();
  }
}

// ─── Characters section ──────────────────────────────────────────────

let pregenCache = null;
async function loadPregens() {
  if (pregenCache) return pregenCache;
  const response = await fetch(PREGENS_URL);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  pregenCache = parsePregens(await response.json());
  return pregenCache;
}

/** The player's party if they have one; otherwise the three starters. */
async function renderParty() {
  const grid = container?.querySelector('#home-party-grid');
  if (!grid) return;
  const roster = (getState().characters || []).filter(c => c && c.name);
  const heading = partyHeading({ roster: roster.length > 0 });
  container.querySelector('#home-party-title').textContent = heading.title;
  container.querySelector('#home-party-lead').textContent = heading.lead;
  const footer = container.querySelector('#home-party-footer');

  if (roster.length) {
    const shown = roster.slice(0, 6);
    grid.innerHTML = shown.map(c => characterCard(c, { mode: 'roster' })).join('');
    footer.innerHTML = `
      ${roster.length > shown.length ? `<span class="text-muted">${escHtml(i18nText('feature.home.cards.moreCharacters', { value0: roster.length - shown.length }, '+{{value0}} more on the Characters page'))}</span>` : ''}
      <button class="btn btn-secondary" data-action="create-char">${escHtml(i18nText('feature.home.cards.manageCharacters', null, 'All characters'))}</button>
      <button class="btn btn-ghost" data-action="new-char">${escHtml(i18nText('feature.home.cards.newCharacter', null, '+ New character'))}</button>`;
    return;
  }
  if (!import.meta.env.HAS_STARTER) {
    container.querySelector('#home-party-title').textContent = 'Your party';
    container.querySelector('#home-party-lead').textContent = 'Create a character to get started.';
    grid.innerHTML = '<button class="btn btn-primary" data-action="new-char">New character</button>';
    footer.replaceChildren();
    return;
  }
  try {
    const pregens = await loadPregens();
    if (!container) return;
    grid.innerHTML = pregens.map(c => characterCard(c, { mode: 'starter' })).join('');
    footer.innerHTML = `
      <button class="btn btn-primary" data-action="quick-start">${escHtml(i18nText('feature.home.beginTheLanternAtDusk', null, 'Begin — The Lantern at Dusk'))}</button>
      <button class="btn btn-ghost" data-action="new-char">${escHtml(i18nText('feature.home.cards.makeYourOwn', null, 'Make your own'))}</button>`;
  } catch (e) {
    grid.innerHTML = `<p class="text-muted">${escHtml(i18nText('feature.home.cards.startersUnavailable', null, 'The starter characters could not load. Make your own from Characters.'))}</p>`;
    footer.innerHTML = `<button class="btn btn-primary" data-action="new-char">${escHtml(i18nText('feature.home.cards.newCharacter', null, '+ New character'))}</button>`;
  }
}

function goTo(tab) {
  const btn = document.querySelector(`.sidebar-nav button[data-tab="${tab}"]`);
  if (btn) btn.click(); else location.hash = tab;
}

function selectForTable(id) {
  import('@core/vtt-store.js').then(({ vttStore }) => {
    try { vttStore.setState({ selectedCharacterId: id, selectedCharacterIds: [id] }); } catch { /* ignore */ }
  }).catch(() => {});
}

async function adoptPregen(id) {
  try {
    const pregen = (await loadPregens()).find(c => c.id === id);
    if (!pregen) return;
    const state = getState();
    state.characters ||= [];
    let char = findExistingPregen(state.characters, pregen);
    if (!char) {
      char = JSON.parse(JSON.stringify(pregen));
      state.characters.push(char);
      saveState();
    }
    selectForTable(char.id);
    showToast(i18nText('feature.home.cards.adopted', { value0: char.name }, '{{value0}} is yours. Their sheet is open.'), 'success');
    sessionStorage.setItem('fe-pending-character-editor', char.id);
    goTo('characters');
  } catch (e) {
    showToast(i18nText('feature.home.cards.startersUnavailable', null, 'The starter characters could not load. Make your own from Characters.'), 'error');
  }
}

function handlePartyAction(action, id) {
  if (action === 'open-sheet') { sessionStorage.setItem('fe-pending-character-editor', id); goTo('characters'); return true; }
  if (action === 'roll-as') { sessionStorage.setItem('fe-pending-roll-for', id); goTo('dice'); return true; }
  if (action === 'to-table') { selectForTable(id); goTo('vtt'); return true; }
  if (action === 'adopt-pregen') { adoptPregen(id); return true; }
  if (action === 'new-char') {
    showToast(i18nText('feature.home.landing.openingWizard', null, 'Opening the character wizard…'), 'info');
    import('@features/characters/wizard.js').then(m => (m.openWizard || m.default?.openWizard || (() => goTo('characters')))()).catch(() => goTo('characters'));
    return true;
  }
  if (action === 'party-link') { scrollToSlide('slide-party'); return true; }
  if (action === 'open-dashboard') { goTo('dashboard'); return true; }
  if (action === 'resume-encounter') { sessionStorage.setItem('fe-pending-combat-tracker', id); goTo('encounters'); return true; }
  return false;
}

// ─── Try a roll ──────────────────────────────────────────────────────

let trySetup = { pool: 4, dv: 3, position: 'controlled' };
let tryResult = null;

function renderTryRoll() {
  const el = container?.querySelector('#home-try-roll');
  if (!el) return;
  el.innerHTML = tryRollHtml(trySetup, tryResult);
  const row = tryResult ? OUTCOME_ROW[tryResult.outcomeCode] : null;
  container.querySelectorAll('[data-outcome-row]').forEach(tr => tr.classList.toggle('is-rolled', tr.dataset.outcomeRow === row));
}

function handleTryRoll(field, value, focusKey) {
  if (field === 'roll') {
    const { pool, dv, position } = clampSetup(trySetup);
    tryResult = performRoll(pool, 0, dv, position, 0);
  } else {
    trySetup = clampSetup({ ...trySetup, [field]: field === 'position' ? value : Number(value) });
    tryResult = null;
  }
  renderTryRoll();
  // Keep keyboard focus on the control that was pressed (it was redrawn).
  const again = container?.querySelector(`[data-focus="${focusKey}"]`);
  (again && !again.disabled ? again : container?.querySelector('[data-focus="roll"]'))?.focus();
}

// ─── Tonight's table ─────────────────────────────────────────────────

function renderTableStrip() {
  const el = container?.querySelector('#home-table-strip');
  if (el) el.innerHTML = tableStripHtml(getState());
}

// ─── Public API ──────────────────────────────────────────────────────

/**
 * Render the home tab into the given container element.
 * @param {HTMLElement} el - The container to render into.
 */
export function render(el) {
  container = el;
  container.innerHTML = buildHTML();
  injectStyles();
  attachEvents();
  renderParty();
  renderTableStrip();
  renderTryRoll();
  // Show welcome overlay if not seen
  checkWelcomeOverlay();
}

/**
 * Attach event listeners – uses delegation on the container.
 * Call this after render (or if the DOM changes).
 */
export function attachEvents() {
  if (!container) return;
  // Remove any previous listener to avoid duplicates
  if (container._listener) {
    container.removeEventListener('click', container._listener);
  }
  const listener = handleContainerClick;
  container.addEventListener('click', listener);
  container._listener = listener;
}

/**
 * Clean up event listeners and optional state.
 */
export function dispose() {
  if (container && container._listener) {
    container.removeEventListener('click', container._listener);
    delete container._listener;
  }
  container = null;
}

/** Returning to the landing page shows the party as it is now. */
export function onActivate() {
  renderParty();
  renderTableStrip();
}
