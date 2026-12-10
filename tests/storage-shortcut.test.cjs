'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const logic = import('../patches/client/StorageShortcutLogic.mjs');
const hotkeys = import('../patches/client/HotkeyControl.mjs');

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

test('storage shortcut reopens the last page', async () => {
    const { storageCommand } = await logic;
    assert.equal(storageCommand({ stLastPage: () => 4 }), '@kafrapage 4');
    assert.equal(storageCommand({ stLastPage: () => 1 }), '@storage');
    assert.equal(storageCommand({}), '@storage');
    assert.equal(storageCommand(null), '@storage');
});

test('storage shortcut does not remove the window without a server close callback', async () => {
    const { activateStorage } = await logic;
    assert.equal(activateStorage({ storage: { focus() {} }, visible: () => true,
        frontmost: () => true, open: () => true }), false);
});

test('shortcut recording accepts combinations and leaves Escape for cancellation', async () => {
    const { hotkeyFromEvent, matchesHotkey } = await hotkeys;
    const key = hotkeyFromEvent({ code: 'KeyK', ctrlKey: true, altKey: false, shiftKey: true });
    assert.deepEqual(key, { code: 'KeyK', ctrl: true, alt: false, shift: true });
    assert.equal(matchesHotkey(key, { code: 'KeyK', ctrlKey: true, altKey: false, shiftKey: true }), true);
    assert.equal(matchesHotkey(key, { code: 'KeyK', ctrlKey: false, altKey: false, shiftKey: true }), false);
    assert.equal(matchesHotkey(key, { code: 'KeyK', ctrlKey: true, shiftKey: true, repeat: true }), false);
    assert.equal(hotkeyFromEvent({ code: 'Escape' }), null);
    assert.equal(hotkeyFromEvent({ code: 'ControlLeft', ctrlKey: true }), null);
});
