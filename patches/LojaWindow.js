/**
 * UI/Components/LojaWindow/LojaWindow.js — a loja de NPC (comprar / vender).
 *
 * Substitui o NpcStore nativo nas lojas de NPC comuns (pacotes
 * ZC.PC_PURCHASE_ITEMLIST e ZC.PC_SELL_ITEMLIST). O Engine/MapEngine/Store.js
 * chama `globalThis.__lojaWindow.openBuy/openSell(itemList)` no começo do
 * onBuyList/onSellList (patch em scripts/mochila/loja.py); se devolver true, a
 * janela nativa nem abre. Os resultados (ZC.PC_PURCHASE_RESULT / SELL_RESULT)
 * avisam `onResult` para fechar e escrever o recibo.
 *
 * Venda de bolso (#170) e da Kafra (#171): `openPocket('inv'|'kafra')` lista e
 * vende pelo comando nativo @vendaui (third-party/inventario), sem NPC por perto.
 * Na Kafra vale a página aberta; o item sai do depósito direto (peso não conta).
 *
 * Lista moderna (estilo roclassic): a quantidade é escolhida na própria linha,
 * sem carrinho separado. Venda tem categorias, "Tudo (N)" por linha, "Marcar a
 * lista inteira" e aceita itens arrastados da mochila (ou Alt+clique direito).
 * Hover = ItemTooltip; clique direito = detalhe nativo.
 *
 * Doc: ro-source/LOJA-NPC-PROJECT.md. Para voltar à janela nativa:
 * `__lojaWindow.setEnabled(false)` no console (fica salvo).
 */
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import Preferences from 'Core/Preferences.js';
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import ItemType from 'DB/Items/ItemType.js';
import Session from 'Engine/SessionStorage.js';
import Network from 'Network/NetworkManager.js';
import PACKET from 'Network/PacketStructure.js';
import PACKETVER from 'Network/PacketVerManager.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';   // #1016: bordas e cantos
import DragLote from 'UI/Components/UiTheme/DragLote.js';
import { compareNames } from 'UI/Components/UiTheme/NameSort.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import ItemInfo from 'UI/Components/ItemInfo/ItemInfo.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import { InventoryItemTransferPriority } from 'UI/Components/Inventory/InventoryItemTransfer.js';
import ItemTooltip, { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemMarks from 'UI/Components/ItemMarks/ItemMarks.js';
import ItemGuard from 'UI/Components/ItemGuard/ItemGuard.js';   // #1282: carta equipada
import html from './LojaWindow.html?raw';
import css from './LojaWindow.css?raw';

const LojaWindow = new GUIComponent('LojaWindow', css);
LojaWindow.render = () => html;
// Como o NpcStore: o personagem não anda com a loja aberta.
LojaWindow.mouseMode = GUIComponent.MouseMode.FREEZE;

// w / h = largura e altura da janela inteira (0 = padrão do CSS, 480 x 600). Já era assim antes do WinResize (#1016):
// o tamanho salvo continua valendo sem migração.
const SIZE = { w: 480, h: 600, minW: 420, minH: 380 };
const prefs = Preferences.get('LojaWindow', { x: 120, y: 90, w: SIZE.w, h: SIZE.h, enabled: true, sort: { buy: 'loja', sell: 'loja' } }, 1.0);
if (!prefs.sort) prefs.sort = { buy: 'loja', sell: 'loja' };
if (prefs.enabled === undefined) prefs.enabled = true;
// v2 (preço unitário na linha): a largura antiga de 430 ficou apertada
if (!prefs.v2) { prefs.v2 = 1; if (prefs.w < SIZE.w) prefs.w = SIZE.w; }

// Categorias pelo tipo do item (ordem = ordem das seções na lista).
const CATS = [
	['cons', 'Consumíveis', [ItemType.HEALING, ItemType.USABLE, ItemType.DELAYCONSUME, ItemType.CASH]],
	['arma', 'Armas', [ItemType.WEAPON]],
	['armadura', 'Armaduras', [ItemType.ARMOR, ItemType.SHADOWGEAR]],
	['municao', 'Munição', [ItemType.AMMO]],
	['carta', 'Cartas', [ItemType.CARD]],
	['pet', 'Pets', [ItemType.PETEGG, ItemType.PETARMOR]],
	['etc', 'Diversos', null]
];
const STACK_MAX = 30000;

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
let mode = 'buy';       // 'buy' | 'sell'
let rows = [];          // [{ key, order, item, price, base, max, have, weight, cat, qty, valuable }]
let cat = 'all';
let pending = null;     // resumo do envio, para o recibo
let closeSent = false;
let dealNAID = 0;       // NPC da última escolha Comprar/Vender (ZC.SELECT_DEALTYPE)
let shopNAID = 0;       // NPC da loja aberta (0 = não dá para recarregar)
let reopening = 0;      // timer: esperando a lista nova depois de comprar/vender
let showLocked = false; // venda: mostrar os travados (apagados, sem venda)
let via = 'npc';        // 'npc' (loja comum) | 'market' (MARKETSHOP) | 'inv' (bolso) | 'kafra' (#170/#171)
let ask = null;         // transporte do @vendaui (ExtensionBridge)
let pocketBusy = false;
let pocketSid = -1;      // depósito da lista (o servidor recusa se a página trocou)
let pocketWait = null;   // #196: espera o @@event vendaui da venda pelo pacote

const root = () => LojaWindow.getRoot();
const $ = s => root()?.querySelector(s);
const fmt = n => Number(n || 0).toLocaleString('pt-BR');
const fmtWeight = w => (Number(w || 0) / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

function el(tag, className, text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

function catOf(type) {
	for (const [key, , types] of CATS) if (types && types.includes(type)) return key;
	return 'etc';
}

function isStackable(type) {
	return ![ItemType.WEAPON, ItemType.ARMOR, ItemType.SHADOWGEAR, ItemType.PETEGG, ItemType.PETARMOR].includes(type);
}

/** Peso do item (em décimos, como o Session) lido da descrição; 0 se não achar. */
function weightOf(id) {
	const mw = globalThis.__itemMeta?.weight?.(id);  // #169: tabela do servidor
	if (mw != null) return Math.round(mw * 10);
	const info = DB.getItemInfo(id);
	const raw = info?.identifiedDescriptionName;
	const text = (Array.isArray(raw) ? raw.join('\n') : String(raw || '')).replace(/\^[0-9a-fA-F]{6}/g, '');
	const m = text.match(/(?:Weight|Peso)\s*:\s*([\d.,]+)/i);
	return m ? Math.round(parseFloat(m[1].replace(',', '.')) * 10) || 0 : 0;
}

/** Quantos o personagem tem na mochila (todas as pilhas). */
function ownedCount(id) {
	let n = 0;
	for (const it of Inventory.list || []) if (it && it.ITID === id) n += it.count || 1;
	return n;
}

/** Refinado, com carta ou com runa: vender pede confirmação. */
function valuableReason(it) {
	const why = [];
	if (it.RefiningLevel > 0) why.push(`+${it.RefiningLevel}`);
	const c1 = it.slot?.card1 || 0;
	if (![0x00ff, 0x00fe, 0xff00].includes(c1)) {
		const cards = [it.slot?.card1, it.slot?.card2, it.slot?.card3, it.slot?.card4].filter(c => c > 0).length;
		if (cards) why.push(cards > 1 ? `${cards} cartas` : 'carta');
	}
	if ((it.Options || []).some(o => o && o.index > 0)) why.push('runas');
	return why.join(', ');
}


function itemInfo(item, event) {
	event?.preventDefault?.();
	event?.stopImmediatePropagation?.();
	ItemTooltip.hide();
	if (!item?.ITID || !DB.getItemInfo(item.ITID)) return;
	if (ItemInfo.uid === item.ITID && ItemInfo.__active) { ItemInfo.remove(); return; }
	ItemInfo.append();
	ItemInfo.uid = item.ITID;
	ItemInfo.setItem(item);
}

/**
 * Resultado de ação: chat (histórico) e aviso no alto da Loja (#782, UI-PADROES: "Aviso de resultado na janela"); com a Loja
 * fechada (venda de bolso pela Mochila), no aviso do topo da tela. `tone`: 'ok' | 'bad' | 'warn' (padrão pelo `error`).
 */
function say(text, error, tone = error ? 'bad' : 'ok') {
	ChatBox.addText(text, error ? ChatBox.TYPE.ERROR : ChatBox.TYPE.BLUE, ChatBox.FILTER.PUBLIC_LOG);
	if (LojaWindow.__active) UiTheme.winResult(LojaWindow, text, tone);
	else NotifyCenter.aviso({ icon: tone === 'ok' ? '¤' : '!', title: 'Loja', text, cls: tone === 'ok' ? 'rank' : '' });
}

// ---------------------------------------------------------------------------
// Abrir
// ---------------------------------------------------------------------------
function open(newMode, list) {
	// recarga depois de comprar/vender: mantém categoria, busca e rolagem
	const refresh = !!reopening && LojaWindow.__active && newMode === mode;
	if (reopening > 0) clearTimeout(reopening);
	reopening = 0;
	const scroll = refresh ? $('.lw-list')?.scrollTop || 0 : 0;
	if (!refresh) {
		// NPC desta loja (só se veio da escolha Comprar/Vender; callshop direto não tem)
		shopNAID = via === 'npc' ? dealNAID : 0;
		cat = 'all';
		showLocked = false;
	}
	dealNAID = 0;
	mode = newMode;
	pending = null;
	if (!LojaWindow.__active) LojaWindow.append();
	closeSent = false;
	rows = list;
	refreshMarks();
	$('.lw-title').textContent = mode !== 'sell' ? 'Loja'
		: via === 'kafra' ? `Vender da Kafra${kafraPageName()}` : via === 'inv' ? 'Vender itens (bolso)' : 'Vender itens';
	$('.lw-go').textContent = mode === 'sell' ? 'Vender' : 'Comprar';
	if (!refresh) $('.lw-search').value = '';
	root().querySelectorAll('[data-mode]').forEach(n => { n.hidden = n.dataset.mode !== mode; });
	const sort = $('.lw-sort');
	sort.value = prefs.sort[mode] || 'loja';
	if (sort.selectedOptions[0]?.hidden) sort.value = 'loja';
	disarm();
	draw();
	if (scroll) $('.lw-list').scrollTop = scroll;
	LojaWindow.focus?.();
	return true;
}

/** NPC.js (onDealSelection) avisa o NPC da loja antes da escolha Comprar/Vender. */
LojaWindow.setDealNAID = function (id) { dealNAID = id || 0; };

LojaWindow.openBuy = function (itemList) {
	if (!prefs.enabled) return false;
	via = 'npc';
	const list = (itemList || []).map((x, i) => {
		const item = { ITID: x.ITID, IsIdentified: 1, count: 1, type: x.type };
		const price = x.discountprice || x.price;
		return {
			key: `b${i}`, order: i, item, price, base: x.price,
			max: STACK_MAX, have: ownedCount(x.ITID), weight: weightOf(x.ITID),
			cat: catOf(x.type), qty: 0, valuable: '', stackable: isStackable(x.type)
		};
	});
	return open('buy', list);
};

/** MARKETSHOP usa estoque e pacote de compra próprios (ex.: Mado Gear Merchant). */
LojaWindow.openMarket = function (itemList) {
	if (!prefs.enabled) return false;
	via = 'market';
	const list = (itemList || []).filter(x => x.qty !== 0).map((x, i) => {
		const item = { ITID: x.ITID, IsIdentified: 1, count: 1, type: x.type };
		const stock = x.qty === 0xffffffff ? Infinity : Math.max(0, Number(x.qty) || 0);
		return {
			key: `m${i}`, order: i, item, price: x.price, base: x.price,
			stock, max: Math.min(stock, STACK_MAX), have: ownedCount(x.ITID),
			weight: x.weight ?? weightOf(x.ITID), cat: catOf(x.type), qty: 0,
			valuable: '', stackable: isStackable(x.type)
		};
	});
	return open('buy', list);
};

LojaWindow.openSell = function (itemList) {
	if (!prefs.enabled) return false;
	via = 'npc';
	// mesma regra do NpcStore: com a trava de venda da aba Fav ligada, os
	// favoritos nem aparecem
	const v0 = UIManager.getComponent('Inventory')?.name === 'InventoryV0';
	const list = [];
	(itemList || []).forEach((x, i) => {
		const it = Inventory.getItemByIndex(x.index);
		if (!it || (!v0 && Inventory.npcsalelock && it.PlaceETCTab >= 1) || ItemGuard.cardLock(it)) return;
		const price = x.overchargeprice || x.price;
		list.push({
			key: `s${x.index}`, index: x.index, order: i, item: it, price, base: x.price,
			max: it.count || 1, have: it.count || 1, weight: weightOf(it.ITID),
			cat: catOf(it.type), qty: 0, valuable: valuableReason(it), stackable: true
		});
	});
	return open('sell', list);
};

// ---------------------------------------------------------------------------
// Venda de bolso (#170) e da Kafra (#171): @vendaui
// ---------------------------------------------------------------------------
function storageUI() { return UIManager.getComponent('Storage'); }
function kafraPageName() {
	try {
		const pages = storageUI()?.stPages?.();
		const page = pages?.list?.find(x => x.id === pages.cur);
		return page ? ` — ${page.name}` : '';
	} catch (_e) { return ''; }
}
async function pocketRequest(line) {
	if (!ask) throw Error('Servidor indisponível (feche e abra o jogo depois de instalar).');
	const text = String(await ask('vendaui', line, 15000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '0');
}

/** Abre a venda sem NPC: 'inv' = mochila (bolso), 'kafra' = página aberta da Kafra. */
LojaWindow.openPocket = async function (src = 'inv', refresh = false) {
	if (pocketBusy) return false;
	if (src === 'kafra' && !storageUI()?.__active) { say('Abra a Kafra para vender os itens dela.', true); return false; }
	pocketBusy = true;
	try {
		if (!refresh && this.__active && (via === 'npc' || via === 'market')) this.remove();
		const data = await pocketRequest(`lista ${src}`);
		const v0 = UIManager.getComponent('Inventory')?.name === 'InventoryV0';
		const list = [];
		(data.it || []).forEach(([index, price, itid, amount, ident, refine, c1, c2, c3, c4, base], i) => {
			// a janela da Kafra/Mochila tem o item completo (afixos, tipo); sem ela, monta pelo servidor
			let it = src === 'kafra' ? storageUI()?.getItemByIndex?.(index) : Inventory.getItemByIndex(index);
			if (!it || (itid && it.ITID !== itid)) {
				if (!itid) return;
				it = { index, ITID: itid, count: amount || 1, IsIdentified: ident, RefiningLevel: refine,
					slot: { card1: c1, card2: c2, card3: c3, card4: c4 }, type: DB.getItemInfo(itid)?.type };
			}
			if (src === 'inv' && !v0 && Inventory.npcsalelock && it.PlaceETCTab >= 1) return;
			if (ItemGuard.cardLock(it)) return;   // #1282
			list.push({
				key: `${src}${index}`, index, order: i, item: it, price, base: base || price,
				max: it.count || 1, have: it.count || 1, weight: src === 'kafra' ? 0 : weightOf(it.ITID),
				cat: catOf(it.type), qty: 0, valuable: valuableReason(it), stackable: true
			});
		});
		via = src;
		pocketSid = Number(data.sid ?? -1);
		if (!list.length) {
			say(data.seen
				? `Venda: nenhum dos ${data.seen} itens ${src === 'kafra' ? 'desta página' : 'da mochila'} pode ser vendido ao NPC.`
				: `Venda: o servidor não viu itens (${src}, flag ${data.flag}, depósito ${data.sid}, página carregada ${data.pid} com ${data.pamount} itens).`, !data.seen, data.seen ? 'warn' : 'bad');
		}
		if (refresh) reopening = reopening || -1;  // open() mantém busca, categoria e rolagem
		return open('sell', list);
	} catch (e) {
		say(`Venda: ${e.message}`, true);
		return false;
	} finally {
		pocketBusy = false;
	}
};
LojaWindow.setTransport = fn => { ask = fn; };
/** ExtensionBridge: `@@event vendaui ok|{...}` / `err|...`, resposta da venda pelo pacote (#196). */
LojaWindow.serverEvent = text => { pocketWait?.(String(text || '')); };
/** StoragePages avisa a troca de página: a venda da Kafra aberta passa a listar a página nova. */
LojaWindow.onStoragePage = function () {
	if (!this.__active || via !== 'kafra' || mode !== 'sell') return;
	clearTimeout(this._pageT);
	this._pageT = setTimeout(() => { if (this.__active && via === 'kafra' && storageUI()?.__active) this.openPocket('kafra', false); }, 150);
};

LojaWindow.setEnabled = function (on) {
	prefs.enabled = !!on;
	prefs.save?.();
	return prefs.enabled;
};

// ---------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------
function query() {
	const q = $('.lw-search').value.trim().toLowerCase();
	if (!q) return () => true;
	const id = /^#?\d+$/.test(q) ? Number(q.replace('#', '')) : 0;
	return r => (id && r.item.ITID === id) || nameOf(r).toLowerCase().includes(q);
}

function nameOf(r) {
	if (!r._name) r._name = itemName(r.item) || DB.getItemInfo(r.item.ITID)?.identifiedDisplayName || `Item #${r.item.ITID}`;
	return r._name;
}

function sorted(list) {
	const by = $('.lw-sort').value;
	const out = list.slice();
	const cmp = {
		loja: (a, b) => a.order - b.order,
		nome: (a, b) => compareNames(nameOf(a), nameOf(b)),
		preco_desc: (a, b) => b.price - a.price || a.order - b.order,
		preco_asc: (a, b) => a.price - b.price || a.order - b.order,
		total: (a, b) => b.price * b.max - a.price * a.max || a.order - b.order,
		peso: (a, b) => b.weight - a.weight || a.order - b.order
	}[by] || ((a, b) => a.order - b.order);
	return out.sort(cmp);
}

/** Marca de cada linha da venda (trava/lixo). Travado não pode ser vendido. */
function refreshMarks() {
	for (const r of rows) {
		r.mark = mode === 'sell' ? ItemMarks.get(r.item) : null;
		if (r.mark === 'lock') r.qty = 0;
	}
}

const hiddenLock = r => r.mark === 'lock' && !showLocked;

function visible() {
	const match = query();
	return rows.filter(r => !hiddenLock(r) && (cat === 'all' || (cat === 'lixo' ? r.mark === 'trash' : r.cat === cat)) && match(r));
}

function drawActions() {
	if (mode !== 'sell') return;
	const trash = rows.filter(r => r.mark === 'trash');
	const locked = rows.filter(r => r.mark === 'lock').length;
	const bt = $('.lw-marktrash');
	const full = trash.length && trash.every(r => r.qty === r.max);
	bt.textContent = full ? `Desmarcar lixo (${fmt(trash.length)})` : `Marcar lixo (${fmt(trash.length)})`;
	bt.disabled = !trash.length;
	bt.title = 'Itens marcados como lixo na mochila (Alt+Shift+clique)';
	const sl = $('.lw-showlocked');
	sl.hidden = !locked;
	sl.textContent = showLocked ? `Ocultar travados (${fmt(locked)})` : `Travados (${fmt(locked)})`;
	sl.title = 'Itens travados na mochila (Alt+clique) não são vendidos';
}

function drawChips() {
	const box = $('.lw-chips');
	box.textContent = '';
	const counts = {};
	const picked = {};
	let total = 0, trash = 0, trashPicked = false;
	for (const r of rows) {
		if (hiddenLock(r)) continue;
		total++;
		counts[r.cat] = (counts[r.cat] || 0) + 1;
		if (r.qty) picked[r.cat] = true;
		if (r.mark === 'trash') { trash++; if (r.qty) trashPicked = true; }
	}
	picked.lixo = trashPicked;
	if (cat === 'lixo' && !trash) cat = 'all';
	const present = CATS.filter(([key]) => counts[key]);
	// uma categoria só (lojinha de poções) e sem lixo não precisa de filtro
	box.hidden = present.length < 2 && !trash;
	if (box.hidden) { cat = 'all'; return; }
	const chip = (key, label, n) => {
		const b = el('button', `lw-chip${cat === key ? ' on' : ''}${key !== 'all' && picked[key] ? ' has' : ''}`);
		b.dataset.cat = key;
		if (key === 'lixo') {
			b.classList.add('trash');
			const ic = el('img', 'lw-mk');
			ic.src = ItemMarks.ICONS.trash;
			b.append(ic);
		}
		b.append(label, el('em', '', fmt(n)));
		b.addEventListener('click', () => { cat = key; draw(); });
		box.append(b);
	};
	chip('all', 'Tudo', total);
	for (const [key, label] of present) chip(key, label, counts[key]);
	if (trash) chip('lixo', 'Lixo', trash);
}

function drawRows() {
	const list = $('.lw-list');
	list.textContent = '';
	ItemTooltip.hide();
	const shown = visible();
	if (!rows.length) {
		list.append(el('div', 'lw-empty', mode === 'sell' ? (via === 'kafra' ? 'Nada nesta página da Kafra que o NPC compre.' : 'Nada na mochila que esta loja compre.') : 'Esta loja não tem itens.'));
		return;
	}
	if (!shown.length) {
		list.append(el('div', 'lw-empty', 'Nenhum item com esse filtro.'));
		return;
	}
	// "Tudo" com mais de uma categoria: agrupado por seção, como no roclassic
	const groups = cat === 'all' && !$('.lw-chips').hidden
		? CATS.map(([key, label]) => [label, shown.filter(r => r.cat === key)]).filter(g => g[1].length)
		: [[null, shown]];
	for (const [label, items] of groups) {
		const sec = el('div', 'lw-section');
		if (label) {
			const head = el('div', 'lw-shead', label);
			head.append(el('em', '', fmt(items.length)));
			sec.append(head);
		}
		for (const r of sorted(items)) sec.append(rowEl(r));
		list.append(sec);
	}
	updateMarkAll(shown);
}

function rowEl(r) {
	const row = el('div', 'lw-row');
	row.dataset.key = r.key;
	r.el = row;

	// ícone padrão (tooltip e clique direito ficam com a linha, abaixo)
	const icon = ItemSlot.fill(el('span', 'lw-icon'), r.item, { count: 0, tooltip: false, info: false });

	const info = el('div', 'lw-info');
	const name = el('div', 'lw-name');
	if (r.mark) {
		const mk = el('img', 'lw-mk');
		mk.src = ItemMarks.ICONS[r.mark];
		mk.title = r.mark === 'lock' ? 'Travado — Alt+clique destrava' : 'Lixo — Alt+Shift+clique tira';
		name.append(mk);
		row.classList.add(r.mark === 'lock' ? 'locked' : 'trash');
	}
	name.append(el('span', 'lw-nm', nameOf(r)));
	if (r.valuable) {
		const w = el('span', 'lw-warn', 'Valioso');
		w.title = `Item ${r.valuable}: vender pede confirmação`;
		name.append(w);
	}
	info.append(name);
	const meta = el('div', 'lw-meta');
	const bits = [];
	if (r.weight) bits.push(`Peso ${fmtWeight(r.weight)}`);
	bits.push(`Você tem ${fmt(r.have)}`);
	if (via === 'market' && Number.isFinite(r.stock)) bits.push(`Estoque ${fmt(r.stock)}`);
	meta.textContent = bits.join(' · ');
	info.append(meta);

	const right = el('div', 'lw-right');
	// em cima: total da linha (venda: selecionado / a pilha inteira)
	const price = el('div', 'lw-price');
	const cur = el('b', 'lw-cur', '0');
	price.append(cur);
	if (mode === 'sell') price.append(el('span', 'lw-of', ` / ${fmt(r.price * r.max)}`));
	price.append(el('small', '', 'z'));
	const qty = el('div', 'lw-qty');
	// à esquerda do "-": o preço de uma unidade
	const unit = el('span', `lw-unit${r.price !== r.base ? ' better' : ''}`);
	unit.title = 'Preço de uma unidade';
	if (r.price !== r.base) unit.append(el('s', '', fmt(r.base)));
	unit.append(`${fmt(r.price)} z`);
	qty.append(unit);
	const minus = el('button', 'lw-step', '−');
	const num = el('input', 'lw-num');
	num.type = 'text';
	num.inputMode = 'numeric';
	num.spellcheck = false;
	const plus = el('button', 'lw-step', '+');
	qty.append(minus, num, plus);
	let all = null;
	if (mode === 'sell') {
		all = el('button', 'lw-btn lw-all', `Tudo (${fmt(r.max)})`);
		all.addEventListener('click', () => setQty(r, r.qty === r.max ? 0 : r.max));
		qty.append(all);
	}
	right.append(price, qty);
	row.append(icon, info, right);
	r.ui = { num, minus, plus, all, cur };
	if (r.mark === 'lock') for (const b of [minus, num, plus, all]) if (b) b.disabled = true;

	minus.addEventListener('click', e => setQty(r, r.qty - (e.shiftKey ? 10 : 1)));
	plus.addEventListener('click', e => setQty(r, r.qty + (e.shiftKey ? 10 : 1)));
	num.addEventListener('keydown', e => {
		e.stopPropagation();
		if (e.key === 'Enter') { num.blur(); }
		else if (e.key === 'ArrowUp') { e.preventDefault(); setQty(r, r.qty + (e.shiftKey ? 10 : 1)); }
		else if (e.key === 'ArrowDown') { e.preventDefault(); setQty(r, r.qty - (e.shiftKey ? 10 : 1)); }
	});
	num.addEventListener('input', () => {
		const digits = num.value.replace(/\D/g, '');
		setQty(r, digits ? Number(digits) : 0, true);
	});
	num.addEventListener('blur', () => paintRow(r));
	num.addEventListener('focus', () => num.select());

	// clique no item: venda alterna nada <-> a pilha; compra põe +1
	const toggle = e => {
		if (e.button !== 0) return;
		// Alt+clique = trava, Alt+Shift+clique = lixo (como na mochila)
		if (e.altKey && mode === 'sell') {
			e.preventDefault();
			if (e.shiftKey) ItemMarks.toggleTrash(r.item); else ItemMarks.toggleLock(r.item);
			return;
		}
		if (r.mark === 'lock') return;
		if (mode === 'sell') setQty(r, r.qty ? 0 : r.max);
		else setQty(r, r.qty + (e.shiftKey ? 10 : 1));
	};
	icon.addEventListener('click', toggle);
	info.addEventListener('click', toggle);
	for (const t of [icon, info]) {
		t.addEventListener('contextmenu', e => itemInfo(r.item, e));
		ItemTooltip.attach(t, () => r.item, { market: mode === 'sell', note: () => noteOf(r) });
	}
	paintRow(r);
	return row;
}

function noteOf(r) {
	const parts = [`Preço: ${fmt(r.price)} z${mode === 'sell' ? ' cada' : ''}`];
	if (mode === 'sell' && r.max > 1) parts.push(`A pilha: ${fmt(r.price * r.max)} z`);
	if (r.qty) parts.push(`Selecionado: ${fmt(r.qty)} = ${fmt(r.price * r.qty)} z`);
	return parts.join(' · ');
}

function paintRow(r) {
	if (!r.ui) return;
	r.el.classList.toggle('sel', r.qty > 0);
	r.ui.cur.textContent = fmt(r.price * r.qty);
	if (root().activeElement !== r.ui.num) r.ui.num.value = String(r.qty);
	if (r.mark === 'lock') return;
	r.ui.minus.disabled = r.qty <= 0;
	r.ui.plus.disabled = r.qty >= r.max;
	if (r.ui.all) r.ui.all.classList.toggle('on', r.qty === r.max);
}

function setQty(r, n, typing) {
	if (r.mark === 'lock') return;
	n = Math.max(0, Math.min(r.max, Math.floor(Number(n) || 0)));
	if (n === r.qty) { if (!typing) paintRow(r); return; }
	r.qty = n;
	disarm();
	paintRow(r);
	// digitando: corrige o campo só se o número foi limitado (ex.: acima da pilha)
	if (typing && r.ui && r.ui.num.value !== String(n)) r.ui.num.value = String(n);
	updateFoot();
	refreshChipMarks();
}

function refreshChipMarks() {
	const picked = {};
	for (const r of rows) if (r.qty) { picked[r.cat] = true; if (r.mark === 'trash') picked.lixo = true; }
	root().querySelectorAll('.lw-chip').forEach(b => {
		b.classList.toggle('has', b.dataset.cat !== 'all' && !!picked[b.dataset.cat]);
	});
}

function updateMarkAll(shown = visible()) {
	const btn = $('.lw-markall');
	if (!btn || mode !== 'sell') return;
	shown = shown.filter(r => r.mark !== 'lock');
	const full = shown.length && shown.every(r => r.qty === r.max);
	btn.textContent = full ? `Desmarcar tudo (${fmt(shown.length)})` : `Marcar tudo (${fmt(shown.length)})`;
	btn.title = 'Marca todos os itens da lista (respeita a busca e a categoria)';
	btn.disabled = !shown.length;
	const one = $('.lw-keepone');
	one.title = 'Tira 1 da quantidade de cada item selecionado da lista, para ficar com 1 unidade. Quem tem só 1 selecionado é desmarcado.';
	one.disabled = !shown.some(r => r.qty > 0);
}

function totals() {
	let total = 0, count = 0, kinds = 0, weight = 0, valuable = 0;
	for (const r of rows) {
		if (!r.qty) continue;
		kinds++;
		count += r.qty;
		total += r.price * r.qty;
		weight += r.weight * r.qty;
		if (r.valuable) valuable++;
	}
	return { total, count, kinds, weight, valuable };
}

function updateFoot() {
	const t = totals();
	const zeny = Session.zeny || 0;
	const curW = Session.Entity?.weight || 0;
	const maxW = Session.Entity?.max_weight || 0;
	$('.lw-zeny-val').textContent = fmt(zeny);
	$('.lw-total').textContent = fmt(t.total);
	$('.lw-clear').disabled = !t.kinds;

	const what = $('.lw-sum-what');
	what.classList.remove('error');
	if (!t.kinds) what.textContent = mode === 'sell' ? 'Nada selecionado' : 'Nada escolhido';
	else what.textContent = `${fmt(t.count)} ${t.count === 1 ? 'item' : 'itens'} em ${fmt(t.kinds)} ${t.kinds === 1 ? 'linha' : 'linhas'}`;

	const zAfter = mode === 'sell' ? zeny + t.total : zeny - t.total;
	const wAfter = mode === 'sell' ? Math.max(0, curW - t.weight) : curW + t.weight;
	const ratio = maxW ? wAfter / maxW : 0;
	const wClass = ratio < 0.7 ? 'ok' : ratio < 0.9 ? 'mid' : 'bad';
	const za = $('.lw-after-zeny');
	const wa = $('.lw-after-weight');
	za.textContent = '';
	wa.textContent = '';
	if (t.kinds) {
		za.append('Zeny depois ', el('b', zAfter < 0 ? 'bad' : '', fmt(zAfter)));
		wa.append('Peso ', el('b', wClass, `${fmtWeight(wAfter)} / ${fmtWeight(maxW)}`));
	} else {
		wa.append('Peso ', el('b', wClass, `${fmtWeight(curW)} / ${fmtWeight(maxW)}`));
	}

	let block = '';
	if (mode === 'buy' && t.total > zeny) block = 'Zeny insuficiente.';
	else if (mode === 'buy' && maxW && wAfter > maxW) block = 'Peso acima do limite.';
	if (block) { what.textContent = block; what.classList.add('error'); }
	const go = $('.lw-go');
	go.disabled = !t.kinds || !!block;
	updateMarkAll();
	drawActions();
}

function draw() {
	drawChips();
	drawRows();
	updateFoot();
}

// ---------------------------------------------------------------------------
// Confirmar
// ---------------------------------------------------------------------------
let armed = 0;
function disarm() {
	if (!armed) return;
	clearTimeout(armed);
	armed = 0;
	const go = $('.lw-go');
	if (go) { go.classList.remove('confirm'); go.textContent = mode === 'sell' ? 'Vender' : 'Comprar'; }
}

function submit() {
	const go = $('.lw-go');
	if (!go || go.disabled) return;
	const t = totals();
	// item valioso na venda: o botão pede um 2º clique (sem confirm() do JS)
	if (mode === 'sell' && t.valuable && !armed) {
		armed = setTimeout(disarm, 3500);
		go.classList.add('confirm');
		go.textContent = `Confirmar: ${t.valuable} ${t.valuable === 1 ? 'valioso' : 'valiosos'}`;
		return;
	}
	disarm();
	let picked = rows.filter(r => r.qty > 0);
	if (!picked.length) return;
	if (via === 'market') {
		const pkt = new PACKET.CZ.NPC_MARKET_PURCHASE();
		for (const r of picked) pkt.itemList.push({ itemId: r.item.ITID, amount: r.qty });
		pending = { mode, count: t.count, total: t.total, lines: picked.map(r => ({ key: r.key, qty: r.qty })) };
		go.disabled = true;
		go.textContent = 'Enviando…';
		Network.sendPacket(pkt);
		return;
	}
	if (via !== 'npc') { submitPocket(picked, t); return; }
	let pkt;
	if (mode === 'sell') {
		pkt = new PACKET.CZ.PC_SELL_ITEMLIST();
		if (picked.length > SELL_CHUNK) {   // #249: o NPC encerra a venda a cada pedido; o resto fica para o próximo clique
			say(`Venda: os primeiros ${SELL_CHUNK} itens de ${fmt(picked.length)}; marque o resto de novo e repita.`, false, 'warn');
			picked = picked.slice(0, SELL_CHUNK);
			t.count = picked.reduce((n, r) => n + r.qty, 0);
			t.total = picked.reduce((n, r) => n + r.qty * r.price, 0);
		}
		for (const r of picked) pkt.itemList.push({ index: r.index, count: r.qty });
	} else {
		pkt = new PACKET.CZ.PC_PURCHASE_ITEMLIST();
		for (const r of picked) pkt.itemList.push({ ITID: r.item.ITID, count: r.qty });
	}
	pending = { mode, count: t.count, total: t.total };
	go.disabled = true;
	go.textContent = 'Enviando…';
	Network.sendPacket(pkt);
}

/** #249: o socket do servidor derruba o jogador com pacote acima de 2 KB (4 bytes por item). */
const SELL_CHUNK = 400;
/** Vende um pedaço e espera o resultado: { q, z }. */
function sellPart(part) {
	const pkt = new PACKET.CZ.PC_SELL_ITEMLIST();
	pkt.itemList.push({ index: 0xFFFF, count: pocketSid + 2 });
	for (const x of part) pkt.itemList.push({ index: x.index, count: x.qty });
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => { pocketWait = null; reject(Error('O servidor não respondeu à venda.')); }, 15000);
		pocketWait = text => {
			clearTimeout(timer);
			pocketWait = null;
			const cut = String(text).indexOf('|');
			if (text.slice(0, cut) !== 'ok') reject(Error(text.slice(cut + 1) || 'Resposta inválida do servidor.'));
			else resolve(JSON.parse(text.slice(cut + 1) || '0'));
		};
		Network.sendPacket(pkt);
	});
}
async function submitPocket(picked, t) {
	const go = $('.lw-go');
	go.disabled = true;
	go.textContent = 'Enviando…';
	const src = via, r = { q: 0, z: 0 };
	try {
		// #196: pelo pacote nativo de venda. NÃO mandar a lista como @vendaui (chat): o rAthena
		// descarta mensagem acima de 254 caracteres e o pedido morre em timeout (~13 itens).
		// 1ª entrada = marca {0xFFFF, sid + 2}; o servidor confere a origem, a página e o id de
		// cada índice contra a última `lista`. Em pedaços de SELL_CHUNK (#249): se um falhar, os
		// anteriores já foram vendidos.
		for (let at = 0; at < picked.length; at += SELL_CHUNK) {
			const part = await sellPart(picked.slice(at, at + SELL_CHUNK));
			r.q += part.q;
			r.z += part.z;
		}
		say(`Vendeu ${fmt(r.q)} ${r.q === 1 ? 'item' : 'itens'} por ${fmt(r.z)} z${src === 'kafra' ? ' (da Kafra)' : ''}.`);
	} catch (e) {
		const what = $('.lw-sum-what');
		if (what) { what.textContent = e.message; what.classList.add('error'); }
		say(`Venda: ${e.message}${r.q ? ` (antes disso vendeu ${fmt(r.q)} por ${fmt(r.z)} z)` : ''}`, true);
	}
	// a lista do servidor muda (itens vendidos, quantidades): pede de novo
	if (LojaWindow.__active && via === src) await LojaWindow.openPocket(src, true);
}

/** Chamado pelo onBuyResult/onSellResult do Store.js (patch do loja.py). */
LojaWindow.onResult = function (kind, result) {
	if (!this.__active) return false;
	const p = pending;
	pending = null;
	if (result === 0 && p) {
		say(p.mode === 'sell'
			? `Vendeu ${fmt(p.count)} ${p.count === 1 ? 'item' : 'itens'} por ${fmt(p.total)} z.`
			: `Comprou ${fmt(p.count)} ${p.count === 1 ? 'item' : 'itens'} por ${fmt(p.total)} z.`);
	}
	// o servidor encerra o trato depois de comprar/vender; em vez de fechar,
	// pede a lista de novo ao mesmo NPC (npc_buysellsel só exige estar perto)
	if (shopNAID) {
		closeSent = true;
		const go = $('.lw-go');
		if (go) { go.disabled = true; go.textContent = 'Atualizando…'; }
		const pkt = new PACKET.CZ.ACK_SELECT_DEALTYPE();
		pkt.type = mode === 'sell' ? 1 : 0;
		pkt.NAID = shopNAID;
		Network.sendPacket(pkt);
		// sem resposta (longe do NPC, etc.): fecha como antes
		clearTimeout(reopening);
		reopening = setTimeout(() => { reopening = 0; if (this.__active) this.remove(); }, 2000);
		return true;
	}
	closeSent = kind === 'sell';
	this.remove();
	return true;
};

/** Resultado da MARKETSHOP: o servidor mantém o trato aberto para outra compra. */
LojaWindow.onMarketResult = function (pkt) {
	if (!this.__active || via !== 'market') return false;
	const p = pending;
	pending = null;
	const go = $('.lw-go');
	if (go) go.textContent = 'Comprar';
	if (pkt?.result === 0 || pkt?.result === 1) {
		for (const line of p?.lines || []) {
			const r = rows.find(x => x.key === line.key);
			if (!r) continue;
			r.qty = 0;
			r.have += line.qty;
			if (Number.isFinite(r.stock)) {
				r.stock = Math.max(0, r.stock - line.qty);
				r.max = Math.min(r.stock, STACK_MAX);
			}
		}
		draw();
		if (p) say(`Comprou ${fmt(p.count)} ${p.count === 1 ? 'item' : 'itens'} por ${fmt(p.total)} z.`);
	} else {
		updateFoot();
		say('A loja não concluiu a compra. Confira zeny, peso e estoque.', true);
	}
	return true;
};

function sendClose() {
	if (closeSent) return;
	closeSent = true;
	if (via !== 'npc' && via !== 'market') return;  // bolso/Kafra: não há trato com NPC aberto
	let pkt;
	if (via === 'market') pkt = new PACKET.CZ.NPC_MARKET_CLOSE();
	else if (PACKETVER.value < 20131223) pkt = mode === 'sell' ? new PACKET.CZ.PC_SELL_ITEMLIST() : new PACKET.CZ.PC_PURCHASE_ITEMLIST();
	else pkt = new PACKET.CZ.NPC_TRADE_QUIT();
	Network.sendPacket(pkt);
}

// ---------------------------------------------------------------------------
// Mochila -> loja (arrastar ou Alt+clique direito)
// ---------------------------------------------------------------------------
function takeFromInventory(index, from = 'Inventory') {
	if (mode !== 'sell') return false;
	if ((via === 'kafra') !== (from === 'Storage')) {
		const what = $('.lw-sum-what');
		what.textContent = via === 'kafra' ? 'Esta venda é dos itens da Kafra aberta.' : 'Esta venda é dos itens da mochila.';
		what.classList.add('error');
		return true;
	}
	const r = rows.find(x => x.index === Number(index));
	if (!r || r.mark === 'lock') {
		const what = $('.lw-sum-what');
		const card = ItemGuard.cardLock(via === 'kafra' ? storageUI()?.getItemByIndex?.(Number(index)) : Inventory.getItemByIndex(Number(index)));
		what.textContent = card || (r ? 'Item travado — Alt+clique nele na mochila destrava.' : 'Esta loja não compra esse item (ou é favorito travado).');
		what.classList.add('error');
		return true;
	}
	if (!visible().includes(r)) {
		cat = 'all';
		$('.lw-search').value = '';
		draw();
	}
	setQty(r, r.max);
	mostraLinha(r);
	r.el?.classList.remove('flash');
	void r.el?.offsetWidth;
	r.el?.classList.add('flash');
	return true;
}

/** Rola só a lista até a linha; `scrollIntoView` rolaria a página do jogo junto. */
function mostraLinha(r) {
	const list = $('.lw-list'), a = r.el?.getBoundingClientRect(), b = list?.getBoundingClientRect();
	if (a && b) list.scrollTop += a.top < b.top ? a.top - b.top : a.bottom > b.bottom ? a.bottom - b.bottom : 0;
}

/** Vários itens arrastados (#1629): marca todos na venda. Nada é vendido sem o botão Vender. */
function takeLote(l) {
	let foi = 0, fora = 0, primeiro = null;
	if (l.itens.some(i => !visible().includes(rows.find(x => x.index === i.index)))) { cat = 'all'; $('.lw-search').value = ''; draw(); }
	for (const { index, ITID } of l.itens) {
		const r = rows.find(x => x.index === index && Number(x.item?.ITID ?? ITID) === ITID);
		if (!r || r.mark === 'lock') { fora++; continue; }
		setQty(r, r.max);
		primeiro ||= r;
		foi++;
	}
	const n = (q, a, b) => `${q.toLocaleString('pt-BR')} ${q === 1 ? a : b}`;
	UiTheme.winToast(LojaWindow, `${foi ? `${n(foi, 'item marcado', 'itens marcados')} para vender.` : 'Nada marcado.'}${fora ? ` ${n(fora, 'ficou', 'ficaram')} de fora: travado, favorito ou a loja não compra.` : ''}`, fora ? 'warn' : 'ok');
	if (primeiro) mostraLinha(primeiro);
}

LojaWindow.inventoryTransferPriority = InventoryItemTransferPriority.NPC_STORE;
/** Menu do item: a loja está aberta no modo venda (aceita item da mochila). */
LojaWindow.canReceive = function () { return !!this.__active && mode === 'sell'; };
/** Kafra (Alt/Ctrl+botão direito): na venda da Kafra, marca a pilha em vez de retirar. */
LojaWindow.receiveStorageItemStack = function (item) {
	if (!item || !this.__active || mode !== 'sell' || via !== 'kafra') return false;
	return takeFromInventory(item.index, 'Storage');
};
LojaWindow.receiveInventoryItemStack = function (item) {
	return item && this.__active && mode === 'sell' ? takeFromInventory(item.index) : false;
};

function onDrop(event) {
	event.preventDefault();
	event.stopImmediatePropagation();
	$('.lw-list').classList.remove('dropping');
	let data;
	try { data = JSON.parse(event.dataTransfer.getData('Text')); } catch (e) { return; }
	if (data?.type === 'item' && (data.from === 'Inventory' || data.from === 'Storage')) takeFromInventory(data.index ?? data.data?.index, data.from);
}

// ---------------------------------------------------------------------------
// Tamanho
// ---------------------------------------------------------------------------
let resizer = null;
function initResize() {
	resizer = WinResize.attach(LojaWindow, { box: () => $('#LojaWindow'), prefs, min: { w: SIZE.minW, h: SIZE.minH } });
}

// ---------------------------------------------------------------------------
// Ciclo de vida
// ---------------------------------------------------------------------------
LojaWindow.init = function () {
	this._host.style.left = `${prefs.x}px`;
	this._host.style.top = `${prefs.y}px`;
	this.draggable('.lw-titlebar');
	$('.lw-close').addEventListener('click', () => this.remove());
	$('.lw-go').addEventListener('click', submit);
	$('.lw-clear').addEventListener('click', () => {
		for (const r of rows) { r.qty = 0; paintRow(r); }
		disarm();
		updateFoot();
		refreshChipMarks();
	});
	$('.lw-markall').addEventListener('click', () => {
		const shown = visible().filter(r => r.mark !== 'lock');
		const full = shown.every(r => r.qty === r.max);
		for (const r of shown) { r.qty = full ? 0 : r.max; paintRow(r); }
		disarm();
		updateFoot();
		refreshChipMarks();
	});
	// #252: "Marcar tudo" e depois "−1" deixa uma unidade de cada item (respeita o filtro)
	$('.lw-keepone').addEventListener('click', () => {
		for (const r of visible()) if (r.qty > 0) { r.qty--; paintRow(r); }
		disarm();
		updateFoot();
		refreshChipMarks();
	});
	$('.lw-marktrash').addEventListener('click', () => {
		const trash = rows.filter(r => r.mark === 'trash');
		const full = trash.every(r => r.qty === r.max);
		for (const r of trash) { r.qty = full ? 0 : r.max; paintRow(r); }
		disarm();
		updateFoot();
		refreshChipMarks();
	});
	$('.lw-showlocked').addEventListener('click', () => { showLocked = !showLocked; draw(); });
	ItemMarks.onChange(() => {
		if (!this.__active || mode !== 'sell') return;
		refreshMarks();
		draw();
	});
	let typing = 0;
	const search = $('.lw-search');
	search.addEventListener('input', () => {
		clearTimeout(typing);
		typing = setTimeout(drawRows, 120);
	});
	search.addEventListener('keydown', e => {
		e.stopPropagation();
		if (e.key === 'Escape') { if (search.value) { search.value = ''; drawRows(); } else this.remove(); }
	});
	$('.lw-sort').addEventListener('change', () => {
		prefs.sort[mode] = $('.lw-sort').value;
		prefs.save?.();
		drawRows();
	});
	const list = $('.lw-list');
	list.addEventListener('dragover', e => {
		e.preventDefault();
		e.stopImmediatePropagation();
		if (mode === 'sell') list.classList.add('dropping');
	});
	list.addEventListener('dragleave', e => { if (!list.contains(e.relatedTarget)) list.classList.remove('dropping'); });
	// solto em qualquer ponto da janela também vale
	const box = $('#LojaWindow');
	box.addEventListener('dragover', e => { e.preventDefault(); e.stopImmediatePropagation(); });
	box.addEventListener('drop', onDrop);
	DragLote.destino(LojaWindow, { de: ['Inventory', 'Storage'], marca: e => $('.lw-list')?.classList.toggle('dropping', !!e), soltar: takeLote,
		aceita: l => (mode !== 'sell' ? 'A loja está na aba de comprar.' : (via === 'kafra') === (l.from === 'Storage') ? '' : via === 'kafra' ? 'Esta venda é dos itens da Kafra aberta.' : 'Esta venda é dos itens da mochila.') });
	// Ctrl+F foca a busca (só com o foco dentro da janela)
	box.addEventListener('keydown', e => {
		if (e.ctrlKey && (e.key === 'f' || e.key === 'F')) { e.preventDefault(); e.stopPropagation(); search.focus(); }
	});
	initResize();
};

LojaWindow.onAppend = function () {
	resizer?.apply();
};

LojaWindow.onKeyDown = function (event) {
	// o keydown é da janela do jogo inteira (até o chat): só o Esc, como o NpcStore
	if (event.key === 'Escape') { this.remove(); return false; }
	return true;
};

LojaWindow.onRemove = function () {
	ItemTooltip.hide();
	disarm();
	clearTimeout(reopening);
	reopening = 0;
	shopNAID = 0;
	prefs.x = this._host.offsetLeft;
	prefs.y = this._host.offsetTop;
	prefs.save?.();
	sendClose();
	for (const r of rows) { r.el = null; r.ui = null; }
	rows = [];
	pending = null;
};

globalThis.__lojaWindow = LojaWindow;

export default UIManager.addComponent(LojaWindow);
