# Playtest suite

Plays thousands of quick fights between ready-made parties and SRD foes, to show how a rules change moves the game. It needs Node and nothing else.

```bash
npm run playtest                                   # Tier II parties against the standard fights
npm run playtest -- --compare baseline             # and what moved since the saved results
npm run playtest -- -p monks -s vessk              # one matchup, with who did the work
npm run playtest -- narrate -p monks -s vessk      # one fight, blow by blow
npm run playtest -- day                            # four fights on one set of wounds
npm run playtest -- intrigue                       # an inquiry and a hearing, by build
npm run playtest -- campaign                   # ten sessions from Tier I
npm run playtest -- caravan                    # ten legs on the Way of Silk
npm run playtest -- wilds                      # an expedition into the Wilds
npm run playtest -- delve                      # a dungeon, with no map
npm run playtest -- aeler                      # one hand of cards, one adventure
npm run playtest -- mistlands                  # one hand of cards, one night
npm run playtest -- silkstrand                 # three nights and a bridge
npm run playtest -- ykrul                      # a long ride with someone behind you
npm run playtest -- thepyrgos                  # an argument on three landings
npm run playtest -- aelaerem                   # supper, three days and the hill
npm run playtest -- midh                       # one thing to steal, and four people paying for it
npm run playtest -- aelinnel                   # an evening where nobody will tell you the rules
npm run playtest -- inland                     # a spring tide, and which places to let it into
npm run playtest -- rota                       # a week of jobs, and something polite that would like to help
npm run playtest -- cord                       # one promise, heard two ways, and a cord that's tightening
npm run playtest -- crossroads                 # three duels where the loser carries the winner's burden
npm run playtest -- copies                     # a leak in a library, and scrolls with mistakes in
npm run playtest -- stove                      # an errand in the Ways Between, and what's waiting at home
npm run playtest -- learns                     # a trip down a dungeon that learns, and back
npm run playtest -- leave                      # a walk in the Wilds, and what's left behind
npm run playtest -- crimson                    # a bridge between dusk and dawn, and putting it all back
npm run playtest -- ngomebe                    # the last stretch of a walking city, two to each job
npm run playtest -- sekogo                     # more honey promised than there is
npm run playtest -- kuvani                     # a book, a lot of camps, and six abouts
npm run playtest -- nihori                     # a quarrel over three bells, and a storm offshore
npm run playtest -- ayokha                     # eight baskets of seed, and a late monsoon
npm run playtest -- dhahara                    # eight kings, one road, two helpful neighbors
npm run playtest -- brass                      # three tempers, and the days before the rain
npm run playtest -- sidhi                      # six places in a boat, and three beaches
npm run playtest -- tulkani                    # an old cord, a broken wheel, nine nights
npm run playtest -- himadri                    # a climb, a closing pass, and a voice that offers warmth
npm run playtest -- pereshi                    # three nights, two flames, and a guest who was sent
npm run playtest -- ashaan                     # a struck name, two doors and a barge
npm run playtest -- taharka                    # a guest, three old houses and a monsoon
npm run playtest -- fhara                      # eight cups, three guests, three pots
npm run playtest -- kahfagia                   # one ship, three moved lights
npm run playtest -- theona                     # three nights of a wake
npm run playtest -- ubral                      # twenty-one cows, and three nights
npm run playtest -- vilikari                   # a load between two laws
npm run playtest -- viterra                    # a lawsuit, three stones, and friends on a bond
npm run playtest -- ecktoria                   # a night in masks, and the Vigil taking names
npm run playtest -- acasia                     # the same crossroads three times, and the dead
npm run playtest -- valewood                   # guests, six leaves, and what will be returned
npm run playtest -- linn                       # a boast, a crossing and the telling
npm run playtest -- zakov                      # a prize, the tide and three boardings
npm run playtest -- vhasia                     # an errand, three challenges and the lists
npm run playtest -- sihai                      # a missing name, two courts and a verdict
npm run playtest -- banners                    # a Black Banner season, laid over any region
npm run playtest -- oshiira                    # a figure, a counter and first light
npm run playtest -- list                           # parties, fights and foes
npm run playtest -- check                          # have the rules changed under the engine?
```

`npm run playtest -- help` lists every option.

## Trying a change

