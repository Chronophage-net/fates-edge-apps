import { t as i18nText } from '@core/i18n.js';
import { getInstalledPacks } from '@core/pack-manager.js';

const FIELD_TYPES = new Set(['text', 'number', 'textarea', 'select', 'checkbox']);
const KEY_RE = /^[a-z][a-zA-Z0-9_-]{0,39}$/;
const clampInteger = (value, min, max, fallback) => {
    const number = Number(value);
    return Number.isSafeInteger(number) ? Math.max(min, Math.min(max, number)) : fallback;
};

const D20_LAYOUT = {
    id: 'd20',
    name: 'D20',
    description: 'A general-purpose d20 character sheet. These fields are stored separately from Fate’s Edge attributes and skills.',
    kind: 'custom',
    sections: [
        {
            id: 'role',
            title: 'Character details',
            fields: [
                { key: 'class', label: 'Class', type: 'text', value: '' },
                { key: 'level', label: 'Level', type: 'number', min: 1, max: 30, value: 1 },
                { key: 'ancestry', label: 'Ancestry', type: 'text', value: '' },
                { key: 'background', label: 'Background', type: 'text', value: '' },
                { key: 'alignment', label: 'Alignment', type: 'text', value: '' }
            ]
        },
        {
            id: 'abilities',
            title: 'Ability scores',
            fields: ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma']
                .map(key => ({ key, label: key[0].toUpperCase() + key.slice(1), type: 'number', min: 1, max: 30, value: 10 }))
        },
        {
            id: 'combat',
            title: 'Combat and resources',
            fields: [
                { key: 'armorClass', label: 'Armor Class', type: 'number', min: 0, max: 100, value: 10 },
                { key: 'hitPoints', label: 'Hit Points', type: 'number', min: 0, max: 10000, value: 1 },
                { key: 'speed', label: 'Speed', type: 'number', min: 0, max: 10000, value: 30 },
                { key: 'proficiencyBonus', label: 'Proficiency Bonus', type: 'number', min: 0, max: 100, value: 2 },
                { key: 'experience', label: 'Experience', type: 'number', min: 0, max: 10000000, value: 0 }
            ]
        },
        {
            id: 'notes',
            title: 'Notes',
            fields: [
                { key: 'proficiencies', label: 'Skills and proficiencies', type: 'textarea', value: '' },
                { key: 'features', label: 'Features and equipment', type: 'textarea', value: '' }
            ]
        }
    ]
};

const BUILTIN_LAYOUTS = [
    { id: 'fates-edge', name: "Fate's Edge", kind: 'fates-edge' },
    normalizeLayout(D20_LAYOUT, 'builtin')
];
function normalizeLayout(raw, packId) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !KEY_RE.test(raw.id || '') ||
        typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 60 ||
        !Array.isArray(raw.sections) || !raw.sections.length || raw.sections.length > 12) return null;

    const seenFields = new Set();
    const sections = [];
    for (const section of raw.sections) {
        if (!section || typeof section !== 'object' || !KEY_RE.test(section.id || '') ||
            typeof section.title !== 'string' || !section.title.trim() || section.title.length > 80 ||
            !Array.isArray(section.fields) || !section.fields.length || section.fields.length > 40) return null;
        const fields = [];
        for (const source of section.fields) {
            if (!source || typeof source !== 'object' || !KEY_RE.test(source.key || '') || seenFields.has(source.key) ||
                typeof source.label !== 'string' || !source.label.trim() || source.label.length > 80 || !FIELD_TYPES.has(source.type)) return null;
            seenFields.add(source.key);
            const field = { key: source.key, label: source.label.trim(), type: source.type };
            if (source.help && typeof source.help === 'string') field.help = source.help.slice(0, 200);
            if (source.required === true) field.required = true;
            if (source.type === 'number') {
                const min = clampInteger(source.min ?? 0, -10000000, 10000000, 0);
                const max = clampInteger(source.max ?? 10000000, min, 10000000, min);
                field.min = min;
                field.max = max;
                field.value = clampInteger(source.value ?? min, min, max, min);
            } else if (source.type === 'select') {
                if (!Array.isArray(source.options) || !source.options.length || source.options.length > 50) return null;
                field.options = source.options
                    .filter(option => ['string', 'number'].includes(typeof option))
                    .map(option => String(option).slice(0, 80));
                if (!field.options.length) return null;
                field.value = field.options.includes(String(source.value)) ? String(source.value) : field.options[0];
            } else if (source.type === 'checkbox') {
                field.value = source.value === true;
            } else {
                field.value = typeof source.value === 'string' ? source.value.slice(0, 2000) : '';
                if (source.placeholder && typeof source.placeholder === 'string') field.placeholder = source.placeholder.slice(0, 100);
                if (source.type === 'textarea') field.rows = clampInteger(source.rows ?? 3, 2, 12, 3);
            }
            fields.push(field);
        }
        sections.push({ id: section.id, title: section.title.trim(), fields });
    }

    return {
        id: packId === 'builtin' ? raw.id : `${packId}:${raw.id}`,
        sourceId: raw.id,
        packId,
        name: raw.name.trim(),
        description: typeof raw.description === 'string' ? raw.description.slice(0, 300) : '',
        kind: 'custom',
        sections
    };
}

