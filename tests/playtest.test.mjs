import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { crowned, crownedMany, lastFight, FOLLOW, GRADES, ORDER, SEGMENTS, TWISTS, WHY } from '../tools/playtest/lib/crown.mjs';
import { burdens, places, saga, sagas, settle } from '../tools/playtest/lib/legacy.mjs';
import { HOUSES, call, downtime, found, has, house, inCrisis, press, resolved } from '../tools/playtest/lib/estate.mjs';
import { challenge } from '../tools/playtest/lib/challenge.mjs';
import { REGIONS, PLACES, band, card, deal, fixed, kindOf, nameOf, region } from '../tools/playtest/lib/spread.mjs';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import dice from '../utilities/javascript/fates-edge-web-client/js/core/dice.js';
import { SRD_BESTIARY } from '../utilities/javascript/fates-edge-web-client/js/features/encounters/srd-bestiary.js';
import { roll, seed, convert, missed } from '../tools/playtest/lib/rules.mjs';
import { audit, foe, fromSheet, listFiles, load, muster, ready, fingerprints, tierNumber } from '../tools/playtest/lib/data.mjs';
import { PREREQUISITES, SUPPORTED_TALENTS, unmet } from '../tools/playtest/lib/talents.mjs';
import { Fight, fight, openingBeats, scaleFoes } from '../tools/playtest/lib/fight.mjs';
import { compare, matchup } from '../tools/playtest/lib/suite.mjs';
import { CAST, cost, drawCards, scene, trial } from '../tools/playtest/lib/intrigue.mjs';
import { day } from '../tools/playtest/lib/day.mjs';
import { night, nights } from '../tools/playtest/lib/mistlands.mjs';
import { affair, affairs } from '../tools/playtest/lib/silkstrand.mjs';
import { ridden, rides } from '../tools/playtest/lib/ykrul.mjs';
import { proof, proofs } from '../tools/playtest/lib/thepyrgos.mjs';
import { visit, visits } from '../tools/playtest/lib/aelaerem.mjs';
import { caper, capers } from '../tools/playtest/lib/midh.mjs';
import { evening, evenings } from '../tools/playtest/lib/aelinnel.mjs';
import { tide, tides } from '../tools/playtest/lib/inland.mjs';
import { week, weeks } from '../tools/playtest/lib/rota.mjs';
import { cord, cords } from '../tools/playtest/lib/cord.mjs';
import { circuit, circuits } from '../tools/playtest/lib/crossroads.mjs';
import { palace, palaces } from '../tools/playtest/lib/copies.mjs';
import { wayfare, wayfares } from '../tools/playtest/lib/stove.mjs';
import { descent, descents } from '../tools/playtest/lib/learns.mjs';
import { trek, treks } from '../tools/playtest/lib/leave.mjs';
import { weaving, weavings } from '../tools/playtest/lib/crimson.mjs';
import { migration, migrations } from '../tools/playtest/lib/ngomebe.mjs';
import { harvest, harvests } from '../tools/playtest/lib/sekogo.mjs';
import { census, censuses } from '../tools/playtest/lib/kuvani.mjs';
import { contest, contests } from '../tools/playtest/lib/nihori.mjs';
import { sowing, sowings } from '../tools/playtest/lib/ayokha.mjs';
import { procession, processions } from '../tools/playtest/lib/dhahara.mjs';
import { monsoon, monsoons } from '../tools/playtest/lib/brass.mjs';
import { homeward, homewards } from '../tools/playtest/lib/sidhi.mjs';
import { circle, circles } from '../tools/playtest/lib/tulkani.mjs';
import { ascent, ascents } from '../tools/playtest/lib/himadri.mjs';
import { watch as vigil, watches as vigils } from '../tools/playtest/lib/pereshi.mjs';
import { walk as skulls, walks as skullNights } from '../tools/playtest/lib/ashaan.mjs';
import { climb, climbs } from '../tools/playtest/lib/taharka.mjs';
import { well, wells } from '../tools/playtest/lib/fhara.mjs';
import { run as lights, runs as lightRuns } from '../tools/playtest/lib/kahfagia.mjs';
import { wake, wakes } from '../tools/playtest/lib/theona.mjs';
import { drove, droves } from '../tools/playtest/lib/ubral.mjs';
import { crossing, crossings } from '../tools/playtest/lib/vilikari.mjs';
import { suit, suits } from '../tools/playtest/lib/viterra.mjs';
import { parallelJobs } from '../tools/playtest/lib/cover.mjs';
import { masque, masques } from '../tools/playtest/lib/ecktoria.mjs';
import { road as acasian, roads as acasianRuns } from '../tools/playtest/lib/acasia.mjs';
import { visit as guests, visits as guestRuns } from '../tools/playtest/lib/valewood.mjs';
import { voyage, voyages } from '../tools/playtest/lib/linn.mjs';
import { run as tideRun, runs as tideRuns } from '../tools/playtest/lib/zakov.mjs';
import { errand, errands } from '../tools/playtest/lib/vhasia.mjs';
import { hearing, hearings } from '../tools/playtest/lib/sihai.mjs';
import { season as march, seasons } from '../tools/playtest/lib/banners.mjs';
import { figure, figures } from '../tools/playtest/lib/oshiira.mjs';
import { adventure, adventures } from '../tools/playtest/lib/aeler.mjs';
import { delve, delves } from '../tools/playtest/lib/delve.mjs';
import { expedition, expeditions } from '../tools/playtest/lib/wilds.mjs';
import { caravan, caravans } from '../tools/playtest/lib/caravan.mjs';
import { Crown, campaign, corrupt, season } from '../tools/playtest/lib/campaign.mjs';

const RUN = join(dirname(fileURLToPath(import.meta.url)), '../tools/playtest/run.mjs');
const cli = (...args) => spawnSync(process.execPath, [RUN, ...args], { encoding: 'utf8' });
const parties = () => Object.keys(listFiles('parties')).map(id => load('parties', id));
const scenarios = () => Object.keys(listFiles('scenarios')).map(id => load('scenarios', id));

test('rolls match the web client: same odds of a hit, a miss and Story Beats', () => {
  const N = 20000;
  for (const [pool, steps, position] of [[6, 0, 'controlled'], [6, 1, 'dominant'], [6, -1, 'desperate'], [14, 0, 'controlled'], [6, 3, 'dominant']]) {
    seed(7); dice.setSeed('playtest');
    const ours = { hit: 0, miss: 0, sb: 0 }, theirs = { hit: 0, miss: 0, sb: 0 };
    for (let i = 0; i < N; i++) {
      const a = roll(pool, steps, 4);
      ours.hit += a.outcome === 'hit'; ours.miss += a.outcome === 'miss'; ours.sb += a.sb;
      const over = Math.max(0, Math.abs(steps) - 1);
      const b = dice.performRoll(pool, 0, 4, position, 0, { positionSteps: over });
      theirs.hit += b.successes >= 4; theirs.miss += b.successes === 0; theirs.sb += b.storyBeats;
    }
    for (const k of ['hit', 'miss']) assert.ok(Math.abs(ours[k] - theirs[k]) / N < 0.02, `${pool}d, ${steps}: ${k} ${ours[k]} vs ${theirs[k]}`);
    assert.ok(Math.abs(ours.sb - theirs.sb) / N < 0.04, `${pool}d, ${steps}: Story Beats`);
  }
  dice.setSeed(null);
});

test('armor converts as the SRD worked examples do', () => {
  assert.deepEqual(convert(1, 1), { harm: 0, fatigue: 1 });
  assert.deepEqual(convert(2, 1), { harm: 1, fatigue: 1 });
  assert.deepEqual(convert(3, 0), { harm: 3, fatigue: 1 });
  assert.deepEqual(convert(3, 3), { harm: 0, fatigue: 2 });
  assert.deepEqual(convert(0, 2), { harm: 0, fatigue: 0 });
});

test('foes follow the bestiary, prices included', () => {
  for (const entry of SRD_BESTIARY) assert.ok(foe(entry.id).attack.harm > 0, entry.name);
  const bear = structuredClone(SRD_BESTIARY.find(f => f.id === 'srd-dire-bear'));
  bear.armor = 1;
  bear.sb_spends.find(s => s.name === 'Claw').cost = 2;
  const changed = foe('dire-bear', [bear]);
  assert.equal(changed.armor, 1);
  assert.equal(changed.attack.cost, 2);
  assert.throws(() => foe('owlbear'), /No foe/);
});

test('every bundled party is within its XP and has known prices', () => {
  for (const p of parties()) for (const c of p.characters) {
    const a = audit(c);
    assert.deepEqual(a.unknown, [], c.name);
    assert.ok(a.xp <= p.budget, `${c.name} costs ${a.xp}`);
  }
});

test('every bundled character meets the prerequisites of every talent they have', () => {
  for (const p of parties()) for (const c of p.characters) {
    for (const t of c.talents) assert.ok(PREREQUISITES[t], `${t} (${c.name}) isn't in PREREQUISITES: look it up and add it`);
    assert.deepEqual(unmet(c, tierNumber(p.tier)), [], `${p.id}: ${c.name}`);
  }
  const maren = load('parties', 'four-doors').characters.find(c => c.name === 'Maren');
  delete maren.skills.craft;
  assert.deepEqual(unmet(maren, 3), ['Field Dressing needs Craft 1']);
  assert.deepEqual(unmet({ attributes: { body: 3 }, skills: {}, talents: ['Iron Shirt', 'Hard Hands III'] }, 2), ['Iron Shirt needs Disciplined Body', 'Hard Hands III needs Hard Hands II', 'Hard Hands III needs Tier III']);
});

test('every party can play every fight, and tracks stay in bounds', () => {
  for (const p of parties()) for (const s of scenarios()) for (let i = 1; i <= 25; i++) {
    seed(i);
    const people = muster(p);
    const f = new Fight(people, s);
    const r = f.run();
    assert.ok(['won', 'talked', 'escaped', 'wiped', 'stalled'].includes(r.outcome));
    assert.ok(f.sb >= 0, 'the GM never overspends');
    for (const c of people) assert.ok(c.harm >= 0 && c.harm <= 3 && c.fatigue >= 0 && c.fatigue <= c.fatigueCap && c.boons >= 0 && c.boons <= 5, `${c.name} in ${s.id}`);
  }
});

test('the same seed plays the same fight', () => {
  const p = load('parties', 'gatewrights'), s = load('scenarios', 'vessk');
  const once = () => { seed(42); const log = []; fight(muster(p), s, { log }); return log.join('\n'); };
  assert.equal(once(), once());
  assert.deepEqual(matchup(p, s, { runs: 50 }), matchup(p, s, { runs: 50 }));
});

test('minions run or hold when their leader falls, and minions never track Fatigue', () => {
  seed(1);
  const f = new Fight(muster(load('parties', 'monks')), load('scenarios', 'bandits'), { storyBeats: 0 });
  f.damage(f.foes[1], 1, {});
  assert.equal(f.foes[1].fled, true, 'a Bandit who loses Resilience runs when the GM has no Story Beats');
  f.damage(f.foes[0], 20, { noArmor: true });
  assert.equal(f.standing.length, 0);
  assert.ok(f.foes.slice(1).every(x => x.fatigue === 0));
});

test('Strike deeper takes a Boon, and Overreach takes 1 Fatigue once a scene', () => {
  const person = ready({ name: 'A', attributes: { body: 3, wits: 1, spirit: 1, presence: 1 }, skills: {}, talents: ['Overreach'], weapon: 'medium', armor: 'none', role: 'striker' });
  const f = new Fight([person], { foes: { knight: 1 } });
  const hit = { successes: 3, tens: 0, boonSpent: false };
  person.boons = 1;
  assert.equal(f.strikeDeeper(person, f.foes[0], hit, 3, { ignore: 0 }), 1);
  assert.equal(person.boons, 0);
  assert.equal(f.strikeDeeper(person, f.foes[0], hit, 3, { ignore: 0 }), 1);
  assert.equal(person.fatigue, 1);
  assert.equal(f.strikeDeeper(person, f.foes[0], hit, 3, { ignore: 0 }), 0);
  person.boons = 1;
  assert.equal(f.strikeDeeper(person, f.foes[0], { ...hit, boonSpent: true }, 3, { ignore: 0 }), 0, 'one Boon per roll');
});

test('Iron Fist Way adds 1 Fatigue when armor absorbs an unarmed hit in full', () => {
  const monk = talents => ready({ name: 'A', attributes: { body: 3, wits: 1, spirit: 1, presence: 1 }, skills: {}, talents, weapon: 'unarmed', armor: 'none', role: 'striker' });
  const struck = (talents, harm) => {
    const p = monk(talents), f = new Fight([p], { foes: { knight: 1 } });
    f.damage(f.foes[0], harm, { p });
    return [f.foes[0].fatigue, f.foes[0].max - f.foes[0].resilience];
  };
  assert.deepEqual(struck(['Disciplined Body'], 2), [1, 0]);
  assert.deepEqual(struck(['Disciplined Body', 'Iron Fist Way'], 2), [2, 0]);
  assert.deepEqual(struck(['Disciplined Body', 'Iron Fist Way'], 4), [2, 1], 'not when Harm gets through');
});

