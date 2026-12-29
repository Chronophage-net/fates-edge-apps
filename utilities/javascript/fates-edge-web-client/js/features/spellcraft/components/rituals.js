/**
 * Rituals (Any Path): perform a ritual by any path the character owns.
 *
 * The rules live in ../ritual-rules.js. This panel names the change and the
 * price, rolls, marks the path's own cost, and keeps the last ten rituals on
 * the character as `rituals`. A witch's Full Ritual is on the Witchcraft tab.
 */

import { getCharacterData, saveCharacter } from '@features/spellcraft/index.js';
import { escHtml, generateId, maxBoonsForXp } from '@core/utils.js';
import { performRoll } from '@core/dice.js';
import { showToast } from '@components/Toast.js';
import { t } from '@core/i18n.js';
import { getState } from '@core/state.js';
import patrons from '@features/patrons/index.js';
import * as rules from '../ritual-rules.js';
import { obligationCapacity } from '../rite-rules.js';
import { markObligation } from '../mark-obligation.js';
import { markCorruption } from '../cantor-rules.js';
import { strainMax, payStrain, unpaidCost } from '../psionics-rules.js';
import { hasTalent } from '../path-requirements.js';

const L = (key, fallback, params = null) => t(`feature.spellcraft.rituals.${key}`, params, fallback);

const pathLabel = path => ({
    'free-caster': L('pathCaster', 'Free Caster'), runekeeper: L('pathRunekeeper', 'Runekeeper'), invoker: L('pathInvoker', 'Invoker'),
    cantor: L('pathCantor', 'Cantor'), summoner: L('pathSummoner', 'Summoner'), psion: L('pathPsion', 'Psion'),
}[path]);
const guide = path => ({
    'free-caster': L('guideCaster', 'Nobody guides you. Something that matters to you is used up, and Backlash applies as usual.'),
    runekeeper: L('guideRunekeeper', 'Your Patron guides you, and the change stays within their domain.'),
    invoker: L('guideInvoker', 'The Patron whose Symbol you show guides you, and the change stays within their domain. Showing it takes 1 off the Obligation (minimum 1).'),
    cantor: L('guideCantor', 'The Patron you’re singing to guides you, and the change stays within their domain.'),
    summoner: L('guideSummoner', 'A spirit you’ve bound guides you. Agree what it asks for as well as the Leash.'),
    psion: L('guidePsion', 'Nobody guides you but yourself. Mental Strain you can’t pay turns into Fatigue or Harm.'),
}[path]);
const attributeLabel = key => ({ body: L('body', 'Body'), wits: L('wits', 'Wits'), spirit: L('spirit', 'Spirit'), presence: L('presence', 'Presence') }[key]);
const skillLabel = key => ({ arcana: L('arcana', 'Arcana'), lore: L('lore', 'Lore'), performance: L('performance', 'Performance'), sway: L('sway', 'Sway'), psionics: L('psionics', 'Psionics') }[key]);
const costLabel = (cost, n) => ({
    obligation: L('costObligation', '{{value0}} Obligation', { value0: n }), corruption: L('costCorruption', '{{value0}} Corruption', { value0: n }),
    leash: L('costLeash', '{{value0}} on the Leash', { value0: n }), strain: L('costStrain', '{{value0}} Mental Strain', { value0: n }),
    component: L('costComponent', 'Something used up'),
}[cost]);
const outcomeLabel = key => ({ clean: L('clean', 'Clean Success'), sb: L('sb', 'Success with SB'), partial: L('partial', 'Partial'), miss: L('miss', 'Miss') }[key]);

// What the form is set to, kept while the panel is redrawn.
let form = { path: '', size: 4 };

function patronName(id) {
    const known = getState().patrons || {};
    return [...(known.cosmic || []), ...(known.terrestrial || [])].find(p => p.id === id)?.name || id;
}
const patronOptions = ids => ids.map(id => `<option value="${escHtml(id)}">${escHtml(patronName(id))}</option>`).join('');

