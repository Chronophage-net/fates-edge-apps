/**
 * Every people and region a character can come from. The wizard and the editor
 * both read this list, so add a people here once.
 *
 * Sources: Player's Guide, "Peoples: Mechanics"; Peoples and Cultures I-IV.
 * What a people does to a roll lives in heritage-rules.js.
 */
import { heritageSummary, CORE_PEOPLES, GIFT_CHOICES } from './heritage-rules.js';

const CORE = "Player's Guide", KIN = 'Branches and kin', MORE = 'More peoples (Peoples and Cultures)', RARE = 'Rare and mythic (ask your GM)';

const MARK = "The Mark You Carry: a permanent Complication. No XP, no Beat each scene. Once a session the GM may bring it on stage; when it makes things harder for you, gain 1 Boon.";

/** Asked for on the sheet as well as the people itself: heritageChoice, then heritageMark. */
const FOLK_CHOICES = {
    beastfolk: [
        { field: 'heritageChoice', label: 'Instinct', options: ['Hunt', 'Guard', 'Wander', 'Trick'] },
        { field: 'heritageMark', label: 'The Mark You Carry', options: ['The Wild calls', 'They see the animal', 'The blood is up'] }
    ],
    dragonfolk: [
        { field: 'heritageChoice', label: 'Echo', options: ['Fire', 'Storm', 'Hoard', 'Dominion'] },
        { field: 'heritageMark', label: 'The Mark You Carry', options: ['The old owner', 'What you want, you keep', 'Wards know you'] }
    ],
    others: [
        { field: 'heritageChoice', label: 'Liminal Axis', options: ['Dream / Waking', 'Forest / City', 'Life / Death', 'Memory / Forgetting'] },
        { field: 'heritageMark', label: 'Bound to', options: ['A Place', 'A Story', 'A Being'] }
    ]
};

