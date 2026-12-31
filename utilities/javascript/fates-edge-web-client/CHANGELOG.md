# Changelog

All notable changes to the Fate's Edge Web Client are logged here. This file starts at 4.2 — earlier versions (up through 4.1.2a) predate this convention and aren't reconstructed retroactively.

## 2026-12-30 — A better way in

- **The first visit** asks what brings you here: playing, running the game, or on your own. Each answer gets three ways to start and a few things to read. It replaces the old welcome card, and it opens on a phone too, where a first visit used to land on an empty Player view.
- **The landing page** offers the same three starting points, explains a roll in three steps, and gives the current rule for a Partial at Desperate. Every card in the toolkit opens its screen, now including cards, travel, solo play, the shared table, the tavern games and the books.
- **The tour** follows your answer: players, GMs and solo players see different stops. It no longer covers the X-card, and it points at the bottom bar on a phone.
- All of it is in Spanish as well.

## 2026-12-30 — Kon'reh holds still

- **Fixed:** the game was centered in a window shorter than it is, so its top was cut off where no scrolling could reach, and the board jumped whenever a message changed length. It starts at the top now, the board is sized to your window, and the text above it has a fixed space. Toll & Veil had the same cut-off top.
- **Fixed:** the page froze while the computer or the coach was thinking. They think in the background now, so you can scroll, read the rules or start a new game meanwhile.
- On a wide screen, the coach's advice, Reforge choices and the numbers sit beside the board.

## 2026-12-30 — Printing prints all of it

- **Fixed:** the Print button in the library stopped after one page of Campfire Mode, Essentials and the other printable books. The whole document prints now, without the app's top bar, bottom bar and X-card button over it.

## 2026-12-30 — Foes fight like themselves

- Every SRD foe has its own free **Follow-through** and one **Signature**, once per scene: a Wraith's hand comes up through the floor, a mounted Knight rides you down, wolves cut one of you out.
- The encounter tracker, the bestiary and the creature wizard know a Follow-through is free, and that a Signature costs 3 SB below TL 5.

## 2026-12-29 — The Fourth Chair

- The bookshelf lists *Builds, Archetypes, and Talents* under its new title, *The Fourth Chair*. Links to it still work.

## 2026-12-29 — Every people and region in the character wizard

- The wizard and the editor offer **20 more peoples** from Peoples and Cultures I–IV, grouped by where their rules are: Beastfolk, Dragonfolk and the Others; Ostkin, Ghyll, Kuvani, Ashen, Pereshi, Tideborn, Brasswrought and Trow; and the branches of the Aelinnel, Aelaerem, Aeler and Lethai.
- **Beastfolk and Dragonfolk** choose an Instinct or Echo and The Mark You Carry; the Others choose a Liminal Axis and what binds them. The choices are saved with the character.
- An Affinity or Limit that depends on the scene is a reminder on the roll, not an automatic step.
- **14 more regions**, among them Nihori, Sihai, Ayokha, Midh-Akhaz, the Brass Coast and the Crimson Valley. The editor keeps a blank region instead of turning it into Acasia.
- Both screens read one list, `js/features/characters/peoples.js`.
- **Fixed:** the wizard's dropdowns answered clicks, not changes, so on a phone or by keyboard the notes and path fields didn't follow your choice. The Mixed Heritage fields also showed for everybody.

## 2026-12-28 — Witchcraft: Turn the Thread

- The Witchcraft panel and the SRD pages now include **Turn the Thread**, which comes with Craft of the Hedge. The GM gains 1 additional SB unless the helped roll is a Success.

## 2026-12-28 — Cantor: ticked Songs

- **Repeated Refrain** is now worded as ticks, as in the books: a Song is ticked the first time you sing it in a scene, and singing a ticked Song marks 1 Corruption. The app already counted it this way; the Cantor panel now shows which Songs are ticked.
- The Cantor PDF sheet has a "Sung" column to tick, and its quick rule covers repeats.

## 2026-12-24 — Witchcraft per the unified rules

- **Hedge Gifts** list all seven from the books, adding Knot of Mercy. Knot of Favor gives each ally one +1 die roll of the chosen kind; Salt Line is crossed only if the GM spends 1 SB per creature.
- **Quick Working costs**: a success with SB costs only the complication; a Miss starts a Promise Timer [4] and costs 1 Fatigue or a Condition.
- **Position** choices read "Controlled — even when threatened" and "Desperate — cornered". The form notes that a hampering working in a fight makes the foe's next move cost the GM 2 SB more.

## 2026-12-24 — Psion Arts per the Psionics expansion

- **Every Art's examples now match the book**: DV, Mental Strain and the Art's own SB, shown in the menu (for example "Deep memories: DV 5, Strain 1, +1 SB on Success, +2 SB on Partial/Miss"). Most Arts cost 1 Strain to activate whatever the DV; Clairvoyance and Precognition cost 1/2/3 at DV 3/4/5; protecting an ally with Mind Shield costs double.
- **The Art's SB is added to the roll's** and named on the card. Before, only the dice made SB. Area Mind Shield also marks its 2 Fatigue.
- Telepathy has a separate entry for a repeat surface read of the same target (DV 3, +1 SB on a Miss). Empathic Manipulation's "calm a crowd" was the wrong tier: swaying a crowd is Strong.
- **Psion talents** offered when the data pack has none are the book's eleven, with its costs and effects. The old list had invented effects, wrong costs and Echo Dampener, which has no rules in any book.

## 2026-12-24 — Psion: assault strikes, free trivial work, rests

- **Psion tab opens again.** It called the Psionics skill as a function after a number had taken its name, so the tab failed as it drew.
- **Psychic Assault strikes**, as in the Psionics expansion: base (DV 3, 1 Strain, Harm 1), Spike (DV 4, 2 Strain, Harm 2, needs Mind Spike) and Lance (DV 5, 3 Strain, Harm 3, needs Psychic Lance). All ignore armor; the card says so and that a mindless target takes nothing. A strike you haven't learned is greyed out. The Spike adds 1 SB on a Partial or Miss, the Lance 2.
- **DV 2 costs no Mental Strain**, for every Art. The examples say "no Strain".
- **Short rest and Full rest buttons** on the Strain track: a short rest clears 1 (2 with Psychic Reservoir), a full rest clears all.

## 2026-12-24 — Light and Heavy ranged weapons

- **Three ranged weight classes**, as in the SRD: **Light ranged** (Fast, Harm 1: throwing knives, hand crossbow, sling; Close +0d, Near +1d, no Far), **Medium ranged** (Standard, Harm 2: longbow, crossbow; unchanged, and existing sheets keep it) and **Heavy ranged** (Slow, Harm 3: heavy crossbow, arbalest; Set one turn, shoot the next; Near +1d, Far +3d; 4 XP at creation, like any Heavy weapon).
- Character editor, wizard, the Table's weapon menu, Combat Actions and the encounter tracker all offer them.
- **Aim** is offered only with a Medium ranged weapon. A hand crossbow or thrown knives can go with a shield; a heavy crossbow can't.
- Spanish: the encounter weapon prompt said "armor class"; it now says weapon class.
- SRD pages synced: ranged Harm by weight and examples.

## 2026-12-24 — Aim wording

- **Aim** now says it needs a Standard ranged weapon, as the SRD does. The sheet's Ranged Weapon class already uses the Standard (Medium) bow's range dice, so no sheet loses Aim. It also notes that moving or being disrupted loses the Aim.
- SRD pages synced: the Monk class entry no longer repeats a sentence.

## 2026-12-24 — Shared tables, Strike deeper, Aim and Bloom

- **Shared tables keep the whole party** — Every 5 seconds the connected Table replaced the room's characters with this browser's own, so a GM lost sight of the players' sheets. The Party now shows the room's characters and your own together, and asks the server for them when it opens.
- **Scene End reaches the players** — Ending a scene (Table, GM Tools or Dashboard) now trims Boons to 2 and brings back once-per-scene talents on each player's own sheet. Before, it changed only the GM's copies. Needs the matching socket server.
- **Attributes on shared characters** — A player's character on someone else's Table shows its real Attributes; they were read as the defaults.
- **Strike deeper button** — After a Melee, Ranged or unarmed hit, the Table's Quick Roller, the Dice page (rolling from a sheet) and the Player page offer +1 Harm for 1 Boon, or for 1 Fatigue with Overreach (once per scene). It takes the cost off the sheet, works once per hit, and is not offered if the roll already used a Boon. The GM still applies the Harm.
- **Quick Roller Boons** — Picking a character no longer fills the Boons box with every Boon they hold, which improved Position on each roll without spending any. It starts at 0, with a maximum of 1.
- **Vessk can be talked down** — His entry has the Parley from the GM Guide: Persuasion [4] once his first Resilience is gone, or [8] at any time for a party that brings something he truly wants.
- **SRD sync** — The SRD pages, talent text and flavor lines match the books again, with the 12-die cap, Aim, Strike deeper, the healing limits, the new monk talents and the priced adversary moves.
- **Cantor Bloom reset** — After a Bloom the Corruption timer keeps one mark per Tier above I, but always leaves at least three empty segments (empty at Spirit 3 or less), as the books now say. Marks are applied one at a time, so any left over go on the reset timer. The Bloom card shows the marks that remain instead of always 0.
- **Aim (Ranged, Action)** — Choose a visible target. On your next turn, your first ranged attack against it raises base Harm 2 to 3. Strike Deeper still applies. Aim never stacks and expires on that attack, even on a miss, or at turn end.

## 2026-12-23 — Rules from the Tier II playtest

- **Dice pool:** 12 dice at every Tier (was 8 / 9 / 10); each die past 12 is an automatic success. Talent dice and Assists now share one +3 limit. Weapon range dice stay separate.
- **Story Beats:** the per-scene budget is gone, with its bar and the "Climactic scene" checkbox. The panel still shows how much was spent this scene; at most 4 SB carry over.
- **Criticals and Boons:** the 2×10 text says a damaging hit may ignore armor. The dice help lists **Strike deeper**: 1 Boon after a weapon or unarmed hit for +1 Harm.
- **Cantor:** Songs roll Presence + Performance (was Lore). **Repeated Refrain:** each repeat of a Song in a scene marks 1 Corruption, even on a Miss; the list clears when the GM ends the scene.
- **Adversaries:** TL 1-3 no longer track Fatigue.
- **SRD bestiary:** Bandit, Bandit Leader, Guard, Cultist, Knight, Wraith and the spirits have priced SB moves, and specials that worked by rolling adversary dice are rewritten for player-facing rolls. The Dire Bear gains Shove. **Vessk** is TL 7 with two phases and the Cast Loose [8] timer.
- **Talents:** Backstab adds Tier Harm and ignores all armor. Disciplined Body gives Armor Step 1 against the first hit each exchange. New: Overreach, Hard Hands I-III, Flowing Step, Answering Palm, Sweeping Hand and Iron Shirt.
- Not automated yet: the +1 Harm from Strike deeper, Follow-through and Break are applied by hand. The SRD reader pages still need a sync from the docs repo.

