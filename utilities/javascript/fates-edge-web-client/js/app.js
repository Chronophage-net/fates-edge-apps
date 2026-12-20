import './core/html-sanitizer.js';
import './core/inline-actions.js';
/**
 * Fate's Edge Toolkit – Main Application Entry Point
 * See CHANGELOG.md at the repo root for the full version history —
 * this file no longer hardcodes a version number in its own comments;
 * see core/version.js for the single source of truth the app displays.
 *
 * ────────────────────────────────────────────────────────────────────────
 * X-Card overlay toggle via Ctrl+Shift+X or the floating button; raises
 * broadcast to the whole table when connected.
 * Auto‑load "The Lantern at Dusk" if no adventures present.
 * ────────────────────────────────────────────────────────────────────────
 */

import { t as i18nText } from '@core/i18n.js';
import { initMediaModule } from './core/media.js';
import { APP_VERSION, applyDisplayedVersion } from './core/version.js';
import './core/highlight-tags.js';
import { loadState, onSave, getState, resolveConflict, saveState, getStableClientId } from './core/state.js';
import { checkPasswordGate, isToolkitUnlocked, unlockToolkit } from './core/password.js';
import { initPlayerMode } from './core/player-mode.js';
import { initRouter, preloadModule } from './router.js';
import { showToast } from './components/Toast.js';
import { getFeatureAccess, getFeatureLockMessage, watchFeatureVisibility } from './core/feature-toggles.js';
import { lockApp, initLocalLock } from './core/local-lock.js';
import { escHtml } from './core/utils.js';
import { sendEvent, onWSEvent, isConnectedToServer } from './core/websocket.js';
import { onShareStatus, getShareStatus, setShareStatus } from './core/share-status.js';
import { initTheme, setTheme, getResolvedThemeId } from './core/theme-manager.js';
import { initI18n, applyTranslations } from './core/i18n.js';
import { initPackManager } from './core/pack-manager.js';
import { startBackgroundIndexing } from './core/search-index.js';

// ============================================================
// TEST MODE HANDLING (disabled)
// ============================================================

// (existing test mode code, unchanged)

// ============================================================
// INITIALISATION
// ============================================================

let routerInitialized = false;

function initializeRouter() {
    if (routerInitialized) return;
    routerInitialized = true;
    console.log('🔀 Initializing router...');
    initPlayerMode();
    initRouter();
    // The router handles hash and initial navigation internally
}

function onUnlockSuccess() {
    console.log('🔓 Toolkit unlocked');
    showToast(i18nText("feature.app.welcomeBack", null, "Welcome back!"), 'success');
    initializeRouter();
}

// Responsive navigation: labelled top bar, grouped tools, and keyboard-safe drawer.
function initMobileSidebarToggle() {
    const toggle = document.getElementById('mobileNavToggle');
    const sidebar = document.getElementById('sidebar');
    if (!toggle || !sidebar) return;
    const closeBtn = document.getElementById('mobileNavClose');
    const scrim = document.getElementById('sidebarScrim');
    const mobile = window.matchMedia('(max-width: 1024px)');
    const screenTitle = document.getElementById('mobileScreenTitle');
    const groups = [...sidebar.querySelectorAll('.nav-group')].map((group, index) => {
        const label = group.querySelector('.nav-group-title');
        const control = document.createElement('button');
        control.type = 'button';
        control.className = 'nav-group-toggle';
        control.textContent = label.textContent;
        if (label.dataset.i18n) control.dataset.i18n = label.dataset.i18n;
        const items = document.createElement('div');
        items.className = 'nav-group-items';
        items.id = `mobile-nav-group-${index}`;
        control.setAttribute('aria-controls', items.id);
        group.querySelectorAll('.nav-item').forEach(item => items.append(item));
        group.append(control, items);
        const entry = { group, control, items, expanded: index === 0 || !!group.querySelector('.nav-item.active') };
        control.addEventListener('click', () => {
            entry.expanded = !entry.expanded;
            syncGroups();
        });
        return entry;
    });
    function syncGroups() {
        for (const entry of groups) {
            const expanded = !mobile.matches || entry.expanded;
            entry.control.setAttribute('aria-expanded', String(expanded));
            entry.items.hidden = !expanded;
        }
    }
    const syncScreen = () => {
        if (screenTitle) {
            screenTitle.removeAttribute('data-i18n');
            screenTitle.textContent = document.title.replace(/^Fate['’]s Edge\s*[—–-]\s*/, '');
        }
        const active = sidebar.querySelector('.nav-item.active');
        const entry = groups.find(entry => entry.group.contains(active));
        if (entry) entry.expanded = true;
        syncGroups();
    };
    new MutationObserver(syncScreen).observe(document.querySelector('title'), {childList: true, characterData: true, subtree: true});
    syncGroups();

    const setOpen = (open) => {
        open = open && mobile.matches;
        const focusWasInside = sidebar.contains(document.activeElement);
        sidebar.classList.toggle('open', open);
        toggle.setAttribute('aria-expanded', String(open));
        if (scrim) scrim.hidden = !open;
        sidebar.inert = mobile.matches && !open;
        if (open) requestAnimationFrame(() => { if (sidebar.classList.contains('open')) closeBtn?.focus(); });
        else if (mobile.matches && focusWasInside) toggle.focus();
    };
    mobile.addEventListener('change', () => { setOpen(false); syncGroups(); });
    setOpen(false);

    toggle.addEventListener('click', () => setOpen(true));
    if (closeBtn) closeBtn.addEventListener('click', () => setOpen(false));
    if (scrim) scrim.addEventListener('click', () => setOpen(false));
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && sidebar.classList.contains('open')) setOpen(false);
        if (e.key === 'Tab' && mobile.matches && sidebar.classList.contains('open')) {
            const controls = [...sidebar.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), [tabindex="0"]')].filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
            const first = controls[0], last = controls.at(-1);
            if (e.shiftKey && (document.activeElement === first || !sidebar.contains(document.activeElement))) { e.preventDefault(); last?.focus(); }
            else if (!e.shiftKey && (document.activeElement === last || !sidebar.contains(document.activeElement))) { e.preventDefault(); first?.focus(); }
        }
    });

    // Picking a tab closes the off-canvas sidebar so the panel underneath
    // is immediately visible, instead of leaving the drawer open over it.
    const sidebarNav = document.getElementById('sidebarNav');
    if (sidebarNav) {
        sidebarNav.addEventListener('click', (e) => {
            if (e.target.closest('.nav-item') && window.matchMedia('(max-width: 1024px)').matches) {
                setOpen(false);
            }
        });
    }
}

