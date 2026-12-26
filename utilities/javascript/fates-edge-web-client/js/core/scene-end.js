/**
 * What the end of a scene does to a character (SRD): Boons drop to 2,
 * once-per-scene talents come back, and a Cantor's last Patron clears.
 *
 * Sheets live on each player's own device, so at a shared table the GM's
 * button also tells the room ('scene-ended', GM side only on the server) and
 * every client applies it to its own sheets.
 */
import { resetTalentCharges } from './talent-effects.js';
import { isConnectedToServer, sendEvent } from './websocket.js';
import { canActAsGM } from './feature-toggles.js';

export const SCENE_END_BOONS = 2;

/** The changes one sheet takes when the scene ends. */
export function sceneEndChanges(char) {
    return {
        boons: Math.max(0, Math.min(SCENE_END_BOONS, Number(char?.boons) || 0)),
        talentUses: resetTalentCharges(char || {}, 'once-scene'),
        refrainPatron: null,
        droneUsed: false,
    };
}

/** Apply it to a list of sheets in place. Returns how many Boons were trimmed. */
export function endSceneFor(characters) {
    let trimmed = 0;
    for (const c of characters || []) {
        const before = Number(c.boons) || 0;
        Object.assign(c, sceneEndChanges(c));
        trimmed += Math.max(0, before - c.boons);
    }
    return trimmed;
}

/** Tell everyone at a shared table. Does nothing in local play or for a player. */
export function announceSceneEnd() {
    if (!isConnectedToServer() || !canActAsGM()) return false;
    return sendEvent({ type: 'scene-ended' });
}
