import { updateCharacter } from '@core/state.js';
import patrons from '@features/patrons/index.js';
import { obligationCapacity, overflowFatigue } from './rite-rules.js';

const { getTotalObligation, setPatronObligation, getPatronObligation } = patrons;

// Mark Obligation to one Patron and apply the SRD overflow rule: capacity is
// Spirit + Presence against the total across all Patrons, and each segment
// over marks 1 Fatigue. Returns a short note for the card and toast.
export function markObligation(char, characterId, patronId, amount) {
    const capacity = obligationCapacity(char);
    const before = getTotalObligation(characterId);
    setPatronObligation(characterId, patronId, getPatronObligation(characterId, patronId) + amount);
    const after = getTotalObligation(characterId);
    const fatigue = overflowFatigue(before, after, capacity);
    if (fatigue > 0 && char) {
        char.fatigue = Math.min(char.fatigueMax || char.body || 1, (char.fatigue || 0) + fatigue);
        updateCharacter(char.id, { fatigue: char.fatigue });
    }
    return { capacity, after, fatigue,
        note: `Total ${after}/${capacity}${fatigue ? ` · over capacity: +${fatigue} Fatigue; no new Rites or Patron techniques until it is reduced` : ''}` };
}
