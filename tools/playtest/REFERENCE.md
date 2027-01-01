# Playtest suite: reference

Everything the suite can do, one section at a time. If you're new to it, start with the [guide](README.md).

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

`intrigue` plays two scenes on timers: an inquiry (Secret against Suspicion) and a hearing (Persuasion against Opposition). It compares eight 80 XP builds alone and beside a Face. `lib/intrigue.mjs` lists the calls the books leave to the table, and has options for trying other versions of a rule, such as how clairvoyance uses cards. Its psionics and Rites come from the Docs books, so `check` can't watch them.

## Campaign

`campaign` takes a Tier I party through ten sessions. Each is a talking scene and two fights, and XP, Harm, Obligation and Corruption carry over. `--pace` sets the time between sessions, and `--crown` lets a Crown Spread's timers decide when the climax comes. `--crown-timer 10` tries another size of Campaign Timer, and the line under each table says what moved it: omens, or danger, which is Harm 2 or three 1s and counts once a session. Every session here has two fights, so it runs faster than a quieter campaign would. The party file needs a `plan` on each character: the order they buy things in. `lib/campaign.mjs` lists the calls the books leave to the table.

Repeated Refrain ticks each Song the first time it is sung in a scene. Singing a ticked Song marks 1 Corruption, and the ticks clear at scene end.

The Cantor's habits matter most to Corruption. Compare `--set 'Corin:tactics.sing="wounds"'` (repeat a Song only for Harm 2 or worse) and `"careful"` (never take the mark that fills the timer).

### A Crown campaign in a region

`campaign --region brass-coast` deals six cards from a region's own deck and follows them, one omen at a time, to an ending the Crown's card chooses: a fight, a hearing, a crossing, a rite or a question. `--seed 4` tells one. `--region all` compares all forty-five decks, the Black Banners' included.

- **The cards.** `lib/spread.mjs` says what each Club comes down to, in one letter a card. That's one reading of each, and `--ending` tries another. People are won over, places are got to, and levers are found.
- **A spread of your own.** `--spread "7H AS AC 10D JS QH"`, or a file in `spreads/` with `region`, `cards`, and if you like `order`, `ending`, `decisions` and `timer`. `widows-shadow` is the GM Guide's example, and the tests play it.
- **The Twist.** It gets a scene of its own when it's turned, and its suit says what comes of it. A person ends up with them or against them. A place is another way in, or shut. A pressure is dealt with, or still going at the end. A lever works, and has a price. If nobody has turned it by the last session, it turns then, goes against them, and is still out there afterward.
- **Having a card.** Asking about the Root tells them what it wants. For the Left Hand, the Crest and the Right Hand they have to do more than ask, so a party can't collect them all by looking in on each.
- **How it ended.** *Won clean* is the Crown won with nothing owing. *Won at a cost* is won with somebody badly hurt in it (healed or not, and the next column says how often somebody still was), a price to pay, or an enemy still out there. *Lost, on terms* means they know what the Root wants, or have somebody to speak for them, so they come out of it owing. *Lost* is the rest. The same table says whether the timer or the omens brought the Crown.
- **Which card next.** `--follow` picks: `order` takes the Right Hand, Root, Left Hand, Crest and Crown. `shuffled` changes that every campaign, `strong` goes by what the party does best, `big` takes the highest card, and `turns` a different one every scene. `--follow all` compares them. In a dangerous campaign the last two in `order` rarely come true, so use `shuffled` to test them. `turns` wins clean more often, because it takes about a session longer and the Twist comes later, when they're better at talking.
- **Who can play.** Any party. One with a `plan` on each sheet grows as it goes. Anybody else keeps the sheet they came with.
- **What's ours.** `lib/crown.mjs` lists the calls the books leave to the table, such as what having the Left Hand is worth at the end. Vessk stands in for any foe of TL 7.

Here a scene about a card ticks its timer, as the GM Guide has it. Plain `campaign --crown` ticks once a session and always ends with Vessk, so its omens come slower.