function guideField(char, path) {
    if (path === 'invoker') return `<label>${escHtml(L('symbolShown', 'Symbol shown'))} <select id="rit-patron" class="input">${patronOptions(rules.symbolPatrons(char))}</select></label>`;
    if (path === 'cantor') return `<label>${escHtml(L('singingTo', 'Patron you’re singing to'))} <input id="rit-patron" class="input" type="text" maxlength="80" value="${escHtml(char.lastSongPatron || char.patron || '')}"></label>`;
    if (path === 'summoner') return `<label>${escHtml(L('spiritGuide', 'Bound spirit'))} <select id="rit-spirit" class="input">${(char.boundSpirits || []).map(s => `<option value="${escHtml(s.id)}">${escHtml(`${s.name} (${s.currentLeash || 0}/${s.leashMax})`)}</option>`).join('')}</select></label>`;
    if (path === 'psion') return `<label>${escHtml(L('unpaidAs', 'Strain that doesn’t fit becomes'))} <select id="rit-unpaid" class="input"><option value="fatigue">${escHtml(L('unpaidFatigue', '2 Fatigue each'))}</option><option value="harm">${escHtml(L('unpaidHarm', '1 Harm each'))}</option></select></label>`;
    return '';
}

/** Why this ritual can't start, or ''. */
function blocked(char, path) {
    if (path === 'summoner' && !(char.boundSpirits || []).length) return L('needSpirit', 'Bind a spirit first, on the Summoning tab. It has to guide you.');
    if (rules.RITUAL_PATHS[path].cost === 'obligation' && patrons.getTotalObligation(char.id) > obligationCapacity(char)) {
        return L('overCapacity', 'You’re over your Obligation Capacity. No Patron ritual until the total is back within it.');
    }
    return '';
}

function formView(char, paths) {
    const path = form.path, def = rules.RITUAL_PATHS[path];
    const tierFour = Number(char.totalXp) >= 151;
    if (form.size === 6 && !tierFour) form.size = 5;
    const sizes = { 3: L('size3', 'DV 3: a person or a room (an hour or two)'), 4: L('size4', 'DV 4: a household or a building (an evening)'), 5: L('size5', 'DV 5: a village, or the way the story’s going (a night)'), ...(tierFour ? { 6: L('size6', 'DV 6: something the stories will keep (Tier IV)') } : {}) };
    const best = [...def.attributes].sort((a, b) => (Number(char[b]) || 1) - (Number(char[a]) || 1))[0];
    const stop = blocked(char, path);
    return `
        <div class="card" style="padding:0.8rem;">
            <h3 style="margin-top:0;">${escHtml(L('heading', 'Perform a ritual'))}</h3>
            <p style="font-size:0.75rem;color:var(--text2);">${escHtml(L('intro', 'One lasting change, taking at least an hour. Agree the price before you roll. For an everyday spell, use the spell.'))}</p>
            <div style="display:grid;gap:0.5rem;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));">
                <label>${escHtml(L('path', 'Path'))} <select id="rit-path" class="input">${paths.map(p => `<option value="${p}" ${p === path ? 'selected' : ''}>${escHtml(pathLabel(p))}</option>`).join('')}</select></label>
                <label>${escHtml(L('size', 'Size'))} <select id="rit-size" class="input">${Object.entries(sizes).map(([v, text]) => `<option value="${v}" ${Number(v) === form.size ? 'selected' : ''}>${escHtml(text)}</option>`).join('')}</select></label>
                <label>${escHtml(L('roll', 'Roll'))} <select id="rit-attr" class="input">${def.attributes.map(a => `<option value="${a}" ${a === best ? 'selected' : ''}>${escHtml(L('rollOption', '{{value0}} + {{value1}}, {{value2}} dice', { value0: attributeLabel(a), value1: skillLabel(def.skill), value2: rules.ritualPool(char, path, a).dice }))}</option>`).join('')}</select></label>
                <label>${escHtml(L('position', 'Position'))} <select id="rit-position" class="input"><option value="desperate">${escHtml(L('desperate', 'Desperate'))}</option><option value="controlled" selected>${escHtml(L('controlled', 'Controlled'))}</option><option value="dominant">${escHtml(L('dominant', 'Dominant'))}</option></select></label>
                <label>${escHtml(L('helpers', 'Helpers lowering the DV'))} <input id="rit-helpers" class="input" type="number" min="0" max="2" value="0"></label>
                ${guideField(char, path)}
            </div>
            <label style="display:block;margin-top:0.5rem;">${escHtml(L('change', 'What will be different?'))} <input id="rit-change" class="input" type="text" maxlength="200" style="width:100%;" placeholder="${escHtml(L('changeExample', 'The drowned of the ford go home'))}"></label>
            <label style="display:block;margin-top:0.5rem;">${escHtml(L('price', 'The price, in your own words'))} <input id="rit-price" class="input" type="text" maxlength="200" style="width:100%;" placeholder="${escHtml(L('priceExample', 'My mother’s ring'))}"></label>
            <p style="font-size:0.75rem;margin:0.5rem 0;">${escHtml(guide(path))} <strong id="rit-cost">${escHtml(L('priceIs', 'Price: {{value0}}.', { value0: costLabel(def.cost, rules.ritualMarks(form.size, path)) }))}</strong></p>
            ${stop ? `<p role="alert" style="font-size:0.8rem;color:var(--red);">${escHtml(stop)}</p>` : ''}
            <button type="button" class="btn btn-primary" id="rit-perform" ${stop ? 'disabled' : ''}>${escHtml(L('perform', 'Perform the ritual'))}</button>
        </div>`;
}