test('a monk chooses between a closed fist and an open hand', () => {
  const monk = (talents, tactics = {}) => ready({ name: 'A', attributes: { body: 5, wits: 1, spirit: 1, presence: 1 }, skills: { melee: 5 }, talents: ['Disciplined Body', ...talents], tactics, weapon: 'unarmed', armor: 'none', role: 'striker' });
  const all = ['Hard Hands I', 'Hard Hands II', 'Open Hand Technique', 'Answering Palm'];
  const swung = tactics => { seed(3); const p = monk(all, tactics), f = new Fight([p], { foes: { knight: 1 } }); f.swing(p, f.foes[0]); return [p, f]; };
  const [closed, a] = swung({}), [open, b] = swung({ fist: 'open' });
  assert.equal(a.fist(closed), 3); assert.equal(b.fist(open), 2);
  assert.ok(!a.foes[0].proneCost, 'a closed fist knocks nobody down'); assert.equal(b.foes[0].proneCost, 1);
  const hit = (p, f) => { p.fatigue = p.harm = 0; f.hurt(p, 1); return [p.harm, p.fatigue]; };
  closed.used.discipline = open.used.discipline = true;
  assert.deepEqual(hit(closed, a), [1, 1], 'no Disciplined Body armor behind a closed fist');
  assert.deepEqual(hit(open, b), [0, 1]);
});

test('Answering Palm halves a hit, and Iron Shirt lets it answer for a friend', () => {
  const sure = (name, talents) => ready({ name, attributes: { body: 5, wits: 1, spirit: 1, presence: 1 }, skills: { melee: 5 }, talents, weapon: 'unarmed', armor: 'none', role: 'striker' });
  const friend = sure('B', []);
  for (const [talents, taker] of [[['Disciplined Body', 'Answering Palm'], 1], [['Disciplined Body', 'Answering Palm', 'Iron Shirt'], 0]]) {
    seed(5); friend.harm = friend.fatigue = 0;
    const p = sure('A', talents), f = new Fight([p, friend], { foes: { knight: 1 } });
    f.exchange = 1;
    f.strike(f.foes[0], friend, 2, 'cuts');
    assert.equal([p, friend][taker].harm + [p, friend][taker].fatigue > 0, true, talents.join());
    assert.equal([p, friend][1 - taker].harm, 0);
  }
});

test('a web client character sheet can play', () => {
  const c = fromSheet({ name: 'Kit', tier: 'I', body: 2, wits: 3, spirit: 1, presence: 1, skills: { Stealth: 2, melee: 1, lore: 0 }, talents: [{ name: 'Backstab', cost: 6 }, 'Iron Skin'], weaponClass: 'light', armorType: 'light', shieldType: 'none' });
  assert.equal(c.role, 'rogue');
  assert.deepEqual(c.skills, { stealth: 2, melee: 1 });
  assert.equal(audit(c).xp, 15 + 6 + 6 + 2 + 6 + 2);
  seed(1);
  assert.ok(fight([ready(c, 1)], load('scenarios', 'roadside')).exchanges > 0);
});

test('a day carries wounds forward, and rest helps', () => {
  const p = load('parties', 'four-candles');
  const list = ['bandits', 'knight', 'beasts', 'vessk'].map(s => load('scenarios', s));
  const rested = day(p, list, { runs: 300 });
  const tired = day(p, list, { runs: 300, resting: false });
  assert.ok(rested.reached.every((v, i) => i === 0 || v <= rested.reached[i - 1]));
  assert.ok(rested.reached[2] > tired.reached[2]);
});

test('fights scale to the number of players, once, before they start', () => {
  const four = load('parties', 'monks');
  const people = n => muster({ ...four, characters: [...four.characters, ...load('parties', 'gatewrights').characters].slice(0, n) });
  const built = (n, id, options) => { const f = new Fight(people(n), load('scenarios', id), options); return [f.foes.map(x => x.resilience), f.sb]; };
  assert.deepEqual(built(3, 'beasts'), [[6, 3, 3], 0]);
  assert.deepEqual(built(4, 'beasts'), [[8, 3, 3, 3], 2]);
  assert.deepEqual(built(5, 'beasts'), [[10, 3, 3, 3, 3], 4]);
  assert.deepEqual(built(3, 'beasts', { scale: false }), [[8, 3, 3, 3], 2]);
  assert.deepEqual(built(5, 'beasts', { banked: 3 })[1], 7, 'carried Story Beats add to the opening grant');
  assert.equal(new Fight(people(5), load('scenarios', 'vessk')).foes[0].max, 10, 'a boss has it in each phase');
  assert.deepEqual([2, 3, 4, 5, 6].map(openingBeats), [0, 0, 2, 4, 6]);
  assert.deepEqual(scaleFoes({ guard: 3 }, 3, 3), { guard: 3 }, 'a fight written for three stays as it is');
  assert.deepEqual(scaleFoes({ bandit: 1 }, 2), { bandit: 1 }, 'at least one foe is left');
  assert.deepEqual(scaleFoes({ knight: 2 }, 5), { knight: 2 });
});

test('compare reports real moves and ignores noise', () => {
  const r = (success, scenario = 'x') => ({ party: 'a', scenario, success, margin: 0.02 });
  assert.deepEqual(compare([r(0.5)], [r(0.52)]), []);
  assert.deepEqual(compare([r(0.5)], [r(0.6)]), [{ party: 'a', scenario: 'x', was: 0.5, is: 0.6 }]);
  assert.equal(compare([], [r(0.6)])[0].was, null);
});

test('the watched rules can all be found in the app', () => {
  const prints = fingerprints();
  assert.deepEqual(Object.keys(prints).filter(k => prints[k] === 'missing'), []);
  assert.ok(Object.keys(prints).filter(k => k.startsWith('talent: ')).length > SUPPORTED_TALENTS.size / 2);
});

