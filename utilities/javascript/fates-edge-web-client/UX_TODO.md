# Web client onboarding and usability

Reviewed 2026-09-11. Scope: first-run welcome, starter adventure, reading routes, session connection, and bestiary. This is a focused review, not an exhaustive audit of every feature.

## Completed in this pass

- [x] Read the licensed starter-character `data` envelope as well as legacy arrays. Quick Start no longer silently skips the supplied characters.
- [x] Show a loading label and disable repeat activation while the welcome screen prepares the adventure; restore the button on failure.
- [x] Report unreadable character packs with a next step rather than only logging to the console.
- [x] Offer a Join a session route to Settings → Live Campaign, alongside the starter adventure and browsing options.
- [x] Explain that solo work is browser-local and point to Export Data for backups.
- [x] Link the reading guide from the welcome screen.
- [x] Focus the welcome and confirmation headings for keyboard/screen-reader orientation, and preserve previously hidden panels when leaving setup.

## Next: high priority

- [x] **Guided connection screen (client).** Welcome now opens `#join`, a focused Settings view that reuses the existing form and handlers. Separate server/code and managed-credential choices hide the inactive form; status is announced live. Includes Return to the table and Show all settings. Browser-verified both methods; no remote room was joined during this check.
- [x] **Recoverable join failures (client + socket-server).** `server/socketio-handlers.js` returns message-only errors such as “Invalid room code” and “Managed room access rejected”; room switching begins before all later join work completes. Socket.IO now validates admission before departing the current room, preserves an existing session on rejected switches, and supplies codes/guidance for invalid codes, passwords, invitations, and managed access. Same-socket rejoins no longer count as an extra seat at capacity. Wrong-password preservation is covered by an executed-handler regression test. Implemented matching admission codes, shared retry guidance, and overlapping-join rejection. Checked in the browser against a local server, through Settings' join: a wrong password and an unreachable server each give one clear message and no retry loop; a server that accepts the socket but never answers gives "The server did not answer" after the 10-second timeout; a server that drops after joining shows "Connection lost. Reconnecting…" and rejoins the same room under the same name when it returns, or says it gave up after the last retry. Expired managed connections are refused before connecting (unit-tested). Hosted managed-room acceptance needs manager credentials and stays an operational check (see below). Never include credentials in diagnostics.
- [x] **First useful action after setup (client).** Implemented explicit “Read your character” and “Make a practice roll” routes alongside Enter the Game, with welcome-state restoration. Remaining: select the featured character directly, verify player access to scene notes, and exercise the complete flow in a fresh browser with slow/offline fetches and repeated setup. *Done:* “Read your character” opens the featured character's sheet (it went to the roster), “Make a practice roll” opens the roller set to roll for them, and both make them the table's selected character. If the starter characters could not load, the button reads “Make a character” and opens the wizard instead of an empty roster. Checked in fresh browsers: a slow (2.5 s) character fetch shows a disabled “Preparing your adventure…” button and then completes; offline characters still load the adventure and say so; an offline adventure restores the button and now says to check the connection (the message told players to look for `lantern_at_dusk.json` in `/data/adventures/`); setup run twice keeps 3 characters and 1 adventure; Enter the Game opens the scene unlocked in solo play. A seated player never sees this card (it is hidden once connected), and their access to GM pages is covered by `npm run check:roles`.
- [x] **Consistent packaged-data handling (client).** Bestiary and pre-gens both broke when license envelopes were introduced. Inventory every JSON consumer and validate packaged assets in CI against the exact loader used by the feature. Preserve attribution metadata. *Done:* every reader of a list file (bestiary, starter characters, wiki ×6, talents, search index, and the patron, region, faction, adventure and bestiary manifests) now goes through `packagedEntries()` in `core/packaged-data.js`, which takes a bare list or a `{ _license, schemaVersion, data }` envelope; nine private copies are gone. The manifest readers accepted only bare lists and would have broken on the next stamping pass. Found and fixed: the Summoner read `bestiary.json`'s envelope as a name → details map, so its roster had two "spirits" called `schemaVersion` and `data` and none of the real ones. `tests/unit/packaged-data.test.js` runs each shipped file through its feature's reader (the talent loader for real, with fetch reading from disk), checks every manifest entry resolves to a file and every file is listed, then wraps every list file in an envelope and reads it again. *Open:* licence text is kept in the files but nothing shows it yet. The Summoner offers every TL 1–3 creature (110, including 48 humanoids and 32 beasts); whether to limit it to spirits, undead, demons and fey is a rules question.

