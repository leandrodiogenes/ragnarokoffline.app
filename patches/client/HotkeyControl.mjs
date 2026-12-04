// Shared recorder and editor for native windows. The owning window decides what
// the shortcut does and where its controls belong in the layout.
const MODIFIERS = new Set(['AltLeft', 'AltRight', 'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight']);
const STYLE = `
button.hk-record,button.hk-clear{height:28px;padding:0 9px;border:1px solid;border-radius:5px;cursor:pointer;font:11px Tahoma,Arial,sans-serif}
button.hk-record{font-family:Consolas,monospace}
button.hk-record[data-hotkey-theme="light"],button.hk-clear[data-hotkey-theme="light"]{background:#fff;border-color:#a8b3c7;color:#26354e}
button.hk-record[data-hotkey-theme="light"]:hover,button.hk-clear[data-hotkey-theme="light"]:hover{background:#e5ecfa;border-color:#5f84c8}
button.hk-record[data-hotkey-theme="light"].rec{background:#fff3d6;border-color:#b88b3d;color:#5a4116}
button.hk-record[data-hotkey-theme="dark"],button.hk-clear[data-hotkey-theme="dark"]{background:#2b2f37;border-color:#4a4d55;color:#e9e2d2}
button.hk-record[data-hotkey-theme="dark"]:hover,button.hk-clear[data-hotkey-theme="dark"]:hover{border-color:#8f7748}
button.hk-record[data-hotkey-theme="dark"].rec{background:#3a2f1a;border-color:#e2c46c;color:#ffe3a3}
`;

let active = null;
let installed = false;

export function normalizeHotkey(value) {
    return value && typeof value.code === 'string' && /^[A-Za-z0-9]+$/.test(value.code)
        ? { code: value.code, alt: !!value.alt, ctrl: !!value.ctrl, shift: !!value.shift }
        : null;
}

export function hotkeyFromEvent(event) {
    if (!event.code || event.code === 'Escape' || event.metaKey || MODIFIERS.has(event.code)) return null;
    return normalizeHotkey({ code: event.code, alt: event.altKey, ctrl: event.ctrlKey, shift: event.shiftKey });
}

export function matchesHotkey(key, event) {
    return Boolean(key && !event.repeat && !event.metaKey && event.code === key.code &&
        !!event.altKey === key.alt && !!event.ctrlKey === key.ctrl && !!event.shiftKey === key.shift);
}

export function sameHotkey(a, b) {
    return Boolean(a && b && a.code === b.code && a.alt === b.alt && a.ctrl === b.ctrl && a.shift === b.shift);
}

export function hotkeyLabel(value, empty = 'Nenhum atalho') {
    const key = normalizeHotkey(value);
    if (!key) return empty;
    const name = key.code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ');
    return [key.ctrl && 'Ctrl', key.alt && 'Alt', key.shift && 'Shift', name].filter(Boolean).join('+');
}

export function hotkeyTyping(event) {
    const target = event.composedPath?.()[0] || event.target;
    return !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
}

export function isRecordingHotkey() { return Boolean(active); }

export function installHotkeyCapture() {
    if (installed) return;
    installed = true;
    window.addEventListener('keydown', event => {
        if (!active || event.isComposing) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.repeat || MODIFIERS.has(event.code)) return;
        const control = active;
        active = null;
        const key = hotkeyFromEvent(event);
        if (key) control.set(key); // Escape cancels without changing the saved key.
        control.refresh();
    }, true);
}

// root is the window's ShadowRoot; the host supplies its own label and layout.
export function mountHotkeyControl({ root, record, clear, get, set, theme = 'dark', emptyLabel = 'nenhum' }) {
    if (!root || !record || !clear || !['light', 'dark'].includes(theme)) throw new TypeError('HotkeyControl: invalid mount');
    if (!root.querySelector('style[data-hotkey-control]')) {
        const style = document.createElement('style');
        style.dataset.hotkeyControl = '';
        style.textContent = STYLE;
        root.appendChild(style);
    }
    record.classList.add('hk-record');
    clear.classList.add('hk-clear');
    record.dataset.hotkeyTheme = clear.dataset.hotkeyTheme = theme;
    const control = {
        set,
        refresh() {
            record.textContent = active === control ? 'Aperte a combinação…' : hotkeyLabel(get(), emptyLabel);
            record.classList.toggle('rec', active === control);
        },
        cancel() { if (active === control) { active = null; control.refresh(); } },
    };
    record.addEventListener('click', event => {
        event.stopPropagation();
        const previous = active;
        active = active === control ? null : control;
        previous?.refresh();
        control.refresh();
    });
    clear.addEventListener('click', event => {
        event.stopPropagation();
        const previous = active;
        active = null;
        previous?.refresh();
        set(null);
        control.refresh();
    });
    control.refresh();
    return control;
}
