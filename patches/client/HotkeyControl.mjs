// Shared recorder and editor for native windows. The owning window decides what
// the shortcut does and where its controls belong in the layout.
const MODIFIERS = new Set(['AltLeft', 'AltRight', 'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight']);
const STYLE = `
button.hk-record,button.hk-clear{height:calc(var(--ui-h) - 2px);padding:0 9px;border:1px solid var(--ui-line-2);border-radius:var(--ui-r-md);cursor:pointer;font:calc(var(--ui-fs) - 1px) var(--ui-font);background:var(--ui-btn-bg);color:var(--ui-tx)}
button.hk-record{font-family:var(--ui-mono)}
button.hk-record:hover,button.hk-clear:hover{background:var(--ui-btn-bg-h);border-color:var(--ui-ac-line)}
button.hk-record.rec{background:var(--ui-ac-soft);border-color:var(--ui-ac);color:var(--ui-ac)}
button.hk-record.armed{background:color-mix(in srgb,var(--ui-warn) 18%,var(--ui-btn-bg));border-color:var(--ui-warn);color:var(--ui-tx);font-family:var(--ui-font)}
button.hk-record.armed:hover{background:color-mix(in srgb,var(--ui-warn) 18%,var(--ui-btn-bg));border-color:var(--ui-warn);filter:var(--ui-hov-f)}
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

// Campos que não recebem texto: com o foco num switch, os atalhos continuam valendo (#1736).
const NOT_TEXT = /^(checkbox|radio|range|button|submit|reset|color|file|image)$/;
export function hotkeyTyping(event) {
    const target = event.composedPath?.()[0] || event.target;
    return !!target && ((target.tagName === 'INPUT' && !NOT_TEXT.test(target.type || '')) || target.tagName === 'TEXTAREA' || target.isContentEditable);
}

export function isRecordingHotkey() { return Boolean(active); }

// Tecla repetida (#564): com o hub de atalhos (globalThis.__hotkeys) e um get vindo de um registro (handle.key),
// a tecla gravada que já é de outra ação não é salva direto: o botão pede um 2º clique ("clique para trocar").
// Disputa só no modo batalha (atalho do jogo sem Ctrl/Alt/Shift) não pergunta: as duas convivem.
function conflictOf(hubId, key) {
    const hub = globalThis.__hotkeys, me = hubId && hub?.get(hubId);
    if (!me || !key) return null;
    const others = hub.usedBy(key, { except: hubId, scope: me.entry.scope })
        .filter(e => !hub.battleOnly(e.id, key) && !hub.battleOnly(hubId, key));
    return others.length ? others : null;
}
function nameOf(entry) {
    let label = entry.label;
    try { if (typeof label === 'function') label = label(); } catch { label = entry.id; }
    return entry.native ? `${label} (jogo)` : (entry.module || label);
}
const labelOf = (value, empty) => (globalThis.__hotkeys?.label || hotkeyLabel)(value, empty);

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
        if (key) { // Escape cancels without changing the saved key.
            const others = conflictOf(control.hubId, key);
            if (others) { control.ask(key, others); return; }
            control.set(key);
        }
        control.refresh();
    }, true);
}

// root is the window's ShadowRoot; the host supplies its own label and layout.
// theme: aceito por compatibilidade; as cores seguem o tema global (tokens --ui-*, épico 33).
// note(texto): onde sai de quem é a tecla repetida ('' = nada), para quem tem o botão estreito (linha do PopupMenu, #1795).
export function mountHotkeyControl({ root, record, clear, get, set, theme = 'dark', emptyLabel = 'nenhum', note = null }) {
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
    let pending = null, pendingTimer = 0;
    const control = {
        hubId: get?.hubId || null,
        set(value) { set(value); window.dispatchEvent(new CustomEvent('ro-hotkey-changed')); },
        refresh() {
            if (pending) {
                const dono = `${labelOf(pending.key, '')} já é de ${pending.others.map(nameOf).join(', ')}`;
                record.textContent = note ? 'Clique para trocar' : `${dono} · clique para trocar`;
                note?.(dono);
                record.title = 'Trocar deixa a outra ação sem tecla. Esc ou espere para cancelar.';
            } else {
                record.textContent = active === control ? 'Aperte a combinação…' : labelOf(get(), emptyLabel);
                record.title = '';
                note?.('');
            }
            record.classList.toggle('rec', active === control);
            record.classList.toggle('armed', !!pending);
        },
        ask(key, others) {
            clearTimeout(pendingTimer);
            pending = { key, others };
            pendingTimer = setTimeout(() => { pending = null; control.refresh(); }, 6000);
            control.refresh();
        },
        cancel() {
            if (pending) { clearTimeout(pendingTimer); pending = null; }
            if (active === control) active = null;
            control.refresh();
        },
    };
    record.addEventListener('click', event => {
        event.stopPropagation();
        if (pending) { // 2º clique: troca (as outras ações ficam sem tecla) e grava
            const { key, others } = pending;
            clearTimeout(pendingTimer);
            pending = null;
            for (const o of others) globalThis.__hotkeys?.get(o.id)?.set(null);
            control.set(key);
            control.refresh();
            return;
        }
        const previous = active;
        active = active === control ? null : control;
        previous?.refresh();
        control.refresh();
    });
    clear.addEventListener('click', event => {
        event.stopPropagation();
        if (pending) { control.cancel(); return; } // com a pergunta aberta, Limpar só desiste da troca
        const previous = active;
        active = null;
        previous?.refresh();
        control.set(null);
        control.refresh();
    });
    control.refresh();
    return control;
}
