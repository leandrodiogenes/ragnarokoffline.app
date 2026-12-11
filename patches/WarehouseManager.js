import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import { item, itemIcon, searchItems } from 'Plugins/Ragnarok/PluginWindows.mjs';
import initContent from './WarehouseManagerContent.js';

const windowCss = `:host { width: 720px; height: 590px; }
#WarehouseManager { height: 100%; display: flex; flex-direction: column; overflow: hidden; border: 1px solid #8f7748; border-radius: 8px; background: #232831; box-shadow: 0 10px 30px #000a; }
#WarehouseManager .title { height: 36px; flex: none; display: flex; align-items: center; justify-content: space-between; padding: 0 10px; color: #ffe3a3; font: bold 16px Georgia, serif; background: linear-gradient(#3a3428, #24221e); cursor: move; }
#WarehouseManager .close { border: 1px solid #8f7748; border-radius: 50%; width: 24px; height: 24px; background: #2b2a27; color: #f3e5c5; cursor: pointer; }
#WarehouseManager .wm-content { flex: 1; min-height: 0; }
#WarehouseManager .wm-content .wm { background: #232831; color: #e9e2d2; }
#WarehouseManager .wm-content .wm .rows { background: #1a1e25; border-color: #4b4a46; }
#WarehouseManager .wm-content .wm label.row { border-color: #383d45; }
#WarehouseManager .wm-content .wm label.row:hover { background: #303946; }
#WarehouseManager .wm-content .wm label.row:has(input:checked) { background: #59482b; }
#WarehouseManager .wm-content .wm button { background: #2d333d; color: #e9e2d2; border-color: #6e5c39; }
#WarehouseManager .wm-content .wm button.primary { background: #a47522; color: #fff4d8; }
#WarehouseManager .wm-content .wm input, #WarehouseManager .wm-content .wm select { background: #171c23; color: #e9e2d2; border-color: #4b4a46; }
#WarehouseManager .wm-content .wm .flag, #WarehouseManager .wm-content .wm small { color: #b6ac99; }
#WarehouseManager .wm-content .wm .allow { color: #75cb9b; }
#WarehouseManager .wm-content .wm .block { color: #e79a9a; }`;

const WarehouseManager = new GUIComponent('WarehouseManager', windowCss);
WarehouseManager.render = () => '<section id="WarehouseManager"><div class="title"><span>Warehouse Manager · Kafra</span><button class="close" title="Fechar">×</button></div><div class="wm-content"></div></section>';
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

const iconCss = ':host { right: 351px; top: 69px; width: 48px; height: 48px; z-index: 60; } #WarehouseManagerIcon button { width: 43px; height: 43px; padding: 0; border: 1px solid #b89149; border-radius: 8px; background: linear-gradient(#61533b,#252b32); color: #ffe3a3; cursor: pointer; box-shadow: 0 2px 6px #0008; display: flex; align-items: center; justify-content: center; } #WarehouseManagerIcon button:hover { border-color: #ffe1a0; background: linear-gradient(#7a6a4b,#2e353d); } #WarehouseManagerIcon svg { width: 30px; height: 30px; pointer-events: none; filter: drop-shadow(0 1px 1px #000); }';
const WarehouseManagerIcon = new GUIComponent('WarehouseManagerIcon', iconCss);
WarehouseManagerIcon.render = () => '<div id="WarehouseManagerIcon"><button title="Gerenciar itens aceitos na Kafra" aria-label="Warehouse Manager"><svg viewBox="0 0 32 32" fill="none" stroke="#ffe0a0" stroke-width="2" stroke-linejoin="round"><path d="M4 12h24v15H4zM3 12l4-7h18l4 7M4 18h24M11 18v9M21 18v9"/><path d="m13 22 2 2 4-4" stroke="#8ee8a4"/></svg></button></div>';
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