function logView(char) {
    const rows = (char.rituals || []).slice(-10).reverse();
    if (!rows.length) return '';
    return `<div class="card" style="padding:0.8rem;margin-top:0.6rem;"><h3 style="margin-top:0;">${escHtml(L('performed', 'Rituals performed'))}</h3><ol reversed style="margin:0;font-size:0.8rem;">${rows.map(r => `
        <li style="margin-bottom:0.5rem;"><strong>${escHtml(r.change)}</strong> — ${escHtml(outcomeLabel(r.outcome) || '')} <span style="color:var(--text3);">(${escHtml(r.roll)})</span>
            ${(r.notes || []).map(n => `<div style="font-size:0.75rem;color:var(--text2);">${escHtml(n)}</div>`).join('')}</li>`).join('')}</ol></div>`;
}

/** Mark the path's cost. Returns { updates, notes }. */
function payPrice(char, path, marks, el) {
    const value = id => el.querySelector(`#${id}`)?.value ?? '';
    const cost = rules.RITUAL_PATHS[path].cost;
    if (cost === 'obligation') {
        const patronId = path === 'invoker' ? value('rit-patron') : (char.boundPatron || char.patron);
        const mark = markObligation(char, char.id, patronId, marks);
        return { updates: { fatigue: char.fatigue }, notes: [mark.note] };
    }
    if (cost === 'corruption') {
        const bloom = markCorruption(char, marks, value('rit-patron').trim());
        return { updates: { corruption: char.corruption, bloomCount: char.bloomCount || 0, lastSongPatron: char.lastSongPatron || '' },
            notes: bloom.bloomed ? [L('bloomed', 'Your Corruption filled. Bloom: a boon and a burden from the Patron you sang to.')] : [] };
    }
    if (cost === 'leash') {
        const id = value('rit-spirit');
        const spirits = (char.boundSpirits || []).map(s => (s.id === id ? { ...s, currentLeash: (s.currentLeash || 0) + marks } : s));
        const freed = spirits.find(s => s.id === id && s.currentLeash >= s.leashMax);
        const kept = spirits.filter(s => s !== freed);
        const last = kept.at(-1);
        return { updates: { boundSpirits: kept, leash: last?.currentLeash || 0, leashMax: last?.leashMax || 0 },
            notes: freed ? [L('freed', '{{value0}}’s Leash is full. It acts once on its nature, then goes, or turns on you.', { value0: freed.name })] : [] };
    }
    if (cost === 'strain') {
        const paid = payStrain(char.mentalStrain, marks, strainMax(char));
        const spill = unpaidCost(paid.unpaid, value('rit-unpaid'));
        return { updates: { mentalStrain: paid.strain, fatigue: (char.fatigue || 0) + spill.fatigue, harm: (char.harm || 0) + spill.harm },
            notes: paid.unpaid ? [spill.harm ? L('spillHarm', 'It didn’t all fit: +{{value0}} Harm.', { value0: spill.harm }) : L('spillFatigue', 'It didn’t all fit: +{{value0}} Fatigue.', { value0: spill.fatigue })] : [] };
    }
    return { updates: {}, notes: [] };
}

