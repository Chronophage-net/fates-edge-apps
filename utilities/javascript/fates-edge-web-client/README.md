# Fate's Edge Web Client

[Guía de inicio en español](README.es.md) · [Help translate](TRANSLATIONS.md)

The main *Fate's Edge* application: character management, dice, encounters, the magic system, a virtual tabletop, and two standalone games, all running client-side in the browser. Connect it to the [socket server](../fates-edge-socket-server/) for shared, real-time campaigns, or use it entirely offline with data in `localStorage`.

> Part of the [fates-edge-apps](../../../README.md) monorepo — see the repository root for the full ecosystem (server, VTT integrations, other clients) and licensing.

---

## Quick start

### Games room

Open **Kon'reh** in the sidebar (`#kon-reh`) for both games. Each game has a
short introduction, play options, and expandable rules. The Whiteboard shortcut
leads to connected challenges and hosted tables; local games need no server.

- **Kon'reh:** choose two players on one screen or a computer School. Coach Mode
  offers suggestions. Select a piece and a highlighted destination, or use the
  Column/Row controls and **Select / move**. The guide above the board explains
  the selected piece's distances, waiting turns, and Reforge choices.
- **Toll & Veil:** choose 3–5 seats and pass-and-play or solo versus AI. In
  pass-and-play, hand the device to the named player before **Reveal my hand**.
  Cards remain visible while bidding. During play, select a legal card, review
  Cut/Leap, then confirm. A required Leap is selected explicitly with an
  explanation; unavailable markers and cards are disabled. The table log keeps
  recent plays and scoring available without crowding the hand.

Local matches are held in memory: leaving the game or reloading ends them.
Both games show a match-result dialog with final scores or remaining pieces.
**Review table** (or Escape) returns to the final position; local Toll & Veil
offers **Play Again**. Connected Kon'reh rematches start through a new challenge.
The dialog traps keyboard focus and respects reduced-motion preferences.

Toll & Veil's optional story stakes are agreed before play: a small favor,
a useful in-character rumor, or an introduction. Points-only remains the default.
The table shows that promise alongside prompts based on bids and marker use;
the last-hand recap records bids, tricks, points, and notable risks. These are
fiction prompts, not new scoring rules or automatic character-sheet changes.
AI seats neither owe nor collect story debts. Connected hosts choose the
promise in the Whiteboard hosting flow; the lobby shows it before joining.

For UI regression checks, run the development server and open
`/tests/fixtures/game-outcomes.html`. This test-only page exercises the actual
game dialogs with terminal Kon'reh positions and completed Toll & Veil games;
check win/loss/draw, shared-table results, keyboard focus, review, and replay.

The handoff screen prevents casual shoulder-surfing, not access by someone
inspecting the browser's developer tools.

### Run locally

```bash
cd utilities/javascript/fates-edge-web-client
npm install
npm run dev      # local dev server via Vite
# or
./build.sh       # produces dist/ for static hosting
```

You can also open `index.html` directly, or serve `dist/` with any static web server. First run shows a password gate only if one has been set from **Settings** — it's independent of any server account and just locks the local browser session.

To play with others, connect to a running [socket server](../fates-edge-socket-server/) from **Settings → Campaign Sharing** or the **VTT** tab. Without a server, everything still works — characters, dice, the magic system, Kon'reh — just local to your browser, with export/import for backup.

---

## What's in it

### Playing