```bash
# A different build
npm run playtest -- -p gatewrights -s vessk --swap "Pell:-Exploit Opening,-Keen Senses,+Shadow Dance"
# A different weapon, or a tactic
npm run playtest -- -p toll-bridge -s guards --set Tove:weapon=medium
npm run playtest -- -p monks -s vessk --set Corvane:tactics.snare=true
# Talking instead of fighting
npm run playtest -- -p toll-bridge -s guards --talk
npm run playtest -- -p gatewrights -s vessk --parley accept
# Characters exported from the web client, or any pre-gens file
npm run playtest -- -p path/to/characters.json -s guards
```

For a rules change, run with `--save before.json`, make the change, then run with `--compare before.json`. Each run uses the same seeds, and a move is only reported when it is at least 3 points and larger than chance.

## Party size

Fights follow the SRD's *Scaling a Fight to the Party*: tough foes get 2 Resilience per player, one minor foe joins or leaves for each player away from the number the fight is written for, and the GM opens with 2 Story Beats for each player past three. Use `--as-written` to see a fight without it.

## Intrigue

`intrigue` plays two scenes on timers: an inquiry (Secret against Suspicion) and a hearing (Persuasion against Opposition). It compares seven 80 XP builds alone and beside a Face. `lib/intrigue.mjs` lists the calls the books leave to the table, and has options for trying other versions of a rule, such as how clairvoyance uses cards. Its psionics and Rites come from the Docs books, so `check` can't watch them.

## Campaign

`campaign` takes a Tier I party through ten sessions. Each is a talking scene and two fights, and XP, Harm, Obligation and Corruption carry over. `--pace` sets the time between sessions, and `--crown` lets a Crown Spread's timers decide when the climax comes. The party file needs a `plan` on each character: the order they buy things in. `lib/campaign.mjs` lists the calls the books leave to the table.

The Cantor's habits matter most to Corruption. Compare `--set 'Corin:tactics.sing="wounds"'` (repeat a Song only for Harm 2 or worse) and `"careful"` (never take the mark that fills the timer).

## Caravan

`caravan` runs a trading party around the Way of Silk twice, on the SRD's travel rules, the caravan sheet, the GM Guide's Scrip Timer and a terrestrial Patron who grants favors and Assets for Obligation. `--seed 27` tells one campaign leg by leg, and `--story` adds a rival every season and a Council Moot at the end. The Way of Silk, the Scrip Timer and terrestrial Patrons live in the Docs books, so `check` can't watch them. `lib/caravan.mjs` lists the calls the books leave to the table.

## The Wilds

`wilds` sends a party to find a lost place and get home, with the Worldbook's Wilds deck on ordinary travel legs. It is meant to feel like a hexcrawl, not to be one: there is no map. `--seed 14` tells one expedition. `lib/wilds.mjs` lists the calls the books leave to the table.

## Delves

`delve` takes a party down to a dungeon's Heart and out again, on the Worldbook's Dungeons deck. Zones are drawn as they're entered and a Distance timer says how far it still is. `--seed 42` tells one.

## Aeler

`aeler` plays the Worldbook's *Running an Aeler Adventure*: one hand of four cards makes one story in three acts, and any later trouble is a card already on the table. `--seed 5` tells one.

## Mistlands

`mistlands` plays the Worldbook's *Running a Mistlands Night*: one hand of four cards, and a place to hold until dawn. `--seed 27` tells one.

## Silkstrand

`silkstrand` plays the Worldbook's *Running a Silkstrand Affair*: three nights and a bridge. It compares a crew of thieves and talkers (`crossed-threads`) with parties built for fighting. `--seed 7` tells one.

## Ykrul

`ykrul` plays the Worldbook's *Running a Ykrul Ride*: a fire, a long ride with someone behind you, and an ending before witnesses. There is no map. It compares `wind-riders` with other parties, and `--seed 12` tells one. War Mounts, Cavalier and Mounted Archery are on the riders' sheets but not simulated.

## Thepyrgos

`thepyrgos` plays the Worldbook's *Running a Thepyrgos Proof*: a question, three landings to defend an answer on, and the top of the stair. It compares scholars and casters (`lamp-readers`, `four-candles`) with other parties, and `--seed 12` tells one.

## Aelaerem

`aelaerem` plays the Worldbook's *Running an Aelaerem Visit*: supper, three days of being useful, and the hill. It compares `red-thread` with other parties, and shows what keeping the credit costs. `--seed 7` tells one. Hedge Gifts are not simulated.

## Oshiira

`oshiira` plays the Worldbook's *Laying an Oshiiran Figure*: a number that doesn't add up, a counter, and first light. It compares `even-scale` with other parties, and speaking early with following the figure to the end. `--seed 12` tells one.

## Black Banners