`--quiet` leaves out the fights that the cards don't call for. The omens mostly set the pace then, and the Crown comes when all five have come true, in session 10 or 11.

### One campaign after another

`campaign --region brass-coast --campaigns 4` plays four in a row with the same party, and what one leaves behind turns up in the next. `--seed 2` tells it. List several regions to travel: `--region theona,sihai,zakov`.

- An enemy still out there comes back as the Root, or as the Right Hand. A Crown that beat them comes back as the Crown. A debt counts against them at the end, until they win one. Somebody they won over is the next Left Hand.
- `--carry one` is the Legacy Engine's rule, one unresolved burden each time. The run treats the other burdens as settled in the epilogue, as the GM Guide's shorter handover does; at the table, debts nobody settled stay on the record. `all` brings back everything, and `none` starts clean. Leave it out to compare the three.
- `--heirs` plays new characters every time, as successors begin. That's where the rule earns its keep: with one burden the odds stay level, and with all of them they slide. Over twelve generations the troubles level off at about two. They don't spiral.

- `--build` has them found institutions, by the Legacy Engine's Growth and Crisis timers, and the next lot inherit them: a company, an office, a ferry house, an abbey or a school, each good for its own kind of scene. `--keep 1` limits what's handed on.

`lib/legacy.mjs` and `lib/estate.mjs` list the calls the books leave to the table.

## Caravan

`caravan` runs a trading party around the Way of Silk twice, on the SRD's travel rules, the caravan sheet, the GM Guide's Scrip Timer and a terrestrial Patron who grants favors and Assets for Obligation. `--seed 27` tells one campaign leg by leg, and `--story` adds a rival every season and a Council Moot at the end. The Way of Silk, the Scrip Timer and terrestrial Patrons live in the Docs books, so `check` can't watch them. `lib/caravan.mjs` lists the calls the books leave to the table.

## The Wilds

`wilds` sends a party to find a lost place and get home, with the Worldbook's Wilds deck on ordinary travel legs. It is meant to feel like a hexcrawl, not to be one: there is no map. `--seed 14` tells one expedition. `lib/wilds.mjs` lists the calls the books leave to the table.

## Delves

`delve` takes a party down to a dungeon's Heart and out again, on the Worldbook's Dungeons deck. Zones are drawn as they're entered and a Distance timer says how far it still is. `--seed 42` tells one.

## Aeler

`aeler` plays the Worldbook's *Running an Aeler Adventure*: one hand of four cards makes one story in three acts, and any later trouble is a card already on the table. `--seed 5` tells one.

## Mistlands

`mistlands` plays the Worldbook's *Running a Mistlands Night*: one hand of four cards, and a place to hold until dawn. It uses `whoevers-hand`, built by the Worldbook's advice for the region: Spirit after dark, Craft by day, and somebody steady. Try `-p gatewrights` to see fighters do it. In *The GM presses*, the GM spends 1 Story Beat to worsen Position for whoever walks the Line, when there's one to spend. `--seed 27` tells one.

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

`zakov` plays the Worldbook's *A Run on the Zakov Tide*: a prize, three boardings, and getting everybody off the pier. It compares swinging away with holding the deck, and working with the tide with ignoring it. When an Event ends it, a party with three fighters or 6 armor holds the last deck and anyone else swings, and the last column has them all hold. `--seed 21` tells one.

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

`midh` plays the Worldbook's *Everybody's Money*: one theft in Midh-Akhaz, and up to four people who've paid for it. It compares `black-goat` with other parties, and taking two people's money with taking one, three or four. `--seed N` tells one.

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

## The Four Doors, at Tier III

`-p four-doors` is the suite's first Tier III party: four people at about 120 XP, made to be useful anywhere. Their advice to each other is that every problem has four doors.