## Next: medium priority

- [ ] **Clear save/connection status.** Distinguish “saved on this device”, “queued for sync”, and “synced to campaign”. Add a visible retry path and explain conflict recovery. Server acknowledgement must determine shared-save status.
- [x] **Feature permissions.** Use one shared capability check for list actions, detail views, keyboard shortcuts, and mutation handlers. Readable reference material should not look locked; disabled editing should explain the required role. Verify local play, player, spectator, GM, and co-GM. *Progress:* one GM check, `canActAsGM()` in `core/feature-toggles.js`, replaces nine copies (a unit test keeps features from adding their own); the Dashboard's had no local-play case and hid End Scene in solo play. Joining with a server and campaign code now uses the table connection (`joinTable()` in `core/websocket.js`): it used to open a separate sync connection, so the VTT stayed in local mode and players and spectators got GM controls. The role now follows the connection without the VTT open. Verified in the browser with a live server (`npm run check:roles`): local play and GM get GM controls; player and spectator get none, Encounters reads "Read-only reference", and locked pages say "Only the GM can access this." The welcome card no longer covers Home for someone already seated. Co-GM verified (a GM's promotion gives GM controls and the VTT badge reads Co-GM). Spectators: the VTT closes chat and Roll & Post with a reason, keeps private rolls, hides Request GM, labels the seat, and stops sending the presence the server refused; server refusals now say what was refused in words ("cannot chat"), not the event name. Also fixed: joining didn't save the name typed in Settings, so the table showed a made-up name ("Traveler-84"), and chat without a character was sent as "Player".
- [x] **Starter roster clarity and identity.** Welcome now explicitly says the full roster is added. Repeated setup recognizes stable IDs even after a player renames a pregen, retains edits, and uses name matching only for legacy records without IDs. Same-name custom characters remain separate. Regression tests cover both cases.
- [x] **Mobile and keyboard walkthrough.** Checked in headless Chromium at 360px (touch) and 200% zoom (640×450): welcome, settings connection, characters, document reader, encounters and creature details. No sideways overflow anywhere. Fixed: the player-view shortcuts overlapped (the view had no styles); checkboxes stretched full-width by the base input rule, squeezing their labels; Settings labels not tied to their controls; 19–22px buttons (now ≥24px, 40px on touch screens); a focus ring boxing focused headings; two `#presence-list` elements once the VTT had opened, so Settings' online list stopped updating; the whiteboard guide staying on screen after leaving the board. Focus returns to the opener after a creature dialog and the nav drawer; nothing stays under the X-card at the end of a screen. Re-run with `npm run check:mobile` and `npm run check:keyboard` against `npm run dev -- --port 5199`.
- [ ] **Onboarding translations.** Extract the new welcome/loading/recovery copy into locale keys and review it alongside the existing untranslated welcome text. Verify RTL layout with real translations.
- [x] **Backup and restore confidence.** Give exports a recognizable campaign/date filename, preview imported campaign contents before replacing state, and provide a tested recovery path after browser storage is cleared. *Done:* exports are named after the running adventure (else the room) with date and time, e.g. `fates-edge-the-lantern-at-dusk-2026-12-04-1530.json` (`core/backup.js`). Import reads the file first and shows what it holds next to what this browser has now, with "Download a backup of what is here now first" ticked whenever there is something to lose; nothing is replaced until Import is pressed. Files that aren't backups are refused with a reason. The connection status is no longer written into backups. Unit tests cover naming, validation, summaries and a full restore after `clearState()`; checked in the browser: export, clear site data, import restores the three characters, and a second import over them saves a `-before-import` copy first. Clear All Data no longer asks twice.
- [x] **Small layout regressions.** Media dialogs inherit the app font; mobile navigation uses logical positioning; RTL toasts use the existing left-entry animation. Updated the stale hover test to require an RTL counterpart only when list hover actually moves horizontally.

