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
 *     { label: 'Formato', submenu: () => [ { label: 'Losango', checked: f === 'los', stay: true, action } ] },  // stay: escolher não fecha o menu, para ver
 *                                                        // o efeito e trocar de novo (#1788); com o submenu em função, as marcas se atualizam
 *                                                        // stay: 'tudo' refaz também os níveis de cima (a opção muda o texto de outra linha)
 *     { label: 'Refino +N', detail: 'Refine Level +7:', note: '3.964 itens', action }, // 2ª linha apagada e texto à direita
 *   ], { wide: true });                                  // wide: menu largo (até 480 px), para entradas com `detail`
 *   PopupMenu.open(x, y, listaLonga, { search: true, max: 420 }); // campo de busca no topo e no máximo 420 px de altura (#1028)
 *   PopupMenu.open(0, y, lista, { right: x });            // a borda DIREITA do menu fica em x (menu à esquerda de um botão, sem cobri-lo; #1645)
 *   PopupMenu.open(x, 0, lista, { bottom: y });           // a borda DE BAIXO do menu fica em y (menu em cima de um widget no pé da tela; #1749)
 *   PopupMenu.open(r.right + 6, r.top, lista, { flip: r.left - 6 });  // à direita de um slot; sem lugar, a borda direita vai para `flip` (à esquerda dele; #1921)
 *   if (PopupMenu.fechou(sel)) return;                    // botão que alterna (#1921): no começo do `click`; `sel` = seletor do botão, o mesmo de
 *   PopupMenu.open(x, y, lista, { dono: sel });           // `dono`. O clique que fechou o menu deste botão não o abre de novo
 *   { label: 'Tamanho', stepper: { min: 50, max: 200, step: 5, base: 100, suffix: '%', get, set } }  // − valor + na própria linha: muda na
 *                                                        // hora e o menu continua aberto; `base` põe o ↺ que volta ao padrão (#1753)
 *   { label: 'Tecla', hotkey: Hotkeys.get(id), detail: '…' }  // grava a tecla de um registro do HotkeyHub na própria linha (#1795); repetida, a 2ª linha diz de quem é
 *   { label: 'Red Potion', item: itemOuId, action }     // ícone do item à esquerda e o tooltip de item ao lado do menu (`tip: false` = só o ícone)
 *   PopupMenu.refaz();                                    // o dado chegou com o menu aberto: refaz os níveis que vieram de função, no lugar (#1865)
 *   PopupMenu.close(); PopupMenu.isOpen();
 * Sem import: `globalThis.__popupMenu.open(...)`.
 *
 * Entradas falsy/null são ignoradas (dá para montar a lista com `cond && {...}`).
 * Menu mais alto que a tela rola (nunca passa da tela). `search: true` põe um campo que filtra as opções pelo texto
 * (Enter escolhe a primeira que sobrou); `max` limita a altura em px. Use para listas longas (itens, páginas, mapas).
 * Fica num host próprio no <body> (fixed, acima de tudo, como o ItemTooltip),
 * engole os eventos de mouse (o jogo não anda ao clicar no menu) e fecha com
 * clique ou toque fora, Esc, roda do mouse ou perda de foco. Funciona com dedo e caneta (`data-ui-touch` no host, #1709).
 *
 * Instalado por scripts/mochila/item_menu.py.
 * (Não confundir com o `ContextMenu` NATIVO do roBrowser — menu de jogador/grupo/chat.)
 */

import { setupShadowCursorEvents } from 'UI/GUI/MouseMode.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';

const CSS = `
:host { all: initial; }
.cm {
	position: fixed; min-width: 170px; max-width: 280px; padding: 3px; box-sizing: border-box;
	background: var(--ui-panel); border: 1px solid var(--ui-line-2); border-radius: min(6px, var(--ui-r-max, 99px)); box-shadow: 0 6px 18px rgba(0, 0, 0, .28);
	font: calc(var(--ui-fs) - 1.5px) var(--ui-font); color: var(--ui-tx); user-select: none; pointer-events: auto;
}
.cm .t {
	padding: 4px 10px 5px; margin-bottom: 2px; border-bottom: 1px solid var(--ui-line); font-weight: bold;
	color: var(--ui-ac); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.cm .mi { display: flex; align-items: center; gap: 7px; padding: 5px 10px; border-radius: min(4px, var(--ui-r-max, 99px)); white-space: nowrap; }
.cm .mi:not(.off) { cursor: pointer; } /* o cursor do jogo lê esta regra e vira a mão (#581); esmaecida fica a seta */
.cm .mi .ic { width: 14px; text-align: center; flex: none; font-size: calc(var(--ui-fs) - 2px); }
.cm .mi .lb { flex: 1; overflow: hidden; text-overflow: ellipsis; }
.cm .mi .ar { color: var(--ui-tx-3); margin-left: 8px; line-height: 0; }
.cm .mi:hover, .cm .mi.open { background: var(--ui-bg); color: var(--ui-ac); }
.cm .mi.danger { color: var(--ui-bad); }
.cm .mi.danger:hover { background: var(--ui-bg); color: var(--ui-bad); }
.cm .mi.off { opacity: .4; background: none; color: var(--ui-tx); }
.cm hr { border: none; border-top: 1px solid var(--ui-line); margin: 3px 0; }
.cm.wide { min-width: 320px; max-width: 480px; }
.cm { max-height: calc(100vh - 8px); overflow-y: auto; overflow-x: hidden; scrollbar-width: thin; }
.cm .sr { position: sticky; top: -3px; z-index: 1; margin: -3px -3px 3px; padding: 5px; background: var(--ui-panel); border-bottom: 1px solid var(--ui-line); }
.cm .sr input { width: 100%; box-sizing: border-box; height: 24px; padding: 0 8px; border: 1px solid var(--ui-line-2); border-radius: min(5px, var(--ui-r-max, 99px)); background: var(--ui-field, var(--ui-bg)); color: var(--ui-tx); font: inherit; outline: none; user-select: text; }
.cm .sr input:focus { border-color: var(--ui-ac); }
.cm .mi[hidden], .cm hr[hidden] { display: none; }
.cm .none { padding: 6px 10px; color: var(--ui-tx-3); }
.cm .mi.it { padding-top: 3px; padding-bottom: 3px; }
.cm .mi .ic.ii { width: 24px; height: 24px; display: grid; place-items: center; }
.cm .mi .ic.ii img { width: 24px; height: 24px; image-rendering: pixelated; }
/* com o cursor do jogo ligado, nada aqui mostra o do Windows (mesma regra do Common.css de cada janela; o host tem shadow root próprio) */
@container style(--ro-game-cursor: on) { * { cursor: none !important; } }
.cm .mi.st { cursor: default; background: none; color: var(--ui-tx); padding-top: 4px; padding-bottom: 4px; }
.cm .st .stp { flex: none; display: flex; align-items: center; }
.cm .st button { width: 24px; height: 24px; padding: 0; border: 1px solid var(--ui-line-2); background: var(--ui-bg); color: var(--ui-tx-2); font: 15px/1 var(--ui-font); cursor: pointer; }
.cm .st button:hover:enabled { border-color: var(--ui-ac); color: var(--ui-ac); }
.cm .st button:disabled { opacity: .4; cursor: default; }
.cm .st .dn { border-radius: min(5px, var(--ui-r-max, 99px)) 0 0 min(5px, var(--ui-r-max, 99px)); }
.cm .st .up { border-radius: 0 min(5px, var(--ui-r-max, 99px)) min(5px, var(--ui-r-max, 99px)) 0; }
.cm .st output { box-sizing: border-box; width: 46px; height: 24px; border: 1px solid var(--ui-line-2); border-width: 1px 0; font: calc(var(--ui-fs) - 1px)/22px var(--ui-font); text-align: center; font-variant-numeric: tabular-nums; color: var(--ui-tx); }
.cm .st .bk { margin-left: 5px; border-radius: min(5px, var(--ui-r-max, 99px)); }
/* gravar tecla: tudo com tamanho fixo, a pergunta de tecla repetida cabe na 2ª linha */
.cm .mi.hk { flex-wrap: wrap; row-gap: 3px; width: 300px; box-sizing: border-box; }
.cm:has(.mi.hk) { max-width: 320px; }
.cm .hk .av { flex: 0 0 100%; box-sizing: border-box; padding-left: 21px; height: 14px; line-height: 14px; font-size: calc(var(--ui-fs) - 3px); color: var(--ui-tx-3); overflow: hidden; text-overflow: ellipsis; }
.cm .hk .av.dono { color: var(--ui-warn); }
.cm .hk button.hk-record { flex: none; box-sizing: border-box; width: 158px; height: 24px; padding: 0 6px; font: calc(var(--ui-fs) - 1.5px)/22px var(--ui-font); overflow: hidden; text-overflow: ellipsis; }
.cm .hk button.hk-clear { flex: none; box-sizing: border-box; width: 24px; height: 24px; padding: 0; font: calc(var(--ui-fs) - 1.5px)/22px var(--ui-font); }
.cm .mi .lb .dt { display: block; font: calc(var(--ui-fs) - 3px) var(--ui-mono, Consolas, monospace); color: var(--ui-tx-3); overflow: hidden; text-overflow: ellipsis; }
.cm .mi .nt { color: var(--ui-tx-3); font-size: calc(var(--ui-fs) - 3px); font-variant-numeric: tabular-nums; margin-left: 8px; align-self: flex-start; padding-top: 1px; }
`;

let host = null, shadow = null, stack = [], onCloseCb = null;
let dono = '', solto = '';   // seletor do botão que abriu o menu; e o do que acabou de ser apertado e por isso o fechou

function ensureHost() {
	if (host?.isConnected) return;
	host = document.createElement('div');
	host.id = 'PopupMenuHost';
	host.setAttribute('data-ui-touch', '');   // dedo e caneta: sem isto o Mobile.js trata o toque como clique no chão e cancela o clique na opção (#1709)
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
	// o cursor do jogo é um <div> com z-index 9999: sem isto o menu (2147483100) cobre a seta (mesma regra do HoverCard)
	if (!document.getElementById('hovercard-cursor-css')) {
		const top = document.createElement('style');
		top.id = 'hovercard-cursor-css';
		top.textContent = 'body > .cursor { z-index: 2147483646 !important; }';
		document.head.append(top);
	}
}

function el(tag, cls, text) {
	const n = document.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined) n.textContent = text;
	return n;
}

