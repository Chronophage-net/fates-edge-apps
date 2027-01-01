#!/usr/bin/env node
// Fate's Edge playtest suite. `npm run playtest -- help` lists the commands.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { unmet } from './lib/talents.mjs';
import { audit, load, listFiles, muster, tierNumber, drift, fingerprints, lockFile, foe, HERE } from './lib/data.mjs';
import { SRD_BESTIARY } from '../../utilities/javascript/fates-edge-web-client/js/features/encounters/srd-bestiary.js';
import { matchup, report, compare, pc, table } from './lib/suite.mjs';
import { day } from './lib/day.mjs';
import { fight } from './lib/fight.mjs';
import { seed } from './lib/rules.mjs';
import { FOLLOW, ORDER, crowned, crownedMany } from './lib/crown.mjs';
import { CARRY, saga, sagas } from './lib/legacy.mjs';
import { KIND, REGIONS, fixed, label, region } from './lib/spread.mjs';
import { caravan, caravans, STOPS } from './lib/caravan.mjs';
import { expedition, expeditions } from './lib/wilds.mjs';
import { delve, delves } from './lib/delve.mjs';
import { adventure, adventures } from './lib/aeler.mjs';
import { night, nights } from './lib/mistlands.mjs';
import { affair, affairs } from './lib/silkstrand.mjs';
import { ridden, rides } from './lib/ykrul.mjs';
import { proof, proofs } from './lib/thepyrgos.mjs';
import { visit, visits } from './lib/aelaerem.mjs';
import { figure, figures } from './lib/oshiira.mjs';
import { caper, capers } from './lib/midh.mjs';
import { evening, evenings } from './lib/aelinnel.mjs';
import { tide, tides } from './lib/inland.mjs';
import { week, weeks } from './lib/rota.mjs';
import { cord, cords } from './lib/cord.mjs';
import { circuit, circuits } from './lib/crossroads.mjs';
import { palace, palaces } from './lib/copies.mjs';
import { wayfare, wayfares } from './lib/stove.mjs';
import { descent, descents } from './lib/learns.mjs';
import { trek, treks } from './lib/leave.mjs';
import { weaving, weavings } from './lib/crimson.mjs';
import { migration, migrations } from './lib/ngomebe.mjs';
import { harvest, harvests } from './lib/sekogo.mjs';
import { census, censuses } from './lib/kuvani.mjs';
import { contest, contests } from './lib/nihori.mjs';
import { sowing, sowings } from './lib/ayokha.mjs';
import { procession, processions } from './lib/dhahara.mjs';
import { monsoon, monsoons } from './lib/brass.mjs';
import { homeward, homewards } from './lib/sidhi.mjs';
import { circle, circles } from './lib/tulkani.mjs';
import { ascent, ascents } from './lib/himadri.mjs';
import { watch as vigil, watches as vigils } from './lib/pereshi.mjs';
import { walk as skulls, walks as skullNights } from './lib/ashaan.mjs';
import { climb, climbs } from './lib/taharka.mjs';
import { well, wells } from './lib/fhara.mjs';
import { run as lights, runs as lightRuns } from './lib/kahfagia.mjs';
import { wake, wakes } from './lib/theona.mjs';
import { drove, droves } from './lib/ubral.mjs';
import { crossing, crossings } from './lib/vilikari.mjs';
import { suit, suits } from './lib/viterra.mjs';
import { masque, masques } from './lib/ecktoria.mjs';
import { road as acasian, roads as acasianRuns } from './lib/acasia.mjs';
import { visit as guests, visits as guestRuns } from './lib/valewood.mjs';
import { voyage, voyages } from './lib/linn.mjs';
import { run as tideRun, runs as tideRuns } from './lib/zakov.mjs';
import { errand, errands } from './lib/vhasia.mjs';
import { hearing, hearings } from './lib/sihai.mjs';
import { season as march, seasons } from './lib/banners.mjs';
import { season, PACES } from './lib/campaign.mjs';
import { CAST, LEVELS, scene, trial } from './lib/intrigue.mjs';

const HELP = `Fate's Edge playtest suite

  npm run playtest                          every Tier II party against the standard fights
  npm run playtest -- run -p monks -s vessk one matchup, with who did the work
  npm run playtest -- narrate -p monks -s vessk
                                            one fight, blow by blow (--seed N, --want won|wiped|...)
  npm run playtest -- day -p monks          four fights on one set of wounds
  npm run playtest -- intrigue             an inquiry and a hearing: who finds things out, who wins the room
  npm run playtest -- campaign             ten sessions from Tier I, with XP, wounds, Obligation and Corruption carried over
  npm run playtest -- caravan              ten legs on the Way of Silk: scrip, supplies and a Patron's favors (--seed N tells one)
  npm run playtest -- wilds                an expedition into the Wilds, by the full leg and the quick one (--seed N tells one)
  npm run playtest -- delve                down to a dungeon's Heart and out, by lamplight or in foul air (--seed N tells one)
  npm run playtest -- aeler                an adventure under an Aeler hold, from one hand of four cards (--seed N tells one)
  npm run playtest -- mistlands            one night in the fog, from one hand of four cards (--seed N tells one)
  npm run playtest -- silkstrand           three nights and a bridge, from one hand of four cards (--seed N tells one)
  npm run playtest -- ykrul                a long ride with someone behind you, from one hand of four cards (--seed N tells one)
  npm run playtest -- thepyrgos            an argument on three landings, from one hand of four cards (--seed N tells one)
  npm run playtest -- aelaerem             supper, three days and the hill, from one hand of four cards (--seed N tells one)
  npm run playtest -- midh                 one thing to steal and four people paying, from one hand of four cards (--seed N tells one)
  npm run playtest -- aelinnel             an evening where nobody will tell you the rules, from one hand of four cards (--seed N tells one)
  npm run playtest -- inland               a spring tide, and which places to let it into, from one hand of four cards (--seed N tells one)
  npm run playtest -- rota                 a week of jobs, written up before anybody rolls, from one hand of four cards (--seed N tells one)
  npm run playtest -- cord                 one promise, two people who heard it differently, from one hand of four cards (--seed N tells one)
  npm run playtest -- crossroads           three duels where the loser carries the winner's burden, from one hand of four cards (--seed N tells one)
  npm run playtest -- copies               a leak in a library, and scrolls with mistakes in, from one hand of four cards (--seed N tells one)
  npm run playtest -- stove                an errand in the Ways Between, and what's waiting at home, from one hand of four cards (--seed N tells one)
  npm run playtest -- learns               a trip down a dungeon that learns, and back, from one hand of four cards (--seed N tells one)
  npm run playtest -- leave                a walk in the Wilds, and what's left behind, from one hand of four cards (--seed N tells one)
  npm run playtest -- crimson              a bridge between dusk and dawn, from one hand of four cards (--seed N tells one)
  npm run playtest -- ngomebe              the last stretch of a walking city, from one hand of four cards (--seed N tells one)
  npm run playtest -- sekogo               more honey promised than there is, from one hand of four cards (--seed N tells one)
  npm run playtest -- kuvani               a book, a lot of camps and six abouts, from one hand of four cards (--seed N tells one)
  npm run playtest -- nihori               a quarrel over three bells, and a storm offshore, from one hand of four cards (--seed N tells one)
  npm run playtest -- ayokha               eight baskets of seed and a late monsoon, from one hand of four cards (--seed N tells one)
  npm run playtest -- dhahara              eight kings on one road, and two helpful neighbors, from one hand of four cards (--seed N tells one)
  npm run playtest -- brass                three tempers and the days before the rain, from one hand of four cards (--seed N tells one)
  npm run playtest -- sidhi                six places in a boat, three beaches and a cutter, from one hand of four cards (--seed N tells one)
  npm run playtest -- tulkani              an old cord, a broken wheel and nine nights, from one hand of four cards (--seed N tells one)
  npm run playtest -- himadri              a climb, a closing pass and a voice that offers warmth, from one hand of four cards (--seed N tells one)
  npm run playtest -- pereshi              three nights, two flames and a guest who was sent, from one hand of four cards (--seed N tells one)
  npm run playtest -- ashaan               a struck name, two doors and a barge, from one hand of four cards (--seed N tells one)
  npm run playtest -- taharka              a guest, three old houses and a monsoon, from one hand of four cards (--seed N tells one)
  npm run playtest -- fhara                eight cups of water, three guests and three pots of coffee, from one hand of four cards (--seed N tells one)
  npm run playtest -- kahfagia             a ship coming in dark past three moved lights, from one hand of four cards (--seed N tells one)
  npm run playtest -- theona               three nights of a wake, with three faiths at the door, from one hand of four cards (--seed N tells one)
  npm run playtest -- ubral                twenty-one cows and three nights on the road, from one hand of four cards (--seed N tells one)
  npm run playtest -- vilikari             a load between two laws, with everybody wanting a share, from one hand of four cards (--seed N tells one)
  npm run playtest -- viterra              a lawsuit with three stones and friends standing surety, from one hand of four cards (--seed N tells one)
  npm run playtest -- ecktoria             a night in masks with the Vigil taking names, from one hand of four cards (--seed N tells one)
  npm run playtest -- acasia               the same crossroads three times, and the dead who wait there, from one hand of four cards (--seed N tells one)
  npm run playtest -- valewood             guests in a forest that asks what will be returned, from one hand of four cards (--seed N tells one)
  npm run playtest -- linn                 a boast, a crossing and the telling, from one hand of four cards (--seed N tells one)
  npm run playtest -- zakov                a prize, a run on the tide and three boardings, from one hand of four cards (--seed N tells one)
  npm run playtest -- vhasia               an errand, three challenges and the lists, from one hand of four cards (--seed N tells one)
  npm run playtest -- sihai                a missing name, a court by day and one by night, from one hand of four cards (--seed N tells one)
  npm run playtest -- banners              a Black Banner season laid over any region, from one hand of four cards (--seed N tells one)
  npm run playtest -- oshiira              a figure, a counter and first light, from one hand of four cards (--seed N tells one)
  npm run playtest -- list                  parties, fights and foes on hand
  npm run playtest -- check                 has the rules text changed since the engine was checked?

Options
  -p, --party NAME      a party, or a path to a party or character sheet file (repeatable)
  -s, --scenario NAME   a fight, or a path to a scenario file (repeatable, in order for a day)
  -n, --runs N          how many to play (default 2000 fights, 500 campaigns, 600 or 1000 of most adventures)
      --swap WHO:-TALENT,+TALENT
                        try a build change, e.g. "Pell:-Exploit Opening,+Shadow Dance" (repeatable)
      --set WHO:FIELD=VALUE
                        change a sheet, e.g. "Tove:weapon=medium" or "Yesk:tactics.snare=true" (repeatable)
      --talk            the party's best speaker makes an offer instead of fighting
      --talk-from N     the speaker's Position steps from Controlled (default 0)
      --parley accept|refuse|offer
                        accept after phase one, refuse, or offer Vessk an empty ferry up front
      --sb N            Story Beats the GM opens with (default 2 for each player past three)
      --approach TYPE   one band of open or rough ground
      --bands N         that many bands of it (with --approach)
      --drilled         guards and knights call a visible target
      --screen          protectors anticipate the line's target
      --as-written      don't fit the foes to the number of players
      --pace rush|steady|leisure
                        campaign: a night, three days or a week of downtime between sessions
      --crown           campaign: let a Crown Spread's timers decide when the climax comes
      --crown-timer N   campaign: the size of its Campaign Timer (default 8)
  -r, --region NAME     campaign: deal a Crown Spread from a region's own cards, such as brass-coast or theona
                        (all compares every region; --seed N tells one campaign)
      --spread NAME     campaign: a spread of your own. widows-shadow, a path to a .json file,
                        or six cards from Root to Twist with --region, such as "7H AS AC 10D JS QH"
      --ending KIND     campaign: fight, hearing, crossing, rite or question, whatever the Crown's card says
      --follow HOW      campaign: which card comes next. order (the default), shuffled, strong (what they're
                        best at), big (the highest card) or turns (a different one every scene).
                        all compares them
      --campaigns N     campaign: N Crown campaigns in a row, where what one leaves behind turns up in the next.
                        --region can list several, such as theona,sihai
      --carry WHAT      campaign: with --campaigns, one burden (the Legacy Engine's rule), all or none.
                        Leave it out to compare them
      --heirs           campaign: with --campaigns, new characters each time
      --build           campaign: with --campaigns, they found institutions and the next lot inherit them.
                        --keep N limits how many, and --press has the GM spend Beats on a Crisis
      --quiet           campaign: no fights but the ones the cards call for
      --decisions       campaign: the optional trigger for decisions that can't be undone
      --scrip N         caravan: size of the Scrip Timer (default 6)
      --patron none|favors|assets
                        caravan: what the terrestrial Patron gives (default compares all three)
      --story           caravan: a rival every season and a Council Moot to finish
      --no-rest         no rest between a day's fights
      --save FILE       keep the results as JSON
      --compare FILE    show what moved since a saved run ("baseline" is the one in the repo)
      --json            print JSON instead of tables
      --accept          with check: record the current rules text as reviewed`;

