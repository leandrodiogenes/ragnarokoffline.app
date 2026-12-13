import Preferences from 'Core/Preferences.js';
import { hotkeyTyping, matchesHotkey, mountHotkeyControl, normalizeHotkey } from './HotkeyControl.mjs';
import { activateStorage } from './StorageShortcutLogic.mjs';

const preferences = Preferences.get('StorageShortcut', { key: null }, 1.0);
const STYLE = `
#Storage .st-key-open{flex:0 0 26px;width:26px;height:22px;padding:0;border:1px solid var(--ui-line-2);border-radius:5px;background:var(--ui-panel);color:var(--ui-ac);cursor:pointer;font:calc(var(--ui-fs) + 3px)/20px var(--ui-font)}
#Storage .titlebar > .st-key-open{position:absolute;top:5px;right:8px}
#Storage .st-key-open:hover{background:var(--ui-bg)}
#Storage .st-key-panel{position:absolute;top:32px;right:8px;z-index:110;width:232px;padding:11px;background:var(--ui-panel);border:1px solid var(--ui-ac);border-radius:7px;box-shadow:0 6px 18px #0005;color:var(--ui-tx);font:calc(var(--ui-fs) - 1px)/1.4 var(--ui-font)}
#Storage .st-key-panel[hidden]{display:none!important}
#Storage .st-key-panel strong{display:block;margin-bottom:5px}
#Storage .st-key-panel p{margin:0 0 9px;color:var(--ui-tx-2)}
#Storage .st-key-actions{display:flex;gap:6px}
#Storage .st-key-record{flex:1;font-family:var(--ui-mono)}
#Storage .st-key-close{height:28px;padding:0 7px;border:1px solid var(--ui-line-2);border-radius:5px;background:var(--ui-panel);color:var(--ui-tx);cursor:pointer}
#Storage .st-key-close:hover{background:var(--ui-bg);border-color:var(--ui-ac)}
`;

let installed = false;
let lastOpen = 0;
let key = normalizeHotkey(preferences.key);

export function attachStorageShortcutUI(storage) {
    const root = storage.getRoot();
    const title = root?.querySelector('#Storage .titlebar');
    const body = root?.querySelector('#Storage');
    if (!title || !body || root.querySelector('.st-key-open')) return;

    const style = document.createElement('style');
    style.textContent = STYLE;
    root.appendChild(style);
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'st-key-open';
    trigger.title = 'Configurar atalho do storage';
    trigger.setAttribute('aria-label', trigger.title);
    trigger.textContent = '⌨';
    const actions = title.querySelector('.sp-tb');
    const run = actions?.querySelector('.sp-tbb');
    if (run) actions.insertBefore(trigger, run);
    else title.appendChild(trigger); // Classic storage has no action bar or titlebar close button.
    trigger.addEventListener('mousedown', event => event.stopPropagation());

    const panel = document.createElement('div');
    panel.className = 'st-key-panel';
    panel.hidden = true;
    panel.innerHTML = '<strong>Atalho do storage</strong><p>Clique em Gravar e aperte uma tecla ou combinação com Ctrl, Alt ou Shift. Esc cancela. O atalho fica salvo neste computador.</p><div class="st-key-actions"><button type="button" class="st-key-record"></button><button type="button" class="st-key-clear">Limpar</button><button type="button" class="st-key-close" aria-label="Fechar configuração">×</button></div>';
    body.appendChild(panel);
    panel.addEventListener('mousedown', event => event.stopPropagation());
    const control = mountHotkeyControl({
        root,
        record: panel.querySelector('.st-key-record'),
        clear: panel.querySelector('.st-key-clear'),
        get: () => key,
        set(value) { key = value; preferences.key = value; preferences.save?.(); },
        theme: 'light',
        emptyLabel: 'Nenhum atalho',
    });
    const draw = () => {
        trigger.setAttribute('aria-expanded', String(!panel.hidden));
    };
    trigger.addEventListener('click', event => {
        event.stopPropagation();
        panel.hidden = !panel.hidden;
        if (panel.hidden) control.cancel();
        draw();
    });
    panel.querySelector('.st-key-close').addEventListener('click', event => {
        event.stopPropagation();
        panel.hidden = true;
        control.cancel();
        draw();
    });
    storage._host?.addEventListener('x_remove', () => { control.cancel(); panel.hidden = true; draw(); });
    draw();
}

export function installStorageShortcut({ getStorage, visible, frontmost, open, inMap }) {
    if (installed) return;
    installed = true;
    window.addEventListener('keydown', event => {
        if (event.isComposing) return;
        if (!inMap() || hotkeyTyping(event) || !matchesHotkey(key, event)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        activateStorage({ storage: getStorage(), visible, frontmost, open: () => {
            if (Date.now() - lastOpen < 800) return true;
            lastOpen = Date.now();
            return open();
        } });
    }, true);
}