- **Characters** — full CRUD with XP tracking, a template-based builder wizard, and a talent editor, backed by a full catalog of tagged, filterable talents.
- **Dice** — Fate's Edge resolution with position and boons, and Story Beat tracking.
- **Encounters** — a combat/objective tracker with an integrated bestiary, an encounter builder, and an NPC wizard that saves to the shared bestiary (the Deck of Consequences can fill it from a drawn Heart). With no published library, adventure or pack creatures loaded, the bestiary serves the SRD's NPC templates. Clocks aren't limited to Harm/Heal combat math — Obstruction, Skill Challenge, Trap/Ward, Lockpick, Heist, Social/Negotiation, and a freeform Custom type each get their own progress vocabulary and icon, with real combat's Harm/Fatigue/armor math strictly gated to actual fights.
- **Timers** — visual timers for scene and campaign pressure.
- **Docs & Wiki** — a searchable document viewer for the SRD, Essentials guide, and GM Screen, plus a responsive Markdown reference library. Combine search terms with category/region filters, browse personal or bundled entries, bookmark frequent references, and page through results. Use **Write an entry** for table lore or **Clone to my wiki** to customize a bundled reference. **Library tools & storage** reloads bundled material, restores hidden references, or clones the entire bundle; reload never replaces personal entries. Bookmarks and edits are saved in this browser; use Export Data for a backup.
- **Docs reading room** — search all categories by title, author, description, or chapter title (not full document body text). Browse 24 documents per page, save frequently used guides, or use Recently read. Opening a document switches to a dedicated reader with section navigation and text-size controls; Back to library preserves the current filters. Books reopen at the last chapter read, not an exact scroll position. Saved/recent reading preferences are local to this browser and stored separately from campaign exports. Uploads, chapter links, and the existing document-specific print allowlist remain supported.
- **Search** — full-text search across the Wiki, documents, patrons, factions, and regions. Zero-config with a built-in local Fuse.js index; optionally backed by a self-hosted Solr or Elasticsearch instance for larger deployments (`window.__SOLR_URL` / `window.__ES_URL`/`__ES_API_KEY`, `window.__SEARCH_BACKEND` to force one when both are configured — see System Status for which one is actually active).
- **Crafting** — a project workshop for Provisions, Works, and Wonders, with ingredients, work rolls, partial-success choices, flaws and repairs, collection, and upkeep. The included Player's Guide, GM's Guide, and SRD describe the same system. The Codex retains Talent-tier-priced magic items/artifacts and attunement tracking.

### Spellcraft — the magic system

One unified UI covering every path in the game:

| Component | Covers |
|---|---|
| `calculator.js` | The TAGS calculator for Free Casters — spell construction with DV breakdown and backlash risk |
| `rites.js` / `cantor.js` | Patron-granted Rites for Runekeepers and Invokers; Cantor songs, Push It mechanics, and a patron-scaled corruption track |
| `witchcraft.js` | Hedge gifts, quick workings, full rituals, and Shadow/Shame/Identity Strain tracking |
| `summoning.js` | A searchable bestiary, spirit binding, and Leash management |
| `monks.js` | Talent-gated Monastic traditions and breath-state meditation |
| `spellbook.js` | Custom spell storage, signature combinations, import/export |
| `trackers.js` | The shared Obligation/Corruption/Leash/Mental-Strain/Shadow-Shame-Identity tracker UI used across the above |

### Running a campaign

