// Hub de atalhos (épico 40): o registro único das teclas do client. Plano: ro-source/ATALHOS-PROJECT.md.
//
//   import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
//   const h = Hotkeys.register({ id: 'album.open', label: 'Abrir o Álbum', module: 'Álbum', group: 'midgard',
//     icon: albumIcon, when: () => albumIcon.__active, run: () => win.toggle(),
//     legacy: { prefs, field: 'hotkey' } });
//   mountHotkeyControl({ ..., get: h.key, set: h.set });
//
// O listener é um só (install(), chamado pelo ExtensionBridge antes da captura de gravação e do EscapeRouter).
// Os atalhos nativos do jogo (ShortCutControls) também são registros: aparecem na tela Atalhos e entram nos conflitos,
// mas quem os executa continua sendo o BattleMode.
import Preferences from 'Core/Preferences.js';
import ShortCutControls from 'Preferences/ShortCutControls.js';
import BattleMode from 'Controls/BattleMode.js';
import UIManager from 'UI/UIManager.js';
import Session from 'Engine/SessionStorage.js';
import { createHub, scopesOverlap } from './HotkeyHubCore.mjs';
import { hotkeyLabel, normalizeHotkey, sameHotkey } from './HotkeyControl.mjs';

const prefs = Preferences.get('Hotkeys', { keys: {}, seen: {}, kc: {} }, 1.0);
prefs.keys ||= {}; prefs.seen ||= {}; prefs.kc ||= {};

const component = name => { try { return UIManager.getComponent(name); } catch { return null; } };
let frontmostName = () => null;

const hub = createHub({
	load: () => prefs,
	save: state => { prefs.keys = state.keys; prefs.seen = state.seen; prefs.save(); },
	emit: id => window.dispatchEvent(new CustomEvent('ro-hotkey-changed', { detail: { id } })),
	inMap: () => Boolean(component('Escape')?.__active && Session.Entity),
	frontmost: () => frontmostName(),
	warn: message => console.warn(message),
});

// ---------------------------------------------------------------------------------------------------------------
// keyCode (jogo) ↔ code (nós). Tabela padrão + o que o teclado do jogador mostrou (ABNT2: Ç, acento, /).
// ---------------------------------------------------------------------------------------------------------------
const CODE_OF = { 8: 'Backspace', 9: 'Tab', 13: 'Enter', 32: 'Space', 33: 'PageUp', 34: 'PageDown', 35: 'End', 36: 'Home',
	37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown', 45: 'Insert', 46: 'Delete',
	106: 'NumpadMultiply', 107: 'NumpadAdd', 109: 'NumpadSubtract', 110: 'NumpadDecimal', 111: 'NumpadDivide',
	186: 'Semicolon', 187: 'Equal', 188: 'Comma', 189: 'Minus', 190: 'Period', 191: 'Slash', 192: 'Backquote',
	193: 'IntlRo', 194: 'NumpadComma', 219: 'BracketLeft', 220: 'Backslash', 221: 'BracketRight', 222: 'Quote', 226: 'IntlBackslash' };
for (let i = 0; i < 26; i++) CODE_OF[65 + i] = 'Key' + String.fromCharCode(65 + i);
for (let i = 0; i < 10; i++) { CODE_OF[48 + i] = 'Digit' + i; CODE_OF[96 + i] = 'Numpad' + i; }
for (let i = 1; i <= 24; i++) CODE_OF[111 + i] = 'F' + i;

const codeOfKc = kc => prefs.kc[kc] || CODE_OF[kc] || null;
function kcOfCode(code) {
	for (const [kc, c] of Object.entries(prefs.kc)) if (c === code) return Number(kc);
	for (const [kc, c] of Object.entries(CODE_OF)) if (c === code) return Number(kc);
	return 0;
}
function learn(event) {
	const kc = event.keyCode, code = event.code;
	if (!kc || !code || CODE_OF[kc] === code || prefs.kc[kc] === code) return;
	if (!/^[A-Za-z0-9]+$/.test(code)) return;
	prefs.kc[kc] = code;
	prefs.save();
}