## 2026-12-23 — Unweave

- New SRD talent **Unweave** (6 XP; Spellcraft, Arcana 2) in the talent data: spend your Reaction to counter a spell, Rite or Song as it begins, with +1 die through the opposing element pair (Air/Fortune against Earth/Fate, Water/Obishaal against Fire/Life).
- SRD reader pages synced: Talents, Tags (the element pairs now oppose in twos) and the complete SRD.

## 2026-12-23 — Cantrips, spell Harm and Rite tiers

- The **TAGS calculator** follows the rules' balance pass:
  - One element alone, or `[HEAL]`, is a **cantrip**: DV 2, one action. The result shows the action count (2 for Weave + Cast, 1 for a cantrip).
  - **Harm** is shown: 1 from a physical element, +1 per `[STRIKE]`. A metaphysical element deals only its `[STRIKE]`s, and the result notes that this Harm ignores mundane armor.
  - Effect tags can be added more than once (up to three copies) to stack, as in `[FATE][STRIKE][STRIKE]`. Clicking a tag removes one copy.
  - A caster with **Battlemage** sees a `[STRIKE]`-only spell as one action.
  - A caster whose armor Step is higher than their Body sees a warning that the roll is one Position step worse.
  - Templates: **Spark** is now the `[FIRE]` cantrip; **Firebolt** (`[FIRE][STRIKE]`, Harm 2) is new.
- **Rites:** Standard Rites need Tier II, as High Rites need Tier III. The Learn button locks and explains which Tier is needed.
- **Data:** the new Battlemage talent ships with the SRD talents; the SRD pages carry the new rules text.

## 2026-12-23 — Learning a Rite follows the path

- The **Learn** button on an unlearned Rite now prices it by path and tier. It no longer uses an XP figure from the patron data, which no longer carries one.
  - **Runekeeper:** the first two Low Rites are free. More cost 2 / 4 / 6 XP (Low / Standard / High).
  - **Invoker:** each Symbol's first Low Rite is free. Other Rites show **Study (time, DV)** and cost no XP.
- **Study** confirms the Downtime time, then rolls Wits + Lore against DV 2 / 3 / 4:
  - Success: the Rite is learned.
  - Partial: it is learned, and 1 Obligation is marked to that Patron, with the usual overflow check.
  - Miss: the bonus die is stored in `char.riteStudyBonus`, and the next study of that Rite rolls one more die.
  - Study needs the Patron's Symbol, and not a Compromised one.
- The Rite list and the Patrons view no longer show a per-Rite XP figure. The creation wizard's Runekeeper and Invoker notes say what each path starts with.
- The rules are pure functions in `rite-rules.js`: `runekeeperRiteXp`, `runekeeperWritingTime`, `invokerStudy`, `isFreeLowRite` and `studyResult`. Strings are in en, en-GB, en-US and es.
- New tests in `tests/unit/rite-learning.test.js`. All 764 tests pass.

## 2026-12-23 — Followers record their passive skill, Loyalty, Fitness and keeper

- A Follower row in the character editor and the creation wizard now records:
  - its **thematic skill** for the passive die;
  - a **second skill** for Cross-Trained (Cap 2+);
  - **Loyalty** (Faithful, Strained, Broken, or Devoted through Loyalty Bond) and **Fitness** (Ready, Hurt, Down);
  - a **specialty** (Cap 3+);
  - **Guardian** training with its **Armor Step** (Cap 2+);
  - **who keeps it**: you, delegated to another Follower, or held by a Player Trust;
  - **notes**.

  The details sit in a fold-out under each row. Its summary says whether the passive die is active. The row warns when an entry breaks a Cap requirement.
- **Tier + 1 limit.** The editor and wizard show how many Followers the PC keeps against Tier + 1 (two at Tier I, six at Tier V). Delegated and Trust Followers don't count. The dashboard's Needs attention panel flags a PC over the limit. The `TIERS` table's `maxFollowers` now reads 2, 3, 4, 5, 6.
- Fields the editor doesn't show survive a save. Before, the editor lost them, because the row's `_original` was never set.
- The rules are pure functions in `creation-rules.js` (`normalizeFollower`, `followerLimit`, `followerLimitCheck`, `followerPassiveActive`, `followerIssues`). The row markup lives in `follower-row.js`. Strings are in en, en-GB, en-US and es.
- New tests in `tests/unit/follower-fields.test.js`. All 755 tests pass.
- SRD pages synced from Docs: the Tier + 1 Follower limit.

## 2026-12-18 — Solo Play on the Docs shelf

- The new expansion Solo Play (playing alone or without a GM) has a shelf description in `js/tools/doc-descriptions.js`. Its page arrives with the full Docs library.

## 2026-12-18 — Quick Generate fixed

- Fixed: GM Tools' ⚡ Quick Generate showed "Motivation: undefined / Complication: undefined" for NPCs, and Location and Rumor failed with "Error generating …". It read the region's cards as a list, but Decks stores them by suit and rank. A shared lookup (`cardEntryFromRegion`) now reads them the Decks way, strips markup, and falls back for a Joker or a blank rank.
- Locations take their name from the card's title (e.g. "The Pale Causeway").
- The NPC, Location and Rumor cards escape their text; a failed generator logs its error to the console.
- New unit test (`tests/unit/gm-tools-quick-generate.test.js`) runs a raw region through the Decks transform and reads it back. All 697 tests pass.

## 2026-12-18 — A description for every document in the library

- Every document on the Docs shelf now has a one-line description: the core books, the three setting books, all 53 novels and novellas, the anthologies, resources, quickstarts and other games, and the Spanish, German and French translations (described in their own language). The full Docs library had 122 documents without one.
- Novel descriptions follow the Longform Reader's Guide and name each book's series and place in it.
- Descriptions live in `js/tools/doc-descriptions.js`; `generate-manifests.js` merges them under `DOC_METADATA`, whose curated titles and descriptions still win.
- New content test (`tests/content/doc-descriptions.test.js`): when the full library is present, as in the Docs site build, every manifest entry must have a description.

## 2026-12-18 — Encounter builder, NPC wizard, one shared bestiary

- New: **Build an encounter**, a tab in Encounters. Pick adversaries from the bestiary with search, TL, category and source filters, set how many of each, and read what the roster puts on the table: top TL and its role, total Resilience across phases, puzzles, the hardest hit, and the SRD's notes on boss tempo and Signature moves. It reports rather than scores, since the SRD rates adversaries, not encounters. Save the roster as a new draft encounter or add it to an existing draft. Duplicates are numbered (Bandit 1, Bandit 2) and each carries its whole stat block into the tracker. The roster survives switching tabs for the browser session.
- New: **NPC wizard**, following the SRD's Building Custom NPCs in five steps: concept, Threat Level (with the band's attributes, Harm, pools and Resilience shown), numbers, special abilities and SB moves, then a stat-block review. The rules are checked as you go: a Resolution for every puzzle and every TL 10, one Signature move and only at TL 5+, Armor Steps 4–5 flagged as Tier III/Guide+. Off-band Harm and move counts warn without blocking. Saved creatures go to the shared bestiary and can also go straight into a draft encounter. Open it from the builder or the Bestiary tab; edit your own creatures, or copy any other one to edit.
- New: the Deck of Consequences offers **Make an NPC from the … of Hearts** for every Heart in a reading, including the Crown Spread screen. The wizard opens filled from the region's card: name, description, flavor as lore, what they want and carry, debt, price, the card's tags, its GM note as the secret, and a starting TL from the card's rank (Two → TL 1 up to Ace → TL 7). All of it stays editable.
- New: **one shared bestiary** (`encounters/bestiary-registry.js`) for Encounters, the encounter editor, the tracker, adventures and the Summoner. It merges the published library, every loaded adventure's bestiary, installed packs (new `data.bestiary` in `pack.json`) and the GM's own creatures (`state.bestiary`, saved with the campaign). Each entry shows where it came from. Same name in two sources: the GM's version wins, then adventure, pack, published, SRD.
- New: the **SRD bestiary**: the SRD's NPC templates (Bandit, Guard, Cultist, Knight, Bandit Leader, Lesser Spirit, both Greater Spirits, Wraith, Wolf, Dire Bear) and Vessk the Drowned Captain, with the Wolf's and Dire Bear's moves the SRD now prints. It stands in only while no published library, adventure or pack has added a creature. It replaces three invented fallback creatures that had no source in the rules.
- Fixed: Resilience by Threat Level now follows the SRD: 3 at TL 1–3 and 8 from TL 4 (it gave a TL 4 adversary 3). The NPC wizard shows a band's pool as TL + 1. Tracker, creature dialog, wizard and the quick-add prompt agree.
- The SRD pages under `data/docs/srd` are synced: rebuilt NPC Quick Reference Table, Wolf and Dire Bear templates, and no source notes in the rule text.
- The Summoner's roster now comes from the shared bestiary, so a GM-built spirit or a pack's spirits can be called and bound. Its built-in spirits remain the last fallback.
- The creature dialog shows dice, specials, gear, Leash, tempo, wants/carries/debt, the source, and (to the GM only) the secret.
- Validation: all 694 tests pass, including new tests for the Resilience bands and pools, the beasts' moves, source merging and the SRD fallback, every SRD template against the rules, the wizard's rules and record round-trip, Hearts prefill from full and legacy decks, and builder numbering and reading. Driven in a browser at desktop and phone width: builder → wizard → saved encounter, and a Crown Spread → prefilled wizard → saved NPC.

## 2026-12-03 — VTT: chat commands in both modes, one roll record, GM timer controls

- Fixed: connected to a server, the VTT's chat commands were missing. Its copy of the command handler had lost everything but `/roll`, so `/help`, `/timer`, `/ooc`, `/status` and `/clear` all answered "Unknown command". Local and connected mode now share one set of commands:
  - `/roll attr skill dv [position] [boons] [note]` (also `/r`). The Position can be typed in full or short (`dom`, `con`, `des`), Boons are optional, and anything after them is the note.
  - `/me` for what your character does, shown as an action line.
  - `/w name message` to whisper to a character by the start of their name, or `/w gm …`.
  - `/timer name [segments] [kind]` and `/tick name [clean|partial|sb|back|+N]` (GM only when connected). The timer is matched by any part of its name.
  - `/ooc`, `/status`, `/clear` and `/help`. When connected, `/help` shows on your own screen in place of being posted to the room.
