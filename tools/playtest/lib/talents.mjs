// Talents the engine plays. Anything else on a sheet still costs XP, but the
// audit lists it as "not simulated" so a result is never read as covering it.
export const SUPPORTED_TALENTS = new Set([
  // Strikers and defenders
  'Weapon Master', 'Overreach', 'Berserker Rage', 'Defensive Survival', 'Stand Firm', 'Iron Skin', 'Conditioning',
  // Rogues and archers
  'Backstab', 'Exploit Opening', 'Shadow Dance', 'Called Shot', "Spotter's Mark",
  // Monks
  'Disciplined Body', 'Iron Fist Way', 'Hard Hands I', 'Hard Hands II', 'Hard Hands III', 'Open Hand Technique',
  'Flowing Step', 'Sweeping Hand', 'Answering Palm', 'Iron Shirt',
  // Support and face
  'Field Dressing', 'Tactical Relay', 'Inspire', 'Silver Tongue',
  // Magic
  "Cantor's Path", 'Spellcraft', 'Unweave', 'Craft of the Hedge', 'Embodied Witchcraft', 'The Thorn Remembers',
  'The Burr', 'The Long Road', 'The Caught Breath', 'The Poppet', 'The Borrowed Coat', 'The Quiet Hand', 'The Short Road',
  'The Courtesy of Blades', 'Cord of Flesh', 'The Open Palm, Closed Cord', 'The Hand That Collects', 'Codex', 'Familiar', 'Radiant Smite', 'Pact-Whisperer', 'Greater Pactwright',
]);

// What the books ask for before you can take each talent on a bundled sheet: ratings, `needs` for other
// talents, `any` where one of several ratings will do, `tier` and `shield`. An empty entry asks for nothing.
// From the SRD and the Player's Guide. Not checked: Witch Order membership, a War Mount, and the light blade
// that Backstab uses, which a rogue is assumed to carry whatever else is in hand.
export const PREREQUISITES = {
  'Answering Palm': { needs: ['Disciplined Body'] }, 'Backstab': { stealth: 2, melee: 2 }, 'Battlemage': { arcana: 2, needs: ['Spellcraft'] },
  'Borrowed Grace': {}, 'Called Shot': { ranged: 2, stealth: 2 }, "Cantor's Path": { lore: 1, performance: 2, presence: 2 },
  'Cavalier': { any: { melee: 2, ranged: 2 } }, 'Codex': { needs: ['Familiar'] }, 'Conditioning': { body: 3 }, 'Cord of Flesh': { body: 3, needs: ['Gray Thread'] },
  'Craft of the Hedge': { any: { lore: 1, insight: 1 } }, 'Defensive Survival': { melee: 2 }, 'Disciplined Body': { melee: 1, body: 2 },
  'Elemental Focus': { needs: ['Spellcraft'] }, 'Embodied Witchcraft': { needs: ['Craft of the Hedge', 'Disciplined Body'] }, 'Exploit Opening': { needs: ['Backstab'] },
  'Familiar': {}, 'Field Dressing': { craft: 1 }, 'Flowing Step': { needs: ['Disciplined Body'] }, 'Gray Thread': { spirit: 3, needs: ['Disciplined Body'] },
  'Greater Pactwright': { needs: ['Pact-Whisperer'] }, 'Hard Hands I': { needs: ['Disciplined Body'] }, 'Hard Hands II': { needs: ['Hard Hands I'] },
  'Hard Hands III': { tier: 3, needs: ['Hard Hands II'] }, 'Inspire': {}, 'Iron Fist Way': { melee: 2, needs: ['Disciplined Body'] }, 'Iron Shirt': { needs: ['Disciplined Body'] },
  'Iron Skin': { body: 2 }, 'Keen Senses': {}, 'Long Memory': { spirit: 2 }, "Medic's Hand": {}, 'Mounted Archery': { ranged: 1, athletics: 1 },
  'Open Hand Technique': { melee: 1, body: 2 }, 'Overreach': {}, 'Pact-Whisperer': {}, 'Patient Binder': { needs: ['Pact-Whisperer'] },
  'Radiant Smite': { tier: 2, needs: ['Codex'] }, 'Shadow Dance': { tier: 2, stealth: 2 }, 'Shield Bearer': { shield: true }, 'Silver Tongue': {}, 'Spellcraft': {},
  "Spotter's Mark": {}, 'Stand Firm': { body: 2 }, 'Steady Voice': { needs: ["Cantor's Path"] }, 'Sweeping Hand': { needs: ['Open Hand Technique'] },
  'Symbol: Oath of Flame': {}, 'Symbol: Silent Choir': {}, 'Symbol: The Witness': {}, 'Tactical Relay': {},
  'The Borrowed Coat': { needs: ['Craft of the Hedge'] }, 'The Burr': { needs: ['Craft of the Hedge'] }, 'The Poppet': { needs: ['Craft of the Hedge'] },
  'The Quiet Hand': { needs: ['Craft of the Hedge'] }, 'The Short Road': { needs: ['Craft of the Hedge'] }, 'The Long Road': { needs: ['Craft of the Hedge'] }, 'The Caught Breath': { needs: ['Craft of the Hedge'] },
  'The Courtesy of Blades': { needs: ['Embodied Witchcraft'] }, 'The Thorn Remembers': { needs: ['Embodied Witchcraft'] },
  'The Open Palm, Closed Cord': { melee: 2, needs: ['Gray Thread'] }, 'The Hand That Collects': { needs: ['Embodied Witchcraft', 'The Open Palm, Closed Cord'] },
  'Unweave': { arcana: 2, needs: ['Spellcraft'] }, 'Weapon Master': { melee: 2 },
};

/** What a sheet still lacks for the talents on it, as "Field Dressing needs Craft 1". */
export function unmet(c, tier = 2, only = c.talents) {
  const has = { ...c.attributes, ...c.skills }, cap = s => s[0].toUpperCase() + s.slice(1), out = [];
  for (const name of only) {
    const { needs = [], any, tier: least = 1, shield, ...ratings } = PREREQUISITES[name] || {};
    for (const [k, v] of Object.entries(ratings)) if ((has[k] || 0) < v) out.push(`${name} needs ${cap(k)} ${v}`);
    for (const t of needs) if (!c.talents.includes(t)) out.push(`${name} needs ${t}`);
    if (any && !Object.entries(any).some(([k, v]) => (has[k] || 0) >= v)) out.push(`${name} needs ${Object.entries(any).map(([k, v]) => `${cap(k)} ${v}`).join(' or ')}`);
    if (tier < least) out.push(`${name} needs Tier ${'I'.repeat(least)}`);
    if (shield && !c.shield) out.push(`${name} needs a shield`);
  }
  return out;
}
