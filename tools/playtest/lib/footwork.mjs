// One ordinary Move. Relentless remains the exception for full-turn movement.
export function trainedFootwork(p) {
  return p.body >= 3 && p.skills.athletics >= 2 &&
    (p.skills.melee >= 2 || p.skills.ranged >= 2);
}

export function crossing(p, terrain, trained = true) {
  if (terrain === 'blocked') return Infinity;
  if (terrain === 'open') return 1;
  if (terrain !== 'rough') throw Error('Unknown terrain: ' + terrain);
  return trained && trainedFootwork(p) ? 1 : 2;
}

// A visible opening, not knowledge of classes or exact remaining HP.
// A guarded ally can be attacked, but the protector can intercept.
export function exposed(people) {
  const visible = people.filter(p => !p.hidden && !p.away && p.harm < 3);
  const risk = p => Number(p.harm > 0) + Number(!!(p.prone || p.disarmed)) +
    Number(p.fatigue > 0) + Number(p.armor <= 1 && !p.shield) + Number(!!p.weaving);
  return visible.sort((a, b) => risk(b) - risk(a))[0];
}

export const soldier = f => ['srd-guard', 'srd-knight'].includes(f.id);
