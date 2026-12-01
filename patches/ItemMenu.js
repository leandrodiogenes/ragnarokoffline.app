/**
 * ItemMenu — o menu do clique direito em itens (usa o PopupMenu genérico).
 *
 *   globalThis.__itemMenu.open(event, item, 'inventory' | 'storage' | 'equipment' | 'cart')
 *
 * Devolve true se abriu (quem chamou não abre mais o detalhe nativo).
 * Atalhos que continuam nativos (o gancho não abre o menu neles):
 *   - Shift+botão direito → detalhe direto (ItemInfo);
 *   - Alt+botão direito   → transfere para a outra janela (roBrowser). O
 *     Ctrl+clique do mod quick-move simula exatamente esse Alt+direito.
 *
 * Opções que dependem de algo (Kafra aberta, item travado...) aparecem
 * esmaecidas com o motivo no title, para o menu não mudar de forma.
 *
 * Instalado por scripts/mochila/item_menu.py (ganchos no contextmenu de
 * InventoryCommon, StorageCommon, EquipmentCommon e CartItems).
 */
import DB from 'DB/DBManager.js';
import Network from 'Network/NetworkManager.js';
import PACKET from 'Network/PacketStructure.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import Storage from 'UI/Components/Storage/Storage.js';
import CartItems from 'UI/Components/CartItems/CartItems.js';
import Equipment from 'UI/Components/Equipment/Equipment.js';
import ItemInfo from 'UI/Components/ItemInfo/ItemInfo.js';
import InputBox from 'UI/Components/InputBox/InputBox.js';
import MapControl from 'Controls/MapControl.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';

// ItemType
const EQUIPABLE = new Set([4, 5, 8, 10, 12]); // armadura, arma, roupa de pet, munição, shadow
const USABLE = new Set([0, 2, 11, 18]);        // cura, usável, consumo atrasado, cash
const PET_EGG = 7;

const marks = () => globalThis.__itemMarks;
const selo = () => globalThis.__seloWindow;
const autoSell = () => globalThis.__autoSellWindow;
const autoStore = () => globalThis.__autoStoreWindow;
const loja = () => globalThis.__lojaWindow;

function visible(c) {
	const h = c?._host;
	return !!(h && h.isConnected && h.style.display !== 'none' && c.__active !== false);
}

function plainName(item) {
	let html = '';
	try { html = DB.getItemName(item) || ''; } catch (_e) { html = ''; }
	const d = document.createElement('div');
	d.innerHTML = html;
	return (d.textContent || `Item #${item.ITID}`).trim();
}

/** Pede a quantidade (só se for pilha) e chama fn(count). */
function askCount(item, fn) {
	const max = item.count || 1;
	if (max <= 1) { fn(1); return; }
	InputBox.append();
	InputBox.setType('item', false, max, item.ITID);
	InputBox.onSubmitRequest = function (count) {
		InputBox.remove();
		const n = Math.min(max, parseInt(count, 10) || 0);
		if (n > 0) fn(n);
	};
}

export function showInfo(item) {
	ItemInfo.append();
	ItemInfo.uid = item.ITID;
	ItemInfo.setItem(item);
}

function repaintInventory() {
	try { marks()?.paintAll(Inventory.getRoot(), i => Inventory.getItemByIndex(i)); } catch (_e) { /* fechada */ }
}

function markEntries(item, withTrash) {
	const m = marks();
	if (!m) return [];
	const kind = m.get(item);
	const out = [{
		label: kind === 'lock' ? 'Destravar' : 'Travar', icon: '🔒',
		hint: 'Item travado não vai para o chão, loja, Mercado nem Auto Sell (atalho: Alt+clique)',
		action: () => { m.toggleLock(item); repaintInventory(); },
	}];
	if (withTrash) {
		out.push({
			label: kind === 'trash' ? 'Tirar do lixo' : 'Marcar como lixo', icon: '🗑',
			hint: 'Atalho: Alt+Shift+clique',
			action: () => { m.toggleTrash(item); repaintInventory(); },
		});
	}
	return out;
}