`banners` plays the Worldbook's *Running a Black Banner Season*: a charter, a march with three clashes, and the reading of the roll. It's an overlay, so the ground belongs to whatever region the company is in. It compares standing there yourselves, going with your own plan, and sending others, and shows what a follower of Myrmis is worth. `--seed 5` tells one. Shield Bearer is not simulated.

## Sihai

`sihai` plays the Worldbook's *Hearing a Sihai Case*: a missing name, a court by day, a court by night, and a verdict. It compares `second-copy` with other parties, and copying the papers with hurrying. `--seed 14` tells one.

## Vhasia

`vhasia` plays the Worldbook's *Carrying a Vhasian Errand*: a road, three challenges, and the lists. The Gatewrights are at home here. It compares meeting a challenge with the gorget open, with gorgets shut, and by argument. `--seed 12` tells one. Shield Bearer and War Mounts are not simulated.

## Zakov

`zakov` plays the Worldbook's *A Run on the Zakov Tide*: a prize, three boardings, and getting everybody off the pier. It compares swinging away with holding the deck, and working with the tide with ignoring it. `--seed 21` tells one.

## The Linns

`linn` plays the Worldbook's *Telling a Linn Saga*: a boast in the hall, a crossing with three meetings on it, a deed, and the telling. It compares `long-stroke` with other parties, boasting with keeping quiet, and having a singer with having none. `--seed 31` tells one. The Cantor's Guide's verse duels aren't simulated.

## The Valewood

`valewood` plays the Worldbook's *Guests of the Valewood*: a threshold, a path on which the forest asks three times, and the way out. It compares asking with taking, and shows what a summoner, a witch or a Familiar is worth. `--seed 9` tells one. What a bound spirit can do beyond being listened to isn't simulated.

## Acasia

`acasia` plays the Worldbook's *Walking an Acasian Road*: something to carry, the same crossroads three times, and what was never paid. It compares laying the dead to rest with putting them to work, and shows what a summoner, a witch or a Familiar is worth. `--seed 4` tells one. The Curse Stirrs table is played as 1 off the timer, and feuds aren't simulated.

## Ecktoria

`ecktoria` plays the Worldbook's *A Night in Masks*: an invitation, three rooms, and the unmasking. It compares keeping the mask on, taking it off, drawing steel and putting the blame on somebody else, and shows what covering for each other is worth. `--seed 8` tells one. Heresy, the patricians' factions and what the gift costs later aren't simulated.

## Viterra

`viterra` plays the Worldbook's *A Suit in Viterra*: a claim, three sittings of the court, and the judgment. It compares `good-behavior` with other parties, arguing fairly with helping it along, and shows what spying and a Patron of the law are worth. `--seed 7` tells one. The duel is three quick passes and not a whole fight, and the *Justicar's Judgment* Talents and Rites aren't simulated.

## Vilikari

`vilikari` plays the Worldbook's *Between the Marble and the Grass*: a load, three places that take you for somebody else, and the table. It compares `two-collars` with other parties, mixing the answers with leaning on one, and shows what a barbarian and a fox are worth together. `--seed 4` tells one. The Foedus Stone's own timer and the Treaty-Feast's steps aren't simulated.

## Ubral

`ubral` plays the Worldbook's *Twenty-One Cows*: the price of a killing, three nights on the road with it, and the counting. It compares `the-drove` with other parties, and going after reivers with letting them go. `--seed 4` tells one. Deaths on the hill, and what they'd cost, aren't simulated.

## Theona

`theona` plays the Worldbook's *A Theonan Wake*: three nights with him in the house, and the burying. It compares `the-quiet-house` with other parties, making room with saying the true thing, and shows what the old courtesies are worth. `--seed 4` tells one. What happens after somebody says yes to the neighbor in borrowed boots isn't simulated.

## Kahfagia

`kahfagia` plays the Worldbook's *Three Lights*: a ship that has to come in dark, three lights somebody has moved, and landfall. It compares `dark-lantern` with other parties, and reading a light with moving it or taking the help that's offered. `--seed 4` tells one. Accusing somebody without proof, and what the Silk Vigil does next, aren't simulated.

## Fhara

`fhara` plays the Worldbook's *Three Cups*: one well, three guests, and three pots of coffee. It compares `empty-cushion` with other parties, and pouring the third cup with stopping at two or trusting to luck. `--seed 4` tells one. A quarrel at the well, and what an offended neighbor does about it, aren't simulated.

## Taharka

`taharka` plays the Worldbook's *The Fourth Guest*: a climb from the wharf to the Council before the wind turns. It compares `fourth-guest` with other parties, and coming to an old house as a guest with coming in as family. `--seed 3` tells one. What the guest believes, and the homeland's delegation, aren't simulated.

