/**
 * Delegated stand-in for inline event-handler attributes (onclick="..."),
 * so the page can run under a Content Security Policy without
 * 'unsafe-inline' for scripts. Inline handlers are script; this module is
 * not inline, and reads only data from the markup.
 *
 * Markup:
 *   <button data-call="openThing" data-args="${callArgs(id, 2)}">
 *       click → window.openThing(id, 2), with `this` = the button
 *   data-call-change / data-call-input / data-call-submit /
 *   data-call-pointerdown / data-call-mouseenter / data-call-mouseleave
 *       the same for those events, with data-args-<event> for arguments
 *   data-stop      stop the event here (was `event.stopPropagation()`)
 *   data-prevent   preventDefault (was `return false` / `event.preventDefault()`)
 *
 * Arguments are JSON. THIS, VALUE and EVENT stand for the element, its
 * value and the event, resolved when the handler runs. Names starting with
 * `$` are built-ins below (navigation, closing a dialog); everything else
 * is a function on window, exactly what the inline handler called.
 *
 * Bubbling matches inline handlers: every [data-call] from the target up
 * runs, innermost first, until one has data-stop.
 */
import { escHtml } from './utils.js';

export const THIS = Object.freeze({ $: 'this' });
export const VALUE = Object.freeze({ $: 'value' });
export const EVENT = Object.freeze({ $: 'event' });

/** Arguments for data-args, escaped for a double-quoted attribute. */
export function callArgs(...args) {
    return escHtml(JSON.stringify(args)) || '[]';
}

const BUILTINS = {
    /** location.hash = route */
    $nav(route) { window.location.hash = String(route).replace(/^#/, ''); },
    /** location.href = url (same-origin documents only) */
    $go(url) {
        const u = new URL(String(url), window.location.href);
        if (u.origin === window.location.origin) window.location.href = u.href;
    },
    /** this.closest(sel).remove() */
    $remove(sel) { this.closest(sel)?.remove(); },
    /** this.closest(sel).parentElement.remove() */
    $removeParent(sel) { this.closest(sel)?.parentElement?.remove(); },
    /** this.closest(sel).style.display = 'none' */
    $hide(sel) { const el = this.closest(sel); if (el) el.style.display = 'none'; },
    /** location.reload() */
    $reload() { window.location.reload(); },
    /** localStorage.setItem(key, value) — "don't show again" buttons */
    $remember(key, value = 'true') { try { localStorage.setItem(String(key), String(value)); } catch { /* private mode */ } },
};

function resolveArg(arg, el, event) {
    if (arg && typeof arg === 'object' && !Array.isArray(arg) && Object.keys(arg).length === 1 && '$' in arg) {
        if (arg.$ === 'this') return el;
        if (arg.$ === 'value') return el.value;
        if (arg.$ === 'event') return event;
    }
    return arg;
}

function parseArgs(raw) {
    if (!raw) return [];
    try {
        const args = JSON.parse(raw);
        return Array.isArray(args) ? args : [args];
    } catch (err) {
        console.warn('[inline-actions] Bad data-args, calling with none:', raw, err);
        return [];
    }
}

/** Run one element's handler(s) for this event type. Several names may be chained with `;`. */
function run(el, type, event) {
    const attr = type === 'click' ? 'call' : `call${type[0].toUpperCase()}${type.slice(1)}`;
    const names = el.dataset[attr];
    if (!names) return;
    const argsAttr = type === 'click' ? 'args' : `args${type[0].toUpperCase()}${type.slice(1)}`;
    const argLists = el.dataset[argsAttr] ? parseArgs(el.dataset[argsAttr]) : [];
    const list = names.split(';').map(s => s.trim()).filter(Boolean);
    // One name: data-args is its argument list. Several: data-args is a list of lists.
    list.forEach((name, i) => {
        const args = (list.length === 1 ? argLists : (argLists[i] || [])).map(a => resolveArg(a, el, event));
        const fn = name.startsWith('$') ? BUILTINS[name] : window[name];
        if (typeof fn !== 'function') {
            console.warn(`[inline-actions] No handler "${name}" for ${type}.`);
            return;
        }
        try {
            // Inline `window.fn()` ran with this = window (native window.open needs it); built-ins act on the element.
            fn.apply(name.startsWith('$') ? el : window, args);
        } catch (err) {
            console.error(`[inline-actions] ${name} failed:`, err);
        }
    });
}

function onBubbling(event) {
    const type = event.type;
    const attr = type === 'click' ? 'data-call' : `data-call-${type}`;
    for (let el = event.target instanceof Element ? event.target : event.target?.parentElement; el; el = el.parentElement) {
        if (!el.hasAttribute(attr)) continue;
        if (el.matches(':disabled')) break;
        if (el.hasAttribute('data-prevent')) event.preventDefault();
        run(el, type, event);
        if (el.hasAttribute('data-stop')) {
            event.stopPropagation();
            break;
        }
    }
}

// mouseenter/mouseleave don't bubble: catch them on the way down and act
// only for the element the pointer actually entered or left.
function onTargetOnly(event) {
    const el = event.target;
    if (el instanceof Element && el.hasAttribute(`data-call-${event.type}`)) run(el, event.type, event);
}

/**
 * The placeholder avatar for a name: its first letter on a dark tile, as an
 * inline SVG. The letter is URI-encoded, so it cannot leave the <text> node.
 */
export function initialAvatarUrl(name) {
    const letter = encodeURIComponent(Array.from(String(name ?? '').trim())[0] || '?');
    return 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2232%22 height=%2232%22 viewBox=%220 0 32 32%22%3E'
        + '%3Crect fill=%22%232c3e50%22 width=%2232%22 height=%2232%22/%3E'
        + '%3Ctext x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.35em%22 fill=%22%23fff%22 font-family=%22Arial%22 font-size=%2214%22%3E'
        + letter + '%3C/text%3E%3C/svg%3E';
}

const installedOn = new WeakSet();

export function installInlineActions(doc = globalThis.document) {
    if (!doc?.addEventListener || installedOn.has(doc)) return;
    installedOn.add(doc);
    for (const type of ['click', 'change', 'input', 'submit', 'pointerdown']) doc.addEventListener(type, onBubbling);
    for (const type of ['mouseenter', 'mouseleave']) doc.addEventListener(type, onTargetOnly, true);
    // <img data-fallback-initial="A">: swap once to the letter avatar for A (was
    // onerror="this.onerror=null;this.src=..."). Only the letter comes from markup, never a URL.
    // <img data-fallback="">: hide on every failure, as onerror="this.style.display='none'" did, so an
    // image whose src is changed later (an avatar preview) still hides when the new one fails.
    doc.addEventListener('error', event => {
        const img = event.target;
        if (!(img instanceof HTMLImageElement)) return;
        if (img.hasAttribute('data-fallback-initial')) {
            const letter = img.getAttribute('data-fallback-initial');
            img.removeAttribute('data-fallback-initial');   // once: no loop if the fallback fails too
            img.src = initialAvatarUrl(letter);
        } else if (img.hasAttribute('data-fallback')) {
            img.style.display = 'none';                     // hide, every time
        }
    }, true);
}

installInlineActions();

export default { callArgs, THIS, VALUE, EVENT, installInlineActions, initialAvatarUrl };