export const HERITAGES = [
    { group: CORE, id: 'human', label: 'Human — The Adaptable', note: 'Endless Reach (free): once per scene, +1 Position on a roll with an untrained Skill — and you may attempt it at all.' },
    { group: CORE, id: 'aelaerem', label: 'Aelaerem (Halfling) — Hearth & Hollow', note: 'Small Folk: Lucky break (improve Position 1/scene). Cannot use Heavy Armor.' },
    { group: CORE, id: 'aelinnel', label: 'Aelinnel (Gnome) — Stone, Bough, Bright Things', note: 'Small Folk: Short Step (teleport) or Knack (handy item). Cannot use Heavy Armor.' },
    { group: CORE, id: 'aeler', label: 'Aeler (Dwarf) — Crowns & Under-Vaults', note: 'Stone-sense, breath-counting, oath-cords. Heavy armor proficiency.' },
    { group: CORE, id: 'lethai-al', label: 'Lethai-al (Wood Elf) — Root, River, Roof-Tree', note: 'Root-law, tree-speak, green ward in forests.' },
    { group: CORE, id: 'lethai-thora', label: 'Lethai-thora (High Elf) — Mind\'s Eye & Civic Measure', note: 'Lorekeeper, weave anchor, academic immunity.' },
    { group: CORE, id: 'lethai-ar', label: 'Lethai-ar (Dark Elf) — The Oathbound', note: 'Mask-right, vow-touch, serpent\'s shed.' },
    { group: CORE, id: 'ykrul', label: 'Ykrul (Orc) — Wolf Standards, Winter Camps', note: 'Blood memory, hostage strings, kon\'reh intuition. Mounted archery discount.' },
    { group: CORE, id: 'narethi', label: 'Narethi — The Unburied of the Deep Desert', note: 'Natural telepathy, sunken eyes (darkvision), resonance sense. Resonance Leash [4].' },
    { group: CORE, id: 'mixed', label: 'Mixed Heritage — Half-Elves, Half-Ykrul, Half-Others', note: 'Take one parent’s Affinity and the other’s Limit, or both from the people who raised you. Access both talent lists.' },

    { group: KIN, id: 'umbral-kin', label: 'Umbral Kin — Ghost-Walkers of the Aelaerem', note: 'As Aelaerem, with Shadow Blend and Reflection Reading. Choose 2 Gifts and 1 Complication. Peoples and Cultures I.' },
    { group: KIN, id: 'mazereth', label: 'Mazereth — Deep Tunnelers of the Aelinnel', note: 'As Aelinnel, with Strata Sense and Pressure Adaptation. Choose 2 Gifts and 1 Complication. Peoples and Cultures I.' },
    { group: KIN, id: 'archive-keepers', label: 'Archive Keepers — Knowledge-Bound Aelinnel', note: 'As Aelinnel, with Index Sense and Shelf-Strider. Choose 2 Gifts and 1 Complication. Peoples and Cultures I.' },
    { group: KIN, id: 'winged-kin', label: 'Winged Kin — Aelinnel Born to the Boughs', note: 'As Aelinnel, and winged. The book gives no flight rules, so agree with your GM what your wings can do. Peoples and Cultures I.' },
    { group: KIN, id: 'sundered-elves', label: 'Sundered Elves — Lethai-thora of the Road', note: 'As Lethai-thora. Example Gifts: Bridge-Tongue and Pocket Gloss. Peoples and Cultures I.' },
    { group: KIN, id: 'web-sworn', label: 'Web-Sworn — Inaea\'s Lethai-ar', note: 'Weaver\'s Reading, Night Lanes, Patient Tithe. You may never forgive a debt owed to you. Peoples and Cultures I.' },
    { group: KIN, id: 'coil-sworn', label: 'Coil-Sworn — Isoka\'s Lethai-ar', note: 'Venin Lore, Shed, Unhinged. You owe the Coil Court a shedding. Peoples and Cultures I.' },
    { group: KIN, id: 'shade-sworn', label: 'Shade-Sworn — Ikasha\'s Lethai-ar', note: 'Stillness, Unremembered, Raven Post. You may not be the proximate cause of what you foresaw. Peoples and Cultures I.' },
    { group: KIN, id: 'unledgered', label: 'The Unledgered — Aeler Struck From the Rolls', note: 'Struck But Not Stupid, Unchartered Work, Long Grudge. Will not forge a ledger entry. Peoples and Cultures III.' },

    { group: MORE, id: 'ostkin', label: 'Ostkin — Steppe Half-Bloods', note: 'Two Tongues, Compact Witness, Long Seat. Will not swear to one side exclusively. Peoples and Cultures II.' },
    { group: MORE, id: 'ghyll', label: 'Ghyll — Deep-Road Ratkin', note: 'Gap-Wise, Salvage Eye, Warren Word. Will not hold ground. Peoples and Cultures II.' },
    { group: MORE, id: 'kuvani', label: 'Kuvani — The Sky-Sworn', note: 'Long Sight, Fall Light, Many Names. Will not carry a message they have read. Peoples and Cultures II.' },
    { group: MORE, id: 'ashen', label: 'Ashen — Mist-Born', note: 'Unregistered, Mist-Lung, Borrowed Name. Will not give their true name to a scribe. Peoples and Cultures II.' },
    { group: MORE, id: 'pereshi', label: 'Pereshi — The Fire-Tended', note: 'Tended Hand, Reading the Color, Right of Ash. Will not let a tended fire go out. Peoples and Cultures III.' },
    { group: MORE, id: 'tideborn', label: 'Tideborn — Kahfagian Deep-Divers', note: 'Long Breath, Wreck-Read, Salvage Standing. Will not strip a wreck with people still aboard. Peoples and Cultures III.' },
    { group: MORE, id: 'brasswrought', label: 'Brasswrought — Made by the Clockwork Monad', note: 'Documented, Field Iteration, Tolerance. Will not accept a repair they did not consent to. Peoples and Cultures III.' },
    { group: MORE, id: 'trow', label: 'Trow — The Almost-Present', note: 'Threshold Sense, Measured Exchange, Almost-Present. Will not accept that a gift is free only because its cost is not yet visible. Peoples and Cultures IV.' },

    { group: RARE, id: 'beastfolk', label: 'Beastfolk — The People of Fur and Claw', choices: FOLK_CHOICES.beastfolk, note: `Your Instinct counts in a risky moment, when you clearly act in line with it. ${MARK} Peoples and Cultures I.` },
    { group: RARE, id: 'dragonfolk', label: 'Dragonfolk — Where a Dragon Died', choices: FOLK_CHOICES.dragonfolk, note: `Your Echo helps a roll that relies on force of personality. +1 armor against Fire, Lightning or Fear where it fits. ${MARK} Peoples and Cultures I.` },
    { group: RARE, id: 'others', label: 'Others — Walkers Between', choices: FOLK_CHOICES.others, note: 'On a hit with that die, the GM may mark +1 SB. You are bound to a Place, a Story or a Being. Peoples and Cultures I.' }
].map(h => ({ ...h, adj: heritageSummary(h.id) }));

export const heritageById = id => HERITAGES.find(h => h.id === id) || null;