- Fixed: when connected, the server replays recent chat to anyone joining the room. Replayed roll messages were processed as new rolls, so every reload or rejoin banked their Story Beats for the GM again and could tick timers again. They're skipped now.
- Rolls made in the VTT (the quick roller and `/roll`) are now recorded in the dice history, so they show on the Dice page and the dashboard and count for GM Tools' "three or more 1s" draw cue. The record's id goes with the chat message, so the GM's Story Beat bank counts each roll once.
- Scene timers on the table: pip bars, the kind's icon, "When it fills" and a warning past three running. The GM gets +2, +1 and −1 buttons (Clean Success, Partial or a Story Beat, wind back). Connected, the GM's ticks and new timers reach every player. Campaign clocks and shelved timers stay off the table.
- The VTT's timer form asks for a kind and what happens when it fills, and caps segments at 24, the same as the Timers page (it allowed 60, which was then cut to 24 without a word).
- Fixed: connected, every player saw "Scene End". Pressing it trimmed everyone's Boons and sent that to the room, without resetting once-per-scene talents or carrying Story Beats over. Scene End and Add Timer are now GM-only and appear or disappear as the role changes. Both modes end the scene the GM Tools way: Boons to 2, once-per-scene talents back, and at most 4 Story Beats carried over. The room gets a chat line saying so.
- Whispers show the recipient's name in place of their character id. Message ids are escaped where they go into the page.
- Validation: all 655 tests pass, including new tests for every chat command, Position shorthand, timer and whisper lookup, GM-only commands, the roll line and its history id, and the table's timer panel.

## 2026-12-02 — Ampersands show as "&" again

- Fixed: some English labels showed "&amp;" in place of "&", for example "Toll &amp; Veil · rules &amp; reference" in Games. Nine catalogue strings had the HTML entity, and translations are applied as plain text, so the entity was shown literally. Also fixed in Crafting, Decks and Wiki. A new test keeps HTML entities out of every catalogue.

## 2026-12-02 — Kanban: column titles escaped

- Fixed: GM Tools' Kanban view inserted column titles from saved, synced data as raw HTML. They are escaped now. Columns whose keys aren't plain identifiers are skipped, because those keys go into the move and remove buttons' handlers. The Kanban page escapes its column titles too.

## 2026-12-02 — GM Tools: the Deck of Consequences by the book

- The Consequences tab now follows the SRD (§19). You draw as many cards as the Story Beats spent, from 1 to 3. With "Take the SB from the bank" ticked, a draw spends them from the Story Beat bank and counts against the scene's budget. The result shows the highest card's severity (Ace: a scene-altering twist; King to Jack: a major complication; 10–8 moderate; 7–5 minor; 4–2 an omen; red and black Jokers) above the region's reading.
- "Time to draw?" shows the SRD's triggers as they happen: the last roll had three or more 1s, the GM just spent 2+ Story Beats at once, or a clock filled. Each has a "Draw" button with the right number of cards and a "Not now" button, and once handled it doesn't ask again.
- The deck is the session's fate budget. The tab shows how many cards are left, and Shuffle asks before throwing away a part-used deck. New Session reshuffles it, as the SRD says.
- Crown Spread (§20) can turn its cards into campaign clocks: a Foreshadow Timer [4] for each card, named after its position (Root, Crest, Crown, Left Hand, Twist), plus the Campaign Timer [8] for the Crown confrontation, made only once. "🔮 Omen for later" draws one card and notes it in the Campaign notes, the SRD's end-of-session foreshadowing.
- The Quick Reference now covers the deck, with suit themes (low and high), ranks and when to draw. It used to repeat the Story Beat menu, which is on the Scene tab. Draws and spreads go in the session log.
- Fixed: drawn text, card names and region names were inserted as raw HTML. They are escaped now, keeping only the region files' own plain emphasis.
- Validation: all 639 tests pass, including new tests for draw counts, severity, the draw cues and dismissing them, Crown Spread clocks and the text escaping.

## 2026-12-02 — GM Tools: campaign clocks everyone can see

- Campaign timers are now ordinary timers marked "campaign". GM Tools used to keep them in a list of its own that the Timers page, the dashboard and the Scene tab never saw. Existing ones move over on first load, and a peer on an older build can't sync them back in twice. The Timers page shows them under "Campaign", the editor has a "Runs for: this scene / the campaign" choice, and the dashboard lists them under its clocks. They don't count towards the SRD's three clocks in play, which is about the scene.
- Threats and opportunities can carry a clock. "⏱ Make it a clock" turns a threat into a Threat timer (4 segments for a high threat, 6 for medium, 8 for low, with its description as what happens when it fills) and an opportunity into a 6-segment Progress timer. The clock shows on the card with −1 and +1. When it fills, the GM gets a toast and the session log gets a line. Removing a threat removes its clock.
- Campaign clocks without a threat or opportunity are added from a form in place of three pop-ups (name, 4–12 segments, Threat, Progress or Clock), and tick both ways.
- Fixed: session log entries were inserted as raw HTML, so a chat message or roll label with markup in it ran on the GM's page. They are escaped now. The Campaign tab's buttons use one delegated handler in place of index-based `onclick`s, which could hit the wrong row after a sync reordered the list.
- Validation: all 633 tests pass, including new tests for the migration, the clock scopes, threat and opportunity clocks and their order.

## 2026-12-02 — GM Tools: a Story Beat bank you can spend, and a Scene tab that follows the rules

- 🎲 Story Beats panel at the top of the Scene tab. GM Tools has always added the 1s from players' rolls to the GM's bank, but nothing showed the bank or let the GM spend it. Now it shows the bank, ±1 buttons, and this scene's spending against the SRD budget (4 + the highest character Tier, at most 12, or 16 with "Climactic scene" ticked). The SRD spend menu is laid out by cost (1 minor pressure, 2 moderate setback, 3 serious trouble, 4+ scene-shaping turn), each with options from the selected region's own table (for Acasia, "Exposure: tithe-collectors or petty lords take notice"). A spend comes out of the bank, counts against the scene budget and goes in the session log; GM Tools refuses spends the bank or budget can't cover.
- "End the scene" (in place of "Trim Boons"), here and on the dashboard: Boons drop to 2, once-per-scene talents come back, and at most 4 unspent Story Beats carry into the next scene, as the SRD allows.
- Clocks in play follow the Timers rules: shelved and full clocks are left out, each shows its kind, and the GM can tick +2, +1, −1, "+1 SB" (spends a Story Beat to tick it) or shelve it, with a warning past three in play. Encounters show their real titles (they were blank), a threat summary and Run or Resume, and leave out archived and resolved ones. The party row adds Harm, Fatigue out of maximum, Boons over 2 and Obligation against capacity.
- Scene tags no longer add up made-up Position and DV modifiers (Light +1 Position, Wind +1, Fire −1 …). They are reminders, with the SRD's rule beside them: a circumstance raises the DV or worsens Position, whichever the fiction points at, never both. Tags are escaped when shown, and the remove control is a real button.
- Quick Generate draws NPC names from the selected region's own name lists (every region file has them); before, only Acasia, Ecktoria and Vhasia had names and every other region got Acasian ones. A stray "Jackson" among the Ecktorian names is gone.
- Validation: all 629 tests pass, including new tests for the scene budget, spending limits, carry-over, the region spend tables and region names.

## 2026-12-02 — Spellcraft: paths need their talents, and a path wizard

- A magic path now needs what the books say opens it, and choosing a path no longer hands out its talents for free. Free casting needs Spellcraft (6 XP); Runekeeper needs a Patron, Familiar (2 XP) and Codex (4 XP); Invoker needs a Patron's Symbol (4 XP each, a Minor Asset); Cantor needs Cantor's Path (8 XP) and Presence 2, Performance 2, Lore 1; Witchcraft needs Craft of the Hedge (4 XP) and Lore or Insight 1; Summoner needs Pact-Whisperer and Lesser Pactwright (2 XP each); Psion needs the Psionics skill at 1 (2 XP); Monk needs a Monk talent, usually Disciplined Body (3 XP, Body 2 and Melee 1).
- Free casting is locked without Spellcraft: Test Cast, casting from the grimoire and the spell cards' cast buttons all check the talent rather than the path. The calculator still works out DVs and odds for planning. Witchcraft opens with Craft of the Hedge, not the Witch path alone, and psionic Arts open with the Psionics skill.
- 🧭 Path wizard in Spellcraft. Step one shows every path with what it requires and whether this character is ready ("Ready", "Needs 6 XP", "Needs a Patron"). Step two lists what is already on the sheet and what XP will buy, with the cost of each item (talents, Attribute and Skill steps, Symbols); asks for the Patron or Symbol where one is needed; refuses to raise a Skill above its Attribute; and shows the spend against unspent XP, warning when it goes over. Choosing a path from the cards, the dropdown or the tour sets it straight away if the character is ready, and opens the wizard on that path if not. Characters already on a path without its requirements get a banner with a "Fix it" button.
- Character wizard: the path picker shows a live checklist of the path's requirements. The path's talents are added to the sheet with their real XP (the old flat fees were wrong for Invoker, Psion and Monk), Symbols cost 4 XP each instead of nothing, and you cannot leave the step while a required rating, Patron or Symbol is missing. Fixed a stray line of code that showed on screen above the Invoker Symbols section.
- Character editor: switching path buys the path's talents (shown in the XP budget). If the sheet is missing a rating, Patron or Symbol for the new path, the path is left unchanged and the reason is shown; the rest of the sheet still saves. The Psionics skill now counts towards XP spent.
- Clean-up: characters made before this change had their path's talents marked as learned just for choosing the path, without the talent on the sheet or its XP. On first load those free grants are removed, once per character; talents that are actually on the sheet are kept. Affected characters see Spellcraft's banner and can buy what they need through the path wizard.
- Removed two talents that exist in no book, "Psionic Training" and "Craft of the Psion" (psions use the Psionics skill), and "Monastic Training" (monks take Monk talents).
- Validation: all 622 tests pass, including new tests for every path's requirements, the starter characters, XP costs, skill caps and the free-casting lock.

## 2026-12-02 — Landing page: try a roll, and tonight's table

- "Try a roll" in the Core Mechanics section: choose how many dice (1–10), a DV (2–5) and a Position, and see the exact chance of a Clean Success, Success with Story Beats, Partial and Miss as a bar, worked out the same way as the Dice page. Roll and the dice appear (10s, successes and 1s marked), with the successes against the DV, the Story Beats, any Boons gained and whether Position re-rolled a die. The matching row of the Outcome Matrix below lights up. The shown odds were checked against 20,000 rolls of the real dice engine.
- "Tonight's table" in the hero, for anyone with a game going: a fight in progress and its round, up to three clocks in play, and how many things need attention. It has "Resume the fight" and "Open the dashboard" buttons, uses the same summary as the dashboard's "Needs attention" panel, and does not appear for newcomers.
- Validation: all 610 tests pass, including new tests for the roll setup, odds, result text and the table strip.

