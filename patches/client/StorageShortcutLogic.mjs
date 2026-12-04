// Keep the storage action independent of its editor so focus behavior can be verified.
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
