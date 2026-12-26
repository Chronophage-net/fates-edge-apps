import { maxBoonsForXp, getTierFromXp } from '@core/utils.js';
import { spendXp } from '../spellcraft/path-requirements.js';
import { overflowFatigue, obligationCapacity } from '../spellcraft/rite-rules.js';
import { getCraftState, getCraftedItems, getAttunedItems, availableXp, FLAWS, addToCraftingLog, canForage, recordForageAttempt, upkeepCostFor, intensiveUpkeepCostFor, itemRequiresUpkeep } from './state.js';

// Wonder tiers: XP cost. Cantrip-Infused is the Artificer's Codex's addition —
// magic with no mechanical edge, so no XP, but still borrowed (1 Obligation).
export const TIERS = { cantrip: 0, minor: 2, major: 4, prestige: 6, epic: 8 };
export const OBLIGATION = { cantrip: 1, minor: 1, major: 2, prestige: 3, epic: 4 };
// The usual Project Timer for each tier (the GM may choose another legal size).
export const TIER_TIMER = { cantrip: 4, minor: 6, major: 6, prestige: 8, epic: 10 };
export const KINDS = { provision: 'Provision', work: 'Work', wonder: 'Wonder', enchantment: 'Enchantment', repair: 'Flaw repair' };
// An enchantment is a Wonder laid into an item you already own: Wonder costs,
// but a shorter project because the item exists.
const MAGICAL = new Set(['wonder', 'enchantment']);
export function timersFor(kind, tier) {
    if (kind === 'wonder') return tier === 'cantrip' ? [4] : [6, 8, 10];
    if (kind === 'enchantment') return [4, 6];
    return [4, 6];
}
// DV is set by ambition: 2–5, and 6–8 only for a Tier IV+ maker at the
// ceiling of the craft (SRD).
export function maxDvFor(char) {
    return ['IV', 'V'].includes(getTierFromXp(char?.totalXp).tier) ? 8 : 5;
}
export const projectsFor = char => (getCraftState(char).projects ||= []);
const integer = (value, min, max, fallback) => Number.isInteger(Number(value)) && Number(value) >= min && Number(value) <= max ? Number(value) : fallback;
const text = (value, max) => String(value || '').trim().slice(0, max);

export function createProject(char, input, id) {
    if (typeof id !== 'string' || !id.trim()) throw new Error('A project needs a unique identifier.');
    if (!Object.hasOwn(KINDS, input.kind)) throw new Error('Choose a project kind.');
    const name = text(input.name, 100);
    if (!name) throw new Error('Give the project a name.');
    if (projectsFor(char).some(p => p.id === id)) throw new Error('That project already exists.');
    const kind = input.kind;
    const tier = Object.hasOwn(TIERS, input.tier) && !(kind === 'enchantment' && input.tier === 'cantrip') ? input.tier : 'minor';
    const timers = timersFor(kind, tier);
    const fallbackTimer = kind === 'wonder' ? TIER_TIMER[tier] : timers[0];
    const target = kind === 'repair' ? getCraftedItems(char).find(i => i.id === input.targetId) : null;
    if (kind === 'repair' && (!target || !target.flaws?.some(f => f.id === input.flawId))) throw new Error('Choose an existing item and Flaw to repair.');
    if (kind === 'repair' && projectsFor(char).some(p => p.status !== 'complete' && p.targetId === target.id && p.flawId === input.flawId)) throw new Error('A repair for that Flaw is already on the bench.');
    const project = { id, name, kind, tier, effect: text(input.effect, 2000), materials: text(input.materials, 1000),
        timer: kind === 'provision' ? 0 : kind === 'repair' ? 4 : timers.includes(Number(input.timer)) ? Number(input.timer) : fallbackTimer,
        dv: kind === 'repair' ? 4 : integer(input.dv, 2, maxDvFor(char), 3), progress: 0, flaws: [], status: 'active',
        cost: MAGICAL.has(kind) ? TIERS[tier] : 0, obligation: MAGICAL.has(kind) ? OBLIGATION[tier] : 0,
        skill: MAGICAL.has(kind) || MAGICAL.has(target?.kind) ? 'arcana' : 'craft',
        enchants: kind === 'enchantment' ? text(input.enchants, 100) || undefined : undefined,
        targetId: target?.id, flawId: target ? input.flawId : undefined, createdAt: Date.now() };
    projectsFor(char).unshift(project);
    return project;
}

function finishProgress(project, segments) {
    project.progress = Math.min(project.timer, project.progress + segments);
    if (project.kind === 'provision' || project.progress >= project.timer) project.status = 'ready';
}