test('the command line refuses typos instead of ignoring them', () => {
  assert.equal(cli('run', '-p', 'gatewrights', '-s', 'knight', '-n', '5').status, 0);
  for (const args of [['run', '-p', 'nobody'], ['run', '--swap', 'Pell:-Backstabb'], ['run', '--swap', 'Pel:+Overreach'], ['run', '-n', '0'], ['dance'], ['run', '--parley', 'maybe']]) {
    const r = cli(...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.ok(r.stderr.length > 10);
  }
});

test('intrigue: legal builds, repeatable scenes, and cards of different suits', () => {
  for (const c of Object.values(CAST)) assert.ok(cost(c) <= 80, `${c.name} costs ${cost(c)} XP`);
  const play = () => { seed(3); return scene('hearing', [CAST.telepath, CAST.face], { log: true }).log; };
  assert.deepEqual(play(), play());
  for (const dv of [2, 3, 4, 5]) assert.equal(new Set(drawCards('suits', dv)).size, dv - 1);
  const duo = [CAST.telepath, CAST.face];
  assert.ok(trial('hearing', duo, 1500, { block: 0 }).won > trial('hearing', duo, 1500).won, 'a closed mind should cost the telepath');
  const nurse = prepared => trial('inquiry', [CAST.daughter], 1500, { prepared }).won;
  assert.ok(nurse(true) > nurse(false), 'debts already owed should help a Daughter');
  const backed = trial('inquiry', [CAST.daughter], 1500, { level: 'hostile', prepared: true, sisterDebts: 2 }).won;
  assert.ok(backed > trial('inquiry', [CAST.daughter], 1500, { level: 'hostile', prepared: true }).won, 'a coven behind her should help');
});

test('a campaign carries XP, wounds, Obligation and Corruption, and repeats for a seed', () => {
  const party = load('parties', 'first-company');
  const a = campaign(party, { pace: 'rush' }, 5), b = campaign(party, { pace: 'rush' }, 5);
  assert.deepEqual(a, b);
  assert.equal(a.rows.length, 10);
  assert.ok(a.rows.at(-1).tier > a.rows[0].tier);
  for (const c of a.sheets) { // nobody spends XP they didn't earn
    assert.ok(audit(c).xp + c.bank <= a.earned, c.name);
    assert.deepEqual(audit(c).unknown, [], c.name);
    assert.deepEqual(unmet(c, 3), [], c.name);
  }
  const p = { ...ready(party.characters[3], 3), corruption: 0, spirit: 4 };
  assert.equal(corrupt(p, 4), 1);
  assert.equal(p.corruption, 1); // Tier III keeps one mark after a Bloom
});

test("the Crown Spread's timers bring a climax, and a careful Cantor doesn't Bloom", () => {
  const party = load('parties', 'first-company');
  for (const c of party.characters) c.tactics = { sing: 'careful' };
  assert.equal(season(party, { pace: 'steady' }, 40).blooms, 0);
  for (const follow of ['one', 'turns']) {
    const c = campaign(party, { pace: 'steady', sessions: 30, crown: { follow } }, 3);
    assert.ok(c.rows.at(-1).last && c.rows.length > 3 && c.rows.length < 20, follow);
  }
});

test('the Wilds: careless parties draw more attention, and full legs find more than quick ones', () => {
  const party = load('parties', 'eighth-cairn');
  assert.deepEqual(expedition(party, {}, 5), expedition(party, {}, 5));
  const polite = expeditions(party, {}, 200), rude = expeditions(party, { respect: false }, 200), quick = expeditions(party, { draw: 'one', sought: true }, 200);
  assert.ok(rude.manifest > polite.manifest && polite.clues > quick.clues);
  assert.ok(polite.found > 0.95 && polite.home > 0.95);
});

test('an Aeler adventure: more dread than fighting, and oil keeps people alive', () => {
  const party = load('parties', 'gatewrights');
  assert.deepEqual(adventure(party, {}, 5), adventure(party, {}, 5));
  const plain = adventures(party, {}, 300), dark = adventures(party, { spare: 0 }, 300);
  assert.ok(plain.fights < 0.3 && dark.taken > plain.taken);
  assert.ok(plain.well > 0.5 && plain.well < 0.95);
});

test('a Mistlands night: salt keeps names out of the fog', () => {
  const party = load('parties', 'gatewrights');
  assert.deepEqual(night(party, {}, 5), night(party, {}, 5));
  const plain = nights(party, {}, 300), bare = nights(party, { salt: 0 }, 300);
  assert.ok(bare.marked > plain.marked && plain.fights < 0.3);
  assert.ok(plain.well > 0.5 && plain.well < 0.95);
});

test('Silkstrand: quiet work beats steel, and debts come due', () => {
  const quiet = load('parties', 'crossed-threads'), loud = load('parties', 'gatewrights');
  assert.deepEqual(affair(quiet, {}, 5), affair(quiet, {}, 5));
  const a = affairs(quiet, {}, 400), b = affairs(loud, {}, 400), unpaid = affairs(loud, { payback: false }, 400);
  assert.ok(a.clean > b.clean + 0.05 && b.raids > 2 * a.raids);
  assert.ok(unpaid.ragman > b.ragman);
});

test('a Ykrul ride: riders do better here than in the city, and thieves do worse', () => {
  const riders = load('parties', 'wind-riders'), thieves = load('parties', 'crossed-threads');
  assert.deepEqual(ridden(riders, {}, 5), ridden(riders, {}, 5));
  const a = rides(riders, {}, 300), b = rides(thieves, {}, 300);
  assert.ok(a.clean > affairs(riders, {}, 300).clean && b.clean < affairs(thieves, {}, 300).clean);
  assert.ok(b.falls > 2 * a.falls && a.caught > 0.7);
});

test('a Thepyrgos proof: scholars win arguments, and showing magic brings a sweep', () => {
  const scholars = load('parties', 'lamp-readers'), casters = load('parties', 'four-candles'), steel = load('parties', 'gatewrights');
  assert.deepEqual(proof(scholars, {}, 5), proof(scholars, {}, 5));
  const a = proofs(scholars, {}, 300), b = proofs(steel, {}, 300), shown = proofs(casters, {}, 300), quiet = proofs(casters, { demo: false }, 300);
  assert.ok(a.clean > b.clean + 0.15);
  assert.ok(shown.buts < quiet.buts && shown.sweeps > quiet.sweeps);
});

test('Aelaerem: keeping the credit is quicker, and the hill is worse for it', () => {
  const menders = load('parties', 'red-thread'), steel = load('parties', 'gatewrights');
  assert.deepEqual(visit(menders, {}, 5), visit(menders, {}, 5));
  const quiet = visits(menders, {}, 400), kept = visits(menders, { loud: 'always', quieten: false }, 400);
  assert.ok(kept.sessions < quiet.sessions && kept.clean < quiet.clean - 0.1);
  assert.ok(quiet.clean > visits(steel, {}, 400).clean + 0.15);
});

test('Oshiira: speaking early feeds people, and only waiting ends clean', () => {
  const clerks = load('parties', 'even-scale'), steel = load('parties', 'gatewrights');
  assert.deepEqual(figure(clerks, {}, 5), figure(clerks, {}, 5));
  const early = figures(clerks, { lay: 1 }, 400), late = figures(clerks, {}, 400);
  assert.ok(early.hungry < 0.03 && late.hungry > 0.05);
  assert.ok(early.well > late.well && early.clean === 0 && late.clean > 0.35);
  assert.ok(late.clean > figures(steel, {}, 400).clean + 0.1);
});

test('Black Banners: sending others keeps the charter and costs the company, and Myrmis helps', () => {
  const boars = load('parties', 'grayboars'), talkers = load('parties', 'red-thread');
  const without = { ...boars, characters: boars.characters.map(c => ({ ...c, patron: undefined })) };
  assert.deepEqual(march(boars, {}, 5), march(boars, {}, 5));
  const stood = seasons(boars, {}, 400), sent = seasons(boars, { hand: 'cold' }, 400);
  assert.ok(sent.well > stood.well && sent.clean < 0.05 && stood.clean > 0.55 && sent.lost > stood.lost + 2);
  assert.ok(stood.clean > seasons(without, {}, 400).clean + 0.05);
  assert.ok(seasons(talkers, { hand: 'both' }, 400).clean > seasons(talkers, { hand: 'red' }, 400).clean + 0.3);
});

test('Sihai: second copies spare somebody, and hurrying does not', () => {
  const clerks = load('parties', 'second-copy');
  assert.deepEqual(hearing(clerks, {}, 14), hearing(clerks, {}, 14));
  const copied = hearings(clerks, {}, 400), hurried = hearings(clerks, { copy: 99 }, 400), kind = hearings(clerks, { copy: 99, page: 'kind' }, 400);
  assert.ok(copied.spared > hurried.spared + 0.4 && copied.clean > hurried.clean + 0.2);
  assert.ok(hurried.sessions < copied.sessions && kind.spared > 0.99 && kind.clean === 0);
  assert.ok(copied.clean > hearings(load('parties', 'gatewrights'), {}, 400).clean + 0.15);
});

test('Vhasia: fighters can open the gorget, and talkers should argue', () => {
  const steel = load('parties', 'gatewrights'), talkers = load('parties', 'red-thread');
  assert.deepEqual(errand(steel, {}, 12), errand(steel, {}, 12));
  const open = errands(steel, { gorget: 'open' }, 300), shut = errands(steel, { gorget: 'shut' }, 300);
  assert.ok(open.clean > 0.6 && open.down > shut.down + 0.3 && open.virtue > 0.2);
  assert.ok(open.clean > errands(steel, { gorget: 'law' }, 300).clean + 0.2);
  assert.ok(errands(talkers, { gorget: 'law' }, 300).clean > errands(talkers, { gorget: 'open' }, 300).clean + 0.1);
});

test('Zakov: the tide matters, and nobody should hold every deck', () => {
  const steel = load('parties', 'gatewrights'), light = load('parties', 'red-thread');
  assert.deepEqual(tideRun(steel, {}, 21), tideRun(steel, {}, 21));
  const mix = tideRuns(steel, {}, 300);
  assert.ok(mix.clean > tideRuns(steel, { deck: 'hold' }, 300).clean + 0.1);
  assert.ok(mix.clean > tideRuns(steel, { tide: false }, 300).clean + 0.08);
  assert.ok(tideRuns(light, { deck: 'swing' }, 300).clean > tideRuns(light, { deck: 'hold' }, 300).clean + 0.2);
});

test('Linns: a skald keeps people in the saga, and so does saying it first', () => {
  const crew = load('parties', 'long-stroke');
  const mute = { ...crew, characters: crew.characters.map(c => ({ ...c, skills: { ...c.skills, performance: 0 } })) };
  assert.deepEqual(voyage(crew, {}, 31), voyage(crew, {}, 31));
  const loud = voyages(crew, {}, 400);
  assert.ok(loud.verses <= 8 && loud.clean > voyages(mute, {}, 400).clean + 0.1);
  assert.ok(loud.everybody > voyages(crew, { boast: 'never' }, 400).everybody + 0.1);
  assert.ok(loud.clean > voyages(crew, { meet: 'wait' }, 400).clean + 0.2);
});

test('Valewood: ask, give back, and bring somebody the forest listens to', () => {
  const cord = load('parties', 'green-cord');
  assert.deepEqual(guests(cord, {}, 9), guests(cord, {}, 9));
  const ask = guestRuns(cord, { path: 'ask' }, 400);
  assert.ok(ask.clean > guestRuns(cord, { path: 'take' }, 400).clean + 0.4);
  assert.ok(ask.clean > guestRuns(cord, { path: 'ask', heard: false }, 400).clean + 0.1);
  assert.ok(ask.clean > guestRuns(load('parties', 'gatewrights'), { path: 'ask' }, 400).clean + 0.2);
});

test('Acasia: the dead answer a summoner, and using them is quick and costs the country', () => {
  const cord = load('parties', 'green-cord');
  assert.deepEqual(acasian(cord, {}, 9), acasian(cord, {}, 9));
  const read = acasianRuns(cord, {}, 400), use = acasianRuns(cord, { dead: 'use', living: 'talk' }, 400);
  assert.ok(read.clean > acasianRuns(cord, { heard: false }, 400).clean + 0.2);
  assert.ok(use.sessions < read.sessions && use.well > 0.8 && use.curse > read.curse + 4);
  assert.ok(acasianRuns(load('parties', 'gatewrights'), { living: 'fight' }, 400).clean > acasianRuns(load('parties', 'gatewrights'), { dead: 'rest', living: 'talk' }, 400).clean + 0.2);
});

test('Ecktoria: rogues cover for each other, and blaming somebody is easy and never clean', () => {
  const threads = load('parties', 'crossed-threads');
  assert.deepEqual(masque(threads, {}, 9), masque(threads, {}, 9));
  const read = masques(threads, {}, 400), blame = masques(threads, { asked: 'blame' }, 400);
  assert.ok(read.clean > masques(load('parties', 'gatewrights'), {}, 400).clean + 0.2);
  assert.ok(read.clean > masques(threads, { mend: false }, 400).clean + 0.3);
  assert.ok(blame.well > 0.9 && blame.list < read.list - 2 && blame.clean < 0.05);
});

test('Viterra: the advocate, the spy, the knight and the Runekeeper all matter', () => {
  const four = load('parties', 'good-behavior'), [advocate, , knight] = four.characters;
  assert.deepEqual(suit(four, {}, 9), suit(four, {}, 9));
  const clean = suits(four, {}, 600).clean;
  for (const [i, other] of [[0, knight], [1, knight], [2, advocate], [3, knight]]) {
    const three = structuredClone(four);
    three.characters[i] = { ...structuredClone(other), name: 'Another' };
    assert.ok(clean > suits(three, {}, 600).clean + 0.06, four.characters[i].concept);
  }
  assert.ok(clean > suits(four, { patron: false }, 600).clean + 0.1);
});

test('Vilikari: the barbarian and the fox matter, and matter together', () => {
  const collars = load('parties', 'two-collars'), [barbarian, , notary] = collars.characters;
  assert.deepEqual(crossing(collars, {}, 9), crossing(collars, {}, 9));
  const clean = crossings(collars, {}, 600).clean;
  for (const [i, other] of [[0, notary], [1, barbarian], [1, notary]]) {
    const without = structuredClone(collars);
    without.characters[i] = { ...structuredClone(other), name: 'Another' };
    assert.ok(clean > crossings(without, {}, 600).clean + 0.06, collars.characters[i].concept);
  }
  for (const answer of ['roar', 'fox', 'both']) assert.ok(clean > crossings(collars, { answer, pair: 0 }, 600).clean + 0.2, answer);
});

test('Ubral: the table and the herd both matter, and lifting cattle wakes the feud', () => {
  const party = load('parties', 'the-drove'), [drover, , singer] = party.characters;
  assert.deepEqual(drove(party, {}, 9), drove(party, {}, 9));
  const t = droves(party, {}, 1000);
  for (const [i, other] of [[0, singer], [1, singer], [2, drover]]) {
    const without = structuredClone(party);
    without.characters[i] = { ...structuredClone(other), name: 'Another' };
    assert.ok(t.clean > droves(without, {}, 1000).clean + 0.02, party.characters[i].concept);
  }
  assert.ok(t.clean > droves(load('parties', 'wind-riders'), {}, 1000).clean + 0.25);
  assert.ok(droves(party, { lift: true }, 1000).awake > t.awake + 0.15);
});

test('Theona: the priest, the midwife and the keener matter, and so do the old courtesies', () => {
  const house = load('parties', 'the-quiet-house'), digger = house.characters[3];
  assert.deepEqual(wake(house, {}, 9), wake(house, {}, 9));
  const clean = wakes(house, {}, 1000).clean;
  for (const i of [0, 1, 2]) {
    const without = structuredClone(house);
    without.characters[i] = { ...structuredClone(digger), name: 'Another' };
    assert.ok(clean > wakes(without, {}, 1000).clean + 0.04, house.characters[i].concept);
  }
  assert.ok(clean > wakes(house, { hush: false }, 1000).clean + 0.1);
  assert.ok(wakes(house, { back: true }, 200).clean === 0);
});

test('Kahfagia: the house matters, moving a light costs somebody, and help fills the chair', () => {
  const party = load('parties', 'dark-lantern'), wrecker = party.characters[2];
  assert.deepEqual(lights(party, {}, 9), lights(party, {}, 9));
  const t = lightRuns(party, {}, 1000);
  for (const i of [1, 3]) {
    const without = structuredClone(party);
    without.characters[i] = { ...structuredClone(wrecker), name: 'Another' };
    assert.ok(t.clean > lightRuns(without, {}, 1000).clean + 0.03, party.characters[i].concept);
  }
  assert.ok(t.clean > lightRuns(party, { house: false }, 400).clean + 0.3);
  assert.ok(lightRuns(party, { light: 'move' }, 400).rocks > 0.8 && lightRuns(party, { light: 'mirror' }, 400).full > 0.8);
});

test('Fhara: watch the guest before you pour the third cup', () => {
  const party = load('parties', 'empty-cushion'), camels = party.characters[3];
  assert.deepEqual(well(party, {}, 9), well(party, {}, 9));
  const clean = wells(party, {}, 1000).clean;
  assert.ok(clean > wells(party, { third: 'never' }, 500).clean + 0.3);
  assert.ok(clean > wells(party, { third: 'trust' }, 1000).clean + 0.08);
  assert.ok(clean > wells(party, { watch: false }, 500).clean + 0.3);
  assert.equal(wells(party, { third: 'always' }, 200).clean, 0);
  const without = structuredClone(party);
  without.characters[2] = { ...structuredClone(camels), name: 'Another' };
  assert.ok(clean > wells(without, {}, 1000).clean + 0.03, 'the reader matters');
});

test('Taharka: ask how the founder came before you ask the house', () => {
  const party = load('parties', 'fourth-guest');
  assert.deepEqual(climb(party, {}, 9), climb(party, {}, 9));
  const all = climbs(party, {}, 1000);
  assert.ok(all.clean > climbs(party, { ask: false }, 1000).clean + 0.1);
  assert.ok(all.clean > climbs(party, { horse: false }, 1000).clean + 0.3);
  assert.ok(all.clean > climbs(party, { way: 'guest' }, 1000).clean + 0.2, 'one house as family is no shame');
  assert.equal(climbs(party, { way: 'family' }, 200).clean, 0);
  assert.ok(all.clean > climbs(load('parties', 'gatewrights'), {}, 500).clean + 0.3, 'mules alone will not do it');
});

test('Ashaan: knock when you must, and keep them company when you can', () => {
  const party = load('parties', 'three-knocks');
  assert.deepEqual(skulls(party, {}, 9), skulls(party, {}, 9));
  const clean = skullNights(party, {}, 1500).clean;
  assert.ok(clean > skullNights(party, { way: 'out' }, 1500).clean + 0.07);
  assert.ok(clean > skullNights(party, { way: 'knock' }, 1500).clean + 0.05);
  assert.ok(clean > skullNights(party, { seam: false }, 800).clean + 0.15, 'the Hand is human');
  assert.ok(clean > skullNights(load('parties', 'grayboars'), {}, 800).clean + 0.25, 'nobody muscles their way across');
});

test('Pereshi: either flame will do, but not both', () => {
  const party = load('parties', 'night-watch'), liars = load('parties', 'three-knocks');
  assert.deepEqual(vigil(party, {}, 9), vigil(party, {}, 9));
  const first = vigils(party, { flame: 'first' }, 1000).clean;
  assert.ok(first > vigils(party, { flame: 'second' }, 1000).clean + 0.15);
  assert.ok(vigils(liars, { flame: 'second' }, 1000).clean > vigils(liars, { flame: 'first' }, 1000).clean + 0.1);
  assert.ok(vigils(liars, { flame: 'mixed' }, 500).clean < 0.1, 'polite, and nothing true');
  assert.ok(first > vigils(party, { flame: 'first', listen: false }, 1000).clean + 0.15, 'somebody has to listen');
});

test('Himadri: stay on one rope, and mind the voice', () => {
  const party = load('parties', 'one-rope'), monks = load('parties', 'monks'), frail = load('parties', 'four-candles');
  assert.deepEqual(ascent(party, {}, 9), ascent(party, {}, 9));
  const clean = ascents(party, {}, 800).clean;
  assert.ok(clean > ascents(party, { rope: false }, 800).clean + 0.25);
  assert.ok(clean > ascents(party, { camp: false }, 800).clean + 0.1);
  assert.equal(ascents(party, { voice: 'always' }, 200).clean, 0);
  assert.ok(ascents(frail, {}, 800).well > ascents(frail, { voice: 'never' }, 800).well + 0.08, 'it does keep its word');
  assert.ok(ascents(monks, {}, 800).clean > ascents(load('parties', 'three-knocks'), {}, 800).clean + 0.3, 'the monks are home');
});

test('Tulkani: tell it something of your own', () => {
  const party = load('parties', 'story-sellers'), clean = circles(party, {}, 800).clean;
  assert.deepEqual(circle(party, {}, 5), circle(party, {}, 5));
  const untie = circles(party, { answer: 'untie' }, 800);
  assert.ok(clean > untie.clean + 0.4);
  assert.ok(untie.well > 0.85, 'it still goes away satisfied');
  assert.ok(circles(party, {}, 400).knots > 6 && untie.knots < 4, 'and the cord is what pays');
  assert.ok(clean > circles(load('parties', 'gatewrights'), {}, 800).clean + 0.3, 'the storytellers are home');
});

test('Sidhi: make room in the boat', () => {
  const party = load('parties', 'lighthouse-boat'), run = homewards(party, {}, 800);
  assert.deepEqual(homeward(party, {}, 7), homeward(party, {}, 7));
  const keep = homewards(party, { room: 'keep' }, 800);
  assert.ok(keep.left > 3 && run.left < 0.2, 'what you keep, somebody else pays for');
  assert.ok(run.clean > keep.clean + 0.4);
  assert.ok(run.clean > homewards(party, { room: 'bare' }, 800).clean + 0.2, 'and the things were useful');
  assert.ok(run.clean > homewards(load('parties', 'long-stroke'), {}, 800).clean + 0.15, 'the sailors are home');
});

test('Brass Coast: say it was you', () => {
  const party = load('parties', 'four-umbrellas'), run = monsoons(party, {}, 800);
  assert.deepEqual(monsoon(party, {}, 6), monsoon(party, {}, 6));
  const ride = monsoons(party, { blame: 'none' }, 800), pass = monsoons(party, { blame: 'pass' }, 800);
  assert.ok(run.clean > ride.clean + 0.25);
  assert.ok(pass.well > 0.85 && pass.clean < 0.3, 'blaming somebody else works, and somebody else gets the blame');
  assert.ok(run.clean > monsoons(load('parties', 'monks'), {}, 800).clean + 0.15, 'mixed parties are home');
});

test('Nine Kingdoms: hear them out', () => {
  const party = load('parties', 'advance-party'), run = processions(party, {}, 800);
  assert.deepEqual(procession(party, {}, 5), procession(party, {}, 5));
  const sulk = processions(party, { soothe: 'sulk' }, 800), promise = processions(party, { soothe: 'promise' }, 800);
  assert.ok(run.clean > sulk.clean + 0.12 && run.kings > sulk.kings);
  assert.ok(promise.well > 0.85 && promise.clean < 0.15, 'promises get a Pact, and somebody has to break them');
  assert.ok(run.clean > processions(load('parties', 'wind-riders'), {}, 800).clean + 0.15, 'patient parties are home');
});

test('Ayokha: look at the sky', () => {
  const party = load('parties', 'seed-boat'), run = sowings(party, {}, 800);
  assert.deepEqual(sowing(party, {}, 5), sowing(party, {}, 5));
  const palace = sowings(party, { trust: 'calendar' }, 800), wait = sowings(party, { trust: 'wait' }, 800);
  assert.ok(run.clean > palace.clean + 0.3 && run.clean > wait.clean + 0.3);
  assert.ok(wait.well > 0.9 && wait.good > 3.5, 'waiting is safe, and it is about half a harvest');
  assert.ok(run.clean > sowings(load('parties', 'gatewrights'), {}, 800).clean + 0.1, 'people who notice things are home');
});

test('Nihori: the storm can be turned, and knowing when to stop helps', () => {
  const party = load('parties', 'seconds'), run = contests(party, {}, 800);
  assert.deepEqual(contest(party, {}, 5), contest(party, {}, 5));
  assert.ok(run.ashore > 0.2 && run.ashore < 0.7, 'it matters, and it is not certain');
  assert.ok(run.clean > contests(party, { call: 'first' }, 800).clean + 0.05 && run.clean > contests(party, { call: 'last' }, 800).clean + 0.3);
  assert.equal(contests(party, { rough: true }, 800).clean, 0);
  assert.ok(run.clean > contests(load('parties', 'monks'), {}, 800).clean + 0.05);
});

test('Kuvani: write "about" when somebody needs it', () => {
  const party = load('parties', 'spare-horse'), run = censuses(party, {}, 800);
  assert.deepEqual(census(party, {}, 5), census(party, {}, 5));
  for (const write of ['save', 'exact', 'skip']) assert.ok(run.clean > censuses(party, { write }, 800).clean + 0.1, write);
  assert.ok(run.lost < censuses(party, { write: 'exact' }, 800).lost);
  assert.ok(run.clean > censuses(load('parties', 'gatewrights'), {}, 800).clean + 0.15, 'people who can turn a hand to things are home');
});

test('Sekogo: tell somebody', () => {
  const party = load('parties', 'long-ladder'), run = harvests(party, {}, 800), bloom = harvests(party, { way: 'bloom' }, 800);
  assert.deepEqual(harvest(party, {}, 5), harvest(party, {}, 5));
  assert.ok(run.clean > harvests(party, { way: 'honey' }, 800).clean + 0.3);
  assert.ok(bloom.well > run.well && bloom.clean < run.clean, 'the offer is a real one, and it costs what she says');
  assert.ok(run.clean > harvests(load('parties', 'gatewrights'), {}, 800).clean + 0.15, 'people who can say a hard thing kindly are home');
});

test('Ngomebe: stop before she rings', () => {
  const party = load('parties', 'two-hammers'), run = migrations(party, {}, 800), of = pace => migrations(party, { pace }, 800);
  assert.deepEqual(migration(party, {}, 5), migration(party, {}, 5));
  const ring = of('ring'), push = of('push');
  assert.ok(run.clean > ring.clean + 0.05 && ring.clean > push.clean + 0.2);
  assert.ok(of('share').clean >= run.clean - 0.02, 'taking a turn is worth it');
  assert.ok(run.clean > migrations(load('parties', 'monks'), {}, 800).clean + 0.08);
});

test('Crimson Valley: ask for some help, and not all of it', () => {
  const party = load('parties', 'even-hands'), run = weavings(party, {}, 800);
  assert.deepEqual(weaving(party, {}, 5), weaving(party, {}, 5));
  assert.ok(run.clean > weavings(party, { ask: 0 }, 800).clean + 0.2, 'nobody can do it alone');
  assert.ok(run.clean > weavings(party, { ask: 3 }, 800).clean + 0.05, 'and it all has to go back');
  assert.ok(run.clean > weavings(load('parties', 'gatewrights'), {}, 800).clean + 0.12);
});

test('Midh-Akhaz: greed pays, up to a point', () => {
  const party = load('parties', 'black-goat'), of = purses => capers(party, { purses }, 800), [one, two, three, four] = [1, 2, 3, 4].map(of);
  assert.deepEqual(caper(party, {}, 5), caper(party, {}, 5));
  assert.ok(two.kept > one.kept + 0.5 && three.kept < two.kept + 0.5 && four.kept < two.kept);
  assert.ok(four.clean < 0.05, 'nobody keeps four');
  assert.ok(two.well > 0.9, 'and they nearly always get away with it');
  assert.ok(two.clean > capers(load('parties', 'lamp-readers'), {}, 800).clean + 0.3, 'this one wants people with swords, and hair');
});

test('Aelinnel: ask what the rule is', () => {
  const party = load('parties', 'stair-sitters'), of = plan => evenings(party, { plan }, 800), [mix, ask, copy, blunder] = ['mix', 'ask', 'copy', 'blunder'].map(of);
  assert.deepEqual(evening(party, {}, 5), evening(party, {}, 5));
  assert.ok(copy.well > 0.9 && copy.clean < 0.35, 'copying gets it, and costs them');
  assert.ok(ask.clean > copy.clean + 0.25 && ask.clean > blunder.clean + 0.15);
  assert.ok(mix.clean > evenings(load('parties', 'gatewrights'), {}, 800).clean + 0.2, 'this one wants people with a subject');
});

test('the Inland Sea: the gap belongs in the design', () => {
  const party = load('parties', 'spring-tide'), of = x => tides(party, x, 800), [third, none, most, plank] = [{}, { open: 0 }, { open: 0.7 }, { plank: true }].map(of);
  assert.deepEqual(tide(party, {}, 5), tide(party, {}, 5));
  assert.ok(third.clean > none.clean + 0.2 && third.lost < none.lost, 'holding everything loses more');
  assert.ok(third.clean > plank.clean + 0.05 && plank.dry > third.dry, 'the plank looks wonderful');
  assert.ok(most.dry < third.dry - 1, 'opening most of it is safe, and wet');
  assert.ok(third.clean > tides(load('parties', 'fourth-guest'), {}, 800).clean + 0.2, 'this one wants people who mend things');
});

test('Yatsuno: write it down, and do it yourselves', () => {
  const party = load('parties', 'east-thread'), of = x => weeks(party, x, 800), [own, order, once, bed] = [{}, { plan: false }, { again: false }, { leave: 0, again: false }].map(of);
  assert.deepEqual(week(party, {}, 5), week(party, {}, 5));
  assert.ok(own.clean > order.clean + 0.08, 'planning the board is worth it');
  assert.ok(own.clean > once.clean + 0.15 && bed.clean < 0.05, 'the help isn\'t free');
  assert.ok(own.clean > weeks(load('parties', 'grayboars'), {}, 800).clean + 0.25, 'this one wants people who can each do something different');
});

test('Ayokha: say it as it was', () => {
  const party = load('parties', 'noon-lamp'), of = tell => cords(party, { tell }, 800), [plain, careful, omit, improve] = ['plain', 'careful', 'omit', 'improve'].map(of);
  assert.deepEqual(cord(party, {}, 5), cord(party, {}, 5));
  assert.ok(plain.clean > omit.clean + 0.08 && careful.blood < plain.blood - 0.1, 'the truth works better, and costs the hand more');
  assert.ok(improve.blood < 0.05 && improve.clean < 0.25, 'a kind lie saves the hand, and ends up on somebody else');
  assert.ok(plain.clean > cords(load('parties', 'gatewrights'), {}, 800).clean + 0.12, 'this one wants listeners');
});

test('Nihori\'s Lethai-al: lose well', () => {
  const party = load('parties', 'four-carts'), of = plan => circuits(party, { plan }, 800), [kind, win, lose] = ['kind', 'win', 'lose'].map(of);
  assert.deepEqual(circuit(party, {}, 5), circuit(party, {}, 5));
  assert.ok(win.clean > kind.clean + 0.05 && kind.clean > lose.clean + 0.05, 'winning gets the names there');
  assert.ok(kind.lifted > win.lifted + 1 && win.heavier > 0.6 && kind.heavier < 0.2, 'and somebody pays for it');
  assert.ok(kind.clean > circuits(load('parties', 'lamp-readers'), {}, 800).clean + 0.12, 'this one wants swordsmen, and dancers');
});

test('Sihai\'s Lethai-thora: which copy came back', () => {
  const party = load('parties', 'water-writers'), of = plan => palaces(party, { plan }, 800), [copy, watch, leave] = ['copy', 'watch', 'leave'].map(of);
  assert.deepEqual(palace(party, {}, 5), palace(party, {}, 5));
  assert.ok(copy.knew > watch.knew + 0.2 && watch.loose === 0, 'mistakes are quicker, and watching is cleaner');
  assert.ok(leave.knew > 0.95 && leave.clean < 0.05 && leave.loose > 3, 'and they don\'t come back by themselves');
  assert.ok(copy.clean > palaces(load('parties', 'lamp-readers'), {}, 800).clean + 0.08, 'this one wants copyists, and burglars');
});

test('the Ways Between: an afternoon, and home', () => {
  const party = load('parties', 'back-by-thursday'), [none, one, two, three] = [0, 1, 2, 3].map(stay => wayfares(party, { stay }, 800));
  assert.deepEqual(wayfare(party, {}, 5), wayfare(party, {}, 5));
  assert.ok(none.clean > one.clean + 0.1 && one.clean > two.clean + 0.25, 'every afternoon costs something');
  assert.ok(one.well > 0.85 && three.early > 0.9, 'one is about what they can afford');
  assert.ok(one.clean > wayfares(load('parties', 'lamp-readers'), {}, 800).clean + 0.25, 'this one wants people who know the way');
});

test('a dungeon that learns: the same trick stops working, and going home early is safer', () => {
  const party = load('parties', 'down-and-back'), [two, all, same] = [{ deep: 2 }, {}, { habit: true }].map(x => descents(party, x, 800));
  assert.deepEqual(descent(party, {}, 5), descent(party, {}, 5));
  assert.ok(two.clean > all.clean + 0.08 && all.haul > two.haul + 0.3, 'going deeper is worth more, and costs more');
  assert.ok(all.clean > same.clean + 0.1, 'it learns');
});

test('a walk in the Wilds: leave some of it, and keep some', () => {
  const party = load('parties', 'over-the-next-hill'), [never, some, always] = ['never', 'some', 'always'].map(plan => treks(party, { plan }, 800));
  assert.deepEqual(trek(party, {}, 5), trek(party, {}, 5));
  assert.ok(some.clean > never.clean + 0.3 && some.clean > always.clean + 0.2, 'judging it beats a rule');
  assert.ok(some.clean > treks(load('parties', 'grayboars'), {}, 800).clean + 0.15, 'this one wants walkers');
});

test('a delve: the lamp matters, and spare oil helps', () => {
  const party = load('parties', 'gatewrights');
  assert.deepEqual(delve(party, {}, 5), delve(party, {}, 5));
  const lit = delves(party, { distance: 8 }, 200), bare = delves(party, { distance: 8, spare: 0 }, 200), free = delves(party, { distance: 8, burn: 'none' }, 200);
  assert.ok(bare.dark > lit.dark && lit.dark > free.dark);
  assert.ok(lit.heart > 0.85);
});

test('a caravan keeps its tracks in bounds, and a Patron makes the road safer', () => {
  const party = load('parties', 'long-cord');
  for (let i = 1; i <= 40; i++) {
    const c = caravan(party, {}, i);
    assert.equal(c.rows.length, 10);
    for (const r of c.rows) assert.ok(r.scrip >= 0 && r.scrip <= 6 && r.lowest <= 4 && r.standing >= 0 && r.standing <= 6 && r.owed >= 0);
    assert.ok(c.rows.every(r => r.favor <= 1), 'one favor a leg');
  }
  assert.deepEqual(caravan(party, {}, 9), caravan(party, {}, 9));
  const kind = caravans(party, { story: true }, 300).total, hard = caravans(party, { story: true, kind: false }, 300).total;
  assert.ok(kind.moot > hard.moot && kind.moot < 0.95, 'kindness on the road helps at the moot, and does not settle it');
  assert.ok(caravans(party, { patron: 'favors' }, 150).total.falls < caravans(party, { patron: 'none' }, 150).total.falls);
});

test('a miss still spends the only Hold the Lines attempt', () => {
  const f = new Fight(muster(load('parties', 'red-thread')), load('scenarios', 'vessk'));
  f.test = () => ({ outcome: 'miss' });
  f.haulLines(f.party[0]);
  f.haulLines(f.party[1]);
  assert.equal(f.stats.uses['Hold the Lines'], 1);
  assert.equal(f.linesHeld, undefined);
});

test('Thread respects Dominant, one use each exchange and held area Beats', () => {
  seed(37);
  const f = new Fight(muster(load('parties', 'red-thread')), load('scenarios', 'vessk'));
  const [nan, ally] = f.party;
  nan.tactics.thread = 'always';
  f.exchange = 1;
  const check = steps => f.test(ally, 4, steps, 3, { thread: 'bless' });
  check(1);
  const before = f.sb;
  f.held = { sb: 0 };
  const r = check(-1);
  assert.equal(r.position, 'controlled');
  assert.equal(f.held.sb, r.sb + (r.outcome === 'hit' ? 0 : 1));
  assert.equal(f.sb, before);
  assert.equal(check(0).position, 'controlled');
  f.exchange++;
  assert.equal(check(0).position, 'dominant');
});

test('Thread gives the GM a Beat only when the roll is not a Success', () => {
  const seen = new Set();
  for (let i = 1; i <= 60; i++) {
    seed(i);
    const f = new Fight(muster(load('parties', 'red-thread')), load('scenarios', 'vessk'));
    f.party[0].tactics.thread = 'always';
    f.exchange = 1;
    f.held = { sb: 0 };
    const r = f.test(f.party[1], 4, 0, 3, { thread: 'bless' });
    assert.equal(f.held.sb, r.sb + (r.outcome === 'hit' ? 0 : 1));
    seen.add(r.outcome);
  }
  assert.deepEqual([...seen].sort(), ['hit', 'miss', 'partial']);
});

test('Embodied Witchcraft hampers one tough foe a scene, for 1 Fatigue', () => {
  let landed = 0;
  for (let i = 1; i <= 40; i++) {
    seed(i);
    const f = new Fight(muster(load('parties', 'barefoot-coven')), load('scenarios', 'knight'));
    const monk = f.party[2], knight = f.foes.find(z => z.tl >= 4);
    knight.resilience = knight.max = 99;
    const r = f.swing(monk, knight);
    assert.equal(monk.used.embodied, true);
    assert.equal(monk.fatigue, r.outcome === 'hit' ? 1 : 0);
    if (r.outcome === 'hit') { landed++; assert.equal(knight.proneCost, 2); }
    f.swing(monk, knight);
    assert.ok((f.stats.uses['Embodied Witchcraft'] || 0) <= 1);
  }
  assert.ok(landed > 10);
});

test('Cord of Flesh ties Fatigue into Knots, and The Hand That Collects spends them on a debtor', () => {
  const f = new Fight(muster(load('parties', 'crooked-table')), load('scenarios', 'knight'));
  const orla = f.party[1], knight = f.foes.find(z => z.tl >= 4);
  f.tire(orla, 4);
  assert.deepEqual([orla.knots, orla.fatigue], [3, 1], 'only Body in Knots');
  f.exchange = 1;
  f.widowsMeasure(orla, knight);
  assert.deepEqual([orla.knots, knight.fatigue], [3, 0], 'the first hit only marks the Promise');
  f.widowsMeasure(orla, knight); f.widowsMeasure(orla, knight);
  assert.deepEqual([orla.knots, knight.fatigue], [2, 2], 'once per exchange');
  orla.knots = 0; orla.fatigue = 0; f.exchange++;
  f.widowsMeasure(orla, knight);
  assert.deepEqual([orla.knots, orla.fatigue], [0, 1], 'Fatigue paid for it is not a Knot');
});

test('The Thorn Remembers digs 1, 2, 3 through Armor, once an exchange, when the foe attacks', () => {
  seed(3);
  const f = new Fight(muster(load('parties', 'crooked-table')), load('scenarios', 'knight'));
  const sive = f.party[2], knight = f.foes.find(z => z.tl >= 4);
  knight.moves = {}; knight.max = 99;
  const left = [];
  knight.thorn = { owner: sive, depth: 0, last: 0 };
  for (f.exchange = 1; f.exchange <= 4; f.exchange++) {
    knight.resilience = 50;
    f.thornDigs(knight); f.thornDigs(knight);
    left.push(50 - knight.resilience);
  }
  assert.deepEqual(left, [1, 2, 3, 0]);
});

test('The Thorn Remembers leaves one thorn a scene, for 1 Fatigue', () => {
  let left = 0;
  for (let i = 1; i <= 30; i++) {
    seed(i);
    const f = new Fight(muster(load('parties', 'crooked-table')), load('scenarios', 'knight'));
    const sive = f.party[2], knight = f.foes.find(z => z.tl >= 4);
    sive.used.embodied = true; knight.resilience = knight.max = 99;
    f.swing(sive, knight); f.swing(sive, knight); f.swing(sive, knight);
    assert.ok((f.stats.uses['Thorn left'] || 0) <= 1);
    assert.equal(sive.fatigue, f.stats.uses['Thorn left'] || 0);
    left += sive.fatigue;
  }
  assert.ok(left > 15);
});

test('A curse laid before the fight starts the thorn at 2', () => {
  for (const curse of [true, false]) {
    let seen = 0;
    for (let i = 1; i <= 30; i++) {
      seed(i);
      const f = new Fight(muster(load('parties', 'crooked-table')), load('scenarios', 'knight'));
      const sive = f.party[2], knight = f.foes.find(z => z.tl >= 4);
      sive.tactics.curse = curse;
      assert.equal(f.cursed, knight);
      assert.equal(f.target(sive), knight);
      knight.resilience = knight.max = 99;
      if (f.swing(sive, knight).outcome !== 'hit') continue;
      seen++;
      assert.equal(knight.thorn.depth, curse ? 1 : 0);
      const before = knight.resilience;
      f.exchange = 1; f.thornDigs(knight);
      assert.equal(before - knight.resilience, curse ? 2 : 1);
    }
    assert.ok(seen > 10);
  }
});

test('Hexes: the Burr taxes three exchanges, the Caught Breath stops a foe, and either starts the thorn at 2', () => {
  seed(4);
  const f = new Fight(muster(load('parties', 'mended-cup')), load('scenarios', 'knight'));
  const [nettie, , isolde] = f.party, knight = f.foes.find(z => z.tl >= 4);
  f.exchange = 1; nettie.tactics.hex = 'burr'; f.layHex(nettie, knight);
  f.sb = 9; f.pay(2, knight); assert.equal(f.sb, 6);
  f.pay(2); assert.equal(f.sb, 4);
  f.exchange = 4; f.pay(2, knight); assert.equal(f.sb, 2);
  nettie.tactics.hex = 'breath'; f.layHex(nettie, knight);
  assert.ok(f.still(knight));
  knight.hex.broken = true; assert.ok(!f.still(knight));
  let seen = 0;
  for (let i = 1; i <= 30; i++) {
    seed(i);
    const g = new Fight(muster(load('parties', 'mended-cup')), load('scenarios', 'knight'));
    const thorn = g.party[2], foe = g.foes.find(z => z.tl >= 4);
    foe.resilience = foe.max = 99; g.exchange = 1; thorn.tactics.hex = 'burr';
    g.layHex(thorn, foe);
    if (g.swing(thorn, foe).outcome !== 'hit') continue;
    seen++; assert.equal(foe.thorn.depth, 1);
  }
  assert.ok(seen > 10 && isolde);
});

test('At Desperate, a Partial brings the Miss with it, and one Beat of Position frightens a specialist', () => {
  let slips = 0;
  for (let i = 1; i <= 400; i++) {
    seed(i); const calm = roll(3, 0, 4); assert.equal(missed(calm.outcome), calm.outcome === 'miss');
    seed(i); const dire = roll(3, -1, 4); assert.equal(missed(dire.outcome), dire.outcome !== 'hit');
    slips += dire.outcome === 'partial';
  }
  assert.ok(slips > 50);
  const home = load('parties', 'whoevers-hand'), eased = nights(home, {}, 600), pressed = nights(home, { press: true }, 600);
  assert.ok(pressed.marked > eased.marked * 1.5);
  assert.ok(pressed.well > eased.well - 0.05);
});

test('In the Mistlands, a party built for the dark keeps its names better than fighters do', () => {
  const home = nights(load('parties', 'whoevers-hand'), {}, 400), steel = nights(load('parties', 'gatewrights'), {}, 400);
  assert.ok(home.marked < steel.marked / 2);
  assert.ok(home.well > steel.well);
});

test('The Poppet makes hampering hurt, through armor, for the scene', () => {
  let hits = 0;
  for (let i = 1; i <= 30; i++) {
    seed(i);
    const f = new Fight(muster(load('parties', 'mended-cup')), load('scenarios', 'knight'));
    const nettie = f.party[0], knight = f.foes.find(z => z.tl >= 4);
    f.exchange = 1; f.hamper(nettie);
    assert.equal(knight.resilience, knight.max);
    f.layHex(nettie, knight); f.exchange = 9;
    f.hamper(nettie);
    if (knight.resilience < knight.max) { hits++; assert.equal(knight.resilience, knight.max - 2); }
  }
  assert.ok(hits > 10);
});

test('Blessings cover the company once a scene, one at a time', () => {
  let laid = 0;
  for (let i = 1; i <= 20; i++) {
    seed(i);
    const f = new Fight(muster(load('parties', 'mended-cup')), load('scenarios', 'knight'));
    const nettie = f.party[0];
    f.exchange = 1;
    assert.ok(f.castBlessing(nettie, 'The Borrowed Coat'));
    assert.ok(!f.castBlessing(nettie, 'The Borrowed Coat'));
    if (!f.blessed(nettie)) continue;
    laid++;
    assert.ok(f.up.every(q => f.blessed(q, 'The Borrowed Coat')));
    assert.ok(!f.castBlessing(nettie, 'The Quiet Hand'));
    f.exchange = 4; assert.ok(!f.blessed(nettie));
  }
  assert.ok(laid > 5);
});

test('The Short Road covers two bands of rough ground in one Move', () => {
  const cup = load('parties', 'mended-cup'), options = { approach: 'rough', bands: 2 };
  for (const road of [true, false]) {
    const f = new Fight(muster(cup), load('scenarios', 'knight'), options), runa = f.party[1];
    f.exchange = 1;
    if (road) runa.bless = { name: 'The Short Road', until: 3 };
    f.turn(runa); assert.equal(!!runa.used.crossed, road);
    if (!road) { f.turn(runa); f.turn(runa); assert.ok(!runa.used.crossed); f.turn(runa); assert.ok(runa.used.crossed); }
  }
  const walk = structuredClone(cup), ride = structuredClone(cup);
  walk.characters[0].talents = ['Craft of the Hedge']; ride.characters[0].talents = ['Craft of the Hedge', 'The Short Road'];
  const wins = p => matchup(p, load('scenarios', 'vessk'), { runs: 400, options }).success;
  assert.ok(wins(ride) > wins(walk) + 0.2);
});

test('A witch with blessings and a hex keeps more people standing than one with a knife', () => {
  const cup = load('parties', 'mended-cup'), knife = structuredClone(cup);
  knife.characters[0].role = 'striker'; knife.characters[0].talents = ['Craft of the Hedge'];
  const falls = p => matchup(p, load('scenarios', 'knight'), { runs: 600 }).someoneFalls;
  assert.ok(falls(cup) < falls(knife) - 0.1);
});

test('The Courtesy of Blades answers one hit a scene for a Boon and makes the next cost more', () => {
  let turned = 0;
  for (let i = 1; i <= 40; i++) {
    seed(i);
    const f = new Fight(muster(load('parties', 'crooked-table')), load('scenarios', 'knight'));
    const maelis = f.party[0], knight = f.foes.find(z => z.tl >= 4);
    f.exchange = 1; maelis.boons = 2;
    f.strike(knight, maelis, 2, 'attacks'); f.strike(knight, maelis, 2, 'attacks');
    assert.equal(f.stats.uses['The Courtesy of Blades'], 1);
    if (knight.saluted === maelis) turned++;
  }
  assert.ok(turned > 5 && turned < 40);
});

test('early ferry offer uses long clocks, spends on the ferry and ties one persuasion knot', () => {
  seed(1);
  const party = muster(load('parties', 'red-thread')), log = [];
  party[0].tactics.knot = true;
  party[0].tactics.thread = 'speaker';
  const result = fight(party, load('scenarios', 'vessk'), { log, parley: 'offer', gm: { clockPush: 1 } });
  assert.match(log.join('\n'), /Persuasion \d+\/8, Opposition \d+\/6/);
  assert.ok(log.some(line => line.includes('eases a line')));
  assert.equal(result.uses['Knot of Favor'], 1);
  assert.ok(result.uses['Turn the Thread'] > 0);
});

test('Cantor ticks each Song, marks Corruption on a repeat, and clears the ticks each scene', () => {
  const f = new Fight(muster(load('parties', 'first-company')), load('scenarios', 'bandits'));
  const p = f.party.find(q => q.role === 'cantor');
  p.tactics = {};
  f.party[0].harm = 1;
  f.play_cantor(p);
  f.party[0].harm = 0;
  f.party[0].fatigue = 3;
  f.play_cantor(p);
  assert.equal(p.corruption, 0);
  f.play_cantor(p);
  assert.equal(p.corruption, 1);
  f.startScene(p);
  assert.deepEqual(p.songs, {});
});

test('cover requires a paid threat and an available helper, once per phase', () => {
  const people = muster(load('parties', 'schools'));
  const [lead, busy, guard, gone] = people;
  gone.gone = true;
  const stats = {};
  let bank = 0;
  const cover = parallelJobs('viterra', people, stats, {}, () => {}, () => bank,
    beats => { bank += beats; }, () => ({ outcome: 'hit', sb: 0 }));
  assert.equal(cover(1, lead), 0);
  bank = 2;
  assert.equal(cover(1, lead, busy, guard), 0);
  assert.equal(cover(1, lead, busy), 1);
  assert.equal(cover(1, lead), 0);
  assert.equal(stats.contributions[0].helper, guard.name);
  assert.equal(bank, 1);
  guard.harm = 3;
  assert.equal(cover(2, lead, busy), 0);
  assert.equal(stats.coverAttempts, 1);
});

test('forcing a way out makes noise and a miss worsens Position', () => {
  const people = muster(load('parties', 'schools'));
  let bank = 1;
  const stats = {};
  const cover = parallelJobs('zakov', people, stats, {}, () => {}, () => bank,
    beats => { bank += beats; }, () => ({ outcome: 'miss', sb: 1 }));
  assert.equal(cover(1, people[0]), -1);
  assert.equal(bank, 2);
  assert.equal(stats.coverMisses, 1);
  assert.equal(stats.coverSB, 2);
  assert.equal(stats.contributions[0].noise, 1);
});

test('Viterra records the escort separately from the advocate and replays without cover', () => {
  const party = load('parties', 'schools'), log = [];
  const result = suit(party, { log }, 1);
  assert.deepEqual(result, suit(party, {}, 1));
  assert.ok(log.some(line => line.includes('escorts the witness')));
  assert.ok(result.contributions.every(job => job.helper !== job.lead));
  assert.equal(result.coverAttempts, result.contributions.length);
  const original = suit(party, { cover: false }, 1);
  assert.equal(original.contributions, undefined);
  assert.deepEqual(original, suit(party, { cover: false }, 1));
});

test('prior protection is only available later, once, in the same adventure', () => {
  const people = muster(load('parties', 'schools')), t = {};
  const cover = parallelJobs('theona', people, t, {}, () => {}, () => 2,
    () => {}, () => ({ outcome: 'hit', sb: 0 }));
  cover(1, people[0]);
  assert.equal(cover.use(1, 'same phase'), false);
  assert.equal(cover.use(2, 'shelter a candle'), true);
  assert.equal(cover.use(3, 'again'), false);
  assert.equal(t.followUps, 1);
  assert.deepEqual(t.contributions[0].later, { phase: 2, reason: 'shelter a candle' });
});

test('Viterra calls the escorted witness at a later sitting', () => {
  const party = load('parties', 'good-behavior');
  const before = suit(party, { followUp: false }, 1);
  const after = suit(party, {}, 1);
  assert.equal(after.stones, before.stones + 1);
  assert.equal(before.followUps, 0);
  const escort = after.contributions.find(x => x.later);
  assert.equal(escort.phase, 2);
  assert.equal(escort.later.phase, 3);
  assert.match(escort.later.reason, /corroborate/);
  assert.deepEqual(suit(party, {}, 1), after);
});

test('Zakov spends a beat for returning attackers without another cover roll', () => {
  const party = load('parties', 'schools');
  const result = tideRun(party, {}, 4);
  const first = result.contributions.find(x => x.noise && x.later);
  assert.equal(first.action, 'skirmish');
  assert.equal(first.later.phase, 2);
  assert.ok(!result.contributions.some(x => x.phase === 2));
  assert.equal(tideRun(party, { followUp: false }, 4).alarms, 0);
});

test('a breach only draws the watch if the GM can afford it', () => {
  const people = muster(load('parties', 'schools')), stats = {};
  let bank = 1;
  const cover = parallelJobs('aeler', people, stats, {}, () => {}, () => bank,
    beats => { bank += beats; }, () => ({ outcome: 'partial', sb: 0 }));
  for (const p of people) { p.skills.athletics = 5; p.skills.stealth = 0; }
  cover(0, people[0]);
  assert.equal(stats.contributions[0].action, 'force');
  bank = 0;
  assert.equal(cover(1, people[1]), 0);
  bank = 1;
  assert.equal(cover(2, people[1]), -1);
  assert.equal(bank, 0);
  assert.equal(stats.alarms, 1);
  assert.equal(cover.use(3, 'not a success'), false);
});

test('a witness can establish facts but cannot settle legal precedent', () => {
  const p = load('parties', 'schools');
  const trial = suit(p, {}, 6);
  assert.ok(trial.coverHits > 0);
  assert.equal(trial.followUps, 0);
  assert.equal(trial.stones, suit(p, { followUp: false }, 6).stones);
});

import { crossing as moveCost, exposed } from '../tools/playtest/lib/footwork.mjs';

test('Footwork preserves one Action on rough ground, never opens blocked routes', () => {
  const archer = { body: 3, skills: { athletics: 2, ranged: 2 } };
  assert.equal(moveCost(archer, 'rough'), 1);
  assert.equal(moveCost(archer, 'blocked'), Infinity);
  assert.equal(moveCost({ ...archer, body: 2 }, 'rough'), 2);
  assert.equal(moveCost({ body: 3, skills: { athletics: 3 } }, 'rough'), 2);
  for (const athletics of [1, 2]) {
    const f = new Fight(muster(load('parties', 'gatewrights')), load('scenarios', 'guards'), { approach: 'rough' });
    const p = f.party[0];
    p.role = 'striker';
    p.skills.athletics = athletics;
    let swings = 0;
    f.swing = () => swings++;
    f.turn(p);
    assert.equal(swings, athletics - 1);
    if (athletics === 1) f.turn(p);
    assert.equal(swings, 1);
    assert.equal(p.moved, true);
  }
});

test('Ordinary wizard weaves before striking, Battlemage can strike immediately', () => {
  for (const fast of [false, true]) {
    const f = new Fight(muster(load('parties', 'four-candles')), load('scenarios', 'guards'));
    const p = f.party[1];
    if (!fast) p.talents.delete('Battlemage');
    f.play_wizard(p);
    assert.equal(p.weaving, !fast);
    if (!fast) f.play_wizard(p);
    assert.equal(p.weaving, false);
  }
});

test('Drilled soldiers pay for a called attack and consume the screen once', () => {
  seed(42);
  const f = new Fight(muster(load('parties', 'gatewrights')), load('scenarios', 'guards'), { drilled: true, screen: true, storyBeats: 6 });
  f.exchange = 1;
  const [guard, away, hidden, ally] = f.party;
  away.away = true;
  hidden.hidden = true;
  hidden.harm = away.harm = 2;
  ally.weaving = true;
  assert.equal(exposed(f.up), ally);
  f.play_protector(guard);
  assert.equal(guard.guarding, ally);
  const before = f.sb;
  const strike = f.strike.bind(f);
  f.strike = (enemy, ...args) => {
    assert.equal(f.sb, before - enemy.attack.cost);
    return strike(enemy, ...args);
  };
  assert.ok(f.ordinaryAttack(f.standing));
  assert.equal(f.calledAt, 1);
  assert.equal(guard.guarding, null);
});

test('A barred gate costs once per exchange and a silenced bell cannot summon help', () => {
  const f = new Fight(muster(load('parties','gatewrights')), load('scenarios','watch-gate'), { storyBeats: 10 });
  f.exchange = 1;
  f.answer = () => 'partial';
  const p = f.party[0];
  assert.equal(f.passGate(p), true);
  assert.equal(p.fatigue, 1);
  assert.equal(f.passGate(f.party[1]), true);
  assert.equal(f.sb, 9);
  f.o.bell = false;
  assert.equal(f.martialSpend(f.standing), false);
  f.o.bell = true;
  for (const q of f.up) q.used.crossed = true;
  for (let tick = 0; tick < 4; tick++) assert.ok(f.martialSpend(f.standing));
  assert.equal(f.martialSpend(f.standing), false);
  assert.equal(f.sb, 5);
  assert.equal(f.standing.length, 4);
});

test('A rider saves three beats, warns once and loses the charge if the lane closes', () => {
  for (const open of [false, true]) {
    const f = new Fight(muster(load('parties','gatewrights')), load('scenarios','lance-road'), { storyBeats: 2 });
    f.exchange = 1;
    f.gmSpends();
    assert.equal(f.sb, 2);
    f.sb++;
    f.gmSpends();
    assert.equal(f.sb, 0);
    assert.equal(f.stats.uses['GM Lance Charge'], 1);
    let harm = 0;
    f.strike = (rider, target, n) => { harm += n; };
    f.rolled = 10;
    f.endExchange();
    assert.equal(harm, 0);
    f.exchange++;
    f.o.lane = open;
    f.endExchange();
    assert.equal(harm, open ? 4 : 0);
    assert.equal(f.stats.spent, 3);
  }
});

test('Dirty Fighting pays for grit and sword and reduces the defense pool by one', () => {
  const f = new Fight(muster(load('parties','gatewrights')), load('scenarios','bandits'), { drilled: true, storyBeats: 3 });
  f.exchange = 1;
  const p = f.party[0];
  assert.equal(f.martialSpend(f.standing), false);
  p.stance = 'defend';
  const pools = [];
  f.test = (_, pool) => { pools.push(pool); return { outcome: 'hit' }; };
  assert.ok(f.martialSpend(f.standing));
  f.strike(f.foes[0], p, 3, 'attacks');
  assert.equal(pools[0], pools[1] - 1);
  assert.equal(f.sb, 0);
});

test('A warned bow user can give up a shot to Defend or break the lane', () => {
  for (const cover of [false, true]) {
    const f = new Fight(muster(load('parties','gatewrights')), load('scenarios','lance-road'), { storyBeats: 3, cover, signatures: false });
    f.exchange = 1;
    f.gmSpends();
    f.exchange++;
    const archer = f.party.find(p => p.weapon === 'bow');
    f.turn(archer);
    assert.equal(archer.stance, 'defend');
    assert.equal(archer.away, cover);
    assert.equal(f.stats.damage[archer.name], undefined);
  }
});

test('Bandits cannot buy courage twice or use Pile On with only one fighter', () => {
  const f = new Fight(muster(load('parties','gatewrights')), load('scenarios','roadside'), { storyBeats: 1, drilled: true, scale: false });
  f.checkNumbers();
  assert.equal(f.standing.length, 1);
  f.sb = 2;
  f.checkNumbers();
  assert.equal(f.sb, 2);
  assert.equal(f.standing[0].steeled, true);
  f.o.gm.control = 0;
  assert.equal(f.specialMove(f.standing), false);
});

test('A foe follows through its own way, and its Signature is bought once', () => {
  const tally = (scenario, o = {}) => {
    const t = {};
    for (let i = 1; i <= 60; i++) {
      seed(i);
      for (const [k, v] of Object.entries(new Fight(muster(load('parties', 'first-company')), load('scenarios', scenario), o).run().uses)) {
        t[k] = (t[k] || 0) + v;
        if (k.startsWith('Big: ')) assert.equal(v, 1, `${k} once per scene`);
      }
    }
    return t;
  };
  const wraith = tally('wraith', { gm: { save: true } });
  assert.ok(wraith['Free Hand Through the Floor'] > 0);
  assert.equal(wraith['Free Shove'], undefined);
  assert.equal(wraith['Big: Drag Them Through'], 60);
  const beasts = tally('beasts', { gm: { save: true } });
  assert.ok(beasts['Free Drag Down'] > 0 && beasts['Free Rake It Loose'] > 0);
  assert.equal(tally('beasts', { signatures: false })['Free Rake It Loose'], undefined);
});

test('the guide works as written: its commands run and its examples are legal', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const guide = readFileSync(join(root, 'tools/playtest/README.md'), 'utf8');
  const dir = mkdtempSync(join(tmpdir(), 'playtest-'));
  const play = args => spawnSync(process.execPath, [join(root, 'tools/playtest/run.mjs'), ...args], { cwd: dir, encoding: 'utf8' });
  const words = line => [...line.matchAll(/"([^"]*)"|(\S+)/g)].map(m => m[1] ?? m[2]);

  // ```bash blocks run as they stand. ```sh blocks need a file or a download.
  const commands = [...guide.matchAll(/```bash\n([\s\S]*?)```/g)].flatMap(m => m[1].trim().split('\n')).map(l => l.trim().replace(/^npm run playtest -- /, ''));
  assert.ok(commands.length >= 9);
  for (const line of commands) {
    const fights = /-n \d/.test(line) ? [] : /^-p|^day/.test(line) ? ['-n', '50'] : line === 'intrigue' ? ['-n', '20'] : [];
    const r = play([...words(line), ...fights]);
    assert.equal(r.status, 0, `${line}\n${r.stderr}`);
  }

  const [party, brawl] = [...guide.matchAll(/```json\n([\s\S]*?)```/g)].map(m => m[1]);
  writeFileSync(join(dir, 'my-party.json'), party);
  writeFileSync(join(dir, 'my-fight.json'), brawl);
  const sheet = load('parties', join(dir, 'my-party.json'));
  for (const c of sheet.characters) {
    assert.ok(audit(c).xp <= sheet.budget, `${c.name} costs ${audit(c).xp}`);
    assert.deepEqual(unmet(c, 1), []);
  }
  writeFileSync(join(dir, 'broken.json'), '{ "characters": [], }');
  assert.match(play(['-p', 'broken.json']).stderr, /^broken\.json isn't valid JSON/);
  for (const s of ['roadside', 'my-fight.json']) assert.equal(play(['-p', 'my-party.json', '-s', s, '-n', '50']).status, 0, s);

  // Links to the reference land on real headings.
  const reference = readFileSync(join(root, 'tools/playtest/REFERENCE.md'), 'utf8');
  const anchors = text => new Set([...text.matchAll(/^#+ (.+)$/gm)].map(m => m[1].toLowerCase().replace(/[^\w\s-]/g, '').replace(/\s/g, '-')));
  for (const [, file, anchor] of guide.matchAll(/\]\((REFERENCE\.md)?#([\w-]+)\)/g)) assert.ok(anchors(file ? reference : guide).has(anchor), `#${anchor}`);
});

test('a mistake on the command line gets a sentence, not a stack trace', () => {
  const play = (...args) => spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), '../tools/playtest/run.mjs'), ...args], { encoding: 'utf8' });
  for (const [args, says] of [
    [['--bogus'], /Unknown option '--bogus'\./], [['-p', 'nope'], /No party named "nope"/], [['-p', 'monks', '-s', 'nope'], /No scenario named "nope"/],
    [['-p', 'monks', '--set', 'Bao:wepon=heavy'], /No field "wepon"/], [['-p', 'monks', '--set', 'Bao:weapon=axe'], /Bao: weapon must be/], [['-p', 'monks', '--set', 'Bao:role=ninja'], /Bao: role must be/],
  ]) {
    const r = play(...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, says);
    assert.doesNotMatch(r.stderr, /\n\s+at /);
  }
});

test("the Campaign Timer counts somebody reaching Harm 2 when it happens, even if they're healed", () => {
  const f = new Fight(muster(load('parties', 'gatewrights')), load('scenarios', 'toughs'), {});
  const [a, b, c] = f.party;
  f.wound(a, 2); a.harm = 0;      // brought low, then healed
  f.wound(b, 1);                  // hurt, but not that badly
  c.harm = 2; f.wound(c, 1);      // came in at Harm 2, so it isn't news
  assert.deepEqual([a, b, c].map(p => !!p.broughtLow), [true, false, false]);

  const party = load('parties', 'first-company'), rows = Array.from({ length: 30 }, (_, i) => campaign(party, { pace: 'steady', sessions: 30, crown: true }, i + 1).rows).flat();
  assert.ok(rows.some(r => r.hurt && r.endHarm < 2), 'healed by the end, and still counted');
});

test('a longer Campaign Timer takes longer, and the run says what moved it', () => {
  const party = load('parties', 'second-company'), go = size => season(party, { pace: 'steady', sessions: 30, crown: { size } }, 40);
  const short = go(4), long = go(12);
  assert.ok(short.climax[1] < long.climax[1]);
  const { danger, omens } = long.ticks, { harm, ones } = long.seen;
  assert.ok(danger + omens >= 12 && Math.abs(omens - long.omens) < 1e-9);
  assert.ok(danger >= Math.max(harm, ones) && danger < harm + ones, 'both in one session is one tick');
});

test('the run count you ask for is the one you get, even when it is the usual default', () => {
  const play = (...args) => spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), '../tools/playtest/run.mjs'), ...args], { encoding: 'utf8' }).stdout;
  assert.match(play('aeler', '-p', 'monks', '-n', '2000'), /2000 adventures each/);
  assert.match(play('aeler', '-p', 'monks'), /1000 adventures each/);
});

