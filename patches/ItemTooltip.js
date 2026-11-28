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
	}
];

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
	if (box) box.style.display = 'none';
}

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

export default { attach, show, move, hide, itemName, asItem, sections };
