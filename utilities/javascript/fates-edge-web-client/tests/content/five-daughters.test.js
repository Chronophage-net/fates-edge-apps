import { describe, it, assert, assertEqual } from '../runner.js';
import { readFileSync } from 'node:fs';
import { filterDocuments } from '../../js/features/docs/workspace.js';

const filename = 'Fates_-_Edge_-_-The-_-Five-_-Daughters-_-of-_-Inaea.html';
const html = readFileSync(new URL(`../../data/docs/expansions/${filename}`, import.meta.url), 'utf8');
const manifest = JSON.parse(readFileSync(new URL('../../data/docs/manifest.json', import.meta.url), 'utf8'));

describe('Five Daughters expansion', () => {
    it('has one active, searchable expansion entry with its stable reading ID', () => {
        const entries = manifest.documents.filter(doc => doc.id === 'the_five_daughters_of_inaea');
        assertEqual(entries.length, 1);
        const doc = entries[0];
        assertEqual(doc.title, 'The Five Daughters of Inaea');
        assertEqual(doc.file, filename);
        assertEqual(doc.path, '/data/docs/expansions/');
        assertEqual(doc.category, 'expansions');
        assert(doc.active);
        const found = filterDocuments([{ ...doc, type: doc.category, fullPath: doc.path + doc.file }],
            { type: 'expansions', query: 'romance sanctuary' }, { saved: [], recent: [] });
        assertEqual(found.length, 1);
    });
    // The reader edition numbers its section anchors (reader-section-N), so
    // sections are found by heading text rather than by a slug.
    const sectionAfter = heading => {
        const at = html.search(new RegExp(`<h[1-4][^>]*>\\s*${heading}\\s*</h[1-4]>`));
        assert(at >= 0, `Missing section: ${heading}`);
        const rest = html.slice(at);
        const next = rest.slice(1).search(/<h[1-4][\s>]/);
        return rest.slice(0, next < 0 ? undefined : next + 1).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    };
    it('keeps unique anchors and working contents links for the complete book', () => {
        const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
        assertEqual(ids.length, new Set(ids).size);
        for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) {
            assert(ids.includes(target), `Missing contents target: ${target}`);
        }
        for (const heading of ['Rules compatibility', 'Threads at the Table: Optional Rules',
            'What a Patron Is', 'Five Observances with a Price',
            'Solara’s Practice', 'Venara’s Practice', 'Zephyria’s Practice', 'Gaila’s Practice',
            'The Fifth Seat in Play', 'A Playable Opening: Five Seats, One Empty']) {
            sectionAfter(heading);
        }
    });
    it('gives each daughter a once-per-session practice and the fifth seat none', () => {
        for (const daughter of ['Solara', 'Venara', 'Zephyria', 'Gaila']) {
            const text = sectionAfter(`${daughter}’s Practice`);
            assert(text.includes('Once per session'), `${daughter}: practice is once per session`);
            assert(text.includes('gain 1 Boon'), `${daughter}: practice reward`);
            assert(text.includes('Observance:'), `${daughter}: names her observance`);
        }
        const fifth = sectionAfter('The Fifth Seat in Play');
        assert(fifth.includes('no practice'), 'the fifth seat has no practice reward');
        assert(sectionAfter('Five Observances with a Price').includes('once per session'));
        assert(!html.includes('I have not seen him in six months'));
        assert(!html.includes('I watched him for weeks before he sang'));
        assert(html.includes('Six months have passed since I left the pit'));
    });
});