async function init() {
    console.log(`Fate's Edge Toolkit v${APP_VERSION} — Loading...`);
    applyDisplayedVersion();
    initMobileSidebarToggle();

    try {
        // 0. Interface language.
        //
        // Runs before anything renders so the shell is translated on its
        // first paint rather than flashing English and being swapped a
        // moment later. initI18n() never rejects — a missing or broken
        // catalogue leaves the app in English — so awaiting it here cannot
        // stop boot. See core/i18n.js.
        await initI18n();

        // 1. Load state
        loadState();
        const state = getState();

        // 2. Auto‑load starter adventure if none exist
        await autoLoadStarterAdventure(state);

        // 3. Init media (requires user ID)
        // BUGFIX: was `state.sessionId || 'app-' + Date.now().toString(36)`.
        // state.sessionId was never assigned anywhere, so this always hit the
        // fallback and minted a fresh random id on every app load/module
        // re-init — see getStableClientId()'s doc comment in core/state.js
        // for how that desynced the recording HUD's start/stop tracking.
        const userId = getStableClientId();
        initMediaModule(userId);

        // 4. Setup save indicator
        const saveStatus = document.getElementById('save-status');
        if (saveStatus) {
            // The live indicator supplies its own label once save events are wired.
            const fallbackLabel = document.querySelector('.footer-status .status-label');
            onSave((status) => {
                if (fallbackLabel) fallbackLabel.hidden = true;
                saveStatus.setAttribute('data-i18n', status === 'saving' ? 'feature.app.saving' : status === 'saved' ? 'feature.app.saved' : 'feature.app.error');
                saveStatus.className = 'saved-indicator';
                if (status === 'saving') {
                    saveStatus.textContent = i18nText("feature.app.saving", null, "○ Saving…");
                    saveStatus.classList.add('saving');
                } else if (status === 'saved') {
                    saveStatus.textContent = i18nText("feature.app.saved", null, "● Saved");
                    saveStatus.classList.add('saved');
                } else {
                    saveStatus.textContent = i18nText("feature.app.error", null, "⚠ Error");
                    saveStatus.classList.add('error');
                }
            });
        }

        setupShareStatus();

        // 5. Setup UI components
        //
        // CHANGED: initPackManager() used to only run when the Settings tab
        // was opened (settings/index.js's tab-render hook), so any
        // pack-supplied theme (see core/theme-manager.js) sat unregistered —
        // and the app silently fell back to dark — until the user happened
        // to visit Settings after every reload. Running it here too (it's
        // idempotent — just re-reads localStorage and rebuilds the in-memory
        // pack registry) means a previously-selected pack theme is
        // registered and applied before setupTheme()/initTheme() resolves
        // the user's saved preference, with no flash of the wrong theme.
        initPackManager();
        setupImportExport();
        setupTheme();
        setupI18nRefresh();
        setupModals();
        setupNavigation();
        setupFeatureAccess();
        setupLocalLock();
        setupConflictModalListener();
        setupXCardShortcut();
        setupXCard();  // button/resume clicks + remote raise/resume listeners
        setupShortcutsModal();

        // 6. Password gate
        const hasPassword = !!state.passwordHash;
        if (hasPassword) {
            console.log('🔐 Password required');
            if (isToolkitUnlocked()) {
                console.log('🔓 Already unlocked from session');
                onUnlockSuccess();
            } else {
                showPasswordOverlay(state);
            }
        } else {
            console.log('🔓 No password required');
            initializeRouter();
        }

        // 7. Preload common modules in background (including Spellcraft)
        preloadCommonModules();

        // 7b. Warm the search index in the background.
        //
        // The index used to be built lazily, the first time someone opened
        // the Search tab, and it only ever covered document *titles* -- the
        // documents' actual text was never indexed, so searching for a
        // phrase from the SRD or an anthology returned nothing. Starting it
        // here means the corpus is crawled once, on idle, persisted to
        // IndexedDB, and refreshed periodically; by the time anyone reaches
        // the Search tab it is usually already warm. See core/search-index.js.
        startBackgroundIndexing();

        console.log(`✅ Fate's Edge Toolkit v${APP_VERSION} — Ready`);
    } catch (error) {
        console.error('❌ Failed to initialize app:', error);
        showToast(i18nText("feature.app.failedToInitializeApplicationPleaseRefresh", null, "Failed to initialize application. Please refresh."), 'error');
    }
}

