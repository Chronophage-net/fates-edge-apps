import { escHtml } from '../../core/utils.js';

export function renderDeckWorkspace(regions, accessible, seed = null) {
    return `<div class="deck-workspace">
        <header class="deck-workspace-header"><p class="deck-eyebrow">FATE’S EDGE / THE NEXT COMPLICATION</p><h1 data-i18n="feature.decks.workspace.deckOfConsequences">Deck of Consequences</h1><p>Set the scene. Draw the pressure. Decide what changes at the table.</p></header>
        <div class="deck-workspace-layout"><section class="deck-draw-column" aria-label="Draw table" data-i18n-attr="aria-label:feature.decks.workspace.drawTable">
            <div class="panel deck-setup"><h2 data-i18n="feature.decks.workspace.prepareAReading">Prepare a reading</h2><div class="deck-setup-fields">
                <label for="deck-region-select">Region<select id="deck-region-select"><option value="" data-i18n="feature.decks.workspace.chooseARegion">Choose a region</option>${regions.map(n => `<option value="${escHtml(n)}">${escHtml(n)}</option>`).join('')}</select></label>
                ${accessible ? `<label for="deck-draw-type">Reading<select id="deck-draw-type"><option value="1" data-i18n="feature.decks.workspace.1SBOneConsequence">1 SB · one consequence</option><option value="2" selected data-i18n="feature.decks.workspace.2SBConsequenceTwist">2 SB · consequence + twist</option><option value="3" data-i18n="feature.decks.workspace.3SBChainOfConsequences">3 SB · chain of consequences</option><option value="crown" data-i18n="feature.decks.workspace.crownSpreadFivePositionsTwist">Crown Spread · five positions + twist</option></select></label>` : ''}
            </div><p id="spread-description">Choose a reading for your scene.</p>
            ${accessible ? `<div class="deck-draw-actions"><button class="btn btn-gold" id="deck-draw-btn" data-i18n="feature.decks.workspace.drawCards">Draw cards</button><span id="deck-cards-remaining" role="status"></span><button class="btn btn-sm" id="deck-reshuffle-btn" data-i18n="feature.decks.workspace.reshuffleDeck">Reshuffle deck</button></div><p class="deck-help">SB costs are a table reference; drawing does not automatically spend Story Beats. Reshuffling keeps your journal.</p>` : `<p class="deck-help">Only the GM can draw or reshuffle in a connected session. You can browse regional references and your saved journal.</p>`}
            </div>
            ${accessible ? `<section class="panel deck-reading" id="consequence-display" aria-label="Current reading" data-i18n-attr="aria-label:feature.decks.workspace.currentReading"><h2 id="consequence-title" data-i18n="feature.decks.workspace.yourNextConsequence">Your next consequence</h2><p id="deck-reading-context" class="deck-help"></p><div id="crown-spread-cards" style="display:none;"></div><div class="card-grid" id="drawn-cards"></div><div id="consequence-synthesis" class="consequence-synthesis" aria-live="polite">Draw to reveal a complication rooted in the selected region.</div><div id="crown-spread-details" style="display:none;"></div><div id="timer-result" style="display:none;"></div></section>` : ''}
        </section><aside class="deck-reference-column" aria-label="Regional reference" data-i18n-attr="aria-label:feature.decks.workspace.regionalReference"><section class="panel"><p class="deck-eyebrow">Where this reading belongs</p><div id="region-header"></div><details class="deck-region-lore"><summary data-i18n="feature.decks.workspace.regionalLoreGuidance">Regional lore &amp; guidance</summary><div id="region-description">Choose a region to explore its lore.</div></details></section>
            <section class="panel deck-suit-key"><h3 data-i18n="feature.decks.workspace.readTheSuits">Read the suits</h3><dl><dt>♥ Hearts</dt><dd>People &amp; relationships</dd><dt>♠ Spades</dt><dd>Places &amp; paths</dd><dt>♣ Clubs</dt><dd>Pressure &amp; complications</dd><dt>♦ Diamonds</dt><dd>Rewards &amp; opportunities</dd></dl><p class="deck-help">Crown Spread draws one card from each suit, then a rival and a twist. Regional meanings guide the interpretation.</p></section>
            <details class="panel deck-tools"><summary data-i18n="feature.decks.workspace.deckTools">Deck tools</summary><p>${seed ? 'Seeded randomness for this session.' : 'Cryptographic randomness.'}</p>${seed ? `<code>${escHtml(String(seed).slice(0,16))}…</code>` : ''}<p class="deck-help">Deck order lasts for this browser session. The reading journal survives reloads. Changing randomness starts a fresh deck.</p>${accessible ? '<button class="btn btn-sm" id="deck-seed-regenerate">New seeded deck</button><button class="btn btn-sm" id="deck-seed-clear">Use random deck</button>' : ''}<button class="btn btn-sm" id="deck-refresh-regions" data-i18n="feature.decks.workspace.reloadRegionList">Reload region list</button><span id="deck-region-count">${regions.length} regions</span></details>
        </aside></div>
        <section class="panel deck-journal"><header><div><p class="deck-eyebrow">At the table</p><h2 data-i18n="feature.decks.workspace.readingJournal">Reading journal</h2></div>${accessible ? '<button class="btn btn-sm" id="deck-history-clear-btn">Clear journal</button>' : ''}</header><label for="deck-history-search">Search saved readings<input type="search" id="deck-history-search" placeholder="Region, card, or consequence…" data-i18n-attr="placeholder:feature.decks.workspace.regionCardOrConsequence"></label><div id="deck-history"></div></section>
    </div>`;
}

// Older journal entries were saved with their paragraph breaks flattened to
// spaces, which left a double space between the spread's positions. Restore
// those breaks so old and new readings display the same way.
export function journalParagraphs(text) {
    const value = String(text || '');
    return value.includes('\n') ? value : value.replace(/ {2,}/g, '\n\n');
}
const plainParagraphs = text => journalParagraphs(text).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).map(p => `<p>${escHtml(p)}</p>`).join('');

// renderText turns a saved synthesis into safe HTML. The deck passes the same
// renderer the live reading uses (allowed emphasis tags, **bold**, [chips]);
// the default escapes everything.
export function renderJournal(history, query = '', renderText = plainParagraphs) {
    const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const entries = history.filter(e => e && words.every(word => [e.region,e.cards,e.synthesis,e.type].join(' ').toLowerCase().includes(word))).slice().reverse();
    if (!entries.length) return `<p class="deck-help">${query ? 'No matching readings. Try another word or clear the search.' : 'No readings yet. Draw here or from GM Tools to begin your journal.'}</p>`;
    return entries.map(e => `<details class="deck-journal-entry"><summary><span>${escHtml(e.type || 'Reading')}</span><span>${escHtml(e.region || 'Earlier session')}</span><time>${escHtml(e.time || '')}</time><strong>${escHtml(e.cards || '')}</strong></summary><div class="deck-journal-synthesis">${renderText(journalParagraphs(e.synthesis))}</div>${e.aceEffect ? `<p class="deck-journal-ace">${escHtml(e.aceEffect)}</p>` : ''}</details>`).join('');
}