- **Sarnai, the heavy door.** Ykrul shield-bearer. Body 4, with Melee, Athletics and Endurance at 3. She goes first and stands where the blow is going to land. Out of a fight she sets the pace, holds the rope and says the hard true thing. *She struggles* when courtesy asks her to hide what she thinks. *Next:* Sway 2, then a hostage's household of her own.
- **Ilvane, the locked door.** Lethai-thora scholar who casts. Wits 4, with Lore, Arcana and Insight at 3. They know whose wall this was and can take a foe's spell apart. *They struggle* with anything that has to be climbed. *Next:* Lore 4, or Worn Smooth.
- **Maren, the front door.** Human singer. Presence 4, with Performance, Sway and Insight at 3. She gets people talking, and keeps her friends on their feet. Without her the party loses more in the regions than without anybody else. *She struggles* alone, or after singing the same Song twice. *Next:* High Cantor, a long way off.
- **Dorrun, the back door.** Aeler scout who fixes things. Wits 4, with Ranged, Stealth and Craft at 3. He's been round the other side already, and he's mended the hinge. Without him they beat Vessk 22% of the time and not 64%. *He struggles* when he has to ask a stranger to take his word. *Next:* Athletics 3.

**Playing them.** Let whoever has the right door go first, and somebody else go next. Sarnai Protects whoever a big blow is aimed at, Dorrun marks a target, and Maren sings. All four wear Medium armor, which Body 2 is just enough to cast in.

**How they did.** Over 47 settings they reached the goal 97% of the time, as often as each place's own party grown to the same XP by a simple rule. They did it cleanly 68% of the time, and the locals 75%. Their worst places are Viterra, Himadri and the Inland Sea, at a little over half. Their people's ways, the Lethai Gifts and most of the spell list aren't simulated. Region DVs don't rise with Tier.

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
- **Prerequisites:** `PREREQUISITES` in `lib/talents.mjs` says what each talent asks for. The tests fail if a bundled sheet doesn't meet them, or has a talent that isn't listed, and a run warns about your own. A campaign won't buy a talent until its prerequisites are met.
- **Tactics:** `tactics.trip` makes a character Trip tough foes instead of attacking them. `tactics.fist: "open"` keeps a monk with Hard Hands II or III on the open hand. `tactics.snare` uses the hedge-witch's snare.
- **A plan:** for `campaign`, an ordered list of attributes, skills, gear and talents, each raised or bought once per mention.
- **A Patron's Gift:** give the character `Familiar` and set `tactics.gift` to true to wake it in front of tough foes, or `"ready"` to wake it before the fight. Set `patron` to `The Witness` for a Runekeeper who uses its Rites in talking scenes.
- **A fight:** a JSON file in `scenarios/` with `foes` as bestiary ids and counts. Add `players` if it isn't written for four.
- **A talent:** add its effect to `lib/fight.mjs` and its name to `lib/talents.mjs`. Until then a run lists it as "not simulated".

## What the numbers mean

They compare builds and rules. They don't predict a table. Both sides play simple, steady tactics, and players will do better by being clever.

- "Won" is by force. "Foe got away" is Vessk's ferry breaking loose. "Stalled" is 14 exchanges without an end.
- The GM spends Story Beats as they come, sometimes on a Shove, Disarm or named move, and pays the printed price. Each foe uses its own Follow-through and buys its Signature at most once. `gm.save` makes the GM hold Story Beats for the Signature, and `signatures: false` brings back the old free Shove or Disarm. The starters from *Follow-throughs by kind* are not simulated.
- With `--talk`, the best speaker spends every turn on one offer that covers the whole group, while the others keep fighting. The timer is 4, 6 or 8 by the highest TL.
- Not modeled: range bands and cover as positions, Setup, Assist, Aim by anyone but a Called Shot archer, psionics and most Patron Rites in a fight, witchcraft beyond the snare, Turn the Thread, Embodied Witchcraft and three Order techniques, mounted charges and the grid rules.

## A bargain on the ferry

Run these from the apps repository. Compare the same seeds and check the narration before interpreting the totals.