function build(entries, level, wide, opts = {}) {
	const box = el('div', 'cm' + (wide ? ' wide' : ''));
	if (opts.max) box.style.maxHeight = `min(${opts.max}px, calc(100vh - 8px))`;
	let lastSep = true;
	if (typeof entries === 'function') entries = entries();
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
		if (e.stepper || e.hotkey) {
			const row = e.hotkey ? hotkeyRow(e, box) : stepperRow(e);
			row.addEventListener('mouseenter', () => { closeFrom(level + 1); box.querySelectorAll('.mi.open').forEach(x => x.classList.remove('open')); });
			box.appendChild(row);
			continue;
		}
		const off = !!e.disabled || (!e.action && !e.submenu);
		const mi = el('div', 'mi' + (off ? ' off' : '') + (e.danger ? ' danger' : ''));
		if (e.item && !e.checked) {   // ícone do item + tooltip de item fora do menu (não cobre as opções)
			mi.classList.add('it');
			const ic = el('span', 'ic ii');
			const img = globalThis.__itemSlot?.img?.(e.item);
			if (img) ic.appendChild(img);
			mi.appendChild(ic);
			if (e.tip !== false) mi.addEventListener('mouseenter', () => {
				const r = mi.getBoundingClientRect();
				const m = box.getBoundingClientRect();   // ao lado do menu inteiro (largura 0: colado nele, sem pular uma largura)
				globalThis.__itemTooltip?.show?.(e.item, r.right, r.top, { offsetY: 0, anchorRect: { left: m.left, right: m.right, top: m.top, bottom: m.bottom, width: 0, height: m.height } });
			});
			mi.addEventListener('mouseleave', () => globalThis.__itemTooltip?.hide?.());
		} else mi.appendChild(el('span', 'ic', e.checked ? '✓' : (e.icon || '')));
		const lb = el('span', 'lb', e.label);
		if (e.detail) lb.appendChild(el('span', 'dt', e.detail));
		mi.appendChild(lb);
		if (e.note) mi.appendChild(el('span', 'nt', e.note));
		if (e.submenu && !off) mi.appendChild(el('span', 'ar', '▸'));
		if (e.hint) mi.title = e.hint;
		if (!off) {
			if (e.submenu) {
				const openSub = () => {
					closeFrom(level + 1);
					box.querySelectorAll('.mi.open').forEach(x => x.classList.remove('open'));
					mi.classList.add('open');
					const r = mi.getBoundingClientRect();
					show(e.submenu, r.right - 2, r.top - 4, level + 1, r.left + 2, wide);
				};
				mi.addEventListener('mouseenter', openSub);
				mi.addEventListener('click', openSub);
			} else {
				mi.addEventListener('mouseenter', () => { closeFrom(level + 1); box.querySelectorAll('.mi.open').forEach(x => x.classList.remove('open')); });
				mi.addEventListener('click', () => {
					if (!e.stay) close();
					try { e.action(); } catch (err) { console.error('[PopupMenu]', err); }
					if (e.stay === 'tudo') for (let i = 0; i < level; i++) refaz(i);
					if (e.stay) refaz(level);
				});
			}
		} else {
			mi.addEventListener('mouseenter', () => closeFrom(level + 1));
		}
		box.appendChild(mi);
	}
	if (box.lastChild?.tagName === 'HR') box.lastChild.remove();
	if (opts.search) addSearch(box);
	return box;
}

