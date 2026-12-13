/**
 * PopupMenu — menu de contexto genérico (clique direito), reutilizável em
 * qualquer janela, nativa ou nossa. Visual do menu da barra de páginas da Kafra.
 *
 *   import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
 *   PopupMenu.open(event.clientX, event.clientY, [
 *     { title: 'Poção Vermelha' },                       // cabeçalho
 *     { label: 'Usar', icon: '🧪', action: () => ... },
 *     { label: 'Guardar', disabled: true, hint: 'Abra a Kafra' }, // esmaecido + motivo
 *     '-',                                               // separador
 *     { label: 'Mover para', submenu: [ ...entradas... ] },
 *     { label: 'Descartar', danger: true, action: ... },
 *     { label: 'Selado', checked: true, action: ... },   // marca ✓ à esquerda
 *   ]);
 *   PopupMenu.close(); PopupMenu.isOpen();
 * Sem import: `globalThis.__popupMenu.open(...)`.
 *
 * Entradas falsy/null são ignoradas (dá para montar a lista com `cond && {...}`).
 * Fica num host próprio no <body> (fixed, acima de tudo, como o ItemTooltip),
 * engole os eventos de mouse (o jogo não anda ao clicar no menu) e fecha com
 * clique fora, Esc, roda do mouse ou perda de foco.
 *
 * Instalado por scripts/mochila/item_menu.py.
 * (Não confundir com o `ContextMenu` NATIVO do roBrowser — menu de jogador/grupo/chat.)
 */

const CSS = `
:host { all: initial; }
.cm {
	position: fixed; min-width: 170px; max-width: 280px; padding: 3px; box-sizing: border-box;
	background: var(--ui-panel); border: 1px solid var(--ui-line-2); border-radius: 6px; box-shadow: 0 6px 18px rgba(0, 0, 0, .28);
	font: calc(var(--ui-fs) - 1.5px) var(--ui-font); color: var(--ui-tx); user-select: none; pointer-events: auto;
}
.cm .t {
	padding: 4px 10px 5px; margin-bottom: 2px; border-bottom: 1px solid var(--ui-line); font-weight: bold;
	color: var(--ui-ac); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.cm .mi { display: flex; align-items: center; gap: 7px; padding: 5px 10px; border-radius: 4px; cursor: pointer; white-space: nowrap; }
.cm .mi .ic { width: 14px; text-align: center; flex: none; font-size: calc(var(--ui-fs) - 2px); }
.cm .mi .lb { flex: 1; overflow: hidden; text-overflow: ellipsis; }
.cm .mi .ar { color: var(--ui-tx-3); margin-left: 8px; }
.cm .mi:hover, .cm .mi.open { background: var(--ui-bg); color: var(--ui-ac); }
.cm .mi.danger { color: var(--ui-bad); }
.cm .mi.danger:hover { background: var(--ui-bg); color: var(--ui-bad); }
.cm .mi.off { opacity: .4; cursor: default; background: none; color: var(--ui-tx); }
.cm hr { border: none; border-top: 1px solid var(--ui-line); margin: 3px 0; }
`;

let host = null, shadow = null, stack = [], onCloseCb = null;

function ensureHost() {
	if (host?.isConnected) return;
	host = document.createElement('div');
	host.id = 'PopupMenuHost';
	host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483100';
	shadow = host.attachShadow({ mode: 'open' });
	const style = document.createElement('style');
	style.textContent = CSS;
	shadow.appendChild(style);
	// o jogo escuta mouse/teclado na window: nada do menu pode chegar lá
	for (const t of ['mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'pointerdown', 'pointerup', 'wheel']) {
		host.addEventListener(t, e => {
			e.stopPropagation();
			if (t === 'contextmenu') e.preventDefault();
		});
	}
	document.body.appendChild(host);
}

function el(tag, cls, text) {
	const n = document.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined) n.textContent = text;
	return n;
}

