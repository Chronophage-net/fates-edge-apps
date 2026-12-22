// features/about/index.js
/**
 * About Fate's Edge: what the game plays like, and who made it.
 *
 * One page for what used to be told twice: Home's last two slides and the
 * creator panel in Settings. Home keeps the start/resume job, Settings the
 * settings; both link here. Reached from Docs, Home and Settings, not the
 * sidebar.
 *
 * This is an app page rather than a file in data/docs on purpose: that
 * directory is synced from fates-edge-docs and pruned to an allowlist, so
 * a document added only here would be deleted by the next sync.
 */

import { t as i18nText } from '@core/i18n.js';
import { escHtml } from '@core/utils.js';
import { APP_VERSION } from '@core/version.js';

const L = (key, fallback, params = null) => i18nText(`feature.about.${key}`, params, fallback);

const WHY = [
    ['noDeadRolls', 'No dead rolls', 'A miss does not stop the scene. It gives the GM a turn of the screw and gives you Boons for what comes next.'],
    ['knownRisks', 'Known risks', 'Position tells you how exposed you are. Story Beats tell the GM how much trouble is waiting. You choose with both in view.'],
    ['peopleBeforeBuilds', 'People before builds', 'Attributes and Skills are enough for a first session. Add Talents and Complications when you know who this person is. The same rules can carry a bar fight or a succession crisis.'],
];

const STYLE = `
.about-page { max-width: 960px; margin: 0 auto; display: flex; flex-direction: column; gap: 2.5rem; }
.about-page .about-lead { color: var(--text2); max-width: 60ch; }
.about-page .why-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 1.5rem; margin-top: 1rem; }
.about-page .why-card { padding: 1.5rem; background: var(--bg2); border-radius: var(--radius); border: 1px solid var(--border); }
.about-page .why-card h3 { color: var(--gold); font-size: 1.1rem; margin-bottom: 0.4rem; }
.about-page .why-card p { color: var(--text2); font-size: 0.9rem; line-height: 1.5; }
.about-page .why-footer { margin-top: 1.5rem; padding-top: 1rem; text-align: center; border-top: 1px solid var(--border); font-style: italic; color: var(--text2); }
.about-page .why-footer cite { display: block; font-style: normal; color: var(--gold); margin-top: 0.3rem; }
.about-page .about-card { max-width: 680px; margin: 1rem auto 0; background: var(--bg2); border: 1px solid var(--border); border-radius: var(--radius); padding: 2rem 2.2rem; text-align: center; }
.about-page .about-card h3 { font-size: 1.4rem; color: var(--gold); margin-bottom: 0.2rem; }
.about-page .about-handle { font-size: 1rem; font-weight: 400; color: var(--text2); margin-inline-start: 0.3rem; }
.about-page .about-role { font-size: 0.8rem; letter-spacing: 0.05em; color: var(--text3); text-transform: uppercase; margin-bottom: 1rem; }
.about-page .about-bio { color: var(--text); font-size: 0.95rem; line-height: 1.6; margin-bottom: 1rem; }
.about-page .about-philosophy { margin: 1rem 0; padding: 1rem 1.5rem; background: rgba(201,168,76,0.04); border-radius: var(--radius); border-inline-start: 3px solid var(--gold); font-style: italic; color: var(--text2); font-size: 0.9rem; text-align: start; }
.about-page .about-contact, .about-page .about-links { margin: 1rem 0 0.5rem; font-size: 0.9rem; color: var(--text2); }
.about-page .about-contact a, .about-page .about-links a { color: var(--gold); }
.about-page .about-tagline { font-size: 0.85rem; color: var(--text3); margin-top: 1.2rem; line-height: 1.5; }
.about-page .about-app { color: var(--text2); font-size: 0.9rem; text-align: center; }
@media (max-width: 600px) {
  .about-page .why-grid { grid-template-columns: 1fr; }
  .about-page .about-card { padding: 1.5rem 1.2rem; }
}
`;

function html() {
    return `
    <style>${STYLE}</style>
    <article class="about-page">
      <header>
        <h1 class="page-title" data-i18n="feature.about.title">About Fate's Edge</h1>
        <p class="about-lead" data-i18n="feature.about.lead">A roleplaying game of the Amaranthine, and the free browser toolkit you are using to play it.</p>
      </header>

      <section aria-labelledby="about-why-title">
        <h2 id="about-why-title" data-i18n="feature.home.whatItPlaysLike">What it plays like</h2>
        <p class="about-lead" data-i18n="feature.about.whyLead">Three things you will notice in the first hour.</p>
        <div class="why-grid">
          ${WHY.map(([k, title, desc]) => `
          <div class="why-card">
            <h3>${escHtml(L(`why.${k}.title`, title))}</h3>
            <p>${escHtml(L(`why.${k}.body`, desc))}</p>
          </div>`).join('')}
        </div>
        <div class="why-footer">
          <p>“The road remembers. Every broken wheel leaves a mark, and every lit lamp had someone behind it.”</p>
          <cite>— Dusana of the Raven Road</cite>
        </div>
      </section>

      <section aria-labelledby="about-creator-title">
        <h2 id="about-creator-title" data-i18n="feature.home.aboutTheCreator">About the Creator</h2>
        <p class="about-lead" data-i18n="feature.about.creatorLead">Who made this, and why it is free.</p>
        <div class="about-card">
          <h3>Nicholas A. Gasper <span class="about-handle">(Chronophage)</span></h3>
          <p class="about-role">Sysadmin · DevOps · FreeBSD / Linux — 20+ years</p>
          <p class="about-bio">
            Rolling dice since age twelve — three decades of tabletop stories. I live in the Twin Cities, Minnesota.
            <em>Fate's Edge</em> is the game I always wanted to run and could never quite find, so I built the system,
            then this toolkit to run it in. It is my first large software project, built for fewer pauses to look
            things up and more time for the decisions that matter.
          </p>
          <blockquote class="about-philosophy">
            <p>“Keep It Stupid — minimal but not fragile. Build from user needs, set a feature limit, layer by layer.”</p>
          </blockquote>
          <p class="about-contact">
            <a href="mailto:support@fates-edge.com">support@fates-edge.com</a> &middot;
            <a href="https://venmo.com/chronophage" target="_blank" rel="noopener noreferrer">Venmo: chronophage</a> &middot;
            <a href="https://twitter.com/chronophage" target="_blank" rel="noopener noreferrer">@chronophage</a> (everywhere)
          </p>
          <p class="about-links">
            <a href="https://blog.fates-edge.com" target="_blank" rel="noopener noreferrer">Dev blog</a> &middot;
            <a href="https://github.com/Chronophage-net" target="_blank" rel="noopener noreferrer">GitHub</a> &middot;
            <a href="https://dev.fates-edge.com" target="_blank" rel="noopener noreferrer">Dev Portal</a>
          </p>
          <p class="about-tagline">Neurodivergent, and it shows in the good parts too.</p>
        </div>
      </section>

      <footer class="about-app">
        <p>${escHtml(L('appLine', 'Toolkit version {{value0}}. It runs in your browser and your table stays on this device unless you connect to a server. The source is open.', { value0: APP_VERSION }))}</p>
        <p><a href="#docs" data-i18n="feature.about.toDocs">Rules and books are in Docs →</a></p>
      </footer>
    </article>`;
}

export function render(el) {
    el.innerHTML = html();
}

export function onActivate() {}
export function onDeactivate() {}
export function refresh() {}
export function destroy() {}

export default { render, onActivate, onDeactivate, refresh, destroy };