/** Refaz um nível no lugar, com as marcas de agora: só dá quando ele veio de uma função. A rolagem e o canto ficam; a largura não diminui. */
function refaz(level) {
	const box = stack[level];
	if (typeof box?.__fonte !== 'function') return;
	const y = box.scrollTop;
	box.style.minWidth = `${box.getBoundingClientRect().width}px`;
	acaba(box);
	const aberta = [...box.children].findIndex(x => x.classList.contains('open')), novo = build(box.__fonte, level, box.classList.contains('wide'));
	box.__fim = novo.__fim;
	box.replaceChildren(...novo.childNodes);
	if (aberta >= 0) box.children[aberta]?.classList.add('open');   // a linha do submenu que continua aberto
	box.scrollTop = y;
	const sobra = box.offsetTop + box.offsetHeight - (window.innerHeight - 4);
	if (sobra > 0) box.style.top = `${Math.max(4, box.offsetTop - sobra)}px`;
}

/** Linha com − valor + (e ↺): muda na hora, sem fechar o menu nem mudar de largura. */
function stepperRow({ label, icon, hint, disabled, stepper: s }) {
	const row = el('div', 'mi st' + (disabled ? ' off' : '')), ctl = el('span', 'stp');
	const dn = el('button', 'dn', '−'), out = el('output'), up = el('button', 'up', '+'), bk = el('button', 'bk', '↺');
	const draw = () => {
		const v = s.get();
		out.textContent = `${v}${s.suffix || ''}`;
		dn.disabled = disabled || v <= s.min;
		up.disabled = disabled || v >= s.max;
		bk.disabled = disabled || v === s.base;
	};
	const put = v => { try { s.set(Math.max(s.min, Math.min(s.max, v))); } catch (err) { console.error('[PopupMenu]', err); } draw(); };
	dn.title = 'Menor'; up.title = 'Maior'; bk.title = `Voltar a ${s.base}${s.suffix || ''}`;
	dn.addEventListener('click', () => put(s.get() - s.step));
	up.addEventListener('click', () => put(s.get() + s.step));
	bk.addEventListener('click', () => put(s.base));
	ctl.append(dn, out, up);
	if (s.base !== undefined) ctl.append(bk);
	row.append(el('span', 'ic', icon || ''), el('span', 'lb', label), ctl);
	if (hint) row.title = hint;
	draw();
	return row;
}