function perform(el) {
    const char = getCharacterData();
    const path = form.path;
    if (!char || !rules.ritualPaths(char).includes(path) || blocked(char, path)) return;
    const value = id => (el.querySelector(`#${id}`)?.value ?? '').trim();
    const change = value('rit-change'), price = value('rit-price');
    if (!change) return showToast(L('nameChange', 'Say what will be different first.'), 'warning');
    if (rules.RITUAL_PATHS[path].cost === 'component' && !price) return showToast(L('namePrice', 'Name what’s used up first.'), 'warning');
    const def = rules.RITUAL_PATHS[path];
    const pool = rules.ritualPool(char, path, value('rit-attr'));
    const dv = rules.ritualDv(form.size, value('rit-helpers'));
    const position = value('rit-position') || 'controlled';
    const result = performRoll(pool.rating, pool.skill, dv, position);
    const resolved = rules.resolveRitual(result, dv, path);
    const marks = rules.ritualMarks(form.size, path);
    const notes = [];
    let updates = {};
    if (resolved.paysPrice) {
        notes.push(resolved.flawed ? L('happensFlawed', 'It happens, and it lasts, with a flaw the GM names.') : L('happens', 'It happens, and it lasts.'));
        notes.push(L('paid', 'Paid: {{value0}}.', { value0: def.cost === 'component' ? price : [costLabel(def.cost, marks), price].filter(Boolean).join(' · ') }));
        const paid = payPrice(char, path, marks, el);
        updates = paid.updates;
        notes.push(...paid.notes);
    } else {
        notes.push(L('missed', 'It doesn’t happen, and the price isn’t taken. Something goes wrong: a Condition, a timer, or somebody who noticed.'));
    }
    if (path === 'psion' && dv >= 4) {
        updates.fatigue = (updates.fatigue ?? char.fatigue ?? 0) + 1;
        notes.push(L('psionicStrain', 'DV 4 or more: +1 Fatigue (Psionic Strain).'));
    }
    if (resolved.backlash) notes.push({ miss: L('backlashMiss', 'Backlash: two consequences.'), partial: L('backlashPartial', 'Backlash: one consequence.'), sb: L('backlashFallout', 'Two or more 1s: elemental fallout follows.') }[resolved.outcome]);
    if (hasTalent(char, 'ritual-mastery') && (resolved.backlash || result.storyBeats)) {
        notes.push(resolved.backlash ? L('masteryBacklash', 'Ritual Mastery: lower the Backlash by one step (once per scene).') : L('masterySb', 'Ritual Mastery: ignore 1 SB from this roll (once per scene).'));
    }
    if (result.storyBeats) notes.push(L('gmGains', 'The GM gains {{value0}} SB.', { value0: result.storyBeats }));
    if (resolved.boons) {
        updates.boons = Math.min(maxBoonsForXp(char.totalXp), (char.boons || 0) + resolved.boons);
        notes.push(L('boons', 'Boons gained: {{value0}}.', { value0: resolved.boons }));
    }
    const entry = { id: generateId('ritual_'), path, change, price, dv, outcome: resolved.outcome, notes, date: new Date().toLocaleDateString(),
        roll: L('rollSummary', '{{value0}} + {{value1}}, DV {{value2}}: {{value3}} successes on {{value4}}', { value0: attributeLabel(pool.attribute), value1: skillLabel(def.skill), value2: dv, value3: result.successes, value4: result.dice.join(', ') }) };
    showToast(`${change}: ${outcomeLabel(resolved.outcome)}`, resolved.happens ? 'success' : 'info');
    saveCharacter({ ...updates, rituals: [...(char.rituals || []), entry].slice(-10) });
}

export async function renderRituals(el) {
    const char = getCharacterData();
    const paths = rules.ritualPaths(char);
    if (!paths.length) {
        el.innerHTML = `<p>${escHtml(L('noPath', 'A ritual needs a magic path. Choose one above.'))}</p>`;
        return;
    }
    if (!paths.includes(form.path)) form.path = paths[0];
    const draw = () => { el.innerHTML = formView(char, paths) + logView(char); };
    draw();
    // The wrapper is created fresh for each render, so these listeners go with it.
    el.addEventListener('change', event => {
        if (event.target.id !== 'rit-path' && event.target.id !== 'rit-size') return;
        const keep = ['rit-change', 'rit-price'].map(id => [id, el.querySelector(`#${id}`).value]);
        form = { path: el.querySelector('#rit-path').value, size: Number(el.querySelector('#rit-size').value) };
        const focus = event.target.id;
        draw();
        for (const [id, text] of keep) el.querySelector(`#${id}`).value = text;
        el.querySelector(`#${focus}`)?.focus();
    });
    el.addEventListener('click', event => { if (event.target.closest('#rit-perform')) perform(el); });
}

export default { renderRituals };