// Rótulo pela tecla impressa no teclado do jogador (Chromium: navigator.keyboard.getLayoutMap).
let layout = null;
try { navigator.keyboard?.getLayoutMap?.().then(map => { layout = map; window.dispatchEvent(new CustomEvent('ro-hotkey-changed')); }).catch(() => {}); } catch { /* sem API */ }
const NAMES = { Space: 'Espaço', Insert: 'Insert', Delete: 'Delete', Backspace: 'Backspace', Enter: 'Enter', Tab: 'Tab', Backquote: '`',
	IntlRo: '/', IntlBackslash: '\\' };   // teclas extras do ABNT2, quando o layout não diz o caractere
/** Rótulo da tecla: letras, números, F e Numpad pelo hotkeyLabel; pontuação pela tecla impressa no teclado do jogador. */
export function label(value, empty = '') {
	const key = normalizeHotkey(value);
	if (!key) return empty;
	if (/^(Key|Digit|F\d|Numpad|Arrow)/.test(key.code)) return hotkeyLabel(key, empty);
	const printed = layout?.get?.(key.code)?.trim();
	const name = (printed && key.code !== 'Space' ? printed.toUpperCase() : null) || NAMES[key.code];
	if (!name) return hotkeyLabel(key, empty);
	return [key.ctrl && 'Ctrl', key.alt && 'Alt', key.shift && 'Shift', name].filter(Boolean).join('+');
}

// ---------------------------------------------------------------------------------------------------------------
// Atalhos nativos (#563): cada ShortCutControls.ShortCuts[SC] vira um registro com store próprio.
// Gravar = cust { key: keyCode, ... }; sem tecla = cust { key: '' } (o BattleMode pula); padrão = cust false.
// ---------------------------------------------------------------------------------------------------------------
const NATIVE_LABEL = {
	BasicInfo: 'Info básica', WinStats: 'Atributos', Equipment: 'Equipamento', Inventory: 'Mochila', SkillList: 'Habilidades',
	Quest: 'Quests', PushCart: 'Carrinho', WorldMap: 'Mapa-múndi', Emotions: 'Emotes', ChatRoom: 'Sala de chat', Friends: 'Amigos',
	Party: 'Grupo', Guild: 'Clã', ClanChat: 'Clan', PetInfo: 'Pet', HomunInfo: 'Homunculus', HomunState: 'Homunculus: agressivo',
	MercInfo: 'Mercenary', MercState: 'Mercenary: agressivo', Bank: 'Banco', Achievement: 'Conquistas', ShortCuts: 'Atalhos e macros',
	Sit: 'Sentar / levantar', ChatSize: 'Tamanho do chat', SkillBarSize: 'Tamanho da barra de habilidades',
};
/** Atalho nativo sem Ctrl/Alt/Shift (fora F1-F24 e Insert) só vale no modo batalha (ChatBox.processBattleMode). */
const nativeBattle = key => Boolean(key && !key.alt && !key.ctrl && !key.shift && !/^F\d+$/.test(key.code) && key.code !== 'Insert');

function nativeRaw(sc) {
	const s = ShortCutControls.ShortCuts?.[sc];
	return s ? (s.cust || s.init) : null;
}
function fromNative(raw) {
	if (!raw || !raw.key) return null;
	const code = codeOfKc(Number(raw.key));
	return code ? normalizeHotkey({ code, alt: raw.alt, ctrl: raw.ctrl, shift: raw.shift }) : null;
}
function applyNative() {
	ShortCutControls.save();
	BattleMode.reload();
	component('ShortCut')?.updateAllTooltips?.();
}
function nativeSet(sc, value) {
	const s = ShortCutControls.ShortCuts?.[sc];
	if (!s) return;
	const key = normalizeHotkey(value);
	if (key && sameHotkey(key, fromNative(s.init))) s.cust = false;
	else if (!key) s.cust = { key: '', alt: false, ctrl: false, shift: false };
	else s.cust = { key: kcOfCode(key.code), alt: key.alt, ctrl: key.ctrl, shift: key.shift };
	applyNative();
}

