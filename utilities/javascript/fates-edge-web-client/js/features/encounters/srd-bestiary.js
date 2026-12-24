/**
 * The SRD bestiary: the adversary templates printed in the System Reference
 * Document (Running the Game → NPC Templates, and the Vessk worked example
 * under Boss Activations and Phase Changes).
 *
 * This is the floor of the shared bestiary. bestiary-registry.js serves it
 * only when nothing else has contributed a creature: no published library in
 * data/bestiary.json, no loaded adventure with a bestiary, no installed pack
 * with one. GM-authored creatures do not count; they sit beside it.
 *
 * It lives in code rather than data/ on purpose. The Docs site build lays the
 * published library over data/ and prunes files that drop off its allowlist;
 * a JSON file here could vanish in that pass and leave an empty app.
 *
 * Numbers follow the SRD. Where a template prints no Harm or Fatigue, the
 * value is read off its TL band, as "Filling In the Numbers" directs. Where a
 * template gives a TL range, the entry takes the TL its printed Resilience
 * requires and keeps the range in `tl_range`.
 *
 * Code: MIT. Generic template text: [SRD] CC BY-NC-SA 4.0.
 * Vessk and his distinctive description and named moves: [Setting].
 * Earlier CC grants remain in effect. See LICENSE.srd and LICENSE.proprietary.
 */

const SRD = { kind: 'srd', label: 'SRD' };