```bash
npm run playtest -- narrate -p red-thread -s vessk --parley offer --set Nan:tactics.knot=true --set Nan:tactics.thread=speaker
npm run playtest -- run -p monks -s vessk --parley accept --set Corvane:tactics.thread=danger
npm run playtest -- run -p red-thread -s bandits --talk
```

With `offer`, the party has already secured a signed release for the ferry. Vessk can have it if everyone gets ashore first. Obtaining the release happens offscreen. Use the longer early parley from Desperate. With `accept`, fight through phase one and begin the shorter parley next exchange. The crew holds fire during talks. Vessk can still spend a Beat to advance Cast Loose. Only one character may try Hold the Lines per exchange, even on a miss.

Two optional tactics require Craft of the Hedge.

- `knot=true` uses a nonspeaking witch's first ferry parley action for Knot of Favor. Each other nearby speaker gets one extra die once. The model assumes the knot stays tied.
- `thread=always` uses Turn the Thread on the first eligible roll below Dominant. Use `danger` for Desperate rolls, `speaker` for persuasion or omit it to disable. A blessing helps an ally argue or haul. A hex helps a PC attack or defend against a foe, including using Protect. One witch can help once per exchange. The GM gains one extra Beat unless the helped roll is a Success. The model approximates Near with the fight's away flag and assumes a usable sympathetic link. It skips Setup and area rolls.

`crooked-table` is a witch of Mab, a Daughter of the Cord and a Thorn of Malachai with a shield-bearer. It plays The Courtesy of Blades, Cord of Flesh, Widow's Measure by hand, The Hand That Collects (always for 2 Fatigue) and The Thorn Remembers. The Daughter works on the toughest foe, and the Thorn leaves her thorn in it. The GM never holds a foe back to starve the thorn. `tactics.curse` means she cursed the toughest foe before the fight, so its thorn starts at 2; nothing else about the curse is simulated, and its XP isn't counted. Try `--set Sive:tactics.curse=true`. Calling a Promise in, and what Knots cost when the session ends, are not simulated.

`mended-cup` is a witch who doesn't fight and three people who do. Against a tough foe Nettie lays The Borrowed Coat, then the Poppet, and hampers the foe it names every turn. She helps hold the lines on Vessk's ferry. A witch with the Burr or no hex lays The Quiet Hand once the Coat has gone and hampers the most dangerous foe with every turn left over. Nettie has Body 2 and medium armor for a reason: with Body 1 and light armor she spends much of the fight on the floor. A Partial counts as nothing, so the rites are slightly undersold. The Condition she takes for the Shame price is not simulated. Give her another hex with `--set Nettie:tactics.hex=burr` (or `road` or `breath`). The same setting works on any witch-monk, who carries the hex in her first blow in place of the hampering Working, without its XP being counted. A thorn starts at 2 in a foe who bears the thorn-witch's own hex. The Long Road only matters to people out of reach, so fights undersell it. The Short Road only matters with `--approach`: a witch who has it lays it first, while anybody is still crossing. Add `--bands 2` for a longer way in. Give it to Nettie with `--swap "Nettie:-The Quiet Hand,+The Short Road"`. Running away isn't in the suite.

`barefoot-coven` is four witch-monks. With Embodied Witchcraft, a monk ties one hampering Quick Working (DV 3) into the first blow at a tough foe, if they have no Fatigue. If the blow lands they mark 1 Fatigue, the foe marks 1, and its next move costs 2 SB more. Hedge Gifts, Order rites and curses are not simulated. To see what the Thread adds:

```bash
npm run playtest -- -p barefoot-coven -s knights
npm run playtest -- -p barefoot-coven -s knights --set Ysolt:tactics.thread=danger --set Bram:tactics.thread=danger --set Hedy:tactics.thread=danger --set Tamsin:tactics.thread=danger
```

