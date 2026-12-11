import { parsePregens, findExistingPregen } from './pregens.js';
import { characterCard, partyHeading } from './character-cards.js';
import { tryRollHtml, clampSetup, OUTCOME_ROW } from './try-roll.js';
import { tableStripHtml } from './table-strip.js';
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

/** Build the full HTML string */
function buildHTML() {
  return `
    <!-- SLIDE 1: HERO -->
    <section class="home-slide home-hero" id="slide-hero" role="region" aria-label="Hero" data-i18n-attr="aria-label:feature.home.hero">
      <div class="slide-content">
        <div class="hero-badge" data-i18n="feature.home.aRoleplayingGameOfTheAmaranthine">A roleplaying game of the Amaranthine</div>
        <h1 class="hero-title"><span class="gold">Fate's</span> Edge</h1>
        <p class="hero-subtitle">
          Dice and cards settle the danger. What you owe one another is harder.
          <span class="hero-attribution">Free rules and a browser toolkit for players and GMs.</span>
        </p>
        <div class="hero-quote">
          <p>“Eight is the world. Nobody sensible counts past it.”</p>
        </div>
        <div class="hero-actions">
          ${import.meta.env.HAS_STARTER ? `<button class="btn btn-primary btn-large" data-action="quick-start" data-i18n="feature.home.beginTheLanternAtDusk">Begin — The Lantern at Dusk</button>` : ``}
          <a href="#slide-party" class="btn btn-secondary" data-action="party-link" data-i18n="feature.home.meetTheCharacters">Meet the characters</a>
          <a href="#" class="btn btn-secondary" data-action="create-char" data-i18n="feature.home.makeSomeone">Make someone</a>
          <a href="#slide-rules" class="btn btn-ghost" data-action="rules-link" data-i18n="feature.home.readTheRules">Read the rules</a>
          <a href="#slide-toolkit" class="btn btn-ghost" data-action="toolkit-link" data-i18n="feature.home.openTheToolkit">Open the toolkit</a>
          <button class="btn btn-ghost" data-action="product-tour" data-i18n="feature.home.takeTheTour">Take the tour</button>
        </div>
        <div id="home-table-strip"></div>
      </div>
      <div class="scroll-indicator" aria-hidden="true">
        <span>Further in</span>
        <div class="scroll-arrow">↓</div>
      </div>
    </section>

    <!-- SLIDE 1b: CHARACTERS — the player's own party, or the starters -->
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

    <!-- SLIDE 2: CORE RULES -->
    <section class="home-slide home-rules" id="slide-rules" role="region" aria-label="Core Rules" data-i18n-attr="aria-label:feature.home.coreRules">
      <div class="slide-content">
        <div class="section-header">
          <span class="section-number">01</span>
          <h2 data-i18n="feature.home.coreMechanics">Core Mechanics</h2>
          <p>One roll answers two questions: did you do it, and what did it set loose?</p>
        </div>
        <div class="golden-rule">
          <p><strong>When in doubt:</strong> choose the reading that leaves the players with a decision. DV 3, Position Controlled, and let the dice fall.</p>
        </div>
        <div class="mechanics-grid">
          ${buildMechanicsCard('Dice Pool', 'Attribute + Skill', 'Roll d10s. 6+ = success. 10 = 2 successes.')}
          ${buildMechanicsCard('Difficulty (DV)', '2 – 5+', '2 = routine · 3 = default · 4 = hard · 5+ = extreme')}
          ${buildMechanicsCard('Position', 'Dominant · Controlled · Desperate', 'Re-roll 1 failure · normal · re-roll 1 success')}
          ${buildMechanicsCard('Boons', '0–5', 'Earn on a Partial (1) or a Miss (2). Spend before a roll to improve Position one step, to assist an ally, or to activate an Asset.')}
        </div>
        <div class="matrix-section tr-section">
          <h3 id="home-try-roll-title">${escHtml(i18nText('feature.home.tryRoll.title', null, 'Try a roll'))}</h3>
          <div id="home-try-roll"></div>
        </div>
        ${buildOutcomeMatrix()}
        <div class="rules-nav">
          <a href="#slide-characters" class="btn btn-primary" data-action="create-char" data-i18n="feature.home.buildACharacter">Build a character →</a>
        </div>
      </div>
    </section>

    <!-- SLIDE 3: CHARACTER CREATION -->
    <section class="home-slide home-characters" id="slide-characters" role="region" aria-label="Character Creation" data-i18n-attr="aria-label:feature.home.characterCreation">
      <div class="slide-content">
        <div class="section-header">
          <span class="section-number">02</span>
          <h2 data-i18n="feature.home.characterCreation">Character Creation</h2>
          <p>Start with a person, then spend 32 XP deciding what they can do. Aim for five dice in the thing they are for.</p>
        </div>
        <div class="quick-start">
          <p><strong>In order:</strong> Concept → Attributes → Skills → Talents → Bonds &amp; Complications</p>
        </div>
        <div class="creation-grid">
          ${buildCreationCard('', 'Attributes', 'Body · Wits · Spirit · Presence<br />Rated 1–5. Cost: new rating × 3 XP per step.', 'Body 3 costs 15 XP total')}
          ${buildCreationCard('', 'Skills', 'Twelve skills, rated 0–5 and never above their Attribute. Cost: new level × 2 XP per step.', 'Melee, Stealth, Lore, Arcana, and eight more')}
          ${buildCreationCard('', 'Talents', 'Training, gifts, and practiced advantages. Minor (2–3 XP), Major (4–6 XP), Prestige (7–10 XP).', 'Keen Senses · Weapon Mastery · Silver Tongue')}
          ${buildCreationCard('', 'Bonds & Complications', 'Take up to two in total, in any mix. Each gives 2 more XP, to a maximum of 36. A Complication also hands the GM a Story Beat every scene.', '“I left my brother at the gate.” · “The magistrate knows my old name.”')}
        </div>
        <div class="creation-actions">
          <button class="btn btn-primary btn-large" data-action="create-char" data-i18n="feature.home.startBuilding">Start building</button>
        </div>
      </div>
    </section>

    <!-- SLIDE 4: DIGITAL TOOLKIT (NEW) -->
    <section class="home-slide home-toolkit" id="slide-toolkit" role="region" aria-label="Digital Toolkit" data-i18n-attr="aria-label:feature.home.digitalToolkit">
      <div class="slide-content">
        <div class="section-header">
          <span class="section-number">03</span>
          <h2 data-i18n="feature.home.theToolkit">The toolkit</h2>
          <p>The things most likely to slow a session down, kept in one place.</p>
        </div>
        <div class="toolkit-grid">
          ${buildToolkitCard('', 'Dice Roller', 'Set Position and DV, roll the pool, and count successes and Story Beats.')}
          ${buildToolkitCard('', 'Character Sheets', 'Keep attributes, skills, talents, Bonds, and Complications together. Export a PDF when paper is easier.')}
          ${buildToolkitCard('', 'Encounter Tracker', 'Build the opposition, follow the spotlight, and track Resilience, Harm and the clocks that matter.')}
          ${buildToolkitCard('', 'Faction Manager', 'Record allies, enemies, Followers, Assets, and the obligations tying them together.')}
        </div>
        <div class="toolkit-cta">
          <p>Your table stays in your browser. There is no account to make, and the source is open.</p>
          <a href="#" class="btn btn-primary" data-action="create-char" data-i18n="feature.home.openTheCharacterEditor">Open the character editor</a>
        </div>
      </div>
    </section>

    <!-- SLIDE 5: WHY FATE'S EDGE? (re‑focused) -->
    <section class="home-slide home-why" id="slide-why" role="region" aria-label="Why Fate's Edge?">
      <div class="slide-content">
        <div class="section-header">
          <span class="section-number">04</span>
          <h2 data-i18n="feature.home.whatItPlaysLike">What it plays like</h2>
          <p>Three things you will notice in the first hour.</p>
        </div>
        <div class="why-grid">
          ${buildWhyCard('', 'No dead rolls', 'A miss does not stop the scene. It gives the GM a turn of the screw and gives you Boons for what comes next.')}
          ${buildWhyCard('', 'Known risks', 'Position tells you how exposed you are. Story Beats tell the GM how much trouble is waiting. You choose with both in view.')}
          ${buildWhyCard('', 'People before builds', 'Attributes and Skills are enough for a first session. Add Talents and Complications when you know who this person is. The same rules can carry a bar fight or a succession crisis.')}
        </div>
        <div class="why-footer">
          <p>“The road remembers. Every broken wheel leaves a mark, and every lit lamp had someone behind it.”</p>
          <cite>— Dusana of the Raven Road</cite>
        </div>
      </div>
    </section>

    <!-- SLIDE 6: ABOUT THE CREATOR (trimmed, more inviting) -->
    <section class="home-slide home-about" id="slide-about" role="region" aria-label="About the Creator" data-i18n-attr="aria-label:feature.home.aboutTheCreator">
      <div class="slide-content">
        <div class="section-header">
          <span class="section-number">05</span>
          <h2 data-i18n="feature.home.aboutTheCreator">About the Creator</h2>
          <p>Who made this, and why it is free.</p>
        </div>
        <div class="about-grid">
          <div class="about-card">
            <div class="about-icon" aria-hidden="true">&#10022;</div>
            <h3>Nicholas A. Gasper <span class="handle">(Chronophage)</span></h3>
            <p class="about-role">Sysadmin · DevOps · FreeBSD / Linux — 20+ years</p>
            <p class="about-bio">
              Rolling dice since age twelve — three decades of tabletop stories. I live in the Twin Cities, Minnesota.
              This is my first large software project. I built it for fewer pauses to look things up and more time for the decisions that matter.
            </p>
            <blockquote class="about-philosophy">
              <p>“Keep It Stupid — minimal but not fragile. Build from user needs, set a feature limit, layer by layer.”</p>
            </blockquote>
            <p class="about-contact">
              <a href="mailto:support@fates-edge.com">support@fates-edge.com</a> &middot;
              <a href="https://venmo.com/chronophage" target="_blank" rel="noopener noreferrer">Venmo: chronophage</a> &middot;
              <a href="https://twitter.com/chronophage" target="_blank" rel="noopener noreferrer">@chronophage</a> (everywhere)
            </p>
            <p class="about-tagline">Neurodivergent, and it shows in the good parts too.</p>
          </div>
        </div>
      </div>
    </section>
  `;
}