/** Linha que grava uma tecla (#1795): o mesmo gravador das janelas. Fechar o menu no meio da gravação desiste dela. */
function hotkeyRow({ label, icon, hint, detail, hotkey: h }, box) {
	const row = el('div', 'mi st hk'), record = el('button'), clear = el('button', '', '✕'), av = el('span', 'av');
	clear.title = 'Deixar sem tecla';
	if (hint) row.title = hint;
	row.append(el('span', 'ic', icon || '⌨'), el('span', 'lb', label), record, clear, av);
	const control = mountHotkeyControl({ root: shadow, record, clear, get: h.key, set: h.set, emptyLabel: 'sem tecla', note: dono => {
		av.textContent = dono || detail || '';
		av.title = av.textContent;
		av.classList.toggle('dono', !!dono);
	} });
	for (const b of [record, clear]) b.addEventListener('click', () => b.blur());   // sem foco: Espaço e Enter continuam do jogo
	(box.__fim ||= []).push(() => control.cancel());
	return row;
}
function acaba(box) { for (const fn of box?.__fim || []) fn(); if (box) box.__fim = null; }

/** Campo que filtra as opções (só o 1º nível). O teclado não chega ao jogo; Enter escolhe a primeira opção visível. */
function addSearch(box) {
	const wrap = el('div', 'sr'), input = el('input'), none = el('div', 'none', 'Nada com esse nome.');
	input.type = 'text';
	input.placeholder = 'Buscar…';
	wrap.appendChild(input);
	const title = box.querySelector(':scope > .t');
	box.insertBefore(wrap, title ? title.nextSibling : box.firstChild);
	none.hidden = true;
	box.appendChild(none);
	const items = [...box.querySelectorAll(':scope > .mi')];
	input.addEventListener('input', () => {
		const q = input.value.trim().toLowerCase();
		let shown = 0;
		for (const mi of items) { const on = !q || mi.textContent.toLowerCase().includes(q); mi.hidden = !on; shown += on; }
		box.querySelectorAll(':scope > hr').forEach(hr => { hr.hidden = !!q; });
		none.hidden = shown > 0;
	});
	for (const t of ['keydown', 'keyup', 'keypress']) input.addEventListener(t, e => {
		e.stopPropagation();
		if (t === 'keydown' && e.key === 'Enter') items.find(mi => !mi.hidden && !mi.classList.contains('off'))?.click();
	});
	box.__search = input;
}

