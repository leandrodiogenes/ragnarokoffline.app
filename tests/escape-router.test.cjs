'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

global.document = Object.assign(global.document || {}, { documentElement: null });
global.window = Object.assign(global.window || {}, { innerWidth: 1920, innerHeight: 1080, addEventListener() {} });
global.getComputedStyle = host => ({
    display: host.style.display || 'block',
    visibility: host.style.visibility || 'visible',
    zIndex: host.style.zIndex || '50',
});
const routerModule = import('../patches/client/EscapeRouter.mjs');

let ordinal = 0;
function host(z = 50) {
    const position = ++ordinal;
    return {
        style: { display: '', zIndex: String(z) }, isConnected: true,
        getBoundingClientRect() { return { left: 10, top: 10, right: 210, bottom: 110, width: 200, height: 100 }; },   // na tela (#439)
        compareDocumentPosition(other) { return position < other.position ? 4 : 2; },
        position,
    };
}
function fixture(createEscapeRouter) {
    const calls = [];
    const menu = { name: 'Escape', __active: true, _host: host(), onKeyDown() {
        calls.push('menu');
        this._host.style.display = this._host.style.display === 'none' ? '' : 'none';
    } };
    menu._host.style.display = 'none';
    const components = { Escape: menu };
    let popup = null;
    let focused = null;
    let plugins = [];
    const handle = createEscapeRouter({
        components: () => components, pluginWindows: () => plugins,
        popup: () => popup, focused: () => focused,
    });
    const press = (repeat = false) => {
        const event = { key: 'Escape', which: 27, repeat, preventDefault() { calls.push('prevent'); },
            stopImmediatePropagation() { calls.push('stop'); } };
        handle(event);
    };
    return { calls, components, menu, press, handle, setPopup: x => { popup = x; },
        setFocused: x => { focused = x; }, setPlugins: x => { plugins = x; } };
}
function windowComponent(name, z, calls) {
    return { name, __active: true, needFocus: true, _host: host(z),
        onKeyDown() { calls.push(name); this.__active = false; } };
}

test('each press closes only the frontmost window, then opens the menu', async () => {
    const { createEscapeRouter } = await routerModule;
    const f = fixture(createEscapeRouter);
    f.components.InventoryV3 = windowComponent('InventoryV3', 51, f.calls);
    f.components.EquipmentV4 = windowComponent('EquipmentV4', 52, f.calls);
    f.press(); f.press(); f.press();
    assert.deepEqual(f.calls.filter(x => !['prevent', 'stop'].includes(x)),
        ['EquipmentV4', 'InventoryV3', 'menu']);
    assert.equal(f.menu._host.style.display, '');
});

test('the quick slot bar is HUD: Escape opens the menu and leaves it alone', async () => {
    const { createEscapeRouter } = await routerModule;
    const f = fixture(createEscapeRouter);
    f.components.QuickSlot = windowComponent('QuickSlot', 82, f.calls);
    f.press();
    assert.deepEqual(f.calls.filter(x => !['prevent', 'stop'].includes(x)), ['menu']);
    assert.equal(f.components.QuickSlot.__active, true);
});

test('frontmost lookup uses the same order as Escape, including plugin windows', async () => {
    const { createEscapeRouter } = await routerModule;
    const f = fixture(createEscapeRouter);
    const storage = windowComponent('StorageV3', 51, f.calls);
    f.components.StorageV3 = storage;
    assert.equal(f.handle.frontmost(), storage);
    f.components.Inventory = windowComponent('Inventory', 52, f.calls);
    assert.equal(f.handle.frontmost(), f.components.Inventory);
    f.setPlugins([{ host: host(9000), isOpen: () => true, close() {} }]);
    assert.equal(f.handle.frontmost(), undefined);
    f.setPopup({ isOpen: () => true });
    assert.equal(f.handle.frontmost(), null);
});

test('a popup and a plugin window each take one press', async () => {
    const { createEscapeRouter } = await routerModule;
    const f = fixture(createEscapeRouter);
    let open = true;
    f.setPopup({ isOpen: () => open, close() { open = false; f.calls.push('popup'); } });
    f.setPlugins([{ host: host(9000), isOpen: () => true, close() { f.calls.push('plugin'); } }]);
    f.press(); f.press();
    assert.deepEqual(f.calls.filter(x => ['popup', 'plugin', 'menu'].includes(x)), ['popup', 'plugin']);
});