## 2026-12-02 — Dashboard: what needs attention now

- A "Needs attention" panel leads the dashboard: characters taken out or badly hurt, out of Fatigue, holding more Boons than the scene end allows, or over their Obligation capacity (Spirit + Presence), clocks one segment from full, more than three clocks in play, and fights under way. Each item has a "Go →" button to the sheet, the Timers page or the running tracker.
- The dashboard's buttons now work on first load. "End the scene" (trim Boons to 2, refresh once-per-scene talents), "New session", timer ticks and the encounter tracker used to call functions that only existed after GM Tools had been opened, so they did nothing until then. All buttons are now handled by the dashboard itself, and ids are no longer pasted into inline handlers.
- Clocks in play follow the Timers rules. Shelved and full clocks are left out and counted underneath; each clock shows its kind; the GM ticks +2 (Clean Success), +1 (Partial or a Story Beat spend) or −1, or shelves it; and a warning appears past three in play. Players see the clocks without the controls.
- Encounters in play show the encounter's actual title (they were blank), leave out archived and resolved encounters, put running fights first with their round, summarise the threat (adversaries, top TL, Resilience, Harm), and offer Run or Resume.
- The patrons panel now shows who owes what: each character's Obligation by patron against their capacity. It used to show the first four entries of the patron catalogue. The followers panel includes each character's own Followers.
- Fixed: the Rolls and chat counts read stores that are no longer written, so they always showed 0. "New session" in the dashboard, GM Tools and Settings archived the same empty stores, so GM Tools always reported "No data to archive", and the Settings version could fail outright. All three now archive and clear the real roll and chat history.
- Validation: all 603 tests pass, including new tests for the attention list, clocks, encounters, Obligation and followers.

## 2026-12-02 — Voice table and positional voice audio

- 🪑 Voice table, in the VTT next to the voice controls: everyone in voice sits around a round table, with a ring on you and a glow on whoever is speaking. The GM drags people to seats (twelve places around the table; arrow keys move a focused seat) or presses "Space evenly"; the seating is shared with everyone and given to people who join later. Players see the table read-only. Until the GM arranges it, every client seats people the same way (evenly, in a fixed order), and newcomers take the widest gap.
- Positional audio: each voice now plays through Web Audio, placed by where its owner sits relative to you — the person to your right is heard on your right, the one across the table in front of you. Each listener can turn it off ("🎧 Positional audio", remembered on the device); headphones work best. Per-person volume and "mute for me" act on the same audio path. Browsers without a 3-D panner fall back to left/right panning, and without Web Audio to plain playback.
- Socket server: a new `voice-table` relay on both transports, limited to GM-side roles like the other story-authority events; a test checks players are refused.
- Validation: web client 597 tests, socket server 272 tests, all passing.

## 2026-12-02 — Landing page: real characters, front and centre

- A character section now sits right under the hero. Returning players see their own party as cards — portrait or monogram, heritage, region and Tier, their concept, attribute pips, their strongest roll ("5 dice · Body + Melee"), top skills, talents and Followers, and Harm / Fatigue / Boons meters — with buttons to open the sheet, roll for them on the Dice page, or take them to the table. Newcomers meet the three starters as the same cards, with "Play as …" (adds them to the roster, opens their sheet and selects them for the table) and the Lantern at Dusk quick start.
- The starter characters are rebuilt to the Player's Guide. Each now spends exactly 36 XP (32 plus their starting Bond and Complication, which used to go uncounted), rolls five dice at what they do best, keeps every Skill at or below its Attribute (Kessa's Insight and Lore used to exceed her Wits), takes their kit free (Bram was being charged the old weapon and armour prices), and has current heritage notes. Kessa's Hedge Gifts are now two of the book's six, and Kessa and Sila each have a Cap 1 Follower.
- The hero leads with the adventure, then "Meet the characters" and "Make someone"; the reading links step back. Rules text on the page is corrected: twelve skills (not sixteen), never above their Attribute; two Bonds or Complications in total; Boons improve Position rather than re-roll; the encounter tracker follows the spotlight instead of initiative.
- Validation: all 592 tests pass, including checks that every starter's XP, skill caps and five-dice specialty match the Guide.

## 2026-12-02 — Translations: today's features in Spanish and regional English

- Every toast, prompt and confirm in the app now goes through the translation system (the report shows no raw messages left), and the Timers page, table-audio mixer, voice roster, sidebar combat card, combat action menu (SRD actions, range bands and their effects), Dice page preview, odds and result card, and the encounter tracker's banner, notes and timers are drawn from the catalogue too. Rule-table text (timer kinds, outcome meanings, TL roles, Harm levels, armour steps) is translated where it is shown, so the rule modules themselves are unchanged.
- Spanish is complete again (3,238 keys), using the SRD glossary's fixed terms: DJ, SB, DV, Grado, Nivel de Amenaza (TL), Resiliencia, Reacción, and the range bands Contacto / Cerca / Asta / Lejos / Ausente. The US and UK English catalogues are complete, with UK spellings (armour, defence, catalogue, colour).
- Prompts that read a typed answer accept the Spanish word as well: amenaza / progreso / contienda / reloj for a timer's kind, ninguna / ligera / media / pesada / mítica for armour, and paso for the story stakes (favor and rumor are the same in both).
- Messages that glued an English plural ending onto a number ("point{{s}}", "combatant{{s}}", "{{n}}d") are reworded so they can be translated.
- Validation: all 587 tests pass; Spanish, US and UK English at 100%.

## 2026-12-02 — Session recording SRT: complete and well-formed

- The event subtitle track (.srt) bundled with a session recording now carries the session: chat and every roll posted to the VTT (other players' included), timer ticks, the encounter tracker's log (hits, rounds, turns, Reactions), music the GM plays or stops, and Dice-page rolls — alongside the deck, travel and whiteboard events it already had. Whispers are left out, since a recording is shared later; deck cards aren't written twice.
- "Recording stopped" was never written: the recorder marked itself stopped before logging it. Fixed.
- Well-formed cues: no zero-length cues when two events land in the same moment (many editors reject those), a blank line inside an event can no longer end its cue early and corrupt the rest of the file, longer lines (speech, crown spreads) stay up long enough to read (2–7 s), HTML is reduced to text, and timestamps are right past 24 hours. The file downloads as a proper SubRip type.
- Downloads are more reliable: the link is attached before it's clicked and the file URL isn't revoked mid-download (Firefox could drop the file).
- Validation: all 588 tests pass, plus an end-to-end recording run that checks the downloaded SRT.

## 2026-12-02 — GM mixer: table audio for everyone

- The soundboard used to play only on the GM's own computer: clicking a track in GM Tools never reached the players (only the AI GM bot's mood cues did). Music, stops and sound effects the GM plays now go to the whole table, from GM Tools or the new mixer.
- 🎚️ Table audio panel in the VTT. The GM gets what's playing with a fading Stop, a crossfade length (cut, 2, 5 or 10 seconds), Master / Music / Effects faders that set the table's mix, and the library's music and effects as buttons. Players see what's playing (with its credit) and their own volume and mute, which only change what they hear and are remembered on their device.
- Someone who joins mid-scene is brought up to date: the GM's client sends them the current mix and music.
- Uses the server's existing GM-gated soundboard relay — no server change. The AI GM bot's mood cues keep working, and a repeated cue for the same URL reuses its library track instead of adding a copy each time.
- Fixed: a sound's attribution link was written into the page unescaped; it is now escaped and must be an http(s) link.
- Validation: all 581 tests pass.

## 2026-12-02 — VTT voice chat connects the whole table

