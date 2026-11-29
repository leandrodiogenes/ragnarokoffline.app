/**
 * UI/Components/ItemTooltip/ItemTooltip.js — the shared item hover tooltip.
 *
 * One floating box for the whole client, above every window: it lives in its
 * own shadow root on <body>, is position:fixed, never takes the mouse, and
 * follows the cursor (below-right, flipping at the screen edges) so it never
 * covers the thing being pointed at.
 *
 *   import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
 *   const detach = ItemTooltip.attach(element, 501);          // an item id
 *   ItemTooltip.attach(element, () => inventoryItem);           // or an item, read on hover
 *   ItemTooltip.attach(element, id, { note: () => '12/40' });   // optional extra line
 *   ItemTooltip.show(item, clientX, clientY); ItemTooltip.hide();
 *
 * `item` is an id or an item as the inventory holds it ({ ITID, IsIdentified,
 * RefiningLevel, slot, Options, ... }), so the name carries refine and cards.
 *
 * What the box shows is built by the `sections` list, in order. v1 has only
 * the name; later sections (art, slots, ATK/DEF, weight, jobs, options) are
 * added here and every window that uses the tooltip gets them.
 *
 * Installed by scripts/mochila/tooltip.py (copied next to this file's CSS).
 */
import DB from 'DB/DBManager.js';
import css from './ItemTooltip.css?raw';

let host = null;
let box = null;
let current = null;  // the element the shown tooltip belongs to

// A list redrawn under the mouse removes the hovered element without a
// mouseleave: drop the box once the pointer is no longer over its element.
document.addEventListener('mousemove', event => {
	if (current && (!current.isConnected || !event.composedPath().includes(current))) hide();
}, true);

function ensure() {
	if (box && host?.isConnected) return box;
	host = document.createElement('div');
	host.id = 'ItemTooltip';
	host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483000;pointer-events:none';
	const shadow = host.attachShadow({ mode: 'open' });
	const style = document.createElement('style');
	style.textContent = css;
	box = document.createElement('div');
	box.className = 'tip';
	shadow.append(style, box);
	document.body.appendChild(host);
	return box;
}

/** An id or an inventory item, as the item object the DB helpers take. */
export function asItem(item) {
	if (item && typeof item === 'object') return item.ITID ? item : null;
	const id = Number(item);
	return Number.isInteger(id) && id > 0 ? { ITID: id, IsIdentified: 1, count: 1 } : null;
}

/** The item's display name with refine, slots and cards, or null. */
export function itemName(item) {
	const it = asItem(item);
	if (!it) return null;
	try {
		const name = DB.getItemName(it);
		if (name) return name;
	} catch (e) { /* unknown item: fall through */ }
	return DB.getItemInfo(it.ITID)?.identifiedDisplayName || `Item #${it.ITID}`;
}

/**
 * Builders for the box, in order. Each gets (item, options) and returns a
 * node or null. Push a new one to grow the tooltip everywhere at once.
 */
export const sections = [
	function name(item) {
		const el = document.createElement('div');
		el.className = 'name';
		el.textContent = itemName(item);
		return el;
	},
	function note(item, options) {
		const text = typeof options.note === 'function' ? options.note() : options.note;
		if (!text) return null;
		const el = document.createElement('div');
		el.className = 'note';
		el.textContent = text;
		return el;
	},
	market
];

// ---------------------------------------------------------------------------
// "Informação do Mercado" (mod mercado-central): preço de mercado, menor oferta,
// variação, quanto está à venda e quanto o NPC paga. Quem sabe perguntar ao
// servidor registra um provedor (MercadoWindow: `@mercado info <id>`); sem ele,
// a seção não aparece. Cache de 2 min por item; um pedido por item por vez.
// ---------------------------------------------------------------------------
let marketFn = null;
const marketCache = new Map();   // id -> { at, data }
const marketAsking = new Set();
let lastShow = null;             // { item, x, y, options } do que está na tela

export function setMarket(fn) { marketFn = fn; }

const fmt = n => Number(n || 0).toLocaleString('pt-BR');

// Só pergunta se o mouse ficar 250 ms no item: passar o mouse por uma lista
// inteira não pode virar dezenas de pedidos na fila.
let marketWait = 0;
function askMarket(id) {
	if (!marketFn || marketAsking.has(id)) return;
	clearTimeout(marketWait);
	marketWait = setTimeout(() => {
		if (lastShow && asItem(lastShow.item)?.ITID === id) fetchMarket(id);
	}, 250);
}
function fetchMarket(id) {
	if (marketAsking.has(id)) return;
	marketAsking.add(id);
	Promise.resolve(marketFn(id)).then(data => {
		marketCache.set(id, { at: Date.now(), data });
	}).catch(() => {
		marketCache.set(id, { at: Date.now() - 90000, data: null });   // tenta de novo em ~30 s
	}).finally(() => {
		marketAsking.delete(id);
		// ainda é o item na tela: redesenha com os dados
		if (lastShow && asItem(lastShow.item)?.ITID === id && box?.style.display === 'block') {
			show(lastShow.item, lastShow.x, lastShow.y, lastShow.options);
		}
	});
}

