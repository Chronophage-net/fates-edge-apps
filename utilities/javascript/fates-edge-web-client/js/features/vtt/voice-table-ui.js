/**
 * The voice table: everyone in voice, seated around a round table. Where you
 * sit decides where you hear each other (see voice.js positional playback).
 * The GM drags people to seats (snapping to twelve places) or spaces them
 * evenly; the layout is shared with the table. Players see it read-only.
 */
import { t as i18nText } from '@core/i18n.js';
import { escHtml } from '@core/utils.js';
import { getSocketId } from '@core/websocket.js';
import { getTableSeats, onTableChange, setTableLayout, setSpatialAudio, isSpatialAudio, isVoiceInitialized, onVoiceClientsChanged } from './voice.js';
import { defaultSeats, snapAngle, angleFromPoint } from './voice-table.js';

const L = (key, fallback, params = null) => i18nText(`feature.vtt.voiceTable.${key}`, params, fallback);
const RING = 40; // seat ring radius, % of the table box

let el = null;
let gm = false;
let clientInfo = new Map(); // id -> { name, speaking }
let unsubs = [];
let drag = null; // { id, angle }

const initials = name => String(name || '?').trim().split(/\s+/).map(p => p[0]).join('').slice(0, 2).toUpperCase();

function seatStyle(angle) {
    const r = (angle * Math.PI) / 180;
    return `left:${50 + Math.cos(r) * RING}%;top:${50 - Math.sin(r) * RING}%`;
}

function draw() {
    if (!el) return;
    if (!isVoiceInitialized()) {
        el.innerHTML = `<p class="text-muted text-sm vt-off">${escHtml(L('turnVoiceOn', 'Turn voice on to take a seat at the table.'))}</p>`;
        return;
    }
    const me = getSocketId();
    const seats = getTableSeats();
    if (drag) seats[drag.id] = drag.angle;
    const name = id => (id === me ? (localStorage.getItem('fates-edge-client-name') || L('you', 'You')) : clientInfo.get(id)?.name || L('player', 'Player'));
    el.innerHTML = `
        <div class="vt-wrap">
            <div class="vt-table${gm ? ' is-gm' : ''}" role="group" aria-label="${escHtml(L('tableLabel', 'Voice table'))}">
                <div class="vt-surface" aria-hidden="true"><span>${escHtml(gm ? L('dragHint', 'Drag people to their seats') : L('seatedByGm', 'Seated by the GM'))}</span></div>
                ${Object.entries(seats).map(([id, angle]) => `
                    <${gm ? 'button type="button"' : 'div'} class="vt-seat${id === me ? ' is-me' : ''}${clientInfo.get(id)?.speaking ? ' is-speaking' : ''}${drag?.id === id ? ' is-dragging' : ''}"
                        data-seat="${escHtml(id)}" style="${seatStyle(angle)}"
                        aria-label="${escHtml(`${name(id)}${id === me ? ` (${L('you', 'You')})` : ''}`)}"
                        title="${escHtml(gm ? L('seatTitleGm', '{{value0}} — drag, or use ← → to move', { value0: name(id) }) : name(id))}">
                        <span class="vt-avatar">${escHtml(initials(name(id)))}</span>
                        <span class="vt-name">${escHtml(name(id))}</span>
                    </${gm ? 'button' : 'div'}>`).join('')}
            </div>
            <div class="vt-controls">
                <label class="inline-check" title="${escHtml(L('spatialTitle', 'Hear each voice from where its owner sits. Best with headphones.'))}">
                    <input type="checkbox" id="vt-spatial" ${isSpatialAudio() ? 'checked' : ''}> ${escHtml(L('spatial', '🎧 Positional audio'))}
                </label>
                ${gm ? `<button class="btn btn-xs btn-ghost" id="vt-even">${escHtml(L('spaceEvenly', 'Space evenly'))}</button>` : ''}
            </div>
        </div>`;
    bind();
}

function move(id, angle, { commit }) {
    const seats = getTableSeats();
    seats[id] = snapAngle(angle);
    if (commit) setTableLayout(seats);
}

function bind() {
    el.querySelector('#vt-spatial')?.addEventListener('change', e => setSpatialAudio(e.target.checked));
    if (!gm) return;
    el.querySelector('#vt-even')?.addEventListener('click', () => setTableLayout(defaultSeats(Object.keys(getTableSeats()))));
    const table = el.querySelector('.vt-table');
    el.querySelectorAll('.vt-seat').forEach(seat => {
        const id = seat.dataset.seat;
        seat.addEventListener('pointerdown', e => {
            e.preventDefault();
            seat.setPointerCapture?.(e.pointerId);
            drag = { id, angle: getTableSeats()[id] };
        });
        seat.addEventListener('pointermove', e => {
            if (!drag || drag.id !== id) return;
            const box = table.getBoundingClientRect();
            drag.angle = snapAngle(angleFromPoint(box.left + box.width / 2, box.top + box.height / 2, e.clientX, e.clientY));
            seat.setAttribute('style', seatStyle(drag.angle));
        });
        const finish = () => {
            if (!drag || drag.id !== id) return;
            const angle = drag.angle;
            drag = null;
            move(id, angle, { commit: true });
        };
        seat.addEventListener('pointerup', finish);
        seat.addEventListener('pointercancel', () => { drag = null; draw(); });
        // Keyboard: arrows move a seat one place around the table.
        seat.addEventListener('keydown', e => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            move(id, getTableSeats()[id] + (e.key === 'ArrowLeft' ? 30 : -30), { commit: true });
            requestAnimationFrame(() => el?.querySelector(`[data-seat="${CSS.escape(id)}"]`)?.focus());
        });
    });
}

export function renderVoiceTable(target, { isGM = false } = {}) {
    destroyVoiceTable();
    el = target;
    gm = isGM;
    if (!el) return;
    unsubs.push(onTableChange(() => { if (!drag) draw(); }));
    unsubs.push(onVoiceClientsChanged(list => {
        clientInfo = new Map(list.map(c => [c.id, { name: c.name, speaking: c.speaking }]));
        if (!drag) draw();
    }));
    draw();
}

/** Redraw after voice starts or stops. */
export function refreshVoiceTable() { if (!drag) draw(); }

export function destroyVoiceTable() {
    unsubs.forEach(u => u());
    unsubs = [];
    el = null;
    drag = null;
}

export default { renderVoiceTable, refreshVoiceTable, destroyVoiceTable };
