import Preferences from 'Core/Preferences.js';
import { activateStorage, matchesShortcut, shortcutFromEvent } from './StorageShortcutLogic.mjs';

const preferences = Preferences.get('StorageShortcut', { key: null }, 1.0);
const MODIFIERS = new Set(['AltLeft', 'AltRight', 'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight']);
const STYLE = `
#Storage .st-key-open{position:absolute;top:5px;right:8px;width:26px;height:24px;border:1px solid #9aa8be;border-radius:5px;background:#f8faff;color:#384d73;cursor:pointer;font:16px/20px sans-serif}
#Storage .st-key-open:hover{background:#e5ecfa}
#Storage .st-key-panel{position:absolute;top:32px;right:8px;z-index:110;width:232px;padding:11px;background:#f8faff;border:1px solid #8a9ab5;border-radius:7px;box-shadow:0 6px 18px #0005;color:#26354e;font:12px/1.4 Tahoma,Arial,sans-serif}
#Storage .st-key-panel[hidden]{display:none!important}
#Storage .st-key-panel strong{display:block;margin-bottom:5px}
#Storage .st-key-panel p{margin:0 0 9px;color:#5b6780}
#Storage .st-key-actions{display:flex;gap:6px}
#Storage .st-key-actions button{padding:4px 7px;border:1px solid #a8b3c7;border-radius:4px;background:#fff;color:#26354e;cursor:pointer}
#Storage .st-key-record{flex:1;font-family:Consolas,monospace}
#Storage .st-key-record.rec{border-color:#b88b3d;background:#fff3d6}
`;

let installed = false;
let recording = false;
let redraw = () => {};
let lastOpen = 0;

function validKey(value) {
    return value && typeof value.code === 'string' && /^[A-Za-z0-9]+$/.test(value.code)
        ? { code: value.code, alt: !!value.alt, ctrl: !!value.ctrl, shift: !!value.shift }
        : null;
}

let key = validKey(preferences.key);
function label() {
    if (!key) return 'Nenhum atalho';
    const name = key.code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ');
    return [key.ctrl && 'Ctrl', key.alt && 'Alt', key.shift && 'Shift', name].filter(Boolean).join('+');
}

function typing(event) {
    const target = event.composedPath?.()[0] || event.target;
    return !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
}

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
    title.appendChild(trigger);
    trigger.addEventListener('mousedown', event => event.stopPropagation());

    const panel = document.createElement('div');
    panel.className = 'st-key-panel';
    panel.hidden = true;
    panel.innerHTML = '<strong>Atalho do storage</strong><p>Clique em Gravar e aperte uma tecla ou combinação com Ctrl, Alt ou Shift. Esc cancela. O atalho fica salvo neste computador.</p><div class="st-key-actions"><button type="button" class="st-key-record"></button><button type="button" class="st-key-clear">Limpar</button><button type="button" class="st-key-close" aria-label="Fechar configuração">×</button></div>';
    body.appendChild(panel);
    panel.addEventListener('mousedown', event => event.stopPropagation());
    const record = panel.querySelector('.st-key-record');
    const draw = () => {
        record.textContent = recording ? 'Aperte a combinação…' : label();
        record.classList.toggle('rec', recording);
        trigger.setAttribute('aria-expanded', String(!panel.hidden));
    };
    redraw = draw;
    trigger.addEventListener('click', event => {
        event.stopPropagation();
        panel.hidden = !panel.hidden;
        if (panel.hidden) recording = false;
        draw();
    });
    record.addEventListener('click', event => {
        event.stopPropagation();
        recording = !recording;
        draw();
    });
    panel.querySelector('.st-key-clear').addEventListener('click', event => {
        event.stopPropagation();
        key = null;
        preferences.key = null;
        preferences.save?.();
        recording = false;
        draw();
    });
    panel.querySelector('.st-key-close').addEventListener('click', event => {
        event.stopPropagation();
        panel.hidden = true;
        recording = false;
        draw();
    });
    storage._host?.addEventListener('x_remove', () => { recording = false; panel.hidden = true; draw(); });
    draw();
}

export function installStorageShortcut({ getStorage, visible, frontmost, open, inMap }) {
    if (installed) return;
    installed = true;
    window.addEventListener('keydown', event => {
        if (event.isComposing) return;
        if (recording) {
            event.preventDefault();
            event.stopImmediatePropagation();
            if (event.repeat || MODIFIERS.has(event.code)) return;
            const selected = shortcutFromEvent(event);
            if (selected) {
                key = selected;
                preferences.key = key;
                preferences.save?.();
            }
            recording = false;
            redraw();
            return;
        }
        if (!inMap() || typing(event) || !matchesShortcut(key, event)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        activateStorage({ storage: getStorage(), visible, frontmost, open: () => {
            if (Date.now() - lastOpen < 800) return true;
            lastOpen = Date.now();
            return open();
        } });
    }, true);
}