// ============================================================
// AUTO-LOAD STARTER ADVENTURE (NEW)
// ============================================================

async function autoLoadStarterAdventure(state) {
    if (!import.meta.env.HAS_STARTER) return;
    // Ensure state.adventures exists
    if (!state.adventures) {
        state.adventures = [];
        saveState();
    }
    // If already have adventures, skip
    if (state.adventures.length > 0) return;

    console.log('📖 No adventures found – attempting to auto-load "The Lantern at Dusk"...');
    try {
        const response = await fetch('/data/adventures/lantern_at_dusk.json');
        if (!response.ok) {
            console.warn('⚠️ Could not fetch lantern_at_dusk.json (HTTP', response.status, ')');
            return;
        }
        const adventure = await response.json();
        // Basic validation
        if (!adventure.id || !adventure.title) {
            console.warn('⚠️ Loaded adventure missing id or title – skipping');
            return;
        }
        state.adventures.push(adventure);
        saveState();
        console.log('✅ Auto-loaded "The Lantern at Dusk" adventure.');
    } catch (e) {
        console.warn('⚠️ Auto-load failed:', e);
    }
}

// ============================================================
// X-CARD / SAFETY TOOL
// ============================================================
//
// The floating #xcard-toggle button + #xcard-overlay (see index.html) are
// global chrome, rendered outside the router so they float over every
// route including the VTT. Previously this had two half-built code paths:
// setupXCardShortcut() (Ctrl+Shift+X, wired) and setupXCard() (the actual
// button/resume click handlers — defined but NEVER CALLED, so the button
// itself did nothing). Both are replaced by a single triggerXCard()/
// resumeXCard() pair so the button, the resume button, and the keyboard
// shortcut all do exactly the same thing.
//
// An X-Card only matters if it stops the WHOLE table, not just the person
// who clicked it — so raising it also broadcasts over the network (when
// connected) and posts a notice to VTT chat, and every other connected
// client's overlay opens too via the 'x-card-raised' listener below.

function getXCardSenderName() {
    try {
        const state = getState();
        const active = (state.characters || []).find(c => c.active !== false);
        return active?.name || 'Someone';
    } catch (e) {
        return 'Someone';
    }
}

function postXCardNoticeToVTT(text) {
    import('./features/vtt/index.js')
        .then(module => {
            if (module.addChatMessage && typeof module.addChatMessage === 'function') {
                module.addChatMessage({ text, sender: 'System', system: true });
            } else if (module.sendMessage && typeof module.sendMessage === 'function') {
                module.sendMessage(text, 'System', 'all', { system: true });
            }
        })
        .catch(() => { /* VTT module not loaded this session — fine, chat-only bridge is best-effort */ });
}

