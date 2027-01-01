## Unreleased

### Added
- Spellcraft: a **Ritual** tab for every magic path. It names the change and the price, rolls the path's own way, and marks the Obligation, Corruption, Leash or Mental Strain. Witches keep Full Rituals on the Witchcraft tab, which now open to anyone with Craft of the Hedge.
- **Playtest suite** (`npm run playtest`, in `tools/playtest`): plays thousands of fights between ready-made parties and SRD foes, narrates single fights, runs a day of fights, tries build changes, and compares results with a saved baseline. Dice, foe numbers, Story Beat prices and talent XP are read from the web client each time.
- Playtest suite: `barefoot-coven`, a party of four witch-monks, with Embodied Witchcraft and The Thorn Remembers simulated. Turn the Thread gives the GM a Story Beat only when the helped roll is not a Success.
- Playtest suite: `campaign --crown` counts somebody reaching Harm 2 when it happens, even if they're healed before the session ends, and counts three 1s in talking scenes as well as fights. The Campaign Timer follows the SRD's new rule, one tick a session at most for Harm 2 or three 1s, and the median climax is in session seven for both starting companies. `--crown-timer N` sets the size of the Campaign Timer, and a run says what moved it. `-n 2000` now means 2,000 in every command.
- Playtest suite: `campaign --region brass-coast` deals a Crown Spread from any of the forty-five decks, the Black Banners' included, and plays it to a fight, a hearing, a crossing, a rite or a question, whichever the Crown's card calls for. `--spread` takes six cards of your own, or `widows-shadow`, the GM Guide's example. `--seed` tells one. The Crown comes when the Campaign Timer fills or all five omens have come true, as the SRD now says. A run says what brought it, which omens came true, and whether the party won clean, won at a cost, lost on terms or lost. The Twist has a scene of its own, and its suit matters at the end. `--follow` tries other orders for the cards. `--campaigns 4` plays several in a row, where old enemies, debts and friends turn up in the next spread (a Twist nobody turned in time is one of the enemies), with `--carry one`, the Legacy Engine's rule, against `all` and `none`, and `--heirs` for new characters each time. `--build` has each generation found institutions for the next to inherit.
- Playtest suite: a guide for people who've never used it, from installing Node to testing characters exported from the app. The old README is now `REFERENCE.md`. The tests run the guide's commands. Mistyped options, sheet fields, weapons, roles and broken JSON get a plain message.
- Playtest suite: every sheet now meets the prerequisites of its talents, and the tests check it. Thirteen characters changed. Gray Thread is 4 XP, as printed, so `crooked-table` and `mended-cup` beat Vessk about 77% of the time and not 91%. New: `four-doors`, a Tier III party.
- Playtest suite: `crooked-table`, three witches of different Orders and a shield-bearer, with The Courtesy of Blades, Cord of Flesh, Widow's Measure and The Hand That Collects simulated.
- Playtest suite: The Thorn Remembers plays by its new rule: a thorn that deals 1, 2, then 3 Harm through Armor as the wounded foe attacks. `tactics.curse` starts it at 2.
- Playtest suite: hexes (The Burr, The Long Road, The Caught Breath, The Poppet) and blessings (The Borrowed Coat, The Quiet Hand), a `witch` role for somebody who isn't a fighter, and the party `mended-cup`.
- SRD pages and playtest suite: at Desperate, a Partial also brings whatever would have happened on a Miss. The regional adventures ask `missed()` wherever the Worldbook doesn't say what else a Partial does. Fights already print their Partials, so they don't change.
- Playtest suite: `mistlands` shows a GM who spends Beats on Position.
- Playtest suite: `midh` no longer pushes a DV past 5, as the Worldbook now says.
- Playtest suite: `whoevers-hand`, a home party for the Mistlands, and now the default for `mistlands`.
- Playtest suite: The Short Road, and `--bands N` for an approach longer than one band.

### Fixed
- Playtest suite: after a Bloom in a fight, a Cantor's Corruption timer keeps at least three segments empty, as the rules say. A Spirit 3 Cantor at Tier III used to restart with one mark.

- Retired skill names: new characters on the socket server start with the twelve core skills (no Unarmed, Subterfuge, Investigation or Medicine). Ten regional playtests and six of their parties use Insight and Sway in place of Survival and Command.
- Witchcraft: a Quick Working can roll Wits + Craft, for one made with your hands.
- Python clients: the command-line client and the desktop tool use the twelve current skills. Old saves keep the higher rating when a retired skill folds into its replacement.
- Shelf descriptions for the five standalone Weepers stories, which the full-library build requires.
- `aelinnel` playtest: *Do what you do* uses Spirit + Lore in place of Spirit + Insight, and only a skill of 3 or more gives quiet back and ignores Story Beats, as the book now says. The home party comes first again.
- SRD pages synced: shadow-walking past a Lesser Wardstone is Spirit + Arcana.
- Spells, spirits, talents, timers and rituals added by hand were saved with an empty id, so removing one could remove others. New ones get their own.
- Ritual Mastery has one version, open to any magic path.

## [5.17.0] - 2026-12-24

Tier II playtest rules, a Player view, Solo Play, the encounter builder and more reliable shared tables. Update the socket server and the clients together.

### Added
- enchantments, cantrip items and Craft repairs per the books
- open the library on the core rules instead of everything

### Fixed
- Invoker Rite costs per the books: the Symbol takes 1 off DV and Obligation, repeat invocations, four or more Symbols and rival Symbols add Obligation, and a Compromised Symbol can't invoke
- readable dialogs in dark mode; clearer bestiary
- render journal readings with their formatting and paragraphs
- title-case filename-derived document titles
- restore apostrophes in document titles
- tie pressure timer to club rank

### Docs
- sync SRD adversary Fatigue wording from fates-edge-docs
- add The Artificer's Codex reader edition from fates-edge-docs
- sync crafting reconciliation from fates-edge-docs
- sync item rules and Player's Guide Gear chapter from fates-edge-docs
- sync Tier III bond transfer rule from fates-edge-docs
- sync Bonds and Complications update from fates-edge-docs
- sync rules and cross-reference fixes from fates-edge-docs
- sync Spanish, French and German translations from fates-edge-docs

