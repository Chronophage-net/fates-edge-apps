# Character sheet layout data

Packs can add character-sheet layouts through JSON data files. The built-in **Fate’s Edge** and **D20** layouts are always available. Pack layouts can organize their own fields into ordered sections; they do not run code or replace the character editor’s save logic.

List each layout file in `pack.json` under `data.characterSheetLayouts`:

```json
{
  "id": "my-sheet-pack",
  "name": "My Sheet Pack",
  "version": "1.0.0",
  "type": "module",
  "data": {
    "characterSheetLayouts": ["data/character-sheets/my-sheet.json"]
  }
}
```

A file can contain one layout, an array of layouts, or an object with a `layouts` array:

```json
{
  "id": "scout",
  "name": "Scout",
  "description": "A compact field sheet for scouts.",
  "sections": [
    {
      "id": "identity",
      "title": "Field identity",
      "fields": [
        { "key": "rank", "label": "Rank", "type": "select", "options": ["Rookie", "Veteran", "Chief"], "value": "Rookie" },
        { "key": "trail", "label": "Current trail", "type": "text", "value": "", "placeholder": "Where are you headed?" }
      ]
    },
    {
      "id": "resources",
      "title": "Resources",
      "fields": [
        { "key": "supplies", "label": "Supply", "type": "number", "min": 0, "max": 20, "value": 5 },
        { "key": "notes", "label": "Field notes", "type": "textarea", "rows": 4, "value": "" }
      ]
    }
  ]
}
```

Supported field types are `text`, `number`, `textarea`, `select`, and `checkbox`. Each field needs a unique `key`, a `label`, and a `type`. Optional `required` and `help` properties are supported. Numeric fields accept integer `min`, `max`, and `value` properties; select fields need a short `options` array. Sections and fields appear in the order listed. Layouts can contain up to 12 sections and 40 fields per section.

The character name and portrait are shared across sheet modes. Other layout values are stored separately under the character’s `sheetData`, keyed by a pack-namespaced layout ID. Changing a layout therefore leaves the character’s other mode data intact. The selected layout is used for the editor, character summary, and printable/downloaded PDF.