## Ashaan

`ashaan` plays the Worldbook's *The Night of the Skulls*: a walk across the city with somebody who was struck from the rolls that morning. It compares `three-knocks` with other parties, and knocking at a door with keeping the Hand company. `--seed 14` tells one. Offering a Sister a name of your own isn't simulated.

## Pereshi

`pereshi` plays the Worldbook's *Two Bowls*: three nights in a fire-house, where every choice is handed to one flame or the other. It compares `night-watch` with other parties, and honesty with lying and with doing whatever is easiest. `--seed 4` tells one. What the one who was sent decides isn't simulated.

## Himadri

`himadri` plays the Worldbook's *A Promise of Warmth*: taking relief up to the Ninth Seal while the pass closes. It compares `one-rope` with other parties, and refusing the voice with listening to it. `--seed 11` tells one. Turning back while you still can isn't simulated, and it's allowed.

`tulkani` plays the Worldbook's *The Oldest Cord*: a few nights in a Tulkani circle that has decided to wait. It compares `story-sellers` with other parties, and telling the visitor something of your own with letting the judge untie a knot. `--seed 5` tells one. The stories themselves are the table's. The suite only rolls for them.

`sidhi` plays the Worldbook's *Room in the Boat*: bringing one person home by sea, with others waiting at every green light. It compares `lighthouse-boat` with other parties, and making room with keeping what's useful. `--seed 7` tells one. Going back for somebody isn't simulated, and the table should.

`brass` plays the Worldbook's *Before the Rain*: keeping three powers off each other's throats until the monsoon. It compares `four-umbrellas` with other parties, and owning up with letting it ride or blaming somebody else. `--seed 6` tells one. What happens after the rain to whoever owned up isn't simulated.

`dhahara` plays the Worldbook's *Eight Kings on One Road*: getting the Nine Kingdoms' courts to one well, together. It compares `advance-party` with other parties, and hearing a slighted king out with promising him something or letting him sulk. `--seed 5` tells one. What the promises were, and what breaking them costs, is the table's.

`ayokha` plays the Worldbook's *Eight Baskets of Seed*: deciding which night to believe it'll rain. It compares `seed-boat` with other parties, and reading the sky with following the palace's date or waiting until it's wet. `--seed 5` tells one.

`nihori` plays the Worldbook's *Who Calls the End*: three bells, a marker on a line, and choosing when to stop. It compares `seconds` with other parties, and stopping when the sky's clear with always stopping at the first bell, always going to the third, or just drawing. `--seed N` tells one.

`kuvani` plays the Worldbook's *About Forty*: carrying a count from camp to camp, with six uses of the word "about". It compares `spare-horse` with other parties, and writing "about" whenever somebody needs it with stopping at three, writing everybody down exactly, or leaving people out. `--seed N` tells one.

`sekogo` plays the Worldbook's *Promised in a Good Year*: a honey harvest with more promised than there is. It compares `long-ladder` with other parties, and telling people it'll be short with telling them late, telling nobody, or taking a Waker's offer. `--seed N` tells one.

`ngomebe` plays the Worldbook's *Two to a Stone*: getting a walking city to hard ground, two people to each job, with somebody carrying it. It compares `two-hammers` with other parties, and stopping before she rings with stopping when she does, never stopping, or taking turns beside her. `--seed N` tells one.

`crimson` plays the Worldbook's *One Night's Bridge*: weaving a bridge by morning in the Crimson Valley, and giving back exactly as much help as they took. It compares `even-hands` with other parties, and asking for one or two people with asking for nobody or three. `--seed N` tells one.

`midh` plays the Worldbook's *Everybody's Money*: one theft in Midh Ahkaz, and up to four people who've paid for it. It compares `black-goat` with other parties, and taking two people's money with taking one, three or four. `--seed N` tells one.

`aelinnel` plays the Worldbook's *It Would Be Rude to Say*: one evening at a table with three rules that nobody explains. It compares `stair-sitters` with other parties, and asking what the rule is with watching, copying everybody else, or doing as you like. `--seed N` tells one.

`inland` plays the Worldbook's *Put the Plank Down*: one spring tide on the Inland Sea, and a row of places to keep it out of. It compares `spring-tide` with other parties, and opening about a third of the line on purpose with opening none, opening most, or letting somebody helpful close one. `--seed N` tells one.