function updateXCardContent() {
    const overlay = document.getElementById('xcard-overlay');
    if (!overlay) return;
    const state = getState();
    const safety = state.campaign?.safety || { lines: '', veils: '' };
    const lines = safety.lines || 'None set';
    const veils = safety.veils || 'None set';
    const existing = overlay.querySelector('.xcard-safety-info');
    if (existing) existing.remove();
    const info = document.createElement('div');
    info.className = 'xcard-safety-info';
    info.style.cssText = 'margin-top:1rem;text-align: start;font-size:0.85rem;background:rgba(255,255,255,0.05);padding:0.8rem;border-radius:8px;border-inline-start:3px solid var(--gold);';
    info.innerHTML = `
        <div><strong style="color:var(--gold);">Lines:</strong> ${escHtml(lines)}</div>
        <div><strong style="color:var(--gold);">Veils:</strong> ${escHtml(veils)}</div>
        <div style="font-size:0.7rem;color:var(--text3);margin-top:0.3rem;">These are the safety boundaries set by the group. Respect them.</div>
    `;
    overlay.querySelector('.xcard-content')?.appendChild(info);
}

/**
 * Open the X-Card overlay locally. `announce` is false when this call is a
 * *reaction* to a remote 'x-card-raised' broadcast (so we don't re-broadcast
 * an echo back out or double-post the chat notice).
 */
function openXCard(announce = true) {
    const overlay = document.getElementById('xcard-overlay');
    if (!overlay) {
        console.warn('X-Card overlay element (#xcard-overlay) not found.');
        return;
    }
    overlay.classList.add('open');
    document.body.classList.add('xcard-active');
    updateXCardContent();
    const resumeBtn = overlay.querySelector('.xcard-resume-btn');
    if (resumeBtn) setTimeout(() => resumeBtn.focus(), 100);

    if (announce) {
        const from = getXCardSenderName();
        if (isConnectedToServer()) {
            try { sendEvent({ type: 'x-card-raised', from }); } catch (e) { /* best-effort */ }
        }
        postXCardNoticeToVTT(`🛑 ${escHtml(from)} called an X-Card — pausing the scene. Check in before continuing.`);
    } else {
        showToast(i18nText("feature.app.anXCardWasCalledAtThe", null, "🛑 An X-Card was called at the table — scene paused."), 'warning');
    }
}

/**
 * Close the X-Card overlay ("Resume"). Same announce/remote-echo logic as
 * openXCard().
 */
function resumeXCard(announce = true) {
    const overlay = document.getElementById('xcard-overlay');
    if (overlay) overlay.classList.remove('open');
    document.body.classList.remove('xcard-active');

    if (announce) {
        const from = getXCardSenderName();
        if (isConnectedToServer()) {
            try { sendEvent({ type: 'x-card-resumed', from }); } catch (e) { /* best-effort */ }
        }
        postXCardNoticeToVTT(`✅ ${escHtml(from)} resumed the scene.`);
    } else {
        showToast(i18nText("feature.app.theTableResumedXCardCleared", null, "✅ The table resumed — X-Card cleared."), 'success');
    }
}

function toggleXCard() {
    const overlay = document.getElementById('xcard-overlay');
    if (overlay && overlay.classList.contains('open')) {
        resumeXCard(true);
    } else {
        openXCard(true);
    }
}

function setupXCardShortcut() {
    document.addEventListener('keydown', (e) => {
        // Ctrl+Shift+X (or Ctrl+Shift+x) toggles the X-Card overlay
        if (e.ctrlKey && e.shiftKey && (e.key === 'X' || e.key === 'x')) {
            e.preventDefault();
            toggleXCard();
        }
    });
}

/**
 * GM/player keyboard-shortcuts reference modal — opened via the sidebar's
 * ⌨️ footer button or the "?" key. Close/outside-click/Escape are handled
 * generically by setupModals() since this is a normal .modal-overlay.
 *
 * "?" is only armed when focus isn't in a text-entry control, so it never
 * steals a literal "?" character from chat, search, or any other input.
 */
function setupShortcutsModal() {
    const modal = document.getElementById('shortcutsModal');
    const openBtn = document.getElementById('shortcutsBtn');
    if (!modal) return;

    const open = () => {
        modal.classList.add('open');
        modal.querySelector('.modal-close')?.focus();
    };

    openBtn?.addEventListener('click', open);

    document.addEventListener('keydown', (e) => {
        if (e.key !== '?') return;
        const target = e.target;
        const isTyping = target && (
            target.matches('input, textarea, select, [contenteditable="true"]')
        );
        if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        open();
    });
}