function market(item, options) {
	if (!marketFn || options.market === false) return null;
	const id = item.ITID;
	const hit = marketCache.get(id);
	if (!hit || Date.now() - hit.at > 120000) askMarket(id);
	const el = document.createElement('div');
	el.className = 'market';
	if (!hit) { el.append(line('Mercado', 'consultando…')); return el; }
	const m = hit.data;
	if (!m || !m.P) return null;   // o mercado não negocia este item
	const head = document.createElement('div');
	head.className = 'mhead';
	head.textContent = 'Informação do Mercado';
	el.append(head);
	el.append(line('Preço de mercado', `${fmt(m.P)} z`, 'gold'));
	el.append(line('Menor oferta', m.min ? `${fmt(m.min)} z` : 'ninguém vendendo'));
	if (m.stock) el.append(line('À venda', `${fmt(m.stock)} un.`));
	const v = (m.idx - 1000) / 10;
	if (m.idx && Math.abs(v) >= 0.1) el.append(line('Variação', `${v > 0 ? '▲' : '▼'} ${Math.abs(v).toFixed(1)}%`, v > 0 ? 'up' : 'down'));
	el.append(line('NPC paga', `${fmt(m.npc)} z`));
	if (item.RefiningLevel || item.slot?.card1) {
		const n = document.createElement('div');
		n.className = 'mnote';
		n.textContent = 'preço do item base (sem refino/carta)';
		el.append(n);
	}
	return el;
}

function line(label, value, cls) {
	const row = document.createElement('div');
	row.className = 'mrow';
	const a = document.createElement('span');
	a.textContent = label;
	const b = document.createElement('b');
	b.textContent = value;
	if (cls) b.className = cls;
	row.append(a, b);
	return row;
}

function place(x, y) {
	const el = ensure();
	const w = el.offsetWidth, h = el.offsetHeight;
	const vw = window.innerWidth, vh = window.innerHeight;
	let left = x + 14, top = y + 18;
	if (left + w > vw - 4) left = x - w - 10;
	if (top + h > vh - 4) top = y - h - 10;
	el.style.left = `${Math.max(4, left)}px`;
	el.style.top = `${Math.max(4, top)}px`;
}

/** Show the tooltip for `item` at the mouse position (client coordinates). */
export function show(item, x, y, options = {}) {
	const it = asItem(item);
	const el = ensure();
	if (!it) { hide(); return; }
	lastShow = { item, x, y, options };
	el.replaceChildren(...sections.map(build => build(it, options)).filter(Boolean));
	el.style.display = 'block';
	place(x, y);
}

/** Follow the mouse while shown. */
export function move(x, y) {
	if (box?.style.display === 'block') place(x, y);
}

export function hide() {
	current = null;
	lastShow = null;
	if (box) box.style.display = 'none';
}

/**
 * No lugar da caixinha de nome nativa (mochila, Kafra, carrinho): mostra o
 * tooltip ao lado do slot `el` do item; some quando o mouse sai do slot.
 */
export function showAt(item, el, note) {
	const r = el.getBoundingClientRect();
	show(item, r.right - 8, r.top - 2, { note });
	current = el;
}
globalThis.__itemTooltip = { showAt, hide };

/**
 * Show the tooltip while the mouse is over `el`. `item` is an id, an item, or
 * a function returning either (read at each hover, so it can change). Returns
 * a function that removes the listeners.
 */
export function attach(el, item, options = {}) {
	const read = () => (typeof item === 'function' ? item() : item);
	const enter = event => { show(read(), event.clientX, event.clientY, options); current = el; };
	const over = event => move(event.clientX, event.clientY);
	el.addEventListener('mouseenter', enter);
	el.addEventListener('mousemove', over);
	el.addEventListener('mouseleave', hide);
	// A right click opens the item's details; a removed element leaves no box.
	el.addEventListener('contextmenu', hide);
	el.addEventListener('mousedown', hide);
	return () => {
		el.removeEventListener('mouseenter', enter);
		el.removeEventListener('mousemove', over);
		el.removeEventListener('mouseleave', hide);
		el.removeEventListener('contextmenu', hide);
		el.removeEventListener('mousedown', hide);
	};
}

export default { attach, show, showAt, move, hide, itemName, asItem, sections, setMarket };
