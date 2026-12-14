import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import { item, itemIcon, searchItems } from 'Plugins/Ragnarok/PluginWindows.mjs';
import initContent from './WarehouseManagerContent.js';

const windowCss = `:host { width: 720px; height: 590px; --ui-mod: #7d8fb8; }
#WarehouseManager { height: 100%; overflow: hidden; }
#WarehouseManager .wm-content { flex: 1; min-height: 0; }
#WarehouseManager .wm-content .wm { background: var(--ui-tile); color: var(--ui-tx); }
#WarehouseManager .wm-content .wm .rows { background: var(--ui-card-bg, var(--ui-tile)); border-color: var(--ui-line); }
#WarehouseManager .wm-content .wm label.row { border-color: var(--ui-line); }
#WarehouseManager .wm-content .wm label.row:hover { background: var(--ui-sel); }
#WarehouseManager .wm-content .wm label.row:has(input:checked) { background: var(--ui-sel); }
#WarehouseManager .wm-content .wm button { background: var(--ui-btn-bg); color: var(--ui-tx); border-color: var(--ui-line-2); }
#WarehouseManager .wm-content .wm button.primary { background: var(--ui-ac); color: var(--ui-on-ac); }
#WarehouseManager .wm-content .wm input, #WarehouseManager .wm-content .wm select { background: var(--ui-panel); color: var(--ui-tx); border-color: var(--ui-line); }
#WarehouseManager .wm-content .wm .flag, #WarehouseManager .wm-content .wm small { color: var(--ui-tx-2); }
#WarehouseManager .wm-content .wm .allow { color: var(--ui-ok); }
#WarehouseManager .wm-content .wm .block { color: var(--ui-bad); }`;

const WarehouseManager = new GUIComponent('WarehouseManager', windowCss);
WarehouseManager.render = () => '<section id="WarehouseManager" class="ui-win ui-scope"><div class="title ui-win-title"><span>Warehouse Manager · Kafra</span><button class="close ui-titlebtn ui-x" title="Fechar">×</button></div><div class="wm-content"></div></section>';
const position = Preferences.get('WarehouseManager', { x: 245, y: 90 }, 1.0);
let transport = null;
let content = null;
let keepOpen = false;
let requestQueue = Promise.resolve();

function serverRequest(command, text = '') {
	if (!transport) return Promise.reject(new Error('Servidor indisponível.'));
	const run = requestQueue.then(() => transport(command, text, 15000));
	requestQueue = run.catch(() => {}).then(() => new Promise(resolve => setTimeout(resolve, 80)));
	return run;
}

async function rulesFromServer() {
	const reply = await serverRequest('wmget');
	const [rev, data = ''] = String(reply).split('|');
	if (!/^\d+$/.test(rev)) throw new Error('Resposta inválida do Warehouse Manager.');
	const rules = {};
	for (const pair of data.split(';').filter(Boolean)) {
		const [id, mode] = pair.split(':');
		if (!/^\d+$/.test(id) || !/^[12]$/.test(mode)) throw new Error('Regra inválida do Warehouse Manager.');
		rules[id] = Number(mode);
	}
	return { rev: Number(rev), rules };
}

WarehouseManager.setTransport = fn => { transport = fn; };
WarehouseManager.init = function () {
	this._host.style.left = `${position.x}px`;
	this._host.style.top = `${position.y}px`;
	this.draggable('.title');
	this.getRoot().querySelector('.close').addEventListener('click', () => this.close());
	const oldPref = (key, fallback) => {
		try {
			const raw = localStorage.getItem(`ragnarok:plugin:storage-manager:${key}`);
			return raw === null ? fallback : JSON.parse(raw);
		} catch (_) { return fallback; }
	};
	const prefs = Preferences.get('WarehouseManagerContent', {
		view: oldPref('view', 'list'), releaseFilter: oldPref('releaseFilter', 'all'),
		selectedIds: oldPref('selectedIds', [])
	}, 1.0);
	content = initContent(null, {
		ui: { window: () => ({ body: this.getRoot().querySelector('.wm-content'), isOpen: () => this.__active }) },
		items: { get: item, search: searchItems, icon: itemIcon },
		preferences: { get: (key, fallback) => prefs[key] ?? fallback, set: (key, value) => { prefs[key] = value; prefs.save(); } },
		server: { request: serverRequest },
		store: { get: rulesFromServer }
	});
};
WarehouseManager.open = function () { keepOpen = true; if (!this.__active) this.append(); content?.refreshWindow(); };
WarehouseManager.close = function () { keepOpen = false; this.remove(); };
WarehouseManager.onAppend = function () { content?.onMapEnter(); };
WarehouseManager.onRemove = function () {
	content?.onMapLeave();
	position.x = this._host.offsetLeft; position.y = this._host.offsetTop; position.save();
};
WarehouseManager.onKeyDown = function (event) { if (event.key === 'Escape') { this.close(); return false; } return true; };

const iconCss = ':host{--ui-mod:#7d8fb8; right: 351px; top: 69px; width: 48px; height: 48px; z-index: 60; } #WarehouseManagerIcon button{width: 43px;height: 43px;padding: 0;cursor: pointer;display: flex;align-items: center;justify-content: center} #WarehouseManagerIcon svg { width: 30px; height: 30px; pointer-events: none; filter: drop-shadow(0 1px 1px #000); }';
const WarehouseManagerIcon = new GUIComponent('WarehouseManagerIcon', iconCss);
WarehouseManagerIcon.render = () => '<div id="WarehouseManagerIcon"><button class="ui-hudbtn" title="Gerenciar itens aceitos na Kafra" aria-label="Warehouse Manager"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 12h24v15H4zM3 12l4-7h18l4 7M4 18h24M11 18v9M21 18v9"/><path d="m13 22 2 2 4-4" style="stroke:var(--ui-ok)"/></svg></button></div>';
WarehouseManagerIcon.needFocus = false;
WarehouseManagerIcon.init = function () {
	const button = this.getRoot().querySelector('button');
	button.addEventListener('mousedown', event => event.stopImmediatePropagation());
	button.addEventListener('click', () => WarehouseManager.open());
};
WarehouseManagerIcon.onAppend = function () {
	if (keepOpen && !WarehouseManager.__active) {
		WarehouseManager.append();
		setTimeout(() => { if (WarehouseManager.__active) content?.refreshWindow(); }, 2500);
	}
};

export { WarehouseManagerIcon };
export default UIManager.addComponent(WarehouseManager);
