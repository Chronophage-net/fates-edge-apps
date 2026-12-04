import { describe, it, assert, assertEqual, assertDeepEqual, assertThrows } from '../runner.js';
import { backupFilename, backupContents, parseBackup, summarizeBackup, hasContent, campaignLabel } from '../../js/core/backup.js';
import { getState, importData, clearState, updateState } from '../../js/core/state.js';

describe('backups', () => {
    it('names the file after the campaign and the time', () => {
        const date = new Date(2026, 11, 4, 15, 30);
        assertEqual(backupFilename({ adventures: [{ title: 'Old', status: 'done' }, { title: 'The Lantern at Dusk', status: 'active' }] }, date),
            'fates-edge-the-lantern-at-dusk-2026-12-04-1530.json');
        assertEqual(backupFilename({ settings: { wsRoom: 'AC12' } }, date), 'fates-edge-ac12-2026-12-04-1530.json');
        assertEqual(backupFilename({}, date), 'fates-edge-campaign-2026-12-04-1530.json');
        assertEqual(campaignLabel({ adventures: [{ title: 'Fête à Viré' }] }), 'Fête à Viré');
        assert(backupFilename({ adventures: [{ title: 'Fête à Viré' }] }, date).startsWith('fates-edge-fete-a-vire-'), 'accents folded');
    });

    it('refuses files that are not backups, with a reason', () => {
        assertThrows(() => parseBackup('not json'));
        assertThrows(() => parseBackup('[1,2]'));
        assertThrows(() => parseBackup('{"name":"a spellbook"}'));
        const { data, exportedAt } = parseBackup('{"characters":[],"exportedAt":"2026-12-04T15:30:00.000Z","version":"1.0"}');
        assertEqual(exportedAt, '2026-12-04T15:30:00.000Z');
        assert(!('exportedAt' in data) && !('version' in data), 'the export stamp is not imported as data');
    });

    it('summarizes what a file holds', () => {
        const s = summarizeBackup({ characters: [{ name: 'Ana' }, { name: 'Bram' }], encounters: [{}], timers: [] });
        assertDeepEqual(s.sections.map(x => `${x.count} ${x.label}`), ['2 characters', '1 encounters']);
        assertDeepEqual(s.characterNames, ['Ana', 'Bram']);
        assert(hasContent({ characters: [{}] }) && !hasContent({ characters: [] }), 'empty state has nothing to keep');
    });

    it('a backup brings everything back after the browser data is cleared', () => {
        updateState({ ...getState(), characters: [{ id: 'c1', name: 'Ana' }], encounters: [{ id: 'e1', title: 'Bridge' }], adventures: [{ id: 'a1', title: 'Lantern', status: 'active' }] });
        const file = JSON.stringify(backupContents(getState()));
        clearState();
        assertEqual(getState().characters.length, 0);
        importData(parseBackup(file).data);
        assertDeepEqual(getState().characters.map(c => c.name), ['Ana']);
        assertDeepEqual(getState().encounters.map(e => e.title), ['Bridge']);
        assertEqual(getState().adventures[0].title, 'Lantern');
        assert(!('wsStatus' in JSON.parse(file)), 'connection status is not saved in backups');
    });
});
