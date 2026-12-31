/**
 * Caixa de Itens (#185, #191): mini inventário de uma caixa (item 59910), aberto ao usar a caixa.
 * Servidor: @caixa, módulo 'caixa' do Midgard (third-party/midgard/.../caixa.hpp tem o protocolo completo).
 *   cfg                          -> {"item":59910,"cap":40,"preco":z,"gm":0|1}
 *   cfg preco <zeny>             -> <cfg>      (só GM 99; janela CaixaConfig, aberta pelo menu Esc, #190)
 *   lista                        -> [[índice,"uid","nome",usados]]   caixas na mochila (tooltip)
 *   abrir <índice>               -> <caixa>
 *   guardar <uid> <índice>:<qtd> -> <caixa>     (um item por pedido: o comando vai pelo chat, máximo 255 letras)
 *   retirar <uid> <espaço>:<qtd> -> <caixa>     (qtd 0 = o espaço inteiro)
 *   tudo <uid>                   -> <caixa>
 *   nome <uid> <hex UTF-8|->     -> <caixa>     (24 letras; em hex por causa da codificação do chat)
 * <caixa> = {"idx","uid","nome","cap","usados","it":[[espaço,id,qtd,ident,refino,atributo,c1..c4,grade,vínculo,"uid",[[opção,valor,param]]]],"text"}
 * Abrir: o script do item (caixa_usar) manda "@@event caixa abrir <índice>"; o ExtensionBridge entrega em serverEvent.
 * Arrastar da Mochila para a grade guarda; arrastar da grade para a Mochila, duplo clique ou o menu retiram.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import DragLote from 'UI/Components/UiTheme/DragLote.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import DB from 'DB/DBManager.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemGrid from 'UI/Components/ItemGrid/ItemGrid.js';
import ItemTooltip, { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import html from './CaixaWindow.html?raw';
import css from './CaixaWindow.css?raw';

const CMD = 'caixa';
const MAX_LINE = 240;           // "@caixa <pedido> ..." inteiro; o chat corta acima de 254 letras. Maior pedido: nome com 24 letras de 4 bytes = ~231
const NAME_CHARS = 24;
let BOX_ID = 59910;             // confirmado pelo "cfg" do servidor

const win = new GUIComponent('CaixaWindow', css);
win.render = () => html;

const prefs = Preferences.get('CaixaWindow', { x: 200, y: 120, hotkey: null }, 1.0);
let ask = null, keyControl = null, keepOpen = false, queue = Promise.resolve(), cfgRead = false;
let box = null;                 // última resposta do servidor (a caixa aberta)
let openIdx = 0;                // índice (do cliente) da caixa aberta, para reabrir
const boxes = new Map();        // índice da mochila -> { uid, name, used } (tooltip)
let boxesAt = 0, boxesLoading = null;

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
const el = (tag, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
/** Rodapé e, se for resultado de ação (tom), aviso no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela"). */
function setMessage(text, tone = '') { const m = $('.cx-message'); if (!m) return; m.textContent = text || ''; m.className = `cx-message ${tone}`; UiTheme.winResult(win, text, tone); }

