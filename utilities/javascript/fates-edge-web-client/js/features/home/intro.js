/**
 * The first-run intro: "What brings you here?", then three ways to start that
 * suit the answer. Pure (no DOM), so it can be tested; home/index.js shows it
 * and carries out the choices. The landing page's "Where to start" cards are
 * the same three roles, opened at their second step.
 *
 * Choices marked `starter` need the published library (HAS_STARTER). Without
 * it the app ships only the SRD, and the intro shrinks to fit.
 */
import { t as i18nText } from '@core/i18n.js';
import { escHtml } from '@core/utils.js';

const L = (key, fallback, params = null) => i18nText(`feature.home.intro.${key}`, params, fallback);

const DOC = '/data/docs/';
const DOCS = () => ({
    quickstart: { href: `${DOC}quickstart/Fates_-_Edge_-_-Quickstart.html`, label: L('docQuickstart', 'Quickstart'), note: L('docQuickstartNote', 'everything for a one-shot, in a fifteen-minute read') },
    campfire: { href: `${DOC}quickstart/Fates_-_Edge_-_-Campfire_Mode.html`, label: L('docCampfire', 'Campfire Mode'), note: L('docCampfireNote', 'the same dice for kids and veterans, to print and pass around') },
    essentials: { href: `${DOC}resources/Fates_-_Edge_-_-Essentials.html`, label: L('docEssentials', 'Essentials'), note: L('docEssentialsNote', 'the rules in one short book') },
    running: { href: `${DOC}resources/Fates_-_Edge_-_-Playing-_-and-_-Running-_-Fate's-_-Edge.html`, label: L('docRunning', 'Playing & Running Fate’s Edge'), note: L('docRunningNote', 'the full rules, with help for the GM') },
    builds: { href: `${DOC}expansions/Fates_-_Edge_-_-Builds-_-Archetypes-_-and-_-Talents.html`, label: L('docBuilds', 'The Fourth Chair'), note: L('docBuildsNote', 'builds worth playing, and what each is bad at') },
    guide: { href: `${DOC}resources/Reading-Guide.html`, label: L('docGuide', 'Reading guide'), note: L('docGuideNote', 'which book answers which question') },
    srd: { href: `${DOC}srd/index.html`, label: L('docSrd', 'The rules'), note: L('docSrdNote', 'the System Reference Document') },
});

/** Each choice: what it does (`act`, plus `id` for a screen), and one line on why. */
export const ROLES = () => [
    {
        key: 'play', icon: '🎲',
        title: L('play', 'I’m playing'),
        line: L('playLine', 'Somebody else is running the game, and I need a character.'),
        ask: L('playAsk', 'Who are you tonight?'),
        choices: [
            { act: 'starters', starter: true, title: L('playStarters', 'Take somebody ready-made'), line: L('playStartersLine', 'Three people, finished and ready to play. Pick one and the sheet is yours.') },
            { act: 'new-char', title: L('playMake', 'Make somebody'), line: L('playMakeLine', 'The wizard asks one thing at a time and keeps count of the XP.') },
            { act: 'join', title: L('playJoin', 'Join my table'), line: L('playJoinLine', 'Have the address and room your GM sent you.') },
        ],
        docs: ['campfire', 'essentials', 'builds'],
    },
    {
        key: 'gm', icon: '🕯️',
        title: L('gm', 'I’m running the game'),
        line: L('gmLine', 'I’ve got players coming, and I need something for them to walk into.'),
        ask: L('gmAsk', 'What do you need first?'),
        choices: [
            { act: 'quick-start', starter: true, title: L('gmLantern', 'A finished adventure'), line: L('gmLanternLine', 'The Lantern at Dusk: one evening, one cursed barrow, and three characters to hand out.') },
            { act: 'go', id: 'decks', title: L('gmCards', 'An idea'), line: L('gmCardsLine', 'Draw a Crown Spread and see what the region has waiting.') },
            { act: 'go', id: 'encounters', title: L('gmFight', 'A fight'), line: L('gmFightLine', 'Pick the foes and size them to your party. Each one fights its own way.') },
        ],
        docs: ['quickstart', 'running', 'campfire'],
    },
    {
        key: 'solo', icon: '🌙',
        title: L('solo', 'It’s just me'),
        line: L('soloLine', 'No group tonight. I’d like to play anyway.'),
        ask: L('soloAsk', 'How much evening have you got?'),
        choices: [
            { act: 'go', id: 'solo', title: L('soloPlay', 'All of it'), line: L('soloPlayLine', 'Solo Play: the cards and the dice answer the questions a GM would.') },
            { act: 'new-char', title: L('soloMake', 'An hour'), line: L('soloMakeLine', 'Make somebody, and find out who they owe.') },
            { act: 'go', id: 'kon-reh', title: L('soloKonreh', 'Ten minutes'), line: L('soloKonrehLine', 'Play Kon’reh against one of six schools, or a few hands of Toll & Veil.') },
        ],
        docs: ['quickstart', 'guide'],
    },
];

