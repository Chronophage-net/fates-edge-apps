// Shelf descriptions for the Docs library, keyed like DOC_METADATA in
// generate-manifests.js ("subdir/file", or the bare filename at the docs
// root). generate-manifests.js merges these in; a description already set in
// DOC_METADATA wins. Translations are described in their own language.
//
// The app repo ships only the core documents. The rest are laid over data/
// by the Docs site build, so most keys here match files that exist only in
// that build. tests/content/doc-descriptions.test.js checks, against the
// full library, that every listed document has a description.

export const DOC_DESCRIPTIONS = {
  // ── Core books ──────────────────────────────────────────────────
  'srd/index.html': "The core rules, chapter by chapter: the resolution loop, character creation, combat, magic, followers, travel, and running adversaries. Marked rules are CC BY-NC-SA 4.0. Setting material remains reserved.",
  'players-guide/index.html': "Playing Fate’s Edge from a first character to a long campaign: creation, core mechanics, talents, magic, advancement, assets and followers, downtime, gear and crafting, and the world’s regions.",
  'gm-guide/index.html': "Running Fate’s Edge: core procedures, campaigns and timers, Story Beats and resources, magic and backlash, building a campaign from a region, and an at-a-glance appendix.",

  // ── World ───────────────────────────────────────────────────────
  'amaranthine/index.html': "The core setting book, told by three travelers: the Amaranthine Sea and northern shores, the Northern Reaches, the Eastern Dolmis, the Spaces Between, and twelve tales to run.",
  'complete-worldbook/index.html': "A gazetteer of the known realms in four voices: the Amaranthine Sea, the north, the Valewood, Akilan, the Way of Silk, Dhahara and the Brass Coast, the Eastern Realms, and the roads between.",
  'kingdoms-of-brass/index.html': "Follow Govind from the pepper auctions of Dhahara to the Himadri mines. Includes a bestiary, twelve tales and two longer adventures.",
  'way-of-silk/index.html': "Join Sarnai on the caravan roads of five peoples. Includes the wagon court, a bestiary, twelve tales and two longer adventures.",
  'southern-realms/index.html': "Travel Akilan with Kofi through the canal kitchens, walking cities and silk crossings. Includes a bestiary, twelve tales and two longer adventures.",
  'eastern-realms/index.html': "Sihai, Nihori, and Ayokha, framed by a censor’s report: their peoples and monastic orders, the Seven Bell Court, eastern equipment, gateways and travel, and tales to run.",

  // ── Quickstarts and other games ─────────────────────────────────
  'quickstart/Fates_-_Edge_-_-Quickstart.html': "Everything needed to run a one-shot tonight: the core loop, Boons and Story Beats, a five-minute character, pre-generated characters, and fast table safety.",
  'quickstart/Fates_-_Edge_-_-Campfire_Mode.html': "One dice roll for everyone: an index-card character, the resolution loop, and expansion packs for mixed tables where a child and a veteran play side by side.",
  "quickstart/Kon'reh-_-Quickstart.html": "Learn Kon’reh on one page: a two-player strategy game on an 8×8 board, where capturing the enemy Blue starts a race to plant a banner in its home corner.",
  "konreh/Kon'reh-_-The-_-Definitive-_-Guide.html": "The full Kon’reh rulebook: core rules, illegal moves, notation, strategy and training, the six Schools, and playing it in the web client.",
  'tollveil/Toll-_-Veil-_-The-_-Definitive-_-Guide.html': "A trick-taking game for three to five players with a standard deck: bid your tricks, spend two markers, play for a wager, and hear tales from the Smokey Table.",

  // ── Resources ───────────────────────────────────────────────────
  'resources/Fates_-_Edge_-_-Essentials.html': "The Essential Guide: the core loop, Boons and Story Beats, Fatigue and Harm, safety tools, Session Zero, and character creation with pre-generated characters.",
  'resources/Reading-Guide.html': "Where to start in the library: what to read before a first session, where the setting lives, how the rules books fit together, and a GM’s preparation route.",
  'resources/Fates_-_Edge_-_-Game_-_Master_-_Screen.html': "A printable GM screen: the action loop, outcomes, Position and DV, Story Beat spends, timers, Boons, and the order for resolving a hit through armor, Fatigue, and Harm.",
  'resources/Fates_-_Edge_-_-First-_-Play-_-Kit.pdf': "A printable first session for 2–5 players and a GM: rules reference, ready-made characters, and The Last Ledger, a 60–90 minute escape from the besieged Silk Coin guildhall.",
  'resources/Fates_-_Edge_-_-Player-_-Sheets.pdf': "Printable character sheets: the character, company and Bonds, field and conflict, intrigue and influence, and a sheet for each magical path from free casting to monastic practice.",
  'resources/Fates_-_Edge_-_-Annotated_-_Play_-_Session.html': "A simulated session with every rule called out as it happens: one GM and four very different players break into a steward’s reliquary in Silkstrand.",
  'resources/Fates_-_Edge_-_-Annotated_-_Play_-_Session_-_-Epic_-_Tier.html': "The same table six years later at Tier IV: why Boons dry up, and how Assets, Followers, Patrons, and Bonds take over the economy.",
  'resources/Fates_-_Edge_-_-Epic-_-Play.html': "Campaigns at Tier IV and beyond: systemic pressure, an optional campaign turn, escalation without inflation, and building a legacy through institutions.",
  'resources/Fates_-_Edge_-_-Sample_-_Playthrough_-_-The_-_Broken_-_Caravan.html': "A worked example of travel play: three characters cross Acasia on a travel deck and face a bridge dispute, a hidden threat, and an escape.",
  'resources/Adversary-Resolution.html': "A short table aid on Setup actions: when a Setup needs a roll, why repeated Setups don’t stack, and how a Setup differs from Assist.",
  'resources/Fates_-_Edge_-_-The-_-Paper-_-Table.html': "Play without dice: a printable d10 spinner, methods that need no spinner, a two-spin table for any pool, and paper trackers for timers, Boons, Story Beats, Harm, and Fatigue.",
  'resources/Paper-Import-Reference.html': "The format for typing characters and sessions from paper into the web client’s Import from Paper tool, with examples and the accepted values.",
  "resources/Fates_-_Edge_-_-Playing-_-and-_-Running-_-Fate's-_-Edge.html": "A guide to the Fate’s Edge web client: creating and joining a campaign, the interface, rolling and tracking, GM tools, an example session, and an FAQ.",
  'Fates_-_Edge_-_-The-_-Invokers-_-Guide.html': "The Patrons as the Thepyric schools see them: what a Patron is, invoking a Rite at the table, the Triune and its three Orders, and the Patrons beyond it.",

  // ── Adventures and expansions ───────────────────────────────────
  'adventures/Fates_-_Edge_-_-The-_-Jamba-_-Tree.html': "Tier II–III · 4–6 sessions. Monsoon corsairs race rival crews from the Brass Coast to an uncharted island for a fruit every coast tells stories about. Each PC trusts a legend that is only half true.",
  'adventures/Fates_-_Edge_-_-When-_-the-_-Bell-_-Rang-_-Upward.html': "Tier IV–V. Three curious e’tehn have carried a bell-ringer and two villagers to an abandoned observatory. Built for rescue, misdirection, and escape; a fight is an epic undertaking.",
  'expansions/Fates_-_Edge_-_-The-_-Drowned-_-Athanor.html': "A Thepyric supplement for Invokers and witches: the god-forms of drowned Astroegro, the Faculty of Drowned Studies, and the Sisters of the Black Athanor.",
  'expansions/Fates_-_Edge_-_-Solo-_-Play.html': "Play alone or without a GM using the SRD, a d10 oracle, card readings, and procedures for spending Story Beats and running adversaries.",
  'expansions/Fates_-_Edge_-_-Expanded-_-Solo-_-Play.html': "Take a lone hero on the Long Road, use regional decks and the Crown Spread, or play through the solo adventure Seven Bells.",

  // ── Anthology ───────────────────────────────────────────────────
  'anthology/Fates_-_Edge_-_-Tales-_-of-_-the-_-Threshold.html': "21 tales for telling aloud, each with a running time and an object to hook a session, from hearthside stories to The Justicar’s Judgment at Thornwood.",
  'anthology/Fates_-_Edge_-_-The-_-Hearth-_-Cord.html': "22 tales gathered by Dusana of the Raven Road, one for nearly every region and people, to read aloud when the party arrives somewhere new.",
  'anthology/Fates_-_Edge_-_-The-_-Frost-_-and-_-the-_-Hollow.html': "Ten northern tales gathered by Dusana, with Matron Alfiya’s disputed essays on the Ninth and the customs of the northern roads.",
  'anthology/Fates_-_Edge_-_-The-_-Salt-_-and-_-the-_-Silk.html': "18 tales from the salt ports, the eastern waters, and the monsoon courts, with customs tables for the southern and eastern roads.",
  'anthology/Fates_-_Edge_-_-The-_-Weight-_-of-_-the-_-Unpaid.html': "Tales of duty, debt, and confession, from street tales of the uncounted to the long siege tale The Road to Rouen, with a Dust Cycle generator.",
  'anthology/Fates_-_Edge_-_-The-_-Concordance-_-Fragments.html': "Ten documents to hand players as props rather than read aloud: registers, sworn accounts, a vizier’s memorandum, letters, and Fenwood’s confession.",
  'anthology/Fates_-_Edge_-_-The-_-Bitter-_-Root.html': "Stories of hedge-witches and the covens’ road, from the women who wash the dead to the Weaver’s Promise.",
  'anthology/Fates_-_Edge_-_-The-_-Book-_-of-_-Air-_-Mist-_-Alder-_-Thorn-_-and-_-Mirror.html': "A Thepyrgos scribe’s exasperated report on four threshold cultures of the northern and eastern shores, told as debts owed to stone, fog, root, and silence.",

  // ── Novels and novellas ─────────────────────────────────────────
  'novels/Fates-_-Edge-_-Long-_-Form-_-Readers-_-Guide.html': "Where to begin with the novels: reading orders for every series, a synopsis of each book, and a spoiler section with family trees, chronology, and essays.",
  // The Riarhin Cycle
  'novels/Fates_-_Edge_-_-The-_-Last-_-Blade.html': "The Riarhin Cycle I. A pursuit takes Riarhin and Elyas from Tarlington to the Acasian roads and the Ykrul steppe.",
  'novels/Fates_-_Edge_-_-The-_-Thread.html': "The Riarhin Cycle II. Riarhin, Na’ar, and Aryka follow a documentary trail into Serafine’s Silkstrand.",
  'novels/Fates_-_Edge_-_-The-_-Weight-_-You-_-Carry.html': "The Riarhin Cycle III. Sea adventure and a southern expedition lead from Sada’s Taharkan commission into ancient waterworks and a pursuit through a storm-bound city.",
  'novels/Fates_-_Edge_-_-The-_-Face-_-You-_-Bear.html': "The Riarhin Cycle IV. Riarhin returns through Valora and visits Bea’s Rocke kin in Ubral. Years later a message draws her south again.",
  'novels/Fates_-_Edge_-_-The-_-Names-_-You-_-Take.html': "The Riarhin Cycle V. In Theona, Riarhin gathers a company and accepts a commission entangled with a marriage, a fleet, and a contested peace.",
  'novels/Fates_-_Edge_-_-The-_-Harvest-_-of-_-Leaves.html': "The Riarhin Cycle VI. Riarhin’s company brings the skills they gathered in Theona to bear on a commission in Valora.",
  'novels/Fates_-_Edge_-_-The-_-Bones-_-of-_-Empire.html': "The Riarhin Cycle VII. Riarhin and Saikou cross Dhahara toward the Himadri, pursued by rival claimants to their burden, through river ambushes and dangerous temple machinery.",
  'novels/Fates_-_Edge_-_-The-_-Bridge-_-Born.html': "The Riarhin Cycle VIII. An invitation to a family gathering takes Riarhin back toward the Valewood and the people who remember her there.",
  'novels/Fates_-_Edge_-_-The-_-Kept-_-Place.html': "The Riarhin Cycle IX. A safe-conduct lets Riarhin back into Valora, where what she may do and what the household expects of her are two different questions.",
  'novels/Fates_-_Edge_-_-The-_-Seed-_-of-_-Ruin.html': "The Riarhin Cycle X. An Oracle’s evidence draws Riarhin, a Sumwright, and a lantern-warden toward the Valewood’s beautiful, damaged ancient workings, and into body horror.",
  'novels/Fates_-_Edge_-_-The-_-Howling-_-Ice.html': "The Riarhin Cycle XI. A northern sea-saga of feuding halls, fierce weather, unlikely companions, and a rescue into the ice.",
  'novels/Fates_-_Edge_-_-The-_-Toll-_-of-_-the-_-Dead.html': "The Riarhin Cycle XII. In the Mistlands, a young ward-maker offers protection beyond the bell-line, while missing carriers draw Riarhin into the Direwood.",
  'novels/Fates_-_Edge_-_-The-_-Mist-_-Walker.html': "The Riarhin Cycle XIII. The road beyond the Direwood leads into Obishaal, where Riarhin needs people who know the country and have business of their own.",
  // The Belworth histories and war
  'novels/Fates_-_Edge_-_-The-_-Widows-_-Hand.html': "The Belworth histories. Elianor’s marriages, the settlements, and the difference between acknowledged descent and rumor.",
  'novels/Fates_-_Edge_-_-A-_-Roll-_-of-_-the-_-Fallen.html': "The Belworth histories. Alaysha Renard’s family history, its records, and the inheritance carried into the royal household.",
  'novels/Fates_-_Edge_-_-Count-_-Your-_-Exits.html': "The Belworth histories. Veralyn, Jaennis, Tylan, and Elyas grow up together at Tarlington, where friendship meets succession politics.",
  'novels/Fates_-_Edge_-_-Paget.html': "The Belworth histories. Vaelrie’s letters to Jaennis follow an Adrian household into the opening war.",
  'novels/Fates_-_Edge_-_-The-_-Belworth-_-War-_-Part-_-I-_-Tributary.html': "The Belworth War, Part I. The northern campaign, the Belworth rebellion, Fairport, and Jaennis’s court converge in a war with many centers.",
  'novels/Fates_-_Edge_-_-The-_-Belworth-_-War-_-Part-_-II-_-Estuary.html': "The Belworth War, Part II. Ouen, Cedric, Elyas, and Seniro face the household and military costs of bringing the war to an end.",
  'novels/Fates_-_Edge_-_-The-_-Blood-_-in-_-the-_-Fold.html': "After the Belworth War, Elyas and Lyra hear the petitions that reach Veralyn’s court, where a road that looks like good news in the accounts looks different to the household it passes.",
  // Silkstrand and the Velvet Court
  'novels/Fates_-_Edge_-_-Blood-_-and-_-Silk.html': "The Silk Coin. Sariel, Kestra, and Elena leave the Dye Yards for the road and learn to scout, fight, and hear one another call a retreat.",
  'novels/Fates_-_Edge_-_-Beyond-_-Millhaven.html': "The Silk Coin. The young company’s first commission takes them west to a damaged bridge and a disputed crossing, where repair and negotiation set the stakes.",
  'novels/Fates_-_Edge_-_-The-_-Brass-_-Gate.html': "The Silk Coin. A letter about sickness in the west calls the five from their Millhaven home to Castra Ferrum, a city with a new ceremony at its gate.",
  'novels/Fates_-_Edge_-_-Silk-_-and-_-Velvet-_-The-_-Crimson-_-Masque-_-The-_-Silk-_-Coin.html': "The Silk Coin, decades on. Back in Silkstrand to help a woman trapped in another person’s body, they meet the Countess’s Irregulars; the Masque from the Coin’s side.",
  'novels/Fates_-_Edge_-_-The-_-Lady-_-Under-_-the-_-Waves.html': "Lyra’s Silkstrand trilogy I. Maeron offers Lyra a place at his table and help with the healing Gyllan taught her; the Salt Prince has work for a merchant who can keep boats moving.",
  'novels/Fates_-_Edge_-_-The-_-House-_-of-_-Borrowed-_-Voices.html': "Lyra’s Silkstrand trilogy II. Tesset and Lyra see the same arrangements from opposite sides of an employer’s desk, and Ada needs people willing to search for a missing man.",
  'novels/Fates_-_Edge_-_-The-_-Harbor-_-of-_-Knives.html': "Lyra’s Silkstrand trilogy III. With Zakovian interests pressing on the harbor, Lyra wants a place in Silkstrand nobody can take away. Vaska Rell knows what that costs.",
  // The Countess's Irregulars
  'novels/Fates_-_Edge_-_-The-_-Gilded-_-Heist.html': "The Countess’s Irregulars I. A gala, a ledger, and the first commission for the Velvet Countess, for five Silkstrand criminals with excellent preparations and difficult appetites.",
  'novels/Fates_-_Edge_-_-The-_-Grumbling-_-Vault.html': "The Countess’s Irregulars II. A mountain vault, and Durin, a guide the crew must take turns looking after.",
  'novels/Fates_-_Edge_-_-The-_-Carnival-_-of-_-Broken-_-Dreams.html': "The Countess’s Irregulars III. A carnival commission tests the difference between a workable exit and someone’s willingness to take it.",
  'novels/Fates_-_Edge_-_-The-_-Memory-_-Merchants-_-Labyrinth.html': "The Countess’s Irregulars IV. Ilaro follows an investigation through a trade in recollection, while Rosceline nears the end of her bargain for Sarem’s book.",
  'novels/Fates_-_Edge_-_-Silk-_-and-_-Velvet-_-The-_-Crimson-_-Masque.html': "The Countess’s Irregulars V. A disputed mask brings the crew up against the surviving Silk Coin company, whose companion novel tells the same crisis.",
  'novels/Fates_-_Edge_-_-No-_-Berth-_-for-_-Thieves.html': "The Countess’s Irregulars VI. All five knowingly steal Lyra’s silver-carrying cutter for a private buyer, for the fee and a success of their own.",
  // The Lerris trilogy
  'novels/Fates_-_Edge_-_-Whispers-_-in-_-the-_-Stacks.html': "The Lerris trilogy I. Markus and Lerris Fenwood encounter dangerous scholarship in Thepyrgos, and university life becomes a struggle to get out.",
  'novels/Fates_-_Edge_-_-The-_-Ninth-_-Proof.html': "The Lerris trilogy II. Markus follows his brother back into the work of Thepyrgos; they have different reasons for wanting to know what its scholars found.",
  'novels/Fates_-_Edge_-_-Whispers-_-in-_-the-_-Tunnels.html': "The Lerris trilogy III. A visit to a difficult host in Asselin is followed by an expedition beneath Aeler.",
  // Saikou and Lerris
  'novels/Fates_-_Edge_-_-The-_-Doors-_-He-_-Holds.html': "Saikou, sailing home to Kassamira, opens three casebooks: a mine warning in Vent-Deep, a hungry girl in Port Shed, and a possession inquiry in Ecktoria.",
  'novels/Fates_-_Edge_-_-The-_-Hunger-_-That-_-Answers.html': "Saikou and Lerris I. A dockyard guard tries to eat a door hinge and a missing metalworker’s tools turn up for sale; both lead to a respected house of meals and apprenticeships.",
  'novels/Fates_-_Edge_-_-The-_-Kindness-_-of-_-Spiders.html': "Saikou and Lerris II. Three people are found cut open in nine days, and the victims’ lives lead toward a convalescent house above the harbor.",
  'novels/Fates_-_Edge_-_-The-_-Ninth-_-Stitch.html': "Saikou and Lerris III. Three stitched figures cross the Shoreless Bay to find the governor who commissioned them, and the trail leads into Ameria, where the dead are saved by having their names said aloud.",
  // Companion novellas and collections
  'novels/Fates_-_Edge_-_-No-_-Bruises.html': "Companion novella. Madam Serafine tells her own rise in Silkstrand.",
  'novels/Fates_-_Edge_-_-The-_-Widows-_-Walk.html': "Companion novella. A contested telling of Zawadi and Idriss, and of the grain agreements behind Sada’s commission in The Weight You Carry.",
  'novels/Fates_-_Edge_-_-The-_-Diwan-_-of-_-Roads.html': "Companion novella. Safiya al-Fhara’s long leaf follows travel, literacy, possession, and the meanings of the documents that survive.",
  'novels/Fates_-_Edge_-_-The-_-Daughter-_-of-_-Ahakar.html': "Companion novella. A survivor’s telling of Ashaani erasure, a borrowed household, and the struggle to keep a name.",
  'novels/Fates_-_Edge_-_-The-_-Road-_-Kept-_-No-_-Prints.html': "Companion novella. Dusana’s caravan enters Ash-Fenn: a road into the setting’s communities, its hospitality, and its unease.",
  'novels/Fates_-_Edge_-_-The-_-Things-_-That-_-Carry-_-Us.html': "Six Akilan novellas from Oshiira to the Crimson Valley: a grain measure, a captive spirit, a city’s machinery, a journey of hospitality, a grove’s demands, and a return.",
  // Standalone novels
  'novels/Fates_-_Edge_-_-The-_-Bell-_-That-_-Counts-_-to-_-Nine.html': "On the Linn coast a road has to survive a winter, and a clerk, her skald mother, and her young daughter disagree about what a community needs to remember.",
  'novels/Fates_-_Edge_-_-The-_-Guest-_-Who-_-Brought-_-Death.html': "In Ubral, Brin Dorn has two households to seat at her wedding before a guest’s death turns her attention elsewhere.",
  'novels/Fates_-_Edge_-_-What-_-the-_-Mountain-_-Keeps.html': "Aevra, a passage mason, and her surface-raised cousin Drevik venture into the Under Realms, a survival story told at a household’s scale.",
  'novels/Fates_-_Edge_-_-The-_-Serpents-_-Coil.html': "Comic sword and sorcery: James Dravik, Korvash, and Szik take a father’s money to bring his daughter home from Midh Ahkaz, which offers James everything he thinks he deserves.",
  'novels/Fates_-_Edge_-_-What-_-the-_-Water-_-Kept.html': "At the Lotus Gate in Heugen, Mirrah cuts new names into glass for people who drank from the wells, as a host from the Covenant approaches with writs in their old names.",
  'novels/Fates_-_Edge_-_-The-_-Jamba-_-Tree.html': "A warm sea adventure: Nadira and Captain Devika Sarang sail the monsoon east for the fruit of a legendary tree, with a crew raised on different versions of its story.",
  'novels/Fates_-_Edge_-_-The-_-Weepers.html': "A small company of hired players is engaged to play Braedyn Fenwood for his own family, who turn out to be a larger and livelier audience than anyone promised.",
  'novels/Fates_-_Edge_-_-A-_-Good-_-Likeness.html': "In Marcott, the Weepers are hired to play a hide merchant’s last supper for his widow while his son sits in irons for the death. Rehearsing the fall, they find it doesn’t go the way everyone swears it did.",
  'novels/Fates_-_Edge_-_-The-_-Second-_-Funeral.html': "In Thepyrgos, an old woman wants a second funeral for the brother the sea took when they were children. He is still in the house, and still asking for her.",
  'novels/Fates_-_Edge_-_-At-_-Their-_-Pleasure.html': "A comedy told partly as an invoice: a Silkstrand shoe magnate has ordered six husbands to walk at her funeral, and the real ones would all like a place.",
  'novels/Fates_-_Edge_-_-The-_-Surviving-_-Company.html': "At a tile kiln an army has passed through, a girl of sixteen left in charge of twenty children asks three strangers to help bury her brother, and then to play him.",
  'novels/Fates_-_Edge_-_-The-_-Price-_-of-_-Applause.html': "In Ecktoria, Senn comes to bury the woman she never stopped quarreling with, and finds the bank paying for the funeral has plans for the mourners’ street.",
  'novels/Fates_-_Edge_-_-The-_-Weepers-_-Anthology.html': "Six stories of a company of players for hire along the Upper Amaranthine, among them a second funeral in Thepyrgos, a disputed bill in Silkstrand, and applause for sale in Ecktoria.",

  // ── Español ─────────────────────────────────────────────────────
  'es/Documento-de-referencia-del-sistema.html': "La entrada al SRD: inicio rápido, principios básicos y mecánica básica, con enlaces a los capítulos de la edición inglesa.",
  'es/Inicio-rapido.html': "Todo lo necesario para una partida esta misma noche: el bucle básico, Favores y Golpes de la Historia, un personaje en cinco minutos, pregenerados y seguridad en la mesa.",
  'es/Guia-esencial.html': "La Guía esencial: el bucle de resolución, Favores y Golpes de la Historia, Fatiga y Daño, herramientas de seguridad, la Sesión Cero y la creación de personajes.",
  'es/Jugadores-01-Inicio-rapido.html': "Guía del jugador, capítulo 1: lo que necesitas para jugar, el bucle básico en 60 segundos, los dados, la DV, la Posición, el resultado y un ejemplo.",
  'es/Jugadores-02-Creacion-de-personajes.html': "Guía del jugador, capítulo 2: la creación de personajes paso a paso, del concepto al equipo, con patrón, recursos, vínculos y ejemplos.",
  'es/Jugadores-03-Mecanicas-basicas.html': "Guía del jugador, capítulo 3: el bucle de 90 segundos, dados y DV, la Matriz de Resultados, Favores, Posición, SB, Daño y Fatiga, iniciativa y armas.",
  'es/Jugadores-19-Referencia-rapida.html': "Guía del jugador, referencia rápida: herramientas del jugador y una referencia de los sistemas mágicos.",
  'es/DJ-02-Procedimientos-basicos.html': "Guía del DJ, capítulo 3: cómo pensar la partida, el tiempo narrativo, el ciclo de resolución, Posición y DV, ejemplos y el riesgo como motor del drama.",
  'es/DJ-A-Tablas-de-referencia.html': "Guía del DJ, referencia de un vistazo: tablas básicas, reglas opcionales y herramientas tácticas, barajas y magia, y la pantalla del DJ en una página.",
  'es/DJ-E-Seguridad-e-inclusion.html': "Herramientas de seguridad e inclusión para la mesa. Traduce una versión anterior; el original inglés está ahora en la introducción de la Guía del DJ.",
  'es/DJ-I-Sesion-cero.html': "La lista de comprobación de la Sesión Cero, para imprimir. Traduce una versión anterior; el original inglés está ahora en la introducción de la Guía del DJ.",

  // ── Deutsch ─────────────────────────────────────────────────────
  'de/System-Referenzdokument.html': "Der Einstieg ins SRD: Schnellstart, Kernprinzipien und Kernmechanik, mit Links zu den Kapiteln der englischen Ausgabe.",
  'de/Schnellstart.html': "Alles für eine Runde noch heute Abend: der Grundablauf, Gunsten und Story-Beats, ein Charakter in fünf Minuten, vorgefertigte Charaktere und Sicherheit am Tisch.",
  'de/Wesentliche-Regeln.html': "Die wesentlichen Regeln: Auflösungszyklus, Gunsten und Story-Beats, Erschöpfung und Schaden, Sicherheitswerkzeuge, Sitzung Null und Charaktererstellung.",
  'de/Spieler-01-Schnellstart.html': "Spielerhandbuch, Kapitel 1: was ihr zum Spielen braucht, der Grundablauf in 60 Sekunden, Würfel, DV, Position, Ergebnis und ein Beispiel.",
  'de/Spieler-02-Charaktererstellung.html': "Spielerhandbuch, Kapitel 2: Charaktererstellung Schritt für Schritt, vom Konzept bis zur Ausrüstung, mit Patron, Gütern, Bindungen und Build-Beispielen.",
  'de/Spieler-03-Kernmechaniken.html': "Spielerhandbuch, Kapitel 3: der 90-Sekunden-Ablauf, Würfel und DV, die Ergebnismatrix, Gunsten, Position, Story-Beats, Schaden und Erschöpfung, Initiative und Waffen.",
  'de/Spieler-19-Anhang-Schnellreferenz.html': "Spielerhandbuch, Schnellreferenz: Spielerwerkzeuge und eine Referenz der Magiesysteme.",
  'de/SL-02-Grundlegende-Ablaeufe.html': "SL-Handbuch, Kapitel 3: die Denkweise des Spiels, erzählte Zeit, der Auflösungszyklus, Position und Schwierigkeitswert, Beispiele und Risiko als Motor des Dramas.",
  'de/SL-A-Referenztabellen.html': "SL-Handbuch, Referenz auf einen Blick: Grundtabellen, optionale Regeln und taktische Werkzeuge, Deck- und Magiereferenz und der SL-Schirm auf einer Seite.",
  'de/SL-E-Sicherheit-und-Inklusion.html': "Werkzeuge für Sicherheit und Inklusion am Tisch. Übersetzt eine frühere Fassung; das englische Original steht jetzt in der Einleitung des SL-Handbuchs.",
  'de/SL-I-Sitzung-Null.html': "Die Checkliste für die Sitzung Null zum Ausdrucken. Übersetzt eine frühere Fassung; das englische Original steht jetzt in der Einleitung des SL-Handbuchs.",

  // ── Français ────────────────────────────────────────────────────
  'fr/Document-de-reference-du-systeme.html': "L’entrée du SRD : démarrage rapide, principes fondamentaux et mécanique centrale, avec des liens vers les chapitres de l’édition anglaise.",
  'fr/Demarrage-rapide.html': "Tout pour jouer une partie dès ce soir : la boucle de base, Faveurs et Points d’Histoire, un personnage en cinq minutes, des prétirés et la sécurité à table.",
  'fr/Guide-essentiel.html': "Le Guide essentiel : boucle de résolution, Faveurs et Points d’Histoire, Fatigue et Dommage, outils de sécurité, Session Zéro et création de personnage.",
  'fr/Joueurs-01-Demarrage-rapide.html': "Guide du joueur, chapitre 1 : ce qu’il faut pour jouer, la boucle de base en 60 secondes, les dés, la DV, la Position, le résultat et un exemple.",
  'fr/Joueurs-02-Creation-de-personnage.html': "Guide du joueur, chapitre 2 : la création de personnage étape par étape, du concept à l’équipement, avec patron, atouts, liens et exemples.",
  'fr/Joueurs-03-Mecaniques-completes.html': "Guide du joueur, chapitre 3 : la boucle de 90 secondes, dés et DV, la Matrice des Résultats, Faveurs, Position, Points d’Histoire, Dommage et Fatigue, initiative et armes.",
  'fr/Joueurs-19-Annexe-reference-rapide.html': "Guide du joueur, référence rapide : outils du joueur et référence des systèmes magiques.",
  'fr/DJ-02-Procedures-de-base.html': "Guide du MJ, chapitre 3 : penser la partie, le temps narratif, le cycle de résolution, Position et Valeur de Difficulté, des exemples et le risque comme moteur du drame.",
  'fr/DJ-A-Tables-de-reference.html': "Guide du MJ, référence en un coup d’œil : tables de base, règles optionnelles et outils tactiques, paquets et magie, et l’écran du MJ sur une page.",
  'fr/DJ-E-Securite-et-inclusion.html': "Outils de sécurité et d’inclusion pour la table. Traduit une version antérieure ; l’original anglais figure désormais dans l’introduction du Guide du MJ.",
  'fr/DJ-I-Session-zero.html': "La liste de contrôle de la Séance zéro, à imprimer. Traduit une version antérieure ; l’original anglais figure désormais dans l’introduction du Guide du MJ.",
};
