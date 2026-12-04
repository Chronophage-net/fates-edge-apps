/**
 * Packaged data files (data/*.json) arrive in one of two shapes:
 *
 *   [ ...entries ]                                   a bare list
 *   { _license?, schemaVersion?, data: [ ...entries ] }   a licensed envelope
 *
 * A copyright-stamping pass once rewrote every bare list into the envelope,
 * and the bestiary and the starter characters both stopped loading because
 * each reader had its own idea of the shape. Every reader of a list file goes
 * through packagedEntries(); tests/unit/packaged-data.test.js runs each
 * shipped file through the loader its feature actually uses.
 */

/**
 * The list a packaged file holds, or null if it holds none. `keys` names the
 * extra wrapper properties a reader accepts (the wiki also takes "entries").
 */
export function packagedEntries(payload, keys = ['data']) {
    if (Array.isArray(payload)) return payload;
    if (!payload || typeof payload !== 'object') return null;
    for (const key of keys) {
        if (Array.isArray(payload[key])) return payload[key];
    }
    return null;
}

