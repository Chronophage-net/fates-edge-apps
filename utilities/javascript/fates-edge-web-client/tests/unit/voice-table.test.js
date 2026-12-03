import { describe, it, assert, assertEqual } from '../runner.js';
import { defaultSeats, mergeSeats, relativePosition, stereoPan, snapAngle, angleFromPoint } from '../../js/features/vtt/voice-table.js';

const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;

describe('voice table: seating', () => {
    it('spaces seats evenly, the same on every client', () => {
        const a = defaultSeats(['c', 'a', 'b']), b = defaultSeats(['b', 'c', 'a']);
        assertEqual(JSON.stringify(a), JSON.stringify(b));
        assertEqual(a.a, 270); assertEqual(a.b, 30); assertEqual(a.c, 150);
    });
    it('keeps the GM’s seats and puts a newcomer in the widest gap', () => {
        const seats = mergeSeats({ a: 270, b: 90 }, ['a', 'b', 'n']);
        assertEqual(seats.a, 270); assertEqual(seats.b, 90);
        assert(near(seats.n, 0) || near(seats.n, 180));
        assertEqual(JSON.stringify(mergeSeats({ a: 270, b: 90 }, ['a', 'b', 'n'])), JSON.stringify(seats));
    });
});

describe('voice table: where you hear people', () => {
    it('hears the seat to your right on your right, and across the table in front', () => {
        const right = relativePosition(270, 0);    // me at the near edge, them at the east
        assert(right.x > 0, 'east seat should be to the right');
        const across = relativePosition(270, 90);
        assert(near(across.x, 0) && across.z < 0, 'the far seat should be straight ahead');
        assert(stereoPan(270, 180) < 0, 'west seat should pan left');
        assert(near(stereoPan(270, 90), 0));
    });
    it('snaps dragged seats and reads angles from screen points', () => {
        assertEqual(snapAngle(43, 12), 30);
        assertEqual(angleFromPoint(0, 0, 10, 0), 0);
        assertEqual(angleFromPoint(0, 0, 0, 10), 270); // below the centre on screen = near edge
    });
});

describe('voice table: positional playback routing', () => {
    it('routes each voice through a panner placed by seat, with volume on the gain', async () => {
        const made = [];
        const param = () => ({ value: 0, setTargetAtTime(v) { this.value = v; } });
        class Node { connect(n) { return n; } disconnect() {} }
        class FakeCtx {
            constructor() { this.state = 'running'; this.currentTime = 0; this.destination = new Node(); }
            createMediaStreamSource() { return new Node(); }
            createGain() { const g = new Node(); g.gain = { value: 1 }; return g; }
            createPanner() { const p = new Node(); p.positionX = param(); p.positionY = param(); p.positionZ = param(); made.push(p); return p; }
            resume() { return Promise.resolve(); } close() {}
        }
        globalThis.window ||= globalThis;
        window.AudioContext = FakeCtx;
        const { _voiceTest, setTableLayout, getTableSeats } = await import('../../js/features/vtt/voice.js');
        _voiceTest.reset();
        _voiceTest.setSelfId('me');
        _voiceTest.addClient('east', 'Bram');
        _voiceTest.addClient('west', 'Sila');
        assertEqual(_voiceTest.connectPlayback('east', {}), true);
        _voiceTest.connectPlayback('west', {});
        setTableLayout({ me: 270, east: 0, west: 180 }, { broadcast: false });
        assertEqual(getTableSeats().east, 0);
        const [eastPanner, westPanner] = made;
        assert(eastPanner.positionX.value > 0, 'the east seat is heard on the right');
        assert(westPanner.positionX.value < 0, 'the west seat is heard on the left');
        _voiceTest.reset();
    });
});
