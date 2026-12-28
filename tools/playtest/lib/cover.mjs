// Parallel jobs during a regional crisis. These are table calls, not character powers.
import { roll } from './rules.mjs';

const approaches = {
  guard: ['body', 'melee', 'stands guard over'],
  force: ['body', 'athletics', 'forces a passage for'],
  chase: ['body', 'athletics', 'runs down the scout trailing'],
  watch: ['wits', 'insight', 'spots the ambush against'],
  hold: ['body', 'endurance', 'holds the line for'],
  warn: ['presence', 'sway', 'warns off the thugs threatening'],
  skirmish: ['body', 'melee', 'drives the attackers away from'],
  scout: ['wits', 'stealth', 'scouts ahead of'],
  rig: ['wits', 'craft', 'rigs a barrier to protect'],
  escort: ['body', 'melee', 'escorts'],
};
// Each entry gives a threatened person or object and plausible responses.
const jobs = {
  acasia: ['the procession', 'escort', 'scout'],
  aelaerem: ['the household', 'guard', 'rig'],
  aeler: ['the lamp bearers', 'force', 'scout'],
  ecktoria: ['the masked guest', 'escort', 'warn'],
  kahfagia: ['the signal crew', 'chase', 'watch'],
  linn: ['the landing party', 'hold', 'rig'],
  mistlands: ['the salt carrier', 'guard', 'watch'],
  oshiira: ['the witnesses', 'escort', 'watch'],
  sihai: ['the court papers', 'guard', 'chase'],
  silkstrand: ['the informant', 'warn', 'escort'],
  theona: ['the mourners', 'guard', 'hold', 'warn'],
  thepyrgos: ['the lecturer', 'escort', 'force'],
  ubral: ['the herd', 'guard', 'scout'],
  valewood: ['the guests', 'scout', 'hold'],
  vhasia: ['the messenger', 'guard', 'warn'],
  vilikari: ['the porters', 'hold', 'skirmish'],
  viterra: ['the witness', 'escort', 'warn'],
  ykrul: ['the rearguard', 'skirmish', 'watch'],
  zakov: ['the escape crew', 'skirmish', 'force'],
};

export function parallelJobs(region, people, stats, options, say, bank, adjust, resolve = roll) {
  if (options.cover === false) return Object.assign(() => 0, { use: () => false });
  const [target, ...choices] = jobs[region];
  const used = new Set();
  const records = stats.contributions = [];
  stats.coverAttempts = stats.coverHits = stats.coverMisses = stats.coverSB = 0;
  stats.followUps = stats.alarms = 0;
  const cover = (phase, lead, ...busy) => {
    if (used.has(phase) || bank() < 1) return 0;
    // A noisy breach can bring pursuit at a later crisis. Pay for the
    // response instead of also rolling a second job in this phase.
    const alarm = options.followUp !== false && records.find(r => r.noise && r.phase < phase && !r.later);
    if (alarm) {
      used.add(phase);
      adjust(-1);
      stats.alarms++;
      const reason = alarm.action === 'force' ? 'The broken passage draws the watch' : 'The attackers return with reinforcements';
      alarm.later = { phase, reason, lead: lead.name };
      say(`  ${reason} after ${alarm.helper} made noise. GM spends 1 SB. ${lead.name} Position -1.`);
      return -1;
    }
    const candidates = [];
    for (const p of people) {
      if (p === lead || busy.includes(p) || p.gone || p.harm >= 3) continue;
      for (const action of choices) {
        const [a, skill] = approaches[action];
        const pool = p[a] + (p.skills[skill] || 0) - Number(p.harm > 0);
        if (pool - p.fatigue >= 4) candidates.push({ p, pool, action, score: pool - p.fatigue });
      }
    }
    if (!candidates.length) return 0;
    used.add(phase);
    const { p, pool, action } = candidates.sort((a, b) => b.score - a.score)[0];
    const dv = action === 'skirmish' || action === 'force' ? 4 : 3;
    const { outcome, sb } = resolve(pool, -p.fatigue, dv);
    const shift = outcome === 'hit' ? 1 : outcome === 'miss' ? -1 : 0;
    const noise = Number(dv === 4 && outcome !== 'hit');
    adjust(sb + noise - 1);
    stats.coverAttempts++;
    stats.coverHits += Number(shift > 0);
    stats.coverMisses += Number(shift < 0);
    stats.coverSB += sb + noise;
    records.push({ phase, helper: p.name, lead: lead.name, target, action, dv, outcome, shift, sb, noise });
    say(`  GM spends 1 SB to threaten ${target}. Meanwhile, ${p.name} ${approaches[action][2]} ${target}: ${outcome}. ${lead.name} Position ${shift > 0 ? '+' : ''}${shift}, GM +${sb + noise} SB.`);
    return shift;
  };
  // Spend a specific earlier success, never the job just rolled. Keep
  // provenance on the original helper for the recap and paired reports.
  cover.use = (phase, reason) => {
    if (options.followUp === false) return false;
    const saved = records.find(r => r.phase < phase && r.outcome === 'hit' && !r.later);
    if (!saved) return false;
    saved.later = { phase, reason };
    stats.followUps++;
    say(`    Earlier, ${saved.helper} protected ${target}. ${reason}.`);
    return true;
  };
  return cover;
}