## Verification expectations

New starter-pack tests cover the shipped file, legacy arrays, and malformed data. Build and existing onboarding tests must pass. The multi-user connection and mobile walkthrough items above require dedicated interactive validation; they are not claimed complete by a successful build.

## Latest checks

- Production build and whitespace checks passed.
- All 286 automated checks passed.
- Resolved the shared theme-token failure by replacing obsolete color references with the existing palette, including VTT and tour surfaces. Defined shared UI and monospace font tokens; the body and feature dialogs use the same font family. No hardcoded light/dark color aliases added.
- Starter roster identity tests cover renamed pregens, same-name custom characters, and legacy ID-less records.
- Complete first-run, mobile, and multi-user walkthroughs remain on the checklist above. Recoverable server joins remain open; Socket.IO join rejection recovery is implemented; cross-transport recovery is not yet complete.

### Socket.IO recovery verification

- New wrong-password switch regression passes against the registered server handler. Syntax and whitespace checks pass.
- The existing server suite passed 217 of 218 tests; its Redis scaling initialization test failed in this environment. See the suite output when validating in a configured scaling environment.

### Connection feedback follow-through

- Added a shared client formatter for actionable room/password/invitation/capacity/managed-access/ban errors; legacy message-only errors still display. Both direct and wrapped transport errors are supported.
- Raw WebSocket now supplies the matching invalid-room, ban, and managed-access rejection codes. Socket.IO ban errors also carry a stable code.
- Settings sends passwords exactly as typed instead of trimming whitespace.
- Targeted recovery and server wiring checks pass; shared formatter regression tests cover wrapped messages, legacy compatibility, and fresh-credential guidance. Live multi-user retry and overlapping join serialization remain open.

## Release 5.1.7 — connection recovery completion

Overlapping Socket.IO joins now receive JOIN_IN_PROGRESS and can retry after the active request finishes. Locks clear on every exit, and destination capacity is rechecked after asynchronous admission. A real two-client localhost test verifies preserved membership after a bad password, rejected overlapping requests, successful retry with whitespace in the password, and transport disconnection cleanup.

The guided UI and error formatter are shipped. Full browser-to-browser testing against hosted managed infrastructure remains an operational acceptance check; no hosted credentials were used. Other UX backlog items remain open as recorded above.

Release validation: client 289/289; server 219/220, with the existing optional ioredis import failure; production build passes. Local two-client recovery passes.

### Redis failure resolved

The copyright tool had injected project metadata into installed `@ioredis/commands` data. Removed that injected key locally; the dependency code is unchanged. The tool now requires explicit data paths and excludes dependency/generated directories, symlinks, and package/manifest files. A regression test verifies those boundaries. All 220 server tests now pass, with no skips; this supersedes the earlier Redis limitation. Client checks remain 289/289. Fresh installations use the original package data.

### Walkthrough repairs

- [x] Keep the whiteboard visible under its guide; highlight each step’s real control and expand its toolbar section. Restore sections on exit and close the guide when leaving the board.
- [x] Keep Magic Paths visible behind its guide, constrain guide height on small screens, and support Escape. Avoid opening the introductory path guide over the product tour.
- [x] Scope guide arrow keys and character wizard Enter handling to their own controls; preserve previously hidden elements when leaving character creation.
- [x] Bound the product tour to the viewport and prevent overlapping Next/Back navigation.

Validation: client tests (289 passing), production build, and browser inspection of the whiteboard guide with its Combat control highlighted.
