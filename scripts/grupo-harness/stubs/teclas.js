// O hub de verdade (HotkeyHubCore), com o Grupo como janela da frente e um "atalho do jogo" na mesma tecla para provar que ele não dispara.
import { createHub } from 'PATCHES/client/HotkeyHubCore.mjs';
import { hotkeyLabel, normalizeHotkey } from 'PATCHES/client/HotkeyControl.mjs';
window.FRENTE = 'GrupoWindow';
const hub = createHub({ frontmost: () => window.FRENTE });
window.OUTRO = 0;
hub.register({ id: 'outro', label: 'Outro atalho', default: { code: 'KeyZ', ctrl: true }, scope: 'map', run: () => { window.OUTRO++; } });
window.addEventListener('keydown', e => hub.dispatch(e), true);
export default { register: hub.register, label: v => hotkeyLabel(v) };
export { hotkeyLabel, normalizeHotkey };
export const mountHotkeyControl = () => () => {};