function setupXCard() {
    const toggleBtn = document.getElementById('xcard-toggle');
    const resumeBtn = document.getElementById('xcard-resume');

    if (toggleBtn) toggleBtn.addEventListener('click', () => toggleXCard());
    if (resumeBtn) resumeBtn.addEventListener('click', () => resumeXCard(true));

    // React to OTHER clients raising/resuming the X-Card. Registered on both
    // the dedicated event names (raw WebSocket transport dispatches these
    // directly — see websocket.js's handleWebSocketMessage switch) and the
    // generic 'event' bucket (Socket.IO transport only relays generic
    // 'event' messages without per-type dispatch — see socket.on('event', ...)
    // in websocket.js), so this works whichever transport is active.
    const handleRemoteRaise = (data) => {
        if (document.getElementById('xcard-overlay')?.classList.contains('open')) return; // already open locally
        openXCard(false);
    };
    const handleRemoteResume = (data) => {
        resumeXCard(false);
    };
    onWSEvent('x-card-raised', handleRemoteRaise);
    onWSEvent('x-card-resumed', handleRemoteResume);
    onWSEvent('event', (data) => {
        if (data?.type === 'x-card-raised') handleRemoteRaise(data);
        else if (data?.type === 'x-card-resumed') handleRemoteResume(data);
    });
}

// ============================================================
// PASSWORD OVERLAY
// ============================================================

function showPasswordOverlay(state) {
    let overlay = document.getElementById('passwordOverlay');
    if (overlay) {
        overlay.classList.add('open');
        const input = document.getElementById('passwordInput');
        if (input) {
            setTimeout(() => input.focus(), 100);
        }
        return;
    }

    overlay = document.createElement('div');
    overlay.id = 'passwordOverlay';
    overlay.className = 'password-overlay open';

    overlay.innerHTML = `
        <div class="gate-box">
            <span class="gate-icon">🔐</span>
            <h2 class="gate-title" data-i18n="feature.app.passwordRequired">Password Required</h2>
            <p class="gate-sub">This toolkit is password protected. Enter the password to continue.</p>

            <div id="passwordError" class="gate-error"></div>

            <form id="passwordForm" style="display:contents;">
                <input
                    type="password"
                    id="passwordInput"
                    class="gate-input"
                    placeholder="Enter password..."
                    autofocus
                    autocomplete="current-password"
                / data-i18n-attr="placeholder:feature.app.enterPassword">
                <button type="submit" id="passwordSubmitBtn" class="gate-btn">
                    🔓 Unlock
                </button>
            </form>

            <div class="gate-foot">🔑 Required to access the toolkit</div>
        </div>
    `;

    document.body.appendChild(overlay);

    const input = document.getElementById('passwordInput');
    if (input) {
        setTimeout(() => input.focus(), 200);
    }

    const form = document.getElementById('passwordForm');
    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        await handlePasswordSubmit(state);
    });

    input?.addEventListener('keydown', async (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            await handlePasswordSubmit(state);
        }
    });
}

async function handlePasswordSubmit(state) {
    const input = document.getElementById('passwordInput');
    const errorEl = document.getElementById('passwordError');
    const submitBtn = document.getElementById('passwordSubmitBtn');

    if (!input || !errorEl) return;

    const password = input.value.trim();

    if (!password) {
        errorEl.textContent = i18nText("feature.app.pleaseEnterAPassword", null, "⚠️ Please enter a password.");
        input.classList.add('error');
        setTimeout(() => input.classList.remove('error'), 1000);
        return;
    }

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = i18nText("feature.app.checking", null, "⏳ Checking...");
    }

    try {
        const result = await checkPasswordGate(state, password);

        if (result.unlocked) {
            unlockToolkit();
            const overlay = document.getElementById('passwordOverlay');
            if (overlay) {
                overlay.classList.remove('open');
                setTimeout(() => {
                    overlay.style.display = 'none';
                }, 400);
            }
            onUnlockSuccess();
        } else {
            errorEl.textContent = i18nText('feature.app.value', {
                value0: result.error || i18nText('feature.app.invalidPassword', null, 'Invalid password. Please try again.')
            }, '❌ {{value0}}');
            input.value = '';
            input.classList.add('error');
            setTimeout(() => input.classList.remove('error'), 1000);
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = i18nText("feature.app.unlock", null, "🔓 Unlock");
            }
            setTimeout(() => input.focus(), 100);
        }
    } catch (error) {
        console.error('Password check error:', error);
        errorEl.textContent = i18nText("feature.app.anErrorOccurredPleaseTryAgain", null, "❌ An error occurred. Please try again.");
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = i18nText("feature.app.unlock", null, "🔓 Unlock");
        }
    }
}

// ============================================================
// UI SETUP FUNCTIONS
// ============================================================

