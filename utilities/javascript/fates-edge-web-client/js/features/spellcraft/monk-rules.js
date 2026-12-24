import { riteDv } from './rite-rules.js';
import { hasTalent } from './path-requirements.js';
import { getTierFromXp } from '../../core/tiers.js';

const ranks = {
    basic: { rite: 'Low', tier: 1, minimum: 1 },
    advanced: { rite: 'Standard', tier: 2, minimum: 1 },
    master: { rite: 'High', tier: 3, minimum: 2 },
};

export function techniqueTerms(char, level, cost = '') {
    const rank = ranks[level];
    const tier = ['I', 'II', 'III', 'IV', 'V'].indexOf(char.tier) + 1 ||
        ['I', 'II', 'III', 'IV', 'V'].indexOf(getTierFromXp(char.totalXp || 0).tier) + 1;
    const printed = Number(cost.match(/(\d+)\s+Obligation/i)?.[1] || 0);
    const amount = Math.max(printed, rank.minimum);
    const other = cost.replace(/(?:and\s+)?\+?\d+\s+Obligation.*$/i, '').replace(/^(Passive|Free)/i, '').trim();
    return {
        eligible: tier >= rank.tier,
        amount,
        dv: riteDv(amount, char.spirit, rank.rite),
        cost: [other, '+' + amount + ' Obligation'].filter(Boolean).join(' and '),
    };
}

// Each purchase of Monastic Resonance opens one distinct Patron.
export function hasResonanceSlot(char, patronId) {
    if (!hasTalent(char, 'disciplined-body')) return false;
    const slots = (char.talents || []).filter(t => hasTalent({ talents: [t] }, 'monastic-resonance')).length ||
        Number(hasTalent(char, 'monastic-resonance'));
    const chosen = char.monkPatrons || [];
    const index = chosen.indexOf(patronId);
    return (index < 0 ? chosen.length : index) < slots;
}
