/**
 * UI/Components/MercadoWindow/MercadoWindow.js — a janela do Mercado Central.
 *
 * O servidor (mod `mercado-central`, npc/mercado.txt) é a autoridade: o livro
 * de ofertas e o Armazém do Mercado ficam no mod store. A janela só mostra e
 * pede, pela ponte dos mods (`@mercado <id> <op>` → `@@reply`):
 *   lista                 tudo o que as lojas abertas vendem, agrupado por item
 *   ofertas <item>        as ofertas de um item (refino, cartas, opções, vendedor)
 *   comprarm <p> <s> <q>  compra uma oferta -> Armazém do Mercado
 *   armazem | sacar <k> <q> | depositar <índice> <q>
 *
 * Duas peças: MercadoIcon (botão flutuante na HUD, à esquerda das Caçadas) e
 * MercadoWindow. Arrastar: da mochila para a grade do Armazém guarda; da grade
 * para a mochila saca (InventoryCommon.onDrop aceita `from: 'MercadoArmazem'`,
 * patch em scripts/mochila/mercado.py).
 *
 * Instalado por scripts/mochila/mercado.py.
 */
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import Preferences from 'Core/Preferences.js';
import DB from 'DB/DBManager.js';
import InputBox from 'UI/Components/InputBox/InputBox.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import ItemInfo from 'UI/Components/ItemInfo/ItemInfo.js';
import ItemTooltip, { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { item as clientItem, itemIcon } from 'Plugins/Ragnarok/PluginWindows.mjs';
import html from './MercadoWindow.html?raw';
import css from './MercadoWindow.css?raw';

const CMD = 'mercado';
const MercadoWindow = new GUIComponent('MercadoWindow', css);
MercadoWindow.render = () => html;
const position = Preferences.get('MercadoWindow', { x: 220, y: 90 }, 1.0);

const CATS = [
	[0, 'Todos'], [1, 'Armas'], [2, 'Equipamentos'], [3, 'Acessórios'], [5, 'Cartas'],
	[6, 'Consumíveis'], [7, 'Materiais'], [8, 'Munição'], [4, 'Visuais'], [9, 'Pets']
];
const PER_PAGE = 40;

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
let ask = null;
let keepOpen = false;
let tab = 'comprar';
let lista = [];            // [{ id, min, qty, offers, rmin, rmax, cat, var }]
let cat = 0;
let page = 0;
let detail = 0;            // item aberto no detalhe (0 = lista)
let offers = [];
let wh = [];               // [{ key, item }]
let whMax = 0;
let busy = false;

const root = () => MercadoWindow.getRoot();
const $ = s => root()?.querySelector(s);
const fmt = n => Number(n || 0).toLocaleString('pt-BR');

function el(tag, className, text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

function message(text, kind) {
	const s = $('.mw-status');
	if (!s) return;
	s.textContent = text || '';
	s.className = `mw-status ${kind || ''}`;
}

function baseName(id) {
	return clientItem(id)?.name || DB.getItemInfo(id)?.identifiedDisplayName || `Item #${id}`;
}

function iconBox(id, className = 'mw-icon') {
	const box = el('span', className);
	const img = el('img');
	img.alt = '';
	itemIcon(id).then(url => { if (url) img.src = url; });
	box.append(img);
	return box;
}

/** "id.valor.param/..." -> Options[1..5] como o client guarda. */
function parseOptions(text) {
	const out = [];
	for (let i = 1; i <= 5; i++) out[i] = { index: 0, value: 0, param: 0 };
	String(text || '').split('/').filter(Boolean).slice(0, 5).forEach((o, i) => {
		const [index, value, param] = o.split('.').map(Number);
		out[i + 1] = { index, value, param };
	});
	return out;
}

/** O item como o inventário o guarda (nome com refino/cartas, tooltip). */
function asClientItem(id, refine, attr, cards, opts, count) {
	return {
		ITID: id, IsIdentified: 1, IsDamaged: 0, count: count || 1,
		RefiningLevel: refine || 0, attribute: attr || 0,
		slot: { card1: cards[0] || 0, card2: cards[1] || 0, card3: cards[2] || 0, card4: cards[3] || 0 },
		Options: parseOptions(opts), type: DB.getItemInfo(id)?.type
	};
}

/** Clique direito: a janela de detalhe do próprio jogo (como no inventário/Kafra). */
function itemInfo(item, event) {
	event?.preventDefault?.();
	event?.stopImmediatePropagation?.();
	ItemTooltip.hide();
	const it = typeof item === 'number' ? { ITID: item, IsIdentified: 1, count: 1, type: DB.getItemInfo(item)?.type ?? 3 } : item;
	if (!it?.ITID || !DB.getItemInfo(it.ITID)) return;
	if (ItemInfo.uid === it.ITID && ItemInfo.__active) { ItemInfo.remove(); return; }
	ItemInfo.append();
	ItemInfo.uid = it.ITID;
	ItemInfo.setItem(it);
}

async function request(line) {
	if (!ask) throw new Error('Servidor indisponível.');
	return String(await ask(CMD, line, 10000));
}

function setSide(zeny, used, max) {
	if (zeny !== undefined && $('.mw-zeny')) $('.mw-zeny').textContent = `${fmt(zeny)} z`;
	if (used !== undefined && $('.mw-wh')) {
		whMax = max;
		$('.mw-wh').textContent = `${fmt(used)} / ${fmt(max)}`;
		$('.mw-whbar i').style.width = `${max ? Math.min(100, used * 100 / max) : 0}%`;
	}
}

// ---------------------------------------------------------------------------
// Comprar
// ---------------------------------------------------------------------------
async function refreshLista(quiet) {
	if (!quiet) message('Carregando o mercado...');
	try {
		const p = (await request('lista')).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida.');
		setSide(+p[1], +p[2], +p[3]);
		lista = (p[4] || '').split(';').filter(Boolean).map(r => {
			const c = r.split(',').map(Number);
			return { id: c[0], min: c[1], qty: c[2], offers: c[3], rmin: c[4], rmax: c[5], cat: c[6], var: c[7] ? (c[7] - 1000) / 10 : 0 };
		});
		if (!quiet) message(`${fmt(lista.length)} itens à venda em ${fmt(lista.reduce((s, x) => s + x.offers, 0))} ofertas.`);
		drawCats();
		drawRows();
	} catch (e) { message(e.message, 'error'); }
}

function filtered() {
	const q = ($('.mw-search')?.value || '').trim().toLowerCase();
	const onlyRef = $('.mw-onlyref')?.checked;
	let out = lista.filter(x => (!cat || x.cat === cat) && (!onlyRef || x.rmax > 0) && (!q || baseName(x.id).toLowerCase().includes(q)));
	const sort = $('.mw-sort')?.value || 'preco';
	const by = {
		preco: (a, b) => a.min - b.min,
		precod: (a, b) => b.min - a.min,
		nome: (a, b) => baseName(a.id).localeCompare(baseName(b.id)),
		estoque: (a, b) => b.qty - a.qty,
		var: (a, b) => b.var - a.var,
		vard: (a, b) => a.var - b.var
	}[sort];
	out.sort(by);
	return out;
}

function drawCats() {
	const box = $('.mw-cats');
	if (!box) return;
	box.textContent = '';
	for (const [code, label] of CATS) {
		const n = code ? lista.filter(x => x.cat === code).length : lista.length;
		if (code && !n) continue;
		const b = el('button', `mw-cat${cat === code ? ' on' : ''}`);
		b.append(el('span', '', label), el('em', '', fmt(n)));
		b.addEventListener('click', () => {
			// trocar de categoria sai do detalhe de ofertas e mostra a lista dela
			if (detail) closeDetail();
			cat = code; page = 0; drawCats(); drawRows();
		});
		box.append(b);
	}
}

function varCell(v) {
	const s = el('span', v > 0.05 ? 'up' : v < -0.05 ? 'down' : 'flat');
	s.textContent = v > 0.05 ? `▲ ${v.toFixed(1)}%` : v < -0.05 ? `▼ ${Math.abs(v).toFixed(1)}%` : '—';
	return s;
}

function drawRows() {
	const box = $('.mw-rows');
	if (!box) return;
	const all = filtered();
	const pages = Math.max(1, Math.ceil(all.length / PER_PAGE));
	if (page >= pages) page = pages - 1;
	box.textContent = '';
	if (!all.length) box.append(el('div', 'mw-empty', lista.length ? 'Nada encontrado com esses filtros.' : 'Nenhuma loja aberta agora.'));
	for (const x of all.slice(page * PER_PAGE, (page + 1) * PER_PAGE)) {
		const row = el('div', 'mw-row');
		const name = el('span', 'mw-name', baseName(x.id));
		if (x.rmax > 0) name.append(el('small', '', x.rmin === x.rmax ? `+${x.rmax}` : `+${x.rmin}~+${x.rmax}`));
		name.append(el('em', '', `${x.offers} oferta${x.offers > 1 ? 's' : ''}`));
		row.append(iconBox(x.id), name, el('span', 'mw-price', `${fmt(x.min)} z`), varCell(x.var), el('span', '', fmt(x.qty)));
		ItemTooltip.attach(row, x.id);
		row.addEventListener('contextmenu', e => itemInfo(x.id, e));
		row.addEventListener('click', () => openDetail(x.id));
		box.append(row);
	}
	$('.mw-pageinfo').textContent = `${page + 1} / ${pages}  (${fmt(all.length)} itens)`;
	$('.mw-prev').disabled = page <= 0;
	$('.mw-next').disabled = page >= pages - 1;
}

async function openDetail(id) {
	detail = id;
	$('.mw-listarea').hidden = true;
	$('.mw-detail').hidden = false;
	$('.mw-dicon').textContent = '';
	$('.mw-dicon').append(iconBox(id));
	$('.mw-dname').textContent = baseName(id);
	$('.mw-dsum').textContent = '';
	$('.mw-offers').textContent = '';
	await refreshOffers();
}

function closeDetail() {
	detail = 0;
	ItemTooltip.hide();
	$('.mw-detail').hidden = true;
	$('.mw-listarea').hidden = false;
}

async function refreshOffers() {
	if (!detail) return;
	try {
		const p = (await request(`ofertas ${detail}`)).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida.');
		offers = (p[2] || '').split(';').filter(Boolean).map(r => {
			const c = r.split(':');
			return {
				person: +c[0], slot: c[1], qty: +c[2], price: +c[3],
				item: asClientItem(+p[1], +c[4], +c[5], [+c[6], +c[7], +c[8], +c[9]], c[10], +c[2]),
				seller: c.slice(11).join(':')
			};
		}).sort((a, b) => a.price - b.price);
		drawOffers();
	} catch (e) { message(e.message, 'error'); }
}

function drawOffers() {
	const box = $('.mw-offers');
	box.textContent = '';
	const total = offers.reduce((s, o) => s + o.qty, 0);
	$('.mw-dsum').textContent = offers.length ? `${offers.length} oferta${offers.length > 1 ? 's' : ''} · ${fmt(total)} un. · a partir de ${fmt(offers[0].price)} z` : '';
	if (!offers.length) { box.append(el('div', 'mw-empty', 'Esse item esgotou. Volte para a lista.')); return; }
	for (const o of offers) {
		const row = el('div', 'mw-orow');
		const qty = el('input');
		qty.type = 'number';
		qty.min = '1';
		qty.max = String(o.qty);
		qty.value = '1';
		const btn = el('button', 'mw-btn buy', 'Comprar');
		let armed = 0;
		btn.addEventListener('click', () => {
			const q = Math.max(1, Math.min(o.qty, Math.floor(+qty.value || 1)));
			const cost = q * o.price;
			// confirmação no próprio botão (2 cliques), sem diálogo
			if (!armed) {
				armed = setTimeout(() => { armed = 0; btn.classList.remove('confirm'); btn.textContent = 'Comprar'; }, 3500);
				btn.classList.add('confirm');
				btn.textContent = `${fmt(cost)} z?`;
				return;
			}
			clearTimeout(armed);
			armed = 0;
			buy(o, q);
		});
		const buyBox = el('span', 'mw-buy');
		if (o.qty > 1) buyBox.append(qty);
		buyBox.append(btn);
		row.append(iconBox(o.item.ITID), el('span', 'mw-name', itemName(o.item)), el('span', 'mw-seller', o.seller), el('span', '', fmt(o.qty)), el('span', 'mw-price', `${fmt(o.price)} z`), buyBox);
		ItemTooltip.attach(row.children[1], () => o.item);
		row.addEventListener('contextmenu', e => itemInfo(o.item, e));
		box.append(row);
	}
}

async function buy(o, q) {
	if (busy) return;
	busy = true;
	message('Comprando...');
	try {
		const p = (await request(`comprarm ${o.person} ${o.slot} ${q}`)).split('|');
		message(p.slice(1).join('|'), p[0] === 'ok' ? 'ok' : 'error');
		if (p[0] === 'ok') ChatBox.addText(`[Mercado] ${p.slice(1).join('|')}`, ChatBox.TYPE.BLUE, ChatBox.FILTER.PUBLIC_LOG);
	} catch (e) { message(e.message, 'error'); }
	busy = false;
	await refreshOffers();
	refreshLista(true);
}

// ---------------------------------------------------------------------------
// Armazém
// ---------------------------------------------------------------------------
async function refreshWh(quiet) {
	try {
		const p = (await request('armazem')).split('|');
		if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida.');
		setSide(+p[3], +p[1], +p[2]);
		wh = (p[4] || '').split(';').filter(Boolean).map(r => {
			const c = r.split(':');
			// chave:item:qtd:refino:atributo:c1:c2:c3:c4:opções
			return { key: c[0], item: asClientItem(+c[1], +c[3], +c[4], [+c[5], +c[6], +c[7], +c[8]], c[9], +c[2]) };
		});
		if (!quiet) message(`${fmt(wh.length)} de ${fmt(whMax)} slots usados no Armazém do Mercado.`);
		drawWh();
	} catch (e) { message(e.message, 'error'); }
}

function drawWh() {
	const grid = $('.mw-grid');
	if (!grid) return;
	const q = ($('.mw-whsearch')?.value || '').trim().toLowerCase();
	grid.textContent = '';
	const list = wh.filter(w => !q || itemName(w.item).toLowerCase().includes(q));
	if (!list.length) {
		const empty = el('div', 'mw-empty', wh.length ? 'Nada com esse nome.' : 'Vazio. Compre pela aba Comprar ou arraste itens da mochila para cá.');
		empty.style.gridColumn = '1 / -1';
		grid.append(empty);
	}
	for (const w of list) {
		const cell = el('div', 'mw-cell');
		cell.draggable = true;
		const img = el('img');
		img.alt = '';
		itemIcon(w.item.ITID).then(url => { if (url) img.src = url; });
		cell.append(img);
		if (w.item.count > 1) cell.append(el('b', '', fmt(w.item.count)));
		if (w.item.RefiningLevel) cell.append(el('i', '', `+${w.item.RefiningLevel}`));
		ItemTooltip.attach(cell, () => w.item, { note: () => (w.item.count > 1 ? `${fmt(w.item.count)} un.` : '') });
		cell.addEventListener('dragstart', event => {
			ItemTooltip.hide();
			event.dataTransfer.setData('Text', JSON.stringify((window._OBJ_DRAG_ = {
				type: 'item', from: 'MercadoArmazem',
				data: Object.assign({}, w.item, { index: w.key })
			})));
		});
		cell.addEventListener('dragend', () => { delete window._OBJ_DRAG_; });
		cell.addEventListener('dblclick', () => askCount(w.item.count, n => take(w.key, n)));
		cell.addEventListener('contextmenu', e => itemInfo(w.item, e));
		// Ctrl+clique: saca a pilha inteira, sem perguntar (como o quick-move na Kafra)
		cell.addEventListener('click', e => {
			if (!e.ctrlKey || e.button !== 0) return;
			e.preventDefault();
			e.stopImmediatePropagation();
			take(w.key, w.item.count || 1);
		});
		grid.append(cell);
	}
}

/** Pergunta a quantidade (InputBox nativo) quando houver mais de uma. */
function askCount(max, done) {
	if (max <= 1) { done(1); return; }
	InputBox.append();
	InputBox.setType('number', false, max);
	InputBox.onSubmitRequest = value => {
		InputBox.remove();
		const n = Math.max(1, Math.min(max, parseInt(value, 10) || 0));
		if (n) done(n);
	};
}

async function take(key, n) {
	if (busy) return;
	busy = true;
	try {
		const p = (await request(`sacar ${key} ${n}`)).split('|');
		message(p.slice(1).join('|'), p[0] === 'ok' ? 'ok' : 'error');
	} catch (e) { message(e.message, 'error'); }
	busy = false;
	refreshWh(true);
}

async function deposit(index, n) {
	if (busy) return;
	busy = true;
	try {
		const p = (await request(`depositar ${index} ${n}`)).split('|');
		message(p.slice(1).join('|'), p[0] === 'ok' ? 'ok' : 'error');
	} catch (e) { message(e.message, 'error'); }
	busy = false;
	refreshWh(true);
}

/** Item da mochila solto na grade do Armazém. */
function onGridDrop(event) {
	event.preventDefault();
	event.stopImmediatePropagation();
	$('.mw-grid')?.classList.remove('dropping');
	let data;
	try { data = JSON.parse(event.dataTransfer.getData('Text')); } catch (e) { return; }
	if (data?.type !== 'item' || data.from !== 'Inventory' || !data.data) return;
	const it = data.data;
	askCount(it.count || 1, n => deposit(it.index, n));
}

// ---------------------------------------------------------------------------
// Componente
// ---------------------------------------------------------------------------
function showTab(name) {
	tab = name;
	root().querySelectorAll('.mw-nav[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
	root().querySelectorAll('.mw-page').forEach(p => { p.hidden = p.dataset.page !== name; });
	ItemTooltip.hide();
	if (name === 'armazem') refreshWh();
	else refreshLista();
}

MercadoWindow.setTransport = fn => { ask = fn; };

/** `@@event mercado abrir` abre a janela (o `loja` fica com o MercadoStreet). */
MercadoWindow.serverEvent = function (text) {
	const op = String(text || '').trim().split(/\s+/)[0];
	if (op === 'abrir') this.open();
};

/** Mochila -> chamado pelo InventoryCommon.onDrop com um item do Armazém. */
MercadoWindow.dropToInventory = function (item) {
	askCount(item.count || 1, n => take(item.index, n));
};

MercadoWindow.open = function () {
	keepOpen = true;
	if (!this.__active) this.append();
	showTab(tab);
};
MercadoWindow.close = function () { keepOpen = false; this.remove(); };
MercadoWindow.toggle = function () { if (this.__active) this.close(); else this.open(); };

MercadoWindow.init = function () {
	this._host.style.left = `${position.x}px`;
	this._host.style.top = `${position.y}px`;
	this.draggable('.mw-titlebar');
	$('.mw-close').addEventListener('click', () => this.close());
	root().querySelectorAll('.mw-nav[data-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
	$('.mw-refresh').addEventListener('click', () => refreshLista());
	$('.mw-whrefresh').addEventListener('click', () => refreshWh());
	$('.mw-back').addEventListener('click', closeDetail);
	$('.mw-prev').addEventListener('click', () => { page--; drawRows(); });
	$('.mw-next').addEventListener('click', () => { page++; drawRows(); });
	$('.mw-sort').addEventListener('change', () => { page = 0; drawRows(); });
	$('.mw-onlyref').addEventListener('change', () => { page = 0; drawRows(); });
	let typing = 0;
	$('.mw-search').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { page = 0; drawRows(); }, 150); });
	$('.mw-whsearch').addEventListener('input', () => drawWh());
	// o jogo não pode ler as teclas digitadas na busca
	root().querySelectorAll('input').forEach(i => i.addEventListener('keydown', e => e.stopPropagation()));
	const grid = $('.mw-grid');
	grid.addEventListener('dragover', e => { e.preventDefault(); grid.classList.add('dropping'); });
	grid.addEventListener('dragleave', () => grid.classList.remove('dropping'));
	grid.addEventListener('drop', onGridDrop);
};

MercadoWindow.onAppend = function () {
	if (detail) closeDetail();
};

MercadoWindow.onKeyDown = function (event) {
	if (event.key === 'Escape') { this.close(); return false; }
	return true;
};

MercadoWindow.onRemove = function () {
	ItemTooltip.hide();
	position.x = this._host.offsetLeft;
	position.y = this._host.offsetTop;
	position.save?.();
};

/**
 * Mochila -> Armazém pelo atalho nativo de transferir (Alt+clique direito no
 * item; o mod quick-move transforma Ctrl+clique nele). Chamado no começo do
 * transferItemToOtherUI do InventoryCommon: só age com a aba Armazém aberta e
 * a Kafra fechada (com a Kafra aberta, o item continua indo para ela).
 */
MercadoWindow.depositFromInventory = function (item) {
	if (!this.__active || tab !== 'armazem' || !item) return false;
	const storage = UIManager.getComponent('Storage');
	if (storage?._host?.isConnected && storage._host.style.display !== 'none') return false;
	deposit(item.index, item.count || 1);
	return true;
};

globalThis.__mercadoWindow = MercadoWindow;

// Alt+X abre/fecha o Mercado (como o Alt+N dos Companions).
addEventListener('keydown', event => {
	if (!event.altKey || event.ctrlKey || event.shiftKey || event.metaKey || event.repeat) return;
	if (event.code !== 'KeyX' || !ask) return;   // sem ponte = ainda fora do jogo
	event.preventDefault();
	event.stopPropagation();
	MercadoWindow.toggle();
}, true);

// ---------------------------------------------------------------------------
// Botão flutuante da HUD: à esquerda do Affix Workshop (299px), que fica à
// esquerda das Caçadas (247px), do Bounty (195px) e do Cash Shop (145px).
// ---------------------------------------------------------------------------
const iconCss = `:host{right:351px;top:17px;width:48px;height:48px;z-index:60}
#MercadoIcon{position:relative;width:48px;height:48px}
#MercadoIcon button{width:43px;height:43px;padding:0;border:1px solid #b89149;border-radius:8px;background:linear-gradient(#5a3b2c,#22262d);cursor:pointer;box-shadow:0 2px 6px #0008;display:flex;align-items:center;justify-content:center}
#MercadoIcon button:hover{border-color:#ffe1a0;background:linear-gradient(#78513b,#2b3038)}
#MercadoIcon svg{width:30px;height:30px;pointer-events:none;filter:drop-shadow(0 1px 1px #000)}`;
const ICON_SVG = '<svg viewBox="0 0 32 32" aria-hidden="true">'
	+ '<path d="M4 12h24l-2 15H6z" fill="none" stroke="#f2c96b" stroke-width="2.2" stroke-linejoin="round"/>'
	+ '<path d="M10 12V9a6 6 0 0 1 12 0v3" fill="none" stroke="#f2c96b" stroke-width="2.2"/>'
	+ '<circle cx="16" cy="19.5" r="3.4" fill="none" stroke="#ffe7a8" stroke-width="1.8"/>'
	+ '<path d="M16 17.6v3.8" stroke="#ffe7a8" stroke-width="1.6" stroke-linecap="round"/>'
	+ '</svg>';
const MercadoIcon = new GUIComponent('MercadoIcon', iconCss);
MercadoIcon.render = () => `<div id="MercadoIcon"><button title="Mercado Central">${ICON_SVG}</button></div>`;
MercadoIcon.needFocus = false;
MercadoIcon.mouseMode = GUIComponent.MouseMode.CROSS;
MercadoIcon.init = function () {
	const button = this.getRoot().querySelector('button');
	button.addEventListener('mousedown', event => event.stopImmediatePropagation());
	button.addEventListener('click', () => MercadoWindow.toggle());
};
// O ícone volta a cada mapa pronto; reabre a janela se o jogador a deixou aberta.
MercadoIcon.onAppend = function () {
	if (keepOpen && !MercadoWindow.__active) MercadoWindow.open();
};

export default UIManager.addComponent(MercadoWindow);
export const mercadoIcon = UIManager.addComponent(MercadoIcon);