test('every region has a whole deck, and every Club comes down to something', async () => {
  assert.equal(Object.keys(REGIONS).length, 45); // one for each deck the books print
  for (const id of ['black-banners', 'dungeons', 'wilds', 'ways-between', 'inland-sea', 'crimson-valley', 'yatsuno']) assert.ok(REGIONS[id], id);
  for (const id of Object.keys(REGIONS)) {
    const land = await region(id);
    for (const s of ['heart', 'spade', 'club', 'diamond']) assert.equal(land.names[s].length, 13, `${id} ${s}`);
    assert.equal(land.clubs.length, 13, id);
    assert.ok(land.clubs.every(Boolean), id);
  }
  assert.equal((await region('The Brass Coast')).id, 'brass-coast');
  await assert.rejects(region('narnia'), /No region "narnia"/);
});

test('a Crown Spread is the first card of each suit and then the next two', () => {
  for (let i = 1; i <= 200; i++) {
    seed(i);
    const c = deal();
    assert.deepEqual(c.slice(0, 4).map(x => x.suit), ['heart', 'spade', 'club', 'diamond']);
    assert.equal(new Set(c.map(x => x.suit + x.rank)).size, 6);
  }
  assert.throws(() => fixed(['7H', 'AS', 'AC', '10D', 'JS']), /six cards/);
  assert.throws(() => fixed(['AS', '7H', 'AC', '10D', 'JS', 'QH']), /The Root is a heart/);
  assert.throws(() => fixed(['7H', 'AS', 'AC', '10D', 'AS', 'QH']), /twice/);
  assert.deepEqual(['AC', '3C', '4C', '6C', '7C', '10C', 'JC', 'KC'].map(x => band(card(x))), [0, 0, 1, 1, 2, 2, 3, 3]);
});

