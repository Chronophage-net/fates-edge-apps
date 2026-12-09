import { getInstalledPacks } from '@core/pack-manager.js';

const BUILTIN_MODES = [
    { id: 'fates-edge', name: "Fate's Edge", kind: 'fates-edge' },
    {
        id: 'd20',
        name: 'D20',
        description: 'Roll 1d20 plus a modifier against a Difficulty Class.',
        kind: 'standard',
        dice: { count: 1, sides: 20 },
        fields: [
            { key: 'modifier', label: 'Modifier', type: 'number', min: -50, max: 100, value: 0 },
            { key: 'target', label: 'Difficulty Class', type: 'number', min: 1, max: 100, value: 15 }
        ]
    }
];

const FIELD_KEYS = new Set(['count', 'sides', 'modifier', 'target']);
const clampInt = (value, min, max) => Math.max(min, Math.min(max, Number.isSafeInteger(Number(value)) ? Number(value) : min));

function normalizeMode(raw, packId) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (typeof raw.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,39}$/i.test(raw.id)) return null;
    if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 60) return null;

    const dice = {
        count: clampInt(raw.dice?.count ?? 1, 1, 100),
        sides: clampInt(raw.dice?.sides ?? 20, 2, 1000)
    };
    if (Array.isArray(raw.fields) && raw.fields.length > 4) return null;
    const fields = Array.isArray(raw.fields) ? raw.fields.map(field => ({ ...field, options: Array.isArray(field?.options) ? [...field.options] : field?.options })) : [];
    const keys = new Set();
    for (const field of fields) {
        if (!field || !FIELD_KEYS.has(field.key) || keys.has(field.key)) return null;
        keys.add(field.key);
        if (!['number', 'select'].includes(field.type)) return null;
        if (typeof field.label !== 'string' || !field.label.trim() || field.label.length > 60) return null;
        if (field.type === 'select') {
            if (!Array.isArray(field.options) || !field.options.length || field.options.length > 30) return null;
            const min = field.key === 'count' ? 1 : field.key === 'sides' ? 2 : field.key === 'modifier' ? -1000 : -10000;
            const max = field.key === 'count' ? 100 : field.key === 'sides' ? 1000 : field.key === 'modifier' ? 1000 : 10000;
            field.options = [...new Set(field.options.map(value => clampInt(value, min, max)))];
            field.value = field.options.includes(Number(field.value)) ? Number(field.value) : field.options[0];
        } else {
            const floor = field.key === 'count' ? 1 : field.key === 'sides' ? 2 : field.key === 'modifier' ? -1000 : -10000;
            const ceiling = field.key === 'count' ? 100 : field.key === 'sides' ? 1000 : field.key === 'modifier' ? 1000 : 10000;
            const min = clampInt(field.min ?? floor, floor, ceiling);
            const max = clampInt(field.max ?? ceiling, min, ceiling);
            field.min = min;
            field.max = max;
            field.value = clampInt(field.value ?? min, min, max);
        }
    }
    if (!dice.count || !dice.sides) return null;

    return {
        id: `${packId}:${raw.id}`,
        sourceId: raw.id,
        packId,
        name: raw.name.trim(),
        description: typeof raw.description === 'string' ? raw.description.slice(0, 240) : '',
        kind: 'standard',
        dice,
        fields: fields.map(field => ({ ...field }))
    };
}

function getPackModes() {
    const modes = [];
    for (const pack of getInstalledPacks() || []) {
        const data = pack?.data?.diceModes;
        if (!Array.isArray(data)) continue;
        for (const entry of data) {
            const definitions = Array.isArray(entry) ? entry : Array.isArray(entry?.diceModes) ? entry.diceModes : [entry];
            for (const definition of definitions) {
                const mode = normalizeMode(definition, String(pack.id || 'pack'));
                if (mode) modes.push(mode);
            }
        }
    }
    return modes;
}

export function getDiceModes() {
    const modes = [...BUILTIN_MODES, ...getPackModes()];
    const seen = new Set();
    return modes.filter(mode => {
        if (seen.has(mode.id)) return false;
        seen.add(mode.id);
        return true;
    });
}

export function getDiceMode(modeId, modes = getDiceModes()) {
    return modes.find(mode => mode.id === modeId) || modes[0];
}