let parsed;
try {
  parsed = parseArgs({
    allowPositionals: true,
    options: {
      party: { type: 'string', short: 'p', multiple: true }, scenario: { type: 'string', short: 's', multiple: true },
      runs: { type: 'string', short: 'n' }, swap: { type: 'string', multiple: true, default: [] }, set: { type: 'string', multiple: true, default: [] },
      drilled: { type: 'boolean' }, screen: { type: 'boolean' }, approach: { type: 'string' }, bands: { type: 'string' },
      talk: { type: 'boolean' }, 'talk-from': { type: 'string' }, parley: { type: 'string' }, sb: { type: 'string' }, 'as-written': { type: 'boolean' }, 'no-rest': { type: 'boolean' },
      save: { type: 'string' }, compare: { type: 'string' }, json: { type: 'boolean' }, accept: { type: 'boolean' },
      scrip: { type: 'string' }, patron: { type: 'string' }, pace: { type: 'string' }, crown: { type: 'boolean' }, 'crown-timer': { type: 'string' }, region: { type: 'string', short: 'r' }, spread: { type: 'string' }, ending: { type: 'string' }, follow: { type: 'string' }, campaigns: { type: 'string' }, carry: { type: 'string' }, heirs: { type: 'boolean' }, build: { type: 'boolean' }, keep: { type: 'string' }, press: { type: 'boolean' }, decisions: { type: 'boolean' }, quiet: { type: 'boolean' }, story: { type: 'boolean' },
      seed: { type: 'string' }, want: { type: 'string' }, help: { type: 'boolean', short: 'h' },
    },
  });
} catch (error) {
  console.error(`${error.message.split('. ')[0].replace(/\.$/, '')}.\nOptions go after "--", as in: npm run playtest -- -p monks -s vessk\n"npm run playtest -- help" lists them all.`);
  process.exit(2);
}
const { values: o, positionals } = parsed;
const command = o.help ? 'help' : positionals[0] || 'run';

const whole = (text, name, min) => {
  const n = Number(text);
  if (!Number.isInteger(n) || n < min) throw new Error(`--${name} needs a whole number of ${min} or more.`);
  return n;
};

function options() {
  const out = {};
  if (o.approach) {
    if (!['rough', 'open'].includes(o.approach)) throw Error('--approach takes rough or open');
    out.approach = o.approach;
    if (o.bands !== undefined) out.bands = whole(o.bands, 'bands', 1);
  }
  if (o.drilled) out.drilled = true;
  if (o.screen) out.screen = true;
  if (o.talk) out.talk = true;
  if (o['talk-from'] !== undefined) out.talkFrom = Number(o['talk-from']);
  if (o['as-written']) out.scale = false;
  if (o.sb !== undefined) out.storyBeats = whole(o.sb, 'sb', 0);
  if (o.parley) {
    if (!['accept', 'refuse', 'offer'].includes(o.parley)) throw new Error('--parley takes accept, refuse or offer.');
    out.parley = o.parley;
  }
  return out;
}

const SHEET_FIELDS = ['name', 'concept', 'attributes', 'skills', 'talents', 'costs', 'gear', 'weapon', 'armor', 'shield', 'role', 'patron', 'followers', 'tactics', 'plan'];

/** Apply --swap and --set. Each must match someone, so a typo can't pass as "no effect". */
function tailor(parties) {
  const find = who => {
    const found = parties.flatMap(p => p.characters).filter(c => c.name.toLowerCase() === who.trim().toLowerCase());
    if (!found.length) throw new Error(`No character named "${who}" in the chosen parties.`);
    return found;
  };
  const split = (text, name) => {
    const at = text.indexOf(':');
    if (at < 1) throw new Error(`--${name} needs WHO:CHANGE, for example "Pell:+Shadow Dance".`);
    return [text.slice(0, at), text.slice(at + 1)];
  };
  for (const text of o.swap) {
    const [who, changes] = split(text, 'swap');
    for (const c of find(who)) for (const change of changes.split(',').map(s => s.trim())) {
      const name = change.slice(1).trim();
      if (change[0] === '-') {
        if (!c.talents.includes(name)) throw new Error(`${c.name} has no talent "${name}". They have: ${c.talents.join(', ') || 'none'}.`);
        c.talents = c.talents.filter(t => t !== name);
      } else if (change[0] === '+') c.talents.push(name);
      else throw new Error(`Start each talent in --swap with + or -: "${change}".`);
    }
  }
  for (const text of o.set) {
    const [who, change] = split(text, 'set');
    const [path, raw] = change.split('=');
    if (raw === undefined) throw new Error('--set needs FIELD=VALUE.');
    let value = raw;
    try { value = JSON.parse(raw); } catch { /* plain text */ }
    for (const c of find(who)) {
      const keys = path.split('.');
      if (!SHEET_FIELDS.includes(keys[0])) throw new Error(`No field "${keys[0]}" on a sheet. Fields are ${SHEET_FIELDS.join(', ')}.`);
      const last = keys.pop();
      const spot = keys.reduce((node, k) => (node[k] ??= {}), c);
      spot[last] = value;
    }
  }
}

function warnings(parties) {
  const out = [];
  const idle = new Map();
  for (const p of parties) for (const c of p.characters) {
    const a = audit(c);
    if (p.budget && a.xp > p.budget) out.push(`${c.name} costs ${a.xp} XP, over the party's ${p.budget}.`);
    const lacks = unmet(c, tierNumber(p.tier));
    if (lacks.length) out.push(`${c.name}: ${lacks.join('; ')}.`);
    if (a.unknown.length) out.push(`${c.name}: no XP price found for ${a.unknown.join(', ')}.`);
    for (const t of a.idle) idle.set(t, [...(idle.get(t) || []), c.name]);
  }
  if (idle.size) out.push(`On a sheet but not simulated: ${[...idle].map(([t, who]) => `${t} (${who.join(', ')})`).join('; ')}.`);
  const moved = drift();
  if (moved.length) out.push(`The rules text has changed in ${moved.length} place${moved.length === 1 ? '' : 's'} since this engine was checked. Run "npm run playtest -- check".`);
  return out;
}

function chosen(folder, wanted, fallback) {
  return (wanted?.length ? wanted : fallback).map(name => load(folder, name));
}