test("The Widow's Shadow: the GM Guide's spread is the cards it says, and ends in a crossing of four", async () => {
  const w = load('spreads', 'widows-shadow'), land = await region(w.region), cards = fixed(w.cards);
  assert.deepEqual(cards.map(c => nameOf(c, land)), ['the admiral', 'a cove at low tide', 'a rockfall', 'a hook', 'a tavern with an unlit lamp', 'a widow who keeps a tavern']);
  assert.equal(kindOf(cards[2], land), 'crossing');
  assert.equal(SEGMENTS[band(cards[2])], 4); // Escape [4] against Discovery [4]
  const party = load('parties', 'first-company'), a = [], b = [];
  const t = crowned(party, land, { ...w, log: a }, 4);
  crowned(party, land, { ...w, log: b }, 4);
  assert.deepEqual(a, b);
  assert.equal(t.ending, 'crossing');
  assert.match(a.find(l => /Session 1|Right Hand,/.test(l) && /Right Hand,/.test(l)), /tavern/); // track the Right Hand first
  const many = crownedMany(party, land, w, 60);
  assert.ok(many.climax[1] >= 5 && many.climax[1] <= 9 && many.won > 0.7 && Object.keys(many.endings).join() === 'crossing');
});

test('a Crown campaign counts its timer by the book', async () => {
  const land = await region('theona'), party = load('parties', 'second-company');
  for (let i = 1; i <= 40; i++) {
    const t = crowned(party, land, { decisions: i % 2 === 0 }, i);
    assert.equal(t.campaign, Math.min(8, t.omens + t.danger + t.decisions));
    assert.ok(t.danger <= t.sessions - 1 && t.danger >= Math.max(t.harm, t.ones) && t.omens <= 5);
  }
  const go = o => crownedMany(party, land, o, 40);
  assert.ok(go({ size: 4 }).climax[1] < go({ size: 12 }).climax[1]);
  // five omens can't fill a timer of eight, so the Crown also comes when they've all come true
  const quiet = go({ quiet: true }), old = go({ quiet: true, allOmens: false });
  assert.ok(quiet.climax[2] <= 12 && quiet.omens > 4.5 && quiet.climax[2] < old.climax[2]);
  assert.throws(() => crowned(party, land, { order: ['Root'] }, 1), /An order needs each/);
  // a party with no plan can play, and doesn't grow
  const doors = load('parties', 'four-doors');
  assert.equal(crowned(doors, land, {}, 1).xp, crowned(doors, land, {}, 2).xp);
});

