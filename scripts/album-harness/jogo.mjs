// O que a AlbumWindow usa do jogo, de mentira.
import TOKENS from '../../patches/theme/UiTokens.css?raw';
import KIT from '../../patches/theme/UiKit.css?raw';
const D = globalThis.DADOS;
export const nada = new Proxy(function () {}, { get: (_t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : nada), apply: () => undefined });
export const el = (tag, cls = '', text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== '') e.textContent = text; return e; };
export const fmt = n => Number(n).toLocaleString('pt-BR');
export const itemName = item => (D.cards[item?.ITID] ? `${D.cards[item.ITID][0]} Card` : `#${item?.ITID}`);
export const mapName = m => m, mobName = m => `Monstro ${m}`, screenToast = () => {};
export const cardArt = async id => D.cards[id]?.[2] || '';
export const mountHotkeyControl = () => ({ cancel() {} }), hotkeyLabel = () => '', normalizeHotkey = k => k || null;
class GUIComponent {
	static MouseMode = { CROSS: 0, STOP: 1 };
	constructor(name, css) { this.name = name; this.css = css; this.__active = false; }
	getRoot() { return this._shadow; }
	prepare() {
		this._host = document.createElement('div');
		this._host.style.position = 'absolute';
		this._shadow = this._host.attachShadow({ mode: 'open' });
		fetch('Common.css').then(r => r.text()).then(common => { this._shadow.querySelector('style').textContent = common + KIT + this.css; });
		this._shadow.innerHTML = `<style>${KIT}${this.css}</style>${this.render()}`;
		this._container = this._shadow;
		modulos.busca?.(this._shadow);
		this.init?.();
	}
	append() { document.body.append(this._host); this.__active = true; this.onAppend?.(); addEventListener('keydown', this._keys = e => this.onKeyDown?.(e)); }
	remove() { this.onRemove?.(); this._host.remove(); this.__active = false; removeEventListener('keydown', this._keys); }
	draggable() {}
	focus() {}
}
const prefs = { get(key, def) { Object.assign(def, JSON.parse(localStorage.getItem(`h.${key}`) || '{}')); def.save = () => localStorage.setItem(`h.${key}`, JSON.stringify(def)); return def; } };
const icone = () => { const i = document.createElement('img'); i.width = i.height = 24; return i; };
export const modulos = {
	GUIComponent, Preferences: prefs, UIManager: { addComponent: c => c, getComponent: () => null, components: {} },
	ItemTooltip: { attach() {}, hide() {}, redraw() {}, setAlbum() {} }, ItemSlot: { img: icone, iconUrl: async () => '', showInfo() {} }, PopupMenu: { open: () => true },
	HotkeyHub: { register: () => ({ key: null, set() {} }) }, Inventory: { getUI: () => null }, MobTooltip: { delegate() {} }, MapTooltip: { delegate() {} },
	TooltipPrefs: { prefs: { pinKey: null, pinMiddle: true, closeOutside: true, hint: true, mob: {}, map: {} }, isOff: () => false, full: () => false, onChange() {}, set() {} },
};
export const estilo = TOKENS;