export function getCharacterSheetLayouts() {
    const layouts = [...BUILTIN_LAYOUTS];
    for (const pack of getInstalledPacks() || []) {
        const entries = pack?.data?.characterSheetLayouts;
        if (!Array.isArray(entries)) continue;
        for (const entry of entries) {
            const definitions = Array.isArray(entry) ? entry : Array.isArray(entry?.layouts) ? entry.layouts : [entry];
            for (const definition of definitions) {
                const layout = normalizeLayout(definition, String(pack.id || 'pack'));
                if (layout) layouts.push(layout);
            }
        }
    }
    const seen = new Set();
    return layouts.filter(layout => {
        if (seen.has(layout.id)) return false;
        seen.add(layout.id);
        return true;
    });
}

function fieldInput(field, layout, values) {
    const wrapper = document.createElement('div');
    wrapper.className = `ce-sheet-field${field.type === 'textarea' ? ' is-wide' : ''}`;
    const id = `ce-sheet-${layout.id.replace(/[^a-z0-9_-]/gi, '-')}-${field.key}`;
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = `${field.label}${field.required ? ' *' : ''}`;
    let control;
    if (field.type === 'select') {
        control = document.createElement('select');
        for (const value of field.options) {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = value;
            control.append(option);
        }
    } else if (field.type === 'textarea') {
        control = document.createElement('textarea');
        control.rows = field.rows;
        control.maxLength = 2000;
    } else if (field.type === 'checkbox') {
        control = document.createElement('input');
        control.type = 'checkbox';
        label.htmlFor = id;
        wrapper.classList.add('is-checkbox');
    } else {
        control = document.createElement('input');
        control.type = field.type;
        if (field.type === 'number') {
            control.min = String(field.min);
            control.max = String(field.max);
            control.step = '1';
        } else {
            control.maxLength = 2000;
            if (field.placeholder) control.placeholder = field.placeholder;
        }
    }
    control.id = id;
    control.dataset.sheetField = field.key;
    const value = values[field.key] ?? field.value;
    if (field.type === 'checkbox') control.checked = Boolean(value);
    else control.value = String(value ?? '');
    wrapper.append(label, control);
    if (field.help) {
        const hint = document.createElement('small');
        hint.textContent = field.help;
        wrapper.append(hint);
    }
    return wrapper;
}