function setupNavigation() {
    // BUGFIX: this used to attach its own click listener to
    // '.sidebar-nav .nav-item[data-tab]', while router.js's initRouter()
    // separately attaches one to '.sidebar-nav button[data-tab]'. Since
    // every sidebar button here actually is a literal
    // <button class="nav-item" data-tab="...">, both selectors match the
    // SAME elements — meaning every sidebar click used to call navigate()
    // twice (and, once the feature-access backstop below was added, would
    // have shown its "not available" toast twice too). router.js's
    // initRouter() is the authoritative click handler (it also manages the
    // URL hash); this function is now a deliberate no-op, kept only so any
    // external caller expecting setupNavigation() to exist doesn't break.
}

// ============================================================
// FEATURE ACCESS (GM-only / GM-toggled sidebar items)
// ============================================================
//
// NEW: replaces the old inline <script> in index.html. Grays out any
// sidebar item this client currently can't access — either a hard role
// restriction (e.g. GM Tools for a non-GM) or the GM's own opt-in toggle
// (e.g. they've hidden Adventure Manager from themselves this session) —
// and shows a toast explaining why on click.
//
// Deliberately does NOT set btn.disabled: a disabled button never fires a
// click event at all, so there'd be no way to show a notification when
// someone clicks it. This was the actual gap in the old inline script,
// which could only offer a passive tooltip via the title attribute.

function applyFeatureAccess() {
    document.querySelectorAll('.sidebar-nav [data-tab]').forEach(btn => {
        // FAILS OPEN: if getFeatureAccess() throws for any reason, treat
        // the item as accessible rather than leaving it (or, worse, every
        // subsequent item in this loop) in an unknown/locked state.
        let accessible = true;
        try {
            accessible = getFeatureAccess(btn.dataset.tab).accessible;
        } catch (err) {
            console.warn('[App] getFeatureAccess failed, treating as accessible:', err);
        }
        btn.classList.toggle('nav-item-locked', !accessible);
        btn.setAttribute('aria-disabled', String(!accessible));
    });
}

function setupFeatureAccess() {
    applyFeatureAccess();

    // Re-apply whenever the GM flips a toggle, or GM status changes hands
    // mid-session (watchFeatureVisibility listens for 'featureVisibilityChanged',
    // and 'gmRoleUpdate' — see core/feature-toggles.js).
    watchFeatureVisibility(applyFeatureAccess);

    // Delegated click interceptor in the CAPTURE phase, so it runs before
    // this file's own setupNavigation() listener (and router.js's) ever
    // reach navigate(). Locked items stop here; unlocked items are
    // untouched and fall through exactly as before.
    //
    // FAILS OPEN: wrapped in try/catch so that if getFeatureLockMessage()
    // (or anything else in here) throws, the click is allowed to proceed
    // normally rather than being silently swallowed — a broken lock-check
    // should never be able to take down navigation entirely.
    document.querySelector('.sidebar-nav')?.addEventListener('click', (e) => {
        try {
            const btn = e.target.closest('[data-tab].nav-item-locked');
            if (!btn) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            showToast(getFeatureLockMessage(btn.dataset.tab) || 'This is currently unavailable.', 'info');
        } catch (err) {
            console.warn('[App] Feature-lock click handler failed, allowing navigation:', err);
        }
    }, true); // capture: true
}

// ============================================================
// LOCAL LOCK (manual screen lock, separate from the playtester gate)
// ============================================================
//
// See core/local-lock.js for the full design. initLocalLock() re-shows
// the lock overlay immediately if the page was reloaded while locked, and
// wires up the overlay's own password/reset-code inputs. The sidebar
// button here just triggers lockApp() — everything else (prompting for a
// password on first use, checking it, the emergency reset flow) lives in
// that module.

function setupLocalLock() {
    initLocalLock();
    document.getElementById('lockAppBtn')?.addEventListener('click', () => {
        lockApp();
    });
}

/**
 * The footer's second line, shown while seated at a table: whether this
 * device's characters have reached it. "Saved" above it only ever means
 * saved on this device. Joining starts a share; character edits share again
 * (features/vtt/vtt-connected.js), and only the server's answer says shared.
 */