function ruleEntries(item, from) {
	return [
		{
			label: 'Regra de Auto Store…', icon: '📦',
			disabled: !autoStore()?.editFor, hint: autoStore()?.editFor ? 'Abre a regra deste item no Auto Store' : 'Auto Store indisponível',
			action: () => autoStore().editFor(item.ITID, from),
		},
		{
			label: 'Regra de Auto Sell…', icon: '💰',
			disabled: !autoSell()?.editFor, hint: autoSell()?.editFor ? 'Abre a regra deste item no Auto Sell' : 'Auto Sell indisponível',
			action: () => autoSell().editFor(item),
		},
	];
}

// ---------------------------------------------------------------------------
// Mochila
// ---------------------------------------------------------------------------
function inventoryEntries(item) {
	const type = Number(item.type);
	const locked = marks()?.isLocked?.(item);
	const storageOpen = visible(Storage);
	const cartOpen = visible(CartItems);
	const shopSell = loja()?.canReceive?.();
	const out = [{ title: plainName(item) }];

	if (EQUIPABLE.has(type)) {
		out.push({
			label: 'Equipar', icon: '⚔', disabled: !item.IsIdentified, hint: item.IsIdentified ? '' : 'Identifique o item primeiro',
			action: () => Inventory.useItem(item),
		});
	} else if (USABLE.has(type) || type === PET_EGG) {
		out.push({ label: type === PET_EGG ? 'Chocar' : 'Usar', icon: '✋', action: () => Inventory.useItem(item) });
	} else {
		out.push({ label: 'Usar', icon: '✋', disabled: true, hint: 'Este item não tem uso direto' });
	}
	out.push({ label: 'Ver detalhe', icon: '🔍', hint: 'Atalho: Shift+botão direito', action: () => showInfo(item) });
	out.push('-');

	const fav = !!item.PlaceETCTab;
	out.push({
		label: fav ? 'Desfavoritar' : 'Favoritar', icon: '★',
		action: () => {
			const pkt = new PACKET.CZ.INVENTORY_TAB();
			pkt.item_index = item.index;
			pkt.favorite = fav ? 1 : 0; // 0 = vai para a aba Favoritos (igual ao arrastar para a aba)
			Network.sendPacket(pkt);
		},
	});
	out.push(...markEntries(item, true));
	const seal = selo()?.sealState?.(item);
	if (seal === 'open') {
		out.push({ label: 'Selar como indestrutível…', icon: '⛨', action: () => selo().openFor(item.index) });
	}
	out.push('-');

	out.push({
		label: 'Guardar na Kafra', icon: '🏦', disabled: !storageOpen || locked,
		hint: !storageOpen ? 'Abra a Kafra primeiro' : locked ? 'Item travado' : 'A pilha inteira (Alt+botão direito faz o mesmo)',
		action: () => Storage.reqAddItem(item.index, item.count || 1),
	});
	if (storageOpen && (item.count || 1) > 1 && !locked) {
		out.push({ label: 'Guardar quantidade…', icon: '🏦', action: () => askCount(item, n => Storage.reqAddItem(item.index, n)) });
	}
	if (cartOpen) {
		out.push({
			label: 'Pôr no carrinho', icon: '🛒', disabled: locked, hint: locked ? 'Item travado' : '',
			action: () => askCount(item, n => Inventory.reqMoveItemToCart(item.index, n)),
		});
	}
	if (shopSell) {
		out.push({
			label: 'Vender na loja', icon: '🪙', disabled: locked, hint: locked ? 'Item travado' : 'Põe o item na lista de venda',
			action: () => loja().receiveInventoryItemStack(item),
		});
	}
	out.push(...ruleEntries(item, 'Inventory'));
	out.push('-');
	out.push({
		label: 'Descartar…', icon: '⤓', danger: true, disabled: locked,
		hint: locked ? 'Item travado não vai para o chão' : 'Solta o item no chão',
		action: () => askCount(item, n => MapControl.onRequestDropItem(item.index, n)),
	});
	return out;
}

