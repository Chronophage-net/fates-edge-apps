/**
 * Cantor rules (Player's Guide, Cantor; SRD, Cantor), kept pure for the UI and tests.
 *
 * - Sing: 1 action; the Song resolves at the start of your next turn.
 *   Test Presence + Performance against DV 2-3 (Low 2, Standard 3).
 * - Repeated Refrain: tick each Song the first time you sing it in a scene.
 *   Singing a ticked Song marks 1 Corruption, even on a Miss or a change of
 *   target. The ticks clear at scene end.
 * - Push It: resolve now. Mark 1 Fatigue and 1 Corruption. It still rolls;
 *   rolled 1s still give SB, and pushing grants the GM no extra SB.
 * - Corruption Timer: size = Spirit, minimum 3. Mark a segment for a Push, a Resonant
 *   Rite, or a GM SB spent on your occult activities. When it fills, gain a
 *   boon and a burden from the last Patron whose Rite you performed, then
 *   reset to one mark for every two Tiers above I, leaving at least three empty.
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

/** Whether a Song is ticked: already sung this scene. */
export function isTicked(char, song) {
    return Array.isArray(char?.songsThisScene) && char.songsThisScene.includes(song);
}

/**
 * Note a performance. Returns true when the Song was already sung this scene,
 * which marks 1 Corruption (Repeated Refrain).
 */
export function noteSong(char, song) {
    if (isTicked(char, song)) return true;
    char.songsThisScene = [...(Array.isArray(char.songsThisScene) ? char.songsThisScene : []), song];
    return false;
}

export function corruptionSize(char) {
    return Math.max(3, Number(char?.corruptionMax) || Number(char?.spirit) || 1);
}

/** Tier as a number (I = 1 ... V = 5) from total XP. */
export function tierNumber(totalXp) {
    return ['I', 'II', 'III', 'IV', 'V'].indexOf(getTierFromXp(totalXp).tier) + 1 || 1;
}

/**
 * Marks left after a bloom: one for every two Tiers above I, stopping while at least
 * three segments stay empty. Spirit 3 or less resets to an empty timer.
 */
export function bloomReset(char) {
    return Math.max(0, Math.min(Math.floor((tierNumber(char?.totalXp) - 1) / 2), corruptionSize(char) - 3));
}

/**
 * Mark Corruption one segment at a time. When the timer fills, the bloom
 * happens at once and the timer resets (bloomReset); any marks still to come
 * go on the reset timer. A negative amount clears marks.
 * @returns {{bloomed:boolean, corruption:number, resetTo?:number}}
 */
export function markCorruption(char, amount = 1, patronId = '') {
    const size = corruptionSize(char);
    if (patronId) char.lastSongPatron = patronId;
    let marks = Math.max(0, Math.min(size, Number(char.corruption) || 0));
    if (amount <= 0) {
        char.corruption = Math.max(0, marks + amount);
        return { bloomed: false, corruption: char.corruption };
    }
    const resetTo = bloomReset(char);
    let bloomed = false;
    for (let i = 0; i < amount; i++) {
        if (++marks < size) continue;
        char.bloomCount = (char.bloomCount || 0) + 1;
        marks = resetTo;
        bloomed = true;
    }
    char.corruption = marks;
    return bloomed ? { bloomed, corruption: marks, resetTo } : { bloomed, corruption: marks };
}
