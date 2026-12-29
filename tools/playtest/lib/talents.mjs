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