function build(entries, level) {
	const box = el('div', 'cm');
	let lastSep = true;
	for (const e of entries) {
		if (!e) continue;
		if (e === '-') {
			if (!lastSep) { box.appendChild(el('hr')); lastSep = true; }
			continue;
		}
		lastSep = false;
		if (e.title !== undefined) {
			const t = el('div', 't', e.title);
			if (e.color) t.style.color = e.color;
			box.appendChild(t);
			lastSep = true;
			continue;
		}
		const off = !!e.disabled || (!e.action && !e.submenu);
		const mi = el('div', 'mi' + (off ? ' off' : '') + (e.danger ? ' danger' : ''));
		mi.appendChild(el('span', 'ic', e.checked ? '✓' : (e.icon || '')));
		mi.appendChild(el('span', 'lb', e.label));
		if (e.submenu && !off) mi.appendChild(el('span', 'ar', '▸'));
		if (e.hint) mi.title = e.hint;
		if (!off) {
			if (e.submenu) {
				const openSub = () => {
					closeFrom(level + 1);
					box.querySelectorAll('.mi.open').forEach(x => x.classList.remove('open'));
					mi.classList.add('open');
					const r = mi.getBoundingClientRect();
					show(e.submenu, r.right - 2, r.top - 4, level + 1, r.left + 2);
				};
				mi.addEventListener('mouseenter', openSub);
				mi.addEventListener('click', openSub);
			} else {
				mi.addEventListener('mouseenter', () => { closeFrom(level + 1); box.querySelectorAll('.mi.open').forEach(x => x.classList.remove('open')); });
				mi.addEventListener('click', () => {
					close();
					try { e.action(); } catch (err) { console.error('[PopupMenu]', err); }
				});
			}
		} else {
			mi.addEventListener('mouseenter', () => closeFrom(level + 1));
		}
		box.appendChild(mi);
	}
	if (box.lastChild?.tagName === 'HR') box.lastChild.remove();
	return box;
}

/** Abre o nível `level` em (x, y); `flipX` é o x para abrir à esquerda se não couber. */
function show(entries, x, y, level, flipX) {
	const box = build(entries, level);
	shadow.appendChild(box);
	stack[level] = box;
	const W = window.innerWidth, H = window.innerHeight;
	const w = box.offsetWidth, h = box.offsetHeight;
	let left = x, top = y;
	if (left + w > W - 4) left = flipX !== undefined ? flipX - w : W - w - 4;
	if (top + h > H - 4) top = H - h - 4;
	box.style.left = Math.max(4, left) + 'px';
	box.style.top = Math.max(4, top) + 'px';
}

function closeFrom(level) {
	for (let i = stack.length - 1; i >= level; i--) stack[i]?.remove();
	stack.length = Math.min(stack.length, level);
}

function outside(e) {
	if (!stack.length) return;
	if (e.composedPath?.().includes(host)) return;
	close();
}
function onKey(e) {
	if (!stack.length || e.key !== 'Escape') return;
	e.preventDefault();
	e.stopImmediatePropagation();
	close();
}
function onWheel(e) { if (stack.length && !e.composedPath?.().includes(host)) close(); }

export function open(x, y, entries, options = {}) {
	close();
	const list = (entries || []).filter(Boolean);
	if (!list.some(e => e !== '-' && e.title === undefined)) return false;
	ensureHost();
	show(list, x, y, 0);
	onCloseCb = options.onClose || null;
	globalThis.__itemTooltip?.hide?.();
	window.addEventListener('mousedown', outside, true);
	window.addEventListener('contextmenu', outside, true);
	window.addEventListener('keydown', onKey, true);
	window.addEventListener('wheel', onWheel, true);
	window.addEventListener('blur', close);
	return true;
}

export function close() {
	if (!stack.length) return;
	closeFrom(0);
	window.removeEventListener('mousedown', outside, true);
	window.removeEventListener('contextmenu', outside, true);
	window.removeEventListener('keydown', onKey, true);
	window.removeEventListener('wheel', onWheel, true);
	window.removeEventListener('blur', close);
	const cb = onCloseCb;
	onCloseCb = null;
	try { cb?.(); } catch (_e) { /* nada */ }
}

export function isOpen() { return stack.length > 0; }

const PopupMenu = { open, close, isOpen };
globalThis.__popupMenu = PopupMenu;
export default PopupMenu;