export function mountCharacterSheetLayouts(content, character) {
    const layouts = getCharacterSheetLayouts();
    const fatesEdgeLayout = content.querySelector('.ce-fates-edge-layout');
    if (!fatesEdgeLayout) return null;

    const modePicker = document.createElement('div');
    modePicker.className = 'field ce-sheet-mode-picker';
    const modeLabel = document.createElement('label');
    modeLabel.htmlFor = 'ce-sheet-mode';
    modeLabel.textContent = i18nText('feature.characters.sheetLayouts.sheetMode', null, 'Sheet mode');
    const select = document.createElement('select');
    select.id = 'ce-sheet-mode';
    for (const layout of layouts) {
        const option = document.createElement('option');
        option.value = layout.id;
        option.textContent = layout.name;
        select.append(option);
    }
    modePicker.append(modeLabel, select);

    const shared = document.createElement('div');
    shared.className = 'ce-sheet-common';
    const custom = document.createElement('div');
    custom.className = 'ce-custom-sheet-layout';
    const actions = fatesEdgeLayout.querySelector('.ce-sheet-actions');
    const avatar = fatesEdgeLayout.querySelector('.ce-common-avatar');
    const name = fatesEdgeLayout.querySelector('.ce-common-name');
    if (avatar) shared.append(avatar);
    if (name) shared.append(name);
    fatesEdgeLayout.before(modePicker, shared, custom);
    if (actions) content.append(actions);

    const initialMode = layouts.some(layout => layout.id === character.sheetMode) ? character.sheetMode : 'fates-edge';
    select.value = initialMode;
    const drafts = Object.fromEntries(Object.entries(character.sheetData || {}).map(([id, values]) => [id, { ...values }]));

    const captureDraft = layout => {
        if (!layout || layout.kind === 'fates-edge') return;
        const values = { ...(drafts[layout.id] || {}) };
        for (const control of custom.querySelectorAll('[data-sheet-field]')) {
            const field = layout.sections.flatMap(section => section.fields).find(item => item.key === control.dataset.sheetField);
            if (!field) continue;
            values[field.key] = field.type === 'checkbox' ? control.checked : control.value;
        }
        drafts[layout.id] = values;
    };

    const renderLayout = modeId => {
        const layout = layouts.find(item => item.id === modeId) || layouts[0];
        fatesEdgeLayout.hidden = layout.kind !== 'fates-edge';
        fatesEdgeLayout.style.display = layout.kind === 'fates-edge' ? 'flex' : 'none';
        custom.hidden = layout.kind === 'fates-edge';
        custom.replaceChildren();
        if (layout.kind === 'fates-edge') return;
        if (layout.description) {
            const description = document.createElement('p');
            description.className = 'ce-sheet-description';
            description.textContent = layout.description;
            custom.append(description);
        }
        for (const section of layout.sections) {
            const panel = document.createElement('section');
            panel.className = 'ce-sheet-section';
            const title = document.createElement('h3');
            title.textContent = section.title;
            panel.append(title);
            const fields = document.createElement('div');
            fields.className = 'ce-sheet-fields';
            for (const field of section.fields) fields.append(fieldInput(field, layout, drafts[layout.id] || {}));
            panel.append(fields);
            custom.append(panel);
        }
    };

    select.addEventListener('change', () => {
        captureDraft(layouts.find(layout => layout.id === select.dataset.currentMode));
        select.dataset.currentMode = select.value;
        renderLayout(select.value);
    });
    select.dataset.currentMode = initialMode;
    renderLayout(initialMode);

    return {
        getDraft() {
            const layout = layouts.find(item => item.id === select.value) || layouts[0];
            captureDraft(layout);
            const values = { ...(drafts[layout.id] || {}) };
            if (layout.kind !== 'fates-edge') {
                for (const field of layout.sections.flatMap(section => section.fields)) {
                    const value = values[field.key];
                    if (field.required && (value === undefined || value === null || String(value).trim() === '')) {
                        return { error: `${field.label} is required.` };
                    }
                    if (field.type === 'number' && value !== undefined && value !== '' &&
                        (!Number.isSafeInteger(Number(value)) || Number(value) < field.min || Number(value) > field.max)) {
                        return { error: `${field.label} must be a whole number from ${field.min} to ${field.max}.` };
                    }
                    if (field.type === 'select' && value !== undefined && !field.options.includes(String(value))) {
                        return { error: `Choose a valid ${field.label.toLowerCase()}.` };
                    }
                    if (field.type === 'number' && value !== undefined && value !== '') values[field.key] = Number(value);
                    if (field.type === 'checkbox' && value !== undefined) values[field.key] = Boolean(value);
                }
            }
            return { mode: layout, values };
        }
    };
}
