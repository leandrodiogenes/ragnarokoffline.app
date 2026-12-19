/**
 * UI/Components/AutoSellWindow/AutoStoreWindow.js — a janela do Auto Store (guardar o excedente no
 * armazém e repor do armazém). O conteúdo é o AutoStorePane.js; o servidor é o C++ do map-server
 * (@autostore em third-party/autocaca/.../autoitens.cpp), que lê as mesmas regras do antigo mod
 * auto-store. Abre pelo botão fixo da HUD (AutoStoreIcon, segunda fila) e roda aqui o ciclo de 8 s.
 *
 * Instalado por scripts/mochila/autosell.py (junto do Auto Sell). Doc: ro-source/AUTOITENS-PROJECT.md.
 */
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { mountStorePane, showStorePane, storeTick, dropItem, ruleFor as storeRuleFor } from './AutoStorePane.js';
import { makeHudIcon } from './HudIcon.js';
import html from './AutoStoreWindow.html?raw';
import css from './AutoStoreWindow.css?raw';

const AutoStoreWindow = new GUIComponent('AutoStoreWindow', css);
AutoStoreWindow.render = () => html;

const SIZE = { w: 720, h: 600, minW: 560, minH: 420, maxW: 1800, maxH: 1400 };
const prefs = Preferences.get('AutoStoreWindow', { x: 240, y: 100, w: SIZE.w, h: SIZE.h }, 1.0);

let ask = null;
let ticking = false;

const root = () => AutoStoreWindow.getRoot();
const $ = s => root()?.querySelector(s);

// ---------------------------------------------------------------------------
// Ciclo de 8 s: guarda e repõe (o servidor responde "desligado" se estiver desligado)
// ---------------------------------------------------------------------------
async function tick() {
	if (!ask || ticking || !Session.Entity) return;
	ticking = true;
	try {
		const text = await storeTick(Session.Character?.GID ?? null);
		if (text) ChatBox.addText(text, ChatBox.TYPE.BLUE, ChatBox.FILTER.PUBLIC_LOG);
	} catch (e) {
		// automático: troca de mapa/warp perde pedidos; tenta de novo no próximo ciclo
	} finally {
		ticking = false;
	}
}
setInterval(tick, 8000);

// ---------------------------------------------------------------------------
// Tamanho
// ---------------------------------------------------------------------------
function applySize(w, h) {
	w = Math.round(Math.min(SIZE.maxW, Math.max(SIZE.minW, w || SIZE.w)));
	h = Math.round(Math.min(SIZE.maxH, Math.max(SIZE.minH, h || SIZE.h)));
	AutoStoreWindow._host.style.width = `${w}px`;
	const box = $('#AutoStoreWindow');
	if (box) box.style.height = `${h}px`;
}

function initResize() {
	const handle = $('.aw-resize');
	handle.addEventListener('mousedown', event => {
		event.preventDefault();
		event.stopImmediatePropagation();
		const host = AutoStoreWindow._host;
		const box = $('#AutoStoreWindow');
		const scale = (host.getBoundingClientRect().width / host.offsetWidth) || 1;
		const sx = event.clientX, sy = event.clientY, sw = host.offsetWidth, sh = box.offsetHeight;
		const move = ev => applySize(sw + (ev.clientX - sx) / scale, sh + (ev.clientY - sy) / scale);
		const up = () => {
			document.removeEventListener('mousemove', move, true);
			document.removeEventListener('mouseup', up, true);
			prefs.w = host.offsetWidth;
			prefs.h = box.offsetHeight;
			prefs.save?.();
		};
		document.addEventListener('mousemove', move, true);
		document.addEventListener('mouseup', up, true);
	});
	handle.addEventListener('dblclick', () => { prefs.w = SIZE.w; prefs.h = SIZE.h; prefs.save?.(); applySize(SIZE.w, SIZE.h); });
}

// ---------------------------------------------------------------------------
// Ciclo de vida
// ---------------------------------------------------------------------------
AutoStoreWindow.setTransport = fn => { ask = fn; };

