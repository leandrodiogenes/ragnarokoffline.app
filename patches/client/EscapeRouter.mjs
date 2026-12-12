// One Escape press has one owner. Installed before GameEngine appends its UI,
// so this capture listener runs before the client components' key listeners.
// Keep the selection logic here; windows only supply their own close action.

const PERSISTENT = new Set([
    'BasicInfo', 'ChatBox', 'ShortCut', 'MiniMap', 'MobileUI', 'Navigation',
    'StatusIcons', 'Announce', 'EntitySignboard', 'EntityRoom', 'PvPCount',
    'PvPTimer', 'PCGoldTimer', 'MemorialDungeon', 'CashShopIcon',
    'MapName', 'JoystickUI',
]);

function shown(component) {
    const host = component?._host;
    const style = host?.isConnected ? getComputedStyle(host) : null;
    return Boolean(component?.__active && host?.isConnected &&
        host.style.display !== 'none' && style.display !== 'none' &&
        style.visibility !== 'hidden');
}

function isWindow(component) {
    if (!shown(component) || component.name === 'Escape') return false;
    if (component.escapeManaged === false) return false;
    if (component.escapeManaged === true) return true;
    if (component.needFocus === false && component.name !== 'SkillTargetSelection') return false;
    return !PERSISTENT.has(component.name) && !/^(BasicInfo|MiniMap|ChatBox:)/.test(component.name);
}

function order(a, b) {
    if (a.priority !== b.priority) return b.priority - a.priority;
    const za = Number.parseInt(getComputedStyle(a.host).zIndex, 10) || 0;
    const zb = Number.parseInt(getComputedStyle(b.host).zIndex, 10) || 0;
    if (za !== zb) return zb - za;
    // At equal z-index the later DOM sibling is painted on top.
    if (a.host === b.host) return 0;
    return a.host.compareDocumentPosition(b.host) & 4 ? 1 : -1;
}

export function createEscapeRouter({ components, pluginWindows, popup, focused }) {
    const candidates = () => {
        const list = [];
        const menu = components().Escape;
        if (shown(menu)) list.push({ component: menu, host: menu._host, priority: 0, close: event => menu.onKeyDown(event) });
        for (const component of Object.values(components())) {
            if (!isWindow(component)) continue;
            list.push({ component, host: component._host, priority: component.mouseMode === 2 ? 1 : 0, close(event) {
                if (typeof component.escapeAction === 'function') component.escapeAction(event);
                else if (component.name === 'Trade') component.getRoot()?.querySelector('.cancel')?.click();
                else if (component.name === 'ShortCuts') component.getRoot()?.querySelector('.close')?.click();
                else if (component.name === 'ChatRoom' || component.name === 'ChatBoxSettings') component.remove();
                else if (component.name === 'InputBox') component.remove();
                else if (typeof component.onKeyDown === 'function') component.onKeyDown(event);
                else if (typeof component.close === 'function') component.close();
                else component.remove();
            } });
        }
        for (const win of pluginWindows()) {
            if (win.isOpen()) list.push({ host: win.host, priority: 0, close: event => win.close(event) });
        }
        return list.sort(order);
    };

    function onEscape(event) {
        if (event.key !== 'Escape' || event.isComposing) return;
        const menu = components().Escape;
        if (!menu?.__active || !menu._host?.isConnected) return; // Login and character select keep their own keys.
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.repeat) return; // Holding Esc is still one physical press.
        try {
            // Camadas flutuantes fora das janelas (tooltip fixado, #371): cada uma fecha com um Esc.
            for (const layer of globalThis.__escapeLayers || []) {
                if (layer.isOpen?.()) { layer.close(); return; }
            }
            const contextMenu = popup();
            if (contextMenu?.isOpen()) {
                contextMenu.close();
                return;
            }
            const active = focused();
            const persistentInput = ['ChatBox', 'ShortCuts'].map(name => components()[name]).find(component =>
                active && component?.__active && component.getRoot()?.contains(active) &&
                (active.matches?.('input, textarea') || active.isContentEditable));
            if (persistentInput) {
                persistentInput.onKeyDown(event);
                return;
            }
            const top = candidates()[0];
            if (top) top.close(event);
            else menu.onKeyDown(event);
        } catch (error) {
            console.error('[EscapeRouter] Could not close the active window', error);
        }
    }
    onEscape.frontmost = () => popup()?.isOpen() ? null : candidates()[0]?.component;
    return onEscape;
}

let installedHandler = null;
export function installEscapeRouter(deps) {
    if (installedHandler) return;
    installedHandler = createEscapeRouter(deps);
    window.addEventListener('keydown', installedHandler, true);
}

export function isFrontmost(component) {
    return Boolean(component && installedHandler?.frontmost() === component);
}

// Agent/plugin menu requests go through the same decision as a physical Esc.
export function pressEscape() {
    if (!installedHandler) return false;
    installedHandler({ key: 'Escape', which: 27, target: document.activeElement,
        preventDefault() {}, stopImmediatePropagation() {} });
    return true;
}