test('the last fight follows the table, and something to use takes one lesser foe away', () => {
  const tls = foes => Object.entries(foes).flatMap(([id, n]) => Array(n).fill(foe(id).tl)).sort().join('');
  assert.deepEqual([0, 1, 2, 3].map(b => tls(lastFight(1, b).foes)), ['222', '333', '35', '335']);
  assert.deepEqual([0, 1, 2, 3].map(b => tls(lastFight(2, b).foes)), ['335', '22225', '33555', '2227']);
  assert.deepEqual([0, 1, 2, 3].map(b => tls(lastFight(3, b).foes)), ['55', '555', '5555', '2227']);
  assert.equal(tls(lastFight(2, 3, true).foes), '227');
  assert.equal(tls(lastFight(3, 0, true).foes), '55');
});

test('a crossing that goes wrong hurts somebody, and a question only costs the answer', () => {
  const weak = () => muster(load('parties', 'first-company')).map(p => Object.assign(p, { body: 1, wits: 1, spirit: 1, presence: 1, skills: {}, boons: 0 }));
  let hurt = 0, asked = 0;
  for (let i = 1; i <= 60; i++) {
    seed(i); const a = weak(); if (!challenge('crossing', a, { need: 10 }).won) hurt += a.filter(p => p.harm === 2 && p.broughtLow).length;
    seed(i); const b = weak(); if (!challenge('question', b, { need: 10 }).won) asked += b.filter(p => p.harm).length;
  }
  assert.ok(hurt > 40); assert.equal(asked, 0);
});

