# Dice mode data modules

Packs can add a standard dice mode and choose which controls the die roller shows. Modes are declarative JSON; the roller does not execute code from a data module.

Add JSON files to `data/dice-modes/` and list them in `pack.json`:

```json
{
  "id": "shadow-pack",
  "name": "Shadow Pack",
  "version": "1.0.0",
  "type": "module",
  "data": {
    "diceModes": ["data/dice-modes/shadow-pool.json"]
  }
}
```

Each file can contain one mode, an array of modes, or an object with a `diceModes` array. For example:

```json
{
  "id": "shadow-pool",
  "name": "Shadow Pool",
  "description": "Roll a pool of six-sided dice and add a modifier against a target.",
  "dice": { "count": 2, "sides": 6 },
  "fields": [
    { "key": "count", "label": "Dice", "type": "number", "min": 1, "max": 20, "value": 2 },
    { "key": "sides", "label": "Die size", "type": "select", "options": [4, 6, 8, 10, 12, 20], "value": 6 },
    { "key": "modifier", "label": "Modifier", "type": "number", "min": -10, "max": 10, "value": 0 },
    { "key": "target", "label": "Target", "type": "number", "min": 1, "max": 100, "value": 8 }
  ]
}
```

`dice.count` and `dice.sides` supply defaults when those controls are omitted. The roller sums the dice, adds the modifier, and reports whether the result meets or beats the target. If there is no `target` field, it reports the total only. Fields may use the keys `count`, `sides`, `modifier`, and `target`; each key may appear once. A field can be a bounded whole-number input or a select with numeric `options`. The roller caps modes at 100 dice, 1,000 sides per die, and four controls.

Mode IDs are namespaced by pack ID, so packs can use the same short ID without replacing each other's modes. The built-in **Fate's Edge** and **D20** modes are always available.