/** Helper: mechanics card */
function buildMechanicsCard(label, value, desc) {
  return `
    <div class="mech-card">
      <div class="mech-label">${label}</div>
      <div class="mech-value">${value}</div>
      <div class="mech-desc">${desc}</div>
    </div>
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

/** Helper: why card */
function buildWhyCard(icon, title, desc) {
  return `
    <div class="why-card">
      <span class="why-icon">${icon}</span>
      <h3>${title}</h3>
      <p>${desc}</p>
    </div>
  `;
}

/** Helper: toolkit card */
function buildToolkitCard(icon, title, desc) {
  return `
    <div class="toolkit-card">
      <span class="toolkit-icon">${icon}</span>
      <h3>${title}</h3>
      <p>${desc}</p>
    </div>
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
              <td><strong>Clean Success</strong></td>
              <td>You get what you want, no cost.</td>
            </tr>
            <tr data-outcome-row="sb">
              <td class="result-symbol">S ≥ DV, SB &gt; 0</td>
              <td><strong>Success with SB</strong></td>
              <td>You succeed, but the world pushes back.</td>
            </tr>
            <tr data-outcome-row="partial">
              <td class="result-symbol">0 &lt; S &lt; DV</td>
              <td><strong>Partial</strong></td>
              <td>You make progress — gain <strong>1 Boon</strong>.</td>
            </tr>
            <tr data-outcome-row="miss">
              <td class="result-symbol">S = 0</td>
              <td><strong>Miss</strong></td>
              <td>You fail, things get worse — gain <strong>2 Boons</strong>.</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="matrix-tip">
        <strong>Keep the scene moving:</strong> a Partial changes the situation. A Miss changes it against you. Neither leaves things where they were.
        <span class="tip-sub">SB = Story Beats — each die showing a <strong>1</strong> gives the GM a Story Beat to spend on complications.</span>
      </div>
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
      padding: 4rem 1.5rem;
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

    /* ===== SCROLL INDICATOR ===== */
    .scroll-indicator {
      position: absolute;
      bottom: 2rem;
      left: 50%; /* rtl-physical: viewport centering */
      transform: translateX(-50%);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.3rem;
      color: var(--text2);
      font-size: 0.7rem;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      opacity: 0.6;
      animation: bob 2s ease-in-out infinite;
    }
    @keyframes bob {
      0%, 100% { transform: translateX(-50%) translateY(0); }
      50% { transform: translateX(-50%) translateY(-8px); }
    }
    .scroll-arrow { font-size: 1.4rem; line-height: 1; }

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
      min-height: min(720px, 85svh);
      padding-block: clamp(3rem, 7vw, 6rem);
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
    .hero-quote {
      margin: 1.5rem auto;
      padding: 1.5rem;
      max-width: 700px;
      background: rgba(201,168,76,0.04);
      border-radius: var(--radius);
      border: 1px solid rgba(201,168,76,0.08);
    }
    .hero-quote p {
      color: var(--text);
      font-style: italic;
      margin: 0;
      font-size: 1.05rem;
    }
    .hero-actions {
      margin: 1.8rem 0;
      display: flex;
      flex-wrap: wrap;
      gap: 0.8rem;
      justify-content: center;
    }
    .hero-footer {
      margin-top: 2.5rem;
      padding-top: 1.5rem;
      border-top: 1px solid var(--border);
      max-width: 620px;
      margin-inline-start: auto;
      margin-inline-end: auto;
      font-style: italic;
      color: var(--text2);
      font-size: 0.9rem;
    }
    .hero-footer cite {
      display: block;
      font-style: normal;
      color: var(--gold);
      margin-top: 0.3rem;
      font-size: 0.85rem;
    }

    /* ===== RULES SLIDE ===== */
    .section-header { text-align: center; margin-bottom: 2rem; }
    .section-number {
      display: inline-block;
      font-size: 0.7rem;
      letter-spacing: 0.2em;
      color: var(--gold);
      opacity: 0.6;
      font-weight: 600;
      margin-bottom: 0.3rem;
    }
    .section-header h2 {
      font-size: clamp(1.8rem, 4vw, 2.6rem);
      color: var(--gold);
      margin-bottom: 0.4rem;
    }
    .section-header p { color: var(--text2); font-size: 1.05rem; }

    .golden-rule {
      margin: 1.5rem 0;
      padding: 1rem 1.5rem;
      background: var(--bg2);
      border-radius: var(--radius);
      border-inline-start: 3px solid var(--gold);
    }
    .golden-rule p { margin: 0; color: var(--text); }

    .mechanics-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 1rem;
      margin: 1.5rem 0;
    }
    .mech-card {
      background: var(--bg2);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 1.2rem;
      text-align: center;
      transition: all 0.3s ease;
    }
    .mech-card:hover {
      transform: translateY(-4px);
      border-color: rgba(201,168,76,0.3);
      box-shadow: 0 8px 30px rgba(0,0,0,0.2);
    }
    .mech-label {
      font-size: 0.65rem;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: var(--text2);
      margin-bottom: 0.3rem;
    }
    .mech-value {
      font-size: clamp(1rem, 1.6vw, 1.3rem);
      font-weight: 700;
      color: var(--gold);
      margin: 0.2rem 0;
    }
    .mech-desc {
      font-size: 0.8rem;
      color: var(--text2);
      line-height: 1.4;
    }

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
      padding: 1rem;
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
    .quick-start {
      margin: 1.5rem 0;
      padding: 1rem;
      background: rgba(201,168,76,0.08);
      border-radius: var(--radius);
      border: 1px solid rgba(201,168,76,0.15);
      text-align: center;
    }
    .quick-start p { margin: 0; color: var(--text); }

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

    /* ===== TOOLKIT SLIDE (NEW) ===== */
    .toolkit-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 1.2rem;
      margin: 1.5rem 0;
    }
    .toolkit-card {
      text-align: center;
      padding: 1.5rem;
      background: var(--bg2);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      transition: all 0.3s ease;
    }
    .toolkit-card:hover {
      transform: translateY(-4px);
      border-color: rgba(201,168,76,0.2);
      box-shadow: 0 8px 30px rgba(0,0,0,0.15);
    }
    .toolkit-icon { font-size: 2.5rem; display: block; margin-bottom: 0.6rem; }
    .toolkit-card h3 { color: var(--gold); font-size: 1.1rem; margin-bottom: 0.4rem; }
    .toolkit-card p { color: var(--text2); font-size: 0.9rem; line-height: 1.5; }

    .toolkit-cta {
      text-align: center;
      margin-top: 1.5rem;
      padding: 1.5rem;
      background: rgba(201,168,76,0.04);
      border-radius: var(--radius);
      border: 1px solid rgba(201,168,76,0.08);
    }
    .toolkit-cta p { margin-bottom: 1rem; color: var(--text2); }

    /* ===== WHY SLIDE ===== */
    .why-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 1.5rem;
      margin: 2rem 0;
    }
    .why-card {
      text-align: center;
      padding: 1.5rem;
      background: var(--bg2);
      border-radius: var(--radius);
      border: 1px solid var(--border);
      transition: all 0.3s ease;
    }
    .why-card:hover {
      transform: translateY(-4px);
      border-color: rgba(201,168,76,0.2);
      box-shadow: 0 8px 30px rgba(0,0,0,0.15);
    }
    .why-icon { font-size: 2.5rem; display: block; margin-bottom: 0.6rem; }
    .why-card h3 { color: var(--gold); font-size: 1.1rem; margin-bottom: 0.4rem; }
    .why-card p { color: var(--text2); font-size: 0.9rem; line-height: 1.5; }

    .why-footer {
      margin-top: 2.5rem;
      padding: 1.5rem;
      text-align: center;
      border-top: 1px solid var(--border);
      font-style: italic;
      color: var(--text2);
    }
    .why-footer cite {
      display: block;
      font-style: normal;
      color: var(--gold);
      margin-top: 0.3rem;
    }

    /* ===== ABOUT SLIDE ===== */
    .home-about {
      background: radial-gradient(ellipse at 70% 30%, rgba(201,168,76,0.04) 0%, transparent 60%);
    }
    .about-grid {
      display: flex;
      justify-content: center;
      margin-top: 1.5rem;
    }
    .about-card {
      max-width: 680px;
      background: var(--bg2);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 2rem 2.2rem;
      text-align: center;
      transition: box-shadow 0.3s ease;
    }
    .about-card:hover {
      box-shadow: 0 8px 30px rgba(0,0,0,0.15);
      border-color: rgba(201,168,76,0.2);
    }
    .about-icon {
      font-size: 3rem;
      margin-bottom: 0.6rem;
    }
    .about-card h3 {
      font-size: 1.4rem;
      color: var(--gold);
      margin-bottom: 0.2rem;
    }
    .handle {
      font-size: 1rem;
      font-weight: 400;
      color: var(--text2);
      margin-inline-start: 0.3rem;
    }
    .about-role {
      font-size: 0.8rem;
      letter-spacing: 0.05em;
      color: var(--text3);
      text-transform: uppercase;
      margin-bottom: 1rem;
    }
    .about-bio {
      color: var(--text);
      font-size: 0.95rem;
      line-height: 1.6;
      margin-bottom: 1.2rem;
    }
    .about-philosophy {
      margin: 1rem 0;
      padding: 1rem 1.5rem;
      background: rgba(201,168,76,0.04);
      border-radius: var(--radius);
      border-inline-start: 3px solid var(--gold);
      font-style: italic;
      color: var(--text2);
      font-size: 0.9rem;
      text-align: start;
    }
    .about-contact {
      margin: 1rem 0 0.5rem;
      font-size: 0.9rem;
      color: var(--text2);
    }
    .about-contact a {
      color: var(--gold);
      text-decoration: none;
    }
    .about-contact a:hover {
      text-decoration: underline;
    }
    .about-tagline {
      font-size: 0.85rem;
      color: var(--text3);
      margin-top: 1.2rem;
      line-height: 1.5;
    }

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
      .home-slide, .scroll-indicator { animation: none; }
      #tab-home .btn { transition: none; }
    }
    @media (max-width: 768px) {
      .home-slide { padding: 3rem 1rem; min-height: auto; }
      .home-hero { min-height: auto; padding-top: 2rem; }
      .hero-quote { padding: 1rem; margin: 1rem 0; }
      .mechanics-grid { grid-template-columns: 1fr 1fr; }
      .creation-grid { grid-template-columns: 1fr 1fr; }
      .toolkit-grid { grid-template-columns: 1fr 1fr; }
      .why-grid { grid-template-columns: 1fr; }
      .table-wrap { font-size: 0.75rem; }
      .table-wrap th, .table-wrap td { padding: 0.4rem 0.6rem; }
      .scroll-indicator { display: none; }
    }
    @media (max-width: 600px) {
      .about-card { padding: 1.5rem 1.2rem; }
      .about-philosophy { padding: 0.8rem; }
      .welcome-card { padding: 1.5rem; }
    }
    @media (max-width: 480px) {
      .mechanics-grid { grid-template-columns: 1fr; }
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

function showWelcomeOverlay() {
  if (overlayShown) return;
  overlayShown = true;

  // Build the overlay
  const overlay = document.createElement('div');
  overlay.className = 'welcome-overlay';
  overlay.id = 'welcome-overlay';
  overlay.innerHTML = `
    <div class="welcome-card">
      <span style="font-size:2.6rem;color:var(--gold-dark);" aria-hidden="true">&#10022;</span>
      <h1 data-i18n="feature.home.welcomeToFateSEdge">Welcome to Fate's Edge</h1>
      ${import.meta.env.HAS_STARTER ? `<p style="color:var(--text2);font-size:1.05rem;margin:0;" data-i18n="feature.home.welcomeIntro">Try a starter adventure, join your group, or explore the rules.</p>` : `<p>Join your group or explore the rules.</p>`}

      <div class="welcome-docs">
        <p style="margin:0;font-weight:500;" data-i18n="feature.home.shortWaysIn">The short ways in:</p>
        <ul>
          ${import.meta.env.HAS_STARTER ? `<li><a href="/data/docs/resources/Reading-Guide.html" target="_blank" rel="noopener noreferrer" data-i18n="feature.home.linkReadingGuide">Reading guide</a> <span data-i18n="feature.home.linkReadingGuideDesc">— where to find rules, setting, and table aids</span></li>
          <li><a href="/data/docs/resources/Fates_-_Edge_-_-Essentials.html" target="_blank" rel="noopener noreferrer" data-i18n="feature.home.linkEssentials">Essentials</a> <span data-i18n="feature.home.linkEssentialsDesc">— enough rules to begin</span></li>
          <li><a href="/data/docs/resources/Fates_-_Edge_-_-Playing-_-and-_-Running-_-Fate's-_-Edge.html" target="_blank" rel="noopener noreferrer" data-i18n="feature.home.linkPlayingRunning">Playing &amp; Running Fate's Edge</a> <span data-i18n="feature.home.linkPlayingRunningDesc">— the complete rules</span></li>
          <li><a href="${CAMPFIRE_DOC_URL}" target="_blank" rel="noopener noreferrer" data-i18n="feature.home.linkCampfire">Campfire Mode</a> <span data-i18n="feature.home.linkCampfireDesc">— a short version to print and pass around</span></li>
        ` : `<li><a href="/data/docs/srd/index.html">System Reference Document</a></li>`}</ul>
      </div>

      <div class="welcome-actions">
        ${import.meta.env.HAS_STARTER ? `<button class="btn btn-gold btn-lg" data-action="quick-start" data-i18n="feature.home.startTheLantern">Start The Lantern at Dusk</button>
        <p class="welcome-subtext" data-i18n="feature.home.startTheLanternHelp">Adds the starter adventure and the full ready-made character roster to this browser. Existing starter characters are kept. No account is needed to try it.</p>` : ``}
        <button class="btn btn-secondary" data-action="join-session" data-i18n="feature.home.joinASession">Join a session</button>
        <p class="welcome-subtext" data-i18n="feature.home.joinASessionHelp">Have your host’s server address and room details ready. Choose server and campaign details, or paste a managed-room connection.</p>
        <button class="btn btn-secondary" data-action="dismiss-welcome" data-i18n="feature.home.takeMeToTheToolkit">Take me to the toolkit</button>
      </div>
      <p class="welcome-footer" data-i18n="feature.home.welcomeFooter">Solo work is saved in this browser. Use Export Data to keep a backup before changing devices or clearing browser data. Return here from Settings → Show Welcome Card.</p>
    </div>
  `;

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

  const heading = overlay.querySelector('h1');
  heading.tabIndex = -1;
  heading.focus();
  overlay.querySelector('[data-action="join-session"]')?.addEventListener('click', () => {
    closeWelcome();
    markWelcomeSeen();
    window.location.hash = '#join';
  });

  // Event listeners
  const quickBtn = overlay.querySelector('[data-action="quick-start"]');
  const dismissBtn = overlay.querySelector('[data-action="dismiss-welcome"]');

  quickBtn?.addEventListener('click', () => {
    runQuickStart(overlay);
  });

  dismissBtn?.addEventListener('click', () => {
    closeWelcome();
    markWelcomeSeen();
  });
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
  const button = overlayEl?.querySelector('[data-action="quick-start"]');
  const originalLabel = button?.textContent;
  if (button) { button.disabled = true; button.textContent = i18nText("feature.home.preparingYourAdventure", null, "Preparing your adventure…"); }
  overlayEl?.setAttribute('aria-busy', 'true');
  try {
    const result = await quickStart();
    if (result && overlayEl?.isConnected) {
      renderQuickStartConfirmation(overlayEl, result);
    }
  } finally {
    quickStartInFlight = false;
    overlayEl?.removeAttribute('aria-busy');
    if (button?.isConnected) { button.disabled = false; button.textContent = originalLabel; }
  }
}

/** Replace the welcome card's contents with a short "you're playing as X" confirmation + doc link. */
function renderQuickStartConfirmation(overlayEl, { character, adventure }) {
  const card = overlayEl.querySelector('.welcome-card');
  if (!card) return;
  const strong = text => `<strong>${escHtml(text)}</strong>`;
  const charLine = character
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
      ${character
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
      if (character?.id) {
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

function checkWelcomeOverlay() {
  const state = getState();
  const welcomeSeen = state.app?.welcomeSeen || false;
  // Already seated at a table: the card's "Join a session" is done, and it
  // covered the screen when a player was sent Home from a GM-only page.
  if (!welcomeSeen && !overlayShown && !isConnectedToServer()) {
    // Delay a bit so the home page renders first
    setTimeout(showWelcomeOverlay, 400);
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
    import('@core/product-tour.js')
      .then(module => module.startProductTour())
      .catch(() => showToast(i18nText("feature.home.theTourCouldNotBeOpened", null, "The tour could not be opened."), 'error'));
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