test('the plain campaign brings the Crown when all five omens have come true', () => {
  const c = new Crown();
  const quiet = { scene: true, main: true, hurt: false, overflows: 0 };
  for (let i = 0; i < 19; i++) c.turn(quiet);
  assert.equal(c.due, false);
  c.turn(quiet);
  assert.equal(c.campaign, 5);
  assert.equal(c.due, true);
});

test('an omen that has come true is done with: its card never gets another scene', async () => {
  const w = load('spreads', 'widows-shadow'), land = await region(w.region);
  let finished = 0;
  for (const id of ['first-company', 'second-company']) for (let i = 1; i <= 60; i++) {
    const log = [], t = crowned(load('parties', id), land, { ...w, quiet: true, log }, i), done = new Set();
    for (const line of log) {
      const ticks = /(Right Hand|Root|Left Hand|Crest|Crown) (\d)\/4\.$/.exec(line);
      if (!ticks) continue;
      assert.ok(!done.has(ticks[1]), `${id} seed ${i}: ${line.trim()}`);
      if (ticks[2] === '4') done.add(ticks[1]);
    }
    assert.equal(done.size, t.omens);
    if (t.omens === 5 && t.why === 'omens') { finished++; const last = log.findIndex(l => /, the last\./.test(l)); assert.match(log[last + 1], /^  The Crown,/); }
  }
  assert.ok(finished > 60);
});

