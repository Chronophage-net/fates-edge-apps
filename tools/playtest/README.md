# Playtest suite

Will this build hold up? Is that fight too hard? Did my rules change break anything? The suite plays a fight thousands of times with simple, steady tactics and tells you how it usually goes. It can also tell you one fight blow by blow.

You don't need to know how to code. You'll type a few commands and edit a text file.

- [Get it running](#get-it-running)
- [Your first three runs](#your-first-three-runs)
- [Reading the results](#reading-the-results)
- [Try your own character](#try-your-own-character)
- [Try your own fight](#try-your-own-fight)
- [Try a change](#try-a-change)
- [Beyond one fight](#beyond-one-fight)
- [When something goes wrong](#when-something-goes-wrong)
- [Helping out](#helping-out)

Everything else is in the [reference](REFERENCE.md).

## Get it running

1. Install [Node](https://nodejs.org) 22.12 or newer. To check, type `node --version` in a terminal.
2. Get this repository. With git:

   ```sh
   git clone --depth 1 https://github.com/Chronophage-net/fates-edge-apps
   cd fates-edge-apps
   ```

   Without git, use **Code → Download ZIP** on the repository's GitHub page, unzip it, and open a terminal in that folder.
3. Run it:

   ```bash
   npm run playtest -- -p monks -s vessk
   ```

There's nothing else to install, and it works offline. It only writes a file when you use `--save`, or `check --accept`.

Run every command from the repository's top folder. The `--` in the middle matters: it hands what follows to the suite. If your terminal swallows it, as some versions of PowerShell do, use `node tools/playtest/run.mjs` in place of `npm run playtest --`.

## Your first three runs

```bash
npm run playtest -- list
npm run playtest -- -p gatewrights -s knights
npm run playtest -- narrate -p gatewrights -s knights --seed 3
```

1. **`list`** shows every ready-made party, fight and foe. The **Id** column is what you type after `-p` (party) or `-s` (the fight, or scenario).
2. **A matchup** plays that party against that fight 2,000 times. It takes a second or two.
3. **`narrate`** tells one fight. The same `--seed` always gives the same fight, so you can show it to somebody else. Leave the seed out and ask for an ending you're curious about, such as `--want wiped`.

With no party or fight named, `npm run playtest` plays four parties against six fights in about ten seconds.

## Reading the results

| Column | What it says |
| --- | --- |
| **Won** | They beat the foes by force. |
| **Talked** | They settled it by talking. This needs `--talk` or `--parley`. |
| **Foe got away** | For Vessk, his ferry broke loose. |
| **Wiped** | Everybody's down. |
| **Stalled** | Fourteen exchanges, and nobody had won. |
| **Someone falls** | At least one character went down, even if the party won. |
| **Exchanges** | How many rounds it took. |
| **Harm at end** | Harm across the whole party, added up. |
| **SB spent** | Story Beats the GM spent. |

Look at **Someone falls** and **Harm at end** as well as the wins. A party that wins 95% of the time with somebody on the floor in half of those fights is having a rough night.

Small differences are chance. At 2,000 fights, ignore anything under about 3 points. Use `-n 10000` for a closer look.

**Read the Notes.** They say when a character is over budget, lacks a talent's prerequisite, or has something *not simulated*. That last one means it's on the sheet and did nothing in the fight, so the result undersells them.

**These numbers compare things. They don't predict your table.** "Two Guards are harder than four Bandits for this party" is a fair use. "We'll win 92% of the time" isn't. Real players are cleverer than this, and real GMs are kinder, or crueller. Heritage and most of the spell list aren't simulated.

## Try your own character

### From the app

In the [web client](https://fates-edge.com), open **Settings → Data Management → Export All Data**. Then give the suite that file:

```sh
npm run playtest -- -p path/to/your-backup.json -s guards
```

It plays everybody in the file as one party, so a backup with nine characters is a party of nine. It guesses how each of them fights from their talents and gear. Somebody guessed wrong can be put right with `--set "Name:role=archer"`.

### By hand

Save this as `my-party.json` in the top folder, and change what you like:

```json
{
  "name": "My Party",
  "tier": "I",
  "budget": 32,
  "about": "A shield and a bow.",
  "characters": [
    {
      "name": "Ash",
      "concept": "Shield",
      "attributes": { "body": 3, "wits": 1, "spirit": 1, "presence": 1 },
      "skills": { "melee": 2, "endurance": 1 },
      "talents": ["Iron Skin"],
      "weapon": "medium",
      "armor": "medium",
      "shield": true,
      "role": "protector"
    },
    {
      "name": "Birch",
      "concept": "Bow",
      "attributes": { "body": 2, "wits": 3, "spirit": 1, "presence": 1 },
      "skills": { "ranged": 2 },
      "talents": [],
      "weapon": "bow",
      "armor": "light",
      "role": "archer"
    }
  ]
}
```

```sh
npm run playtest -- -p my-party.json -s roadside
```

| Field | What goes in it |
| --- | --- |
| `tier` | `I` to `V`. |
| `budget` | XP each. A run warns you about anybody over it. Leave it out if you don't mind. |
| `attributes` | `body`, `wits`, `spirit` and `presence`, from 1. |
| `skills` | `melee`, `ranged`, `athletics`, `stealth`, `endurance`, `craft`, `sway`, `deception`, `performance`, `insight`, `lore` and `arcana`. Leave out any at 0. |
| `talents` | Names exactly as the books print them. |
| `weapon` | `none`, `unarmed`, `light`, `medium`, `heavy` or `bow`. |
| `armor` | `none`, `light`, `medium` or `heavy`. |
| `shield` | `true`, or leave it out. |
| `role` | How they fight: `striker`, `protector`, `rogue`, `archer`, `support`, `runekeeper`, `wizard`, `summoner`, `cantor`, `witch` or `monk`. |

Four more are optional: `gear` and `costs` put an XP price on something the app doesn't list, `tactics` sets habits, and `plan` is for campaigns. The reference covers them under [Adding to it](REFERENCE.md#adding-to-it).

## Try your own fight

Save this as `my-fight.json`. `list` gives the foe ids.

```json
{
  "name": "Trouble at the Mill",
  "about": "Two guards and the dogs.",
  "foes": { "guard": 2, "wolf": 2 }
}
```

```sh
npm run playtest -- -p my-party.json -s my-fight.json
```

The suite adjusts foes to the number of players, by the SRD's *Scaling a Fight to the Party*. It reads your fight as written for four. Add `"players": 3` if it was written for three, or use `--as-written` to leave it alone.

## Try a change

```bash
npm run playtest -- -p gatewrights -s vessk --swap "Pell:-Exploit Opening,+Shadow Dance"
npm run playtest -- -p toll-bridge -s guards --set Tove:weapon=medium
npm run playtest -- -p toll-bridge -s guards --talk
```

`--swap` trades talents, and `--set` changes anything else on a sheet. Run the same matchup without the change and compare the two.

**Changing a rule or a foe?** Foes, prices and dice are read from the web client each time, so the suite plays your edit straight away. Save a run first, make the change, then compare:

```sh
npm run playtest -- --save before.json
npm run playtest -- --compare before.json
```

It only reports moves larger than chance. What a *talent* does is written in the suite's own code, so a new wording there needs a change in `lib/fight.mjs` too. `npm run playtest -- check` tells you if the two have drifted apart.

## Beyond one fight

```bash
npm run playtest -- day -p gatewrights
npm run playtest -- intrigue
npm run playtest -- viterra --seed 1
npm run playtest -- campaign --region brass-coast --seed 1
```

| Command | What it plays |
| --- | --- |
| `day` | Four fights on one set of wounds. |
| `intrigue` | An inquiry and a hearing. |
| `campaign` | Ten sessions, with XP, Harm and Obligation carried over. |
| `campaign --region` | A Crown Spread dealt from a region's own cards, played to its ending. See below. |
| `caravan`, `wilds`, `delve` | A trading season, an expedition, a dungeon. |
| A region's name | An evening's adventure there. `viterra`, `zakov`, `sihai` and about forty more are in `help`. |

Add `--seed 1` to a region, or to `caravan`, `wilds` or `delve`, and it tells you one as a story. That's a good way to see how a region is meant to feel before you run it.

### A Crown Spread, before you run it

Have you dealt six cards for your own table? Give them to the suite, Root to Twist, with the region they came from:

```bash
npm run playtest -- campaign --region brass-coast --spread "7H AS AC 10D JS QH" --seed 4
npm run playtest -- campaign --spread widows-shadow -n 50
```

With `--seed` it tells you one campaign, session by session. Without it, you get how long the campaign ran, how many omens came true, how often the party won each kind of ending, and what it cost them. It won't write the story for you. It tells you whether the spread comes to a head in time, and whether the ending is one your party can manage.

Want to know what comes after? `--campaigns 4` plays four in a row, and brings back whoever they left behind.

Leave out `--spread` to deal fresh cards, or use `--region all` to compare every region. `--quiet` takes out the fights that the cards don't call for.

## When something goes wrong

| You see | Try |
| --- | --- |
| `npm: command not found` | Install Node, then open a new terminal. |
| `Missing script: "playtest"` | You're in another folder. Go to the repository's top folder. |
| The options do nothing | The `--` is missing after `playtest`. |
| `No party named …` | Check the Id in `list`. For a file of yours, the path starts from the top folder and ends in `.json`. |
| `… isn't valid JSON` | A comma or a quote is missing, or there's one too many. The message says which line to look near. A comma after the last item in a list is the usual culprit. |
| `no XP price found for …` | The talent's spelled differently in the books, or the app doesn't list it. Give it a price in `costs`. |
| `The rules text has changed …` | Your results still stand, but a rule was edited since the suite last read it. `check` says which. |

## Helping out

- **Report a surprise.** Open an issue with the exact command you ran, your party file, and what you expected. Add the `--seed` if it's about one fight.
- **Add a party, a fight or a talent.** See [Adding to it](REFERENCE.md#adding-to-it). Run `npm test` before you send it. The tests check every bundled sheet against its budget and its talents' prerequisites.
- **Know what it leaves out.** [What the numbers mean](REFERENCE.md#what-the-numbers-mean) lists what isn't modeled. Please read it before changing a rule because of a result.