- **Factions & Patrons** — standings, agendas, relationships, and rites/witchcraft/traditions tied to cosmic and terrestrial patrons.
- **Patron library** — search across lore and mechanics, filter traditions, save favorites, and open full references with section shortcuts. Choose a character before tracking Patron Obligation; the legacy table tracker remains available. This per-Patron ledger is separate from Spellcraft's character-wide totals. Library tools create local references; reloading bundled references preserves local edits.
- **Whiteboard workspace** — named drawing tools and contextual guidance beside the board, collapsible tools on phones, multiline notes, pointer-based drawing/dragging, keyboard-operable sheet selection, and per-sheet undo/redo. Ctrl/Cmd+Z affects the board only while Whiteboard is open and you are not typing in a field. Clear-content controls are separated from everyday actions. “Export drawing PNG” exports the canvas/grid/fog, not the separately pinned notes, images, or portraits; use the app's Export Data for a complete backup. Player View is a visual preview, not a security boundary for shared data.
- **Dice workspace** — build a pool with a live 12-die-cap preview, review an example setup, then explicitly Roll. Presets do not roll automatically. The current setup and latest result survive tab navigation within this session; history is saved. Randomness/replay controls are separate from normal play and affect the shared dice engine.
- **Kon’reh game library** — launch local hot-seat or computer play, enable Coach Mode, and expand rules when needed. Play using the board or the keyboard-accessible Column/Row selectors (coordinates 0–7) and Select / move button; legal destinations are listed after selection. Closing a local game ends that match. Connected challenges still launch through Whiteboard. Toll & Veil remains available alongside Kon’reh.
- **Deck workspace** — select a region and reading, then draw without leaving the table controls. SB labels are guidance, not automatic spending. Navigation retains the current deck and reading; a page reload starts a new deck. The searchable reading journal survives reloads, includes GM Tools draws, and is retained when reshuffling. Connected players can browse references, while draw/reset controls remain GM-only.
- **Adventure Manager** — load pre-authored adventure modules and track scene/act progress, NPCs, locations, and a per-adventure bestiary. Also hosts the **ad-hoc timer panel** — quick GM/AI-improvised countdown timers (e.g. "Guard Patrol," "Village Unrest") that are independent of any loaded adventure and live on the server (`server/timers.js`) rather than in this client's local state, separate from an adventure module's own authored scene/campaign timers.
- **Whiteboard** — collaborative notes and grid-combat tools.
- **GM Tools** — GM-only utilities kept separate from the shared player view: Session Recap (below), the **Kanban** task board for threats and opportunities, the **Travel Planner** for overland route/travel-time planning across regions, and a **Soundboard** (ambience loops + one-shot SFX, with a crossfade transition) whose "Search Sounds" modal looks up CC-licensed tracks on [Freesound](https://freesound.org) via the socket server's proxy (needs `FREESOUND_API_KEY` set there — see that server's README) and tracks attribution for anything that requires it.

### Real-time play (needs the socket server)

- **Sync** — chat, dice, characters, timers, and scenes over WebSocket/Socket.IO, with an offline-queue and conflict-aware merge so a dropped connection doesn't lose local edits.
- **Deck of Consequences & Crown Spread** — shared draws with region-specific card meanings.
- **Voice chat** — WebRTC, with TURN support (see the socket server) for restrictive networks.
- **Session Recording** — screen + mic capture (GM Tools → Session Recap), downloaded as one `.zip`: the `.webm` recording plus a synced `.srt` auto-generated from in-app events (deck draws, timers, scene changes). An opt-in "live transcription" checkbox folds best-effort browser speech recognition into the same `.srt` as `[SPEECH]` lines — see the repository root README's Transcription section for pairing this with a real speech-to-text tool for a verbatim transcript.
- **GM election** — request GM status, approve/reject requests, and promote Co-GM/Assistant-GM/Spectator roles.
- **System Status** (sidebar → System → 🩺 Status) — live server connection, voice/TURN availability, active recording, sync/offline-queue state, who else is in the room, and which search backend is active, auto-refreshing.

### Kon'reh & Toll & Veil

Two standalone games built on the same infrastructure as everything else here — no separate technology stack.

- **Kon'reh** — an 8×8 strategy board game with six AI opponent "Schools," phase-aware play (opening/midgame/endgame), and a live coaching mode.
- **Toll & Veil** — a card game with an opt-in stakes system (Points by default, a capped XP wager, or a narrative "String" debt tied to the patron Lucky Jack).

Both play pass-and-play, solo against the built-in AI, or as a host-authoritative real-time table riding the same event relay as chat and dice.

---

## Architecture

The web client uses a dynamic module loader that lazy-loads each feature tab on demand, registered in `js/router.js`:

```javascript
const ROUTE_IMPORTS = {
    home:        () => import('./features/home/index.js'),
    dashboard:   () => import('./features/dashboard/index.js'),
    characters:  () => import('./features/characters/index.js'),
    dice:        () => import('./features/dice/index.js'),
    decks:       () => import('./features/decks/index.js'),
    crafting:    () => import('./features/crafting/index.js'),
    encounters:  () => import('./features/encounters/index.js'),
    timers:      () => import('./features/timers/index.js'),
    factions:    () => import('./features/factions/index.js'),
    patrons:     () => import('./features/patrons/index.js'),
    docs:        () => import('./features/docs/index.js'),
    search:      () => import('./features/search/index.js'),
    settings:    () => import('./features/settings/index.js'),
    'system-status': () => import('./features/system-status/index.js'),
    sync:        () => import('./features/sync/index.js'),
    whiteboard:  () => import('./features/whiteboard/index.js'),
    kanban:      () => import('./features/kanban/index.js'),
    wiki:        () => import('./features/wiki/index.js'),
    vtt:         () => import('./features/vtt/index.js'),
    'gm-tools':  () => import('./features/gm-tools/index.js'),
    spellcraft:  () => import('./features/spellcraft/index.js'),
    'kon-reh':   () => import('./features/kon-reh/index.js'),
    'adventure-manager': () => import('./features/adventure-manager/index.js'),
};
```

`builder` now redirects to `characters` (folded into the character builder wizard there) and `travel-planner` is loaded on demand from inside GM Tools rather than as a standalone route — see `ROUTE_REDIRECTS` in `js/router.js` for the full backward-compatibility list.

Each tab in `js/features/` is self-contained; `js/core/` holds the shared machinery every feature draws on:

| Module | Description |
|---|---|
| `state.js` | State management with `localStorage` persistence |
| `sync/` | Real-time sync via WebSocket (`conflict.js`, `offline-queue.js`, `operations.js`, `presence.js`) |
| `dice.js` | The dice-rolling engine |
| `websocket.js` / `discovery.js` | Connection management and server discovery |
| `media.js` | Session recording (screen+mic capture) and its event-driven SRT/zip export — **not** live voice chat itself (that's `VoiceChat.js`/`vtt/voice.js`) |
| `crypto.js` / `password.js` | Client-side hashing and the password gate |
| `gravatar.js` | Gravatar integration for presence avatars |
| `pack-manager.js` / `data.js` / `game-data.js` | Data pack loading and lookup |
| `highlight-tags.js` | Inline tag highlighting in rules text |

For the full architecture — state management, the real-time sync protocol, conflict resolution, and how a feature module plugs into all of it — see [`DESIGN.md`](DESIGN.md).

---

## Data files

Game data loads from JSON at runtime, under `data/`:

```
data/
├── bestiary.json
├── wiki.json
├── seed.js
├── docs/
│   ├── Fates_Edge_-_Essentials.html
│   ├── Fates_Edge_-_Game_Master_Screen.html
│   ├── Fates_Edge_-_Systems_Reference_Document.html
│   └── manifest-core.json
├── factions/
│   ├── manifest.json
│   └── bloody-fist.json, ecktorian-censorate.json, gray-ash.json, house-contarini.json, iron-league.json, velvet-court.json
├── patrons/
│   ├── manifest.json
│   └── 51 patron files (inaea_angel_of_spiders.json, the_traveler.json, khemesh_the_abyssal_maw.json, thrysos_king_of_revels.json, …)
└── regions/
    └── 23 region files (acasia.json, aelaerem.json, silkstrand.json, ykrul.json, zakov.json, …)
```

Adding your own faction, patron, or region is a matter of dropping a JSON file in the right folder and listing it in that folder's `manifest.json` — see [`DATA_SCHEMA.md`](DATA_SCHEMA.md) for the exact on-disk shape of each data type.

---

## Search backend configuration

The built-in local index needs no configuration. To point at a self-hosted Solr or Elasticsearch instance instead (useful once your Wiki/faction/patron data grows past what an in-browser index handles comfortably), set the relevant global before the search module first loads:

```javascript
window.__SOLR_URL = 'https://your-solr-instance/solr/fates-edge';
// or
window.__ES_URL = 'https://your-es-instance:9200';
window.__ES_API_KEY = 'your-api-key';
// if both are configured:
window.__SEARCH_BACKEND = 'elasticsearch'; // or 'solr'
```

System Status (sidebar → System → 🩺 Status) shows which backend is actually connected and how many entries are indexed.

---

## Accessibility

Focus management and `aria-live` announcements on navigation, a high-contrast theme, a `role="log"` self-announcing chat pane, two independent opt-in text-to-speech features, labeled controls throughout, and a static accessibility lint suite run as part of `npm test`. See [`ACCESSIBILITY.md`](ACCESSIBILITY.md) for the full rundown — what's implemented, where to find it, and how to use it.

---

## Languages

The interface is translatable. Pick a language under **Settings → Language**;
it is stored per browser, so a shared campaign never forces one language on
the whole table. Game content — adventures, wiki entries, patrons, the SRD —
stays in the language it was written in.

English is the source catalog (`locales/en.json`) and the fallback for
everything: any string without a translation is shown in English rather than
left blank, so a partial translation is always safe to ship. Generated LTR
and RTL pseudolocales are available for spotting untranslated text, layouts
that break when words get longer, and directionality regressions. The UI uses
logical spacing and edge properties; map and printable-page coordinates stay
physical so saved artifacts do not move when the interface language changes.

Adding a language takes one JSON file. See [`TRANSLATION.md`](TRANSLATION.md)
for the translator's guide and the developer notes on `t()`, `data-i18n` and
`npm run i18n:report`.

---

## Development

### Real-time connections

Socket.IO is bundled with the app; NAS/LAN installations do not need access to its public CDN. A transport connection is not yet a room connection: game controls send only after the server accepts the room join. Reconnects reuse the name, requested role, password, and authentication supplied for that session, in memory only. Leaving or disconnecting clears that retry information.

`initSocketIO()` resolves transport setup; call and await `joinRoom(code, { name, role, password, authToken })` for admission. `initWebSocket({ mode: 'socketio', room, clientData })` performs both steps. Incorrect credentials reject the join; a GM-seat conflict may instead admit the client as a Player. A timed-out join closes its connection to prevent a late response from accepting the wrong request.

The live test command below starts temporary local servers and SQLite databases. Install dependencies in both this client and the sibling socket-server directory first. It does not use your running campaign or paid AI services. Reverse-proxy deployment and external AI/audio services need a separate deployment smoke test.

```bash
npm test          # runs tests/runner.js — a small hand-rolled test framework, no Jest
npm run test:socketio # isolated live admission/reconnect tests (requires socket-server dependencies)
npm run i18n:report   # interface translation + string-extraction coverage
```

Before submitting a change: run the test suite, update this README or `DESIGN.md`/`ACCESSIBILITY.md`/`DATA_SCHEMA.md`/`TRANSLATION.md` if you changed behavior those documents describe, and keep any change to a data file's shape backward-compatible with existing saved campaigns where possible.

---

## License & attribution

- *Fate's Edge* is © Nicholas A. Gasper.
- Source code here is MIT-licensed, as part of the [fates-edge-apps](../../../README.md) monorepo.
- The SRD and Essentials guide are CC BY-NC-SA 4.0. Everything else — setting lore, characters, factions, proprietary magic systems, artwork — is All Rights Reserved, distributed for free for personal, non-commercial use. See the [repository root README](../../../README.md#license) for the full breakdown.

---

**Enjoy your games!**
— Nick Gasper


### Import from Paper

In **Settings → Data Management → Import from Paper**, paste a transcribed sheet, preview the entries and any OCR repairs, then import. The shared plain-text format supports character creation, exact-ID character updates, new timers, and journal entries. It uses existing campaign sync and queues offline changes. Image recognition and chat commands are future extensions.

See the printable [Paper Import Reference](data/docs/resources/Paper-Import-Reference.html) for all fields and examples. The pure parser lives in `js/core/paper-import.js` for future client adapters.


### 5.1.7: onboarding and connection recovery

The web client offers a focused Join a session flow, explicit starter-roster setup, and actionable connection errors. Socket.IO validates a destination before leaving the current room and rejects overlapping joins with `JOIN_IN_PROGRESS`; retry after the active request finishes. Bad destination passwords retain existing membership. Password whitespace is preserved.

Validated with two real local Socket.IO clients, 289 client tests, and a production build. All 220 server tests pass, including Redis initialization. The copyright tool now excludes dependencies; its accidental metadata injection into the installed Redis command table has been repaired. Hosted managed-room acceptance remains separate from local transport verification.