test('the Twist is a card like the others: its suit and how its scene goes change the end', async () => {
  const land = await region('brass-coast'), party = load('parties', 'second-company');
  const five = ['7H', 'AS', 'AC', '10D', 'JS'], tell = last => { const log = []; crowned(party, land, { cards: [...five, last], log }, 3); return log.join('\n').split('They turn the Twist')[1].split('\n').slice(1).join('\n'); };
  assert.notEqual(tell('QH'), tell('2D'));
  const many = last => crownedMany(party, land, { cards: [...five, last], ending: 'crossing' }, 150);
  const person = many('QH'), place = many('2S'), lever = many('2D');
  assert.ok(lever.price > 0.5 && person.price === 0 && place.price === 0); // a lever has a price
  assert.ok(person.enemy > place.enemy + 0.3);                              // a person can go over to the other side
  assert.ok(lever.grades.clean < place.grades.clean);
  for (const s of ['heart', 'spade', 'club', 'diamond']) for (const r of ['won', 'lost']) assert.ok(TWISTS[s][r].say, `${s} ${r}`);
});

test('every Crown campaign says why it ended and how well, and the shares add up', async () => {
  const land = await region('viterra');
  for (const id of ['first-company', 'crossed-threads']) {
    const r = crownedMany(load('parties', id), land, {}, 120), add = o => Object.values(o).reduce((a, b) => a + b, 0);
    assert.deepEqual([Object.keys(r.grades), Object.keys(r.why), Object.keys(r.done)], [GRADES, WHY, ORDER]);
    assert.ok(Math.abs(add(r.grades) - 1) < 1e-9 && Math.abs(add(r.why) - 1) < 1e-9);
    assert.ok(Math.abs(r.grades.clean + r.grades.costly - r.won) < 1e-9);
    assert.ok(Math.abs(add(r.done) - r.omens) < 1e-9);
  }
  for (let i = 1; i <= 60; i++) {
    const t = crowned(load('parties', 'first-company'), land, {}, i);
    assert.equal(t.grade === 'costly', !!(t.won && (t.hurt || t.price || t.enemy)));
  }
});

test('knowing the ground helps one roll of a hearing, and not all of them', () => {
  const cast = [CAST.investigator], win = o => { let w = 0; for (let i = 1; i <= 400; i++) { seed(i); w += scene('hearing', cast, { level: 'hard', ...o }).won; } return w / 400; };
  const plain = win({}), once = win({ setup: 1 }), always = win({ position: 1 });
  assert.ok(plain < once && once < always, `${plain} ${once} ${always}`);
});

test('a wound at the Crown counts even if it was healed before the end', async () => {
  const w = load('spreads', 'widows-shadow'), land = await region(w.region), party = load('parties', 'first-company');
  const t = crowned(party, land, { ...w, ending: 'fight' }, 3); // Corin is brought to Harm 2, and then to 1
  assert.deepEqual([t.won, t.hurt, t.after, t.grade], [1, 1, 0, 'costly']);
  const r = crownedMany(party, land, { ...w, ending: 'fight' }, 200);
  assert.ok(r.after < r.hurt);
  for (let i = 1; i <= 100; i++) { const c = crowned(party, land, { ...w, ending: 'fight' }, i); assert.ok(c.grade !== 'clean' || !c.hurt); }
});

test('the cards can be followed in other orders, and the one they are on is finished first', async () => {
  const land = await region('brass-coast'), party = load('parties', 'second-company');
  const go = follow => crownedMany(party, land, { follow }, 150), by = Object.fromEntries(FOLLOW.map(f => [f, go(f)]));
  assert.ok(by.order.done.Crown < 0.1 && by.shuffled.done.Crown > 0.4); // every card gets its turn, over many campaigns
  assert.ok(by.turns.omens < by.order.omens);
  for (const follow of ['shuffled', 'strong', 'big']) {
    const log = []; crowned(party, land, { follow, quiet: true, log }, 7);
    const seen = log.map(l => /^    It.* (Right Hand|Root|Left Hand|Crest|Crown) \d\/4\.$/.exec(l)?.[1]).filter(Boolean);
    assert.equal(seen.filter((p, i) => p !== seen[i - 1]).length, new Set(seen).size, `${follow}: ${seen}`);
  }
  assert.throws(() => crowned(party, land, { follow: 'nose' }, 1), /No way to follow cards/);
});

test('what one campaign leaves behind takes its place in the next', () => {
  const c = (suit, rank, name) => ({ suit, rank, name, kind: 'hearing' });
  const voss = c('heart', 5, 'the admiral'), widow = c('heart', 10, 'a widow'), tavern = c('spade', 9, 'a tavern'), rock = c('club', 12, 'a rockfall'), friend = c('heart', 2, 'a shipwright'), hook = c('diamond', 8, 'a hook');
  const l = { enemies: [tavern, voss, widow], debts: [hook], troubles: [rock], allies: [friend] }, used = places(l);
  assert.deepEqual(used, { Root: voss, 'Right Hand': tavern, Crown: rock, 'Left Hand': friend });
  assert.equal(places({ ...l, enemies: [voss, widow] })['Right Hand'], widow); // two people: one is the Root and one is in the way
  assert.equal(burdens(l), 5);
  const none = { enemies: [], debts: [], troubles: [], allies: [] };
  const won = settle(l, used, { root: true, right: false, left: true, paid: true, ...none });
  assert.deepEqual(won, { enemies: [tavern, widow], debts: [], troubles: [], allies: [friend] });
  const lost = settle(l, used, { root: false, right: true, left: false, paid: false, ...none, debts: [voss] });
  assert.deepEqual(lost, { enemies: [voss, widow], debts: [hook, voss], troubles: [rock], allies: [] });
});

test('campaigns in a row: the cards carry over, one burden is one burden, and heirs start again', async () => {
  const lands = [await region('brass-coast'), await region('theona')], party = load('parties', 'second-company');
  let returns = 0;
  for (let i = 1; i <= 40; i++) {
    const log = [], run = saga(party, lands, { campaigns: 4, carry: 'one', log }, i), text = log.join('\n');
    assert.ok(run.every(t => t.carried <= 1 && t.waiting === 0));
    assert.ok(run.every(t => Math.abs(t.carried + t.waiting + t.fresh - t.settled - t.open) < 1e-9));
    assert.ok(run[3].xp > run[0].xp);
    for (const m of text.matchAll(/An old enemy is the Root: (.+)\.\n(?:.*\n){0,4}?  Root +\S+ (.+)/g)) { assert.equal(m[1], m[2]); returns++; }
  }
  assert.ok(returns > 5);
  assert.deepEqual(saga(party, lands, { campaigns: 3, carry: 'all' }, 9).map(t => t.grade), saga(party, lands, { campaigns: 3, carry: 'all' }, 9).map(t => t.grade));
  const heirs = saga(party, lands, { campaigns: 4, heirs: true }, 1);
  assert.ok(heirs[3].xp < heirs[0].xp * 1.4);
  const clean = sagas(party, lands, { campaigns: 2, carry: 'none' }, 20);
  assert.equal(clean[1].carried + clean[1].friend, 0);
  assert.throws(() => saga(party, lands, { carry: 'some' }, 1), /--carry takes/);
});

test("a Twist nobody turned in time still turns, and it isn't a clean win or the end of it", async () => {
  const land = await region('brass-coast'), party = load('parties', 'second-company'), cards = ['7H', 'AS', 'AC', '10D', 'JS'];
  for (const last of ['QH', '2S', '3C', '2D']) {
    let late = 0;
    for (let i = 1; i <= 60; i++) {
      const log = [], t = crowned(party, land, { cards: [...cards, last], follow: 'turns', decisions: true, log }, i);
      assert.equal(t.twist + t.late, 1);
      if (!t.late) continue;
      late++;
      assert.ok(log.some(l => /They turn the Twist, too late/.test(l)));
      assert.notEqual(t.grade, 'clean');
      assert.ok(t.legacy.enemies.some(c => c.suit === fixed([...cards, last])[5].suit), last); // it comes back next time
    }
    assert.ok(late > 0, last);
  }
});

test('looking in on a card is not the same as having it', async () => {
  const land = await region('brass-coast'), party = load('parties', 'four-doors');
  let asked = 0;
  for (let i = 1; i <= 150; i++) {
    const log = [], t = crowned(party, land, { follow: 'shuffled', log }, i);
    for (const [place, key] of [['Left Hand', 'lever'], ['Crest', 'crest']]) {
      const scenes = log.filter(l => l.startsWith(`  ${place}, `)).length;
      if (scenes === 1) { asked++; assert.equal(t[key], 0, `seed ${i}, ${place}`); }
      if (!scenes) assert.equal(t[key], 0);
    }
  }
  assert.ok(asked > 3, `${asked}`);
});

test('an institution is built on a Growth timer, tended, and called on once for a Boon', () => {
  const people = muster(load('parties', 'four-doors')).map(p => Object.assign(p, { boons: 1 })), e = found();
  let rounds = 0;
  for (seed(1); !e.houses.length; rounds++) { downtime(e, people, { wish: 'rite' }); assert.ok(rounds < 20); }
  assert.ok(rounds >= 2, 'one action a downtime, 2 at most'); // [6] can't be filled in fewer than three
  assert.equal(e.houses[0].kind, 'rite');
  assert.equal(call(e, 'fight', people), false);
  assert.equal(call(e, 'rite', people), true);
  assert.equal(people.reduce((t, p) => t + p.boons, 0), 3);
  for (const p of people) p.boons = 0;
  assert.equal(call(e, 'rite', people), false); // nobody can pay
  for (const p of people) p.harm = 3; // nobody can lift a hand
  downtime(e, people); assert.ok(e.houses[0].strained && !has(e, 'rite'));
  downtime(e, people); assert.equal(e.houses.length, 0);
});

test('a Crisis comes to a head at six, and losing it twice loses the place', () => {
  const e = found(), h = house('question'); e.houses.push(h);
  for (let i = 0; i < 6; i++) { assert.equal(inCrisis(e), undefined); press(e); }
  assert.equal(inCrisis(e), h);
  assert.equal(resolved(e, h, true), 'holds'); assert.equal(h.crisis, 0);
  assert.equal(resolved(e, h, false), 'is in a bad way'); assert.ok(h.strained);
  assert.equal(resolved(e, h, false), 'is gone'); assert.equal(e.houses.length, 0);
});

test('heirs inherit what was built, and it helps with the burden that came with it', async () => {
  const lands = [await region('brass-coast'), await region('viterra')], party = load('parties', 'second-company');
  const go = o => sagas(party, lands, { campaigns: 7, heirs: true, carry: 'one', ...o }, 120), bare = go({}), built = go({ build: true }), one = go({ build: true, keep: 1 });
  assert.equal(built[0].houses, 0);
  assert.ok(built[6].houses > 2.5 && one.every(t => t.houses <= 1));
  const late = (r, k) => r.slice(3).reduce((t, x) => t + k(x), 0);
  assert.ok(late(built, t => t.won) > late(bare, t => t.won));
  assert.ok(built[6].crowned > 0.6);
  const log = []; saga(party, lands, { campaigns: 5, heirs: true, build: true, log }, 2);
  assert.ok(log.some(l => /opens its doors/.test(l)) && log.some(l => /^They have the /.test(l)) && log.some(l => /calls on the/.test(l)));
  assert.equal(Object.keys(HOUSES).length, 5);
});

test('a Crisis can come to a head even when somebody looks after the place', async () => {
  const lands = [await region('brass-coast')], party = load('parties', 'first-company');
  const crises = o => sagas(party, lands, { campaigns: 7, heirs: true, carry: 'one', build: true, ...o }, 100).slice(3).reduce((t, x) => t + x.crises, 0) / 4;
  assert.ok(crises({}) > 0.3);
  assert.equal(crises({ relief: { hit: 2, partial: 1 }, pressed: false }), 0); // the old rule
});
