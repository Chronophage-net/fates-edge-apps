/**
 * Encounter resolution (SRD: Rating an Adversary, Resolving an Adversary,
 * Taking Harm and Fatigue), kept pure so the tracker and the tests share one
 * reading of the rules.
 *
 * Adversaries have no Hit Points. They have Resilience — 3 (TL 1-3), 8 (TL 4-6),
 * 8 per phase (TL 7-9: two phases at TL 7, three at 8-9), or none (a puzzle
 * with a stated Resolution) — plus a Fatigue track and an Armor Step.
 *
 * A hit of Harm H against Armor Step S:
 *   H <= S  absorbed: mark max(1, H-1) Fatigue, no Resilience lost.
 *   H >  S  through:  mark max(1, S-1) Fatigue and lose H-S Resilience;
 *           a hit that costs Resilience clears old Fatigue first.
 * Zero Harm marks nothing. Fatigue past capacity removes 1 Resilience,
 * clears the track and marks the excess.
 * At 0 Resilience the adversary is done, or its next phase begins with a
 * fresh pool and cleared Fatigue (excess does not carry over).
 *
 * Minions (TL 1-3) don't track Fatigue: a hit their armor absorbs does nothing.
 *
 * A player character uses the same conversion, then: remaining Harm clears
 * Fatigue and raises the Harm level; Fatigue is added; Fatigue past Body
 * raises Harm by 1, clears the track and marks the excess. Harm 3 is
 * incapacitated.
 */

export const ARMOR_STEPS = ['none', 'light', 'medium', 'heavy', 'superior', 'mythic'];

/** Armor Step 0-5 from a number or a name ("Heavy", "heavy (step 3)"). */
export function armorStep(value) {
    if (Number.isFinite(Number(value)) && String(value).trim() !== '') return Math.max(0, Math.min(5, Math.trunc(Number(value))));
    const word = String(value || '').trim().toLowerCase();
    // Spanish names as typed into the prompts (Ninguna / Ligera / Media / Pesada / Superior / Mítica).
    const es = ['ninguna', 'ligera', 'media', 'pesada', 'superior', 'mítica'];
    let index = ARMOR_STEPS.findIndex(name => word.startsWith(name));
    if (index < 0) index = es.findIndex(name => word.startsWith(name) || word.startsWith(name.replace('í', 'i')));
    return index < 0 ? 0 : index;
}

/** Key-attribute rating for a TL band, which sets a default Fatigue track. */
export function defaultFatigueTrack(tl) {
    return [2, 2, 2, 3, 3, 4, 4, 5, 5, 6][Math.max(1, Math.min(10, Number(tl) || 2)) - 1];
}

/**
 * Resilience for a creature: the bestiary's own field when it has one,
 * otherwise the SRD default for its TL.
 * @returns {{pool:number, phases:number, puzzle:boolean}}
 */
export function resilienceProfile(tl, resilience) {
    const level = Math.max(1, Math.min(10, Number(tl) || 2));
    const phasesFor = level >= 8 ? 3 : level === 7 ? 2 : 1;
    if (resilience === null) return { pool: 0, phases: 0, puzzle: true };
    if (resilience && typeof resilience === 'object' && Number(resilience.value) > 0) {
        return { pool: Number(resilience.value), phases: resilience.perPhase ? Math.max(2, phasesFor) : 1, puzzle: false };
    }
    if (Number(resilience) > 0) return { pool: Number(resilience), phases: 1, puzzle: false };
    if (level === 10) return { pool: 0, phases: 0, puzzle: true };
    return { pool: level <= 3 ? 3 : 8, phases: phasesFor, puzzle: false };
}

/** Armor conversion for one hit. */
export function convertHit(harm, step) {
    const h = Math.max(0, Math.trunc(Number(harm) || 0));
    const s = Math.max(0, Math.trunc(Number(step) || 0));
    if (h <= 0) return { through: 0, fatigue: 0 };
    return h <= s ? { through: 0, fatigue: Math.max(1, h - 1) } : { through: h - s, fatigue: Math.max(1, s - 1) };
}

/** Fresh tracker fields for an adversary built from a bestiary-style record. */
export function adversaryTrack(source = {}) {
    // Bestiary puzzles carry a Resolution and no Resilience field at all.
    const resilience = source.resilience === undefined && source.resolution ? null : source.resilience;
    const profile = resilienceProfile(source.tl, resilience);
    return {
        armorStep: armorStep(source.armor ?? source.armorStep ?? source.armorType),
        fatigue: 0,
        minion: !profile.puzzle && Number(source.tl) >= 1 && Number(source.tl) <= 3,
        fatigueMax: Math.max(1, Number(source.fatigueMax ?? source.fatigue) || defaultFatigueTrack(source.tl)),
        resilienceMax: profile.pool,
        resilience: profile.pool,
        phases: profile.phases,
        phase: profile.puzzle ? 0 : 1,
        puzzle: profile.puzzle,
        resolution: source.resolution || '',
        dealsHarm: Number(source.harm ?? source.dealsHarm) || 0,
    };
}

function loseResilience(adv, amount, notes) {
    let left = amount;
    adv.resilience = Math.max(0, adv.resilience - left);
    if (adv.resilience > 0) return;
    if (adv.phase < adv.phases) {
        adv.phase += 1;
        adv.resilience = adv.resilienceMax;
        adv.fatigue = 0;
        notes.push(`Phase ${adv.phase - 1} ends — phase ${adv.phase} of ${adv.phases} begins with ${adv.resilienceMax} Resilience.`);
    } else {
        adv.status = 'defeated';
        notes.push('Resilience 0: defeated, in the manner the fiction has set up.');
    }
}

