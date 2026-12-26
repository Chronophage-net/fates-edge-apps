/**
 * Common wants (SRD, NPC Templates: Common Wants). When an entry names no want
 * of its own, the bestiary shows the line for its kind, so the GM always has a
 * reason to talk and something the party could offer.
 *
 * `wants_kind` on an entry picks the line; otherwise its category does. An
 * entry with a Resolution already says how it ends, and Avatars always have one.
 */
export const COMMON_WANTS = Object.freeze({
    person: { name: "Ordinary people", wants: "Their family safe, and tomorrow much like today", offers: "help with the trouble in front of them, a promise to keep quiet, someone who listens" },
    guard: { name: "Guards and soldiers", wants: "To end the watch alive, with nothing to explain", offers: "an order or a pass they can show, someone else to blame, a reason to look the other way" },
    bandit: { name: "Bandits and raiders", wants: "Easy takings and no funerals", offers: "a share, safe passage, a richer target, a pardon" },
    knight: { name: "Knights and champions", wants: "Their name clean and their oath kept", offers: "an honorable way out, a fair duel, proof that their lord lied" },
    official: { name: "Nobles, officials and merchants", wants: "Position, profit and no scandal", offers: "a favor owed, a rival embarrassed, a quiet answer to a loud problem" },
    zealot: { name: "Cultists and zealots", wants: "To see the promise kept, and to matter when it is", offers: "a sign, a doubt they already had, safety for someone they brought in" },
    beast: { name: "Beasts", wants: "Food, their young and their ground", offers: "a meal left behind, room to withdraw, the trap or wound dealt with" },
    giant: { name: "Giants and ogres", wants: "Respect for their ground, and whatever they were promised", offers: "tribute, an old bargain honored, the trespass put right" },
    fey: { name: "Fey", wants: "Courtesy, and every bargain kept to the letter", offers: "a gift that costs the giver, a true answer, a rule of the place observed" },
    spirit: { name: "Spirits", wants: "The place or tie that holds them left whole", offers: "an offering, a mended thing, release" },
    undead: { name: "Undead", wants: "An end to whatever was left unfinished", offers: "a burial, a name spoken, the wrong put right, the last task done" },
    vampire: { name: "Vampires", wants: "To feed in safety, and to be alone no longer", offers: "an invitation, a secret kept, a way to stop" },
    lycanthrope: { name: "Lycanthropes", wants: "Control, and nobody they love hurt", offers: "a safe place for the change, silence, word of a cure" },
    demon: { name: "Demons", wants: "A soul, a promise or a foothold", offers: "a better contract, a loophole, its true name left unsaid" },
    construct: { name: "Constructs", wants: "Their last order carried out", offers: "the right words, the order finished or withdrawn, their maker’s mark" },
});

const BY_CATEGORY = { humanoid: 'person', beast: 'beast', giant: 'giant', fey: 'fey', spirit: 'spirit', undead: 'undead', vampire: 'vampire', lycanthrope: 'lycanthrope', demon: 'demon', construct: 'construct' };

/** The common want for an entry, or null when it has its own (or needs none). */
export function commonWant(entry = {}) {
    if (entry.wants || entry.resolution) return null;
    const kind = Object.hasOwn(COMMON_WANTS, entry.wants_kind || '') ? entry.wants_kind : BY_CATEGORY[String(entry.category || '').toLowerCase()];
    return COMMON_WANTS[kind] || null;
}
