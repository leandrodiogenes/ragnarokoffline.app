// One Escape press has one owner. Installed before GameEngine appends its UI,
// so this capture listener runs before the client components' key listeners.
// Keep the selection logic here; windows only supply their own close action.

const PERSISTENT = new Set([
    'BasicInfo', 'ChatBox', 'ShortCut', 'MiniMap', 'MobileUI', 'Navigation',
    'StatusIcons', 'Announce', 'EntitySignboard', 'EntityRoom', 'PvPCount',
    'PvPTimer', 'PCGoldTimer', 'MemorialDungeon', 'CashShopIcon',
    'MapName', 'JoystickUI',
    // Barra de 2 slots ao lado da barra de atalhos (veio no merge de 2026-12): é HUD, o Esc a removia até o próximo mapa (#1364).
    'QuickSlot',
    // Contador de quadros: é HUD. Contava como janela e o 1º Esc de cada mapa o removia em vez de abrir o menu (#439).
    'FPS',
]);

function shown(component) {
    const host = component?._host;
    const style = host?.isConnected ? getComputedStyle(host) : null;
    return Boolean(component?.__active && host?.isConnected &&
        host.style.display !== 'none' && style.display !== 'none' &&
        style.visibility !== 'hidden');
}

// Ativa e sem display:none, mas que o jogador não vê: fora da tela (posição gravada errada), tamanho zero ou transparente.
// Antes ela ganhava o Esc e o menu só abria no Esc seguinte. O host de alguns componentes mede 0x0 e o desenho fica nos
// filhos do shadow root: conta a maior área entre o host e os filhos diretos.
function onScreen(host) {
    if (!host?.isConnected) return false;
    const vw = window.innerWidth, vh = window.innerHeight;
    // Host, filhos do shadow root e os netos: janela clássica com o corpo em position:absolute (Habilidades, Clã) tem host
    // e .ui-component-root 0x0, e só o filho de dentro tem tamanho.
    const tops = [...(host.shadowRoot?.children || [])];
    const boxes = [host, ...tops, ...tops.flatMap(el => [...(el.children || [])])].map(el => el.getBoundingClientRect?.()).filter(Boolean);
    const seen = boxes.some(r => r.width >= 4 && r.height >= 4 && r.right > 0 && r.bottom > 0 && r.left < vw && r.top < vh);
    if (!seen) return false;
    for (let el = host; el && el !== document.documentElement; el = el.parentElement) {
        if (Number(getComputedStyle(el).opacity) === 0) return false;
    }
    return true;
}

// Diagnóstico (#439): os últimos Esc em localStorage.EscDiag e em globalThis.__escDiag(). Cada linha diz o que fechou ou pulou.
function describe(entry) {
    const host = entry.host, r = host?.getBoundingClientRect?.();
    const name = entry.component?.name || (host?.dataset?.plugin ? `plugin:${host.dataset.plugin}/${host.dataset.window}` : 'camada');
    return { name, rect: r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null };
}
function remember(action, entry, extra = {}) {
    try {
        const list = JSON.parse(localStorage.getItem('EscDiag') || '[]');
        list.push({ t: new Date().toISOString(), action, ...(entry ? describe(entry) : {}), ...extra });
        localStorage.setItem('EscDiag', JSON.stringify(list.slice(-30)));
    } catch { /* sem localStorage */ }
}
globalThis.__escDiag = () => JSON.parse(localStorage.getItem('EscDiag') || '[]');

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
        // Quem o jogador não vê sai da disputa, com registro no diagnóstico (uma vez por janela e posição).
        const visible = list.filter(entry => {
            if (onScreen(entry.host)) return true;
            const d = describe(entry), key = `${d.name}@${d.rect}`;
            if (!skipped.has(key)) {
                skipped.add(key);
                remember('pulou (não aparece na tela)', entry);
                console.warn('[EscapeRouter] Esc ignorou uma janela que não aparece na tela:', d);
                // Aviso na tela com o nome (#439): é por ele que se acha quem deixou a janela aberta sem aparecer.
                import('UI/Components/CacadasWindow/CacadasShared.js')
                    .then(m => m.screenToast?.({ icon: '⎋', title: 'Esc ignorou uma janela invisível', text: `${d.name}${d.rect ? ` · ${d.rect.join(', ')}` : ''}` }))
                    .catch(() => {});
            }
            return false;
        });
        return visible.sort(order);
    };
    const skipped = new Set();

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
            if (top) { remember('fechou', top); top.close(event); }
            else { remember(shown(menu) ? 'fechou o menu' : 'abriu o menu'); menu.onKeyDown(event); }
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

// A janela que o Esc fecharia agora (escopo window:X do hub de atalhos, #562).
export function frontmostComponent() {
    return installedHandler?.frontmost() || null;
}

// Agent/plugin menu requests go through the same decision as a physical Esc.
export function pressEscape() {
    if (!installedHandler) return false;
    installedHandler({ key: 'Escape', which: 27, target: document.activeElement,
        preventDefault() {}, stopImmediatePropagation() {} });
    return true;
}