// Fatigue never exceeds capacity. When it would, −1 Resilience, clear the
// track, then mark the excess. A phase change or defeat discards the rest.
function addAdversaryFatigue(adv, amount, notes) {
    if (adv.minion) return;
    adv.fatigue = adv.fatigue || 0;
    for (let i = 0; i < amount; i++) {
        if (adv.fatigue >= adv.fatigueMax) {
            adv.fatigue = 0;
            notes.push('Fatigue overflows: −1 Resilience, the track clears.');
            const phase = adv.phase;
            loseResilience(adv, 1, notes);
            if (adv.status === 'defeated' || adv.phase !== phase) return;
        }
        adv.fatigue += 1;
    }
}

/**
 * Apply one hit of Harm to an adversary (mutates it).
 * @returns {{through:number, fatigue:number, notes:string[]}}
 */
export function hitAdversary(adv, harm, { ignoreArmor = 0 } = {}) {
    const notes = [];
    if (adv.puzzle) return { through: 0, fatigue: 0, notes: [`Harm cannot end this. Resolution: ${adv.resolution || 'stated in its entry.'}`] };
    if (adv.status === 'defeated') return { through: 0, fatigue: 0, notes: ['Already defeated.'] };
    const step = ignoreArmor === true ? 0 : Math.max(0, (adv.armorStep || 0) - (Number(ignoreArmor) || 0));
    const hit = convertHit(harm, step);
    if (hit.through > 0) {
        adv.fatigue = 0;
        const phaseBefore = adv.phase;
        loseResilience(adv, hit.through, notes);
        notes.unshift(`${hit.through} Resilience lost.`);
        // A hit that ends a phase does not spill Fatigue into the next one.
        if (adv.status !== 'defeated' && adv.phase === phaseBefore) addAdversaryFatigue(adv, hit.fatigue, notes);
    } else {
        notes.unshift('Absorbed by armor.');
        addAdversaryFatigue(adv, hit.fatigue, notes);
    }
    return { ...hit, notes };
}

/** Fatigue from a non-damaging source (Charge, a talent, a Boon-loss effect). */
export function fatigueAdversary(adv, amount) {
    const notes = [];
    if (!adv.puzzle && adv.status !== 'defeated') addAdversaryFatigue(adv, Math.max(0, Number(amount) || 0), notes);
    return notes;
}

/** Undo: give back Resilience within the current phase (GM correction). */
export function restoreResilience(adv, amount) {
    if (adv.puzzle) return;
    adv.resilience = Math.min(adv.resilienceMax, adv.resilience + Math.max(0, Number(amount) || 0));
    if (adv.status === 'defeated' && adv.resilience > 0) adv.status = 'active';
}

/** Fresh tracker fields for a player character. */
export function characterTrack({ body = 2, armor = 0 } = {}) {
    return { harmLevel: 0, fatigue: 0, fatigueMax: Math.max(1, Number(body) || 1), armorStep: armorStep(armor) };
}

/**
 * Apply one hit to a player character (mutates it).
 * @returns {{through:number, fatigue:number, notes:string[]}}
 */
export function hitCharacter(pc, harm) {
    const notes = [];
    const hit = convertHit(harm, pc.armorStep || 0);
    if (hit.through > 0) {
        pc.fatigue = 0;
        pc.harmLevel = Math.min(3, (pc.harmLevel || 0) + hit.through);
        notes.push(`Harm +${hit.through} (now Harm ${pc.harmLevel}); old Fatigue clears.`);
    } else {
        notes.push('Absorbed by armor.');
    }
    // Fatigue can never exceed Body. When it would, Harm +1, clear the track,
    // then mark the excess (repeating if the excess passes Body again).
    pc.fatigue = pc.fatigue || 0;
    for (let i = 0; i < hit.fatigue; i++) {
        if (pc.fatigue >= pc.fatigueMax) {
            pc.harmLevel = Math.min(3, (pc.harmLevel || 0) + 1);
            pc.fatigue = 0;
            notes.push(`Fatigue overflows: Harm +1 (now Harm ${pc.harmLevel}), the track clears.`);
        }
        pc.fatigue += 1;
    }
    if (pc.harmLevel >= 3) { pc.status = 'defeated'; notes.push('Harm 3: incapacitated or dying — needs stabilizing.'); }
    return { ...hit, notes };
}

export const HARM_LEVEL_TEXT = ['Unhurt', 'Harm 1: −1 die on actions tied to the injury', 'Harm 2: −1 die on most actions until treated', 'Harm 3: incapacitated or dying'];

/** What the encounter puts on the table, for preparation. */
export function encounterThreat(adversaries = []) {
    const foes = adversaries.filter(a => a && a.type !== 'obstacle');
    const tls = foes.map(a => Number(a.tl)).filter(Number.isFinite);
    let resilience = 0, puzzles = 0;
    for (const a of foes) {
        const p = resilienceProfile(a.tl, a.resilience === undefined && a.resolution ? null : a.resilience);
        if (p.puzzle) puzzles++; else resilience += p.pool * p.phases;
    }
    return { count: foes.length, highestTl: tls.length ? Math.max(...tls) : null, resilience, puzzles,
        harm: Math.max(0, ...foes.map(a => Number(a.harm) || 0)) };
}