`rota` plays the Worldbook's *Whose Turn Is It*: a week on the board in Yatsuno, with every job given a name before anybody rolls. It compares `east-thread` with other parties, and planning the board with going round in order, or letting something else do it. `--seed N` tells one.

`cord` plays the Worldbook's *As It Was Said*: one witness cord on the river in Ayokha. It compares `noon-lamp` with other parties, and telling it as it was with being careful, never being sure, or making it a little better than it was. `--seed N` tells one.

`crossroads` plays the Worldbook's *Lose Well*: a stretch of the circuit with the Lethai-al of Nihori, and three duels to first blood. It compares `four-carts` with other parties, and losing on purpose to somebody who can't carry what he has with always trying to win, or always losing. `--seed N` tells one.

`copies` plays the Worldbook's *Which Copy Came Back*: a few days between a Lethai-thora pavilion and the palace in Sihai, with somebody at home telling. It compares `water-writers` with other parties, and letting out copies with mistakes in with only watching people, or never getting the copies back. `--seed N` tells one.

`stove` plays the Worldbook's *You Left the Stove On*: an errand in the Ways Between, with an open door at each third and a list each of what's waiting at home. It compares `back-by-thursday` with other parties, and staying for one afternoon with staying for none, two or three. `--seed N` tells one.

`learns` plays the Worldbook's *It's Seen You Do That*: a trip down into a dungeon that writes down how you do things, and the trip back. It's one evening and one hand, where `delve` is the open-ended crawl with a fresh draw each zone. It compares going all the way with turning round sooner, and varying what they do with doing what they're best at every time. `--seed N` tells one.

`leave` plays the Worldbook's *Leave the Kettle*: a walk in the Wilds to a place somebody's told them about, with five good things in the pack. It's one evening and one hand, where `wilds` is the long expedition. It compares never leaving anything, always leaving something, and judging it. `--seed N` tells one.

New regions follow `ttrpg/reference/generators/Region_Sweep_Template.md` in the docs repo.

## Staying current

These are read from the web client every time, so they follow the rules by themselves:

- the 12-die cap, Position ladder, successes and outcomes (`js/core/dice.js`)
- each foe's TL, Harm, armor, Fatigue, Resilience and Story Beat prices (`srd-bestiary.js`)
- talent XP costs (`data/talents` and the SRD talents page)

What a talent or move *does* is written in `lib/fight.mjs`. The suite keeps a fingerprint of each rule, talent and foe it models in `rules-lock.json`. When that text changes, a run says so and `check` lists where. Read the change, fix the engine if it needs it, then:

```bash
npm run playtest -- check --accept
npm run playtest -- -n 4000 --save tools/playtest/baseline.json
```

Talents that exist only in the Player's Guide have no page in the app, so `check` can't watch them.

## Adding to it

- **A party:** a JSON file in `parties/`. Copy one. `role` picks the tactics: `striker`, `protector`, `rogue`, `archer`, `support`, `runekeeper`, `wizard`, `summoner` or `cantor`. Give a price in `costs` for any talent the app doesn't list.
- **Tactics:** `tactics.trip` makes a character Trip tough foes instead of attacking them. `tactics.fist: "open"` keeps a monk with Hard Hands II or III on the open hand. `tactics.snare` uses the hedge-witch's snare.
- **A plan:** for `campaign`, an ordered list of attributes, skills, gear and talents, each raised or bought once per mention.
- **A Patron's Gift:** give the character `Familiar` and set `tactics.gift` to true to wake it in front of tough foes, or `"ready"` to wake it before the fight. Set `patron` to `The Witness` for a Runekeeper who uses its Rites in talking scenes.
- **A fight:** a JSON file in `scenarios/` with `foes` as bestiary ids and counts. Add `players` if it isn't written for four.
- **A talent:** add its effect to `lib/fight.mjs` and its name to `lib/talents.mjs`. Until then a run lists it as "not simulated".

## What the numbers mean

They compare builds and rules. They don't predict a table. Both sides play simple, steady tactics, and players will do better by being clever.

- "Won" is by force. "Foe got away" is Vessk's ferry breaking loose. "Stalled" is 14 exchanges without an end.
- The GM spends Story Beats as they come, sometimes on a Shove, Disarm or named move, and pays the printed price.
- With `--talk`, the best speaker spends every turn on one offer that covers the whole group, while the others keep fighting. The timer is 4, 6 or 8 by the highest TL.
- Not modeled: range bands and cover as positions, Setup, Assist, Aim by anyone but a Called Shot archer, psionics and most Patron Rites in a fight, witchcraft beyond the snare, mounted charges and the grid rules.