/** Abre o nível `level` em (x, y); `flipX` é o x para abrir à esquerda se não couber. */
function show(entries, x, y, level, flipX, wide, opts = {}) {
	const box = build(entries, level, wide, opts);
	box.__fonte = entries;
	shadow.appendChild(box);
	// o cursor do jogo vira a mão nas opções (cursor: pointer da CSS), como nos botões das janelas
	try { setupShadowCursorEvents({ _container: box }); } catch (_e) { /* sem o MouseMode: fica a seta */ }
	stack[level] = box;
	const W = window.innerWidth, H = window.innerHeight;
	const w = box.offsetWidth, h = box.offsetHeight;
	let left = opts.right === undefined ? x : opts.right - w, top = opts.bottom === undefined ? y : opts.bottom - h;
	if (left + w > W - 4) left = flipX !== undefined ? flipX - w : W - w - 4;
	if (top + h > H - 4) top = H - h - 4;
	box.style.left = Math.max(4, left) + 'px';
	box.style.top = Math.max(4, top) + 'px';
	box.__search?.focus({ preventScroll: true });
}

function closeFrom(level) {
	for (let i = stack.length - 1; i >= level; i--) {
		acaba(stack[i]);
		stack[i]?.dispatchEvent(new Event('x_remove'));   // menu fechado sob o mouse: o cursor volta ao que era
		stack[i]?.remove();
	}
	stack.length = Math.min(stack.length, level);
}