AutoStoreWindow.open = function () {
	if (!this.__active) this.append();
	showStorePane();
};
AutoStoreWindow.toggle = function () { if (this.__active) this.remove(); else this.open(); };
/** Menu do item: abre a janela no editor da regra do item (`from` 'Storage' = regra de repor). */
AutoStoreWindow.editFor = function (id, from) { this.open(); dropItem(id, from); };
/** Filtro de Loot (épico 48, #885): texto da regra do item ('' = sem regra), sem abrir a janela. */
AutoStoreWindow.ruleFor = id => storeRuleFor(id);

AutoStoreWindow.init = function () {
	this._host.style.left = `${prefs.x}px`;
	this._host.style.top = `${prefs.y}px`;
	this.draggable('.aw-titlebar');
	$('.aw-close').addEventListener('click', () => this.remove());
	mountStorePane($('.st-body'), () => ask, on => storeIcon.update(on));
	initResize();
	initDrop();
};

// ---------------------------------------------------------------------------
// Arrastar um item da mochila ou do armazém para qualquer ponto da janela = criar/editar a regra.
// Ao começar a arrastar um item (em qualquer janela), a janela mostra "Solte aqui".
// ---------------------------------------------------------------------------
const DRAG_FROM = new Set(['Inventory', 'Storage', 'Equipment', 'CartItems', 'MercadoArmazem']);

function draggedItem(event) {
	let data = window._OBJ_DRAG_;
	if (!data && event?.dataTransfer) {
		try { data = JSON.parse(event.dataTransfer.getData('Text')); } catch (e) { data = null; }
	}
	return data?.type === 'item' && DRAG_FROM.has(data.from) && data.data?.ITID > 0 ? data : null;
}

function initDrop() {
	const box = $('#AutoStoreWindow');
	const setDrag = on => box.classList.toggle('st-dragging', on);
	// dragstart sobe do shadow DOM do inventário/armazém (evento composto); o _OBJ_DRAG_ é preenchido
	// pelo handler do próprio item, então olha logo depois
	document.addEventListener('dragstart', () => setTimeout(() => {
		if (AutoStoreWindow.__active && draggedItem()) setDrag(true);
	}, 0), true);
	const stop = () => { setDrag(false); box.classList.remove('st-over'); };
	document.addEventListener('dragend', stop, true);
	document.addEventListener('drop', () => setTimeout(stop, 0), true);
	box.addEventListener('dragover', e => {
		if (!draggedItem()) return;
		e.preventDefault();
		e.stopImmediatePropagation();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
		box.classList.add('st-dragging', 'st-over');
	});
	box.addEventListener('dragleave', e => { if (!box.contains(e.relatedTarget)) box.classList.remove('st-over'); });
	box.addEventListener('drop', e => {
		const data = draggedItem(e);
		stop();
		if (!data) return;
		e.preventDefault();
		e.stopImmediatePropagation();
		delete window._OBJ_DRAG_;
		dropItem(Number(data.data.ITID), data.from);
	});
}

AutoStoreWindow.onAppend = function () {
	applySize(prefs.w, prefs.h);
};

AutoStoreWindow.onKeyDown = function (event) {
	if (event.key === 'Escape') { this.remove(); return false; }
	return true;
};

AutoStoreWindow.onRemove = function () {
	ItemTooltip.hide();
	prefs.x = this._host.offsetLeft;
	prefs.y = this._host.offsetTop;
	prefs.save?.();
};

globalThis.__autoStoreWindow = AutoStoreWindow;

// Botão fixo da HUD (segunda fila, embaixo do Selo). Arte própria: baú com seta entrando.
export const storeIcon = makeHudIcon({
	name: 'AutoStoreIcon',
	right: 403,
	title: 'Auto Store',
	svg: '<svg viewBox="0 0 32 32" aria-hidden="true">'
		+ '<path d="M5 15h22v11H5zM5 15l2.5-5h17l2.5 5" fill="none" stroke="#f2c96b" stroke-width="2.2" stroke-linejoin="round"/>'
		+ '<path d="M14 19h4v3h-4z" fill="#ffe7a8"/>'
		+ '<path d="M16 2v8M12.5 6.5L16 10l3.5-3.5" fill="none" stroke="#ffe7a8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'
		+ '</svg>',
	onClick: () => AutoStoreWindow.toggle()
});

export default UIManager.addComponent(AutoStoreWindow);
