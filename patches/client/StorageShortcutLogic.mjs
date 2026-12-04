// Keep the keyboard action independent of the Storage UI so it is easy to verify.
const MODIFIERS = new Set(['AltLeft', 'AltRight', 'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight']);

export function shortcutFromEvent(event) {
    if (!event.code || event.code === 'Escape' || event.metaKey || MODIFIERS.has(event.code)) return null;
    return { code: event.code, alt: !!event.altKey, ctrl: !!event.ctrlKey, shift: !!event.shiftKey };
}

export function matchesShortcut(key, event) {
    return Boolean(key && !event.repeat && !event.metaKey && event.code === key.code &&
        !!event.altKey === key.alt && !!event.ctrlKey === key.ctrl && !!event.shiftKey === key.shift);
}

export function activateStorage({ storage, visible, frontmost, open }) {
    if (!storage || !visible(storage)) return open();
    if (!frontmost(storage)) {
        storage.focus();
        const host = storage._host;
        if (host) {
            host.tabIndex = -1;
            host.focus?.({ preventScroll: true });
        }
        return true;
    }
    if (typeof storage.onClosePressed !== 'function') return false;
    storage.onClosePressed();
    return true;
}