export const SRD_BESTIARY = Object.freeze([
    {
        id: 'srd-bandit',
        name: 'Bandit',
        category: 'humanoid',
        summary: 'Minion: a thug with a club, brave only in numbers.',
        tl: 2,
        key_attribute: 'Body',
        dice: 'Melee 2d (Body 2 + Melee 0), Ranged 2d (Wits 2 + Ranged 0)',
        harm: 1,
        fatigue: 2,
        armor: 0,
        resilience: '3 (standard)',
        gear: 'Club or short sword; leather scraps, no conversion.',
        specials: [
            { name: 'Cowardly', text: 'When a Bandit loses Resilience, or its side is outnumbered, the GM pays 1 SB or it flees. Pay at most once per Bandit per scene.' },
        ],
        sb_spends: [
            { cost: 1, name: 'Club', effect: 'One target within Near, Harm 1.' },
            { cost: 2, name: 'Pile On', effect: 'Needs two Bandits near the target. One hit, Harm 2.' },
            { cost: 1, name: 'Shove', effect: 'The target rolls Body + Athletics, DV 3. Miss: pushed one band or knocked Prone, GM’s choice. Partial: pushed one band, still standing.' },
        ],
    },
    {
        id: 'srd-guard',
        name: 'Guard',
        category: 'humanoid',
        summary: 'Standard: the competent professional on a wall or a gate.',
        tl: 3,
        key_attribute: 'Body',
        dice: 'Melee 4d (Body 3 + Melee 1), Athletics 4d (Body 3 + Athletics 1)',
        harm: 2,
        fatigue: 3,
        armor: 1,
        resilience: '3 (standard)',
        gear: 'Spear or short sword; leather.',
        specials: [
            { name: 'Patrol Training', text: 'Spotting a Hidden character costs 1 SB less while a Guard is placed to see them.' },
        ],
        sb_spends: [
            { cost: 1, name: 'Spear', effect: 'One target within Near, Harm 2.' },
            { cost: 1, name: 'Shove', effect: 'The target rolls Body + Athletics, DV 3. Miss: pushed one band or knocked Prone, GM’s choice. Partial: pushed one band, still standing.' },
            { cost: 1, name: 'Grapple', effect: 'The target rolls Body + Athletics, DV 3. Miss: Grappled, −1 die and can’t move apart until an action breaks it (DV 3). Partial: Grappled until the end of their next turn.' },
            { cost: 1, name: 'Hold the Line', effect: 'Until the next exchange, moving past the Guard needs Body + Athletics, DV 3. Partial: you get by and mark 1 Fatigue. Miss: you stop beside it.' },
            { cost: 1, name: '[TIMER] Raise the Alarm', effect: 'Tick Guards Incoming [4]. When it fills, two more Guards arrive.' },
        ],
    },
    {
        id: 'srd-cultist',
        name: 'Cultist',
        category: 'humanoid',
        summary: 'Minion: a believer in robes, dangerous when three chant together.',
        tl: 2,
        tl_range: '2–3',
        key_attribute: 'Wits',
        dice: 'Arcana 4d (Wits 3 + Arcana 1), Deception 4d (Presence 3 + Deception 1)',
        harm: 1,
        fatigue: 3,
        armor: 0,
        resilience: '3 (standard)',
        gear: 'Robes.',
        specials: [
            { name: 'Fanatic', text: 'Never flees, and is immune to fear effects from their Patron’s domain.' },
        ],
        sb_spends: [
            { cost: 1, name: 'Knife', effect: 'One target within Near, Harm 1.' },
            { cost: 2, name: '[CURSE] Ritual Chant', effect: 'Once per exchange. Needs three Cultists able to speak. One target within Near takes Harm 2 that ignores mundane armor. Defend applies, and Unweave can counter it at DV 3.' },
            { cost: 1, name: 'Martyr', effect: 'When a hit lands on an ally within Near, the Cultist takes it instead.' },
        ],
    },
    {
        id: 'srd-knight',
        name: 'Knight',
        category: 'humanoid',
        summary: 'Lieutenant: named, mounted, and in plate.',
        tl: 5,
        key_attribute: 'Body',
        dice: 'Melee 6d (Body 3 + Melee 3), Sway 5d (Presence 3 + Sway 2)',
        harm: 3,
        fatigue: 3,
        armor: 3,
        resilience: '8 (advanced)',
        gear: 'Plate.',
        specials: [
            { name: 'Mounted', text: 'A mounted Knight can use Lance Charge.' },
        ],
        sb_spends: [
            { cost: 2, name: 'Longsword', effect: 'One target within Near, Harm 3.' },
            { cost: 1, name: 'Shove', effect: 'The target rolls Body + Athletics, DV 3. Miss: pushed one band or knocked Prone, GM’s choice. Partial: pushed one band, still standing.' },
            { cost: 2, name: 'Disarm', effect: 'A weapon user rolls Body + Melee or Wits + Ranged, DV 3. Miss: the weapon lands one band away. Partial: it falls at their feet.' },
            { cost: 2, name: 'Challenge', effect: 'Once per scene. The target rolls Spirit + Endurance, DV 4. Miss: their next action must be against the Knight. Partial: it is one Position step worse if it isn’t.' },
            { cost: 3, name: 'Lance Charge', effect: 'Mounted only. Name a target the Knight can reach from Far. Next exchange, threaten Harm 4 if the path is still open. Pay only on the warning.' },
        ],
    },
    {
        id: 'srd-bandit-leader',
        name: 'Bandit Leader',
        category: 'humanoid',
        summary: 'Lieutenant: the one the bandits are afraid of.',
        tl: 5,
        key_attribute: 'Body',
        dice: 'Melee 6d (Body 3 + Melee 3), Sway 5d (Presence 3 + Sway 2)',
        harm: 3,
        fatigue: 3,
        armor: 2,
        resilience: '8 (advanced)',
        gear: 'Chain.',
        specials: [],
        sb_spends: [
            { cost: 2, name: 'Sword', effect: 'One target within Near, Harm 3.' },
            { cost: 1, name: '[TACTICS] Dirty Fighting', effect: 'The target’s next defense or answer roll this scene is at −1 die.' },
            { cost: 2, name: 'Disarm', effect: 'A weapon user rolls Body + Melee or Wits + Ranged, DV 3. Miss: the weapon lands one band away. Partial: it falls at their feet.' },
            { cost: 1, name: 'Shove', effect: 'The target rolls Body + Athletics, DV 3. Miss: pushed one band or knocked Prone, GM’s choice. Partial: pushed one band, still standing.' },
            { cost: 1, name: 'Rally', effect: 'Once per scene. One Bandit within Near regains 2 Resilience, up to its full 3, or one who fled this scene returns with 2.' },
        ],
    },
    {
        id: 'srd-lesser-spirit',
        name: 'Lesser Spirit',
        category: 'spirit',
        summary: 'A minor spirit: a Shade, an Emberling.',
        tl: 2,
        key_attribute: 'Spirit',
        dice: 'Stealth 5d (Wits 3 + Stealth 2), Arcana 4d (Spirit 3 + Arcana 1)',
        harm: 1,
        fatigue: 3,
        armor: 0,
        resilience: '3 (standard)',
        gear: 'Incorporeal: takes half physical Harm, rounded down.',
        leash: 'Your Spirit + 1 (TL 2 converts to Cap 1).',
        specials: [
            { name: 'Incorporeal Movement', text: 'Passes through small gaps and obstacles.' },
            { name: 'Sunlight Sensitivity', text: 'In direct sunlight, rolls against the spirit are one Position step better.' },
        ],
        sb_spends: [
            { cost: 1, name: 'Touch', effect: 'One target within Near, Harm 1.' },
            { cost: 1, name: 'Slip Through', effect: 'It passes any gap or obstacle to a spot within Near and provokes nothing.' },
            { cost: 1, name: '[ENVIRONMENT] Snuff', effect: 'One light goes out. Until the end of the next exchange, sight-based rolls in that space are one Position step worse.' },
        ],
    },
    {
        id: 'srd-greater-spirit-stone-guardian',
        name: 'Greater Spirit (Stone Guardian)',
        category: 'spirit',
        summary: 'A greater spirit of stone, set to guard something.',
        tl: 5,
        key_attribute: 'Body',
        dice: '7d in its primary domain (Body + Melee)',
        harm: 3,
        fatigue: 3,
        armor: 3,
        resilience: '8 (advanced)',
        gear: 'Heavy, as stone.',
        leash: 'Your Spirit + 3 (TL 5 converts to Cap 3).',
        specials: [
            { name: 'Elemental Aura', text: 'Creatures in Close range suffer 1 Fatigue per round.' },
            { name: 'Immutable', text: 'Cannot be poisoned or diseased.' },
        ],
        sb_spends: [
            { cost: 2, name: 'Strike', effect: 'One target within Near, Harm 3.' },
            { cost: 1, name: 'Interpose', effect: 'When a hit lands on something it guards within Near, the Guardian takes it instead.' },
            { cost: 3, name: '[STONE] Tremor', effect: 'Everyone within Near rolls Body + Athletics, DV 3, as one area test. Partial costs their next Move. Miss leaves them Prone.' },
        ],
    },
    {
        id: 'srd-greater-spirit-flame-elemental',
        name: 'Greater Spirit (Flame Elemental)',
        category: 'spirit',
        summary: 'A greater spirit of fire.',
        tl: 5,
        key_attribute: 'Spirit',
        dice: '7d in its primary domain (Spirit + Arcana)',
        harm: 3,
        fatigue: 3,
        armor: 1,
        resilience: '8 (advanced)',
        gear: 'Light, and immune to fire.',
        leash: 'Your Spirit + 3 (TL 5 converts to Cap 3).',
        specials: [
            { name: 'Elemental Aura', text: 'Creatures in Close range suffer 1 Fatigue per round.' },
            { name: 'Immutable', text: 'Cannot be poisoned or diseased.' },
        ],
        sb_spends: [
            { cost: 2, name: 'Strike', effect: 'One target within Near, Harm 3.' },
            { cost: 3, name: '[FIRE] Burst', effect: 'Everyone within Close rolls Body + Athletics, DV 3, as one area test. Partial takes Harm 1. Miss takes Harm 2.' },
            { cost: 1, name: '[TIMER] Kindle', effect: 'Something nearby catches. Start or tick a Fire [4] Threat Timer.' },
        ],
    },
    {
        id: 'srd-wraith',
        name: 'Wraith',
        category: 'undead',
        summary: 'A hungry dead thing that drinks strength by touch.',
        tl: 5,
        tl_range: '4–5',
        key_attribute: 'Spirit',
        dice: 'Stealth 6d (Wits 3 + Stealth 3), Spirit + Endurance 6d (Spirit 3 + Endurance 3)',
        harm: 2,
        fatigue: 3,
        armor: 0,
        resilience: '8 (advanced)',
        gear: 'Incorporeal: takes half physical Harm.',
        specials: [],
        sb_spends: [
            { cost: 1, name: 'Cold Touch', effect: 'One target within Close, Harm 2.' },
            { cost: 2, name: '[HAUNT] Grave Chill', effect: 'Once per scene. Everyone within Near rolls Spirit + Endurance, DV 3, as one area test. Partial marks 1 Fatigue. Miss leaves them Shaken: −1 die on their next action.' },
            { cost: 1, name: 'Fade', effect: 'The Wraith becomes Hidden until it next acts.' },
            { cost: 1, name: '[HAUNT] Life Drain', effect: 'After a touch hit, the target marks 1 Fatigue and the wraith clears 1 Fatigue. Resolve the attack separately.' },
        ],
    },
    {
        id: 'srd-wolf',
        name: 'Wolf',
        category: 'beast',
        summary: 'A hungry animal that hunts in a pack.',
        tl: 2,
        key_attribute: 'Body',
        dice: 'Melee 3d (Body 2 + Melee 1), Stealth 3d (Wits 2 + Stealth 1)',
        harm: 2,
        fatigue: 2,
        armor: 0,
        resilience: '3 (standard)',
        gear: 'Bite.',
        specials: [
            { name: 'Pack Tactics', text: 'While two or more wolves are within Close of the same character, that character acts one Position step worse on any test to move away from them or past them.' },
        ],
        sb_spends: [
            { cost: 1, name: '[TACTICS] Drag Down', effect: 'After a wolf’s bite hits, another wolf within Close takes the target’s footing. The target goes prone unless they answer it (Body + Athletics, DV 3). Standing uses their Move.' },
        ],
    },
    {
        id: 'srd-dire-bear',
        name: 'Dire Bear',
        category: 'beast',
        summary: 'Elite: a greater beast.',
        tl: 4,
        key_attribute: 'Body',
        dice: 'Melee 5d (Body 4 + Melee 1), Athletics 5d (Body 4 + Athletics 1)',
        harm: 3,
        fatigue: 4,
        armor: 2,
        resilience: '8 (advanced)',
        gear: 'Claws and jaws; thick hide.',
        specials: [],
        sb_spends: [
            { cost: 1, name: 'Claw', effect: 'One target within Close, Harm 3. Use the normal defense procedure.' },
            { cost: 2, name: 'Rearing Charge', effect: 'The bear crosses from Near to Close and drops its weight on one target: Harm 3, and the impact takes their footing. They go prone unless they answer it (Body + Athletics, DV 3). Standing uses their Move.' },
            { cost: 2, name: '[OMEN] Terrifying Roar', effect: 'Everyone within Near rolls Spirit + Endurance against DV 3, as one area test. Success shrugs it off, Partial marks 1 Fatigue, and Miss leaves the character Shaken on the Fear Track. No Harm.' },
            { cost: 3, name: 'Maul', effect: 'Name one character within Close who is prone or took Harm from the bear this exchange. The bear bears down on them: Harm 4. Use the normal defense procedure; Protect applies.' },
            { cost: 1, name: 'Shove', effect: 'The target rolls Body + Athletics, DV 3. Miss: pushed one band or knocked Prone, GM’s choice. Partial: pushed one band, still standing.' },
        ],
    },
    {
        id: 'srd-vessk-the-drowned-captain',
        name: 'Vessk the Drowned Captain',
        category: 'npc',
        summary: 'Boss. He wants the ferry cast loose. Show the wet leather straps beneath his breastplate.',
        tl: 7,
        key_attribute: 'Body',
        harm: 4,
        fatigue: 4,
        armor: 2,
        resilience: '8 per phase',
        tempo: 'Attacks against him start at DV 3. One offensive activation per exchange. Run him with the Cast Loose [8] timer in view: it ticks at the end of each exchange while he stands, and once per exchange the GM may pay 1 SB to tick it. At 8 the ferry is gone and he has won.',
        specials: [
            { name: 'Cast Loose [8]', text: 'At 3 the first line parts and Rising Water begins. At 5 the stern swings out: Crushing Hook costs 1, and Undertow, Hands Over the Rail and Relentless Assault unlock. At 8 the ferry is gone. The timer never falls back below the start of its current stage.' },
            { name: 'Hold the Lines', text: 'Once per exchange, one character may spend an Action: Body + Athletics or Wits + Craft, DV 3. Success clears 1 segment and stops this exchange’s free tick. Partial stops the free tick.' },
            { name: 'Rising Water', text: 'At the end of each exchange, everyone on the deck rolls Body + Athletics, DV 3, as one area test. Partial or Miss marks 1 Fatigue. No SB, no activation.' },
            { name: 'Parley', text: 'When his first Resilience runs out he will hear an offer; tell the players. Start Persuasion [4] and Opposition [4], from Controlled. Once per exchange, one character may spend an Action to argue: Presence + Sway, DV 3. Success ticks Persuasion by 2, Partial by 1, and a Miss ticks Opposition by 1. He holds his blows while they talk, and Cast Loose keeps ticking. Once per exchange, after a Partial or Miss, the GM may pay 1 SB to tick Opposition. If Persuasion fills, he keeps the bargain. If Opposition fills or anyone attacks, the talk is over for the scene.' },
            { name: 'Something he truly wants', text: 'A party that brings it may open the parley at any time. Use Persuasion [8] and Opposition [6], from Desperate.' },
            { name: 'Drowned Plate', text: 'When Vessk’s Fatigue overflows, resolve the normal Resilience loss and clear Fatigue. His straps slip. Armor becomes Step 1 through the end of the following exchange. Only the first subsequent attack against him during that window uses base DV 2, even if it misses. Later attacks return to base DV 3. A fresh overflow refreshes both benefits without stacking. Restore Step 2 when the window closes.' },
        ],
        sb_spends: [
            { cost: 1, name: 'Cutlass', effect: 'At Close, Harm 2. Use the normal defense procedure.' },
            { cost: 2, name: 'Crushing Hook', effect: 'One target within Near, Harm 3. Use the normal defense procedure. Costs 1 once the stern swings out.' },
            { cost: 2, name: 'Disarm', effect: 'A weapon user within Near rolls Body + Melee or Wits + Ranged as appropriate, DV 3. On a Success keep the weapon. On a Partial it falls at your feet. On a Miss it skids one band toward the water. Spend an action within reach to recover it, or switch tactics. No Harm.' },
            { cost: 3, name: 'Drowned Captain’s Wrath', effect: 'Name a target within Near as Vessk draws the chain taut. The party has until the same point next exchange to respond. Then threaten Harm 4 if that target is still in range and the chain is intact. Allow Defend, Protect or Guardian as usual. The warning and the release each occupy that exchange’s activation. Pay only on the warning.' },
            { cost: 4, signature: true, name: '[TIDE] Undertow', effect: 'Once per scene, once the stern swings out and the deck floods, everyone standing in the wash within Near rolls Body + Athletics against DV 3. Success avoids the surge, Partial deals Harm 1 and Miss deals Harm 3. Apply Armor. Resolve the group before banking its SB. This is an area test, not a series of interceptable hits.' },
            { cost: 2, name: '[REINFORCEMENT] Hands Over the Rail', effect: 'Once per scene, after Undertow. Two drowned hands climb aboard (use Bandit). Not an attack, no activation.' },
            { cost: 2, name: 'Relentless Assault', effect: 'Once the stern swings out. After a named move, one ordinary attack, Harm 2, on someone that move did not target.' },
        ],
    },
].map(entry => Object.freeze({ ...entry, source: SRD })));
