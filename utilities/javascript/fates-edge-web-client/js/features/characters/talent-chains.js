// Role suggestions live in Docs. An SRD-only build has an empty list.
import { t as i18nText } from '@core/i18n.js';

// Interface text (feature.characters.talent-chains.*); chain and talent names are data.
const L = (key, fallback, params = null) => i18nText(`feature.characters.talent-chains.${key}`, params, fallback);

let request;

export function availableChains(chains, catalog) {
    const byId = new Map(catalog.map(t => [t.id, t]));
    return chains.flatMap(chain => {
        if (!chain?.name || chain.talents?.length !== 4 || chain.branches?.length !== 2) return [];
        const picks = chain.talents.map(id => byId.get(id));
        if (picks.some(t => !t || !Number.isFinite(Number(t.cost)))) return [];
        return [{ ...chain, picks, cost: Number(picks[0].cost) + Number(picks[1].cost) }];
    });
}

export function renderChains(host, catalog, find, owned = [], eligible = catalog) {
    if (!host || !catalog?.length) return;
    const version = host.dataset.version = String(Number(host.dataset.version || 0) + 1);
    request ??= fetch('/data/talent-chains.json')
        .then(response => response.ok ? response.json() : [])
        .catch(() => { request = null; return []; });
    return request.then(data => {
        if (!host.isConnected || host.dataset.version !== version) return;
        const chains = availableChains(Array.isArray(data) ? data : [], catalog);
        if (!chains.length) { host.replaceChildren(); return; }
        const has = t => owned.some(o => o && (o.clonedFrom === t.id || o.id === t.id || o.name === t.name));
        const previous = host.querySelector('select')?.value;
        const node = (parent, tag, text) => {
            const child = document.createElement(tag);
            if (text) child.textContent = text;
            parent.append(child);
            return child;
        };
        host.replaceChildren();
        const label = node(host, 'label', L('label', 'Talent chains') + ' ');
        const select = node(label, 'select');
        select.style.maxWidth = '100%';
        node(select, 'option', L('chooseRole', 'Choose a role…')).value = '';
        for (const chain of chains) {
            const progress = chain.picks.slice(0, 2).filter(has).length;
            const option = node(select, 'option', progress
                ? L('optionOwned', '{{value0}} · {{value1}} XP · {{value2}}/2 owned', { value0: chain.name, value1: chain.cost, value2: progress })
                : L('option', '{{value0}} · {{value1}} XP', { value0: chain.name, value1: chain.cost }));
            option.value = chain.name;
            option.selected = previous === chain.name;
        }
        const detail = node(host, 'div');
        detail.setAttribute('aria-live', 'polite');
        function display() {
            detail.replaceChildren();
            const chain = chains.find(c => c.name === select.value);
            if (!chain) return;
            node(detail, 'p', chain.play);
            const due = chain.picks.slice(0, 2).reduce((n,t) => n + (has(t) ? 0 : Number(t.cost)), 0);
            node(detail, 'strong', L('corePair', 'Core pair · {{value0}} XP remaining', { value0: due }));
            chain.picks.forEach((t,i) => {
                if (i === 2) node(detail, 'strong', L('optional', 'Optional directions'));
                const row = node(detail, 'div');
                row.style.margin = '0.35rem 0';
                if (i >= 2) node(row, 'span', chain.branches[i-2] + ' · ');
                const button = node(row, 'button', L('talentCost', '{{value0}} · {{value1}} XP', { value0: t.name, value1: t.cost }));
                button.type = 'button';
                button.className = 'btn btn-xs btn-ghost';
                button.title = L('findTitle', 'Find in talent list');
                const locked = !eligible.some(e => e.id === t.id);
                button.disabled = locked || has(t);
                button.addEventListener('click', () => find(t.name));
                if (has(t)) node(row, 'span', ' ' + L('owned', '✓ Owned'));
                else if (locked) node(row, 'span', ' · ' + L('laterTier', 'Later tier'));
                if (t.prerequisites) node(row, 'small', ' · ' + t.prerequisites.replace(/^Requires:\s*/i,''));
            });
            node(detail, 'small', L('help', 'Select a talent to find it below. Buy each separately. Prerequisites and tier limits apply. Mix roles freely or stop after one pick.'));
        }
        select.addEventListener('change', display);
        display();
    });
}