// ---------------------------------------------------------------- servidor
async function request(line) {
	if (!ask) throw Error('Servidor indisponível.');
	if (`@${CMD} 9999999 ${line}`.length > MAX_LINE) throw Error('Pedido grande demais para o chat.');
	const text = String(await ask(CMD, line, 15000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '0');
}
/** Um pedido por vez (arrastar vários itens seguidos não embaralha as respostas). */
function act(work) {
	const run = queue.then(async () => {
		$('.cx-grid')?.classList.add('busy');
		try { await work(); } catch (error) { setMessage(error.message, 'error'); } finally { $('.cx-grid')?.classList.remove('busy'); }
	});
	queue = run.catch(() => {});
	return run;
}
async function readCfg() {
	if (cfgRead) return;
	const c = await request('cfg');
	BOX_ID = Number(c.item) || BOX_ID;
	cfgRead = true;
}
function show(data) {
	box = data;
	if (data.idx > 0) openIdx = data.idx;
	boxes.set(data.idx, { uid: data.uid, name: data.nome, used: data.usados });
	draw();
	if (data.text) setMessage(data.text, /Recusad|ficou|ficaram|Nada/.test(data.text) ? 'warn' : 'good');
}
const toHex = text => Array.from(new TextEncoder().encode(text), b => b.toString(16).padStart(2, '0')).join('');

// ---------------------------------------------------------------- itens
function parseOptions(list) {
	const out = [];
	for (let i = 1; i <= 5; i++) out[i] = { index: 0, value: 0, param: 0 };
	(list || []).slice(0, 5).forEach(([index, value, param], i) => { out[i + 1] = { index, value, param }; });
	return out;
}
/** Linha do servidor -> item como a Mochila guarda (ícone, tooltip, ItemInfo). */
function asItem(row) {
	const [slot, id, amount, ident, refine, attr, c1, c2, c3, c4, grade, bound, uid, opts] = row;
	return {
		ITID: id, IsIdentified: ident, IsDamaged: attr ? 1 : 0, count: amount, RefiningLevel: refine, attribute: attr,
		slot: { card1: c1, card2: c2, card3: c3, card4: c4 }, Options: parseOptions(opts), enchantgrade: grade, bound,
		type: DB.getItemInfo(id)?.type, cxSlot: slot, cxUid: uid,
	};
}
const stackable = item => ![4, 5, 7, 8, 12].includes(Number(item?.type));

// ---------------------------------------------------------------- desenho
function draw() {
	if (!win.__active || !box) return;
	const name = box.nome || '';
	$('.cx-title b').textContent = name ? `Caixa: ${name}` : 'Caixa de Itens';
	const input = $('.cx-name-input');
	if (root().activeElement !== input) input.value = name;
	const grid = $('.cx-grid');
	const items = new Map(box.it.map(row => [row[0], asItem(row)]));
	const q = ($('.cx-search')?.value || '').trim().toLowerCase();
	if (ItemGrid.isPlain('cx') && !q) {
		// sem ordem/grupo/filtro/busca: a grade "crua", com os espaços vazios no lugar
		const total = Math.max(box.cap, ...box.it.map(row => row[0] + 1));
		grid.replaceChildren();
		grid.classList.remove('igrid-grouped');
		for (let s = 0; s < total; s++) grid.append(cxCell(s, items.get(s)));
		ItemGrid.syncControls('cx');
	} else {
		// #212: grade padrão (ItemGrid) — busca, Ordenar, Agrupar e Filtros avançados
		const entries = [...items].map(([slot, item]) => ({ key: slot, item }))
			.filter(e => !q || String(itemName(e.item) || '').toLowerCase().includes(q));
		ItemGrid.render('cx', grid, entries, {
			cell: e => cxCell(e.key, e.item),
			empty: ({ total }) => !items.size ? 'Caixa vazia.' : !total ? 'Nada com esse nome.' : 'Nenhum item passa nos filtros avançados.',
		});
	}
	$('.cx-count').textContent = `${box.usados}/${box.cap} espaços`;
	$('.cx-all').disabled = box.usados === 0;
}
/** Uma célula da grade (espaço `s` da caixa; sem item = espaço vazio). */
function cxCell(s, item) {
	const cell = el('div', 'cx-cell');
	cell.dataset.slot = s;
	if (item) {
		cell.append(ItemSlot.create(item, { light: true, menu: cellMenu }));
		cell.draggable = true;
		cell.addEventListener('dblclick', () => withdraw(item, 0));
	}
	return cell;
}
function cellMenu(item) {
	const n = item.count || 1;
	return [
		{ title: itemName(item) || 'Item' },
		{ label: n > 1 ? `Retirar tudo (${n})` : 'Retirar', action: () => withdraw(item, 0) },
		n > 1 && { label: 'Retirar quantidade…', action: () => askAmount(item, 'Retirar', q => withdraw(item, q)) },
		{ label: 'Ver detalhe', action: () => ItemSlot.showInfo(item) },
	];
}

// ---------------------------------------------------------------- ações
function openAt(idx) {
	return act(async () => {
		await readCfg();
		show(await request(`abrir ${idx}`));
		setMessage('');
	});
}
function store(invItem, amount) {
	if (!box) return;
	return act(async () => {
		show(await request(`guardar ${box.uid} ${invItem.index}:${amount}`));
		boxesAt = 0;
	});
}
/** Vários itens (#1629), até os espaços livres. Vai em pedaços que cabem num pedido; o servidor grava cada um inteiro. */
function storeLote(l) {
	if (!box) return;
	const vivos = DragLote.vivos(l, i => Inventory.getItemByIndex(i)), serve = vivos.filter(i => !i.WearState && !i.PlaceETCTab && Number(i.ITID) !== BOX_ID);
	return act(async () => {
		const vai = serve.slice(0, Math.max(0, box.cap - box.usados)), antes = box.usados;
		for (let i = 0; i < vai.length;) {
			let lista = `${vai[i].index}:${vai[i++].count || 1}`;
			while (i < vai.length && lista.length < 150) { lista += `,${vai[i].index}:${vai[i].count || 1}`; i++; }
			show(await request(`guardar ${box.uid} ${lista}`));
		}
		boxesAt = 0;
		const foi = box.usados - antes, fora = l.itens.length - vai.length;
		setMessage(`${foi} ${foi === 1 ? 'espaço ocupado' : 'espaços ocupados'} na caixa.${fora > 0 ? ` ${fora} ${fora === 1 ? 'item ficou' : 'itens ficaram'} de fora${serve.length > vai.length ? ': a caixa encheu' : ''}.` : ''}`, fora > 0 ? 'error' : 'good');
	});
}
function withdraw(item, amount) {
	if (!box) return;
	if (!(amount > 0)) amount = item.count || 1;   // "tudo do espaço": o servidor só aceita quantidade positiva
	return act(async () => { show(await request(`retirar ${box.uid} ${item.cxSlot}:${amount}`)); boxesAt = 0; });
}
function withdrawAll() {
	if (!box || !box.usados) return;
	act(async () => { show(await request(`tudo ${box.uid}`)); boxesAt = 0; });
}
function saveName() {
	if (!box) return;
	const name = $('.cx-name-input').value.trim();
	if ([...name].length > NAME_CHARS) { setMessage(`O nome tem no máximo ${NAME_CHARS} letras.`, 'error'); return; }
	if (name === (box.nome || '')) return;
	act(async () => { show(await request(`nome ${box.uid} ${name ? toHex(name) : '-'}`)); });
}

// ---------------------------------------------------------------- diálogos (z-index 110)
function closeDialog() { $('.cx-over').hidden = true; $('.cx-dialog').replaceChildren(); }
function dialog(nodes, buttons) {
	const d = $('.cx-dialog');
	const row = el('div', 'cx-row');
	row.append(...buttons);
	d.replaceChildren(...nodes, row);
	$('.cx-over').hidden = false;
}
function button(text, click) { const b = el('button', '', text); b.addEventListener('click', click); return b; }
function askAmount(item, verb, done) {
	const max = item.count || 1;
	const input = el('input');
	input.type = 'number'; input.min = 1; input.max = max; input.value = max;
	const ok = () => {
		const q = Math.min(max, Math.max(1, parseInt(input.value, 10) || 0));
		closeDialog();
		if (q > 0) done(q);
	};
	input.addEventListener('keydown', event => {
		event.stopPropagation();
		if (event.key === 'Enter') ok();
		if (event.key === 'Escape') closeDialog();
	});
	const p = el('p', '', `${verb} quantos de ${itemName(item) || 'item'}? (máximo ${max.toLocaleString('pt-BR')})`);
	dialog([p, input], [button('Cancelar', closeDialog), button(verb, ok)]);
	setTimeout(() => { input.focus(); input.select(); }, 0);
}
function help() {
	dialog([
		el('p', '', 'A caixa guarda até 40 itens. O conteúdo é da caixa: guarde a caixa na Kafra e outro personagem da conta pode retirá-la com tudo dentro.'),
		el('p', '', 'Guardar: arraste da Mochila para a grade (pilha pergunta a quantidade; Shift guarda tudo) ou Ctrl+clique no item da Mochila. Com a Kafra ou o carrinho também abertos, o Ctrl+clique vai para a janela que estiver na frente.'),
		el('p', '', 'Retirar: arraste para a Mochila, duplo clique, Ctrl+clique ou o botão direito.'),
		el('p', '', 'Não entram: outra caixa, item equipado, alugado ou vinculado ao personagem. O peso do que está dentro não conta.'),
	], [button('Fechar', closeDialog)]);
}

// ---------------------------------------------------------------- arrastar
function dragData(event) {
	try { return JSON.parse(event.dataTransfer.getData('Text')); } catch (_e) { return null; }
}
function onGridDrop(event) {
	event.preventDefault();
	event.stopImmediatePropagation();
	root().querySelectorAll('.cx-cell.drop').forEach(c => c.classList.remove('drop'));
	const data = dragData(event);
	if (data?.type === 'caixa') return;  // dentro da própria caixa: não muda de lugar
	if (data?.type !== 'item' || data.from !== 'Inventory' || !data.data) return;
	const item = Inventory.getItemByIndex?.(data.data.index) || data.data;
	if (!item || item.index === undefined) return;
	if (item.WearState) { setMessage('Desequipe antes de guardar.', 'error'); return; }
	if (Number(item.ITID) === BOX_ID) { setMessage('Uma caixa não cabe dentro de outra.', 'error'); return; }
	const n = item.count || 1;
	if (n > 1 && stackable(item) && !event.shiftKey) askAmount(item, 'Guardar', q => store(item, q));
	else store(item, n);
}
function onGridDragStart(event) {
	const cell = event.target.closest?.('.cx-cell');
	const row = box?.it.find(r => r[0] === Number(cell?.dataset.slot));
	if (!row) { event.preventDefault(); return; }
	const data = { type: 'caixa', slot: row[0], uid: box.uid };
	window._OBJ_DRAG_ = data;
	event.dataTransfer.setData('Text', JSON.stringify(data));
	const img = cell.querySelector('img');
	if (img) event.dataTransfer.setDragImage(img, 12, 12);
	ItemTooltip.hide();
	event.stopPropagation();
}
/** Soltar um item da caixa em cima da Mochila retira. */
let hookedInv = null;
function hookInventory() {
	const ui = Inventory.getUI?.();
	const target = ui?.getRoot?.();
	if (!target || target === hookedInv) return;
	hookedInv = target;
	target.addEventListener('drop', event => {
		const data = dragData(event);
		if (data?.type !== 'caixa' || !box || data.uid !== box.uid) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		const row = box.it.find(r => r[0] === data.slot);
		if (!row) return;
		const item = asItem(row);
		if ((item.count || 1) > 1 && stackable(item) && !event.shiftKey) askAmount(item, 'Retirar', q => withdraw(item, q));
		else withdraw(item, 0);
	}, true);
	target.addEventListener('dragover', event => { if (window._OBJ_DRAG_?.type === 'caixa') event.preventDefault(); }, true);
}

// ---------------------------------------------------------------- ao lado da Mochila
function dock() {
	const ui = Inventory.getUI?.();
	const host = win._host;
	if (!ui?.__active || !ui._host || !host) return false;
	const inv = ui._host.getBoundingClientRect();
	let left = inv.left;
	const panel = ui.getRoot?.()?.querySelector('.ip-area');   // painel Organizar (#37), se estiver aberto
	if (panel && panel.offsetParent) left = Math.min(left, panel.getBoundingClientRect().left);
	const w = host.offsetWidth || 354;
	let x = left - w - 6;
	if (x < 0) x = Math.min(inv.right + 6, window.innerWidth - w);
	host.style.left = `${Math.max(0, x)}px`;
	host.style.top = `${Math.max(0, Math.min(inv.top, window.innerHeight - (host.offsetHeight || 300)))}px`;
	return true;
}

// ---------------------------------------------------------------- tooltip da caixa na Mochila
async function loadBoxes() {
	if (boxesLoading || !ask) return;
	boxesLoading = (async () => {
		await readCfg();
		const list = await request('lista');
		boxes.clear();
		for (const [idx, uid, name, used] of list) boxes.set(idx, { uid, name, used });
		boxesAt = Date.now();
	})().then(() => ItemTooltip.redraw()).catch(() => {}).finally(() => { boxesLoading = null; });
}
/** Linha logo abaixo do nome do item no tooltip (ItemTooltip.addSubtitle): nome da caixa e quantos itens. */
function boxSubtitle(item) {
	if (Number(item?.ITID) !== BOX_ID || item.index === undefined) return null;
	if (Date.now() - boxesAt > 30000) loadBoxes();
	const info = boxes.get(item.index);
	if (!info) return null;
	const count = `${info.used} ${info.used === 1 ? 'item guardado' : 'itens guardados'}`;
	return info.name ? `${info.name} · ${count}` : count;
}
ItemTooltip.addSubtitle?.(boxSubtitle);

// ---------------------------------------------------------------- Ctrl+clique / Alt+botão direito (quick-move)
// Na Mochila, o quick-move transforma Ctrl+clique em Alt+botão direito, que chama o transferItemToOtherUI do client.
// Ele tenta o Mercado (aba Armazém), depois os receptores por prioridade (loja de NPC e Loja 400, troca 300) e
// só então a Kafra e o Carrinho. A caixa é um receptor de prioridade baixa: lojas e troca continuam ganhando, e
// com a Kafra ou o Carrinho também abertos vale a janela que estiver na frente.
const { shown, inFront: inFrontOf } = UiTheme;
win.inventoryTransferPriority = 100;
win.receiveInventoryItemStack = function (item) {
	if (!shown(this) || !box || !item || item.index === undefined) return false;
	if (Number(item.ITID) === BOX_ID || item.WearState) return false;   // segue para a Kafra/carrinho, se abertos
	for (const name of ['Storage', 'CartItems']) {
		const other = UIManager.getComponent?.(name);
		if (shown(other) && inFrontOf(other, this)) return false;
	}
	store(item, item.count || 1);
	return true;
};

// ---------------------------------------------------------------- ciclo de vida
win.setTransport = fn => { ask = fn; };
/** "@@event caixa abrir <índice>" (script caixa_usar do item). */
win.serverEvent = function (text) {
	const [verb, arg] = String(text || '').split(' ');
	if (verb === 'abrir') this.openBox(Number(arg));
};
win.openBox = function (idx) {
	if (!(idx > 0)) return;
	keepOpen = true;
	const fresh = !this.__active || idx !== openIdx;
	if (!this.__active) this.append();
	if (fresh) dock();
	openIdx = idx;
	openAt(idx);
};
/** Atalho: abre a caixa de antes, ou a primeira da mochila. */
win.toggle = function () {
	if (this.__active) { this.close(); return; }
	const have = idx => Number(Inventory.getItemByIndex?.(idx)?.ITID) === BOX_ID;
	if (openIdx && have(openIdx)) { this.openBox(openIdx); return; }
	const first = (Inventory.list || []).find(it => Number(it?.ITID) === BOX_ID);
	if (first) this.openBox(first.index);
	else UIManager.showMessageBox?.('Não há Caixa de Itens na mochila.', 'ok');
};
win.close = function () { keepOpen = false; closeDialog(); ItemTooltip.hide(); this.remove(); };
/** Chamado a cada mapa pronto (MapEngine): o teleporte desmonta as janelas. */
win.reopen = function () {
	if (!keepOpen || this.__active || !openIdx) return;
	this.append();
	setTimeout(() => { if (this.__active) openAt(openIdx); }, 2500);  // pedido durante o warp se perde
};
win.init = function () {
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.cx-title');
	const grid = $('.cx-grid');
	grid.addEventListener('dragover', event => {
		event.preventDefault(); event.stopImmediatePropagation();
		const cell = event.target.closest?.('.cx-cell');
		root().querySelectorAll('.cx-cell.drop').forEach(c => { if (c !== cell) c.classList.remove('drop'); });
		cell?.classList.add('drop');
	});
	grid.addEventListener('dragleave', event => event.target.closest?.('.cx-cell')?.classList.remove('drop'));
	grid.addEventListener('drop', onGridDrop);
	DragLote.destino(win, { de: ['Inventory'], soltar: storeLote, aceita: () => (!box ? 'Abra uma caixa antes.' : box.usados >= box.cap ? 'A caixa está cheia.' : '') });
	grid.addEventListener('dragstart', onGridDragStart);
	// Ctrl+clique (e Alt+botão direito, como nas janelas do jogo) retira o espaço inteiro para a Mochila.
	const quickTake = event => {
		const row = box?.it.find(r => r[0] === Number(event.target.closest?.('.cx-cell')?.dataset.slot));
		if (!row) return;
		event.preventDefault(); event.stopImmediatePropagation();
		ItemTooltip.hide();
		withdraw(asItem(row), 0);
	};
	grid.addEventListener('click', event => { if (event.button === 0 && event.ctrlKey && !event.altKey) quickTake(event); }, true);
	grid.addEventListener('contextmenu', event => { if (event.altKey) quickTake(event); }, true);
	grid.addEventListener('dragend', () => { if (window._OBJ_DRAG_?.type === 'caixa') window._OBJ_DRAG_ = null; });
	const input = $('.cx-name-input');
	for (const type of ['keydown', 'keyup', 'keypress']) input.addEventListener(type, event => {
		event.stopPropagation();
		if (type !== 'keydown') return;
		if (event.key === 'Enter') { saveName(); input.blur(); }
		if (event.key === 'Escape') { input.value = box?.nome || ''; input.blur(); }
	});
	$('.cx-name-save').addEventListener('click', saveName);
	// #212: grade padrão (UI-PADROES.md → "Grade de itens")
	ItemGrid.register('cx', {
		label: 'Caixa de Itens',
		host: () => $('#CaixaWindow'),
		refresh: () => draw(),
		items: () => (box?.it || []).map(asItem),
	});
	const search = $('.cx-search');
	for (const type of ['keydown', 'keyup', 'keypress']) search.addEventListener(type, event => {
		event.stopPropagation();
		if (type === 'keydown' && event.key === 'Escape') { search.value = ''; draw(); search.blur(); }
	});
	search.addEventListener('input', () => draw());
	ItemGrid.controls('cx', $('.cx-tools'), { sort: true });
	$('.cx-all').addEventListener('click', withdrawAll);
	$('.cx-close').addEventListener('click', () => this.close());
	$('.cx-help').addEventListener('click', help);
	$('.cx-over').addEventListener('mousedown', event => { if (event.target === $('.cx-over')) closeDialog(); });
	keyControl = mountHotkeyControl({
		root: root(), record: $('.cx-key'), clear: $('.cx-key-clear'), theme: 'light',
		get: hotkey.key, set: hotkey.set,
	});
};
win.onAppend = function () { hookInventory(); draw(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (!$('.cx-over').hidden) closeDialog(); else this.close();
	return false;
};
win.onRemove = function () {
	keyControl?.cancel?.();
	ItemTooltip.hide();
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.();
};
// Atalho pelo hub (#570): só dentro do mapa e com a ponte pronta. prefs.hotkey segue como cópia.
const hotkey = Hotkeys.register({
	id: 'caixa.open', label: 'Abrir a Caixa de Itens', module: 'Caixa de Itens', group: 'itens',
	legacy: { prefs, field: 'hotkey' }, when: () => Boolean(ask), run: () => win.toggle(),
});

// ---------------------------------------------------------------- preço no menu Esc (#190)
// Esc > "Caixa de Itens": preço do Vendedor de Caixas (Prontera 163,185). Só GM 99 grava (@caixa cfg preco).
const CFG_CSS = `
#CaixaConfig { width: 260px; padding: 0 0 8px; border: 1px solid var(--ui-line-2); border-radius: min(6px, var(--ui-r-max, 99px)); background: var(--ui-panel); color: var(--ui-tx);
	font: calc(var(--ui-fs) - 1.5px) var(--ui-font); box-shadow: 0 3px 12px #0005; }
#CaixaConfig .cc-title { display: flex; align-items: center; height: 22px; padding: 0 4px 0 8px; border-radius: min(5px, var(--ui-r-max, 99px)) min(5px, var(--ui-r-max, 99px)) 0 0; cursor: move;
	background: var(--ui-line); border-bottom: 1px solid var(--ui-line-2); }
#CaixaConfig .cc-title b { flex: 1; font-size: calc(var(--ui-fs) - 1px); }
#CaixaConfig button { height: 20px; padding: 0 8px; border: 1px solid var(--ui-line-2); border-radius: min(3px, var(--ui-r-max, 99px)); background: var(--ui-bg); color: var(--ui-tx); font: inherit; cursor: pointer; }
#CaixaConfig .cc-title button { width: 18px; height: 18px; padding: 0; }
#CaixaConfig p { margin: 8px 10px 4px; line-height: 1.4; color: var(--ui-tx-2); }
#CaixaConfig .cc-row { display: flex; align-items: center; gap: 6px; margin: 6px 10px 0; }
#CaixaConfig input { width: 110px; height: 20px; padding: 0 4px; border: 1px solid var(--ui-line-2); border-radius: min(3px, var(--ui-r-max, 99px)); font: inherit; user-select: text; }
#CaixaConfig .cc-msg { min-height: 14px; margin: 6px 10px 0; color: var(--ui-tx-2); }
#CaixaConfig .cc-msg.error { color: var(--ui-bad); }
#CaixaConfig .cc-msg.good { color: var(--ui-ok); }
`;
const cfgWin = new GUIComponent('CaixaConfig', CFG_CSS);
cfgWin.render = () => `<div id="CaixaConfig">
  <div class="cc-title"><b>Caixa de Itens</b><button class="cc-close" title="Fechar (Esc)">×</button></div>
  <p>Preço da caixa no <b>Vendedor de Caixas</b> (Prontera 163, 185). Vale na hora, no próximo clique no NPC.</p>
  <div class="cc-row"><input class="cc-price" type="number" min="1" step="1000"> z <button class="cc-save">Salvar</button></div>
  <div class="cc-msg" role="status"></div>
</div>`;
const cq = sel => cfgWin.getRoot().querySelector(sel);
function cfgMessage(text, tone = '') { const m = cq('.cc-msg'); m.textContent = text || ''; m.className = `cc-msg ${tone}`; }
function cfgShow(c) {
	const input = cq('.cc-price');
	input.value = c.preco;
	input.disabled = !c.gm;
	cq('.cc-save').disabled = !c.gm;
	if (!c.gm) cfgMessage('Só GM pode mudar o preço.', 'error');
}
cfgWin.open = function () {
	if (!this.__active) this.append();
	cfgMessage('Carregando…');
	request('cfg').then(c => { cfgMessage(''); cfgShow(c); }).catch(error => cfgMessage(error.message, 'error'));
};
cfgWin.close = function () { this.remove(); };
cfgWin.init = function () {
	this._host.style.left = `${Math.max(0, (window.innerWidth - 260) / 2)}px`;
	this._host.style.top = '160px';
	this.draggable('.cc-title');
	const input = cq('.cc-price');
	const save = () => {
		const n = Math.floor(Number(input.value));
		if (!(n >= 1)) { cfgMessage('Digite um preço de pelo menos 1 z.', 'error'); return; }
		request(`cfg preco ${n}`).then(c => { cfgShow(c); cfgMessage(`Preço salvo: ${Number(c.preco).toLocaleString('pt-BR')} z.`, 'good'); })
			.catch(error => cfgMessage(error.message, 'error'));
	};
	for (const type of ['keydown', 'keyup', 'keypress']) input.addEventListener(type, event => {
		event.stopPropagation();
		if (type === 'keydown' && event.key === 'Enter') save();
		if (type === 'keydown' && event.key === 'Escape') cfgWin.close();
	});
	cq('.cc-save').addEventListener('click', save);
	cq('.cc-close').addEventListener('click', () => cfgWin.close());
};
cfgWin.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	this.close();
	return false;
};
export const caixaConfig = UIManager.addComponent(cfgWin);
export default UIManager.addComponent(win);