### Other
- Fix shared tables: party stays visible, Scene End reaches players (#22)
- Fix shared tables: keep the party visible, and end scenes for everyone
- Add a Strike deeper button after attack hits (#21)
- Sync the SRD pages and let Vessk be talked down (#20)
- Sync the SRD pages and let Vessk be talked down
- Reset the Cantor's Corruption timer by the new Bloom rule (#19)
- Reset the Cantor's Corruption timer by the new Bloom rule
- Add Aim to VTT ranged combat (#18)
- Add the Aim action to local and connected VTT ranged combat
- Apply the Tier II playtest rules to the web client (#17)
- Apply the Tier II playtest rules to the web client
- Share Rite Obligation and enforce Monk tradition and tier requirements (#16)
- Sync the Unweave talent and opposed element pairs (#15)
- cantrips, spell Harm, Battlemage and armor; Standard Rites at Tier II (#14)
- Price Rite learning by path: Runekeeper XP by tier, Invoker downtime study (#13)
- Support graded bindings, individual Leashes and Directed Split Focus [skip ci]
- Ship Cantor’s Path and its built-in Inspire Chorus reminder [skip ci]
- passive skill, Loyalty, Fitness, keeper and the Tier + 1 limit (#12)
- Sync SRD: Follower modes and optional Reaction defense (#11)
- VTT combat actions match the SRD (#10)
- Armor conversion: one rule in tracker, editor, wizard and Python tool (#9)
- Show each Patron's Feel and Fit (#8)
- Sync the latest labeled combat chapter and complete SRD from docs de029741
- Describe Expanded Solo Play and correct the Seven Bells listing for the full library
- Publish the marked-rules distinction in the library catalog
- Align app notices and SRD mirror with playable rules and setting rights
- Sync SRD prose variance from fate-edge-docs 1a98d550 (#7)
- Web client phases 1–4: player view, Solo Play, CSP, message handling (#6)
- build the letter avatar in code, not from a markup URL
- fix the three CodeQL alerts on PR #6
- web client: Content-Security-Policy
- socket server mysql2 3.27.0 (GHSA-f763-mv98-7rv9)
- socket server mysql2 3.27.0 (GHSA-f763-mv98-7rv9)
- web client: Solo Play page
- web client: follow-up to the data-call move
- every client message handled on both transports
- Updates
- web client: a player view that carries a session
- web client: one About page for the game and its creator
- web client: one home per feature, tidier sidebar, accessible GM tabs
- Add ESLint config and fix what it found
- web client: lazy-load PDF export, translate encounters, clean up Spanish
- Docs shelf: description for the Solo Play expansion
- patch npm advisories across the JS packages
- GM Tools: fix Quick Generate reading region cards
- Docs library: a description for every document
- Sync docs: Spanish SRD brought up to the current English entry page
- Sync SRD: NPC section reconciled across TeX, web and Markdown
- Encounter builder, NPC wizard, and one shared bestiary with an SRD floor
- Fatigue never exceeds its track: carry the excess after overflow
- Sync docs: Followers in Combat, new Grimmir and Savage Heart rites
- Sync docs: spirits as Follower or Directed
- Sync SRD: Answering a move
- Sync SRD and talents: Backstab requires Hidden again
- Sync SRD and talents: party-test revisions (pressure floor, Backstab, Songs, spotting, healing)
- Sync SRD summoning, minimum-pressure and margin-pierce rules from Docs
- Sync SRD summoning Leash relief wording from Docs
- Point the crafting docs test at the guides after the SRD pare-down
- Sync SRD Invoker wording from Docs
- Sync the pared-down SRD and core talent data from Docs
- Sync SRD Story Beat guidance from fate-edge-docs 2550fb5
- Sync revised SRD, reader manifest and Backstab from fate-edge-docs 947ea66
- Sync SRD readers for Summoner limits and ranked resistance spends
- Sync talent prerequisite text across complete locales
- Sync the published SRD character creation appendix
- Register the talent detail prerequisite translation
- Show talent flavor text in the character editor (#5)
- Display talent flavor text below the talent rules
- Show selected talent details below the catalog (#4)
- Show selected talent details below the character editor catalog
- Sync the optional Weight of Power rule into the bundled SRD
- Show talent chains, ownership and tier availability in the catalog and editor
- Sync SRD talent costs and correct two major talent tags
- Ship only SRD data with Apps and enable starter content in Docs-backed builds
- Sync core patron entries from Docs without monk corruption tracks
- Sync defense and resistance compatibility updates
- Sync declared defense and NPC resistance rules
- Patch socket-server SQLite tooling dependency vulnerabilities
- Sync cleaned Patron descriptions and plain-text formatting
- Pack-defined dice modes and character sheet layouts
- Sync updated de/es/fr core translations
- Dice Calculator panel in the die roller
- Clear npm audit findings in the web client and socket server
- Greater Rite tracker in Spellcraft
- Add Claude co-author trailer cleanup hook
- Sync patron monastic roles and rebalanced techniques from docs
- Sync patron rites overhaul (7-9 rites per patron)
- Sync Grimmir, Ikasha and Inaea patron data from docs
- Sync rebuilt GM Screen from docs (595f8135)
- Sync SRD backlash (Echo Scar, settling) from docs
- Sync SRD Elemental Realms and Four and the Four from docs
- Sync debt-word sweep from docs
- Sync renamed Ledger/Tally proper names from docs
- Sync prose sweep from docs
- Sync patron prose sweep from docs
- Sync prose sweep (resources) from docs
- Sync prose sweep (SRD, Essentials) from docs
- Sync Hedge Gift of the Patron requirement from docs
- Sync SRD witches-and-Gift note from docs
- Sync rewritten Witchcraft and Cantor intros from docs
- Monk traditions: show the Patron Resonance; sync revised traditions
- Rites tool: restore Boon-or-Fatigue choice for Borrowed Grace
- Rites tool: Gift with Familiar or Codex, Rites need both, Borrowed Grace costs a Boon
- Sync Rite requirements and Patron's Gift access from docs
- Cantor roll, Resonant Rite, Rite invoke costs, talent source
- SRD magic revision; manifest entry for Builds, Archetypes, and Talents
- Invokers need Tier III for High Rites
- Shelve Shadows of Broken Memory with its tier
- Load hyphenated region decks; drop the GM-note preview page
- Restore the core-set root data files after the history purge
- Ship only the core set; the full library moves to the docs-built site
- Publish In Absentia and correct Within the Demon's Eye's tier
- Publish the Unbalanced Ledger in the app
- Recommend tier ceilings for single-tier adventures
- Add tier-rated shelf descriptions for every adventure
- Add shelf descriptions for every expansion
- Sync Warrior guide and action economy references
- Clarify travel planner omens and clocks
- Sync reader docs from fates-edge-docs
- Clarify travel planner leg timers
- Sync improved GM screens
- Sync reorganized GM Guide reader
- List Ninth Taboo in document catalog
- Index Worldbook campaign-setting appendix
- Sync Eastern Realms reader and retire Seven Bell book
- Sync docs: eight new expansion readers, folded P&C, Reckoning renames
- Sync retired-term fixes from fates-edge-docs
- Sync de-accountant pass (Acasia, Sihai, Ecktoria); relabel card debt as 'Bound by'
- analog names, Rakshasa origin, Lethai superstitions; socket server data refreshed (docs 4bbf1cd4)
- hidden folk of Dhahara and the Eastern Realms, local Fae (docs f1d8f1e5, 1200ef10)
- Pereshi and Fhara hidden folk, local Fae in the bestiary (docs 1d62f534)
- Mab and Grimmir Pereshi/Fhara guises (docs sync)
- Brass Coast is Dhahara's diaspora coast (docs feda719e)
- Escape other people's text outside the VTT
- Translate the onboarding card and fix non-English locales under vite dev
- show other people's text as text
- Keep the GM's changes to shared characters; tidy sharing ownership
- Share characters over the table connection, not the admin API key
- Web client: the Summoner offers only summonable creatures
- Web client: show whether characters reached the table
- Web client: setup's next steps start with the featured character
- Web client: one reader for packaged data files, tested against each file
- Web client: recognisable backup names and an import preview
- Settings says when a dropped table is reconnecting
- Spectator and co-GM seats; joined name reaches the table
- Web client: remove dead code left by the move to the table connection
- Web client: joining a table uses the table connection
- Web client: one GM check; Settings connect works with http:// servers
- Web client: mobile and keyboard walkthrough fixes, browser checks
- Web client: add playwright-core for headless browser checks
- Loose ends: shelving notice, GM seat across reload, terminal password rooms
- Terminal client: split into modules
- Terminal client 2.5.0: curses mode rebuilt, protocol caught up
- the creature count no longer runs into the first card
- GM seat survives a dropped connection
- shelve past three running, as the SRD's Timer Load says
- One room timer store: VTT table timers join server/timers.js
- Socket server: state-updated relays only what the sender may change
- shared chat commands, rolls in dice history, GM timer controls
- plain ampersands in English catalogues; test against HTML entities
- escape column titles; skip unsafe column keys in GM Tools
- GM Tools: Deck of Consequences follows SRD §19-20
- GM Tools: campaign clocks in the shared timer store, threat and opportunity clocks
- GM Tools: spendable Story Beat bank, rules-true Scene tab
- Remove path talents that were granted for free
- paths require their talents; path wizard; free casting needs Spellcraft
- Landing page: try-a-roll with exact odds, and a tonight's-table strip
- needs-attention panel, self-contained actions, real clocks, encounters and Obligation
- correct the socket server test count
- VTT voice: GM-arranged voice table and positional audio; voice-table relay
- Landing page: character cards for your party or the starters; starters rebuilt to the Guide
- route today's UI through i18n; complete Spanish and regional English
- Session recording SRT: capture chat, rolls, timers, tracker and music; well-formed cues; stop event and download fixes
- GM mixer: table-wide music, effects and mix over the soundboard relay
- VTT voice: auto-connecting mesh, addressed signalling, recovery, volume, push-to-talk
- Tracker timers live in the shared Timers store
- remove the inert Kon'reh board-mode switches
- remove unused TimerWidget, old TL+2 harm helper, dead mock Kon'reh drag code
- Timers under Encounters: nav sub-item, scene timers, VTT shows timers in play
- SRD kinds, outcome ticks, shelving and timer load
- linked tokens show tracker state; changelog
- Kon'reh opens the real game instead of a board-wiping mock
- restore tracker import and range sync; SRD range bands
- heritage Affinity/Limit in rolls, creation rules, Followers
- Character gear: free Light/Medium kit, Heavy 4 XP, shield 2 XP at creation
- Dice roller: engine-accurate preview, exact odds, roll for a character
- SRD combat actions, Reaction defense, single weapon bonus, shared combat card
- Encounters run on the SRD adversary rules: Resilience, armor, spotlight
- Spellcraft follows the books: Backlash, Witchcraft, Summoning, Rites, Cantor, Psionics
- Sync the rules sweep of guides, adventures, travel books and data
- Sync the converted-expansions rules pass
- Sync the Saikou and Lerris trilogy shelf and reader's guide
- Sync The Ninth Stitch reading edition and the revised Spiders ending
- Sync The Kindness of Spiders reading edition and catalog
- Sync The Hunger That Answers reading edition and catalog
- Sync The Brass Gate first draft and reading catalog
- Add Beyond Millhaven reading edition and library entry
- Register the Silk Coin companion in the reading catalogue
- Sync reconciled magic rules and revised Lethai scenes

## [5.17.0] details — loose ends

### Web client
- **Solo Play** (Table group, 🕯️): the table tools from the Solo Play expansion.
  - **The Edge Die:** Likely, Even or Unlikely, with the reroll shown and the six answers. A "No, and" turns a consequence card.
  - **The Scene Card:** the scene is expected, altered, interrupted, or the Crown moves. A Threat Timer at least half full counts as pressure, so a 10 also alters.
  - **Turn a Card:** read it as a consequence or a discovery. Discoveries come from the region chosen in Decks, or from the built-in Roadside Deck.
  - **The Hand:** count the SB and spend them by tier, with one card per SB up to three. It also rolls the opposition's intent and target, and draws the Long Road.
  - **The Truth:** clue cards, read when the Truth fills.
  - **A journal:** every roll and card is recorded, along with your own notes.

  The deck, Hand, clues and journal are saved with the game. The rules engine is in `js/features/solo/rules.js` and has its own tests. The page is translated into English and Spanish.
- **Kicked, banned or refused:** the server ends these connections with a 4000-range close code (a wrong password or a full room too). The web client used to reconnect after every one of them, so a kicked player rejoined at once and a banned one used up every retry. It now stops and says why. A kick is announced on both transports, and Socket.IO no longer adds a "Disconnected from server" notice after it.
- Removed the sync manager's `sync_request`: nothing called it, and no server answered it.
- **Content-Security-Policy:** the app page now sets one, which finishes the move away from inline handlers.
  - Scripts may come only from the app itself, jsDelivr (with integrity hashes), and content packs' modules (`blob:`). There is no inline script and no `eval`.
  - Connections may go to any `http(s)`/`ws(s)` host, because the table server is whatever the player enters in Settings.
  - Plugins are off, and the page's base URL can't be changed.
  - Styles still allow inline, because the UI uses `style` attributes throughout.
  - The policy is a `<meta>` tag in `index.html`, so it applies on every host and leaves the docs' own HTML alone.
  - `tests/unit/csp.test.js` keeps inline scripts, handler attributes, string evaluation and unlisted script hosts from coming back.
  - Checked in Chrome with no violations: every page on the dev server and the production build, a plain-WebSocket and a Socket.IO table connection, and `data-call` actions.
- **Inline handlers, follow-up:** fixes from reviewing the move to `data-call`.
  - Docs' PDF "Open in New Tab" and "Download" are plain links again. "Download" did nothing for a PDF on another site. PDF paths must start with `http(s)://` or `/`, because they also become the viewer's source.
  - An image whose fallback is "hide" hides on every failed load, as `onerror` did. The avatar preview showed a broken image after a second bad URL.
  - A table avatar that fails to load becomes its player's letter avatar. Markup now gives only the letter (`data-fallback-initial`), and the app builds the picture itself. Before, the markup gave a URL, which CodeQL flagged as DOM text becoming an image source.
  - The bestiary's Wiki link no longer resets the route, and the faction forms can't submit natively if their handler hasn't loaded.
  - `inline-actions.js` has tests, and can be installed on more than one document.
  - Toasts sit above every overlay (welcome, password, tour, Kon'reh). Before, a message shown behind one was invisible.
- The Adventure Manager now says which timer was shelved when a new one would have made four run at once (SRD Timer Load). Before, the shelved timer just moved down the list without comment.
- The GM seat token is kept in `sessionStorage` (this tab only, never `localStorage`), so a GM who reloads the page within the server's hold gets the seat back. Before, it was kept in memory and lost on reload.

### Socket server
- **Players' characters stay in the room.** When the GM's roster syncs (opening the Table, ending a scene), characters that guests are sharing are kept, as claimed ones already were. Every `state-updated` with characters now carries the whole roster.
- **`scene-ended`:** a new GM-side event, relayed on both transports, that tells every client to end the scene on its own sheets.
- **Client-sent `module-push` and `module-cleanup` are no longer relayed.** Plain WebSocket passed them on unchecked, and every web client installed them automatically; Socket.IO never relayed them. The server still broadcasts both from `module-push-request` and `module-cleanup-request`, after loading the module.
- Shelving, bringing back or removing a timer with no name now says `ref (or name) is required`, not `Timer "undefined" not found`.
- **Message coverage tests:**
  - Every message type the web and terminal clients send is now read from their source and checked against both transports. Before, the check used a hand-kept list.
  - Socket.IO coverage comes from the handlers the server actually registers.
  - A new live test sends every handled type with an empty payload, as a GM and as a player, over both transports. It checks that each one gets an answer, the connection survives and the server doesn't crash.

### Python client
- The single-file client (`fates_edge_python_client.py`) sends `join-room` as one object. Before, the room code went as a separate argument, so every join failed as "Invalid room code".

### Terminal client
- **`/modules`:** `push` and `cleanup` now send `module-push-request` and `module-cleanup-request`, so the server loads and checks the module and replies with the result. The bare `module-push` carried only an id, so tables received an empty push. `/modules list` now prints: the server answers with `module-list-response`, which the client didn't read.
- **X-card:** when someone raises or resumes the X-card, the terminal now shows it and rings the bell. Before, a terminal player never saw it.
- **Password-protected rooms:** the client always sent a placeholder password and had no way to set one, so it couldn't join them. Use `/password <password>` or `/connect <url> <room> <password>`. The password is never printed back.
- **No retries after a refusal:** after a refused admission (wrong password, kicked, banned, room full, invalid code), the client no longer retries five times. It says how to fix the problem instead.
- **Refused commands:** when the server refuses a command the role can't use (`permission-denied`), the client now says so. Before, the refusal was silent.
- **Multi-word timer names:** `/timer add The bridge gives way 6`, `/timer tick <name> [n]`, `/timer remove` and `/adventure timer` accept names with spaces. Before, only the first word was used.
- **`/gm reject`:** the requester is now told their request was declined. Before, only the GM's local list changed.

## [5.17.0] details — terminal client 2.5.0

### Curses mode
- **Input:** ↑/↓ history and Tab completion of commands, subcommands and the names of people at the table (classic mode completes too). PgUp/PgDn, Shift+↑/↓ and Home/End scroll the log while you type. Ctrl+L clears the log and F1 shows help.
- **Sidebar:** shows who is at the table (👑 for the GM), the room's timers as bars with shelved ones listed apart, and the current scene. It refreshes as events arrive, not only after you type. Below 90 columns the log takes the full width.
- **Fixes:** print helpers no longer write raw escape codes under the blessed screen. The input box no longer re-focuses itself from its own submit handler, which could make blessed read keys twice. ANSI-art banners are made safe for a scrolling pane (colour kept; cursor moves and SAUCE records dropped). Quitting or crashing restores the terminal.

### Protocol fixes (both modes)
- The client learns its own id and role from `handshake_ack`. It also handles GM seat updates (sent without a `clientId`), `role_update`, `player-joined`/`player-left`, chat from the web client (nested under `message`), `deck-drawn-success`/`crown-spread-success` and the server's camelCase card fields, every `adhoc-timer-*` event including shelved timers, and `room-state` timers and recent chat.
- A GM whose connection drops rejoins as GM with the seat token.
- `/roll` results reach everyone: they are posted as chat, since `roll-dice` carried only the formula.
- Events this client has no view for stay out of the log unless `/debug` is on.

### New commands
- `/check attr skill dv [position] [boons] [note]` is a Fate's Edge action roll using the web client's own `js/core/dice.js`. It is posted in the web VTT's format with `rollData`, so GM Tools banks its Story Beats. `EDGE_DICE_PATH` points at the rules for a standalone copy.
- `/w`, `/me`, `/ooc`, `/timer shelve|activate`, `/debug`, `/clear`.
- Tests: `npm test` (`tests/lib.test.js`, `tests/commands.test.js`).

### Split into modules
- `terminal-client.js` was one 2,400-line file; it now only starts the client. The rest is in `lib/`: `config`, `state`, `screen`, `roster`, `output`, `extras`, `banners`, `dice`, `api`, `messages` and `connection`. Commands live in `lib/commands/`, one file per group, dispatched by `index.js`, which also builds the Tab-completion tree from them. Mutable session state is one shared object (`lib/state.js`) instead of about 30 globals. Each module imports only from the modules before it (one lazy `disconnect` call excepted, and a test checks this).
- The two `case 'whoami'` blocks are merged: the identity card (the second block, which could never run) now shows along with the login status.

## [5.17.0] details — socket server: room state sync

### Fixed
- **A client's whole local state reached everyone in the room.** When the web client opened the VTT, connected or reconnected, it sent `state-updated` carrying its entire local state. The server relayed that message unchanged, and every other client deep-merged it into its own data. One player opening the VTT could overwrite the GM's campaign, notes and characters, and a GM reconnecting handed players the GM's notes, threats and adventure data. The server now never relays a `state` blob (`server/state-sync.js`), so older clients are protected too. The web client no longer merges one, and only the GM sends the roster and the table's timers.
- **Any player could replace the room's roster** with `state-updated`, despite ROLES.md's "own claimed character only". A GM or Co-GM may replace the roster; characters players have claimed stay, with their owner. A Player may update only their claimed character, and anything else is refused with `CHARACTER_EDIT_DENIED`. Nobody can claim a character by writing `ownerId`.
- **Syncing broke character lookups and claims.** The roster rebuilt by `state-updated` was keyed by the exact name, while the rest of the server keys characters by lower-cased name, and every record lost its claim. After any client synced, lookups by name failed and players could no longer edit their own characters. Both transports now go through the room's own `setCharacters`/`updateCharacter`.

- **A player who took the GM seat lost it whenever the connection dropped.** The web client rejoined with the role it first joined as (Socket.IO) or no role at all (plain WebSocket), so it came back a Player. Anyone could take the seat in the gap, and a reconnect the server saw before the old connection's close was refused as a second GM. The GM now gets a private seat token (`server/gm-seat.js`), and the seat is held for them for `GM_SEAT_HOLD_MS` (default 60 s) after a drop. Rejoining with the token restores the seat, dropping the stale connection if needed. The web client remembers the token in memory for the tab and rejoins as GM on both transports. A handoff, kick or deliberate leave ends the hold. The AI GM bot's API-key seat isn't held back. Tests: `tests/gm-seat-live.test.js`, plus a client session test.

### Added
- The table's scene timers are kept on the room. The GM's ticks and new timers are stored as well as relayed, and late joiners get them in `room-joined`/`room-state` and `sync-request`, so a player arriving mid-scene sees the clocks in play. Only GM-like roles can set them. They're cut down to known fields and sane numbers, and campaign and shelved timers are dropped before they are stored or sent.
- One timer store per room. The GM's VTT timers now live in `server/timers.js` alongside the AI GM's and the Adventure Manager's, tagged by source (`table`, `api`, `socket`). A GM sync replaces only the table's own timers, so an AI GM clock is never dropped because the GM's screen didn't list it. Every timer now has an id and a kind (`kind` is accepted when creating one over REST or the socket), and ticks accept an id as well as a name. When the GM's timers change, `adhoc-timer-state` is broadcast as well, so the Adventure Manager and the AI GM see them.
- The VTT table shows the AI GM's timers. Until now they were visible only in the Adventure Manager. Players see every room timer; the GM sees their own plus the AI GM's (marked 🤖) and the Adventure Manager's (📜), and the GM's +2/+1/−1 on those tick them on the server.
- Timer Load follows the SRD. The server used to merge timers once more than three were running, which the rules never do. Now, when a new timer (from the AI GM, REST or the socket) would make four running, the least filled one is shelved instead. It keeps its progress and comes back when the GM brings it into play. Full timers don't count. GMs can shelve and bring back timers with `adhoc-timer-shelve`/`adhoc-timer-activate` (both transports, GM-gated) or `POST /api/rooms/:code/timers/:ref/shelve` and `/activate`. Deck draws tick only running timers. The Adventure Manager lists shelved timers separately, with ⏸/▶ buttons. The VTT table leaves them off, the server console marks them, and the AI GM's prompt lists them apart, with an instruction not to tick them.
- The Adventure Manager's timer buttons pass a list index, not the timer's name, so a name with a quote in it (often written by the AI GM) can't break out of the click handler.
- Tests: `tests/state-sync.test.js` (roster, claims, ownership, spectators, timers) and `tests/state-sync-live.test.js` (both transports against a running server: no state blob relayed, players denied, late joiner gets the timers).

## [5.16.0] - 2026-11-26

Installation, consoles, live room status and socket-message fixes, on
top of the SRD rules alignment and a large content sync.

### Upgrade notes
- **Socket server Docker image now defaults to port 10000** (was 3000),
  matching the server's own default, Compose and the AI GM. Deployments
  that set `PORT` (Compose, Render) are unaffected; a bare
  `docker run -p 3000:3000` must map 10000 or set `PORT=3000`.
- **`env-example.md` is removed.** `.env.example` is the complete list of
  settings. Remove `HEALTH_ENDPOINT=/healthz`, `WS_PORT`,
  `ALLOWED_API_KEYS` and `DEBUG` from existing `.env` files if copied
  from the old file (`npm run doctor` flags them).
- Node.js 22.12 or newer everywhere (the socket server previously said 18).
- Upgrade the server before the AI GM bot (4.19.0); managed nodes before
  the manager's dashboard can show live rooms.

### Added
- `npm run setup`, `npm start` and `npm run doctor`: one-step local
  install with generated secrets shared by the server and AI GM, one
  command to run everything, and a read-only checker that says how to fix
  each problem.
- Socket server web console at `/console`: rooms, people (role change,
  kick), adventure (Next scene), characters, timers and the live server
  log.
- Manager: live room status reported by node heartbeats ("Live now ·
  3 people", "Not open right now", "game server offline"), node live
  counts and heartbeat age, request logging and error logging with
  request ids.
- Web client: the room's server-held adventure (run by the AI GM)
  replaces the local Adventure Manager view while it exists.
- `fates-edge-cli` 1.7.0: standard library only, `status`, `watch`,
  `rooms adventure|characters`, role changes, history and Tab
  completion; a room that is not open is reported, not an error.
- Document library subcategories; novels grouped by series.

### Fixed
- Dice rolls were refused in managed rooms and never reached other
  players over Socket.IO; X-card and whiteboard pings had no server
  handler; Socket.IO users saw their own chat lines twice; typed events
  missed their handlers on Socket.IO.
- `GET /api/rooms` returned 500 on every call.
- Player tiers and spell tags follow the SRD (Tier I–V, Boon caps, pool
  caps, Position steps, tag costs and aliases).
- Desktop builds (electron-builder schema); a circular import that
  crashed the web client test runner.
- `adventure-reference` (unrevealed GM knowledge) is GM-only in every room.

### Changed
- Server, AI GM and manager consoles print one line per event
  (`time LEVEL message key=value`), with `LOG_FORMAT=json` for log
  collectors, and a startup report that flags unsafe settings.
- The web client's `npm run serve` defaults to port 8080.

### Security
- Patch body-parser, fast-uri, and undici within their existing major versions across the web client, socket server, manager, Discord bot, and desktop client. Update Electron to 44.9.3, with a minimum of 44.9.1.
- Add live-server regression coverage for unauthenticated crashes caused by compressed request bodies with trailing bytes; verify the tests fail on the vulnerable parser and pass after the update.
- All seven npm audits report zero known vulnerabilities. All 753 tests in the affected projects and the production web build pass; the checksum-verified Electron runtime passes a basic macOS arm64 renderer smoke test. See SECURITY.md for scope and deployment requirements.

### Content
- 260 content syncs from fates-edge-docs: reader guides, novels and
  reading copies, the SRD, regional data and the Gilded Heist, Harbor of
  Knives, House of Borrowed Voices and What the Water Kept drafts, plus
  editorial and quality sweeps.

## [5.14.2] - 2026-10-12

### Security

- Update vulnerable runtime/build dependencies; all seven npm package audits reported zero findings after remediation.
- Sandbox desktop windows, validate privileged IPC callers, restrict navigation and secondary-window content, and stop exposing Electron events through preload callbacks.
- Reject backup path traversal, symlink escapes, and unsafe filenames in Python region manifests; add regression tests.
- Replace nodemon with native Node watch mode and unused root Vitest tooling with the native Node test runner. Desktop/root tooling requires Node 22.12+.

### Documentation and validation

- Include the previously committed Five Daughters line edit and expansion-discovery improvements.
- Manager (22), socket server (235), Discord (19), desktop security (5), root (9), and Python (66) tests passed; web production build passed.
- Working-tree web tests passed 457/458; an unrelated, uncommitted GM-guide edit fails the crafting-rules check and is excluded from this release.
- Python dependency auditing and upgraded Electron runtime/installer smoke tests remain unverified because their downloads failed. See SECURITY.md for scope and release caveats.

## [5.15.0] - 2026-10-12

Games room redesign, reliable result overlays, and agreed Toll & Veil story stakes

### Games
- Redesign the games landing page with a real Kon'reh board screenshot, move guidance, and clearer local play controls.
- Improve Toll & Veil handoff privacy, bidding and card confirmation; correct Leap availability.
- Connect Kon'reh terminal states to accessible, responsive result dialogs; add final statistics, review/replay controls, and escaped result text.
- Agree story promises before Toll & Veil play, tie prompts to bids and markers, retain final-hand recaps, and exclude AI seats from story debt settlement.

### Validation
- Production web build passed; browser checks covered results, keyboard focus, dismissal, replay and narrow-screen layout.
- Working-tree web tests: 468/469 passed. The existing GM-guide crafting mismatch belongs to an unrelated local edit excluded from this release, along with the pending Five Daughters document edit.

### Other
- Sync active novels and revised reader appendices

## [5.14.1] - 2026-10-12

AI-GM request correlation, accurate suggestion outcomes, proxy trust security fix, and updated reading library.

### Reliability and documentation

- Echo bounded deck-draw and crown-spread request IDs on both transports, preserving ID-less client compatibility.
- Display failed AI-GM suggestion applications as failures, not approvals; escape unknown outcome labels.
- Document server-first upgrades for AI-GM bot 4.18.3, backward compatibility, backups and partial-action recovery.
- Correct the GM-guide crafting summary to match the Player's Guide/SRD and replace an obsolete markup-equality test with shared-rule checks. Record the required canonical docs backport.
- Include the published fiction and revised reader editions committed since 5.14.0.

### Socket-server security fix

- Upgrade and enforce `proxy-addr >=2.0.8` within the 2.x line to fix CVE-2026-90711 (GHSA-jqcg-44mw-7w3h): IPv4 clients could be incorrectly trusted by certain IPv6 proxy subnets, allowing forged forwarded IP addresses.
- Add regression tests for short mapped-IPv6 prefixes and zero-leading-bit IPv6 trust subnets, plus valid IPv4/mapped-IPv6 proxy behavior. The two attack cases fail on 2.0.7 and pass on 2.0.8.
- At the 2026-10-09 fix, the socket-server audit reported zero critical findings; six high and one moderate finding remained. Reinstall from the updated lockfile or rebuild the Docker image and restart the server to deploy this fix. This release does not claim to resolve those remaining findings.

### Validation

- 455 client tests, 235 socket-server tests and three live browser transport tests passed; production web build passed.
- Companion bot 4.18.3 passed 292 tests and the isolated restart/recovery smoke test. No live AI provider calls were made.

## Developer portal link — 2026-09-11

- Add Developer Portal link to README and Developer Portal note to CONTRIBUTING.md pointing to the developer portal and the fates-edge-ai-gm-bot companion repo. This helps contributors find canonical docs and coordinate cross-repo changes.

## Epic campaigns and Legacy — 2026-09-10

- Expand Epic Play with systemic pressure, declared campaign reviews, Tier IV/V advice, institutional projects, a worked campaign, and GM/player records.
- Strengthen the Player’s Guide Legacy rules with explicit inheritance, Bond timing, optional Growth/Crisis procedures, and succession bookkeeping. Keep shared mechanics identical in both publications and backport them to LaTeX.

## Class adaptation guide and introduction backports — 2026-09-09

- Rework the subclass guide around adapting other TTRPG classes into Fate’s Edge builds, with feature mapping, worked outlines, and a conversion worksheet. Preserve the earlier collection separately and retain old fragment destinations.
- Add a Way of Warrior reading route and backport eight reviewed book introductions to LaTeX. Generate the new subclass HTML and LaTeX from shared prose.

## Monk clarification and reader fixes — 2026-09-09

- Use Spirit + Endurance (DV 3) for the monk’s Settle the Breath step; keep Psionics as the explicit extra skill. Update HTML and LaTeX together.
- Clarify Psionics and Witchcraft DV ranges as 2–5, including Witchcraft’s Identity-Altering row at DV 5.
- Enable Game Master Screen printing, remove its stray code fence, and size document tiles to the available pane width.

## Book reading routes — 2026-09-09

- Add tailored introductions and linked reading routes to the four main guide/setting contents pages and three specialist expansions, preserving existing rules.
- Clarify The Amaranthine’s role as the core setting book and record exact backport destinations and unresolved rules questions.
- Bring newly opened documents into view; verify library-to-book-to-chapter navigation and narrow-screen table layout in the local reader.

## Library reading guide — 2026-09-09

- Add a web-client reading guide with first-session routes and a clear explanation of Travel as the setting library.
- Improve 167 English HTML documents with reading context, contents links, heading space, and accessible scrolling tables while preserving their original text.
- Keep document links inside the reader and record HTML changes and pending LaTeX work in BACKPORT_DOCUMENTS.md.

## SRD reader edition — 2026-09-09

- Register the revised SRD as a core book with a guided opening and linked reference chapters, including crafting; preserve the old document entry URL.
- Resolve document links relative to their chapter and open same-library book links inside the reader, including cross-chapter anchors.
- Sync the reviewed docs edition without changing rule prose. The client build and 276 tests pass; browser visual review is pending because the host Mac is locked.

# Changelog
All notable changes to this project will be documented here.

Format loosely follows [Keep a Changelog](https://keepachangelog.com/), versions follow [Semantic Versioning](https://semver.org/).

## Unreleased — manager completion

- Complete owner-facing member removal, invitation cancellation, administrator controls, archival, and member-key administration; expose node placement details to operators.
- Add Settings → Managed room using a short-lived copied manager connection. Keep credentials in memory, wait for the assigned node acknowledgement, and stop at expiry or rejection.
- Fix bodyless membership DELETE requests and escape manager secret-screen text, profile fields, connection errors, and wiki costs.
- Harden wiki title expansion and VTT status rendering against imported or shared text being interpreted as markup or click-handler code.
- Repair the authentication test's empty-room race and check native SQLite availability before starting it.
- Validation: 15 manager integration tests, 271 web-client tests, and 218 server tests pass; web build succeeds. All SQLite authentication end-to-end checks pass after rebuilding the local native driver.

### Wiki rendering audit
- Sanitize saved wiki bodies and editor previews through one renderer; fall back to escaped text if Markdown or sanitization is unavailable.
- Prevent entry HTML from embedding forms, overriding layout or impersonating wiki actions; escape editor headings and cost fields.
- Render short wiki bodies once instead of duplicating the preview and full text.
- Validation: 276 client tests pass; build succeeds. Browser preview retained bold text while removing an obfuscated JavaScript URL, iframe, form, styles, IDs and action attributes.

### CSS audit follow-through
- Finish local/managed VTT roller rows and dice results; wrap chat controls and restore natural checkbox/radio widths.
- Make character-editor dynamic rows independent of visiting the wizard; fit wiki search, filters, tags and long text on narrow screens.
- Preserve accessible navigation labels in the mobile icon rail. Recognize standalone HTML game styles without treating them as global app styles.
- Validation: 274 web-client tests pass, including a standalone-style isolation regression; desktop and 390px VTT/wiki checks pass.

## [5.14.0] - 2026-10-09

Redesigned play and reference workspaces; reliable AI-GM and Socket.IO connections.

### Added and improved
- Redesign Patrons and Decks with searchable libraries, character-specific obligation tracking, deliberate draw controls, and a persistent reading journal.
- Redesign Whiteboard with contextual tools, mobile controls, multiline notes, keyboard sheet selection, and per-sheet undo/redo.
- Refresh Dice and Kon’reh with pool previews, session continuity, guided rules, and keyboard-accessible board controls.
- Rebuild the Docs library and reader with filters, saved/recent reading, chapter navigation, and clear print/download controls.
- Include the pending editorial updates to six bundled Fate's Edge novels.

### Connection reliability
- Deliver AI-GM proposals and scene/combat updates consistently across native WebSocket and Socket.IO.
- Wait for room admission before enabling game traffic; resolve joins from the server's room-joined event and preserve name, role, password, and authentication on reconnect.
- Bundle Socket.IO locally for NAS/LAN use without a public CDN. Reject overlapping joins, cancel abandoned joins, and close timed-out sessions to exclude late acknowledgements.
- Add live bot interoperability, authorization, isolation, reconnect, and browser lifecycle tests over WebSocket and polling.

### Validation
- 455 client tests, three live browser lifecycle tests, and 231 socket-server tests passed; production build passed.
- The web-client production dependency audit is clean. Its five development-tool findings and the socket-server install audit's eight findings (one moderate, six high, one critical) remain outstanding; no automatic dependency upgrades were applied.

## [5.13.0] - 2026-10-09

Redesigned Spellcraft, VTT, characters and talents, adventures, crafting, encounters, and Wiki; aligned crafting guides and fixed library editing and persistence.

### Added
- Redesigned Spellcraft, VTT, character creation/display and talent browsing, adventure management, crafting projects, and encounter preparation/run/aftermath workflows.
- Search-first Wiki library with multi-term search, category/region/collection filters, sorting, bookmarks, pagination, responsive cards, and restoration of hidden references.

### Fixed
- Wiki editor save/delete controls now target the current editor screen; custom categories and structured bundled metadata survive editing/imports.
- Added missing font and outcome-animation CSS defaults and a logical positioning property for RTL layouts.

### Docs
- Aligned the included crafting guides and SRD with the project workshop, and documented Wiki library controls.

### Tests
- All 418 web-client tests pass; production build and desktop/mobile Wiki workflow checks pass.

### Other
- Updated interface and improved Docker for home users.
- Mobile interface fix
- Sync Bell and Things active reading editions
- Sync selective longform editorial revisions
- Sync Riarhin memory and aging continuity edits
- Publish Howling Ice reading edition and refresh fiction catalog
- Sync novel reader companions and Belworth family lineages
- Sync Belworth age and chronology corrections
- Sync reading editions after novel source relocation
- Sync active longform novels and updated readers guide
- Sync The Kept Place reading edition and updated fiction catalog
- Sync Bridge Born's revised Farieth discovery
- Sync revised fiction library and publish The Bridge Born
- Sync edited Names and published Blood in the Fold reading editions
- Updated Kon'reh AI.
- Sync Names continuity corrections
- Sync refined Names You Take reading edition
- Sync line-edited Names You Take
- Add The Names You Take to the novels library
- NPM install

## [5.12.0] - 2026-09-29

### Added
- add Victory/Defeat/Draw overlay to Kon'reh and Toll & Veil

### Other
- Sync Cord cameos in published novels
- Sync tidied Justicar anthology story
- Sync Naars injury continuity in Face reading edition
- Sync reviewed longform reading editions
- Sync subtle Fate clues in Riarhin novels
- Sync Face You Bear narrative-distance revision
- Sync reviewed Riarhin and Belworth sentence revisions
- Sync completed Patron and fiction craft reviews
- Sync Patron histories and adventure editorial refinements
- Add published The Face You Bear to the web reading library
- Sync longform editorial refinements to reading editions
- Sync corrected companion novella chronologies
- Maintenance update

## [5.11.1] - 2026-09-28

### Fixed
- sync novel HTML markup fix + remove stray factions-manifest.json
- wire up the off-canvas mobile sidebar toggle that was never connected

### Chore
- sync docs data from fates-edge-docs (recall rule, the mesh)
- sync docs data from fates-edge-docs (Riarhin reference)
- sync docs data from fates-edge-docs (Keld, endings)
- sync docs data from fates-edge-docs (Kalrantha, elements, Oshiira)
- sync docs data from fates-edge-docs (patrons sweep)
- sync docs data from fates-edge-docs (regions repair, The Thread ending)
- sync docs data from fates-edge-docs (Dye Yards chase)
- sync docs data from fates-edge-docs (Silence, carry rule)
- sync docs data from fates-edge-docs (Riarhin continuity)
- sync docs data from fates-edge-docs (The Thread craft pass)
- sync docs data from fates-edge-docs v0.30.0

### Other
- Sync revised Riarhin and Belworth reading editions
- Sync Theona political setting revision
- Sync reviewed Mab and Worldbook editorial revisions
- Sync revised return chronology and Ubral setting
- Sync reconciled character histories and novel editions
- Sync Riarhin fighting-style clarification
- Sync corrected histories of Riarhin's blades
- Sync corrected chronology and advisory court reference
- Sync editorial revisions to the fourteen reader editions
- Introduce Varitin through Estuary’s postwar thanksgiving
- Sync Estuary spiritual culture revisions
- Sync expanded Bethencourt embassy in Estuary
- Publish polished Belworth volumes under final part titles
- Editorial pass
- Sync Estuary campaign and casualty-return revisions
- Sync current fiction editions and remove author working materials
- Editorial sweep of bridges and over-explaination.
- Updates to the Belworth War
- Updates to the Belworth War
- Sync Belworth War outline: 35 chapters, Tylan's northern campaign
- Sync Belworth War outline: descriptive register and viewpoint lenses
- Sync docs: Belworth War outline, 33 chapters
- Sync data: Brightstride spelling and Everblood family note
- Sync data: women in arms on the two banks (regions, Chronicles, Kon'reh guide)
- Sync docs: Belworth War outline, rival networks
- Sync docs: Belworth War outline revisions
- Sync docs: Belworth War outline, Jaennis and Fayd
- Sync docs: The Belworth War chapter outline
- Futher Sweeps
- Sync docs: Riarhin subtext revisions to the three novels
- Sync docs: The Weight You Carry treatment note
- Sync docs: The Weight You Carry forward hook
- Sync docs: add The Weight You Carry to the web client
- Document update
- Sync German translation: Essentials (Wesentliche-Regeln)
- Sync German translation: SRD (System-Referenzdokument)
- Sync German translation: GM Guide Chapter 2 - Core Procedures
- Sync German translation: Player's Guide Appendix - Quick Reference
- Editorial sweep
- Sync German translation: Player's Guide Chapter 3 - Core Mechanics
- Sync German translation: Player's Guide Chapter 2 - Character Creation
- Sync German translation: Player's Guide Ch.1 (Quickstart)
- Sync German translation: Quickstart
- Sync German translation: GM Guide Appendix A (Core Reference Tables)
- Sync German translation: GM Guide Appendix E (Safety and Inclusivity)
- Sync German translation: GM Guide Appendix I (Session Zero)
- Sync French translation: SRD (Systems Reference Document)
- Sync French translation: Essentials (Guide-essentiel)
- Sync French translation of Player's Guide Ch.3 backport from fates-edge-docs
- Sync French translation of Player's Guide Ch.2 backport from fates-edge-docs
- Sync French translation of Player's Guide Ch.19 backport from fates-edge-docs
- Sync French translation of GM Guide Ch.2 backport from fates-edge-docs
- Sync French translation batch backport from fates-edge-docs
- Editorial sweep
- Sync Spanish Reaction-mechanic translation backport from fates-edge-docs
- Sync Guide Reaction-mechanic publish backport from fates-edge-docs
- Sync SRD canon reconciliation backport from fates-edge-docs
- Sync docs canon reconciliation backport from fates-edge-docs
- npm install
- Fixed the ending to The Thread
- Build sweep
- Region revision
- Sync The Thread: Ashaan and Galanina corrections
- Sync The Thread: Aryka's exile
- Sync The Thread: worldbook implied rather than quoted
- Sync The Thread: geography revision
- Sync The Thread: Old Count revision
- Sync The Thread reading edition: complete rough draft
- Sync The Thread reading edition from fates-edge-docs: Act II
- Sync The Thread reading edition from fates-edge-docs
- Sync novels from fates-edge-docs: add The Thread
- Updated; rules audit
- Updated; rules audit
- Create Fates-_-Edge-_-Long-_-Form-_-Readers-_-Guide.
- Updated TLB to add more description of the characters.
- Updated the ending to Paget
- Editorial tweaks

## [5.11.0] - 2026-09-18

Add Novels and Novellas library category and reading editions

### Chore
- sync lockfile versions

### Other
- Sync anthology and design docs from fates-edge-docs
- Manifest
- Added No Bruises
- Editorial pass and fixed the wildcard RNG/display in the decks feature.
- package-lock.json updates
- Die RNG issue

## [5.10.9] - 2026-09-16

### Chore
- sync A Roll of the Fallen revisions
- sync lockfile versions

## [5.10.8] - 2026-09-16

### Chore
- sync anthology apparatus corrections
- sync lockfile versions

## [5.10.7] - 2026-09-16

### Chore
- sync blade corrections and weekday sweep
- sync lockfile versions

## [5.10.6] - 2026-09-16

### Chore
- sync The Last Blade treatment and canon corrections
- sync lockfile versions

## [5.10.5] - 2026-09-16

### Chore
- sync The Daughter of Ahakar and regenerate manifests
- sync lockfile versions

## [5.10.4] - 2026-09-16

### Chore
- sync Paget corrections
- sync lockfile versions

## [5.10.3] - 2026-09-16

### Chore
- sync Paget and regenerate doc manifests
- sync sub-package lockfile versions to 5.10.2
- sync package-lock version to 5.10.2

## [5.10.2] - 2026-09-16

### Chore
- sync Harrada and Awenji patron rename from docs

## [5.10.1] - 2026-09-16

### Chore
- sync The Widow's Walk revision from docs v0.23.1

## [5.10.0] - 2026-09-16

### Added
- The Widow's Walk, from docs v0.23.0

## [5.9.6] - 2026-09-15

### Chore
- sync The Widow's Hand from docs v0.22.2

## [5.9.5] - 2026-09-15

### Chore
- sync Braedyn's five sons from docs v0.22.1

## [5.9.4] - 2026-09-15

### Chore
- sync Fenwood double-naming from docs v0.22.0

## [5.9.3] - 2026-09-15

### Chore
- sync trilogy revision from docs v0.21.2

## [5.9.2] - 2026-09-15

### Chore
- sync Diwan revision and four-book commentary from docs v0.21.1

## [5.9.1] - 2026-09-15

### Chore
- sync anthology from docs v0.21.0

## [5.9.0] - 2026-09-15

### Added
- The Diwan of Roads, from docs v0.20.0

## [5.8.5] - 2026-09-15

### Chore
- sync Lethai-al corrections from docs v0.19.1

## [5.8.4] - 2026-09-15

### Chore
- sync the Lethai shrine passage from docs v0.19.0

## [5.8.3] - 2026-09-14

### Chore
- sync Count Your Exits and Commentary from docs v0.18.0

## [5.8.2] - 2026-09-14

### Chore
- sync Utaran/Utaro language canon from docs v0.17.2

## [5.8.1] - 2026-09-14

### Chore
- sync corrected Belworth geography from docs v0.17.1

## [5.8.0] - 2026-09-14

### Added
- publish Political Intrigue to the web client (docs v0.17.0)

## [5.7.2] - 2026-09-14

### Chore
- sync The Three Reckonings and rebuilt anthology from docs v0.16.0

## [5.7.1] - 2026-09-14

### Chore
- sync anthology and Kon'reh docs from fates-edge-docs v0.15.0

## [5.7.0] - 2026-09-14

### Added
- editorial pass on the Belworth books; add the commentary volume

## [5.6.1] - 2026-09-14

### Fixed
- refresh the Belworth novellas for the map and the two hands

## [5.6.0] - 2026-09-14

### Added
- publish Count Your Exits to the web client

## [5.5.0] - 2026-09-14

### Added
- publish A Roll of the Fallen to the web client

## [5.4.0] - 2026-09-14

### Added
- publish The Widow's Hand to the web client

## [5.3.1] - 2026-09-13

### Other
- Updated decks feature to show the interpretation advice.
- Added 'The GM's Job' and added guidence for esoteric draws for the regions.

## [5.3.0] - 2026-09-13

Background document indexing, a wiki that reflects its data, and a quieter control hierarchy.

### Added
- match control prominence to how often pressing it is right
- give the wiki a real design and clean the data behind it
- crawl and persist a document index in the background

### Fixed
- make the DOM shim escape textContent into innerHTML

### Docs
- record the background index, the wiki data shape, and control weight

### Chore
- sync two stale lockfile versions to the released 5.2.5

## [5.2.5] - 2026-09-13

### Other
- Mangled JSON prevented several apps from starting/building
- editorial passes on the documents.
- NPM install

## [5.2.4] - 2026-09-12

### Other
- Starting chinese.

## [5.2.3] - 2026-09-12

### Other
- Updated the combat mini-feature.

## [5.2.2] - 2026-09-12

_No commits since the last tag — manual version bump._

## [5.2.1] - 2026-09-12

### Other
- Updated the combat mini-feature.

## [5.2.0] - 2026-09-12

### Added
- clearer Resilience badges and a region header for the deck tool

### Fixed
- sync corrected talents-manifest.json (52 talents, was 10)

### Chore
- rename 'Travel' docs category label to 'World'

## [5.1.9] - 2026-09-11

### Docs
- Add canonical stat block schema for all adversaries
- Add adversary action procedure and defense mechanics

### Chore
- sync canonical bestiary/adventure schema and Witnessed Prey HTML from fates-edge-docs

### Other
- Merge remote-tracking branch 'origin/add/dev-portal-link'
- Merge remote-tracking branch 'origin/feat/bestiary-canonical-schema'
- maintenance
- document Developer Portal link addition
- Add Developer portal note to CONTRIBUTING.md
- Add Developer portal link to README

## [5.1.8] - 2026-09-11

### Fixed
- correct core skills and add First Play Kit resources

### Other
- Documentation consistency sweep.
- Worldbook and regional updates
- Worldbook and regional updates

## [5.1.7] - 2026-09-11

Improve onboarding, guided session setup, and recoverable room joins.

- Load licensed starter-character bundles, preserve renamed pregens, and offer character/practice-roll shortcuts.
- Add focused connection setup, accessible status feedback, and local-backup guidance.
- Consolidate theme tokens and repair RTL toast/mobile navigation styling.
- Validate admission before leaving a room; reject overlapping joins and recheck capacity after asynchronous validation.
- Provide stable admission codes and actionable retry guidance; preserve password whitespace.
- Verify rejected switches and retries with two real local Socket.IO clients. All 220 server tests pass, including Redis initialization (not a live multi-instance Redis deployment). Restrict copyright stamping to explicitly selected data directories and exclude dependencies, generated trees, symlinks, and package/manifest files. Repair the locally injected metadata that broke the Redis command table.

### Other
- Fixed bestiary display and socket-server/client handshake issue for wss connections

## [5.1.6] - 2026-09-11

### Other
- Updated bestiary, anthologies, added cultural builds.
- Updated anthologies
- Updated installs
- Updated anthologies
- Encounters bugfix
- More spleling...
- Updated spellings.
- Saikou's Dates
- Braedyn

## [5.1.5] - 2026-09-09

### Other
- Documentation sweep
- Added copyrights to JSON files.
- Updated CSS to hide mobile navigation on desktop browsers. Bug introduced two commits ago.
- Added Epic Play beta doc
- Updated the manifests
- Updating broken dark mode for srd.
- Add dark mode support for HTML SRD documents

## [5.1.4] - 2026-09-09

### Other
- Document revision; formatting for actual humans to read.
- Added the guide to monks expansion

## [5.1.3] - 2026-09-09

### Fixed
- write the missing module stylesheets, and stop the board centring itself

### Other
- Added mobile interface. Concluded CSS sweep
- Added mobile interface. Concluded CSS sweep
- Manager work
- Updates to the core rulebook
- CSS audit/fix

## [5.1.2] - 2026-09-08

### Fixed
- carry a published document's own CSS, scoped

### Chore
- regenerate data manifests
- regenerate data manifests
- regenerate data manifests
- regenerate data manifests after the talent sync

### Other
- CSS sweep and repiar.
- Updated talents, added religions and Amaranthine setting book.
- Added the Cartomancer's Compass
- sync the Epic Tier escalation guidance
- add the Epic Tier annotated play session
- sync the reconciled talent corpus

## [5.1.1] - 2026-09-07

Published-corpus sync after the docs compliance sweep, plus the document-loader path fix.

### Docs
- sync published corpus after the compliance sweep

## [5.1.0] - 2026-09-07

Multi-seat AI GM: seat presence, stable room identity, delegated side tasks, and the Discord paper-import adapter.

### Added
- /vttimport paper-import adapter
- seat presence, stable room identity, and delegated side tasks

### Docs
- log the SRD Step 3 skill-list de-duplication

## [5.0.15] - 2026-09-06

### Other
- Updated/Fixed the SRD and added the SaaS manager

## [5.0.14] - 2026-09-06

Story Beats handed to the GM bank once per roll

### Added
- hand Story Beats to the GM once, after every re-roll

## [5.0.13] - 2026-09-05

### Other
- Paper import

## [5.0.12] - 2026-09-05

### Other
- More localization work, fixed and updated the document tree.

## [5.0.11] - 2026-09-05

### Other
- Localization

## [5.0.10] - 2026-09-04

### Fixed
- Enforce Spectator read-only status on both socket transports, restore saved Spectator roles on reconnect, and hold plain-WebSocket room events until role resolution completes.

### Other
- Copy quality pass
- Updated HTML and JSON files.
- Add workflow to delete GitHub Actions caches
- Completed first-party interface localization extraction, with a 2,593-key English catalog, LTR and RTL pseudolocales, logical-direction layout, strict coverage/audit reports, and translator tooling.

## [5.0.9] - 2026-09-02

Data canon sweep, Censor's Daughter document, Nameless conversion

### Chore
- sync data canon fixes, The Censor's Daughter and The Nameless

## [5.0.8] - 2026-09-02

The Hollowed saga, Chain/Cord fixes, sync corrections

### Chore
- sync The Hollowed saga, Chain/Cord corrections and the rivalry table

## [5.0.7] - 2026-09-02

Guises, Provenance and Philosophy; Myrmis

### Added
- Guises, Provenance and Philosophy sections

## [5.0.6] - 2026-09-02

also_known_as lookup and the Names section

### Added
- read also_known_as, and show a Names section

## [5.0.5] - 2026-09-02

Cross-Resonance in the patron browser; travel clock fix

### Added
- Cross-Resonance in the patron browser

### Fixed
- 18 legs carried a clock size that is not a clock

## [5.0.4] - 2026-09-02

Prodigy + Campfire sync, settings pack panel, docs manifest

### Added
- stop pointing users at a repo they cannot open

### Chore
- sync the Campfire Mode vocabulary pass from fates-edge-docs

## [5.0.3] - 2026-09-02

Reach band, Near label, DV ladder in the roller, printable paper docs

### Added
- Reach is a band in the book now, not a house rule here

## [5.0.2] - 2026-09-02

DV ladder correction synced from fates-edge-docs

### Chore
- sync the DV ladder correction from fates-edge-docs

## [5.0.1] - 2026-09-02

### Other
- Updated workflow to delete old github-pages artifacts.

## [5.0.0] - 2026-09-02

Twelve skills, Threat Level, Position corrections, GM authority enforced on the wire

### Added
- announce Effect, and do not store it
- implement SRD 6.9
- adversaries have Harm Levels, not hit points
- heritage Affinity/Limit in the character tools and public docs

### Fixed
- share one region, and gate GM authority on the wire
- a re-rolled 1 keeps its Story Beat in all three roll paths
- Position re-rolls one die, not half the pool

### Chore
- sync Between Knot and Gate + manifests from fates-edge-docs
- sync adventure corrections from fates-edge-docs
- regenerate manifests
- sync Fenwood/Demon's Eye continuity fix from fates-edge-docs
- regenerate manifests
- sync
- regenerate manifests
- sync GM Guide ch.3 patron merge from fates-edge-docs
- regenerate manifests
- sync cross-reference fixes from fates-edge-docs
- regenerate manifests
- sync GM Guide ch.2 and the Position-ladder fix from fates-edge-docs
- regenerate manifests
- sync GM Guide + Witnessed Prey card/generator alignment
- regenerate manifests
- sync GM Guide consistency pass from fates-edge-docs
- regenerate manifests
- sync SRD-conformant bestiary from fates-edge-docs
- sync crafting rules and manifests from fates-edge-docs
- regenerate manifests
- sync TL standardization from fates-edge-docs
- regenerate manifests
- regenerate manifests
- sync upkeep/assist unification from fates-edge-docs
- regenerate manifests
- sync GM Guide ch.7 dedup from fates-edge-docs
- regenerate manifests after guide corrections
- sync corrected XP walkthroughs (PG ch.4, 8, 9) from fates-edge-docs
- sync GM Guide ch.13 build-block corrections from fates-edge-docs
- sync canonical-skill sweep across the guides from fates-edge-docs
- sync Player's Guide ch.3, ch.6, ch.12 from fates-edge-docs
- sync revised Player's Guide ch.2 from fates-edge-docs

### Other
- web client: consolidate to the twelve skills, with a migration for saved characters
- sync trackers section, DV/clock fixes, revision-commentary strip
- regenerate manifests after The Paper Table sync
- sync The Paper Table; docs manifest 65 entries
- a re-rolled 1 keeps its Story Beat; deprecate the stale sibling roller
- manifest churn from the docs sync
- sync The People's Die framing revision from fates-edge-docs
- sync The People's Die; docs manifest 64 entries
- manifest churn from the docs sync
- sync the elemental planes correction from fates-edge-docs
- sync the elemental-planes SRD section and the P&C Volume III correction
- sync Peoples and Cultures Volume III; docs manifest 63 entries
- sync the Cycles anthologies and Peoples and Cultures volumes; manifest 62 entries
- sync Horror Campaigns from fates-edge-docs; docs manifest 59 entries
- sync expansions canon pass + SRD unit rating from fates-edge-docs
- take the corrected sagas from docs; drop the duplicate root copies
- fix the page locking up after expanding then collapsing a recipe
- settle manifest churn from the docs sync
- sync App B reconciliation + Forge of Souls update from fates-edge-docs
- sync bestiary (Forge of Souls adversaries) from fates-edge-docs
- web-client: sync The Forge of Souls, regenerate docs manifest (58 entries)
- Updated manifests

## [4.26.2] - 2026-08-31

SRI on third-party scripts, untrack the lock reset code, stop manifest timestamp churn

### Fixed
- pin third-party scripts with SRI, untrack the reset code, stop manifest churn

## [4.26.1] - 2026-08-31

Clear all npm audit findings; fix the test runner and a flaky test

### Fixed
- clear all npm audit findings in web-client and socket-server

### Docs
- note the unclean-manifest loop and the npm audit backlog

### Chore
- build artifacts from the release hook (lockfile versions, manifest timestamp)

## [4.26.0] - 2026-08-31

Dark-fantasy theming pass, setting data sync, dependency pinning

### Added
- dark-fantasy theming pass, setting data sync, and hardening

## [4.25.4] - 2026-08-28

Settings: add small GitHub/Dev Portal links to About

### Added
- add GitHub/Dev Portal links to Settings About section

### Chore
- dedupe phantom CHANGELOG entries from retried release script

## [4.25.3] - 2026-08-28

### Docs
- call out the No AI Art Policy

## [4.25.0] - 2026-08-28

### Added
- print button + PDF export for character sheets, print for SRD/Essentials/Campfire docs

### Fixed
- restore The Knave's Regret title, dedupe, fill gaps
- use import.meta.dirname instead of __dirname in vite.config.js

### Other
- Fix SUCCESSION.md link: point at public dev-portal page, not private repo
- Point to fates-edge-docs SUCCESSION.md from LICENSE.md
- Sync data + docs from fates-edge-docs: new adventures, book-format guides, region/patron updates
- Updated package-lock.json files.

## [4.24.1] - 2026-08-26

### Fixed
- repair dangling GM Tools handlers found in button audit
- verify chat GM formatting server-side, close presence role escalation

### Changed
- convert relative imports to path aliases across js/

### Docs
- document verifiedGM chat trust and the presence role-escalation fix

### Chore
- remove dead code (unused vtt/sync/builder modules)

## [4.24.0] - 2026-08-26

Propagate SOUNDSCAPE_AUTO_SEARCH's url-shaped ambience cue across remaining VTT/mods/clients

### Added
- propagate SOUNDSCAPE_AUTO_SEARCH's url-shaped ambience cue to remaining VTT/mods/clients

## [4.23.0] - 2026-08-26

Reactive Soundscape auto-search fallback for the AI GM Bot

### Added
- auto-search fallback for the AI GM Bot's Reactive Soundscape

## [4.22.1] - 2026-08-26

### Docs
- document soundboard sound search in DESIGN.md/README.md

## [4.22.0] - 2026-08-26

Soundboard sound search (Freesound proxy) + ad-hoc timer module

### Added
- soundboard sound search (Freesound) + ad-hoc timer module, propagated to VTT/mods/bots/clients

### Other
- Updated the manifest and package-lock.json
- Updated to fix dashboard buttons and general namespace collisions

## [4.21.0] - 2026-08-24

Cross-repo assistant-suggestion events (SB-spend/Crown Spread LLM synthesis approvals from the AI GM Bot), relayed by the socket server and rendered with live Approve/Reject in the web client, Discord bot, Foundry bridge, and Roll20 API script; whisper-privacy bug fix for join greetings

### Other
- Adventure Manager: Browse Library shows adventure titles, not filenames
- docs UI: single category dropdown + one tile pane, not per-category sections
- Updated documents and document feature
- docs UI: category dropdown label, fixed 4-col tile grid w/ scroll; fix Chronicles category; retire Myrmis-Canray doc
- docs UI: tile grid layout, consolidate Expansions + Other Games categories

## [4.20.3] - 2026-08-22

Documentation sweep across the ecosystem; AI GM Bot lite Docker stack for underpowered machines; link Campfire Mode from the welcome wizard

_No commits since the last tag — manual version bump._

## [4.20.2] - 2026-08-21

Voice-adapter/demo hardening from a code-review pass on `docker-compose.voice.yml`

### Added
- **Reference-clip existence check** (`tools/voice-adapter/adapter.py`) — `voice-adapter` now gets its own read-only mount of `voice-tts-reference/` (the same host folder Chatterbox itself mounts) purely to check the configured `CHATTERBOX_REFERENCE_FILE` actually exists, logging a clear warning at startup and on every `/synthesize` call when it's missing, and reporting `referenceFilePresent`/`referenceFile` from `/healthz`. Not an error condition — Chatterbox falls back to its stock voice either way — but it used to be a silent "why does it sound like the stock voice?" discovery instead of a `docker logs` line. `tools/demo.sh --voice` already checked for the file before startup (since [4.19.0]); this covers the same gap for anyone running `docker compose` directly.
- **Soft memory guard on `tts`** (`mem_limit: ${CHATTERBOX_MEMORY_LIMIT:-6g}`) — Chatterbox on CPU can use several GB during inference, and shares a machine with Ollama/the socket server/etc. in the demo stack; an unbounded container is the one most likely to starve everything else if something goes wrong. Deliberately the legacy top-level `mem_limit` key, not `deploy.resources.limits` — the latter is a Swarm-mode construct that plain `docker compose up` silently ignores outside a stack deploy, which would have made the limit a no-op.
- Clearer first-run size/time messaging in `tools/demo.sh --voice` (rough GB/minutes estimate, points at `docker logs -f fates-edge-demo-tts` for progress).

### Notes
- Prompted by a code-review pass on the voice-cloning overlay. Most of its other suggestions were already covered by existing design (RVC model-discovery warnings already live in `demo.sh`; `depends_on: condition: service_healthy` already gates startup ordering, making adapter-side retry logic redundant) or were declined with reasoning: an HTTP healthcheck that actually runs synthesis every 15-30s would burn real CPU/RAM on a model server for marginal benefit over a plain reachability check; a TTS-model pre-pull init container was left out because the reviewer's suggested Hugging Face repo ID (Coqui XTTS-v2) doesn't match Chatterbox's actual model, and shipping an unverified repo ID risked pulling the wrong model entirely.

## [4.20.1] - 2026-08-21

### Fixed
- **`docker-compose.voice.yml`'s `tts` service now pulls upstream's published GHCR image (`ghcr.io/devnen/chatterbox-tts-server:main-cpu`) instead of building from a git context on every fresh `npm run demo -- --voice`.** [4.19.0] originally built it from source (`Dockerfile.cpu` via a git build context) reasoning that it would "stay in sync with upstream without maintaining a fork" — true, but upstream already publishes multi-arch images for exactly that reason, and pulling one is strictly better: no local build step, no compiling torch's dependency stack from source, same "no fork to maintain" property. `CHATTERBOX_IMAGE` in `.env.demo` overrides the tag if you want a GPU variant (`main-nvidia`/`main-cu128`/`main-rocm`/`main-strixhalo`) or a pinned `sha-<hash>-cpu` build instead of upstream's rolling `main-cpu`.

## [4.20.0] - 2026-08-20

Rolling chat history: newly-joined clients see recent room chat, not a blank pane

### Added
- **`MAX_CHAT_HISTORY`** (`server/config.js`, default `50`, `0` disables) — the socket server now keeps a rolling, in-memory window of recent chat messages per room (`room.js`'s new `recordChatMessage()`, called from both transports' `chat-message` handlers right before they broadcast — the stored history always matches what clients actually saw live). Sent to newly-joined clients as `chatHistory` (oldest first) in Socket.io's `room-joined` and plain-WS's `room-state` payloads, alongside the existing `deckHistory`/`whiteboard`/`characters` snapshot those already carry.
- **Web client replay** (`js/features/vtt/vtt-connected.js`) — on connect, replays `chatHistory` into the chat pane via the same `vttStore.addChatMessage()` the live handler already uses, so history and live messages render identically. Also fixes a pre-existing gap where nothing in the client was listening for `room-joined` at all (only `room-state`, the plain-WS variant) — both now share one handler.
- **`tests/chat-history.test.js`** — unit coverage for `recordChatMessage()`'s windowing/trim/disable behavior. Full existing suite (120 tests) still green.

### Notes
- Purely in-memory, same lifetime as the room itself (cleared when a room empties out and gets recreated — see `room.js`'s `createRoom()`), same as `deckHistory`. Nothing is persisted to disk or a database.
- **Whisper privacy is unchanged, not newly introduced:** whispered messages were already broadcast to every client in the room over the wire (only hidden client-side by `recipient` matching) — this feature extends that same existing exposure across time (a client joining mid-conversation now also receives whispers it would have received live had it been connected), it doesn't create a new one. Properly scoping whisper history to only its intended recipient(s) would need the server to track clientId↔recipient-name mapping and is a separate, larger change — flagging here rather than silently deciding either way.

## [4.19.0] - 2026-08-20

Voice-cloning sidecar for the demo stack: `npm run demo -- --voice`/`--voice-rvc`

### Added
- **`docker-compose.voice.yml`** — a separate, opt-in overlay on top of `docker-compose.full.yml` that brings up a cloned GM voice for the demo stack: a `tts` service (Chatterbox, built directly from its upstream repo via a git build context, so it stays in sync with upstream without a fork here), an optional `rvc` service (`tools/voice-rvc/`, a thin Dockerfile around [daswer123/rvc-python](https://github.com/daswer123/rvc-python), gated behind a `voice-rvc` Compose profile since it needs a trained model you supply), and a `voice-adapter` sidecar (`tools/voice-adapter/`) that translates between `fates-edge-ai-gm-bot`'s fixed `TTS_URL`/`RVC_URL` JSON contract and whatever Chatterbox/rvc-python actually speak — neither upstream project needs patching. Merges new `TTS_*`/`RVC_*` env vars straight into the existing `ai-gm-bot` service (`environment`/`depends_on` merge by key across `-f` files, verified via `docker compose config` — nothing from `docker-compose.full.yml` is clobbered).
- **`tools/demo.sh --voice` / `--voice-rvc`** (also `npm run demo:voice` / `demo:voice-rvc`) — brings the voice overlay up alongside the base stack, with status messages checking whether you've dropped a reference clip in `voice-tts-reference/` (for Chatterbox's zero-shot cloning) or a trained model in `voice-rvc-models/` (for RVC) yet. `npm run demo -- --down` tears down both the base and voice stacks regardless of which flags started them.
- **`voice-tts-reference/`, `voice-rvc-models/`** — untracked-by-default folders (see new `.gitignore` entries) for your own reference clip and RVC model, each with a README explaining what goes there.
- New `.env.demo.example` vars: `CHATTERBOX_PORT`, `VOICE_ADAPTER_PORT`, `CHATTERBOX_REFERENCE_FILE`, `VOICE_RVC_ENABLED`, `RVC_PORT`, `RVC_VOICE` — all ignored unless the stack is brought up with `--voice`/`--voice-rvc`.

### Docs
- README Quick Start gets a new "Optional: hear the GM in a cloned voice" subsection under Docker.
- `fates-edge-ai-gm-bot/docs/local-voice-cloning/VOICE-CLONING-LOCAL-SETUP.md` (that repo's manual, outside-Docker walkthrough) now leads with this overlay as the fastest path, keeping the from-scratch instructions below it for anyone not using the demo stack.

### Notes
- Heavier than the base demo on purpose, which is why it's opt-in rather than part of `npm run demo` by default: Chatterbox's model weights are a multi-GB download on first run, on top of the Ollama pull the base demo already does.
- `rvc-python`'s API server holds one active model at a time; `voice-adapter` doesn't forward `RVC_VOICE` per-request — make sure whatever model `rvc-python` has loaded actually matches what you've set `RVC_VOICE`/`voice-rvc-models/` to.

## [4.18.0] - 2026-08-20

Local demo stack: configurable Ollama timeout + `DEMO_LEVEL` speed/quality preset

### Added
- **`DEMO_LEVEL` preset** (`tools/demo.sh`, `.env.demo.example`) — set `DEMO_LEVEL=light` or `DEMO_LEVEL=quality` in `.env.demo` as an all-or-nothing bundle over `DEMO_OLLAMA_MODEL`/`_CONTEXT_WINDOW`/`_TIMEOUT_MS`, for anyone who'd rather say "my machine is slow" than tune three separate knobs by hand. Resolved only by `npm run demo` (a bare `docker compose up` doesn't see it); doesn't probe actual hardware — Docker Desktop's CPU/RAM allocation isn't visible outside the container anyway. Leave unset/`default` to keep hand-tuning the three vars as before.

### Fixed
- **`npm run demo` "(AI error)" / Ollama timeouts** (`docker-compose.full.yml`, wired to `fates-edge-ai-gm-bot`'s `ollama-driver.js` `OLLAMA_TIMEOUT_MS` via new `DEMO_OLLAMA_TIMEOUT_MS`) — the AI GM bot's built-in 60s Ollama request timeout was routinely too short for Ollama running CPU-only inside Docker (Docker Desktop can't pass a host GPU through to a container — no Metal on macOS, no CUDA without extra setup on Linux/WSL), causing spurious "(AI error)" fallbacks on otherwise-working demo stacks. Default raised to 180000ms (3min); configurable, and bundled into the new `DEMO_LEVEL` presets above.

### Docs
- README Quick Start now points to `DEMO_LEVEL` as the fast path for tuning the local-model demo to your machine.

## [4.16.1] - 2026-08-20

### Other
- voice chat speaking indicators, high-contrast theme
- GM shortcuts modal, image alt fixes, static a11y lint tests
- label and add numeric readouts to whiteboard/VTT sliders
- Accessibility sweep: focus management, live regions, contrast fixes
- Updated Kon'reh, fixed Blue camping in the cross.

## [4.16.0] - 2026-08-19

Adventure Director v2 (climax pacing, deck RNG seeding, persistence hooks) + Session Recording bundling/live transcription

### Added
- **Climax pacing** (`server/adventure.js`, `server/api.js`) — three new live-state fields (`climaxPadScenes`, `climaxScenesSinceTrigger`, `climaxForced`) track how long a dynamic-growth adventure's final act has been running once `climaxTriggered`, and a new `POST /api/rooms/:code/adventure/climax-forced` route (sibling of the existing `climax-triggered` route) lets the AI GM bot mark that it forced a dramatic turn to keep a stalled climax moving. `POST /api/rooms/:code/adventure/load-custom` now also accepts an optional `climaxPadScenes` in its body.
- **Legacy Tracker persistence declaration** — `GET /api/rooms/:code/adventure/reference` now includes a `persistence` field (`{ schema, carryover, reset_on_complete }` or `null`) surfacing an adventure module's own optional declaration of what cross-adventure state should carry over, unfiltered, the same way `notes`/`knowledge` already are. Purely declarative on the server side — see `fates-edge-ai-gm-bot`'s new `modules/legacy-tracker.js` for the actual extraction/injection logic.
- **Per-room seedable deck RNG** (`server/rng.js`, new) — every room's deck shuffle now uses its own independent xorshift128 PRNG (`room.data.deckSeed`/`deckRngState`) instead of the shared, unseeded global `Math.random()`. Two new routes: `GET /api/rooms/:code/deck/seed` (read the room's current seed) and `POST /api/rooms/:code/deck/seed` (`{ seed }`, reseed + immediately reshuffle) — enables reproducible draws for tournament play or bug repro. `deck.buildDeck()`/`shuffleArray()` now take an optional `rng` function (default `Math.random`, fully backward compatible).
- **Session Recording bundling + live transcription** (`js/core/media.js`, web client) — the screen+mic recording and its event-driven SRT now download together as one `.zip` (via the already-loaded `JSZip`) instead of two separate files, with a two-file fallback if `JSZip` is unavailable. New opt-in, best-effort **live transcription** (browser `SpeechRecognition` API) folds recognized speech into the same SRT as `[SPEECH]` lines. Surfaced in GM Tools → Session Recap.
- `renderCardText()` (`js/features/decks/index.js`) now prefers `window.DOMPurify` for sanitizing card text when it's loaded, falling back to the existing hand-rolled `escapeKeepingAllowedTags()` otherwise — ready for GM-uploaded custom region content without changing behavior for today's static, developer-authored region JSON.

### Docs
- Corrected several integrations' docs describing `media.js` as voice-chat support (it's the session-recording/SRT system; live voice chat is `VoiceChat.js`/`vtt/voice.js`). Updated README/CHANGELOG across `fates-edge-discord-bot`, `foundry_fates-edge-bridge`, `fates-edge-roll20`, `avrae_module.txt`, `fates-edge-terminal`, `fates-edge-desktop-client`, and `fates-edge-python-client` (which also gained real `get_deck_seed()`/`set_deck_seed()` client methods + CLI flags + tests) to reflect the API changes above. `foundry_fates-edge-bridge/module.json` and `fates-edge-roll20/module.json`/`version.json` bumped to `4.16.0` by hand (outside `tools/bump-version.mjs`'s package.json-only scope) to stay on the same release train.

### Other
- Updated Kon'reh, fixed Blue camping in the cross.

## [4.15.2] - 2026-08-19

### Other
- Fix Docker publish tag collision, add discord-bot image

## [4.15.1] - 2026-08-19

### Other
- Fix Docker publish tag collision, add discord-bot image

## [4.17.0] - 2026-08-20

### Added
- **Reactive Soundscape** — new `soundboard-ambience` WebSocket event (`{ mood, trackId, transitionDuration }`), relayed room-wide by both `fates-edge-socket-server` transports (`socketio-handlers.js`'s `relayEvents`, `ws-handlers.js`'s direct-broadcast switch — same pattern as the existing `tts-audio` event) so an AI GM bot's mood → trackId profile (`fates-edge-ai-gm-bot`'s `adventure-context.js`) can drive ambience across every connected client. `fates-edge-web-client`'s `core/soundboard.js` now supports a real crossfade (`playAmbience(id, { transitionDuration })`, ramped via `requestAnimationFrame` across two overlapping `Audio()` elements) instead of only a hard-cut track switch, and `js/features/vtt/vtt-connected.js` wires the new event to it, matching by `trackId` against the room's own `state.soundboard.tracks` (a silent no-op if the mood maps to a track this room never created). `fates-edge-discord-bot` posts a text-only "🎵 Now Playing" embed on ambience changes; Foundry/Roll20/terminal/Python clients acknowledge the event (console log / hook) since none has a way to resolve an arbitrary web-client `trackId` into local playback. See `fates-edge-ai-gm-bot`'s README "Reactive Soundscape" section and this repo's `API.md`.
- Also fixed in `core/soundboard.js` while touching it: `setAmbienceVolume()` previously ignored the currently-playing track's own per-track `volume` multiplier, so calling it while a quieter track (e.g. `volume: 0.5`) was playing would audibly jump it louder than `playAmbience()` had originally set it to.
- **Adventure Engine: structured knowledge state** (`fates-edge-socket-server/server/adventure.js`). Adventure modules can now define a `knowledge[]` array of `{ id, subject, gm, player, revealed, revealCondition, tags }` entries — an explicit, queryable game-state answer to "what is the party allowed to know right now?" instead of leaving it to be inferred from `_gmhints` prose (still fully supported, unchanged). `revealed` is live state, reset to its authored value on every `loadAdventureModule()`/`loadAdventureContent()` alongside existing scene/timer resets, and flipped at runtime via new `revealKnowledge(room, id, { by })` / `hideKnowledge(room, id, { by })`.
- Two new REST routes: `POST /api/rooms/:code/adventure/knowledge/reveal` and `.../knowledge/hide`, both `{ id, by? }`, broadcasting `adventure-knowledge-revealed`/`-hidden` to the room. Same `authenticate`-only gating as the rest of the Adventure Engine's routes — no new role/permission model introduced.
- `getPublicState()` (the player-safe live-state fetch) now includes a filtered `knowledge` view — `{ id, subject, revealed, text }`, where `text` is the entry's `player` text pre-reveal and its full `gm` text once revealed. `gm` and `revealCondition` are never included here.
- `getReferenceData()` (the existing GM/AI-eyes-only reference fetch, already home to full NPC/bestiary/notes secrets) now includes the full `knowledge[]` array unfiltered — this is what `fates-edge-ai-gm-bot`'s system prompt is built from.
- Matching Socket.IO/plain-WS parity for the two new REST routes above: `adventure-knowledge-reveal` / `adventure-knowledge-hide` events on both transports (`ws-handlers.js`, `socketio-handlers.js`), broadcasting the same `adventure-knowledge-revealed` / `adventure-knowledge-hidden` events — same one-event-per-REST-route convention every other Adventure Engine route already follows.
- Every existing Adventure Engine consumer updated to match: `fates-edge-terminal` (`/adventure knowledge|reveal|hide`), `fates-edge-discord-bot` (`/vttadventure knowledge|reveal|hide`), `foundry_fates-edge-bridge` (`sendAdventureKnowledgeReveal()`/`Hide()` + journal-entry handlers), and `fates-edge-roll20` (`!fates-edge adventure reveal|hide <id>`). Each follows its existing per-consumer pattern: the GM-only reference view (bestiary/npcs/notes) now also shows each `knowledge[]` entry's full `gm` text and `revealCondition`, while player-facing status views only ever show the filtered `text`/`revealed` fields `getPublicState()` returns. **Not updated:** `fates-edge-web-client`'s (and by extension `fates-edge-desktop-client`'s) "Adventure Manager" feature turns out to be a separate, client-local adventure system with its own state sync — it never called this server-side Adventure Engine API to begin with (no `/api/rooms/:code/adventure` calls, no `adventure-loaded`/`scene-changed` WS listeners), so there was no existing integration point to extend. Wiring the web client into the real Adventure Engine (this knowledge feature included) would be new work, not a knowledge-state update.

## [4.14.0] - 2026-08-14

Addresses three abuse-hardening/scaling gaps flagged from a review of the socket-server's `DESIGN.md`: no general API rate limiting, no way to use more than one CPU core on a single machine, and no cap on how many clients a single room can hold.

### Added
- **General API rate limiting** (`fates-edge-socket-server`): a broad, generous per-IP limiter (`API_RATE_LIMIT_WINDOW_MS`/`API_RATE_LIMIT_MAX`, default 300 req/min) now covers the whole REST API, not just `/api/auth/login`/`/api/auth/register` — mounted via `router.use(...)` right after the health-check routes so uptime probes/load-balancer health checks are never throttled. Reuses the existing hand-rolled `security.js` limiter (no new dependency) rather than adding `express-rate-limit`.
- **Per-connection WebSocket message rate limiting**: a second limiter (`WS_MESSAGE_RATE_WINDOW_MS`/`WS_MESSAGE_RATE_MAX`, default 120 msgs/10s) caps inbound messages/events per CONNECTION on both transports — `socket.use()` inbound middleware for Socket.IO (covers all ~40 event types through one gate), an inline check before the message switch for plain-ws. A rate-limited message is dropped with a warning, not a disconnect. Both new limiters can be disabled independently by setting their `_MAX` to `0`.
- **Per-room client cap** (`MAX_CLIENTS_PER_ROOM`, default `0` = unlimited): rejects new joins once a room already holds this many clients, checked at join time on both transports.
- **Node `cluster`-based multi-core scaling** (`CLUSTER_WORKERS`, integer > 1 or `auto` for one worker per CPU core): a simpler alternative to `REDIS_URL`-based horizontal scaling for the specific case of using more of one machine's CPU cores, with no external dependency. Uses the official `@socket.io/sticky` (session-affine routing — required, since Socket.IO's polling transport makes multiple sequential requests per connection that must all land on the same worker) and `@socket.io/cluster-adapter` (cross-worker Socket.IO broadcast relay), plus a small custom cluster-IPC relay for plain-ws clients mirroring `scaling.js`'s Redis pub/sub relay in shape. Combines with `REDIS_URL` (Redis takes priority for both adapters when both are configured — it's a superset, covering every worker on top of every machine). **Verified with a real two-worker smoke test during development**: two Socket.IO clients confirmed landing on different worker PIDs via least-connection balancing, with a broadcast from one reaching the other through the cluster adapter, plus a live HTTP round-trip (health check + REST API call) through the primary → worker routing path.

### Docs
- `fates-edge-socket-server/DESIGN.md` §5 and its config table updated for all three new features; `SCALING.md` restructured into "Multi-core scaling (single machine)" and "Horizontal scaling (multiple machines, Redis)" sections; `ROADMAP.md`'s "General API rate limiting" open item closed out; `env-example.md` documents the new variables.

### Tests
- New `tests/security.test.js` (unit coverage for both rate limiters — previously untested even for the pre-existing login/register limiter), `tests/cluster.test.js` (config-gating + graceful-fallback, mirroring `scaling.test.js`'s pattern), and `tests/room-cap-and-rate-limit-wiring.test.js` (source-level guards confirming both transports actually wire the new checks in, matching the existing `get-clients.test.js` precedent for this style of coverage). Full socket-server suite: 114/114 passing.

## [4.13.1] - 2026-08-14

Closes the last gap from 4.13.0: the web client now has its own in-app role picker, so a GM doesn't have to leave the browser and reach for Discord/Foundry/Roll20 to promote or demote a party member.

### Added
- **Web client role picker** (`js/features/vtt/vtt-core.js`'s `renderLocalPresence()`): every non-self, non-GM row in the "Party Members" presence list now shows a role `<select>` (Co-GM / Assistant GM / Player / Spectator) + a "save" persist checkbox + a "Set" button, visible only when the viewing client's own **live presence role** is `gm` — deliberately not gated on the broader `isGmLikeRole()` UI-visibility helper (which also treats Co-GM as GM-like), since the server's `role_change_request` handler enforces changes with a strict `role === 'gm'` check (`canManageGmSeat()`) and would reject a Co-GM's attempt anyway.
- New `changeRole(targetId, role, persist)` export in `core/websocket.js`: dual-transport (Socket.IO / raw WebSocket), fire-and-forget, matching the existing kick/ban call pattern in that file. The result arrives asynchronously as a `role_update` broadcast (already handled by `vtt-connected.js`'s `roleUpdateHandler`, unchanged) rather than a direct response.

## [4.13.0] - 2026-08-14

Adds a REST equivalent of role assignment (`POST /api/rooms/:code/clients/:clientId/role`), and wires up the actual role-assignment UI/commands that were missing across the ecosystem — previously only the Roll20 integration had a working `!fates-edge role set` command; the Discord bot and Foundry bridge both had the underlying `changeRole()` plumbing already but no command/UI ever called it, and the web client still has no picker at all (unchanged this release).

### Added
- **`POST /api/rooms/:code/clients/:clientId/role`** (socket-server, `server/api.js`): API-key-admin equivalent of the socket-only `role_change_request` event, for integrations that don't hold a live GM connection (the Discord bot's admin commands are otherwise entirely REST-based). Calls a new `room.setClientRole()`, which shares its mutate/persist/broadcast core (`_applyRoleChange()`) with the existing socket path but has no sender/GM-seat check — the API key itself is the authorization, exactly like the neighboring kick/ban routes. `byId` in the resulting `role_update` broadcast is `'api'` rather than a client id.
- **Discord bot**: new `/vttadmin role <target> <role> [save]` slash command (Co-GM / Assistant GM / Player / Spectator), using the bot's existing live-socket `changeRole()` method — the same transport `/vttadmin kick`/`ban` already use, not the new REST route.
- **Foundry bridge**: the GM Management panel's client list now has a role dropdown + persist checkbox + "Set" button on every non-GM row, visible only to the current GM.
- **Roll20 integration**: `!fates-edge role set`/`role list` usage text now documents `assistant-gm` as an accepted value (the underlying command already forwarded any string to the server unvalidated, so this was a docs-only gap).

### Fixed
- Role-label maps (`Co-GM`/`Assistant GM`/`Player`/`Spectator`) updated in the Discord bot, Foundry bridge, and Roll20 integration's `role_update` handlers — previously fell through to the raw `'assistant-gm'` string.

## [4.12.0] - 2026-08-14

Adds `'assistant-gm'` as a fourth assignable room role (alongside GM/Co-GM/Player/Spectator), so a GM can hand the AI GM Bot a middle tier between full narrative control and doing nothing — see the `fates-edge-ai-gm-bot` repo's v4.10.0 changelog for what the bot does with it. This repo's changes are entirely about legalizing and labeling the role; the bot-side behavior lives in that repo.

### Added
- **`assistant-gm` room role**: added to `server/room.js`'s `ASSIGNABLE_ROLES` (assignable via the existing `role_change_request` socket event, same GM-only promote/demote flow as Co-GM) and to `server/auth.js`'s `VALID_ROLES` (so a persisted grant can be re-claimed directly at handshake on reconnect, matching Co-GM). Demotions off `assistant-gm` always persist, same as Co-GM.
- Deliberately **not** added to `security.js`'s `GM_LIKE_ROLES` — `assistant-gm` carries no elevated server-side permissions (character-edit rights, GM-only data, etc. all stay gated the same as `player`). Its only effect is on the AI GM Bot's own in-process narration behavior.
- Role-label maps updated in the web client (`vtt-connected.js`) and `API.md`/`server/api.js`'s inline docs.

### Docs
- `API.md`, socket-server `server/api.js` inline docs, and the web client's role-change toast all updated to mention the new role.

## [4.11.1] - 2026-08-13

Adventure Timer Sync Loop closed end-to-end, one-click Adventure Module install from Settings, and character edits now push to the server live instead of only at connect — see the "Added" section below. Docs across the web-client and socket-server updated to match.

### Added
- **Adventure Timer Sync Loop**: the server already ticked timers authoritatively and broadcast the result (`timer-ticked`) on every `[scene|campaign]` timer tick, but no client listened for that broadcast — other clients (and the sender, on drift) never saw the canonical result. `core/websocket.js` now handles `timer-ticked` on both transports, and `adventure-manager/index.js`'s new `applyRemoteTimerTick()` reconciles the local timer to match.
- **Adventure Module Library (Settings)**: a new "Adventure Module Library" panel in Settings lists modules from the local `/data/adventures/` folder with metadata (title, tier, author, description) and installs with one click, reusing `loadAdventureManifest()`/`loadAdventureFromFile()` — no more modal-only browsing or manual JSON placement.
- **Bidirectional character sync**: local character edits (sheet editor, wizard, roller — anything going through `core/state.js`'s `updateCharacter()`) now push to the server via a new debounced `onCharacterChange` hook, instead of only syncing once at initial connect. Character updates also now include `patron`, previously dropped on the floor before it ever reached the server.

### Other
- Updated sync/broadcast looks, module browser, and characters uploading their patron(s) obligation
- Updated to add funding buttons
- Updated email address to support@fates-edge.com all around.
- Updated package-lock.json files

## [4.11.0] - 2026-08-12

Documentation pass across the ecosystem ahead of the AI GM bot going public: fixed broken/fictional cross-repo links (wrong GitHub org, non-existent releases pages) in the Discord bot, Roll20, and Foundry bridge READMEs; corrected a Discord bot README that rendered entirely as a single code block; rewrote root SECURITY.md (was still the unfilled GitHub template); fixed a stale root README roadmap section contradicting the already-shipped Redis scaling feature; consolidated Kon'reh's rules doc out of the wrong feature folder (was duplicated and out of sync with itself); removed/redirected several stale docs (ADVISORY.md superseded by COMMUNITY_USE_POLICY.md, two mislabeled patron_update.md scratch files). Also fixed a real test hang: socket-server's scaling.test.js assumed the optional Redis deps were never installed in test environments, which stopped being true once they shipped as real optionalDependencies -- the resulting live (if unreachable) Redis client kept the process alive forever. Rewritten to match reality and close its connections.

_No commits since the last tag — manual version bump._

## [4.10.0] - 2026-08-12

Optional Elasticsearch search backend for the web client (alongside the existing, now-documented Solr option), with System Status integration and new test coverage.

_No commits since the last tag — manual version bump._

## [4.9.0] - 2026-08-12

Optional Redis-backed horizontal scaling for the socket server; documentation overhaul separating implemented reality from roadmap across the socket-server and web-client design docs (new SCALING.md, ROLES.md, ROADMAP.md for the socket server).

### Added
- optional Redis-backed horizontal scaling

### Docs
- rewrite web-client TODO.md as an archived status record
- correct socket-server DESIGN.md (remove Redis/aspirational claims)

## [4.8.3] - 2026-08-12

Security hardening: server-verified sender identity for the VTT event relay, XSS fixes in Kon'reh/Toll & Veil banners, Toll & Veil stake-message validation, Trust/Cantor bug fixes.

### Other
- Added Toll and Veil guide and document categoy.

## [4.8.2] - 2026-08-12

### Other
- Got Toll and Veil working

## [4.8.1] - 2026-08-12

Socket server persistence/Dockerfile fixes, web client compose cleanup, INSTALL guides for server/client/bot

_No commits since the last tag — manual version bump._

## [4.7.1] - 2026-08-11

### Other
- Updated copyright language
- Updated mods and bots to stop html injections, finished desktop client
- Updated konreh doc and package manager

## [4.7.0] - 2026-08-10

Security hardening pass (XSS fixes, auth rate limiting, input length limits) and multi-character 'Remote enabled' control (up to 6 characters per client)

_No commits since the last tag — manual version bump._

## [4.6.3] - 2026-08-10

### Other
- Added two expansions and an adventure. Plugged one security hole. TODO: HTML Parsing issues

## [4.6.2] - 2026-08-10

### Other
- Added Modern Noir
- Added Modern Nmoit
- Updated theme engine and fixed CSS. Made WebGUI theme-able

## [4.6.1] - 2026-08-08

Talent catalog overhaul: JSON-per-talent expansion (10 -> 55), tagging + category filter bar in the character editor/wizard, and starter/XP-appropriate talent recommendations.

### Chore
- prune 5 not-yet-free adventures from web-client per updated allowlist
- sync 9 new adventures (JSON + HTML docs) from fates-edge-docs
- sync 18 new patron files from fates-edge-docs

### Other
- Fixed an annoying yet prominant typo.

## [4.6.0] - 2026-08-07

Diverse encounter objective-type clocks (obstruction, skill challenge, trap/ward, lockpick, heist, social, custom), symbol management fixes, patron/cantor discovery reliability, Kon'reh AI phase-awareness

### Added
- generic objective-type clocks instead of hardcoded Harm/Heal
- phase-aware Kon'reh AI evaluation

### Fixed
- stop Cantor/Patrons needing a manual refresh to see current data
- remove redundant auto-symbol injection in character editor/wizard

### Other
- Merge branch 'symbol_character_update': symbol management fixes, patron/cantor discovery fix, Kon'reh AI phase-awareness, generic objective-type encounters
- Working on getting characters to track symbols properly and to have rites be able to choose between them.
- Updated adventures and added Terrestrial Patrons

## [4.5.1] - 2026-08-05

Jump to the Action: one-click pregen + starter adventure flow in the welcome overlay

_No commits since the last tag — manual version bump._

## [4.5.0] - 2026-08-05

Voice/logging fully implemented (TURN NAT traversal), unified docker-compose for the whole ecosystem, community use policy + split license files, System Status page, module system fixed and documented, data schema docs

_No commits since the last tag — manual version bump._

## [4.4.2] - 2026-08-05

Fixed remaining stale v4.3a version references in README.md/DESIGN.md files (root README title/badge/What's New/Version History, JS toolkit README, socket-server README/DESIGN, web-client DESIGN). Taught bump-version.mjs to auto-catch README/DESIGN title lines and version badges going forward (conservatively — narrative changelog sections still need a human).

_No commits since the last tag — manual version bump._

## [4.4.1] - 2026-08-05

Fix: index.html and app.js version banners were still stale after v4.4.0 (only package.json files were bumped). Centralized the displayed version into js/core/version.js and taught bump-version.mjs to catch index.html/version.js going forward.

### Other
- Updated the index.html

## [4.4.0] - 2026-08-05

Crafting decay/forage-limit system tied to GM Downtime (Faction Turn), CSS modularization for crafting, socket-server auth/deck/adventure unit tests, web-client test-harness fixes, terminal client account-character (/mychar) commands.

### Other
- Actual tests
- Repo hygiene: fix .gitignore (stale paths, env/venv split, *.db), untrack campaigns.db, drop stray fs npm-security-placeholder dependency
- Updated manifest
