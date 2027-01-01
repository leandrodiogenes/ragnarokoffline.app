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
 * Entradas de outros módulos (Mercado ▸, Editor de itens): `ItemMenu.registrar(fn, { lugar })`, ver o registro abaixo (#1022).
 *
 * `open(evento, item, lugar, { antes: [entradas] })`: entradas da janela que chamou, logo depois do Ver detalhe (Tudo que eu tenho, épico 97).
 *
 * Vários itens marcados (#1693): o clique direito num deles abre o menu da SELEÇÃO, só com as opções que declararam `varios` no
 * registro (ver "Menu da seleção" abaixo). Fora da seleção, ou com um marcado só, é o menu normal do item clicado.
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
import ItemCompare from 'UI/Components/ItemCompare/ItemCompare.js';
import InputBox from 'UI/Components/InputBox/InputBox.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import { gamePng } from 'UI/Components/ItemEditor/ItemImage.js';

// ItemType
const EQUIPABLE = new Set([4, 5, 8, 10, 12]); // armadura, arma, roupa de pet, munição, shadow
const USABLE = new Set([0, 2, 11, 18]);        // cura, usável, consumo atrasado, cash
const PET_EGG = 7;

const marks = () => globalThis.__itemMarks;
const selo = () => globalThis.__seloWindow;
const guard = () => globalThis.__itemGuard;   // proteções (#290)
const autoSell = () => globalThis.__autoSellWindow;
const autoStore = () => globalThis.__autoStoreWindow;
const loja = () => globalThis.__lojaWindow;
const oficina = () => globalThis.__affixWorkshop;
const reciclagem = () => globalThis.__reciclagemWindow;
const forja = () => globalThis.__forjaWindow;
const cartas = () => globalThis.__cartasWindow;
const recycleBin = () => globalThis.__recycleBin;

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

/** Descartar item com carta, encantamento ou Selo (#1282): só depois do "sim", com o nome do que vai junto. */
async function discardCarded(item) {
	const ids = ['card1', 'card2', 'card3', 'card4'].map(k => Number(item.slot?.[k]) || 0).filter(Boolean);
	const sure = await UiTheme.winConfirm(Inventory.getUI(), {
		title: `Descartar ${plainName(item)}?`,
		text: [`Vai junto: ${ids.map(id => DB.getItemInfo(id)?.identifiedDisplayName || `Item #${id}`).join(', ')}.`,
			'O item vai para os Descartes recuperáveis (🗑 na Mochila), que guardam os 100 últimos.'],
		ok: 'Descartar', danger: true,
	});
	if (!sure) return;
	// a mochila pode ter mudado com o diálogo aberto
	const now = Inventory.getItemByIndex(item.index);
	const same = now && now.ITID === item.ITID && ['card1', 'card2', 'card3', 'card4'].every(k => (now.slot?.[k] || 0) === (item.slot?.[k] || 0));
	if (!same) { UiTheme.winToast(Inventory.getUI(), 'O item mudou de lugar na mochila. Nada foi descartado.', 'bad'); return; }
	recycleBin().discard(now, 1, true);
}

/**
 * Detalhe nativo (ItemInfo). Com `compare`, abre ao lado o equipamento vestido
 * no mesmo slot (ItemCompare), como o Shift+botão direito da Mochila faz —
 * respeitando a lupa "comparar" da Mochila (Inventory.itemcomp).
 */
export function showInfo(item, compare = false) {
	try { if (ItemCompare.ui) ItemCompare.remove(); } catch (_e) { /* fechado */ }
	ItemInfo.append();
	ItemInfo.uid = item.ITID;
	ItemInfo.setItem(item);
	if (!compare || !Inventory.itemcomp || !item.location) return;
	let worn = null;
	try { worn = Equipment.isInEquipList?.(item.location); } catch (_e) { worn = null; }
	if (!worn || worn === item || (worn.index === item.index && worn.ITID === item.ITID)) return;
	ItemCompare.prepare();
	ItemCompare.append();
	ItemCompare.uid = worn.ITID;
	ItemCompare.setItem(worn);
}

function repaintInventory() {
	try { marks()?.paintAll(Inventory.getRoot(), i => Inventory.getItemByIndex(i)); } catch (_e) { /* fechada */ }
}

/** Primeira opção de todo menu de item. */
function detailEntry(item, compare = true) {
	return {
		label: 'Ver detalhe', icon: '🔍',
		hint: compare ? 'Abre ao lado o equipamento vestido no mesmo slot (atalho: Shift+botão direito)' : 'Atalho: Shift+botão direito',
		action: () => showInfo(item, compare),
	};
}

/**
 * Marca de proteção (#290): a mesma de quem saiu da Kafra, posta ou tirada à mão. Só equipamento da Mochila ou vestido.
 * Com a proteção de marcados ligada no módulo, a Reciclagem automática e o Auto Sell não mexem no item.
 */
function guardEntry(item) {
	const g = guard();
	if (!g?.canMark?.(item)) return null;
	const on = g.isMarked(item);
	// Já protegido por outro motivo (refino, afixo): a marca laranja já está lá e marcar à mão não muda nada.
	const other = on ? [] : (g.reasons?.(item) || []).filter(r => r.code !== 'kafra');
	if (other.length) {
		return { label: `Já protegido (${other[0].text})`, icon: '🛡', disabled: true, hint: `Protegido por: ${other.map(r => r.text).join('; ')}. A marca à mão não muda nada.` };
	}
	return {
		label: on ? 'Tirar a marca de proteção' : 'Marcar como protegido', icon: '🛡',
		hint: 'Marca laranja: a Reciclagem automática e o Auto Sell não mexem no item (ajuste em Proteções)',
		action: () => g.setMark(item, !on).then(
			() => ChatBox.addText(`${plainName(item)}: ${on ? 'marca de proteção tirada' : 'marcado como protegido'}.`, ChatBox.TYPE.BLUE, ChatBox.FILTER.PUBLIC_LOG),
			error => ChatBox.addText(`Proteção: ${error.message}`, ChatBox.TYPE.ERROR, ChatBox.FILTER.PUBLIC_LOG)),
	};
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

/**
 * "Afixos ▸" — as abas da Oficina de Afixos, já com o item escolhido.
 * Só para equipamento que a Oficina aceita; opção que não serve fica
 * esmaecida com o motivo (sem afixo, 5/5, favorito, travado...).
 */
const AFFIX_MODES = [
	{ mode: 'moveone', label: 'Mover um', needs: 'affix', hint: 'Este item é a origem; escolha o destino na Oficina' },
	{ mode: 'moveall', label: 'Mover todos', needs: 'affix', hint: 'Este item é a origem; escolha o destino na Oficina' },
	{ mode: 'remove', label: 'Remover', needs: 'affix' },
	{ mode: 'reroll', label: 'Reroll', needs: 'affix' },
	{ mode: 'extract', label: 'Extrair', needs: 'affix', hint: 'Manda os afixos escolhidos para o banco' },
	{ mode: 'apply', label: 'Aplicar do banco', needs: 'room' },
];
function affixEntry(item, equipped) {
	const ws = oficina();
	const st = ws?.affixState?.(item);
	if (!st) return null;
	if (equipped) return { label: 'Afixos', icon: '◆', disabled: true, hint: 'Desequipe a peça para usar a Oficina de Afixos' };
	const blocked = st.blocked;
	const card = globalThis.__itemGuard?.cardLock?.(item) || '';   // #1282: estas três destroem a peça
	return {
		label: `Afixos (${st.affixes}/${st.max})`, icon: '◆',
		disabled: !!blocked, hint: blocked ? `Oficina de Afixos: item ${blocked}` : 'Abre a Oficina de Afixos com este item',
		submenu: AFFIX_MODES.map(m => {
			const why = m.needs === 'affix' && !st.affixes ? 'Este item não tem afixos'
				: m.needs === 'room' && st.affixes >= st.max ? 'Este item já tem 5 afixos'
				: card && ['moveone', 'moveall', 'extract'].includes(m.mode) ? card : '';
			return {
				label: m.label, disabled: !!why, hint: why || m.hint || '',
				action: () => ws.openFor(m.mode, item.index),
			};
		}),
	};
}

/** "Forja ▸": refino, grade, encantamento e cartas, já com a peça escolhida. Vale também para peça vestida. */
function forgeEntry(item) {
	if (![4, 5, 12].includes(Number(item.type)) || !forja()?.openFor) return null;
	const known = !!item.IsIdentified, shadow = Number(item.type) === 12, open = tab => () => forja().openFor(item, tab);
	return {
		label: 'Forja', icon: '⚒', disabled: !known, hint: known ? 'Melhorar esta peça' : 'Identifique o item primeiro',
		submenu: [
			{ label: 'Refino', hint: 'Nunca quebra nem reduz', action: open('refine') },
			{ label: 'Grade', disabled: shadow, hint: shadow ? 'Shadow não tem grade' : 'De D a A; subir volta o refino para +0', action: open('grade') },
			{ label: 'Encantamento', hint: 'Universal ou o oficial do item', action: open('enchant') },
			{ label: 'Cartas', disabled: shadow || !cartas()?.openFor, hint: shadow ? 'Shadow não usa cartas' : 'Inserir, remover ou transferir na Oficina de Cartas', action: () => cartas().openFor(item) },
		],
	};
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
/** Usar, Equipar ou Chocar: o que o duplo clique faz. */
function useEntry(item) {
	const type = Number(item.type);
	if (EQUIPABLE.has(type)) return { label: 'Equipar', icon: '⚔', disabled: !item.IsIdentified, hint: item.IsIdentified ? '' : 'Identifique o item primeiro', action: () => Inventory.useItem(item) };
	if (USABLE.has(type) || type === PET_EGG) return { label: type === PET_EGG ? 'Chocar' : 'Usar', icon: '✋', action: () => Inventory.useItem(item) };
	return { label: 'Usar', icon: '✋', disabled: true, hint: 'Este item não tem uso direto' };
}
function favEntry(item) {
	const fav = !!item.PlaceETCTab;
	return {
		label: fav ? 'Desfavoritar' : 'Favoritar', icon: '★',
		action: () => {
			const pkt = new PACKET.CZ.INVENTORY_TAB();
			pkt.item_index = item.index;
			pkt.favorite = fav ? 1 : 0; // 0 = vai para a aba Favoritos (igual ao arrastar para a aba)
			Network.sendPacket(pkt);
		},
	};
}
function keepInStorage(item) {
	const locked = marks()?.isLocked?.(item), storageOpen = visible(Storage);
	return [{
		label: 'Guardar na Kafra', icon: '🏦', disabled: !storageOpen || locked,
		hint: !storageOpen ? 'Abra a Kafra primeiro' : locked ? 'Item travado' : 'A pilha inteira (Alt+botão direito faz o mesmo)',
		action: () => Storage.reqAddItem(item.index, item.count || 1),
	}, storageOpen && (item.count || 1) > 1 && !locked && { label: 'Guardar quantidade…', icon: '🏦', action: () => askCount(item, n => Storage.reqAddItem(item.index, n)) }];
}

/**
 * As opções de um item que está na barra de atalhos (#1795), para o submenu do espaço. `item`: o da mochila, o vestido ou, com onde 'falta', só o id.
 * Fica de fora o que tira o item do jogador ou é arrumação da mochila: lixo, afixos, forja, carrinho, loja, reciclar e descartar.
 */
export function barra(item, onde) {
	if (onde === 'falta') return [...extras(item, 'slot', 'meio'), ...extras(item, 'slot', 'fim')];
	const vestido = onde === 'vestido', where = vestido ? 'equipment' : 'inventory';
	return [detailEntry(item, !vestido), vestido ? { label: 'Desequipar', icon: '⚔', action: () => Equipment.onUnEquip(item.index) } : useEntry(item), '-',
		!vestido && favEntry(item), ...markEntries(item, false), ...extras(item, where, 'meio'), '-',
		...(vestido ? [] : [...keepInStorage(item), ruleEntries(item, 'Inventory')[0]]), ...extras(item, where, 'fim')];
}

function inventoryEntries(item) {
	const type = Number(item.type);
	const locked = marks()?.isLocked?.(item);
	const card = globalThis.__itemGuard?.cardLock?.(item) || '';   // #1282: com carta não sai do jogador
	const cartOpen = visible(CartItems);
	const shopSell = loja()?.canReceive?.();
	const out = [{ title: plainName(item) }, detailEntry(item)];

	out.push(useEntry(item), '-');

	const fav = !!item.PlaceETCTab;
	out.push(favEntry(item));
	out.push(...markEntries(item, true));
	out.push(guardEntry(item));
	const seal = selo()?.sealState?.(item);
	if (seal === 'open') {
		out.push({ label: 'Selar como indestrutível…', icon: '⛨', action: () => selo().openFor(item.index) });
	}
	out.push(affixEntry(item, false));
	out.push(forgeEntry(item));
	out.push(...extras(item, 'inventory', 'meio'));   // #1022: Mercado ▸
	out.push('-');

	out.push(...keepInStorage(item));
	if (cartOpen) {
		out.push({
			label: 'Pôr no carrinho', icon: '🛒', disabled: locked, hint: locked ? 'Item travado' : '',
			action: () => askCount(item, n => Inventory.reqMoveItemToCart(item.index, n)),
		});
	}
	if (shopSell) {
		out.push({
			label: 'Vender na loja', icon: '🪙', disabled: locked || !!card, hint: locked ? 'Item travado' : card ? card : 'Põe o item na lista de venda',
			action: () => loja().receiveInventoryItemStack(item),
		});
	}
	out.push(globalThis.__kafraOrganizar?.menuEntry?.(item));   // #245
	out.push(...ruleEntries(item, 'Inventory'));
	if (globalThis.__lootFiltro) out.push({ label: 'Filtro de Loot', icon: '⛔', submenu: globalThis.__lootFiltro.menu(item.ITID, undefined, type === 6, { mods: false }) });   // épico 48 (#884)
	out.push('-');
	if ([4, 5, 6, 12].includes(type) && reciclagem()?.openFor) {
		out.push({
			label: 'Reciclar…', icon: '♻', disabled: locked || fav,
			hint: locked ? 'Item travado' : fav ? 'Tire dos Favoritos antes de reciclar' : 'Pergunta se quer reciclar agora ou criar uma regra',
			action: () => reciclagem().openFor(item),
		});
	}
	out.push({
		label: 'Descartar…', icon: '⤓', danger: true, disabled: locked || fav || !recycleBin()?.discard,
		hint: locked ? 'Item travado' : fav ? 'Tire dos Favoritos antes de descartar' : card ? 'Tem carta: pede confirmação. Vai para os Descartes recuperáveis' : 'Guarda nos Descartes recuperáveis',
		action: () => (card ? discardCarded(item) : askCount(item, n => recycleBin().discard(item, n))),
	});
	return out;
}

// ---------------------------------------------------------------------------
// Kafra
// ---------------------------------------------------------------------------
function storageEntries(item) {
	const cartOpen = visible(CartItems);
	const out = [{ title: plainName(item) }, detailEntry(item)];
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
	out.push(...extras(item, 'storage', 'meio'));   // #1022: Mercado ▸
	out.push('-');
	out.push(globalThis.__kafraOrganizar?.menuEntry?.(item));   // #245
	out.push(...ruleEntries(item, 'Storage'));
	return out;
}

// ---------------------------------------------------------------------------
// Equipamento (peça vestida)
// ---------------------------------------------------------------------------
function equipmentEntries(item) {
	const out = [{ title: plainName(item) }, detailEntry(item, false)];
	out.push({ label: 'Desequipar', icon: '⚔', action: () => Equipment.onUnEquip(item.index) });
	out.push('-');
	out.push(...markEntries(item, false));
	out.push(guardEntry(item));
	if (selo()?.sealState?.(item) === 'open') {
		out.push({ label: 'Selar como indestrutível', icon: '⛨', disabled: true, hint: 'Desequipe a peça para selar' });
	}
	out.push(affixEntry(item, true));
	out.push(forgeEntry(item));
	out.push(...extras(item, 'equipment', 'meio'));   // #1022: Mercado ▸
	return out;
}

// ---------------------------------------------------------------------------
// Carrinho
// ---------------------------------------------------------------------------
function cartEntries(item) {
	const storageOpen = visible(Storage);
	const out = [{ title: plainName(item) }, detailEntry(item)];
	out.push({ label: 'Retirar para a mochila', icon: '⬇', action: () => askCount(item, n => CartItems.reqRemoveItem(item.index, n)) });
	out.push({
		label: 'Guardar na Kafra', icon: '🏦', disabled: !storageOpen, hint: storageOpen ? '' : 'Abra a Kafra primeiro',
		action: () => askCount(item, n => Storage.reqAddItemFromCart(item.index, n)),
	});
	out.push(...extras(item, 'cart', 'meio'));   // #1022: Mercado ▸
	return out;
}

// ---------------------------------------------------------------------------
// Registro único de entradas extras (#1022): módulos que põem opções no clique direito de QUALQUER item
// (Mochila, Kafra, Equipamento, Carrinho, toda janela com ItemSlot, Álbum) se registram aqui uma vez:
//
//   ItemMenu.registrar((item, where) => [entradas do PopupMenu], { lugar: 'meio' | 'fim', ordem: 50, varios });
//
//   varios (sel, where) => [entradas]: a opção para VÁRIOS itens marcados (#1693). Sem ela, a opção não aparece no menu da
//          seleção. Só para a seleção: `registrar(null, { varios })`.
//   where  'inventory' | 'storage' | 'equipment' | 'cart' | 'slot' (janela nossa) | 'slot-inerte' (ItemSlot sem
//          clique direito próprio: info false e sem menu) | 'album' ...; devolva [] onde a opção não cabe.
//   lugar  'meio': junto das ações do item (antes da Kafra/regras); 'fim': no fim do menu (Editor de itens).
// Hoje: Mercado ▸ (MercadoRapido, meio), Copiar ▸ (aqui, fim) e Editor de itens (GM, fim). O registro é global (`__itemMenuExtras`) para
// quem não importa este arquivo (ItemSlot) ler a mesma lista.
// ---------------------------------------------------------------------------
const REGISTRO = (globalThis.__itemMenuExtras ??= []);
export function registrar(fn, { lugar = 'fim', ordem = 50, varios = null } = {}) {
	REGISTRO.push({ fn, lugar, ordem, varios });
}
function doRegistro(campo, alvo, where, lugar) {
	const out = [];
	for (const r of [...REGISTRO].sort((a, b) => a.ordem - b.ordem)) {
		if (!r[campo] || (lugar && r.lugar !== lugar)) continue;
		try { out.push(...(r[campo](alvo, where) || [])); } catch (e) { console.error('[ItemMenu] extra', e); }
	}
	return out;
}
/** As entradas extras de um item, de um lugar ('meio' / 'fim') ou de todos. */
export const extras = (item, where, lugar) => doRegistro('fn', item, where, lugar);

// ---------------------------------------------------------------------------
// Menu da seleção (#1693): o clique direito num item que está entre os marcados.
//
//   ItemMenu.openMany(event, sel, where, { antes })
//     sel  { items: [itens marcados], host: janela do aviso, fora: marcados que não estão na tela,
//            vivos: () => os que ainda valem na hora do clique, depois: () => redesenha as marcas }
//          chega às opções (`varios`) com mais: n (quantos), ids (sem repetir), quantos ("12 itens (8 tipos)").
//
// Janela com o menu nativo (Mochila, Kafra) só diz qual é a seleção dela; o `open` descobre sozinho:
//   (globalThis.__itemMenuSelecao ??= {}).inventory = (item, event) => sel | null;    // null = não é clique na seleção
//
// Regras: só entra opção que vale para todos e que dá para desfazer ou refazer. Nada que tire o item do jogador
// (descartar, reciclar, vender) sem confirmação própria. O resultado vai por `sel.host` (UiTheme.winToast).
// ---------------------------------------------------------------------------
const SELECAO = (globalThis.__itemMenuSelecao ??= {});
const muitos = (n, one, many) => `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`;
export function openMany(event, sel, where, { antes = null } = {}) {
	if (!event || event.altKey || event.shiftKey || !(sel?.items?.length > 1)) return false;
	const ids = [...new Set(sel.items.map(i => Number(i.ITID)))], n = sel.items.length;
	const s = { fora: 0, vivos: () => sel.items, depois: null, ...sel, n, ids, quantos: muitos(n, 'item', 'itens') + (ids.length < n ? ` (${muitos(ids.length, 'tipo', 'tipos')})` : '') };
	const entries = [
		{ title: muitos(n, 'marcado', 'marcados') + (s.fora ? ` · ${s.fora.toLocaleString('pt-BR')} fora da tela` : '') },
		...(antes || []), '-', ...doRegistro('varios', s, where, 'meio'), '-', ...doRegistro('varios', s, where, 'fim'),
	];
	event.preventDefault?.();
	event.stopImmediatePropagation?.();
	return PopupMenu.open(event.clientX, event.clientY, entries);
}

/** Travar / lixo em todos (Mochila): item já com marca não entra na seleção, então aqui só se põe; quem tira é o Desfazer. */
function markMany(sel, where) {
	if (where !== 'inventory' || !marks()?.setMany) return [];
	const put = (kind, um, varios) => () => {
		const done = marks().setMany(sel.vivos(), kind, true), left = sel.n - done.length;
		repaintInventory();
		sel.depois?.();
		UiTheme.winToast(sel.host, done.length ? `${muitos(done.length, 'item', 'itens')} ${done.length === 1 ? um : varios}.${left ? ` ${left} já não ${left === 1 ? 'estava' : 'estavam'} aqui.` : ''}` : 'Esses itens já não estão na Mochila.',
			done.length ? 'ok' : 'warn', 0, done.length ? { label: 'Desfazer', run: () => { marks().setMany(done, kind, false); repaintInventory(); sel.depois?.(); } } : null);
	};
	return [
		{ label: 'Travar todos', icon: '🔒', hint: 'Item travado não vai para o chão, loja, Mercado nem Auto Sell. Sai da seleção', action: put('lock', 'travado', 'travados') },
		{ label: 'Marcar todos como lixo', icon: '🗑', hint: 'Entram no "Marcar lixo" da loja. Saem da seleção', action: put('trash', 'marcado como lixo', 'marcados como lixo') },
	];
}
registrar(null, { lugar: 'meio', ordem: 10, varios: markMany });
/** Regras e reciclagem para todos os marcados (#1789). Nada acontece no clique: cada uma abre a janela dela, com a pergunta ou o editor. */
function rulesMany(sel, where) {
	if (where !== 'inventory' && where !== 'storage') return [];
	const bag = where === 'inventory', from = bag ? 'Inventory' : 'Storage', gear = sel.items.filter(i => [4, 5, 6, 12].includes(Number(i.type))).length;
	const com = fn => () => { const v = sel.vivos(); if (v.length) fn(v); else UiTheme.winToast(sel.host, 'Esses itens já não estão aqui.', 'warn'); };
	const no = gear ? '' : 'Nenhum dos marcados é equipamento ou carta';
	return [
		{ label: 'Regra de Auto Store…', icon: '📦', disabled: !autoStore()?.editMany, hint: 'A mesma regra para todos', action: com(v => autoStore().editMany(v, from)) },
		{ label: 'Regra de Auto Sell…', icon: '💰', disabled: !autoSell()?.editMany, hint: 'A mesma regra para todos', action: com(v => autoSell().editMany(v)) },
		bag && { label: 'Regra de Reciclagem…', icon: '♻', disabled: !!no || !reciclagem()?.openMany, hint: no || 'A mesma regra para todos os equipamentos e cartas', action: com(v => reciclagem().openMany(v, true)) },
		bag && { label: 'Reciclar…', icon: '♻', disabled: !!no || !reciclagem()?.openMany, hint: no || 'Mostra o total e os avisos antes de reciclar', action: com(v => reciclagem().openMany(v)) },
	].filter(Boolean);
}
registrar(null, { lugar: 'meio', ordem: 60, varios: rulesMany });
registrar(null, { lugar: 'fim', ordem: 95, varios: (sel, where) => (where !== 'inventory' || !recycleBin()?.discardMany ? [] : ['-', { label: 'Descartar…', icon: '⤓', danger: true,
	hint: 'Pede confirmação e guarda nos Descartes recuperáveis', action: () => recycleBin().discardMany(sel.vivos()) }]) });
// Editor de itens no jogo (#933): só GM 99; o editor devolve [] para os outros
const editorEntries = item => globalThis.__itemEditor?.menuEntries?.(item) || [];
registrar(editorEntries, { lugar: 'fim', ordem: 90 });

const copy = (text, say = text) => () => UiTheme.copyText(text).then(ok => NotifyCenter.aviso(ok
	? { icon: '📋', title: 'Copiado', text: say }
	: { icon: '⚠', title: 'Não deu para copiar', text: say }));
/** Copia uma imagem do item (#1859). `folder`: 'item' (ícone), 'collection' (arte) ou 'cardbmp' (arte da carta). */
const copyPic = (what, folder, res, name) => () => {
	const pic = gamePng(`${DB.INTERFACE_PATH}${folder}/${res}.bmp`).catch(() => null);
	UiTheme.copyImage(pic.then(p => p?.blob || Promise.reject(new Error('sem imagem')))).then(async ok => {
		const p = await pic;
		NotifyCenter.aviso(ok && p ? { icon: '📋', title: `${what} na área de transferência`, text: `${name} · ${p.w}×${p.h}` }
			: { icon: '⚠', title: 'Não deu para copiar', text: p ? `${what} de ${name}` : `${name}: não achei a imagem no client` });
	});
};
/** Vários marcados (#1693): um ID ou nome por tipo de item; os nomes, um por linha. */
function copyMany(sel) {
	const names = sel.ids.map(id => String(DB.getItemInfo(id)?.identifiedDisplayName || '').trim()).filter(Boolean);
	return ['-', {
		label: 'Copiar', icon: '📋', submenu: [
			{ label: 'Copiar os IDs', action: copy(sel.ids.join(', '), muitos(sel.ids.length, 'ID', 'IDs')) },
			{ label: 'Copiar os nomes', disabled: !names.length, action: copy(names.join('\n'), muitos(names.length, 'nome', 'nomes')) },
		],
	}];
}
/**
 * "Copiar ▸ Copiar ID / Copiar Nome" em todo menu de item (#1159). O nome é o que o jogador vê, sem refino, cartas nem slots.
 * Ícone e Arte também, e Arte da carta quando for carta (#1859): as do que o jogador vê (item não identificado copia as dele).
 * No 'slot-inerte' só entra se já houver menu ali (GM): sozinho ele tomaria o lugar do clique direito da janela.
 */
function copyEntries(item, where) {
	const id = Number(item?.ITID ?? item) || 0;
	if (!id || (where === 'slot-inerte' && !editorEntries(item).length)) return [];
	const info = DB.getItemInfo(id) || {};
	const unknown = typeof item === 'object' && item.IsIdentified !== undefined && !item.IsIdentified;
	const name = String((unknown && info.unidentifiedDisplayName) || info.identifiedDisplayName || '').trim();
	const res = (unknown && info.unidentifiedResourceName) || info.identifiedResourceName || '', illust = info.illustResourcesName, shown = name || `Item #${id}`;
	const pic = (what, folder, file) => ({ label: `Copiar ${what}`, disabled: !file, hint: file ? 'PNG, no tamanho original' : 'Este item não tem essa imagem', action: copyPic(what, folder, file, shown) });
	return ['-', {
		label: 'Copiar', icon: '📋', submenu: [
			{ label: 'Copiar ID', note: String(id), action: copy(String(id)) },
			{ label: 'Copiar Nome', disabled: !name, hint: name || 'Este item não tem nome', action: copy(name) },
			'-',
			pic('Ícone', 'item', res),
			pic('Arte', 'collection', res),
			(illust || Number(item?.type) === 6) && pic('Arte da carta', 'cardbmp', illust),
		],
	}];
}
registrar(copyEntries, { lugar: 'fim', ordem: 80, varios: copyMany });

const BUILDERS = { inventory: inventoryEntries, storage: storageEntries, equipment: equipmentEntries, cart: cartEntries };

/**
 * Abre o menu do item. Não abre (devolve false) com Alt ou Shift — esses
 * continuam no caminho nativo (transferir / detalhe).
 */
export function open(event, item, where, { antes = null } = {}) {
	if (!item || !event || event.altKey || event.shiftKey) return false;
	const build = BUILDERS[where];
	if (!build) return false;
	const sel = SELECAO[where]?.(item, event);   // #1693: clicou num dos marcados
	if (sel) return openMany(event, sel, where, { antes: sel.antes });
	let entries;
	try { entries = build(item); } catch (e) { console.error('[ItemMenu]', e); return false; }
	if (antes?.length) entries.splice(2, 0, ...antes, '-');   // depois do título e do Ver detalhe
	entries.push(...extras(item, where, 'fim'));   // #1022: registro único (Editor de itens, GM)
	event.preventDefault?.();
	event.stopImmediatePropagation?.();
	return PopupMenu.open(event.clientX, event.clientY, entries);
}

const ItemMenu = { open, openMany, showInfo, registrar, extras, askCount, barra };
globalThis.__itemMenu = ItemMenu;
export default ItemMenu;
