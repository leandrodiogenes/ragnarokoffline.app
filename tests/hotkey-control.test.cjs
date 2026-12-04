'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const hotkeys = import('../patches/client/HotkeyControl.mjs');

function button() {
    const classes = new Set();
    const listeners = {};
    return { dataset: {}, textContent: '',
        classList: { add: name => classes.add(name), toggle(name, on) { if (on) classes.add(name); else classes.delete(name); }, contains: name => classes.has(name) },
        addEventListener(type, fn) { listeners[type] = fn; },
        click() { listeners.click({ stopPropagation() {} }); },
    };
}

test('shared editor records and clears a dark or light shortcut; Escape cancels', async () => {
    const { installHotkeyCapture, mountHotkeyControl } = await hotkeys;
    const listeners = {};
    global.window = { addEventListener(type, fn) { listeners[type] = fn; } };
    global.document = { createElement: () => ({ dataset: {}, textContent: '' }) };
    const styles = [];
    const root = { querySelector: () => styles[0] || null, appendChild: style => styles.push(style) };
    let darkKey = null, lightKey = null;
    const darkRecord = button(), darkClear = button(), lightRecord = button(), lightClear = button();
    const dark = mountHotkeyControl({ root, record: darkRecord, clear: darkClear, get: () => darkKey,
        set: value => { darkKey = value; }, theme: 'dark' });
    const light = mountHotkeyControl({ root, record: lightRecord, clear: lightClear, get: () => lightKey,
        set: value => { lightKey = value; }, theme: 'light' });
    assert.equal(styles.length, 1);
    assert.equal(darkRecord.dataset.hotkeyTheme, 'dark');
    assert.equal(lightRecord.dataset.hotkeyTheme, 'light');
    installHotkeyCapture();
    const press = (code, extra = {}) => listeners.keydown({ code, ...extra,
        preventDefault() {}, stopImmediatePropagation() {} });
    darkRecord.click();
    press('Escape');
    assert.equal(darkKey, null);
    darkRecord.click();
    press('ControlLeft', { ctrlKey: true });
    assert.equal(darkRecord.classList.contains('rec'), true);
    press('KeyK', { ctrlKey: true });
    assert.deepEqual(darkKey, { code: 'KeyK', alt: false, ctrl: true, shift: false });
    assert.equal(darkRecord.textContent, 'Ctrl+K');
    lightRecord.click();
    press('KeyL', { altKey: true });
    assert.equal(lightRecord.textContent, 'Alt+L');
    lightClear.click();
    assert.equal(lightKey, null);
    assert.equal(lightRecord.textContent, 'nenhum');
    darkRecord.click();
    lightClear.click();
    assert.equal(darkRecord.classList.contains('rec'), false);
    dark.cancel(); light.cancel();
});