function registerNatives() {
	const all = ShortCutControls.ShortCuts || {};
	for (const sc of Object.keys(all)) {
		const s = all[sc];
		if (!s?.init || sc === 'MemorialDungeon') continue;   // a janela Dungeons (#1413) tomou o lugar dela
		let group = 'janelas', name = NATIVE_LABEL[sc] || sc;
		const bar = /^F(\d)_(\d+)$/.exec(sc);
		if (bar) { group = 'barra'; name = `Barra ${bar[1]}, slot ${bar[2]}`; }
		if (bar?.[1] === '5') { const n = bar[2] - 1; name = n === 12 ? 'Barra: atalho do losango' : n > 12 ? `Barra ${Math.floor((n - 13) / 6) + 1}, slot ${(n - 13) % 6 + 13}` : `Barra ${Math.floor(n / 3) + 1}, slot ${n % 3 + 10}`; }   // espaços a mais (#1759, #1796)
		const macro = /^(Macro|Flag)(\d+)$/.exec(sc);
		if (macro) { group = 'macros'; name = `${macro[1] === 'Macro' ? 'Macro' : 'Bandeira'} ${macro[2]}`; }
		hub.register({
			id: 'nat.' + sc, sc, native: true, label: name, module: 'Jogo', group, scope: 'native',
			default: fromNative(s.init),
			battle: key => nativeBattle(key),
			store: { get: () => fromNative(nativeRaw(sc)), set: value => nativeSet(sc, value) },
		});
	}
}
registerNatives();

// ---------------------------------------------------------------------------------------------------------------
// Instalação
// ---------------------------------------------------------------------------------------------------------------
let installed = false;
/** Chamado pelo ExtensionBridge.init() ANTES de installHotkeyCapture: aprende o keyCode de toda tecla (inclusive a gravada). */
export function install({ frontmost } = {}) {
	if (installed) return;
	installed = true;
	if (frontmost) frontmostName = frontmost;
	hub.guard('shortcutOption', () => component('ShortCutOption')?.isCapturing);
	window.addEventListener('keydown', event => {
		learn(event);
		const id = hub.dispatch(event);
		// Quem consumiu: o Menu Esc sai da frente quando outro atalho age (como fazia com o Alt+tecla).
		if (id) window.dispatchEvent(new CustomEvent('ro-hotkey-run', { detail: { id } }));
	}, true);
}

/**
 * Tecla com dois usos, tocar e segurar (#1715). Chame no `run` do registro:
 *   run: event => press(event, { tap: abrirJanela, hold: abrirRoda, up: soltar })
 * Soltou antes de `ms`: `tap`. Passou de `ms`: `hold` na hora e `up` ao soltar. A janela do jogo perdeu o foco: nada mais acontece.
 * Quem usa precisa de outro caminho para o `hold`: no tablet, segurar tecla não chega.
 */
export function press(event, { ms = 200, tap, hold, up } = {}) {
	const { code } = event;
	let timer = setTimeout(() => { timer = 0; hold?.(); }, ms);
	const end = () => {
		clearTimeout(timer);
		window.removeEventListener('keyup', onUp, true);
		window.removeEventListener('keydown', onRepeat, true);
		window.removeEventListener('blur', end);
	};
	const onUp = e => { if (e.code !== code) return; const short = !!timer; end(); if (short) tap?.(); else up?.(); };
	const onRepeat = e => { if (e.code !== code) return; e.preventDefault(); e.stopImmediatePropagation(); };   // a repetição da tecla segurada não vai para o jogo
	window.addEventListener('keyup', onUp, true);
	window.addEventListener('keydown', onRepeat, true);
	window.addEventListener('blur', end);
}

const Hotkeys = {
	press,
	register: hub.register,
	unregister: hub.unregister,
	get: hub.get,
	list: hub.list,
	/** Os ids com tecla gravada, mesmo os que ninguém registrou nesta sessão ainda. */
	saved: () => Object.keys(hub.state.keys),
	usedBy: hub.usedBy,
	conflicts: hub.conflicts,
	guard: hub.guard,
	battleOnly: hub.battleOnly,
	scopesOverlap,
	label,
	install,
	/** Os atalhos do jogo mudaram por fora (janela nativa): redesenha HUD e tela. */
	nativeChanged: () => window.dispatchEvent(new CustomEvent('ro-hotkey-changed')),
};
globalThis.__hotkeys = Hotkeys;
export default Hotkeys;