// Every call represents one declared action/scene, not a unit of elapsed real time.
export function resolveProjectRoll(char, project, result, approach = {}) {
    if (project.status !== 'active' || project.pendingPartial) throw new Error('Resolve the current result before rolling again.');
    if (!Number.isInteger(result.successes) || result.successes < 0 || !Number.isInteger(result.storyBeats) || result.storyBeats < 0) throw new Error('Enter non-negative whole-number results.');
    const outcome = result.successes >= project.dv ? 'success' : result.successes > 0 ? 'partial' : 'miss';
    const boons = outcome === 'partial' ? 1 : outcome === 'miss' ? 2 : 0;
    char.boons = Math.min(maxBoonsForXp(char.totalXp), (char.boons || 0) + boons);
    project.lastRoll = { ...result, ...approach, outcome, boons, timestamp: Date.now() };
    if (outcome === 'success') finishProgress(project, 2);
    if (outcome === 'partial') project.pendingPartial = true;
    addToCraftingLog(char, { name: `${project.name}: ${outcome}; ${result.successes} successes, ${result.storyBeats} SB to bank`, quality: outcome, icon: '🔨' });
    return outcome;
}

export function choosePartial(char, project, choice, flawId) {
    if (!project.pendingPartial || project.status !== 'active') throw new Error('There is no partial result awaiting a choice.');
    if (!['clean', 'flaw'].includes(choice)) throw new Error('Choose careful progress or a named Flaw.');
    if (choice === 'flaw') {
        const flaw = FLAWS.find(f => f.id === flawId && !project.flaws.some(existing => existing.id === f.id));
        if (!flaw) throw new Error('Choose a Flaw the piece does not already have.');
        project.flaws.push({ ...flaw });
        finishProgress(project, 2);
    } else if (project.kind !== 'provision') finishProgress(project, 1);
    project.pendingPartial = false;
    addToCraftingLog(char, { name: `${project.name}: ${choice === 'flaw' ? 'accepted a Flaw' : project.kind === 'provision' ? 'retry in a later scene' : '1 clean segment'}`, quality: 'partial', icon: '🔨' });
}

/**
 * Finish a project: pay its XP and mark its Obligation. `owed` is what the
 * character owes in all before this; each segment over capacity marks 1
 * Fatigue, as with a Rite. Returns the Fatigue marked.
 */
export function completeProject(char, project, owed = char.obligation || 0) {
    if (project.status !== 'ready') throw new Error('This project is not ready to finish.');
    if (availableXp(char) < project.cost) throw new Error(`Keep the finished work on the bench until you have ${project.cost} XP.`);
    if (project.kind === 'repair') {
        const target = getCraftedItems(char).find(i => i.id === project.targetId);
        if (!target) throw new Error('The item being repaired is no longer in your collection.');
        target.flaws = (target.flaws || []).filter(f => f.id !== project.flawId);
        target.flaws.push(...project.flaws.filter(f => !target.flaws.some(existing => existing.id === f.id)));
        target.quality = target.flaws.length ? 'flawed' : 'standard';
    } else {
        // An enchantment yields a Wonder: the item it was laid into, now magical.
        const kind = project.kind === 'enchantment' ? 'wonder' : project.kind;
        getCraftedItems(char).push({ id: `item-${project.id}`, projectId: project.id, name: project.name, effect: project.effect, kind,
            enchants: project.enchants,
            category: kind === 'wonder' ? 'magic_item' : kind === 'provision' ? 'consumable' : 'mundane',
            cost: project.cost, tier: project.tier, flaws: project.flaws.map(f => ({ ...f })), quality: project.flaws.length ? 'flawed' : 'standard',
            uses: project.kind === 'provision' ? 1 : null, createdAt: Date.now() });
    }
    spendXp(char, project.cost);
    char.obligation = (char.obligation || 0) + project.obligation;
    const fatigue = overflowFatigue(owed, owed + project.obligation, obligationCapacity(char));
    if (fatigue) char.fatigue = Math.min(char.fatigueMax || char.body || 1, (char.fatigue || 0) + fatigue);
    project.status = 'complete'; project.completedAt = Date.now();
    addToCraftingLog(char, { name: `${project.name}: finished (${project.cost} XP, ${project.obligation} Obligation)`, quality: 'standard', icon: '✓' });
    return fatigue;
}

/**
 * Clear 1 Obligation owed for a Wonder (Player's Guide, Downtime): an act of
 * service for whoever answered, or 1 XP. Neither needs a roll.
 */
export function clearWonderObligation(char, mode) {
    if (!((char.obligation || 0) > 0)) throw new Error('No Obligation is owed for your Wonders.');
    if (mode === 'xp') {
        if (availableXp(char) < 1) throw new Error('Not enough XP. Clearing Obligation this way costs 1 XP.');
        spendXp(char, 1);
    }
    char.obligation -= 1;
    addToCraftingLog(char, { name: `Cleared 1 Obligation (${mode === 'xp' ? '1 XP' : 'act of service'})`, quality: 'standard', icon: '⛓️' });
}