- Voice now connects everyone automatically. Turning voice on announces you; everyone already in voice answers, so a late joiner learns who is there, and one side of each pair (chosen by a fixed rule, so both never call at once) places the call. It used to stop at "📡 Idle" until someone pressed Call for each person. "📞 Retry" remains for a link that failed.
- At tables of three or more, voice signals meant for one person were answered by everyone: offers, answers and ICE candidates are broadcast to the room, and nothing checked who they were addressed to. Each client now acts only on its own.
- Connections are sturdier: ICE candidates that arrive before the offer/answer are held instead of dropped, crossed offers resolve cleanly, a momentary network blip no longer tears the link down (it shows "↻ Reconnecting…"), and a failed link is rebuilt automatically. A fully connected ("completed") link no longer shows as Idle.
- Per-person volume and "mute for me only", remembered by name between sessions. Each person gets exactly one audio element (re-negotiation used to add another, playing them twice), and leaving removes it. If the browser blocks playback, you're told to click once to hear the table.
- Push to talk: your mic is live only while you hold V (never while typing in a field). The Mute button shows "🤫 Hold V" / "🎙️ Talking".
- Fixed: the Mute button added when voice starts toggled twice per click (once from its own listener and once from the panel's), so it seemed not to work.
- Validation: all 576 tests pass.

## 2026-12-02 — One place for every clock; whiteboard tidy

- The encounter tracker no longer has its own built-in timer. Its Timers panel shows the encounter's timers from the Timers page — tick them +2 / +1 / −1 on outcomes, add one with "+ Timer", or "Open Timers" to shelve, edit or reset. The same timers appear on the encounter's scene page and the VTT. A session saved with the old built-in timer turns it into a Threat timer linked to the encounter the first time it opens (once; reopening doesn't duplicate it), and saved sessions keep resuming as before. The "R to reset the timer" shortcut is gone.
- Whiteboard: the last switches for the old Kon'reh practice board are removed; the Kon'reh button and API open the real game. The unused timer widget, the old "TL + 2" harm helper and the dead practice-board drag code are gone too.
- Validation: all 567 tests pass.

## 2026-12-02 — Timers: kinds, outcome ticks, and a home under Encounters

- Timers follow the SRD's kinds: Progress (fill it to succeed), Threat (when it fills, the danger arrives), Contest (two timers race; set "Contest against" to pair them) and a plain Clock. Each records what happens when it fills, and says so when it does.
- Tick by outcome: +2 for a Clean Success, +1 for a Partial or a Story Beat spend, −1 to take one back. Anyone at the table can tick; resetting, editing, shelving and deleting are the GM's (reset used to be open to everyone).
- Timer load: the GM can shelve timers that aren't in play — they stop advancing and leave the VTT's timer panel — and the page warns when more than three are running, as the SRD recommends.
- Timers sit under Encounters in the menu, as their own entry so they stay open to players while encounter preparation is the GM's. A timer can belong to an encounter: the scene page lists its timers, and "+ Timer for this scene" opens the timer editor already linked to it.
- The editor offers the usual sizes (4–12) and the SRD's guidance (Progress and Threat 4–8, rituals 6–12, persuasion by resolve 4 / 6 / 8). Older timers carry over as active Clocks.
- Validation: all 566 tests pass.

## 2026-12-02 — Whiteboard: tracker link restored, range bands, honest Kon'reh

- Two buttons had been silently broken since the whiteboard was split into modules: "Import Tracker" and the token-to-tracker range sync were left as empty stubs. Both are restored. Importing places the running encounter's PCs and adversaries on opposite sides of the map, and moving a linked token sets its range band to every opposing combatant in the GM's tracker.
- Distances read as SRD range bands — Close, Near, Reach, Far, Absent — instead of "5 ft" per cell. The ruler shows the band; a "📏 Bands" control sets how many cells each band covers on this map (default 1 / 2 / 3 / 12). Diagonal steps count as one cell. Column labels continue past Z (AA, AB…).
- Borrowed tactics are replaced by the SRD's: no more "flanked" or "zone of control" alerts. Leaving an enemy's Close range warns that it provokes an opportunity attack unless the token took Disengage, and a "◌ Close range" toggle shows each token's Close range on the map.
- Tokens linked to the tracker show its live state: adversary Resilience (or 🧩 for a puzzle), PC Harm, a gold ring for a PC who hasn't acted this round, and a faded ✕ once defeated.
- Kon'reh no longer wipes the map: the button used to switch into a two-piece mock board that deleted every token, then open the real game anyway. It now just opens the game. The unused "Body for movement" token prompt is gone, and onboarding describes the bands.
- Validation: all 560 tests pass.

## 2026-12-02 — Character wizard, editor and roller follow the Player's Guide

- Heritage now matters at the table: the character roller applies each people's Affinity (+1 Position on its Attribute or Skill) and Limit (−1 Position on its Attribute), cancelling when both apply and never turning into dice. Humans take the Affinity on any untrained Skill. Mixed heritage records the parent Affinity and Limit it chose, in both the wizard and the editor.
- Three heritages in the wizard were wrong and are corrected: Lethai-thora is Wits or Lore, Ykrul is Body or Endurance, Narethi is Spirit or Arcana. The identity step explains Affinity and Limit instead of "attribute adjustments".
- Starting hooks: up to two Bonds and/or Complications in total, in any mix, give +2 XP each (the wizard counted two of each). Bonds are described as with any animate character; a Complication tells you the GM banks +1 SB at the start of every scene until it's resolved, and the sheet shows that count.
- A Skill can't be rated above its Attribute: the wizard won't move on, and the editor won't save, until it's fixed.
- A shield needs a Light or Medium weapon, and Small Folk can't take Heavy Armor; both are checked.
- Followers: the wizard and editor can add them at Cap² XP (Cap 1 = 1, Cap 2 = 4, Cap 3 = 9), counted in the XP budget and shown on the sheet. The wizard's budget now updates live for assets, equipment and Followers.
- The sheet shows the real Boon cap for the character's Tier (it said /5 for everyone), a heritage chip with Affinity and Limit, and Followers. A Psion's Mental Strain track has its minimum of 2. The wizard summary counts skills out of 12, not 16.
- Validation: all 555 tests pass.

## 2026-12-02 — Starting gear costs follow the Player's Guide

- The character wizard charged XP for every armor, weapon and shield (Light armor 4, Medium 8, Heavy 12; shields 4 / 8 / 12; Medium and Heavy weapons 8 / 12). It now follows the Player's Guide's Starting Gear Options: Light and Medium weapons and armor are free, a Heavy weapon or Heavy armor is 4 XP, and any shield is 2 XP. The Ranged weapon is now offered at creation (free), and the starting-gear note says what costs XP and that later gear costs none.
- The character editor (used after creation) no longer labels gear with XP prices, and its armor describes the SRD Step conversion and the actual penalties (−1d / −2d to Athletics and Stealth).
- Validation: all 548 tests pass.

## 2026-12-02 — Dice roller: true pool preview, exact odds, roll for a character

- The pool preview was wrong: it added Boons as dice and capped at 12, while the dice engine (correctly) spends each Boon on one step of Position, turns only steps past Dominant into dice, and caps the pool at 10 with extra dice as automatic successes. The preview now uses the engine's own rules: "5 dice · Controlled → Dominant · DV 3", with automatic successes and the Tier cap when they apply.
- Exact odds under the controls: success (and clean success), Partial, Miss, and the chance of at least one 1, including Dominant's and Desperate's one-die re-roll. A test checks them against the engine over 20,000 simulated rolls.
- Roll for a character (optional): pick from the roster, then an Attribute and Skill by name to fill the pool. Their Tier's pool cap applies (8 at Tier I, 9 at Tier II), and Boons can be spent from and gained on their sheet (+1 on a Partial, +2 on a Miss, up to their Boon cap). Fatigue, Harm, talents and gear stay with the character-sheet roller.
- Wider controls: Attribute 1–6, Skill 0–6, DV 1–8 with the ladder named (6–8 marked Tier IV+), Boons 0–7.
- The result shows each die as a chip (10s, successes and 1s coloured; the re-rolled die marked), what the outcome means, the Position shift from Boons, which die Dominant or Desperate re-rolled, automatic successes, and the Boon ledger. History shows who rolled and what.
- Validation: all 548 tests pass.

## 2026-12-02 — The VTT table plays by the SRD's combat rules

- Weapon range dice counted twice: the Combat Actions panel added the weapon bonus into the Skill box, and the Quick Roller added it again from its Weapon and Range fields. Attacks now set those two fields and leave the bonus to the roller, which applies the one shared table. Passive talents are no longer added as dice to every attack; they're listed to apply when they fit.
- Range bands include Reach. Attack buttons show each band's dice for your weapon, and when it can't reach at all.
- The action menu is the SRD's: Charge, Skirmish, Sidestep Strike, Shove and Grapple fill the roller (Sidestep Strike worsens Position); Observe, Setup, Assist, Defend, Protect, Dash, Disengage and Interact are declared to the table in chat with their cost and effect. The homebrew "Aim" is gone, and the Sidestep Strike call into a tracker function that never existed is replaced.
- Reactions: a new defense row prepares Body + Athletics, Melee or Endurance against DV = the adversary's Harm, filled in from the GM's tracker when the target is in it.
- Common rolls are the twelve skills at their usual attribute, trained ones first, instead of borrowed names like Acrobatics, Medicine and Survival. Picking one clears a stale weapon choice.
- The DV picker runs 1–8 (6–8 for Tier IV and for defending against heavy hitters) instead of stopping at "5+".
- The sidebar combat card is one shared renderer for local and connected tables: round and who has yet to act, Reactions spent, adversary Resilience and Harm (puzzles marked), PC Harm, and range from the selected PC — which now matches the GM's "👤 Name" tracker entries.
- Validation: all 544 tests pass.

## 2026-12-02 — Encounters run on the SRD's adversary rules

- Adversaries have Resilience, not hit points: 3 at TL 1–4, 8 at TL 5–6, 8 per phase at TL 7–9 (two phases at TL 7, three at TL 8–9), taken from each bestiary entry where it has one. Puzzle adversaries — the bestiary's 36 creatures with a Resolution and no Resilience, and TL 10 — can't be hit down; the tracker shows their Resolution and a "Mark resolved" control. This replaces the tracker's old "TL + 2 Harm".
- Hits follow "Resolving an Adversary": Armor Step first (Harm up to the Step is absorbed as Fatigue; above it, Harm minus Step comes off Resilience, with the SRD's minimum 1 Fatigue), a hit that costs Resilience clears old Fatigue, a full Fatigue track takes 1 Resilience, and an exhausted phase starts the next with a fresh pool. A Fatigue button marks Fatigue from Charges, talents and lost advantages. Bestiary Armor, Harm and Fatigue track are used instead of "no armor".
- Player characters take hits by the SRD procedure: armor conversion (Superior and Mythic included), a wound clears Fatigue and raises the Harm level, a full Fatigue track (Body) is +1 Harm, and Harm 3 is incapacitated. A PC added by a roster name takes Body, armor, Harm and Fatigue from the sheet.
- No more players-then-adversaries phases. The spotlight follows the fiction: each PC has a Turn mark and a Reaction mark, "New round" clears them, and the banner explains adversary pressure (a Reaction rolls defense at DV = the adversary's Harm; new attacks and moves cost SB). Timers no longer tick automatically each round — tick them on outcomes and SB spends, as the SRD does.
- Preparation: encounter cards and the scene page show what the encounter puts on the table (adversaries, top TL and role, total Resilience, puzzles, top Harm). The cast list shows each adversary's TL role, Resilience, Harm and armor, its Resolution, and its SB moves.
- Older saved tracker sessions are converted when resumed.
- Validation: all 538 tests pass.

## 2026-12-02 — Spellcraft follows the books

- Free casting (calculator and spellbook): Backlash follows the SRD — one consequence from the Backlash menu on a Partial, two on a Miss, elemental fallout on a success with two or more 1s — colored by the spell's element tags. Corruption is no longer a Backlash result, and the spellbook's old "Harm 2, permanent Scar" Miss is gone. The calculator shows exact Success / Partial / Miss odds for the selected caster and warns when a DV above 5 needs Tier IV.
- Witchcraft follows the merged book. Quick Workings set DV by scope (2 / 3 / 4), roll Wits + Lore, Spirit + Insight or Presence + Sway, and take a chosen witness (+1 Position) and hostile scrutiny (+1 DV). A plain working pays the book's cost column (a Miss starts a Promise Timer [4]). A witch can name one of the Three Prices and Push It; prices are paid on a success or Partial, never on a Miss. Full Rituals take an approach and pay their stated price only on a success or Partial (no automatic Identity Strain); DV 6 needs Tier IV.
- The Three Prices now live on the character's own Shadow / Shame / Identity Strain fields, which the sheet, trackers and PDF already read; older saves are folded in. Shadow is unspent GM SB, Shame is a list of named Conditions, Identity Strain is a 4-segment track with the end-of-scene Spirit + Endurance check. The hedge gift list is the book's six.
- Summoning: Leash = your Spirit + the spirit's TL, set when you bind; binding costs 1 Boon or 1 Fatigue (the off-book Memory option is gone); Boon Finesse clears 1 tick, replacing an offering that halved the Leash; a full Leash means the spirit acts once on its nature and departs. The quick reference matches the SRD.
- Rites: each Rite shows its DV, max(Obligation cost − Spirit, Rite Tier). Obligation capacity is Spirit + Presence against the total across all Patrons; each segment over marks 1 Fatigue, and no new Rite can be invoked until it is reduced.
- Cantor: Sing (resolves next turn) and Push (resolves now, 1 Fatigue + 1 Corruption) both roll Lore + Performance at DV 2 or 3; a Push no longer auto-succeeds or gives the GM an extra SB. A full Corruption Timer blooms at once with the last sung Patron's boon and burden and resets to max(0, Tier − 1). Song odds are exact.
- Psionics: an Art whose Mental Strain cost can't be paid now still happens, with each unpaid point taken as +2 Fatigue or +1 Harm (it used to cancel the Art). Arts can use the alternate attribute at +1 DV, DV 4+ effects mark 1 Fatigue, 2+ Fatigue is –1 die, results use the full outcome matrix with Boons, the Psionics skill is read from the skill list, and Psychic Reservoir / Mind Over Body resize the track.
- Monk breath: Entering gives +1 die to Insight (not Perception, which isn't a skill).
- Validation: all 526 tests pass.

## 2026-12-01 — Readable bestiary in dark mode; better creature browsing

- Dark mode: the creature detail dialog (and every native dialog in the app) showed black body text on the dark panel, because a `<dialog>` takes the browser's text colour rather than the page's. Dialogs now take the theme's text and panel colours and a themed backdrop, and the app declares `color-scheme` (dark by default, light in light mode) so native controls and scrollbars follow the theme too.
- Creature details: the stat line is a labelled block — Threat Level with its SRD role, Resilience, Harm it deals, Fatigue track, and Armor by name ("Light (Step 1)") — instead of bare "harm / fatigue / armor" keys, and categories read as words ("Patron avatar", "NPC").
- Bestiary browsing: filter by category as well as threat level and search; the threat-level menu and each card name the role (Minion, Elite, Boss…); the list shows how many creatures match.
- Validation: all 503 tests pass.

## 2026-12-01 — Crafting follows the current books

- Enchantments: a new project kind lays a Wonder into an item you already own (Wonder XP and Obligation, a [4] or [6] Timer, Arcana), recorded on the finished item.
- Cantrip-Infused Wonders from The Artificer's Codex: no XP, 1 Obligation, Timer [4]; they always work and need no attunement or upkeep. Wonder tiers now default to their usual Timer (Minor and Major [6], Prestige [8], Epic [10]), and Obligation follows the tier table.
- DV choices stop at 5; DV 6–8 appears only for Tier IV+ characters, as the SRD allows.
- Compromised items are repaired with Craft — a scene at DV 3 (back to Neglected), a full day at DV 4 (restored), or a smith's work — instead of an unrecorded "restoration quest"; upkeep is still owed afterwards. Neglected items are described as working like worn gear (–1 die), not as giving no benefit.
- Codex: consumables show their bench DV instead of an XP price; the Vial of the Last Breath is gone (it is a Provision); the Player's Guide consumables and the Codex's cantrip items are listed; the Pendant of the Witness and Mask of the Last Fear match the Player's Guide. The Codex's Cursed, Bound to Patron and Hidden Flaws join the SRD's five.
- The rules panel links the Player's Guide's Gear chapter and The Artificer's Codex, and notes workshop Assets.
- Validation: all 501 tests pass.

## 2026-12-01 — Deck reading journal renders like the live reading

- Journal entries showed literal `<em>` tags and `**bold**` markers and ran a Crown Spread's positions into one paragraph. Readings are now saved with their paragraph breaks, and the journal renders them with the live reading's sanitizing renderer (emphasis, bold and labelled chips; everything else escaped). Entries saved before this change get their paragraph breaks back.
- A chip whose text contains a bracketed timer ("start a **Smuggler's Hunt [4]** timer") no longer ends at the inner bracket and splits the bold text.
- Validation: all 497 tests pass.

## 2026-12-01 — Document library opens on the core rules

- The library no longer opens on every category at once. A first visit shows Core (the SRD); after that it opens on the category the reader last chose. "All categories" stays in the dropdown, and Clear returns to Core.
- Saved and Recently read now span the whole library regardless of the category, so a saved adventure still appears while Core is selected.
- A search with no results in the current category offers the matches from the rest of the library.
- Shelve the Kon'reh Quickstart under Other Games with its guide, and title the single-page SRD "SRD — Single-Page Edition" so it reads differently from the chaptered reader edition. Library titles also keep their apostrophes and use title case.
- Validation: all 496 tests pass.

## 2026-10-22 — Aryka's Acasian connections

- Sync The Thread and The Names You Take with Aryka's rivalry with Baroness Valerius, her ties to Kolmar's carters and smiths, and their later bargaining over shelter for displaced families.

## 2026-10-22 — Crafting documentation and regional English fixes

- Sync the canonical GM downtime chapter's shared crafting procedure, replacing the obsolete one-roll summary. The canonical HTML and LaTeX sources now agree, so future syncs retain the fix.
- Restore British spellings in en-GB after the earlier American-English conversion; keep default English and en-US unchanged. Extend regional-locale coverage to wizard labels, the licence notice and interpolated spellbook text.
- Validation: all 470 tests pass, the production build succeeds, and npm audit reports zero vulnerabilities.

## 2026-10-22 — Dependency security patches

- Update DOMPurify to 3.4.17, clearing its sanitizer advisories and the inherited findings in jsPDF and jsPDF-AutoTable. The PDF libraries share the patched dependency.
- Raise the Vite minimum to 8.2.4 and lock that patched release with its updated build dependencies.
- Validation: npm audit reports zero vulnerabilities; the production build and four direct sanitizer security checks pass. The full suite passes 468/470 tests; the crafting-guide content and regional English spelling failures also reproduce in an isolated checkout with the previous dependency lockfile.

## 2026-10-22 — Document navigation and catalog repairs

- Sync repaired translated links and section anchors; include GM Guide Chapter 2a in the reading sequence.
- Register the shipped German and French editions under their own language categories, and make the fiction catalog discoverable.
- Add a catalog coverage check for every shipped HTML page and collision checks for the new document IDs.

## [5.15.0] - 2026-10-12

- Redesign the games room with a real board preview, move guidance, and clearer Toll & Veil handoff, bidding, and card controls.
- Wire Kon'reh results into the shared accessible win/loss/draw overlay; add statistics, table review, and replay controls.
- Add agreed Toll & Veil story promises, bid/marker-driven scene prompts, final-hand recaps, and AI debt exclusions.
- Add game-result and games-room regression tests plus a browser outcome fixture. Build and browser checks passed; working-tree tests passed 468/469, with the unrelated local GM-guide crafting edit excluded from release.

## [5.14.0] - 2026-10-09

- Redesign Patrons, Decks, Whiteboard, Dice, Kon’reh, and Docs workspaces. See the README feature descriptions for persistence, accessibility, and export limitations.
- Fix AI-GM suggestion delivery and Socket.IO scene/combat event parity.
- Separate transport connection from room admission; forward join credentials and roles, preserve them in memory for reconnects, and block game traffic until accepted.
- Bundle Socket.IO locally and add real WebSocket/polling lifecycle tests (`npm run test:socketio`).
- Verification: 455 client tests, three live lifecycle tests, and production build passed. Deployed reverse proxies and external AI/audio providers were not exercised.

## [Unreleased]

### Web client review — 2026-09-27
- Tighten homepage spacing and action hierarchy, scope its button styles to Home, respect reduced motion, and improve light-theme gold contrast.
- Add accessible loading and recovery states; retain the original panel on retry, ignore stale imports, and give missing pages a dedicated recovery panel.
- Escape route/error text, enforce feature visibility after legacy redirects, reject prototype keys in deep merges, and fail closed when HTML sanitization is unavailable.
- Bundle DOMPurify 3.4.16, jsPDF 4.2.1 and AutoTable 5.0.8 locally instead of loading the old sanitizer/PDF scripts from a CDN.
- Replace the ignored top-level Vite server hook with a plugin: return real document 404s, preserve binary files, support HEAD, and reject traversal and symlink escapes.
- Repeat security headers in nginx locations that override header inheritance; use a stricter referrer policy.
- Format structured bestiary resilience and puzzle resolutions correctly; update obsolete data assertions and add behavioral regressions for loading, routing, sanitization, file serving, and real PDF generation.
- Validation and scope: see [REVIEW.md](REVIEW.md).


Background document indexing, a wiki that reflects its data, and a quieter control hierarchy

### Added
- **`js/core/search-index.js` — the search index is now built in the background and persisted.** It starts from `app.js` on an idle callback after boot, crawls every document in `data/docs/manifest.json` (expanding the seven multi-page books into their 112 pages so a hit links to the right page), and stores the result in IndexedDB. Refreshes on a 30-minute interval, on tab refocus when stale, and whenever the docs manifest's fingerprint changes. Four fetches in flight with an idle yield between documents, and an `AbortController` so a rebuild cancels one in progress. See `DESIGN.md` § "Search: the background index".
- `js/tools/clean-wiki-data.js`, a repeatable repair pass for `data/wiki.json` (`--write` to apply, dry run by default). `DATA_SCHEMA.md` now documents the wiki entry shape and says to run it after regenerating the file.
- 19 tests: `tests/unit/search-index.test.js` (manifest expansion incl. book pages, inactive documents, malformed manifests, sentence-aware previews, the progress-subscription contract) and `tests/unit/wiki-card.test.js` (card rendering, clamping, stub handling, title escaping, plus data-integrity assertions that fail if scrape artifacts reach the shipped `wiki.json`).

### Fixed
- **Documents were never actually searchable.** The old dynamic builder indexed each document's *title and one-line description* from `manifest-core.json`, so searching for any phrase from the SRD, an expansion or an anthology returned nothing. Document text is now indexed.
- The search index lived in `sessionStorage` and was rebuilt from scratch in every new tab. It is now shared and persistent.
- The dynamic builder carried fourteen region ids inline and silently missed every region added since. Regions now come from `data/regions/manifest.json`.
- **The wiki page had no styling at all.** Its markup referenced ~45 `wiki-*` and `badge-*` classes that were defined nowhere, so the feature rendered as unstyled blocks. `css/app.css` now defines them: sticky sidebar, responsive card grid, suit pips, region/cost facets, clickable tag chips, and a result bar with dismissible filter chips. `js/tools/css-audit.js` no longer lists the wiki.
- Wiki entries longer than 300 characters displayed their **Markdown source**, escaped — asterisks, backticks and list markers — until expanded, while shorter entries rendered normally. Both now render; length only changes whether the body is CSS line-clamped.
- The wiki's category dropdown was a hardcoded list of eleven categories, nine of which matched nothing in the shipped data, while four real categories were missing from it. Category and region filters are now built from the entries that exist.
- `updateStats()` dereferenced four sidebar elements without a null check, so a `renderWiki()` arriving after navigation (from the editor's post-save refresh, or `loadRemoteWiki()`'s async callback) threw and aborted the whole render.
- `.btn-primary` was referenced in 154 places and never defined; those buttons fell back to bare `.btn`.
- `tests/support/dom-shim.js`: `textContent` and `innerHTML` were independent plain properties, so `escHtml()` — which escapes by round-tripping through `div.textContent = str; return div.innerHTML` — returned an empty string under test, and no test could assert on text inside rendered markup. `textContent` now mirrors into `innerHTML` with escaping, as a real element does.
- `tests/unit/bestiary-schema.test.js` asserted against `payload.data.length`, hardcoding the `{_license, data}` envelope that a copyright-stamping script had briefly imposed on every top-level array in the repo. It now reads whichever shape the file is in, matching `parseBestiary()`'s own tolerance.

### Changed
- **`data/wiki.json` cleaned** (307 entries, was 308 with one duplicate pair). 52 entries had an entire scraped card mashed into the `title` field with backslash separators — split into `title`, `subtitle`, `card` and a labeled body. TeX escaping (`\&`, ` ``quoted'' `, `---`) removed from every user-visible string. 34 patron entries backfilled with real lore from `data/patrons/*.json`. The 62 entries that genuinely have no text are marked `stub` and render as "No description recorded for this entry yet", sorted last, rather than as blank cards.
- **Control weight is now a hierarchy** (`DESIGN.md` § "Control weight"). `.btn-danger` is restyled rather than rewritten at its 71 call sites: transparent and faint by default, red only on hover or keyboard focus, with `.btn-danger.is-loud` to opt back in for a confirmation dialog's confirming button. New `.btn-utility` (37 refresh/reload/rebuild/load-defaults buttons migrated to it), `.btn-quiet`, and `.btn-icon`. On wiki cards the per-entry tools fade to 45% until hover or focus-within, and stay solid on touch devices; they never leave the tab order.
- Wiki search now matches subtitles and regions, not just title/body/tags, and entries whose text is missing sort below entries that have something to read.
- The Search tab's "🔄 Rebuild Index" is now a quiet "Rebuild index" utility control, and its status line reports live indexing progress (`Indexing documents… 42/198`).

### Notes
- The Solr and Elasticsearch backends are untouched and still take precedence when configured. The background index is the zero-config path.
- The indexer degrades quietly: a private window or blocked storage costs a rebuild next session, nothing more, and a corpus that can't be reached at all still leaves the tab usable on the built-in fallback entries.

### Changed
- **Adversary `harm_levels` is now `resilience`**, matching the rules terminology pass in the docs repo (the word "Harm" was doing three jobs; only the adversary's damage-absorbing pool was renamed). All 257 `data/bestiary.json` entries are converted, and the Bestiary and Encounters panels now read "Resilience".
  - **Nothing existing breaks.** Saved campaigns, installed packs and hand-authored bestiary JSON are the user's files and are never rewritten on load: every read goes through a new `resilienceOf()` accessor that accepts either spelling, adversaries are written with both keys, and `harmLevelsForTl` remains as an alias of the renamed `resilienceForTl`. Nine unit tests pin this down.
  - **A character's Harm track is unaffected** — still Harm 0--3, still called Harm, in `characters/index.js` and in the wiki data.

### Fixed
- `data/docs/Fates_-_Edge_-_-Systems_-_Reference_-_Document.html`: Character Creation Step 3's "Core skills include" list printed sixteen entries with four duplicates (Melee, Deception, Insight and Craft each appeared twice) — the skill restructure mapped the retired names onto the survivors without de-duplicating. Now the twelve, once each, six per column. Fixed in the docs repo's copy and mirrored here; the two copies are byte-identical. One stray "Investigation" in the travel table is now "Insight".

### Fixed
- The three built-in fallback creatures (Goblin Scavenger, Skeleton Knight, Thorn Dryad) carried their stat on a `harmLevels` key that no reader ever looked at, so their Resilience never rendered when the bestiary fell back to the built-in list.


Internationalisation groundwork — the interface can now be translated

### Added
- `js/core/i18n.js`: a dependency-free i18n runtime — `t()`/`tn()` with `{{placeholder}}` interpolation and `Intl.PluralRules`-based plurals, `Intl`-backed number/date/list/relative-time helpers, a locale registry that packs can extend via `registerLocale()` (mirroring `theme-manager.js`'s `registerTheme()`), and `applyTranslations()` for `data-i18n` / `data-i18n-html` / `data-i18n-attr` markup.
- `locales/en.json`, the source catalog for the app shell (navigation, footer, modals, keyboard-shortcut list, X-Card, password/lock gates, the new Language panel), plus `locales/index.js` listing the shipped languages.
- `locales/en-x-pseudo.js`: a pseudolocale generated from `en.json` at import time (`[Ŝèttîngš ··]`) for finding strings that never went through `t()` and layouts that break when words run ~30% longer. Hidden from the normal picker behind a "Show the translation-test locale" toggle.
- **Settings → Language**: a picker with a "Match my browser" option, a live status line reporting how much of the active language is actually translated, and a note that game content is not translated.
- `npm run i18n:report` (translation + extraction coverage, `--strict` for CI) and `npm run i18n:new -- <code> "<Name>" "<Native name>"` (scaffolds a locale file).
- [`TRANSLATION.md`](TRANSLATION.md) — a translator's guide and the developer conventions for adding translatable strings.
- 26 unit tests covering fallback behavior, interpolation, plurals, locale switching, DOM application, and a guard that fails if `index.html`'s `data-i18n` keys drift away from `en.json`.

### Changed
- `index.html`'s shell is annotated with `data-i18n` attributes. The English text stays inline and remains the fallback; no visible text changed.
- `js/app.js` awaits `initI18n()` before rendering, and re-translates the shell plus `refreshCurrentTab()` when the language changes.

### Notes
- Nothing here can blank out the UI: a missing key, an unknown locale, or a catalog that fails to load all fall back to the English that was already there, and `initI18n()` never rejects.
- Feature modules still render English inline; extraction is meant to proceed feature by feature, and `npm run i18n:report` names the largest remaining pockets.
- Right-to-left languages get `dir="rtl"` on the document, but `css/app.css` still uses physical `left`/`right` properties in places — an RTL translation needs a CSS pass alongside it.

## [4.24.1] - 2026-08-26

GM Tools button audit — dead-handler fixes, chat sender verification, dead-code cleanup, import aliases

### Fixed
- GM Tools' region picker showed "No region data available" because `decks/index.js`'s `handleRegionChange()` fetched region data but never assigned it to the module-level `regionData` it read from; the "Create Encounter" button called into `encounters/index.js` via a dynamic import whose target function wasn't exported. Both fixed.
- Audited every rendered button/handler across the client (dynamic-import `.then(module => module.X)` calls, `onclick`/`window.*` globals, `getElementById`/`querySelector` lookups) and fixed the rest of what turned up: `encounters/index.js` also needed `renderEncounters()` exported (used by `vtt/editor.js` and `encounters/editor.js`'s post-save refresh); `spellcraft/index.js` needed `renderActiveTabContent()` exported (used by `witchcraft.js`); the dice roller's region `<select>` was wired up in JS but the element itself was never rendered into the template; Settings' "Data Management" panel (export/import/clear) had working handlers but no panel markup to attach them to; `summoning.js` and `whiteboard/modules/ui.js` each had a `getElementById()` cleanup/lookup call targeting an id that was never actually set on the corresponding element.
- `js/feature-importer.js`'s `loadAdvancedModules()` preloader had a broken relative path (`../features/${name}/index.js` from a file that lives directly under `js/`, resolving outside `js/` entirely) that had been silently failing every preload call since it was written; fixed to `./features/${name}/index.js`.

### Security
- VTT chat rendering trusted a message's client-supplied `sender` string alone to decide whether to apply GM-only formatting (`sender === 'GM'`) — meaning any player could get GM-styled chat output just by naming themselves "GM". The client now also requires the server-stamped `verifiedGM` flag (derived from the connection's server-held role, never from anything the message claims) before granting GM formatting; local/solo mode (no other players to spoof for) always passes. See the socket server's changelog/`ROLES.md` for the matching server-side stamp and the related presence-role-escalation fix.
- Fixed a handful of unescaped-interpolation XSS spots found during the audit: avatar URLs in `vtt-core.js` and character names in `encounters/combat.js`'s defeat-log message are now run through `escHtml()` before being placed in `src`/`innerHTML`.

### Removed
- Deleted dead code found during the audit: `vtt/editor.js` and `vtt/combat.js` (an unused duplicate encounter editor and its now-orphaned compat shim), `features/sync/index.js` (unreferenced, removed from `router.js`'s dynamic-import map and from `js/feature-importer.js`'s preload list), and `features/builder/index.js` (unreferenced and already broken — its own relative import pointed outside the `js/` tree).

### Changed
- Reworked internal `import`/`export` specifiers across ~76 files under `js/` to use the existing `@core`/`@components`/`@features`/`@data` path aliases (plus two new ones, `@js` and `@tools`, added to `vite.config.js`) instead of relative `../../..`-style paths, now that the module tree is deep enough for that to consistently improve readability. Same-directory (`./x.js`) imports are left as-is. No behavioral change — verified with a full `vite build` and `node --check` across every file.

## [4.12.0] - 2026-08-14

### Role labels — new "Assistant GM" role
- `vtt-connected.js`'s `role_update` toast now recognizes the server's new `assistant-gm` role (see the socket-server's v4.12 changelog) and labels it "Assistant GM" instead of falling through to the raw role string. No other client-side UI changes — there's still no in-client role-assignment picker for any of Co-GM/Assistant GM/Spectator; promotion happens via the existing `role_change_request` socket event (see the socket-server's `ROLES.md` and `API.md`), same as it always has for Co-GM.

## [4.11.1] - 2026-08-13

### Adventure Manager — timer sync loop closed end-to-end
- `advanceTimer()`/`advanceSceneTimer()` already broadcast an `adventure-timer` WS message on every local tick (`broadcastTimerTick()`), and the server already recomputed it authoritatively and broadcast the result back to the whole room as `timer-ticked` — but nothing on the client ever listened for `timer-ticked`, so other clients (and the sender itself, on drift) never converged on the server's canonical number. `core/websocket.js` now registers and dispatches `timer-ticked` on both the plain-WebSocket and Socket.io transports; `adventure-manager/index.js`'s new `applyRemoteTimerTick()` matches the ticked timer by name/scope against the currently loaded adventure and reconciles `.current`, the GM Tools global timer mirror, and re-renders — idempotently, so the tick's own echo back to the sender is a safe no-op.

### Settings — one-click Adventure Module install
- New "Adventure Module Library" panel in Settings: lists modules bundled in the local `/data/adventures/` folder with a read-only metadata preview (title, tier, sessions, author, description — fetched without installing anything), and installs any of them into your local library with one click. Reuses `adventure-manager/index.js`'s existing `loadAdventureManifest()`/`loadAdventureFromFile()` rather than duplicating install logic; previously this browse+install flow only existed as a modal inside the Adventures panel itself, with no admin-facing entry point.

### Character sync — now bidirectional
- Character sheet edits (editor, wizard, roller — anything that calls `core/state.js`'s `addCharacter()`/`updateCharacter()`/`deleteCharacter()`) now push to the server automatically via a new debounced subscriber in `vtt-connected.js`, instead of only syncing once at initial connect/reconnect. Backed by a new narrow `onCharacterChange()`/`offCharacterChange()` hook in `core/state.js` (deliberately separate from the existing, much noisier `onSave()`, which fires on every kind of state save). `pushCharactersToServer()`'s payload also now includes each character's `patron`, previously silently dropped before it reached the server — nothing downstream (including the AI GM's per-Patron Obligation view) could see which Patron a character's Obligation was owed to until now.

## [4.6.0] - 2026-08-07

### Encounters — objective types for non-combat clocks
- The Encounters feature framed *every* clock in Harm/Heal combat terms even when the encounter wasn't a fight (picking a lock, disarming a trap, a heist, a skill challenge, a negotiation). New shared registry `js/core/objective-types.js` (`OBJECTIVE_TYPES` / `getObjectiveType()` / `isCombatType()`) defines seven objective types — Combat, Obstruction, Skill Challenge, Trap/Ward, Lockpick, Heist, Social/Negotiation — each with its own icon and progress/relief vocabulary (e.g. Lockpick's "Tumblers"/"Jam" instead of "Harm"/"Heal"). This exact shape is shared with `fates-edge-socket-server` and `fates-edge-ai-gm-bot` to keep the systems compatible.
- Encounters (`encounters/editor.js`) now have an Objective Type dropdown when creating/editing, defaulting to Combat for back-compat. Adventure Manager scenes (`adventure-manager/index.js`) carry the same `type` field and thread it into the Encounter created when a scene starts.
- `encounters/combat.js`'s tracker now renders non-combat clocks with their type's own labels/icon/buttons instead of hardcoded "💥 Damage"/"💚 Heal" — the numeric current/max track and its two buttons work identically underneath, only the terminology changes. Real combat (`type` missing or `'combat'`) is completely untouched: armor conversion, Fatigue, TL→maxHarm, and defeat/revive all still only run for combat entries.
- Non-combat clocks get a generic "Resolved" state instead of "Defeated" when they hit max, plus a small `Max = ✅ Success` / `Max = ❌ Failure` toggle per clock — whether hitting max is good or bad for a given clock is scenario-dependent (a heist's Heat clock hitting max is bad; a skill challenge's Progress clock hitting max is good) and is the GM's own call, not assumed by the app.
- The VTT sidebar's mini combat tracker (`vtt-connected.js`, `vtt-local.js`) now also reads each combatant's objective type so players see the right terminology, not just the GM's local Encounters panel.
- Strictly additive: every saved character/encounter/campaign with no `type` field anywhere is treated as `'combat'` and behaves exactly as before. `getObjectiveType()` never throws on a missing/bad id.
- Added an eighth objective type, `custom` ("Custom / Freeform"), for clocks that don't fit the fixed vocabulary — the GM types their own Timer Label and Tick Label (e.g. "Ritual Completion" / "chant") instead of picking from the list. New `isCustomType()` / `resolveObjectiveType()` helpers in `objective-types.js` overlay a GM-supplied `customLabel`/`customTickLabel` from the owning encounter/scene/combatant over the generic "Timer"/"Tick" defaults, falling back gracefully when none is set. Wired through the Objective Type pickers in `encounters/editor.js`, `encounters/combat.js`, and `adventure-manager/index.js` (two new inputs that show only when "Custom / Freeform" is selected), and through the mini combat tracker in `vtt-connected.js`/`vtt-local.js` so players see the GM's custom labels too.

### Character Editor & Wizard — removed redundant "auto-symbol" injection
- Removed a newly-added "auto-symbol addition" feature from both `editor.js` and `wizard.js` that silently force-added whatever patron sat in the single top-level "Patron" dropdown as a Symbol the moment `magicPath === 'invoker'`, including on save (`saveEditor()`/`collectTalentsAndLoadout()` unshifting it into `char.symbols`/`d.symbols`). This conflicted with the existing, correct "Invoker Symbols" Add-Symbol UI (`#ce-add-symbol-btn` / `#wz-add-symbol-btn`), which already lets players add one or more Symbols explicitly. Invokers canonically carry *multiple* Symbols from different patrons (see the Cross-Resonance warning logic in `rites.js`) — the top-level Patron dropdown is really the Runekeeper/Cantor single Bound Patron field, reused incorrectly here — so auto-injecting it could silently corrupt `char.symbols` on save. The dropdown now shows a small inline hint ("Runekeeper/Cantor only — Invokers use Symbols below") when an Invoker path is selected, instead.

### Patrons / Cantor — fixed stale rites requiring a manual refresh
- Root cause: `js/core/discovery.js`'s `discoverPatrons()` (and `discoverRegions()`/`discoverBestiary()`) cached their discovered slug lists in `localStorage` for 1 hour, and that cache was always checked first — even when `loadPatronData(true)` (a forced reload, e.g. `window.cantorRefresh()`) was called. The app-level force-reload fix already in `patrons/index.js` only bypassed its own character-state cache, never this lower discovery-level cache, so newly-added or edited patron files could still be invisible until the hour expired. `discoverPatrons`/`discoverRegions`/`discoverBestiary` now accept a `force` parameter that skips the cache read (and still repopulates it afterward); `loadPatronData(force)` threads it all the way down through `loadRemotePatrons()`. `cantor.js`'s `renderCantor` also now retries once with a forced reload if a bound patron's data comes back empty, mirroring the existing retry-once pattern in `rites.js`.

### Spellcraft rites (audit)
- `rites.js` was audited for multi-Symbol Invoker support (per-patron rendering, Cross-Resonance warnings, per-patron Obligation, Learn/Invoke/Crack the Seal) and found already correct — no functional changes needed. Removed one unused `isDummy`/`patronId` dead-code local from the per-patron render loop.

## [4.2.0]

### Talents — mechanical teeth
- New talent effects engine (`js/core/talent-effects.js`): a small structured grammar (die bonuses, Position shifts, ignored penalties, conditional re-rolls) plus a free-text interpreter so existing talent/wiki text isn't wasted work.
- Use-limit charge tracking (once/scene, once/session, once/arc, once/campaign) via `character.talentUses`, reset at scene end and new session.
- Talent effects now actually modify dice pools via the roller, instead of being flavor text only.
- Seed content pack: `data/talents-manifest.json` + `data/talents/*.json` (10 talents), loaded through `talent-loader.js`.
- Unified the two talent editors (character sheet quick-add vs. the dedicated talent editor modal) so both write the same structured data.

### Weapons & range bands
- The combat tracker's weapon axis is now **Light / Medium / Heavy / Ranged** — matching the Player's Guide's actual weight-class system (§3.12.1–3.12.3) — replacing an earlier, incorrect "weapon type" (one-handed/reach/ranged) split.
- Dice bonuses per weight class and range band now come straight from the Player's Guide's Melee Modifiers and Ranged & Tempo tables for Close/Medium(Near)/Far; Reach and Absent are this table's own extended-band house rule layered on top of the book's 3-band Close/Near/Far (only Heavy melee — halberd, greatsword — can threaten Reach).
- A range selector (Close/Medium/Reach/Far/Absent) is now available in both the Character Roller and the VTT's embedded Quick Roller (local + connected), with the selected range shown in the roll result and posted to VTT chat.
- Combat tracker's range grid is GM-gated in connected sessions (players can see it; only the GM can change it). Solo/local play remains fully open.

### Shields
- `editor.js`'s Shield selector (Buckler/Heater/Pavise) previously had zero runtime effect. Heater and Pavise now apply the book's `-1d Ranged` (bulky/off-hand) penalty when rolling with a Ranged weapon; the Defend bonus and Harm→Fatigue conversion are surfaced as roll-modifier reminder notes (situational, not part of the generic dice pool).

### Boon economy
- Fixed a pre-existing bug where "boons to spend" (pre-roll boon spend, intended as +1d/boon) was accepted by the roller but never actually added to the dice pool.
- Implemented **Fatigue-as-Boon**: if a character spends more Boons than they have, the shortfall is now paid in real Fatigue instead of silently over-spending — the roll still gets its full requested bonus, and the Fatigue persists to the character sheet afterward.
- Boons spent on a roll are now actually deducted from the character's Boon pool (previously only Boons *gained* from Partial/Miss outcomes were applied).

### X-Card / safety tool
- The floating X-Card button did nothing when clicked — its click handler (`setupXCard()`) was written but never called during app init. Fixed, along with a missing `escHtml` import that would have broken the Lines/Veils display once the overlay opened.
- Raising the X-Card now broadcasts to every connected client (not just the person who clicked it) so the whole table pauses together, and posts a notice into VTT chat on both raise and resume.

### VTT & Whiteboard
- New inline mini combat tracker card in the VTT sidebar: live initiative order, active-turn indicator, and range-to-you, without needing the full Encounters tracker modal open.
- Whiteboard toolbar reorganized into collapsible sections (Draw / Tokens & Combat / Fog & Light / View) instead of one long wrapped row.
- Whiteboard → VTT chat bridge: pings, Fog of War toggling/clearing, and Kon'reh now post short notices into VTT chat.
- VTT chat panel now sizes itself against the viewport instead of a fixed pixel height, so it behaves on short/mobile screens.
- Added 3D animated dice, a macro/quick-action bar, ambience/SFX soundboard, character portraits, and richer presence (who's viewing what) to the roller/VTT.
- Fixed a drifted duplicate of the Scene End boon-trim logic in the VTT (it never reset once/scene talent charges); now delegates to the shared GM Tools implementation.
- Redacted `js/features/vtt/combat.js`, a stale duplicate of the real combat tracker at `js/features/encounters/combat.js`.

### Bug fixes
- `roller.js` was missing an `updateCharacter` import, crashing on any roll that gained Boons.
- `pack-manager.js`'s `validatePack()` never returned a value, crashing `installPack()`.
- Removed a self-referencing `factions-manifest` entry that broke faction search.