// ---------------------------------------------------------------------------
// Kafra
// ---------------------------------------------------------------------------
function storageEntries(item) {
	const cartOpen = visible(CartItems);
	const out = [{ title: plainName(item) }];
	out.push({ label: 'Retirar', icon: '⬇', hint: 'A pilha inteira para a mochila (Alt+botão direito faz o mesmo)', action: () => Storage.reqRemoveItem(item.index, item.count || 1) });
	if ((item.count || 1) > 1) {
		out.push({ label: 'Retirar quantidade…', icon: '⬇', action: () => askCount(item, n => Storage.reqRemoveItem(item.index, n)) });
	}
	if (cartOpen) {
		out.push({ label: 'Pôr no carrinho', icon: '🛒', action: () => askCount(item, n => Storage.reqMoveItemToCart(item.index, n)) });
	}
	const pages = Storage.stPages?.();
	if (pages && pages.list.length > 1) {
		out.push({
			label: 'Mover para a página', icon: '📑',
			hint: 'Retira para a mochila, troca de página, guarda e volta',
			submenu: pages.list.map(p => ({
				label: `${p.id} · ${p.name}`, icon: p.id === pages.cur ? '•' : '',
				disabled: p.id === pages.cur, hint: p.id === pages.cur ? 'Página atual' : '',
				action: () => Storage.stMoveToPage(item, p.id),
			})),
		});
	}
	out.push({ label: 'Ver detalhe', icon: '🔍', hint: 'Atalho: Shift+botão direito', action: () => showInfo(item) });
	out.push('-');
	out.push(...ruleEntries(item, 'Storage'));
	return out;
}

// ---------------------------------------------------------------------------
// Equipamento (peça vestida)
// ---------------------------------------------------------------------------
function equipmentEntries(item) {
	const out = [{ title: plainName(item) }];
	out.push({ label: 'Desequipar', icon: '⚔', action: () => Equipment.onUnEquip(item.index) });
	out.push({ label: 'Ver detalhe', icon: '🔍', hint: 'Atalho: Shift+botão direito', action: () => showInfo(item) });
	out.push('-');
	out.push(...markEntries(item, false));
	if (selo()?.sealState?.(item) === 'open') {
		out.push({ label: 'Selar como indestrutível', icon: '⛨', disabled: true, hint: 'Desequipe a peça para selar' });
	}
	return out;
}

// ---------------------------------------------------------------------------
// Carrinho
// ---------------------------------------------------------------------------
function cartEntries(item) {
	const storageOpen = visible(Storage);
	const out = [{ title: plainName(item) }];
	out.push({ label: 'Retirar para a mochila', icon: '⬇', action: () => askCount(item, n => CartItems.reqRemoveItem(item.index, n)) });
	out.push({
		label: 'Guardar na Kafra', icon: '🏦', disabled: !storageOpen, hint: storageOpen ? '' : 'Abra a Kafra primeiro',
		action: () => askCount(item, n => Storage.reqAddItemFromCart(item.index, n)),
	});
	out.push({ label: 'Ver detalhe', icon: '🔍', hint: 'Atalho: Shift+botão direito', action: () => showInfo(item) });
	return out;
}

const BUILDERS = { inventory: inventoryEntries, storage: storageEntries, equipment: equipmentEntries, cart: cartEntries };

/**
 * Abre o menu do item. Não abre (devolve false) com Alt ou Shift — esses
 * continuam no caminho nativo (transferir / detalhe).
 */
export function open(event, item, where) {
	if (!item || !event || event.altKey || event.shiftKey) return false;
	const build = BUILDERS[where];
	if (!build) return false;
	let entries;
	try { entries = build(item); } catch (e) { console.error('[ItemMenu]', e); return false; }
	event.preventDefault?.();
	event.stopImmediatePropagation?.();
	return PopupMenu.open(event.clientX, event.clientY, entries);
}

const ItemMenu = { open, showInfo };
globalThis.__itemMenu = ItemMenu;
export default ItemMenu;