The ordinary `--talk` tactic sends the speaker to negotiate while allies keep acting. A settlement can come after bloodshed. Report bargains, force wins, escapes, stalls, wipes and Harm separately. Compare parties within the same scenario. The simulator does not price the release or follow the passengers after landfall.

### Invoker timing check

Run `node tools/playtest/invoker.mjs` from the apps root. The CSV compares 10,000 paired trials per tier and loadout. A bailiff removes two witnesses after one round. A companion's 6d DV 3 diversion buys a second round on a Hit. In this scene a Hit saves one witness and +1 Effect covers both. The table counts full rescues only. Base has neither talent, efficient has Efficient Invocation, resonant has Symbol Resonance, both combines them, and fourSymbols adds Crack the Seal Mastery and a fourth Symbol.

Use Controlled, Tier + 4 dice, and the highest available Rite (Low, Standard, then High). Listed costs are 1, 1 and 2. Cast through the same Patron, with no rivals, no Boons and no emergency cracks. The caster knows the deadline before starting. Only completed rolls generate costs and SB in the table. The script checks multi-Symbol cracking separately. This measures timing and resource pressure with illustrative builds, without XP matching or a complete fight.

### Parallel jobs during regional crises

Run from the apps repository root with Node. No database or client build is needed.

```sh
node tools/playtest/run.mjs viterra -p schools --seed 1
node tools/playtest/regional-cover.mjs 1000 theona,viterra schools,intro
node tools/playtest/regional-cover.mjs 300 > regional-cover.jsonl
```

The comparison runs both policies for each seed. The default roster is the four-person parties with an 80 XP budget plus intro (Dorrin, Corvane, Tamsin and Ilse). The optional second and third arguments select comma-separated regions and parties. Results are counts per pairing. Aeler and Mistlands have no separate clean result. Each region keeps its own ending conditions. A seed fixes the opening hand. Extra rolls change the subsequent random sequence.

At selected crises the GM can spend one banked SB on a local threat. A different available party member can take a job alongside the lead, such as escorting a Viterran witness or holding a passage for Theonan mourners. One attempt per phase. No job if nobody qualifies or the bank is empty. The simulator chooses the best relevant attribute plus skill after wounds and fatigue, requiring at least four. It excludes absent characters, Harm 3 and anyone explicitly committed to the simultaneous task. Jobs use no Boons and add no scene. Force and skirmishing use DV 4 and generate one extra SB on a non-Hit for noise. Other jobs use DV 3. Rolled SB enter the regional pool. A Hit improves the lead's Position one step, a Partial holds it steady, and a Miss worsens it one step. These are simulator assumptions for a GM ruling. They never award a verdict or resolve the main objective directly.

Individual runs expose contributions with helper, lead, phase, target, action, outcome, Position shift, rolled SB and noise. Aggregate regional results report coverAttempts, coverHits, coverMisses and coverSB per adventure. The GM spends one SB per attempt, and may spend another on a later alarm. The comparison also totals individual helpers. A Hit records a Position assist, not proof that an outcome was reversed. Pass { cover: false } to a region function for the previous behavior.

### Consequences in later phases

A successful job can also protect its objective once in a later phase of the same adventure. The first eligible earlier Hit is consumed when a specific consequence would occur. In Viterra a returning witness corroborates a Partial in an equity hearing before a bond is called. This cannot resolve a question of precedent, a duel or a bribe. In Theona a mourner guards a candle. In Sihai a duplicate preserves one slip. Each region chooses its own trigger. Unused opportunities expire at the end of the adventure.

A noisy breach or skirmish leaves a risk. At a later crisis the GM can spend one available SB to bring the watch or reinforcements. That reaction takes the phase's job slot and worsens the lead's Position one step. It cannot repeat for the same incident. Records attach the reason and later phase to the original job. Subtract both attempts and alarms from generated SB for net job-related SB. The simulator uses no extra player-facing tracker.

From the apps root run these examples to see a witness return, replay pursuit and compare the two policies.

