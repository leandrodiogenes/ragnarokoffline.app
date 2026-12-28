// O que as janelas de Caçadas usam do jogo, de mentira.
import TOKENS from '../../patches/theme/UiTokens.css?raw';
import KIT from '../../patches/theme/UiKit.css?raw';
export const nada = new Proxy(function () {}, { get: (_t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? undefined : nada), apply: () => undefined });
export const avisos = globalThis.AVISOS = [];
export const mountHotkeyControl = () => ({ cancel() {} }), item = () => null, itemIcon = async () => '', searchItems = () => [];
export const bounds = () => ({}), loadMob = async () => null, drawMob = () => {}, mobSource = () => null;
export const grupoEstado = () => null, aoMudar = () => {}, jobName = () => '', corDe = () => '', INTERVALOS = [1], intervalo = () => 1, setIntervalo = () => {};
export const itemName = () => '';
const MAPAS = { lhz_dun_n: 'Nightmare Biolabs', tur_d04_i: 'Illusion of Turtle 2F', ant_d02_i: 'Illusion of Labyrinth Anthell', iz_d04_i: 'Illusion of Underwater 1F', iz_d05_i: 'Illusion of Underwater 2F', com_d02_i: 'Illusion of Luanda', ein_d02_i: 'Illusion of Teddy Bear', pay_d03_i: 'Illusion of Moonlight', prt_mz03_i: 'Illusion of Labyrinth', prt_maze03: 'Labyrinth 3F', pay_fild04: 'Payon Field' };
let z = 50;
class GUIComponent {
	static MouseMode = { CROSS: 0, STOP: 1, FREEZE: 2 };
	static scrollMemory = {};
	constructor(name, css) { this.name = name; this.css = css; this.__active = false; }
	getRoot() { return this._shadow; }
	prepare() {
		if (this._host) return;
		this._host = document.createElement('div');
		this._host.id = this.name;
		this._host.style.cssText = 'position:absolute;z-index:50';
		this._shadow = this._host.attachShadow({ mode: 'open' });
		this._shadow.innerHTML = `<style>${KIT}${this.css || ''}</style>${this.render?.() || ''}`;
		this._container = this._shadow;
		fetch('Common.css').then(r => r.text()).then(c => { this._shadow.querySelector('style').textContent = c + KIT + (this.css || ''); });
		modulos.busca?.(this._shadow);
		this.init?.();
	}
	append() { this.prepare(); document.body.append(this._host); this.__active = true; this.onAppend?.(); }
	remove() { if (!this.__active) return; this.onRemove?.(); this._host.remove(); this.__active = false; }
	draggable() {}
	focus() { this._host.style.zIndex = String(++z); }
	_fixPositionOverflow() {}
}
const Preferences = { get(key, def) { Object.assign(def, JSON.parse(localStorage.getItem(`h.${key}`) || '{}')); def.save = () => localStorage.setItem(`h.${key}`, JSON.stringify(def)); return def; } };
export const mapa = { currentMap: 'prontera.gat' };
export const modulos = {
	GUIComponent, Preferences, UIManager: { addComponent: c => c, getComponent: n => globalThis.COMPS?.[n] || null, components: {} },
	MapRenderer: mapa, MonsterNameTable: new Proxy({}, { get: (_t, k) => globalThis.NOMES[k] }),
	DBManager: { getMapName: m => MAPAS[m.replace('.rsw', '')] || '', getItemInfo: id => ({ identifiedDisplayName: `Item ${id}` }), getSkillDescription: () => '' },
	ItemTooltip: { attach() {}, hide() {}, delegate() {} }, ItemSlot: { img: () => new Image(), iconUrl: async () => '', showInfo() {} }, PopupMenu: { open: (...a) => { globalThis.MENU = a[2]; return true; } },
	HotkeyHub: { register: () => ({ key: null, set() {} }) }, MobTooltip: { delegate() {} }, MapTooltip: { delegate() {} }, WorldData: { emit() {}, on() {} },
	NotifyCenter: { aviso: a => avisos.push(a), toast: a => avisos.push(a), screenToast: a => avisos.push(a) }, DropChance: { text: () => '1%' },
	Client: { loadFile: (_p, ok, bad) => bad?.(), getFile: (_p, ok, bad) => bad?.() }, Renderer: { render() {}, stop() {}, tick: 0 }, BasicInfo: {}, EntityManager: { get: () => null },
	WindowPlace: { sizeChanged() {} }
};
// o que faltar num módulo de mentira não faz nada
for (const k of ['DBManager', 'ItemTooltip', 'ItemSlot', 'PopupMenu', 'MobTooltip', 'MapTooltip', 'WorldData', 'NotifyCenter', 'Client', 'Renderer', 'WindowPlace']) {
	const real = modulos[k];
	modulos[k] = new Proxy(real, { get: (o, n) => (n in o ? o[n] : nada) });
}
export const estilo = TOKENS;
