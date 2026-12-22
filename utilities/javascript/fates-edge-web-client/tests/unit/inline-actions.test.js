import { describe, it, assert, assertEqual } from '../runner.js';
import { callArgs, installInlineActions, safeImageUrl } from '../../js/core/inline-actions.js';

// A small DOM: elements with attributes, dataset, parents, closest and matches.
class FakeElement {
    constructor(tag, attrs = {}, parent = null) {
        this.tagName = tag.toUpperCase();
        this.attrs = { ...attrs };
        this.parentElement = parent;
        this.style = {};
        this.removed = false;
    }
    hasAttribute(n) { return n in this.attrs; }
    getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }
    removeAttribute(n) { delete this.attrs[n]; }
    get dataset() {
        const out = {};
        for (const [k, v] of Object.entries(this.attrs)) {
            if (k.startsWith('data-')) out[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = v;
        }
        return out;
    }
    matches(sel) {
        if (sel === ':disabled') return 'disabled' in this.attrs;
        if (sel.startsWith('.')) return (this.attrs.class || '').split(' ').includes(sel.slice(1));
        return this.tagName === sel.toUpperCase();
    }
    closest(sel) { for (let el = this; el; el = el.parentElement) if (el.matches(sel)) return el; return null; }
    remove() { this.removed = true; }
}
class FakeImage extends FakeElement {}

function fakeDocument() {
    const listeners = {};
    return {
        addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
        fire(type, target, extra = {}) {
            const event = {
                type, target, defaultPrevented: false, stopped: false, ...extra,
                preventDefault() { this.defaultPrevented = true; },
                stopPropagation() { this.stopped = true; },
            };
            for (const fn of listeners[type] || []) fn(event);
            return event;
        },
    };
}

function withDom(fn) {
    const saved = { Element: globalThis.Element, HTMLImageElement: globalThis.HTMLImageElement };
    globalThis.Element = FakeElement;
    globalThis.HTMLImageElement = FakeImage;
    try { return fn(); } finally { Object.assign(globalThis, saved); }
}

describe('Inline actions (CSP-safe event delegation)', () => {
    it('encodes arguments as escaped JSON for a double-quoted attribute', () => {
        const raw = callArgs(`a"b<c>'d`, 2, null);
        assert(!raw.includes('"') && !raw.includes('<'), raw);
        const decoded = raw.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
        assertEqual(JSON.stringify(JSON.parse(decoded)), JSON.stringify([`a"b<c>'d`, 2, null]));
    });

    it('calls window functions innermost first, resolves THIS/VALUE/EVENT, and honours data-stop', () => withDom(() => {
        const doc = fakeDocument();
        installInlineActions(doc);
        const calls = [];
        window.__iaOuter = (...a) => calls.push(['outer', ...a]);
        window.__iaInner = (...a) => calls.push(['inner', ...a]);
        const outer = new FakeElement('div', { 'data-call': '__iaOuter', 'data-args': '["card-1"]' });
        const inner = new FakeElement('button', { 'data-call': '__iaInner', 'data-args': '[7,{"$":"this"}]' }, outer);
        const label = new FakeElement('span', {}, inner);
        doc.fire('click', label);
        assertEqual(calls.map(c => c[0]).join(','), 'inner,outer', 'bubbles like inline handlers');
        assertEqual(calls[0][1], 7);
        assert(calls[0][2] === inner, 'THIS is the element carrying data-call');

        calls.length = 0;
        inner.attrs['data-stop'] = '';
        const ev = doc.fire('click', inner);
        assertEqual(calls.map(c => c[0]).join(','), 'inner', 'data-stop keeps the parent from running');
        assert(ev.stopped);

        calls.length = 0;
        inner.attrs.disabled = '';
        doc.fire('click', inner);
        assertEqual(calls.length, 0, 'a disabled control runs nothing');

        const select = new FakeElement('select', { 'data-call-change': '__iaInner', 'data-args-change': '["id",{"$":"value"},{"$":"event"}]' });
        select.value = 'hostile';
        calls.length = 0;
        const change = doc.fire('change', select);
        assertEqual(calls[0][2], 'hostile');
        assert(calls[0][3] === change, 'EVENT is the live event');

        const form = new FakeElement('form', { 'data-call-submit': '__iaMissing', 'data-prevent': '' });
        assert(doc.fire('submit', form).defaultPrevented, 'data-prevent stops a native submit even with no handler loaded');
        delete window.__iaOuter; delete window.__iaInner;
    }));

    it('chains built-ins with a list of argument lists', () => withDom(() => {
        const doc = fakeDocument();
        installInlineActions(doc);
        const modal = new FakeElement('div', { class: 'custom-toast-modal' });
        const btn = new FakeElement('button', { 'data-call': '$remove;$remember', 'data-args': '[[".custom-toast-modal"],["ia-test-key","yes"]]' }, modal);
        doc.fire('click', btn);
        assert(modal.removed);
        assertEqual(localStorage.getItem('ia-test-key'), 'yes');
    }));

    it('swaps a broken image to its fallback once, and hides an empty-fallback image every time', () => withDom(() => {
        const doc = fakeDocument();
        installInlineActions(doc);
        const avatar = new FakeImage('img', { 'data-fallback': '/initials.svg' });
        doc.fire('error', avatar);
        assert(avatar.src.endsWith('/initials.svg'), avatar.src);
        assert(!avatar.hasAttribute('data-fallback'), 'no loop if the fallback fails too');

        const preview = new FakeImage('img', { 'data-fallback': '' });
        doc.fire('error', preview);
        assertEqual(preview.style.display, 'none');
        preview.style.display = 'block';   // the editor shows it again for a new URL
        doc.fire('error', preview);
        assertEqual(preview.style.display, 'none', 'still hides after src changes');
    }));
    it('uses only an image URL as a fallback, and hides the image otherwise', () => withDom(() => {
        assertEqual(safeImageUrl('javascript:alert(1)'), null);
        assertEqual(safeImageUrl('data:text/html,<script>x</script>'), null);
        assert(safeImageUrl('https://example.com/a.png').startsWith('https://'));
        assert(safeImageUrl('data:image/svg+xml;utf8,<svg/>').startsWith('data:image/svg+xml'));
        const doc = fakeDocument();
        installInlineActions(doc);
        const img = new FakeImage('img', { 'data-fallback': 'javascript:alert(1)' });
        doc.fire('error', img);
        assertEqual(img.src, undefined, 'an unsafe fallback is never assigned');
        assertEqual(img.style.display, 'none');
    }));
});
