'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const logic = import('../patches/client/StorageShortcutLogic.mjs');

test('storage shortcut opens, focuses, then closes through the native callback', async () => {
    const { activateStorage } = await logic;
    const calls = [];
    const storage = { _host: { focus: () => calls.push('dom-focus') },
        focus: () => calls.push('focus'), onClosePressed: () => calls.push('close') };
    let open = false;
    let top = false;
    const run = () => activateStorage({ storage, visible: () => open,
        frontmost: () => top, open: () => { calls.push('open'); return true; } });
    assert.equal(run(), true);
    open = true;
    assert.equal(run(), true);
    top = true;
    assert.equal(run(), true);
    assert.deepEqual(calls, ['open', 'focus', 'dom-focus', 'close']);
});

test('storage shortcut does not remove the window without a server close callback', async () => {
    const { activateStorage } = await logic;
    assert.equal(activateStorage({ storage: { focus() {} }, visible: () => true,
        frontmost: () => true, open: () => true }), false);
});

test('shortcut recording accepts combinations and leaves Escape for cancellation', async () => {
    const { shortcutFromEvent, matchesShortcut } = await logic;
    const key = shortcutFromEvent({ code: 'KeyK', ctrlKey: true, altKey: false, shiftKey: true });
    assert.deepEqual(key, { code: 'KeyK', ctrl: true, alt: false, shift: true });
    assert.equal(matchesShortcut(key, { code: 'KeyK', ctrlKey: true, altKey: false, shiftKey: true }), true);
    assert.equal(matchesShortcut(key, { code: 'KeyK', ctrlKey: false, altKey: false, shiftKey: true }), false);
    assert.equal(matchesShortcut(key, { code: 'KeyK', ctrlKey: true, shiftKey: true, repeat: true }), false);
    assert.equal(shortcutFromEvent({ code: 'Escape' }), null);
    assert.equal(shortcutFromEvent({ code: 'ControlLeft', ctrlKey: true }), null);
});