export function resolveGathering(char, project, result, dv) {
    if (!canForage(char)) throw new Error('You have already gathered this downtime.');
    if (project.status !== 'active' || project.gathered) throw new Error('Choose an active project without gathered materials.');
    if (![2, 3, 4, 5].includes(dv)) throw new Error('Choose a gathering difficulty.');
    recordForageAttempt(char);
    project.gathered = result.successes >= dv;
    const outcome = project.gathered ? 'success' : result.successes > 0 ? 'partial' : 'miss';
    char.boons = Math.min(maxBoonsForXp(char.totalXp), (char.boons || 0) + (outcome === 'partial' ? 1 : outcome === 'miss' ? 2 : 0));
    project.lastGathering = { ...result, outcome };
    addToCraftingLog(char, { name: `Gather for ${project.name}: ${outcome}; ${result.storyBeats} SB to bank`, quality: outcome, icon: '🌿' });
    return project.gathered;
}

export function toggleOwnedAttunement(char, itemId) {
    const item = getCraftedItems(char).find(i => i.id === itemId && i.kind === 'wonder');
    if (!item) throw new Error('Only a finished Wonder can be attuned here.');
    if (item.tier === 'cantrip') throw new Error('A Cantrip-Infused item needs no attunement or upkeep.');
    const attuned = getAttunedItems(char);
    const index = attuned.findIndex(i => i.id === itemId);
    if (index >= 0) {
        // Keep condition and paid upkeep on release; reattuning is not a free repair.
        item.attunementState = { ...attuned[index] };
        attuned.splice(index, 1);
    } else {
        if (attuned.length >= 3) throw new Error('Release one of your three attuned items first.');
        attuned.push({ id: item.id, name: item.name, cost: item.cost, tier: item.tier, category: 'magic_item', condition: 'maintained', paidUpkeepThisDowntime: false, ...item.attunementState });
    }
}

export function payItemUpkeep(char, itemId, mode) {
    const item = getAttunedItems(char).find(i => String(i.id) === String(itemId));
    if (!item) throw new Error('Item not found.');
    if (!itemRequiresUpkeep(item) || item.paidUpkeepThisDowntime) throw new Error('No upkeep is due for this item.');
    if (item.condition === 'compromised') throw new Error('A Compromised item is inert until repaired. Repair it first, then pay its upkeep.');
    const cost = mode === 'efficient' ? upkeepCostFor(item) : intensiveUpkeepCostFor(item);
    if (availableXp(char) < cost) throw new Error(`Not enough XP. Upkeep needs ${cost} XP.`);
    spendXp(char, cost);
    item.condition = 'maintained'; item.paidUpkeepThisDowntime = true;
    return cost;
}

// Repairing Compromised gear (SRD Equipment Condition): a scene of work at
// Craft DV 3 brings it back to Neglected; a full day at DV 4 restores it.
// Either way its upkeep is still owed this downtime. A smith's work is a
// fictional alternative recorded without a roll.
export const REPAIRS = {
    scene: { dv: 3, label: 'A scene of work', result: 'neglected' },
    day: { dv: 4, label: 'A full day of work', result: 'maintained' },
    smith: { dv: 0, label: "A smith's repair", result: 'neglected' },
};
export function repairItem(char, itemId, mode, result) {
    const item = getAttunedItems(char).find(i => String(i.id) === String(itemId));
    if (!item) throw new Error('Item not found.');
    if (item.condition !== 'compromised') throw new Error('Only a Compromised item needs repair; pay upkeep to restore a Neglected one.');
    const repair = REPAIRS[mode];
    if (!repair) throw new Error('Choose how the item is repaired.');
    let outcome = 'success';
    if (repair.dv) {
        if (!Number.isInteger(result?.successes) || result.successes < 0) throw new Error('Enter non-negative whole-number results.');
        outcome = result.successes >= repair.dv ? 'success' : result.successes > 0 ? 'partial' : 'miss';
    }
    const boons = outcome === 'partial' ? 1 : outcome === 'miss' ? 2 : 0;
    char.boons = Math.min(maxBoonsForXp(char.totalXp), (char.boons || 0) + boons);
    // A partial still mends it, at a cost the GM names at the table.
    if (outcome !== 'miss') { item.condition = repair.result; item.paidUpkeepThisDowntime = false; }
    addToCraftingLog(char, { name: `Repair ${item.name}: ${repair.label.toLowerCase()} — ${outcome}${outcome === 'miss' ? ', still Compromised' : `, now ${item.condition}`}`, quality: outcome, icon: '🔧' });
    return outcome;
}