export const REGIONS = [
    'Acasia', 'Aelaerem', 'Aelaerem of the Eastern Realms', 'Aeler', 'Aelinnel', 'Aelinnel of the Inland Sea',
    'Ashaan', 'Ayokha', 'Black Banners', 'Brass Coast', 'Crimson Valley', 'Dhahara', 'Ecktoria', 'Fhara',
    'Himadri Foothills', 'Kahfagia', 'Kuvani', 'Lethai-al', 'Lethai-ar', 'Lethai-thora', 'Linn', 'Midh-Akhaz',
    'Mistlands', 'Ngomebe', 'Nihori', 'Oshiira', 'Pereshi', 'Sekogo', 'Sidhi', 'Sihai', 'Silkstrand', 'Taharka',
    'Theona', 'Thepyrgos', 'Tulkani', 'Ubral', 'Valewood', 'Vhasia', 'Vilikari', 'Viterra', 'Ways Between',
    'Wilds', 'Ykrul', 'Zakov'
];

/** The line under the editor's select: what it does to a roll and, past the core peoples, what else to know. */
export function heritageNoteText(id) {
    const h = heritageById(id);
    return h ? (h.group === CORE ? h.adj : `${h.adj}. ${h.note}`) : '';
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** <option>s for the people select, grouped by where the rules are. */
export function heritageOptionsHtml(selected = 'human') {
    return [...new Set(HERITAGES.map(h => h.group))].map(group => `<optgroup label="${esc(group)}">${HERITAGES.filter(h => h.group === group)
        .map(h => `<option value="${h.id}" ${h.id === selected ? 'selected' : ''}>${esc(h.label)}</option>`).join('')}</optgroup>`).join('');
}

/** <option>s for the region select. Keeps a region the list doesn't know, and a blank one. */
export function regionOptionsHtml(selected = '') {
    const list = selected && !REGIONS.includes(selected) ? [selected, ...REGIONS] : REGIONS;
    return `<option value="" ${selected ? '' : 'selected'}>Select region…</option>${list.map(r => `<option value="${esc(r)}" ${r === selected ? 'selected' : ''}>${esc(r)}</option>`).join('')}`;
}

/** The extra selects a people asks for (Instinct, Echo, ...), or ''. `prefix` is 'wz' or 'ce'. */
export function heritageChoicesHtml(id, values = {}, prefix = 'wz') {
    return (heritageById(id)?.choices || []).map(c => `<label>${esc(c.label)}<select id="${prefix}-${c.field}"><option value="">—</option>${c.options
        .map(o => `<option value="${esc(o)}" ${o === values[c.field] ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`).join('');
}

/** Whose way, which Skill and whose Limit a Mixed heritage follows. `prefix` is 'wz' or 'ce'; `skills` is a list of names. */
export function mixedHeritageFields(char = {}, skills = [], prefix = 'wz') {
    const names = skills.map(s => [s.toLowerCase(), s]);
    const field = (id, label, list, chosen) => `<label>${label}<select id="${prefix}-${id}"><option value="">—</option>${list
        .map(([v, name]) => `<option value="${esc(v)}" ${v === chosen ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select></label>`;
    return field('mixed-way', 'Whose way', CORE_PEOPLES, char.heritageAffinity?.way)
        + field('mixed-aff-skill', 'Affinity Skill', [...names, ['untrained', 'Any untrained (Human)'], ...GIFT_CHOICES], char.heritageAffinity?.skill)
        + field('mixed-limit', 'Whose Limit', CORE_PEOPLES, char.heritageLimit);
}

/** Put a Mixed heritage's choices on the character, or clear them. */
export function readMixedHeritage(char, read) {
    if (char.heritage === 'mixed') {
        char.heritageAffinity = { way: read('mixed-way') || '', skill: read('mixed-aff-skill') || '' };
        char.heritageLimit = read('mixed-limit') || '';
    } else {
        delete char.heritageAffinity; delete char.heritageLimit;
    }
    return char;
}

/** Put the chosen Instinct, Echo or Axis on the character, and clear one left from another people. */
export function readHeritageChoices(char, read) {
    const asked = heritageById(char.heritage)?.choices || [];
    for (const field of ['heritageChoice', 'heritageMark']) {
        const value = asked.some(c => c.field === field && c.options.includes(read(field))) ? read(field) : '';
        if (value) char[field] = value; else delete char[field];
    }
    return char;
}

/** "Instinct: Hunt • The Mark You Carry: The Wild calls" */
export function heritageChoiceSummary(char = {}) {
    return (heritageById(char.heritage)?.choices || []).filter(c => char[c.field]).map(c => `${c.label}: ${char[c.field]}`).join(' • ');
}