const commands = {
  help() { console.log(HELP); },

  list() {
    const show = (folder, extra) => table(Object.keys(listFiles(folder)).map(id => { const x = load(folder, id); return [id, x.name, x.about || '', extra(x)]; }),
      ['Id', 'Name', 'About', folder === 'parties' ? 'Tier, XP each' : 'Foes']);
    console.log(`${show('parties', p => `${p.tier}: ${p.characters.map(c => `${c.name} ${audit(c).xp}`).join(', ')}`)}\n\n${show('scenarios', s => Object.entries(s.foes).map(([k, n]) => `${n} ${k}`).join(', '))}`);
    console.log(`\n${table(SRD_BESTIARY.map(e => foe(e.id)).map((f, i) => [SRD_BESTIARY[i].id.replace(/^srd-/, ''), f.tl, f.armor, f.resilience, `${f.attack.name}: Harm ${f.attack.harm}, ${f.attack.cost} SB`]), ['Foe', 'TL', 'Armor', 'Resilience', 'Ordinary attack'])}`);
  },

  intrigue() {
    const runs = whole(o.runs ?? '2000', 'runs', 1), pct = x => `${Math.round(100 * x)}%`;
    const others = { alone: [], 'with a Face': [CAST.face], 'with a Face and an Investigator': [CAST.face, CAST.investigator] };
    const rows = (friends, level) => [...Object.values(CAST), { ...CAST.invoker, name: 'Invoker, Rites ready', prepared: true }, { ...CAST.daughter, name: 'Daughter, two people owe her', prepared: true }, { ...CAST.daughter, name: 'Daughter, two more owe a sister', prepared: true, sisterDebts: 2 }].map(c => {
      const set = { level, prepared: !!c.prepared, sisterDebts: c.sisterDebts || 0 };
      const a = trial('inquiry', [c, ...friends], runs, set), b = trial('hearing', [c, ...friends], runs, set);
      return [c.name, c.about, pct(a.won), pct(b.won), a.rounds.toFixed(1), b.rounds.toFixed(1), (a.oblig + b.oblig).toFixed(1), (a.strain + b.strain).toFixed(1)];
    });
    for (const level of Object.keys(LEVELS)) for (const [who, friends] of Object.entries(others)) {
      console.log(`\n${level}, ${who}\n${table(rows(friends, level), ['Build', 'About', 'Inquiry', 'Hearing', 'Rounds', 'Rounds', 'Obligation', 'Strain'])}`);
    }
    seed(whole(o.seed || '1', 'seed', 0));
    console.log(`\nOne hearing:\n${scene('hearing', [CAST.telepath, CAST.face], { log: true }).log.join('\n')}`);
  },

  check() {
    const moved = drift();
    if (o.accept) {
      writeFileSync(lockFile, `${JSON.stringify(fingerprints(), null, 2)}\n`);
      console.log(`Recorded the current rules text${moved.length ? ` (${moved.length} changed)` : ''}.`);
      return;
    }
    if (!moved.length) { console.log('The rules text matches what this engine was checked against.'); return; }
    console.log(`Changed since this engine was last checked:\n\n${moved.map(m => `  ${m}`).join('\n')}\n\nDice, foe numbers, Story Beat prices and talent XP follow the app by themselves.\nRead each change against lib/fight.mjs, fix what it touches, then run check --accept.`);
    process.exitCode = 1;
  },

  run() {
    const parties = chosen('parties', o.party, ['gatewrights', 'long-table', 'four-candles', 'monks']);
    const scenarios = chosen('scenarios', o.scenario, ['bandits', 'knight', 'knights', 'beasts', 'wraith', 'vessk']);
    tailor(parties);
    const runs = whole(o.runs ?? '2000', 'runs', 1);
    const results = parties.flatMap(p => scenarios.map(s => matchup(p, s, { runs, options: options() })));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(results, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(results, null, 2)); return; }
    const name = list => Object.fromEntries(list.map(x => [x.id, x.name]));
    console.log(report(results, { parties: name(parties), scenarios: name(scenarios) }));
    if (results.length === 1) {
      const list = (title, rows) => (rows.length ? `\n${title}: ${rows.map(([k, v]) => `${k} ${v}`).join(', ')}` : '');
      console.log(list('\nResilience taken per fight', Object.entries(results[0].damage)) + list('Used per fight', Object.entries(results[0].uses)));
    }
    if (o.compare) {
      const file = o.compare === 'baseline' ? join(HERE, 'baseline.json') : o.compare;
      const moved = compare(JSON.parse(readFileSync(file, 'utf8')), results);
      console.log(`\n## Since ${o.compare}\n\n${moved.length ? table(moved.map(m => [m.party, m.scenario, m.was === null ? 'new' : pc(m.was), pc(m.is)]), ['Party', 'Fight', 'Was', 'Is']) : 'Nothing moved by more than chance.'}`);
    }
    notes(parties);
  },

  day() {
    const parties = chosen('parties', o.party, ['gatewrights', 'long-table', 'four-candles', 'monks']);
    const scenarios = chosen('scenarios', o.scenario, ['bandits', 'knight', 'beasts', 'vessk']);
    tailor(parties);
    const runs = whole(o.runs ?? '2000', 'runs', 1);
    const results = parties.map(p => ({ party: p.id, ...day(p, scenarios, { runs, resting: !o['no-rest'], options: options() }) }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(results, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(results, null, 2)); return; }
    console.log(`## A day of fights\n\nParties still going after each fight, ${o['no-rest'] ? 'with no rest' : 'with an hour of rest and care'} between them.\n`);
    console.log(table(results.map((r, i) => [parties[i].name, ...r.reached.map(pc), r.harmEnteringLast?.toFixed(1) ?? '-']), ['Party', ...scenarios.map(s => s.name), 'Harm entering the last']));
    notes(parties);
  },

  campaign() {
    if (o.region || o.spread) return crownCampaign();
    const parties = chosen('parties', o.party, ['first-company', 'second-company']);
    tailor(parties);
    for (const p of parties) if (!p.characters.every(c => c.plan)) throw new Error(`${p.name} has no "plan" for spending XP. Try first-company or second-company.`);
    const runs = whole(o.runs ?? '500', 'runs', 1);
    const crown = o.crown || o['crown-timer'] !== undefined, size = whole(o['crown-timer'] ?? '8', 'crown-timer', 1);
    const paces = o.pace ? [o.pace] : Object.keys(PACES);
    const all = parties.flatMap(p => paces.map(pace => ({ party: p.id, pace, ...season(p, { pace, ...(crown && { crown: { size }, sessions: 30, arcs: [3, 6, 9, 12, 15, 18, 21, 24, 27] }) }, runs) })));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(all, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(all, null, 2)); return; }
    for (const [i, r] of all.entries()) {
      const p = parties[Math.floor(i / paces.length)];
      console.log(`\n## ${p.name}, ${r.pace}: ${PACES[r.pace].about}\n`);
      console.log(table(r.sessions.filter(s => s.played >= 0.05).map(s => [s.session, s.tier.toFixed(1), pc(s.scene), pc(s.warm), pc(s.main), s.falls.toFixed(1), `${s.startHarm.toFixed(1)} to ${s.endHarm.toFixed(1)}`, s.marked.map(v => v.toFixed(1)).join(' / '), s.blooms.toFixed(1), ...(crown ? [pc(s.played)] : [])]),
        ['Session', 'Tier', 'Scene won', 'First fight', 'Last fight', 'Falls', 'Party Harm', `Obligation marked (${p.characters.map(c => c.name).join(' / ')})`, 'Blooms', ...(crown ? ['Reached'] : [])]));
      console.log(`\nLast fights lost: ${r.losses.toFixed(1)}. Blooms: ${r.blooms.toFixed(1)}. Sessions ending with no room for Obligation: ${p.characters.map((c, k) => `${c.name} ${r.fullSessions[k].toFixed(1)}`).join(', ')}. XP at the end: ${Math.round(r.earned)}.${crown ? ` Climax in session ${r.climax.join('/')} (10th percentile, median, 90th), with ${r.omens.toFixed(1)} omens come true. The timer [${size}] moved ${r.ticks.omens.toFixed(1)} for omens and ${r.ticks.danger.toFixed(1)} for danger: somebody reached Harm 2 in ${r.seen.harm.toFixed(1)} sessions, and three 1s came up in ${r.seen.ones.toFixed(1)}.` : ''}`);
    }
    notes(parties);
  },

  caravan() {
    const [party] = chosen('parties', o.party, ['long-cord']);
    tailor([party]);
    if (o.patron && !['none', 'favors', 'assets'].includes(o.patron)) throw new Error('--patron takes none, favors or assets.');
    const set = { ...(o.story && { story: true }), ...(o.scrip && { scrip: whole(o.scrip, 'scrip', 2) }) };
    if (o.seed !== undefined) {
      const log = [];
      caravan(party, { ...set, ...(o.patron && { patron: o.patron }), log }, whole(o.seed, 'seed', 1));
      console.log(log.join('\n'));
      return;
    }
    const runs = whole(o.runs ?? '1000', 'runs', 1);
    const all = (o.patron ? [o.patron] : ['none', 'favors', 'assets']).map(patron => ({ patron, ...caravans(party, { ...set, patron }, runs) }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(all, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(all, null, 2)); return; }
    const f = x => (x || 0).toFixed(1);
    console.log(`## ${party.name}: ten legs by way of ${STOPS.join(', ')}\n\nPer campaign, ${runs} campaigns each.\n`);
    console.log(table(all.map(({ patron, total: t }) => [patron, f(t.days), f(t.fights), f(t.lost), f(t.falls), f(t.broke), f(t.flush), f(t.favor), f(t.owed / t.leg * 5.5), f(t.acted), f(t.hungry), f(t.feuds), f(t.exposed), f(t.standing / t.leg * 5.5), ...(o.story ? [`${Math.round(100 * t.moot)}%`] : [])]),
      ['Patron', 'Days', 'Fights', 'Lost', 'Falls', 'Markets left broke', 'Left flush', 'Favors', 'Obligation owed', 'Patron acts', 'Days short of water', 'Feuds due', 'Foreign power acts', 'Standing', ...(o.story ? ['Moot won'] : [])]));
    notes([party]);
  },

  wilds() {
    const [party] = chosen('parties', o.party, ['eighth-cairn']);
    tailor([party]);
    if (o.seed !== undefined) { const log = []; expedition(party, { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1);
    const ways = [['full legs', {}], ['full legs, no offerings', { respect: false }], ['quick legs', { draw: 'one', sought: true }]].map(([way, set]) => ({ way, ...expeditions(party, set, runs) }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(ways, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(ways, null, 2)); return; }
    console.log(`## ${party.name}: to a lost place and home\n\nPer expedition, ${runs} expeditions each.\n`);
    console.log(table(ways.map(t => [t.way, f(t.legs), f(t.days), f(t.sessions), f(t.scenes / t.legs), f(t.clues), f(t.astray), f(t.hungry + t.starved), f(t.manifest), f(t.fights), f(t.falls), `${Math.round(100 * t.won)}%`]),
      ['Way', 'Legs', 'Days', 'Sessions', 'Scenes a leg', 'Clues', 'Days lost', 'Days short of supply', 'Land manifests', 'Fights', 'Falls', 'Last fight won']));
    notes([party]);
  },
  delve() {
    const [party] = chosen('parties', o.party, ['gatewrights']);
    tailor([party]);
    if (o.seed !== undefined) { const log = []; delve(party, { distance: 8, log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1);
    const ways = [['Distance 6', {}], ['Distance 8', { distance: 8 }], ['Distance 8, no spare oil', { distance: 8, spare: 0 }], ['Distance 8, foul air', { distance: 8, burn: 'air' }], ['Distance 8, nothing runs down', { distance: 8, burn: 'none' }]].map(([way, set]) => ({ way, ...delves(party, set, runs) }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(ways, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(ways, null, 2)); return; }
    console.log(`## ${party.name}: to the Heart and out\n\nPer delve, ${runs} delves each.\n`);
    console.log(table(ways.map(t => [t.way, f(t.zones), f(t.scenes), f(t.sessions), f(t.fights), f(t.falls), f(t.dark), f(t.stifled), f(t.early), `${Math.round(100 * t.talked)}%`, `${Math.round(100 * t.out)}%`]),
      ['Way', 'Zones', 'Scenes', 'Sessions', 'Fights', 'Falls', 'Zones in the dark', 'Without air', 'Dungeon answers', 'Heart undone without a fight', 'Home']));
    notes([party]);
  },
  aeler() {
    const [party] = chosen('parties', o.party, ['gatewrights']);
    tailor([party]);
    if (o.seed !== undefined) { const log = []; adventure(party, { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const ways = [['As written', {}], ['No second question', { ask: false }], ['No spare flask', { spare: 0 }]].map(([way, set]) => ({ ...adventures(party, set, runs), way }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(ways, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(ways, null, 2)); return; }
    console.log(`## ${party.name}: under the mountain\n\nPer adventure, ${runs} adventures each.\n`);
    console.log(table(ways.map(t => [t.way, f(t.scenes), f(t.sessions), f(t.fights), f(t.dark), f(t.knocks), pc(t.harvest), f(t.taken), pc(t.early), pc(t.well)]),
      ['Way', 'Scenes', 'Sessions', 'Fights', 'Rolls in the dark', 'Knocks', 'Harvest', 'Taken', 'Diamond spent early', 'Ends well']));
    notes([party]);
  },
  mistlands() {
    const [party] = chosen('parties', o.party, ['whoevers-hand']);
    tailor([party]);
    if (o.seed !== undefined) { const log = []; night(party, { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const ways = [['As written', {}], ['No second question', { ask: false }], ['No ward-salt', { salt: 0 }], ['The GM presses', { press: true }]].map(([way, set]) => ({ ...nights(party, set, runs), way }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(ways, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(ways, null, 2)); return; }
    console.log(`## ${party.name}: one night in the Mistlands\n\nPer night, ${runs} nights each.\n`);
    console.log(table(ways.map(t => [t.way, f(t.scenes), f(t.sessions), f(t.fights), f(t.marked), f(t.called), f(t.ninth), (t.taken || 0).toFixed(2), pc(t.early), pc(t.well)]),
      ['Way', 'Scenes', 'Sessions', 'Fights', 'Marked', 'Called', 'Ninth Bell', 'Answered', 'Diamond spent early', 'Ends well']));
    notes([party]);
  },
  silkstrand() {
    const parties = chosen('parties', o.party, ['crossed-threads', 'gatewrights', 'monks']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; affair(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => ({ party: p.name, ...affairs(p, {}, runs) }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## An affair in Silkstrand\n\nPer affair, ${runs} affairs each.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.bodies), f(t.raids), f(t.threads), f(t.held), pc(t.ragman), pc(t.clean), pc(t.well)]),
      ['Party', 'Sessions', 'Blood', 'Watch raids', 'Threads owed', 'Threads earned', 'Ragman', 'Ends clean', 'Ends well']));
    notes(parties);
  },
  ykrul() {
    const parties = chosen('parties', o.party, ['wind-riders', 'gatewrights', 'monks', 'crossed-threads']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; ridden(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => ({ party: p.name, ...rides(p, {}, runs) }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## A Ykrul ride\n\nPer ride, ${runs} rides each.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.caught), f(t.fights), f(t.falls), f(t.tired), pc(t.hostage), pc(t.clean), pc(t.well)]),
      ['Party', 'Sessions', 'Caught', 'Fights', 'Someone falls', 'Scenes on tired horses', 'Hostage left', 'Ends clean', 'Ends well']));
    notes(parties);
  },
  thepyrgos() {
    const parties = chosen('parties', o.party, ['lamp-readers', 'four-candles', 'crossed-threads', 'wind-riders', 'gatewrights', 'monks']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; proof(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => ({ party: p.name, ...proofs(p, {}, runs) }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## A proof in Thepyrgos\n\nPer proof, ${runs} proofs each.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.buts), f(t.down), f(t.demos), f(t.sweeps), f(t.memories), pc(t.clean), pc(t.well)]),
      ['Party', 'Sessions', 'Buts', 'Walked back down', 'Magic shown', 'Sweeps', 'Memories given', 'Ends clean', 'Ends well']));
    notes(parties);
  },
  aelaerem() {
    const parties = chosen('parties', o.party, ['red-thread', 'crossed-threads', 'lamp-readers', 'four-candles', 'gatewrights', 'wind-riders', 'monks']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; visit(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const kept = visits(p, { loud: 'always', quieten: false }, runs); return { party: p.name, ...visits(p, {}, runs), keptClean: kept.clean, keptSessions: kept.sessions }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## A visit to Aelaerem\n\nPer visit, ${runs} visits each. The last two columns are the same party doing everything in the open and keeping the credit.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.open), f(t.missed), f(t.hollow), pc(t.clean), pc(t.well), f(t.keptSessions), pc(t.keptClean)]),
      ['Party', 'Sessions', 'Done in the open', 'Missed', 'Hollow Attention', 'Ends clean', 'Ends well', 'Sessions, credit kept', 'Clean, credit kept']));
    notes(parties);
  },
  oshiira() {
    const parties = chosen('parties', o.party, ['even-scale', 'red-thread', 'crossed-threads', 'lamp-readers', 'four-candles', 'gatewrights', 'wind-riders', 'monks']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; figure(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const early = figures(p, { lay: 1 }, runs); return { party: p.name, ...figures(p, {}, runs), earlyWell: early.well, earlyHungry: early.hungry, earlySessions: early.sessions }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## A figure in Oshiira\n\nPer figure, ${runs} figures each, followed to the end. The last three columns are the same party going to the counter as early as they can, when it always lands on somebody they never meant.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.witnesses), pc(t.quiet), pc(t.hungry), pc(t.clean), pc(t.well), f(t.earlySessions), pc(t.earlyHungry), pc(t.earlyWell)]),
      ['Party', 'Sessions', 'Witnesses left', 'Quiet offer taken', 'District hungry', 'Ends clean', 'Ends well', 'Sessions, early', 'Hungry, early', 'Ends well, early']));
    notes(parties);
  },
  banners() {
    const parties = chosen('parties', o.party, ['grayboars', 'four-candles', 'gatewrights', 'monks', 'wind-riders', 'lamp-readers', 'red-thread', 'crossed-threads']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; march(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const with_ = p => ({ ...p, characters: p.characters.map((c, i) => (i === 1 ? { ...c, patron: 'Myrmis' } : c)) });
    const rows = parties.map(p => {
      const [red, both, cold] = ['read', 'both', 'cold'].map(hand => seasons(p, { hand }, runs)), best = red.clean >= both.clean ? red : both;
      return { party: p.name, ...best, way: best === red ? 'fight' : 'both', fight: red.clean, plan: both.clean, coldWell: cold.well, coldLost: cold.lost, matron: seasons(with_(p), { hand: best === red ? 'read' : 'both' }, runs).clean };
    });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## A Black Banner season\n\nPer season, ${runs} seasons each. The first columns use whichever way suits the party: standing there themselves while they're fit to, or going with their own plan. "With Myrmis" makes one of them her follower.\n`);
    console.log(table(rows.map(t => [t.party, t.way, f(t.sessions), f(t.lost), pc(t.broke), pc(t.clean), pc(t.well), pc(t.fight), pc(t.plan), pc(t.matron), pc(t.coldWell), f(t.coldLost)]),
      ['Party', 'Way', 'Sessions', 'Names lost', 'Company breaks', 'Ends clean', 'Ends well', 'Clean, fighting', 'Clean, with the plan', 'Clean, with Myrmis', 'Ends well, sending others', 'Names lost, sending others']));
    notes(parties);
  },
  sihai() {
    const parties = chosen('parties', o.party, ['second-copy', 'red-thread', 'lamp-readers', 'four-candles', 'grayboars', 'even-scale', 'gatewrights', 'wind-riders', 'crossed-threads', 'monks']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; hearing(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const quick = hearings(p, { copy: 99 }, runs); return { party: p.name, ...hearings(p, {}, runs), quickSessions: quick.sessions, quickSpared: quick.spared, quickWell: quick.well, quickClean: quick.clean }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## A case in Sihai\n\nPer case, ${runs} cases each, copying before anyone comes and reading the last page as it is. "Spared" is the person who did it for love. The last four columns are the same party in a hurry, with no copying.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.ink), f(t.lost), pc(t.spared), pc(t.clean), pc(t.well), f(t.quickSessions), pc(t.quickSpared), pc(t.quickClean), pc(t.quickWell)]),
      ['Party', 'Sessions', 'Red Ink', 'Papers lost', 'Spared', 'Ends clean', 'Ends well', 'Sessions, hurried', 'Spared, hurried', 'Clean, hurried', 'Well, hurried']));
    notes(parties);
  },
  vhasia() {
    const parties = chosen('parties', o.party, ['gatewrights', 'crossed-threads', 'wind-riders', 'monks', 'grayboars', 'four-candles', 'red-thread', 'second-copy', 'lamp-readers']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; errand(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '600', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => {
      const each = Object.fromEntries(['open', 'shut', 'law', 'read'].map(gorget => [gorget, errands(p, { gorget }, runs)]));
      const [way, best] = Object.entries(each).sort((a, b) => b[1].clean - a[1].clean)[0];
      return { party: p.name, ...best, way: way === 'read' ? 'a mix' : way, tilt: each.open.clean, war: each.shut.clean, argue: each.law.clean };
    });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## An errand in Vhasia\n\nPer errand, ${runs} errands each. The first columns use whichever way suits the party. The last three meet every challenge the same way: gorget open, gorgets shut, or by argument.\n`);
    console.log(table(rows.map(t => [t.party, t.way, f(t.sessions), f(t.low), pc(t.virtue), pc(t.clean), pc(t.well), pc(t.tilt), pc(t.war), pc(t.argue)]),
      ['Party', 'Way', 'Sessions', 'Fewest Virtues', 'Victories by Virtue', 'Ends clean', 'Ends well', 'Clean, open', 'Clean, shut', 'Clean, by law']));
    notes(parties);
  },
  zakov() {
    const parties = chosen('parties', o.party, ['gatewrights', 'four-candles', 'wind-riders', 'monks', 'grayboars', 'crossed-threads', 'red-thread', 'second-copy', 'lamp-readers']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; tideRun(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const count = whole(o.runs ?? '600', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => {
      const each = Object.fromEntries(['read', 'swing', 'hold'].map(deck => [deck, tideRuns(p, { deck }, count)]));
      const [way, best] = Object.entries(each).sort((a, b) => b[1].clean - a[1].clean)[0];
      return { party: p.name, ...best, way: way === 'read' ? 'a mix' : way, mix: each.read.clean, swing: each.swing.clean, stand: each.hold.clean, dry: tideRuns(p, { deck: way, tide: false }, count).clean, pier: tideRuns(p, { deck: way, pier: 'hold' }, count).well };
    });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## A run in Zakov\n\nPer run, ${count} runs each. The first columns use whichever way suits the party. Then the same party doing one thing at every boarding, and the best way again, first with no thought for the tide, then holding the pier at the end of an Event whoever they are.\n`);
    console.log(table(rows.map(t => [t.party, t.way, f(t.sessions), f(t.low), f(t.called), pc(t.clean), pc(t.well), pc(t.mix), pc(t.swing), pc(t.stand), pc(t.dry), pc(t.pier)]),
      ['Party', 'Way', 'Sessions', 'Fewest ropes', 'Weight called in', 'Ends clean', 'Ends well', 'Clean, a mix', 'Clean, swinging', 'Clean, holding', 'Clean, ignoring the tide', 'Well, always holding the pier']));
    notes(parties);
  },
  linn() {
    const parties = chosen('parties', o.party, ['long-stroke', 'four-candles', 'lamp-readers', 'gatewrights', 'crossed-threads', 'monks', 'grayboars', 'red-thread', 'wind-riders', 'second-copy']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; voyage(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '600', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const mute = p => ({ ...p, characters: p.characters.map(c => ({ ...c, skills: { ...c.skills, performance: 0 } })) });
    const rows = parties.map(p => ({ party: p.name, ...voyages(p, {}, runs), quiet: voyages(p, { boast: 'never' }, runs).everybody, wait: voyages(p, { meet: 'wait' }, runs).clean, mute: voyages(mute(p), {}, runs).clean }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## A Linn saga\n\nPer voyage, ${runs} voyages each, boasting until they're in it and rowing out to meet what comes. Then the same crew keeping quiet, waiting things out, and with nobody who can sing.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.verses), f(t.good), pc(t.everybody), pc(t.clean), pc(t.well), pc(t.quiet), pc(t.wait), pc(t.mute)]),
      ['Party', 'Sessions', 'Verses', 'Good ones', 'Everybody in it', 'Ends clean', 'Ends well', 'Everybody in it, keeping quiet', 'Clean, waiting', 'Clean, no singer']));
    notes(parties);
  },
  valewood() {
    const parties = chosen('parties', o.party, ['green-cord', 'four-candles', 'red-thread', 'lamp-readers', 'second-copy', 'crossed-threads', 'grayboars', 'gatewrights', 'monks', 'wind-riders']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; guests(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => {
      const [mix, ask, take] = ['read', 'ask', 'take'].map(path => guestRuns(p, { path }, runs));
      return { party: p.name, ...ask, mix: mix.clean, mixSessions: mix.sessions, take: take.clean, takeSessions: take.sessions, unheard: guestRuns(p, { path: 'ask', heard: false }, runs).clean, cutClean: guestRuns(p, { answer: 'cut' }, runs).clean };
    });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Guests of the Valewood\n\nPer visit, ${runs} visits each, asking for everything. Then taking when there's leaf to spare, taking everything, asking with nobody the forest listens to, and cutting through whenever it asks.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.low), pc(t.woke), pc(t.clean), pc(t.well), `${pc(t.mix)} in ${f(t.mixSessions)}`, `${pc(t.take)} in ${f(t.takeSessions)}`, pc(t.unheard), pc(t.cutClean)]),
      ['Party', 'Sessions', 'Fewest green', 'Forest wakes', 'Ends clean', 'Ends well', 'Clean, a mix', 'Clean, taking', 'Clean, unheard', 'Clean, cutting through']));
    notes(parties);
  },
  acasia() {
    const parties = chosen('parties', o.party, ['green-cord', 'four-candles', 'red-thread', 'lamp-readers', 'second-copy', 'long-stroke', 'crossed-threads', 'grayboars', 'gatewrights', 'monks', 'wind-riders']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; acasian(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => {
      const [rest, last, use, word] = ['rest', 'last', 'use', 'word'].map(dead => acasianRuns(p, { dead, living: 'talk' }, runs));
      return { party: p.name, ...acasianRuns(p, {}, runs), rest: rest.clean, last: last.clean, use: use.well, useSessions: use.sessions, useCurse: use.curse, words: word.clean, unheard: acasianRuns(p, { heard: false }, runs).clean };
    });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Walking an Acasian Road\n\nPer road, ${runs} roads each, picking whatever suits them at each crossroads. Then with nobody the dead answer, always resting them, resting them twice and using them once, always giving a word, and always using them (which never ends clean).\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.curse), pc(t.clean), pc(t.well), pc(t.unheard), pc(t.rest), pc(t.last), pc(t.words), `${pc(t.use)} in ${f(t.useSessions)}, Curse ${f(t.useCurse)}`]),
      ['Party', 'Sessions', 'Curse at the end', 'Ends clean', 'Ends well', 'Clean, unanswered', 'Clean, resting', 'Clean, using once', 'Clean, words only', 'Well, always using']));
    notes(parties);
  },
  ecktoria() {
    const parties = chosen('parties', o.party, ['crossed-threads', 'even-scale', 'lamp-readers', 'red-thread', 'long-stroke', 'green-cord', 'wind-riders', 'four-candles', 'second-copy', 'gatewrights', 'grayboars', 'monks']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; masque(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => {
      const [be, truth, blame, steel] = ['be', 'truth', 'blame', 'steel'].map(asked => masques(p, { asked }, runs));
      return { party: p.name, ...masques(p, {}, runs), be: be.clean, truthful: truth.clean, blame: blame.well, blameList: blame.list, steel: steel.clean, uncovered: masques(p, { mend: false }, runs).clean };
    });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## A Night in Masks\n\nPer night, ${runs} nights each, answering however suits whoever is asked. Then always keeping the mask on, always taking it off, always drawing steel, never covering for each other, and always putting it on somebody else (which never ends clean).\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.masks), pc(t.vigil), pc(t.clean), pc(t.well), pc(t.be), pc(t.truthful), pc(t.steel), pc(t.uncovered), `${pc(t.blame)}, List ${f(t.blameList)}`]),
      ['Party', 'Sessions', 'Still masked', 'Vigil comes', 'Ends clean', 'Ends well', 'Clean, lying', 'Clean, truthful', 'Clean, steel', 'Clean, no cover', 'Well, blaming']));
    notes(parties);
  },
  viterra() {
    const parties = chosen('parties', o.party, ['good-behavior', 'second-copy', 'even-scale', 'lamp-readers', 'crossed-threads', 'monks', 'wind-riders', 'red-thread', 'grayboars', 'gatewrights', 'green-cord', 'long-stroke', 'four-candles']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; suit(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => ({ party: p.name, ...suits(p, {}, runs), fair: suits(p, { buy: 'never' }, runs).clean, bribed: suits(p, { buy: 'always' }, runs).clean, unspied: suits(p, { spy: false }, runs).clean, unsworn: suits(p, { patron: false }, runs).clean }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## A Suit in Viterra\n\nPer suit, ${runs} suits each, helping a stone along only when they'd likely lose it. Clean is all three stones, no treason, and no bond called. Then always arguing fairly, always helping it along, never finding out what's coming, and with no Patron of the law.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), pc(t.precedent), pc(t.equity), pc(t.force), f(t.called), pc(t.treason), pc(t.clean), pc(t.well), pc(t.fair), pc(t.bribed), pc(t.unspied), pc(t.unsworn)]),
      ['Party', 'Sessions', 'Precedent', 'Equity', 'Force', 'Bonds called', 'Treason', 'Ends clean', 'Ends well', 'Clean, fair', 'Clean, bought', 'Clean, no spying', 'Clean, no Patron']));
    notes(parties);
  },
  vilikari() {
    const parties = chosen('parties', o.party, ['two-collars', 'crossed-threads', 'good-behavior', 'monks', 'second-copy', 'red-thread', 'even-scale', 'green-cord', 'grayboars', 'wind-riders', 'gatewrights', 'four-candles', 'lamp-readers', 'long-stroke']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; crossing(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => ({ party: p.name, ...crossings(p, {}, runs), alone: crossings(p, { pair: 0 }, runs).clean, roaring: crossings(p, { answer: 'roar', pair: 0 }, runs).clean, foxing: crossings(p, { answer: 'fox', pair: 0 }, runs).clean, lawful: crossings(p, { answer: 'both', pair: 0 }, runs).clean }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Between the Marble and the Grass\n\nPer crossing, ${runs} crossings each, answering however suits the place and the Dial, with the barbarian and the fox together at the last. Clean is five shares, the Dial within a step of the middle, and nobody's people. Then with no pair, and always the barbarian, always the fox, or always both laws.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.load), f(t.off), pc(t.claimed), pc(t.clean), pc(t.well), pc(t.alone), pc(t.roaring), pc(t.foxing), pc(t.lawful)]),
      ['Party', 'Sessions', 'Shares left', 'Dial off middle', 'Other law comes', 'Ends clean', 'Ends well', 'Clean, no pair', 'Clean, barbarian', 'Clean, fox', 'Clean, both laws']));
    notes(parties);
  },
  ubral() {
    const parties = chosen('parties', o.party, ['the-drove', 'long-stroke', 'good-behavior', 'second-copy', 'red-thread', 'crossed-threads', 'two-collars', 'four-candles', 'green-cord', 'even-scale', 'lamp-readers', 'grayboars', 'gatewrights', 'monks', 'wind-riders']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; drove(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const t = droves(p, {}, runs), lifted = droves(p, { lift: true }, runs); return { party: p.name, ...t, always: droves(p, { chase: 'always' }, runs).clean, never: droves(p, { chase: 'never' }, runs).clean, liftAwake: lifted.awake }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Twenty-One Cows\n\nPer drove, ${runs} droves each. Clean is all twenty-one, the feud asleep, and none of them somebody else's. Then always going after the reivers, never going after them, and how often the feud wakes if they take the herd on the next hill.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), Math.round(t.herd * 3), f(t.gifts), pc(t.awake), pc(t.clean), pc(t.well), pc(t.always), pc(t.never), pc(t.liftAwake)]),
      ['Party', 'Sessions', 'Cows at the end', 'Good tables', 'Feud wakes', 'Ends clean', 'Ends well', 'Clean, always chasing', 'Clean, never chasing', 'Feud wakes, lifting']));
    notes(parties);
  },
  theona() {
    const parties = chosen('parties', o.party, ['the-quiet-house', 'even-scale', 'red-thread', 'good-behavior', 'lamp-readers', 'second-copy', 'the-drove', 'long-stroke', 'two-collars', 'crossed-threads', 'green-cord', 'four-candles', 'wind-riders', 'grayboars', 'gatewrights', 'monks']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; wake(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => ({ party: p.name, ...wakes(p, {}, runs), roomy: wakes(p, { answer: 'room' }, runs).clean, loud: wakes(p, { answer: 'say' }, runs).clean, unhushed: wakes(p, { hush: false }, runs).clean }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## A Theonan Wake\n\nPer wake, ${runs} wakes each, making room for them unless it's likely to go badly. Clean is at least two candles burning and none out, a count under eight, and nothing slipping out at the grave. Then always making room, always saying the true thing, and never bringing the count down.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.count), pc(t.host), f(t.said), f(t.out), pc(t.clean), pc(t.well), pc(t.roomy), pc(t.loud), pc(t.unhushed)]),
      ['Party', 'Sessions', 'The count', 'Hooves', 'Said aloud', 'Candles out', 'Ends clean', 'Ends well', 'Clean, making room', 'Clean, saying it all', 'Clean, no courtesies']));
    notes(parties);
  },
  kahfagia() {
    const parties = chosen('parties', o.party, ['dark-lantern', 'even-scale', 'good-behavior', 'crossed-threads', 'the-drove', 'lamp-readers', 'red-thread', 'long-stroke', 'monks', 'two-collars', 'grayboars', 'second-copy', 'green-cord', 'wind-riders', 'gatewrights', 'the-quiet-house', 'four-candles']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; lights(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => ({ party: p.name, ...lightRuns(p, {}, runs), reading: lightRuns(p, { light: 'read' }, runs).clean, moving: lightRuns(p, { light: 'move' }, runs).clean, movedRocks: lightRuns(p, { light: 'move' }, runs).rocks, helped: lightRuns(p, { light: 'mirror' }, runs).full, unhoused: lightRuns(p, { house: false }, runs).clean }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Three Lights\n\nPer night, ${runs} nights each, dealing with each light however suits them. Clean is the ship in, three threads, nobody else on the rocks, and the chair still empty. Then always reading the light, always moving it (and crews lost), how often the chair fills if they always take the help, and never going to the house.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.threads), f(t.rocks), pc(t.full), pc(t.clean), pc(t.well), pc(t.reading), `${pc(t.moving)}, ${f(t.movedRocks)} lost`, pc(t.helped), pc(t.unhoused)]),
      ['Party', 'Sessions', 'Threads', 'Crews lost', 'Chair fills', 'Ends clean', 'Ends well', 'Clean, reading', 'Clean, moving', 'Chair fills, helped', 'Clean, no house']));
    notes(parties);
  },
  fhara() {
    const parties = chosen('parties', o.party, ['empty-cushion', 'even-scale', 'the-quiet-house', 'red-thread', 'lamp-readers', 'dark-lantern', 'good-behavior', 'the-drove', 'second-copy', 'crossed-threads', 'green-cord', 'two-collars', 'long-stroke', 'four-candles', 'grayboars', 'wind-riders', 'gatewrights', 'monks']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; well(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => ({ party: p.name, ...wells(p, {}, runs), never: wells(p, { third: 'never' }, runs).clean, trust: wells(p, { third: 'trust' }, runs).clean, unwatched: wells(p, { watch: false }, runs).clean, unsought: wells(p, { look: false }, runs).clean }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Three Cups\n\nPer well, ${runs} wells each, pouring the third only for somebody they know will keep it. Clean is everybody watered, a cup for the cushion, and no third cup broken. Settled is that with the other two bound for good. Then always stopping at two, trusting anybody they aren't sure of, never watching the guests, and never looking for water.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.found), f(t.spilled), f(t.dry), pc(t.clean), pc(t.settled), pc(t.well), pc(t.never), pc(t.trust), pc(t.unwatched), pc(t.unsought)]),
      ['Party', 'Sessions', 'Found', 'Lost', 'Went without', 'Ends clean', 'Settled', 'Ends well', 'Clean, never a third', 'Clean, trusting', 'Clean, not watching', 'Clean, not looking']));
    notes(parties);
  },
  taharka() {
    const parties = chosen('parties', o.party, ['fourth-guest', 'empty-cushion', 'dark-lantern', 'even-scale', 'the-quiet-house', 'red-thread', 'lamp-readers', 'good-behavior', 'green-cord', 'second-copy', 'crossed-threads', 'the-drove', 'four-candles', 'wind-riders', 'two-collars', 'grayboars', 'long-stroke', 'monks', 'gatewrights']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; climb(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => ({ party: p.name, ...climbs(p, {}, runs), guest: climbs(p, { way: 'guest' }, runs).clean, family: climbs(p, { way: 'family' }, runs).clean, unasked: climbs(p, { ask: false }, runs).clean, unridden: climbs(p, { horse: false }, runs).clean }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## The Fourth Guest\n\nPer climb, ${runs} climbs each, coming in as family at one house at most. Clean is all three houses speaking, at least two things kept, and the ship not gone. Whole is that with all three things kept. Then always as a guest, always as family, never asking about the founders, and never answering a horse.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.days), f(t.speak), f(t.taken), pc(t.gone), pc(t.clean), pc(t.whole), pc(t.well), pc(t.guest), pc(t.family), pc(t.unasked), pc(t.unridden)]),
      ['Party', 'Sessions', 'Days left', 'Houses', 'Given up', 'Ship gone', 'Ends clean', 'Whole', 'Ends well', 'Clean, always a guest', 'Clean, always family', 'Clean, not asking', 'Clean, no horses']));
    notes(parties);
  },
  ashaan() {
    const parties = chosen('parties', o.party, ['three-knocks', 'crossed-threads', 'dark-lantern', 'red-thread', 'even-scale', 'fourth-guest', 'good-behavior', 'green-cord', 'lamp-readers', 'empty-cushion', 'the-drove', 'the-quiet-house', 'second-copy', 'two-collars', 'gatewrights', 'monks', 'four-candles', 'long-stroke', 'wind-riders', 'grayboars']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; skulls(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => ({ party: p.name, ...skullNights(p, {}, runs), out: skullNights(p, { way: 'out' }, runs).clean, knock: skullNights(p, { way: 'knock' }, runs).clean, unseen: skullNights(p, { seam: false }, runs).clean }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## The Night of the Skulls\n\nPer night, ${runs} nights each, knocking when the Attention stands at 3 or more. Clean is the barge away and nobody struck. Unknown is that with no door ever opened. Then always keeping them company, always knocking while there are doors, and never looking for the one in the Hand who is still a person.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.fights), f(t.opened), f(t.struck), pc(t.clean), pc(t.unknown), pc(t.well), pc(t.out), pc(t.knock), pc(t.unseen)]),
      ['Party', 'Sessions', 'Fights', 'Doors', 'Struck', 'Ends clean', 'Unknown', 'Ends well', 'Clean, always walking', 'Clean, always knocking', 'Clean, trusting nobody']));
    notes(parties);
  },
  pereshi() {
    const parties = chosen('parties', o.party, ['night-watch', 'three-knocks', 'even-scale', 'dark-lantern', 'red-thread', 'crossed-threads', 'fourth-guest', 'empty-cushion', 'the-quiet-house', 'lamp-readers', 'the-drove', 'two-collars', 'good-behavior', 'green-cord', 'second-copy', 'four-candles', 'grayboars', 'wind-riders', 'long-stroke', 'monks', 'gatewrights']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; vigil(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => ({ party: p.name, ...vigils(p, {}, runs), one: vigils(p, { flame: 'first' }, runs).clean, two: vigils(p, { flame: 'second' }, runs).clean, mixed: vigils(p, { flame: 'mixed' }, runs), deaf: vigils(p, { flame: 'first', listen: false }, runs).clean }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Two Bowls\n\nPer watch, ${runs} watches each, keeping to the flame that suits them. Clean is everything in one bowl, three answers, and a fire that never burned lower. Then keeping to the first flame, keeping to the second, doing whatever is easiest, and keeping to the first without ever listening to anybody.\n`);
    console.log(table(rows.map(t => [t.party, t.liars ? 'second' : 'first', f(t.sessions), f(t.told), f(t.lower), f(t.answers), pc(t.clean), pc(t.well), pc(t.one), pc(t.two), pc(t.mixed.clean), pc(t.deaf)]),
      ['Party', 'Flame', 'Sessions', 'Told', 'Burned lower', 'Answers', 'Ends clean', 'Ends well', 'Clean, first', 'Clean, second', 'Clean, easiest', 'Clean, not listening']));
    notes(parties);
  },
  himadri() {
    const parties = chosen('parties', o.party, ['one-rope', 'monks', 'the-drove', 'wind-riders', 'long-stroke', 'two-collars', 'the-quiet-house', 'second-copy', 'green-cord', 'empty-cushion', 'gatewrights', 'night-watch', 'dark-lantern', 'red-thread', 'fourth-guest', 'good-behavior', 'grayboars', 'even-scale', 'crossed-threads', 'four-candles', 'lamp-readers', 'three-knocks']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; ascent(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const never = ascents(p, { voice: 'never' }, runs); return { party: p.name, ...ascents(p, {}, runs), never: never.clean, arrive: never.well, always: ascents(p, { voice: 'always' }, runs).well, unroped: ascents(p, { rope: false }, runs).clean, unrested: ascents(p, { camp: false }, runs).clean }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## A Promise of Warmth\n\nPer climb, ${runs} climbs each, saying yes to the voice only when somebody has nothing left. Clean is the relief delivered, nothing taken, and everybody warm enough to walk down. Well is the relief delivered. Then how often they get there if they never say yes, and if they always do, and how clean it is if nobody takes the cold for anybody else, or if they never stop.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.lost), f(t.shared), f(t.left), f(t.taken), pc(t.clean), pc(t.well), pc(t.arrive), pc(t.always), pc(t.unroped), pc(t.unrested)]),
      ['Party', 'Sessions', 'Warmth lost', 'Taken for others', 'Left', 'Said yes', 'Ends clean', 'Ends well', 'Well, never yes', 'Well, always yes', 'Clean, unroped', 'Clean, no rest']));
    notes(parties);
  },
  tulkani() {
    const parties = chosen('parties', o.party, ['story-sellers', 'night-watch', 'fourth-guest', 'good-behavior', 'red-thread', 'the-drove', 'even-scale', 'three-knocks', 'the-quiet-house', 'dark-lantern', 'lamp-readers', 'empty-cushion', 'second-copy', 'green-cord', 'four-candles', 'crossed-threads', 'two-collars', 'long-stroke', 'one-rope', 'grayboars', 'wind-riders', 'monks', 'gatewrights']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; circle(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const untie = circles(p, { answer: 'untie' }, runs); return { party: p.name, ...circles(p, {}, runs), untied: untie.knots, cordPays: untie.clean, careful: circles(p, { answer: 'read' }, runs).clean }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## The Oldest Cord\n\nPer visit, ${runs} visits each, always going out to the edge. The cord starts with 6 knots. Clean is all three strands tied, the visitor satisfied, and the cord no shorter than when they came. Well is the visitor satisfied. Then the cord, and how clean it is, if the judge always unties a knot instead, and if only a good teller ever goes.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.asked), f(t.tied), f(t.knots), pc(t.clean), pc(t.well), f(t.untied), pc(t.cordPays), pc(t.careful)]),
      ['Party', 'Sessions', 'Visits', 'Strands tied', 'Knots', 'Ends clean', 'Ends well', 'Knots, cord pays', 'Clean, cord pays', 'Clean, good tellers only']));
    notes(parties);
  },
  sidhi() {
    const parties = chosen('parties', o.party, ['lighthouse-boat', 'one-rope', 'even-scale', 'two-collars', 'dark-lantern', 'red-thread', 'three-knocks', 'the-quiet-house', 'green-cord', 'the-drove', 'empty-cushion', 'second-copy', 'lamp-readers', 'night-watch', 'monks', 'good-behavior', 'crossed-threads', 'fourth-guest', 'story-sellers', 'wind-riders', 'gatewrights', 'grayboars', 'long-stroke', 'four-candles']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; homeward(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const keep = homewards(p, { room: 'keep' }, runs); return { party: p.name, ...homewards(p, {}, runs), kept: keep.left, keep: keep.clean, bare: homewards(p, { room: 'bare' }, runs).clean }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Room in the Boat\n\nPer crossing, ${runs} crossings each, leaving a thing on the beach whenever somebody needs its place. Six people ask to come, and the cutter starts 3 lengths back. Clean is all of them home, and the cutter no nearer. Well is a safe landing. Then how many are left behind if the crew never gives a thing up, and how clean it is that way, or if they leave everything on the first beach.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.seen), f(t.used), f(t.ashore), f(t.gap), pc(t.clean), pc(t.well), f(t.kept), pc(t.keep), pc(t.bare)]),
      ['Party', 'Sessions', 'Times seen', 'Things used', 'Left on beaches', 'Cutter', 'Ends clean', 'Ends well', 'People left, keeping things', 'Clean, keeping things', 'Clean, bare boat']));
    notes(parties);
  },
  brass() {
    const parties = chosen('parties', o.party, ['four-umbrellas', 'even-scale', 'lighthouse-boat', 'crossed-threads', 'red-thread', 'dark-lantern', 'the-quiet-house', 'story-sellers', 'good-behavior', 'the-drove', 'second-copy', 'night-watch', 'empty-cushion', 'one-rope', 'lamp-readers', 'three-knocks', 'fourth-guest', 'green-cord', 'two-collars', 'grayboars', 'wind-riders', 'long-stroke', 'four-candles', 'gatewrights', 'monks']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; monsoon(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const pass = monsoons(p, { blame: 'pass' }, runs); return { party: p.name, ...monsoons(p, {}, runs), ride: monsoons(p, { blame: 'none' }, runs).clean, quiet: pass.well, framed: pass.passed, pass: pass.clean }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Before the Rain\n\nPer season, ${runs} seasons each, saying "it was me" when they can. All three tempers start at 3, and at 5 somebody fires. Clean is no shots, all three cooler than they started, and nobody blamed who didn't offer. Well is no shots and a good ending. Then how clean it is if they let it ride. Then how well it goes, how many people get blamed, and how clean it is, if they always say it was somebody else.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.took), f(t.hottest), pc(t.clean), pc(t.well), pc(t.ride), pc(t.quiet), f(t.framed), pc(t.pass)]),
      ['Party', 'Sessions', 'Owned up', 'Hottest', 'Ends clean', 'Ends well', 'Clean, let it ride', 'Well, blame others', 'Blamed', 'Clean, blame others']));
    notes(parties);
  },
  dhahara() {
    const parties = chosen('parties', o.party, ['advance-party', 'good-behavior', 'empty-cushion', 'the-drove', 'crossed-threads', 'fourth-guest', 'lighthouse-boat', 'red-thread', 'the-quiet-house', 'three-knocks', 'even-scale', 'story-sellers', 'second-copy', 'four-umbrellas', 'dark-lantern', 'night-watch', 'green-cord', 'two-collars', 'lamp-readers', 'one-rope', 'monks', 'four-candles', 'grayboars', 'gatewrights', 'long-stroke', 'wind-riders']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; procession(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const promise = processions(p, { soothe: 'promise' }, runs); return { party: p.name, ...processions(p, {}, runs), sulk: processions(p, { soothe: 'sulk' }, runs).clean, owed: promise.promises, pact: promise.well, bought: promise.clean }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Eight Kings on One Road\n\nPer procession, ${runs} processions each, hearing out every king who's slighted. Clean is the Pact renewed with at least seven of the eight, and no more than one promise to break. Well is the Pact, with five or more. Then how clean it is if they're left to sulk. Then how much is promised, how often there's a Pact, and how clean it is, if every king is promised something.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.slights), f(t.kings), pc(t.clean), pc(t.well), pc(t.sulk), f(t.owed), pc(t.pact), pc(t.bought)]),
      ['Party', 'Sessions', 'Slights', 'Kings', 'Ends clean', 'Ends well', 'Clean, let them sulk', 'Promises', 'Pact, on promises', 'Clean, on promises']));
    notes(parties);
  },
  ayokha() {
    const parties = chosen('parties', o.party, ['seed-boat', 'even-scale', 'dark-lantern', 'lamp-readers', 'advance-party', 'red-thread', 'good-behavior', 'the-quiet-house', 'one-rope', 'fourth-guest', 'night-watch', 'second-copy', 'empty-cushion', 'the-drove', 'story-sellers', 'three-knocks', 'green-cord', 'grayboars', 'four-umbrellas', 'lighthouse-boat', 'four-candles', 'wind-riders', 'two-collars', 'crossed-threads', 'long-stroke', 'monks', 'gatewrights']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; sowing(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const wait = sowings(p, { trust: 'wait' }, runs); return { party: p.name, ...sowings(p, {}, runs), palace: sowings(p, { trust: 'calendar' }, runs).clean, late: wait.clean, half: wait.good }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Eight Baskets of Seed\n\nPer season, ${runs} seasons each, putting the seed out on the night they think it'll rain. Good is baskets in the ground, or kept if it never rained. Clean is six or more. Well is three or more. Then how clean it is if they follow the palace's date, and if they never put any out until it's raining, with how many baskets that saves.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.signs), f(t.knew), f(t.stolen), f(t.good), pc(t.clean), pc(t.well), pc(t.palace), pc(t.late), f(t.half)]),
      ['Party', 'Sessions', 'Signs', 'Nights they knew', 'Baskets lost', 'Good', 'Ends clean', 'Ends well', 'Clean, palace date', 'Clean, wait for it', 'Good, wait for it']));
    notes(parties);
  },
  nihori() {
    const parties = chosen('parties', o.party, ['seconds', 'the-quiet-house', 'empty-cushion', 'the-drove', 'red-thread', 'dark-lantern', 'even-scale', 'good-behavior', 'lighthouse-boat', 'crossed-threads', 'lamp-readers', 'fourth-guest', 'second-copy', 'seed-boat', 'four-umbrellas', 'advance-party', 'two-collars', 'story-sellers', 'night-watch', 'three-knocks', 'green-cord', 'four-candles', 'gatewrights', 'long-stroke', 'grayboars', 'wind-riders', 'one-rope', 'monks']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; contest(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => ({ party: p.name, ...contests(p, {}, runs), first: contests(p, { call: 'first' }, runs).clean, last: contests(p, { call: 'last' }, runs).clean, draw: contests(p, { rough: true }, runs).well }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Who Calls the End\n\nPer quarrel, ${runs} quarrels each, calling the end once the sky's clear. Clean is a good ending with a clear sky. Well is a good ending with the storm still offshore. Then how clean it is if they always stop at the first bell, or always go to the third, and how often it goes well if somebody just draws.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.bells), pc(t.ashore), pc(t.clean), pc(t.well), pc(t.first), pc(t.last), pc(t.draw)]),
      ['Party', 'Sessions', 'Bells', 'Storm ashore', 'Clean', 'Well', 'Clean, first bell', 'Clean, third bell', 'Well, just draws']));
  },
  kuvani() {
    const parties = chosen('parties', o.party, ['spare-horse', 'even-scale', 'advance-party', 'seconds', 'empty-cushion', 'lighthouse-boat', 'one-rope', 'story-sellers', 'the-drove', 'dark-lantern', 'the-quiet-house', 'red-thread', 'fourth-guest', 'three-knocks', 'crossed-threads', 'second-copy', 'seed-boat', 'good-behavior', 'four-umbrellas', 'night-watch', 'long-stroke', 'lamp-readers', 'two-collars', 'green-cord', 'grayboars', 'four-candles', 'wind-riders', 'gatewrights', 'monks']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; census(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => ({ party: p.name, ...censuses(p, {}, runs), save: censuses(p, { write: 'save' }, runs).clean, exact: censuses(p, { write: 'exact' }, runs).clean, skip: censuses(p, { write: 'skip' }, runs).clean }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## About Forty\n\nPer round, ${runs} rounds each, writing "about" whenever somebody needs it. Clean is a good ending with nobody lost and nobody left out. Well is a good ending. Then how clean it is if they stop at three abouts, if they never use one, and if they leave people out instead.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.abouts), f(t.lost), pc(t.clean), pc(t.well), pc(t.save), pc(t.exact), pc(t.skip)]),
      ['Party', 'Sessions', 'Abouts left', 'Households lost', 'Clean', 'Well', 'Clean, three abouts', 'Clean, exact', 'Clean, left out']));
  },
  sekogo() {
    const parties = chosen('parties', o.party, ['long-ladder', 'lighthouse-boat', 'seconds', 'the-quiet-house', 'the-drove', 'good-behavior', 'advance-party', 'crossed-threads', 'empty-cushion', 'red-thread', 'even-scale', 'four-umbrellas', 'dark-lantern', 'story-sellers', 'one-rope', 'second-copy', 'green-cord', 'night-watch', 'fourth-guest', 'seed-boat', 'three-knocks', 'two-collars', 'spare-horse', 'lamp-readers', 'long-stroke', 'grayboars', 'gatewrights', 'four-candles', 'monks', 'wind-riders']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; harvest(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const b = harvests(p, { way: 'bloom' }, runs); return { party: p.name, ...harvests(p, {}, runs), late: harvests(p, { way: 'late' }, runs).clean, honey: harvests(p, { way: 'honey' }, runs).clean, blossom: b.well, cost: b.bloom }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Promised in a Good Year\n\nPer harvest, ${runs} harvests each, telling two people early and then doing whatever's likeliest. Clean is a good ending with no cords left on, and the trees all right. Well is a good ending with one cord left on, at most. Then how clean it is if they leave the telling until late, and if they never tell anybody. Last, how often it goes well if they'd say yes to the Waker, and how often they need to.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.pots), f(t.off), f(t.dug), pc(t.clean), pc(t.well), pc(t.late), pc(t.honey), pc(t.blossom), pc(t.cost)]),
      ['Party', 'Sessions', 'Pots', 'Told', 'Ground opened', 'Clean', 'Well', 'Clean, told late', 'Clean, told nobody', 'Well, with the Waker', 'Took the offer']));
  },
  ngomebe() {
    const parties = chosen('parties', o.party, ['two-hammers', 'even-scale', 'one-rope', 'the-quiet-house', 'seconds', 'seed-boat', 'advance-party', 'red-thread', 'long-stroke', 'spare-horse', 'dark-lantern', 'second-copy', 'the-drove', 'empty-cushion', 'lamp-readers', 'story-sellers', 'crossed-threads', 'wind-riders', 'four-umbrellas', 'night-watch', 'lighthouse-boat', 'three-knocks', 'fourth-guest', 'good-behavior', 'two-collars', 'gatewrights', 'grayboars', 'green-cord', 'long-ladder', 'monks', 'four-candles']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; migration(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => ({ party: p.name, ...migrations(p, {}, runs), ring: migrations(p, { pace: 'ring' }, runs).clean, push: migrations(p, { pace: 'push' }, runs).clean, beside: migrations(p, { pace: 'share' }, runs).clean }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Two to a Stone\n\nPer walk, ${runs} walks each, stopping before she has to ring. Clean is a good ending with no years lost. Well is a good ending with one, at most. Then how clean it is if they wait until she rings, if they never stop, and if they take turns under the stone beside her.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.stands), f(t.sunk), f(t.years), pc(t.clean), pc(t.well), pc(t.ring), pc(t.push), pc(t.beside)]),
      ['Party', 'Sessions', 'Stands', 'Sunk', 'Years', 'Clean', 'Well', 'Clean, when she rings', 'Clean, never stops', 'Clean, taking turns']));
  },
  crimson() {
    const parties = chosen('parties', o.party, ['even-hands', 'spare-horse', 'two-hammers', 'even-scale', 'red-thread', 'dark-lantern', 'four-umbrellas', 'story-sellers', 'the-quiet-house', 'one-rope', 'seconds', 'seed-boat', 'lighthouse-boat', 'the-drove', 'long-stroke', 'advance-party', 'crossed-threads', 'empty-cushion', 'second-copy', 'two-collars', 'lamp-readers', 'wind-riders', 'good-behavior', 'long-ladder', 'three-knocks', 'night-watch', 'fourth-guest', 'grayboars', 'green-cord', 'four-candles', 'gatewrights', 'monks']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; weaving(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => ({ party: p.name, ...weavings(p, {}, runs), none: weavings(p, { ask: 0 }, runs).clean, all: weavings(p, { ask: 3 }, runs).clean, late: weavings(p, { back: 9 }, runs).clean }));
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## One Night's Bridge\n\nPer night, ${runs} nights each, asking for one or two to help, and putting it back as they go. Clean is the bridge up, a good ending, and nothing left over. Well is one or two stones left over, at most. Then how clean it is if they never ask, if they always ask for three, and if they leave the putting back until the bridge is up.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), pc(t.up), f(t.asked), f(t.backs), f(t.stones), pc(t.clean), pc(t.well), pc(t.none), pc(t.all), pc(t.late)]),
      ['Party', 'Sessions', 'Bridge up', 'Asked for', 'Hours putting back', 'Left over', 'Clean', 'Well', 'Clean, never asks', 'Clean, asks for three', 'Clean, puts back late']));
  },
  midh() {
    const parties = chosen('parties', o.party, ['black-goat', 'crossed-threads', 'dark-lantern', 'four-umbrellas', 'grayboars', 'seconds', 'even-scale', 'monks', 'gatewrights', 'lighthouse-boat', 'second-copy', 'long-stroke', 'two-collars', 'good-behavior', 'spare-horse', 'the-drove', 'long-ladder', 'wind-riders', 'three-knocks', 'green-cord', 'red-thread', 'empty-cushion', 'the-quiet-house', 'two-hammers', 'one-rope', 'seed-boat', 'four-candles', 'even-hands', 'story-sellers', 'night-watch', 'advance-party', 'fourth-guest', 'lamp-readers']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; caper(parties[0], { log, purses: 3 }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const [a, c, d] = [1, 3, 4].map(purses => capers(p, { purses }, runs)); return { party: p.name, ...capers(p, {}, runs), one: a.kept, three: c.clean, threeKept: c.kept, four: d.clean, fourKept: d.kept }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Everybody's Money\n\nPer night, ${runs} nights each, taking two people's money. Clean is getting away with it and keeping both purses. Well is getting away with it. Then how many purses they end up with if they take one, two, three or four, and how clean three and four are.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.noise), f(t.harm), pc(t.clean), pc(t.well), f(t.one), f(t.kept), f(t.threeKept), f(t.fourKept), pc(t.three), pc(t.four)]),
      ['Party', 'Sessions', 'Noise', 'Harm', 'Clean', 'Well', 'Took 1, kept', 'Took 2, kept', 'Took 3, kept', 'Took 4, kept', 'Clean, three', 'Clean, four']));
  },
  aelinnel() {
    const parties = chosen('parties', o.party, ['stair-sitters', 'black-goat', 'advance-party', 'lamp-readers', 'the-drove', 'grayboars', 'second-copy', 'wind-riders', 'story-sellers', 'crossed-threads', 'the-quiet-house', 'even-hands', 'empty-cushion', 'two-hammers', 'night-watch', 'four-umbrellas', 'fourth-guest', 'long-ladder', 'gatewrights', 'monks']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; evening(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const [ask, watch, copy, blunder] = ['ask', 'watch', 'copy', 'blunder'].map(plan => evenings(p, { plan }, runs).clean); return { party: p.name, ...evenings(p, {}, runs), ask, watch, copy, blunder }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## It Would Be Rude to Say\n\nPer evening, ${runs} evenings each, asking some of the time and watching the rest. Clean is getting what they came for with nobody out of quiet. Well is getting what they came for. Then clean if they always ask, always watch, only copy, or just do as they like.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.thorns), f(t.stairs), pc(t.clean), pc(t.well), pc(t.ask), pc(t.watch), pc(t.copy), pc(t.blunder)]),
      ['Party', 'Sessions', 'Thorns', 'Stairs', 'Clean', 'Well', 'Always ask', 'Always watch', 'Only copy', 'As they like']));
  },
  inland() {
    const parties = chosen('parties', o.party, ['spring-tide', 'two-hammers', 'even-hands', 'seed-boat', 'stair-sitters', 'black-goat', 'four-umbrellas', 'wind-riders', 'crossed-threads', 'one-rope', 'empty-cushion', 'advance-party', 'gatewrights', 'lighthouse-boat', 'grayboars', 'lamp-readers', 'story-sellers', 'monks', 'long-ladder', 'fourth-guest']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; tide(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const [none, most, plank] = [{ open: 0 }, { open: 0.7 }, { plank: true }].map(x => tides(p, x, runs)); return { party: p.name, ...tides(p, {}, runs), none: none.clean, noneDry: none.dry, most: most.clean, mostDry: most.dry, plank: plank.clean, plankDry: plank.dry }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Put the Plank Down\n\nPer night, ${runs} nights each, opening about a third of the line. Clean is nothing gone that they hadn't chosen. Then clean, and how many places are dry in the morning, if they open none, open most, or leave the plank up.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.harm), pc(t.clean), f(t.dry), f(t.wet), f(t.lost), `${pc(t.none)}, ${f(t.noneDry)}`, `${pc(t.most)}, ${f(t.mostDry)}`, `${pc(t.plank)}, ${f(t.plankDry)}`]),
      ['Party', 'Sessions', 'Harm', 'Clean', 'Dry', 'Wet', 'Gone', 'Open none', 'Open most', 'With the plank']));
  },
  rota() {
    const parties = chosen('parties', o.party, ['east-thread', 'one-rope', 'seed-boat', 'empty-cushion', 'spring-tide', 'even-hands', 'lighthouse-boat', 'two-hammers', 'crossed-threads', 'advance-party', 'the-drove', 'four-umbrellas', 'long-ladder', 'wind-riders', 'fourth-guest', 'story-sellers', 'stair-sitters', 'gatewrights', 'monks', 'lamp-readers', 'black-goat', 'grayboars']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; week(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const [order, once, often] = [{ plan: false }, { again: false }, { leave: 0, again: false }].map(x => weeks(p, x, runs)); return { party: p.name, ...weeks(p, {}, runs), order: order.clean, once: once.clean, often: often.clean, oftenWell: often.well }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Whose Turn Is It\n\nPer week, ${runs} weeks each, planning the board and doing it all themselves. Clean is caught up, with no new column. Well is a good ending. Then clean if they just go round in order, or let it stand when it's been done for them once; and clean and well if they stay in bed.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.drift), f(t.tired), pc(t.clean), pc(t.well), pc(t.order), pc(t.once), `${pc(t.often)}, ${pc(t.oftenWell)}`]),
      ['Party', 'Sessions', 'Drift', 'Tired', 'Clean', 'Well', 'In order', 'Let it stand', 'Stay in bed']));
  },
  cord() {
    const parties = chosen('parties', o.party, ['noon-lamp', 'spring-tide', 'four-umbrellas', 'empty-cushion', 'advance-party', 'even-hands', 'stair-sitters', 'crossed-threads', 'lighthouse-boat', 'seed-boat', 'two-hammers', 'east-thread', 'lamp-readers', 'the-quiet-house', 'story-sellers', 'fourth-guest', 'long-ladder', 'one-rope', 'wind-riders', 'monks', 'black-goat', 'grayboars', 'gatewrights']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; cord(parties[0], { log, tell: 'careful' }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const [careful, omit, improve] = ['careful', 'omit', 'improve'].map(tell => cords(p, { tell }, runs)); return { party: p.name, ...cords(p, {}, runs), careful: careful.clean, carefulBlood: careful.blood, omit: omit.clean, omitBlood: omit.blood, improve: improve.clean, improveBlood: improve.blood }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## As It Was Said\n\nPer cord, ${runs} cords each, always saying it as it was. Clean is a new promise, a hand that still closes, and nothing round anybody else's wrist. Blood is the hand. Then clean, and blood, if they're careful, or never sure, or improve it.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.fingers), pc(t.clean), pc(t.well), pc(t.blood), `${pc(t.careful)}, ${pc(t.carefulBlood)}`, `${pc(t.omit)}, ${pc(t.omitBlood)}`, `${pc(t.improve)}, ${pc(t.improveBlood)}`]),
      ['Party', 'Sessions', 'Fingers', 'Clean', 'Well', 'Blood', 'Careful', 'Never sure', 'Improve it']));
  },
  crossroads() {
    const parties = chosen('parties', o.party, ['four-carts', 'black-goat', 'advance-party', 'empty-cushion', 'east-thread', 'spring-tide', 'four-umbrellas', 'noon-lamp', 'crossed-threads', 'stair-sitters', 'seconds', 'one-rope', 'fourth-guest', 'long-stroke', 'story-sellers', 'wind-riders', 'even-hands', 'grayboars', 'seed-boat', 'gatewrights', 'monks', 'two-hammers', 'lamp-readers']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; circuit(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const [win, lose] = ['win', 'lose'].map(plan => circuits(p, { plan }, runs)); return { party: p.name, ...circuits(p, {}, runs), win: win.clean, winHeavier: win.heavier, lose: lose.clean, loseLifted: lose.lifted }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Lose Well\n\nPer stretch of road, ${runs} each, losing on purpose to the tired ones and trying to beat the proud ones. Clean is every name still on its shell. Lifted is how many tired people put it down. Then clean, and how many of them went on with more than they had, if they always try to win; and clean, and lifted, if they always lose.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.wet), f(t.bled), pc(t.clean), pc(t.well), f(t.lifted), `${pc(t.win)}, ${f(t.winHeavier)}`, `${pc(t.lose)}, ${f(t.loseLifted)}`]),
      ['Party', 'Sessions', 'Wet', 'Bled', 'Clean', 'Well', 'Lifted', 'Always win', 'Always lose']));
  },
  copies() {
    const parties = chosen('parties', o.party, ['water-writers', 'four-umbrellas', 'crossed-threads', 'black-goat', 'advance-party', 'empty-cushion', 'fourth-guest', 'spring-tide', 'noon-lamp', 'east-thread', 'monks', 'dark-lantern', 'gatewrights', 'second-copy', 'stair-sitters', 'story-sellers', 'one-rope', 'four-carts', 'grayboars', 'wind-riders', 'two-hammers', 'even-hands', 'lamp-readers']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; palace(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const [watch, leave] = ['watch', 'leave'].map(plan => palaces(p, { plan }, runs)); return { party: p.name, ...palaces(p, {}, runs), watch: watch.clean, watchKnew: watch.knew, leave: leave.knew, leaveLoose: leave.loose }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Which Copy Came Back\n\nPer leak, ${runs} each, letting out copies with mistakes in and then getting them back. Clean is a safe scroll, knowing who it was, with nothing loose. Then clean, and how often they know, if they only watch people; and how often they know, and how many copies are loose, if they never get any back.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.interest), f(t.made), pc(t.clean), pc(t.well), pc(t.knew), `${pc(t.watch)}, ${pc(t.watchKnew)}`, `${pc(t.leave)}, ${f(t.leaveLoose)}`]),
      ['Party', 'Sessions', 'Interest', 'Copies', 'Clean', 'Well', 'Knew', 'Only watch', 'Leave them out']));
  },
  stove() {
    const parties = chosen('parties', o.party, ['back-by-thursday', 'spring-tide', 'stair-sitters', 'four-carts', 'water-writers', 'east-thread', 'empty-cushion', 'advance-party', 'one-rope', 'noon-lamp', 'even-hands', 'crossed-threads', 'four-umbrellas', 'fourth-guest', 'the-quiet-house', 'black-goat', 'wind-riders', 'two-hammers', 'gatewrights', 'grayboars', 'story-sellers', 'lamp-readers', 'monks']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; wayfare(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const [none, two, three] = [0, 2, 3].map(stay => wayfares(p, { stay }, runs)); return { party: p.name, ...wayfares(p, {}, runs), none: none.clean, two: two.clean, twoEarly: two.early, threeEarly: three.early }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## You Left the Stove On\n\nPer errand, ${runs} each, staying for one afternoon. Clean is delivered, and everybody going home to something of their own. Early is going home without having delivered it. Then clean if they don't stop at all; clean, and early, if they stay twice; and early if they stay three times.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.lost), f(t.given), pc(t.clean), pc(t.well), pc(t.early), pc(t.none), `${pc(t.two)}, ${pc(t.twoEarly)}`, pc(t.threeEarly)]),
      ['Party', 'Sessions', 'Lost', 'Given', 'Clean', 'Well', 'Early', 'No stops', 'Two stops', 'Three stops, early']));
  },
  learns() {
    const parties = chosen('parties', o.party, ['down-and-back', 'over-the-next-hill', 'back-by-thursday', 'spring-tide', 'stair-sitters', 'four-carts', 'water-writers', 'east-thread', 'advance-party', 'one-rope', 'noon-lamp', 'crossed-threads', 'four-umbrellas', 'fourth-guest', 'black-goat', 'wind-riders', 'two-hammers', 'gatewrights', 'grayboars', 'story-sellers', 'lamp-readers', 'monks']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; descent(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const [one, two, plain, habit] = [{ deep: 1 }, { deep: 2 }, { bluff: false }, { habit: true }].map(x => descents(p, x, runs)); return { party: p.name, ...descents(p, {}, runs), one: one.clean, two: two.clean, twoHaul: two.haul, plain: plain.clean, habit: habit.clean }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## It's Seen You Do That\n\nPer trip, ${runs} each, going all the way to the Heart. Clean is getting out with everything they took, and nobody on a shoulder. Haul is how many of the three things they got out with. Then clean if they turn round after the first, or the second (and the haul); and going all the way without ever putting on a show for it, or doing what they're best at every time.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.harm), f(t.haul), pc(t.clean), pc(t.one), `${pc(t.two)}, ${f(t.twoHaul)}`, pc(t.plain), pc(t.habit)]),
      ['Party', 'Sessions', 'Harm', 'Haul', 'Clean', 'Turn at one', 'Turn at two', 'No show', 'Same trick']));
  },
  leave() {
    const parties = chosen('parties', o.party, ['over-the-next-hill', 'down-and-back', 'back-by-thursday', 'spring-tide', 'stair-sitters', 'four-carts', 'water-writers', 'east-thread', 'advance-party', 'one-rope', 'noon-lamp', 'crossed-threads', 'four-umbrellas', 'fourth-guest', 'black-goat', 'wind-riders', 'two-hammers', 'gatewrights', 'grayboars', 'story-sellers', 'lamp-readers', 'monks']);
    tailor(parties);
    if (o.seed !== undefined) { const log = []; trek(parties[0], { log }, whole(o.seed, 'seed', 1)); console.log(log.join('\n')); return; }
    const runs = whole(o.runs ?? '1000', 'runs', 1), f = x => (x || 0).toFixed(1), pc = x => `${Math.round(100 * (x || 0))}%`;
    const rows = parties.map(p => { const [never, always] = ['never', 'always'].map(plan => treks(p, { plan }, runs)); return { party: p.name, ...treks(p, {}, runs), never: never.clean, always: always.clean }; });
    if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    console.log(`## Leave the Kettle\n\nPer walk, ${runs} each, leaving something when the Wilds Timer's at 2 or more. Clean is finding it, with something left to leave there, and the land never having had to say anything. Found is finding it at all. Then clean if they never leave anything, and if they always do.\n`);
    console.log(table(rows.map(t => [t.party, f(t.sessions), f(t.tired), f(t.left), f(t.spoke), pc(t.clean), pc(t.well), pc(t.never), pc(t.always)]),
      ['Party', 'Sessions', 'Fatigue', 'Left', 'Land spoke', 'Clean', 'Found', 'Never leave', 'Always leave']));
  },
  narrate() {
    const [party] = chosen('parties', o.party, ['gatewrights']);
    const [scenario] = chosen('scenarios', o.scenario, ['vessk']);
    tailor([party]);
    const first = o.seed === undefined ? 1 : whole(o.seed, 'seed', 1);
    const last = o.seed !== undefined || !o.want ? first : 5000;
    for (let n = first; n <= last; n++) {
      seed(n);
      const people = muster(party);
      const log = [];
      const r = fight(people, scenario, { ...options(), log });
      if (o.want && o.seed === undefined && r.outcome !== o.want) continue;
      console.log(`${party.name} vs ${scenario.name} (seed ${n})\n\n${log.join('\n')}\n\nOutcome: ${r.outcome} after ${r.exchanges} exchanges. ${people.map(p => `${p.name} Harm ${p.harm}`).join(', ')}.`);
      notes([party]);
      return;
    }
    throw new Error(`No fight in 5000 ended "${o.want}". Outcomes are won, talked, escaped, wiped and stalled.`);
  },
};

/** `campaign --region`: six cards, followed to the ending the Crown's card chooses. */
async function crownCampaign() {
  const parties = chosen('parties', o.party, ['first-company', 'second-company']);
  tailor(parties);
  let set = {};
  if (o.spread && /^\s*(\w+[\s,]+){5}\w+\s*$/.test(o.spread)) set = { cards: o.spread.trim().split(/[\s,]+/) };
  else if (o.spread) set = load('spreads', o.spread);
  const where = o.region || set.region;
  if (!where) throw new Error('Six cards need a --region to come from, such as --region brass-coast.');
  if (o.ending && !Object.values(KIND).includes(o.ending)) throw new Error(`--ending takes ${Object.values(KIND).join(', ')}.`);
  const options = {
    ...(set.cards && { cards: set.cards }), ...(set.order && { order: set.order }), ...((o.ending || set.ending) && { ending: o.ending || set.ending }),
    size: whole(o['crown-timer'] ?? String(set.timer ?? 8), 'crown-timer', 1), pace: o.pace || 'steady', quiet: !!o.quiet, decisions: !!(o.decisions || set.decisions),
  };
  if (o.campaigns || o.carry || o.heirs || o.build) return legacyCampaigns(parties, where, options);
  if (o.seed !== undefined) {
    const land = await region(where), log = [];
    crowned(parties[0], land, { ...options, follow: o.follow || 'order', log }, whole(o.seed, 'seed', 1));
    console.log(`${set.name || 'A Crown campaign'}, ${land.id}. ${parties[0].name}.\n\n${log.join('\n')}`);
    notes([parties[0]]);
    return;
  }
  const hows = o.follow === 'all' ? FOLLOW : [o.follow || 'order'], versus = hows.length > 1;
  const everywhere = where === 'all', runs = whole(o.runs ?? (everywhere ? '200' : '500'), 'runs', 1), f = x => (x || 0).toFixed(1);
  const rows = [];
  for (const id of everywhere ? Object.keys(REGIONS) : [where]) { const land = await region(id); for (const p of parties) for (const follow of hows) rows.push({ region: land.id, party: p.name, follow, ...crownedMany(p, land, { ...options, follow }, runs) }); }
  if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
  if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
  const land = everywhere ? null : await region(where);
  console.log(`## ${set.name || 'A Crown campaign'}${land ? `, ${land.id}` : ''}\n\n${options.cards ? `${fixed(options.cards).map(c => label(c, land)).join(', ')}.` : 'A fresh spread every time.'} Per campaign, ${runs} campaigns each, give or take ${Math.ceil(100 / Math.sqrt(runs))} points. Campaign Timer [${options.size}].\n`);
  const kinds = Object.values(KIND).filter(k => rows.some(r => r.endings[k]));
  console.log(table(rows.map(r => [...(everywhere ? [r.region] : []), r.party, ...(versus ? [r.follow] : []), r.climax.join('/'), f(r.omens), f(r.danger), ...(options.decisions ? [f(r.decisions)] : []), pc(r.root), pc(r.lever), pc(r.rival), pc(r.won), ...kinds.map(k => (r.endings[k] ? `${pc(r.endings[k].won)} of ${pc(r.endings[k].played)}` : '-'))]),
    [...(everywhere ? ['Region'] : []), 'Party', ...(versus ? ['Follows'] : []), 'Sessions', 'Omens true', 'Danger ticks', ...(options.decisions ? ['Decisions'] : []), 'Root known', 'Left Hand in hand', 'Right Hand in the way', 'Crown won', ...kinds.map(k => `As a ${k}`)]));
  console.log('\nSessions are the 10th percentile, median and 90th. "90% of 30%" is won nine times in ten, and it was that kind of ending three times in ten.');
  const who = r => [...(everywhere ? [r.region] : []), r.party, ...(versus ? [r.follow] : [])], head = [...(everywhere ? ['Region'] : []), 'Party', ...(versus ? ['Follows'] : [])], long = rows.some(r => r.why.limit);
  console.log(`\n## How it ended\n\n${table(rows.map(r => [...who(r), pc(r.why.timer), pc(r.why.omens), ...(long ? [pc(r.why.limit)] : []), pc(r.grades.clean), pc(r.grades.costly), pc(r.grades.terms), pc(r.grades.defeat), pc(r.hurt), pc(r.after), pc(r.price), pc(r.enemy)]),
    [...head, 'Timer filled', 'All omens true', ...(long ? ['Went on too long'] : []), 'Won clean', 'Won at a cost', 'Lost, on terms', 'Lost', 'Badly hurt in it', 'Still hurt after', 'A price owing', 'An enemy left over'])}`);
  console.log(`\n## Omens that came true\n\n${table(rows.map(r => [...who(r), ...ORDER.map(p => pc(r.done[p]))]), [...head, ...ORDER])}`);
  notes(parties);
}

/** `campaign --region X --campaigns N`: enemies, debts and friends, from one Crown to the next. */
async function legacyCampaigns(parties, where, options) {
  if (options.cards) throw new Error('--campaigns deals its own cards, so leave out --spread.');
  const lands = [];
  for (const id of where === 'all' ? Object.keys(REGIONS) : where.split(',')) lands.push(await region(id));
  const campaigns = whole(o.campaigns ?? '4', 'campaigns', 1), set = { ...options, follow: o.follow || 'order', campaigns, heirs: !!o.heirs, build: !!o.build, pressed: !!o.press, ...(o.keep !== undefined && { keep: whole(o.keep, 'keep', 0) }) };
  if (o.seed !== undefined) {
    const log = [];
    saga(parties[0], lands, { ...set, carry: o.carry || 'one', log }, whole(o.seed, 'seed', 1));
    console.log(`${parties[0].name}, ${campaigns} campaigns.\n\n${log.join('\n')}`); notes([parties[0]]); return;
  }
  if (o.carry && !CARRY.includes(o.carry)) throw new Error(`--carry takes ${CARRY.join(', ')}.`);
  const runs = whole(o.runs ?? '200', 'runs', 1), f = x => (x || 0).toFixed(1), rows = [];
  for (const p of parties) for (const carry of o.carry ? [o.carry] : CARRY) rows.push({ party: p.name, carry, campaigns: sagas(p, lands, { ...set, carry }, runs) });
  if (o.save) writeFileSync(o.save, `${JSON.stringify(rows, null, 2)}\n`);
  if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
  console.log(`## ${campaigns} campaigns, ${lands.length > 3 ? `${lands.length} regions` : lands.map(l => l.id).join(', ')}\n\n${o.heirs ? 'New characters every time' : 'The same characters, with everything they learn'}. ${runs} runs each, give or take ${Math.ceil(100 / Math.sqrt(runs))} points. Carrying all of it, one burden, or none.\n`);
  console.log(table(rows.flatMap(r => r.campaigns.map(t => [r.party, r.carry, t.campaign, f(t.sessions), pc(t.grades.clean), pc(t.grades.costly), pc(t.grades.terms), pc(t.grades.defeat), f(t.carried), f(t.settled), f(t.fresh), f(t.open), pc(t.friend), ...(o.build ? [f(t.houses), pc(t.crowned), f(t.crises), f(t.lost)] : [])])),
    ['Party', 'Carries', 'Campaign', 'Sessions', 'Won clean', 'Won at a cost', 'Lost, on terms', 'Lost', 'Old troubles in it', 'Settled', 'New ones', 'Open at the end', 'Old friend helps', ...(o.build ? ['Institutions inherited', 'One helps at the Crown', 'Crises', 'Institutions lost'] : [])]));
  console.log('\nTroubles are enemies still out there, debts, and a Crown that beat them. With one burden, the epilogue settles the rest. "Lost" is a campaign that ended in defeat.');
  notes(parties);
}

function notes(parties) {
  const list = warnings(parties);
  if (list.length) console.log(`\n## Notes\n\n${list.map(w => `- ${w}`).join('\n')}`);
}

try {
  if (!commands[command]) throw new Error(`Unknown command "${command}".\n\n${HELP}`);
  await commands[command]();
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
