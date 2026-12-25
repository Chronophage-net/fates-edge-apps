/** The "Fit the fight to the party" controls shared by the builder and the scene page. */

import { escHtml as esc } from '@core/utils.js';
import { adversaryTrack } from './resolution.js';
import { translator } from './labels.js';

const F = translator('fit');

/** The switch for Scaling a Fight to the Party. */
export function fitToggle(id, on) {
    return `<label class="enc-fit-toggle"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span>${esc(F('toggle', 'Fit the fight to the party'))}<small class="enc-muted">${esc(F('toggleHint', 'Fights are written for four players. This adjusts them once, when you run the encounter.'))}</small></span></label>`;
}

/** Tracker-style entries for a preview. */
export const previewFoes = adversaries => (adversaries || []).map(a => ({ ...adversaryTrack(a), name: a.name, tl: a.tl, type: a.type }));