function setupShareStatus() {
    const box = document.getElementById('share-status');
    if (!box) return;
    const text = box.querySelector('.share-text');
    const retry = document.getElementById('share-retry');
    const share = () => import('./features/vtt/vtt-connected.js')
        .then(m => m.pushCharactersToServer())
        .catch(e => console.warn('[share] could not start sharing', e));
    const time = at => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const render = ({ state, at, reason }) => {
        box.hidden = state === 'idle' || !isConnectedToServer();
        box.dataset.state = state;
        const label = {
            queued: i18nText('feature.app.shareQueued', null, 'Waiting to share with the table…'),
            sending: i18nText('feature.app.shareSending', null, 'Sharing with the table…'),
            shared: i18nText('feature.app.shared', { value0: at ? time(at) : '' }, 'Shared with the table {{value0}}'),
            failed: `${i18nText('feature.app.shareFailed', null, 'Not shared.')} ${reason}`,
            choose: i18nText('feature.app.shareChoose', null, 'Not shared: choose who you are playing at the table.'),
        }[state] || '';
        text.textContent = label;
        box.title = state === 'failed'
            ? i18nText('feature.app.shareKept', null, 'Your characters are saved on this device; Retry, or your next change, sends them again.')
            : i18nText('feature.app.shareExplain', null, 'Saved means saved on this device. Shared means the table\'s server has accepted this device\'s characters; its copy is replaced by yours each time.');
        retry.hidden = state !== 'failed' && state !== 'choose';
        retry.textContent = state === 'choose'
            ? i18nText('feature.app.shareChooseButton', null, 'Choose')
            : i18nText('feature.app.shareRetry', null, 'Retry');
    };
    retry.addEventListener('click', () => {
        if (box.dataset.state === 'choose') { window.location.hash = 'vtt'; return; }
        share();
    });
    onShareStatus(render);
    onWSEvent('connected', () => share());
    onWSEvent('disconnected', () => setShareStatus('idle'));
    render(getShareStatus());
    if (isConnectedToServer()) share();
}

function setupImportExport() {
    const exportBtn = document.getElementById('exportBtn');
    const importBtn = document.getElementById('importBtn');
    const importFile = document.getElementById('importFile');

    if (exportBtn) {
        exportBtn.addEventListener('click', async () => {
            try {
                const { exportAllData } = await import('./features/settings/index.js');
                if (exportAllData) exportAllData();
            } catch (error) {
                console.error('Failed to export data:', error);
                showToast(i18nText("feature.app.failedToExportData", null, "Failed to export data"), 'error');
            }
        });
    }

    if (importBtn && importFile) {
        importBtn.addEventListener('click', () => importFile.click());
        importFile.addEventListener('change', async (event) => {
            try {
                const { importAllData } = await import('./features/settings/index.js');
                if (importAllData) importAllData(event);
            } catch (error) {
                console.error('Failed to import data:', error);
                showToast(i18nText("feature.app.failedToImportData", null, "Failed to import data"), 'error');
            }
        });
    }
}

// CHANGED: this used to be its OWN independent dark/light toggle
// implementation (documentElement.classList.add/remove('light') +
// localStorage['fates-edge-theme']) — a second copy of exactly the same
// logic settings/index.js's setTheme() also had, with no registry, no way
// for a third theme (built-in or pack-supplied) to plug in, and no shared
// source of truth between the two copies. Both now go through
// core/theme-manager.js; this function just keeps the sidebar's quick-toggle
// button in sync with whatever theme-manager resolves (dark/light/auto or —
// once one is installed — any pack-supplied theme, in which case the quick
// toggle simply flips between dark and light as a convenience, same as
// before; the Settings panel's theme picker is where every registered theme
// is actually selectable).
function setupTheme() {
    initTheme();

    const toggle = document.getElementById('theme-toggle');
    if (!toggle) return;

    const syncToggleIcon = () => {
        toggle.textContent = getResolvedThemeId() === 'light' ? '☀️' : '🌙';
    };
    syncToggleIcon();
    document.addEventListener('theme-changed', syncToggleIcon);

    toggle.addEventListener('click', () => {
        setTheme(getResolvedThemeId() === 'light' ? 'dark' : 'light');
    });
}

/**
 * Re-translates the static shell whenever the interface language changes,
 * and re-renders whatever tab is open so the feature modules' own strings
 * come back in the new language too.
 *
 * Feature modules build their markup imperatively, so unlike index.html's
 * shell they cannot be re-translated in place — the only way to update them
 * is to render them again. refreshCurrentTab() is the router's existing
 * "draw this tab from scratch" entry point, so a language switch reuses
 * exactly the code path a normal navigation already takes.
 */
function setupI18nRefresh() {
    document.addEventListener('locale-changed', async () => {
        applyTranslations(document);
        try {
            const { refreshCurrentTab } = await import('./router.js');
            await refreshCurrentTab();
        } catch (e) {
            // A refresh failure must not leave the app half-translated and
            // broken — the shell is already updated above, and the open tab
            // will pick the new language up on its next navigation.
            console.warn('[i18n] Could not re-render the open tab after a language change.', e);
        }
    });
}

function setupModals() {
    document.querySelectorAll('.modal .modal-close').forEach(btn => {
        btn.addEventListener('click', () => {
            const overlay = btn.closest('.modal-overlay');
            if (overlay) overlay.classList.remove('open');
        });
    });

    document.querySelectorAll('.modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                overlay.classList.remove('open');
            }
        });
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            document.querySelectorAll('.modal-overlay.open').forEach(m => {
                if (!m.classList.contains('password-overlay')) {
                    m.classList.remove('open');
                }
            });
        }
    });
}