test('hidden windows and persistent HUD do not block the menu', async () => {
    const { createEscapeRouter } = await routerModule;
    const f = fixture(createEscapeRouter);
    f.components.Inventory = windowComponent('Inventory', 100, f.calls);
    f.components.Inventory._host.style.display = 'none';
    f.components.ChatBox = windowComponent('ChatBox', 200, f.calls);
    f.components.ChatBox.getRoot = () => ({ contains: () => false });
    f.components.ShortCut = windowComponent('ShortCut', 300, f.calls);
    f.components.MapName = windowComponent('MapName', 301, f.calls);
    f.components.JoystickUI = windowComponent('JoystickUI', 302, f.calls);
    f.components['ChatBox:tab:1'] = windowComponent('ChatBox:tab:1', 303, f.calls);
    f.press();
    assert.deepEqual(f.calls.filter(x => ['menu', 'ShortCut', 'MapName', 'JoystickUI', 'ChatBox:tab:1'].includes(x)), ['menu']);
});

test('the skill and item hotbar stays open while another window closes', async () => {
    const { createEscapeRouter } = await routerModule;
    const f = fixture(createEscapeRouter);
    f.components.ShortCut = windowComponent('ShortCut', 300, f.calls);
    f.components.Inventory = windowComponent('Inventory', 51, f.calls);
    f.press();
    assert.deepEqual(f.calls.filter(x => ['ShortCut', 'Inventory', 'menu'].includes(x)), ['Inventory']);
    assert.equal(f.components.ShortCut.__active, true);
});

test('the separate shortcuts and macros window closes through its X button', async () => {
    const { createEscapeRouter } = await routerModule;
    const f = fixture(createEscapeRouter);
    const shortcuts = windowComponent('ShortCuts', 80, f.calls);
    shortcuts.getRoot = () => ({ querySelector: () => ({ click() {
        f.calls.push('shortcuts-X');
        shortcuts._host.style.display = 'none';
    } }) });
    f.components.ShortCuts = shortcuts;
    f.components.ShortCut = windowComponent('ShortCut', 300, f.calls);
    f.press();
    assert.deepEqual(f.calls.filter(x => ['ShortCut', 'shortcuts-X'].includes(x)), ['shortcuts-X']);
});

test('a modal owns Escape ahead of an ordinary window', async () => {
    const { createEscapeRouter } = await routerModule;
    const f = fixture(createEscapeRouter);
    f.components.Inventory = windowComponent('Inventory', 100, f.calls);
    f.components.NpcBox = windowComponent('NpcBox', 50, f.calls);
    f.components.NpcBox.mouseMode = 2;
    f.press();
    assert.deepEqual(f.calls.filter(x => ['NpcBox', 'Inventory'].includes(x)), ['NpcBox']);
});

test('an open menu closes before an underlying window', async () => {
    const { createEscapeRouter } = await routerModule;
    const f = fixture(createEscapeRouter);
    f.components.Inventory = windowComponent('Inventory', 51, f.calls);
    f.menu._host.style.display = '';
    f.menu._host.style.zIndex = '52';
    f.press();
    assert.deepEqual(f.calls.filter(x => ['menu', 'Inventory'].includes(x)), ['menu']);
});

test('a focused chat input owns Escape before windows', async () => {
    const { createEscapeRouter } = await routerModule;
    const f = fixture(createEscapeRouter);
    const active = { matches: () => true };
    f.components.ChatBox = { name: 'ChatBox', __active: true, getRoot: () => ({ contains: x => x === active }),
        onKeyDown() { f.calls.push('chat'); } };
    f.components.Inventory = windowComponent('Inventory', 60, f.calls);
    f.setFocused(active);
    f.press();
    assert.deepEqual(f.calls.filter(x => ['chat', 'Inventory'].includes(x)), ['chat']);
});

test('outside the map the router does not consume Escape', async () => {
    const { createEscapeRouter } = await routerModule;
    const f = fixture(createEscapeRouter);
    f.menu.__active = false;
    f.press();
    assert.deepEqual(f.calls, []);
});

test('holding Escape does not close another window', async () => {
    const { createEscapeRouter } = await routerModule;
    const f = fixture(createEscapeRouter);
    f.components.Inventory = windowComponent('Inventory', 51, f.calls);
    f.components.Equipment = windowComponent('Equipment', 52, f.calls);
    f.press();
    f.press(true);
    assert.deepEqual(f.calls.filter(x => ['Inventory', 'Equipment'].includes(x)), ['Equipment']);
});

test('menu requests use the installed Escape route', async () => {
    const { installEscapeRouter, pressEscape } = await routerModule;
    const f = fixture(() => () => {});
    const menu = f.menu;
    global.window = { addEventListener(type, handler, capture) {
        assert.equal(type, 'keydown');
        assert.equal(capture, true);
        this.handler = handler;
    } };
    global.document = { activeElement: null };
    installEscapeRouter({ components: () => f.components, pluginWindows: () => [], popup: () => null,
        focused: () => null });
    assert.equal(pressEscape(), true);
    assert.equal(menu._host.style.display, '');
});
