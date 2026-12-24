/**
 * Cantor rules (Player's Guide, Cantor; SRD, Cantor), kept pure for the UI and tests.
 *
 * - Sing: 1 action; the Song resolves at the start of your next turn.
 *   Test Presence + Performance against DV 2-3 (Low 2, Standard 3).
 * - Repeated Refrain: each repeat of a Song already sung this scene marks
 *   1 Corruption, whatever the target or outcome; a Miss still counts as a
 *   performance. The list clears at scene end.
 * - Push It: resolve now. Mark 1 Fatigue and 1 Corruption. It still rolls;
 *   rolled 1s still give SB, and pushing grants the GM no extra SB.
 * - Corruption Timer: size = Spirit. Mark a segment for a Push, a Resonant
 *   Rite, or a GM SB spent on your occult activities. When it fills, gain a
 *   boon and a burden from the last Patron whose Rite you performed, then
 *   reset the marked segments to max(0, Tier - 1).
 */
import { getTierFromXp } from '../../core/tiers.js';

export function songDv(tier) {
    return /standard|advanced|high/i.test(String(tier || '')) ? 3 : 2;
}

/** Presence + Performance, with the Fugal Self's +1 die after seven blooms. */
export function songPool(char) {
    return {
        presence: Number(char?.presence) || 1,
        performance: (Number(char?.skills?.performance) || 0) + ((char?.bloomCount || 0) >= 7 ? 1 : 0),
    };
}

/**
 * Note a performance. Returns true when the Song was already sung this scene,
 * which marks 1 Corruption (Repeated Refrain).
 */
export function noteSong(char, song) {
    const sung = Array.isArray(char.songsThisScene) ? char.songsThisScene : [];
    if (sung.includes(song)) return true;
    char.songsThisScene = [...sung, song];
    return false;
}

export function corruptionSize(char) {
    return Math.max(1, Number(char?.corruptionMax) || Number(char?.spirit) || 1);
}

/** Tier as a number (I = 1 ... V = 5) from total XP. */
export function tierNumber(totalXp) {
    return ['I', 'II', 'III', 'IV', 'V'].indexOf(getTierFromXp(totalXp).tier) + 1 || 1;
}

/**
 * Mark Corruption. When the timer fills, the bloom happens at once:
 * bloomCount rises and the timer resets to max(0, Tier - 1).
 * @returns {{bloomed:boolean, corruption:number, resetTo?:number}}
 */
export function markCorruption(char, amount = 1, patronId = '') {
    const size = corruptionSize(char);
    if (patronId) char.lastSongPatron = patronId;
    const next = Math.max(0, (Number(char.corruption) || 0) + amount);
    if (amount > 0 && next >= size) {
        const resetTo = Math.min(size - 1, Math.max(0, tierNumber(char.totalXp) - 1));
        char.bloomCount = (char.bloomCount || 0) + 1;
        char.corruption = resetTo;
        return { bloomed: true, corruption: resetTo, resetTo };
    }
    char.corruption = Math.min(next, size);
    return { bloomed: false, corruption: char.corruption };
}