// ============================================================
// CONFLICT MODAL
// ============================================================

function setupConflictModalListener() {
    document.addEventListener('syncConflict', (e) => {
        showConflictModal(e.detail.conflicts);
    });
}

let conflictModalHiddenSiblings = null;

function showConflictModal(conflicts) {
    if (!conflicts || conflicts.length === 0) return;

    let modal = document.getElementById('conflictModal');
    if (!modal) {
        // Inline editor screen — not a pop-up. Takes over the page in place
        // of whatever's currently shown.
        modal = document.createElement('div');
        modal.id = 'conflictModal';
        modal.className = 'editor-screen-host';
        modal.style.cssText = 'display:none;padding:1rem 0;';
        const hostContainer = document.getElementById('app-content') || document.body;
        hostContainer.appendChild(modal);
    }

    modal.innerHTML = `
        <div class="editor-screen" style="max-width: 600px;margin:0 auto;">
            <div class="modal-header">
                <button class="btn btn-secondary editor-back modal-close" data-i18n="feature.app.back">← Back</button>
                <h3 data-i18n="feature.app.syncConflictDetected">⚠️ Sync Conflict Detected</h3>
            </div>
            <div class="modal-body">
                ${conflicts.map(c => `
                    <div class="panel" style="margin-bottom: 1rem;">
                        <h4>${c.type === 'character' ? 'Character' : 'Entity'} "${escHtml(c.local?.name || c.id)}" was edited simultaneously.</h4>
                        <div style="display: flex; gap: 1rem;">
                            <div style="flex: 1;">
                                <strong>Your version:</strong>
                                <pre style="white-space: pre-wrap; font-size: 0.85rem; background: var(--bg3); padding: 0.5rem;">${escHtml(JSON.stringify(c.local, null, 2))}</pre>
                            </div>
                            <div style="flex: 1;">
                                <strong>Remote version:</strong>
                                <pre style="white-space: pre-wrap; font-size: 0.85rem; background: var(--bg3); padding: 0.5rem;">${escHtml(JSON.stringify(c.remote, null, 2))}</pre>
                            </div>
                        </div>
                    </div>
                `).join('')}
            </div>
            <div class="modal-footer">
                <button class="btn" id="conflict-keep-local" data-i18n="feature.app.keepYours">Keep Yours</button>
                <button class="btn" id="conflict-use-remote" data-i18n="feature.app.useRemote">Use Remote</button>
                <button class="btn btn-gold" id="conflict-merge" data-i18n="feature.app.mergeBoth">Merge Both</button>
            </div>
        </div>
    `;

    const hostContainer = document.getElementById('app-content') || document.body;
    conflictModalHiddenSiblings = Array.from(hostContainer.children).filter(ch => ch !== modal);
    conflictModalHiddenSiblings.forEach(ch => { ch.style.display = 'none'; });
    modal.style.display = 'block';
    window.scrollTo({ top: 0 });

    const closeConflictModal = () => {
        modal.style.display = 'none';
        if (conflictModalHiddenSiblings) {
            conflictModalHiddenSiblings.forEach(ch => { ch.style.display = ''; });
            conflictModalHiddenSiblings = null;
        }
    };

    modal.querySelector('.modal-close').addEventListener('click', closeConflictModal);

    conflicts.forEach(c => {
        modal.querySelector('#conflict-keep-local').addEventListener('click', () => {
            resolveConflict(c.id, 'local');
            showToast(i18nText("feature.app.keptLocalVersion", null, "Kept local version."), 'info');
            closeConflictModal();
        });
        modal.querySelector('#conflict-use-remote').addEventListener('click', () => {
            resolveConflict(c.id, 'remote');
            showToast(i18nText("feature.app.appliedRemoteVersion", null, "Applied remote version."), 'info');
            closeConflictModal();
        });
        modal.querySelector('#conflict-merge').addEventListener('click', () => {
            resolveConflict(c.id, 'merge');
            showToast(i18nText("feature.app.mergedBothVersions", null, "Merged both versions."), 'success');
            closeConflictModal();
        });
    });
}

// ============================================================
// BACKGROUND PRELOAD
// ============================================================

function preloadCommonModules() {
    // Preload often-used modules to speed up navigation
    // Added 'spellcraft' to the list
    const common = ['home', 'characters', 'dice', 'spellcraft'];
    common.forEach(tab => {
        preloadModule(tab).catch(() => {});
    });
}

// ============================================================
// START
// ============================================================

document.addEventListener('DOMContentLoaded', init);

// Export anything needed elsewhere
export { init };