```sh
node tools/playtest/run.mjs viterra -p good-behavior --seed 1
node tools/playtest/run.mjs zakov -p schools --seed 4
node tools/playtest/regional-cover.mjs 300 '' '' immediate > consequences.jsonl
```

The fourth argument selects the comparison baseline. The default `original` disables jobs. Use `immediate` to retain jobs and suppress later consequences only, equivalent to passing `{ followUp: false }` to one region. The after column always includes both. FollowUps and alarms are counts of resolved later events, attributed to the original helper. Do not infer a saved adventure from each event.

### Martial encounters

From tools/playtest run these commands.

```sh
node run.mjs narrate -p gatewrights -s knight --approach rough --drilled --screen
node martial.mjs
```

- `--approach open|rough` puts melee strikers, rogues and protectors one band short of striking distance. Heavy weapons begin in reach and still need Set. Bows have a clear shot. Ordinary rough ground takes two Moves. The slow policy Defends on the first turn. Battlefield Footwork lets a character with Body 3+, Athletics 2+ and Melee or Ranged 2+ move in and act immediately. Moving spends the opportunity to Observe. This models a single approach. It does not track a map, flanking, blocked doors or hazards.
- `--drilled` lets two or more guards or knights call one visible target in reach per exchange for a paid ordinary attack. Wounds, fatigue, light protection, weaving and loss of footing or weapon attract attention. Other attacks use normal selection.
- `--screen` asks protectors to anticipate that choice and spend their Action on Protect. An interception consumes the screen. The normal Protect roll decides the counterattack.
- In all modes a wizard without Battlemage spends an Action weaving before a strike. A Battlemage can strike immediately. This is a timing model for the wizard role, without automatic interruption on a hit.

The benchmark uses Kwame, Yesk, Ilse and Maud with seeds 1–1000 per row. Ordinary, drilled and screen add tactics in sequence. Open, slow and trained use both tactics and vary the approach. Slow disables Footwork. Trip adds repeated Trip attempts by Yesk against tough foes. Sword and swordSlow swap his heavy weapon for a medium weapon, with and without Footwork for the whole party. Fall means at least one party member fell. Calls and Trips are means per fight. The final table samples 10,000 first rolls per cell using illustrative attribute and skill progressions. It excludes resources, armor, Observe and talent bonuses. These are accuracy checks only.

### What trained opponents spend for

Run `node tactics.mjs` for paired comparisons or `node run.mjs narrate -p gatewrights -s lance-road` for one example. Both new scenarios enable drilled tactics. Existing scenes accept `--drilled` for comparison.

- In `watch-gate`, one Hold the Line payment covers visible attempts to cross that guard's lane in the exchange. A stopped melee fighter can still strike the guard. Patrol Training discounts spotting at this watched gate. Outnumbered guards ring an accessible bell for 1 SB per tick. Four ticks bring two guards. Set `bell: false` to model a cut rope.
- In `lance-road`, a bow user starts at Far while companions hold the front. The mounted knight saves 3 SB for a clear lane, announces the target, and commits to the approach. At the end of the following exchange, resolve the warning without another payment. The target normally Defends. Compare `chargeResponse: 'ignore'`, nearby `cover: true` at the cost of the shot, or `lane: false` from the outset. The scene provides one approach from Far.
- Along the road, outnumbered bandits check Cowardly. Two can Pile On an unscreened opponent. A leader can spend 1 SB for grit and 2 for a sword cut against a defending target. The grit affects one defense die. Rally can bring a fleeing bandit back.
- These are policies for particular situations. They grant no new spending limits. The simulations use abstract distance, a shared GM budget and combat outcomes. Arrest via Grapple, the terms of a duel, safe passage, withdrawal with loot and the Varkh squad remain table adjudications. A far target is approximated by weapon type. The model does not track each soldier's position.

The tactics CSV uses 1,000 seeds per row. Success and Fall are fractions. The remaining numeric columns are mean uses per fight, including the number of times the reserve arrived. A warned rider can be defeated before impact.