export const roleOf = key => ROLES().find(r => r.key === key) || null;

const button = (attrs, icon, title, line) => `
    <button type="button" class="intro-choice" ${attrs}>
        ${icon ? `<span class="intro-icon" aria-hidden="true">${icon}</span>` : ''}
        <span class="intro-text"><strong>${escHtml(title)}</strong><span>${escHtml(line)}</span></span>
        <span class="intro-go" aria-hidden="true">›</span>
    </button>`;

/** The three roles, for the intro's first step and the landing page alike. */
export function roleCardsHtml() {
    return `<div class="intro-choices intro-roles">${ROLES().map(r => button(`data-intro="role" data-id="${r.key}"`, r.icon, r.title, r.line)).join('')}</div>`;
}

export function docsHtml(keys, starter, title = L('reading', 'Something to read first?')) {
    const docs = DOCS();
    const list = starter ? keys : ['srd'];
    return `
        <div class="intro-docs">
            <p>${escHtml(title)}</p>
            <ul>${list.map(k => `<li><a href="${escHtml(docs[k].href)}" target="_blank" rel="noopener noreferrer">${escHtml(docs[k].label)}</a>: <span>${escHtml(docs[k].note)}</span></li>`).join('')}</ul>
        </div>`;
}

/** Step one asks who you are; step two offers that person three ways in. */
export function introHtml({ role = null, starter = true } = {}) {
    const r = roleOf(role);
    if (!r) {
        return `
            <p class="intro-step">${escHtml(L('eyebrow', 'Fate’s Edge'))}</p>
            <h1>${escHtml(L('title', 'What brings you here?'))}</h1>
            <p class="intro-lead">${escHtml(L('lead', 'A roleplaying game of risk, and of what people owe each other. It’s free, there’s no account, and you can start in a minute.'))}</p>
            ${roleCardsHtml()}
            <div class="intro-foot">
                <button type="button" class="intro-link" data-intro="tour">${escHtml(L('tour', 'Show me around'))}</button>
                <button type="button" class="intro-link" data-action="dismiss-welcome" data-intro="skip">${escHtml(L('skip', 'Just open the toolkit'))}</button>
            </div>`;
    }
    const choices = r.choices.filter(c => starter || !c.starter);
    return `
        <p class="intro-step">${escHtml(r.title)}</p>
        <h1>${escHtml(r.ask)}</h1>
        <div class="intro-choices">${choices.map((c, i) => button(`data-intro="${c.act}"${c.id ? ` data-id="${c.id}"` : ''}${i === 0 ? ' data-first' : ''}`, '', c.title, c.line)).join('')}</div>
        ${docsHtml(r.docs, starter)}
        <p class="intro-note">${escHtml(L('saved', 'What you make is saved in this browser. Export it from the sidebar before you change devices.'))}</p>
        <div class="intro-foot">
            <button type="button" class="intro-link" data-intro="back">${escHtml(L('back', '‹ Back'))}</button>
            <button type="button" class="intro-link" data-intro="tour">${escHtml(L('tour', 'Show me around'))}</button>
            <button type="button" class="intro-link" data-action="dismiss-welcome" data-intro="skip">${escHtml(L('skip', 'Just open the toolkit'))}</button>
        </div>`;
}