function outside(e) {
	if (!stack.length) return;
	const path = e.composedPath?.() || [];
	if (path.includes(host)) return;
	// apertou o próprio botão que abriu o menu: o `click` que vem em seguida pergunta ao `fechou()`; o próximo aperto já esquece
	const meu = dono && !e.button && e.type !== 'contextmenu' && path.some(n => n.matches?.(dono)) ? dono : '';
	close();
	if (meu) {
		solto = meu;
		window.addEventListener('pointerdown', () => { solto = ''; }, { capture: true, once: true });
	}
}
/** O clique de agora foi o que fechou o menu aberto com `dono: sel`? */
export const fechou = sel => !!solto && solto === sel;
function onKey(e) {
	if (!stack.length || e.key !== 'Escape') return;
	e.preventDefault();
	e.stopImmediatePropagation();
	close();
}
function onWheel(e) { if (stack.length && !e.composedPath?.().includes(host)) close(); }

export function open(x, y, entries, options = {}) {
	close();
	// lista em função: o menu inteiro se refaz quando uma opção `stay` é escolhida nele
	const list = typeof entries === 'function' ? entries : (entries || []).filter(Boolean);
	if (!(typeof list === 'function' ? list() : list).some(e => e && e !== '-' && e.title === undefined)) return false;
	ensureHost();
	show(list, x, y, 0, options.flip, !!options.wide, { search: !!options.search, max: options.max || 0, right: options.right, bottom: options.bottom });
	onCloseCb = options.onClose || null;
	dono = options.dono || '';
	globalThis.__itemTooltip?.hide?.();
	window.addEventListener('mousedown', outside, true);
	window.addEventListener('touchstart', outside, { capture: true, passive: true });   // no mapa o toque não vira mousedown (#1709)
	window.addEventListener('contextmenu', outside, true);
	window.addEventListener('keydown', onKey, true);
	window.addEventListener('wheel', onWheel, true);
	window.addEventListener('blur', close);
	return true;
}

export function close() {
	if (!stack.length) return;
	closeFrom(0);
	dono = '';
	globalThis.__itemTooltip?.hide?.();
	window.removeEventListener('mousedown', outside, true);
	window.removeEventListener('touchstart', outside, true);
	window.removeEventListener('contextmenu', outside, true);
	window.removeEventListener('keydown', onKey, true);
	window.removeEventListener('wheel', onWheel, true);
	window.removeEventListener('blur', close);
	const cb = onCloseCb;
	onCloseCb = null;
	try { cb?.(); } catch (_e) { /* nada */ }
}

export function isOpen() { return stack.length > 0; }

/** Refaz os níveis abertos que vieram de função: para a lista que espera resposta do servidor (mostre as mesmas linhas desligadas enquanto espera). */
export const refazTudo = () => { for (let i = 0; i < stack.length; i++) refaz(i); };

const PopupMenu = { open, close, isOpen, fechou, refaz: refazTudo };
globalThis.__popupMenu = PopupMenu;
export default PopupMenu;
