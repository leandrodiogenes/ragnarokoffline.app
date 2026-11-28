/**
 * UI/Components/MochilaWindow/MochilaWindow.js
 *
 * Janela de Mochila (unificada) renderizada do zero.
 *
 * E um GUIComponent de verdade (esta na UIManager): arrasta pela titlebar,
 * guarda a posicao, e o jogo abaixo NAO recebe os cliques que caem nela.
 *
 * v1: so o grid do inventario. Le os itens direto de Inventory.list e usa/equipa
 * via Inventory.useItem (a mesma funcao do duplo-clique nativo). Os icones vem do
 * GRF via Client.loadFile, pelo identifiedResourceName do item (DB.getItemInfo).
 *
 * Proximas versoes: painel de equipamento + boneco, tooltip (DB), abas, busca.
 *
 * This file is part of ROBrowser, (http://www.robrowser.com/).
 */

import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import Preferences from 'Core/Preferences.js';
import Renderer from 'Renderer/Renderer.js';
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import htmlText from './MochilaWindow.html?raw';
import cssText from './MochilaWindow.css?raw';
import 'UI/Elements/Elements.js';

const MochilaWindow = new GUIComponent('MochilaWindow', cssText);

MochilaWindow.render = () => htmlText;

const _preferences = Preferences.get('MochilaWindow', { x: 200, y: 120 }, 1.0);

/// Cache de icones por nome de recurso (o data-URI do GRF), pra nao recarregar.
const _iconCache = {};
/// Timer de atualizacao enquanto a janela esta visivel.
let _timer = 0;
/// Assinatura da ultima lista desenhada, pra so redesenhar quando muda.
let _lastSig = '';

/// O wrapper interno (#MochilaWindow dentro do shadow). getRoot() devolve o shadow
/// root; as regras do CSS sao escopadas no wrapper, entao usamos ele.
function _wrap() {
	const root = MochilaWindow.getRoot();
	return (root && root.querySelector) ? (root.querySelector('#MochilaWindow') || root) : root;
}

function _signature(list) {
	let s = '';
	for (let i = 0; i < list.length; ++i) {
		const it = list[i];
		if (it) {
			s += it.index + ':' + it.ITID + ':' + (it.count || 1) + ':' + (it.IsIdentified ? 1 : 0) + '|';
		}
	}
	return s;
}

function _loadIcon(iconEl, item) {
	const info = DB.getItemInfo(item.ITID);
	if (!info) {
		return;
	}
	const name = item.IsIdentified ? info.identifiedResourceName : info.unidentifiedResourceName;
	if (!name) {
		return;
	}
	if (_iconCache[name]) {
		iconEl.style.backgroundImage = 'url(' + _iconCache[name] + ')';
		return;
	}
	Client.loadFile(DB.INTERFACE_PATH + 'item/' + name + '.bmp', function (data) {
		_iconCache[name] = data;
		iconEl.style.backgroundImage = 'url(' + data + ')';
	});
}

function _render(force) {
	const wrap = _wrap();
	if (!wrap) {
		return;
	}
	const grid = wrap.querySelector('.mw-grid');
	const countEl = wrap.querySelector('.mw-count');
	if (!grid) {
		return;
	}

	const list = (Inventory.list || []).filter(Boolean);
	const sig = _signature(list);
	if (!force && sig === _lastSig) {
		return;
	}
	_lastSig = sig;

	grid.textContent = '';
	for (let i = 0; i < list.length; ++i) {
		const item = list[i];
		const slot = document.createElement('div');
		slot.className = 'mw-slot';

		const icon = document.createElement('div');
		icon.className = 'mw-ic';
		slot.appendChild(icon);
		_loadIcon(icon, item);

		if (item.count && item.count > 1) {
			const amt = document.createElement('span');
			amt.className = 'mw-amt';
			amt.textContent = item.count;
			slot.appendChild(amt);
		}

		slot.addEventListener('dblclick', (function (it) {
			return function (event) {
				event.stopPropagation();
				Inventory.useItem(it);
			};
		})(item));

		grid.appendChild(slot);
	}

	// Preenche ate um minimo de slots vazios, pro grid nao ficar "vazado".
	for (let i = list.length; i < 40; ++i) {
		const empty = document.createElement('div');
		empty.className = 'mw-slot empty';
		grid.appendChild(empty);
	}

	if (countEl) {
		countEl.textContent = list.length + ' itens';
	}
}

function _startTimer() {
	if (_timer) {
		window.clearInterval(_timer);
	}
	_timer = window.setInterval(() => _render(false), 500);
}

function _stopTimer() {
	if (_timer) {
		window.clearInterval(_timer);
		_timer = 0;
	}
}

function _savePosition() {
	if (!MochilaWindow._host || MochilaWindow._host.style.display === 'none') {
		return;
	}
	_preferences.x = MochilaWindow._host.offsetLeft;
	_preferences.y = MochilaWindow._host.offsetTop;
	_preferences.save();
}

function _hide() {
	_savePosition();
	_stopTimer();
	if (MochilaWindow._host) {
		MochilaWindow._host.style.display = 'none';
	}
}

/**
 * Initialize events
 */
MochilaWindow.init = function init() {
	const root = this.getRoot();

	this.draggable('.mw-bar');

	const close = root.querySelector('.mw-close');
	if (close) {
		close.addEventListener('click', _hide);
	}

	// Escape fecha quando a janela esta visivel (igual as janelas nativas).
	if (!window.__mochilaWindowEscape) {
		window.addEventListener('keydown', function (event) {
			if (event.key !== 'Escape') {
				return;
			}
			if (!MochilaWindow.__active || !MochilaWindow._host
				|| MochilaWindow._host.style.display === 'none') {
				return;
			}
			event.stopPropagation();
			_hide();
		}, true);
		window.__mochilaWindowEscape = true;
	}
};

/**
 * Once appended: position from the saved preference and draw.
 */
MochilaWindow.onAppend = function onAppend() {
	const rect = this._host.getBoundingClientRect();
	Object.assign(this._host.style, {
		top: Math.min(Math.max(0, _preferences.y), Renderer.height - rect.height) + 'px',
		left: Math.min(Math.max(0, _preferences.x), Renderer.width - rect.width) + 'px'
	});
	_lastSig = '';
	_render(true);
	_startTimer();
};

/**
 * When the window is removed
 */
MochilaWindow.onRemove = function onRemove() {
	_savePosition();
	_stopTimer();
};

/**
 * Clean up
 */
MochilaWindow.clean = function clean() {
	_preferences.save();
};

MochilaWindow.toggle = function toggle() {
	if (!this.__active || !this._host || this._host.style.display === 'none') {
		this.append();
		this._host.style.display = '';
		_lastSig = '';
		_render(true);
		_startTimer();
		if (typeof this._fixPositionOverflow === 'function') {
			this._fixPositionOverflow();
		}
	} else {
		_hide();
	}
};

export default UIManager.addComponent(MochilaWindow);
