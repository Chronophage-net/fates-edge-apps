import { describe, it, assertEqual, assertTrue, assertFalse } from '../runner.js';
import { shouldInitiate, offerCollision, displayState, CandidateQueue, voicePrefFor, writeVoicePref, isPushToTalkKey } from '../../js/features/vtt/voice-mesh.js';

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

describe('voice mesh', () => {
    it('picks exactly one caller per pair', () => {
        assertTrue(shouldInitiate('a1', 'b2')); assertFalse(shouldInitiate('b2', 'a1'));
        assertFalse(shouldInitiate('a1', 'a1')); assertFalse(shouldInitiate('', 'b'));
    });
    it('resolves crossed offers: the caller ignores, the answerer rolls back', () => {
        assertEqual(offerCollision('a', 'b', 'have-local-offer'), 'ignore');
        assertEqual(offerCollision('b', 'a', 'have-local-offer'), 'rollback');
        assertEqual(offerCollision('b', 'a', 'stable'), 'accept');
    });
    it('treats completed as connected and disconnected as a reconnect', () => {
        assertEqual(displayState('completed'), 'connected');
        assertEqual(displayState('disconnected'), 'reconnecting');
        assertEqual(displayState('checking'), 'connecting');
    });
    it('holds early ICE candidates until the peer is ready', () => {
        const q = new CandidateQueue(); q.add('p', 1); q.add('p', 2);
        assertEqual(q.take('p').join(), '1,2'); assertEqual(q.take('p').length, 0);
    });
    it('remembers volume and mute by name', () => {
        const s = memory();
        assertEqual(voicePrefFor('Wren', s).volume, 0.8);
        writeVoicePref('Wren', { volume: 0.4 }, s); writeVoicePref('wren', { muted: true }, s);
        const p = voicePrefFor('WREN', s); assertEqual(p.volume, 0.4); assertTrue(p.muted);
    });
    it('push-to-talk ignores typing and key repeat', () => {
        assertTrue(isPushToTalkKey({ key: 'v', target: { tagName: 'DIV' } }));
        assertFalse(isPushToTalkKey({ key: 'v', target: { tagName: 'INPUT' } }));
        assertFalse(isPushToTalkKey({ key: 'v', repeat: true, target: {} }));
    });
});

import { readFileSync } from 'node:fs';
describe('voice: regressions', () => {
    const voice = readFileSync(new URL('../../js/features/vtt/voice.js', import.meta.url), 'utf8');
    const connected = readFileSync(new URL('../../js/features/vtt/vtt-connected.js', import.meta.url), 'utf8');
    it('ignores offers, answers and candidates addressed to someone else', () => {
        assertEqual((voice.match(/data\.to && data\.to !== getSocketId\(\)/g) || []).length, 3);
    });
    it('connects automatically and answers a newcomer’s announcement once', () => {
        assertTrue(voice.includes('connectIfCaller(clientId)') && voice.includes('reply: true'));
        assertTrue(voice.includes('candidateQueue.add('));
    });
    it('binds Mute and Push to talk once (through the delegated handler)', () => {
        assertFalse(connected.includes("muteBtn.addEventListener('click'"));
        assertFalse(connected.includes("pttBtn.addEventListener('click'"));
        assertTrue(connected.includes("case 'vtt-ptt-toggle'"));
    });
});
