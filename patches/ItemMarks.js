/**
 * UI/Components/ItemMarks/ItemMarks.js — marcas de item: TRAVA e LIXO.
 *
 * Na mochila (InventoryCommon, patch em scripts/mochila/loja.py):
 *   Alt+clique esquerdo        = trava/destrava (o item some da venda, do chão,
 *                                do Mercado e do auto-sell)
 *   Alt+Shift+clique esquerdo  = lixo/tira do lixo (entra no "Marcar lixo" da loja)
 * Trava e lixo se excluem (marcar um tira o outro).
 *
 * Guardado no servidor, por personagem (#279: ClientData, espaço `marks`, chaves `l:<assinatura>` e
 * `t:<assinatura>`), com cópia local em Preferences `ItemMarks_<GID>`:
 *   { lock: { <assinatura>: n }, trash: { <assinatura>: n } }
 * O client não recebe o id único do item (o servidor tem `unique_id`, mas nem
 * o pacote nem o getinventorylist deste rAthena o expõem), então a marca usa a
 * ASSINATURA da cópia (ver signature()):
 * - Item de pilha: n = -1 (ALL) — todas as cópias daquele ID.
 * - Equipamento: n = QUANTAS cópias daquela versão estão marcadas. Cópias com a
 *   mesma assinatura são intercambiáveis (valem o mesmo, e o servidor também
 *   não as distingue), então "marcar 2 de 3 iguais" = "2 cópias desta versão".
 *   Na sessão, as cópias clicadas ficam fixadas pelo índice da mochila (que não
 *   muda ao equipar/desequipar). Depois de relogar, o selo vai para as
 *   primeiras N cópias daquela versão. Quando uma cópia marcada sai da mochila
 *   (vendida, solta, guardada, usada na Oficina) a contagem diminui sozinha;
 *   equipar não conta como sair.
 *
 * Exposto em `globalThis.__itemMarks` (o InventoryCommon usa o atalho global
 * para não criar import circular). Doc: ro-source/LOJA-NPC-PROJECT.md §0b/§7.
 */
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import DB from 'DB/DBManager.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import ClientData from 'Plugins/Ragnarok/ClientData.mjs';

const ALL = -1;
const KINDS = ['lock', 'trash'];
let prefs = null;
let prefsGid = -1;
let picked = null;   // sessão: { lock: Map(sig -> Set(índice)), trash: ... }
const listeners = new Set();

function toObject(v) {
	// formato antigo (lista de assinaturas) -> todas as cópias
	if (Array.isArray(v)) return Object.fromEntries(v.map(sig => [sig, ALL]));
	return v && typeof v === 'object' ? v : {};
}

function store() {
	const gid = Session.GID || 0;
	if (!prefs || prefsGid !== gid) {
		prefs = Preferences.get(`ItemMarks_${gid}`, { lock: {}, trash: {} }, 1.0);
		prefs.lock = toObject(prefs.lock);
		prefs.trash = toObject(prefs.trash);
		prefsGid = gid;
		picked = { lock: new Map(), trash: new Map() };
	}
	hookInventory();
	return prefs;
}

function save() {
	store().save?.();
	ClientData.touch('marks');
	listeners.forEach(fn => { try { fn(); } catch (e) { console.error('[ItemMarks]', e); } });
}

// #279: as marcas no banco, para valerem em qualquer navegador.
ClientData.bind('marks', {
	owner: () => Number(Session.GID) || 0,
	read() {
		const p = store(), out = {};
		for (const [kind, letter] of [['lock', 'l'], ['trash', 't']])
			for (const sig of Object.keys(p[kind])) out[`${letter}:${ClientData.pack(sig).replace(/%3A/g, ':').replace(/%2F/g, '/')}`] = String(p[kind][sig]);
		return out;
	},
	apply(data) {
		const p = store();
		p.lock = {}; p.trash = {};
		for (const key of Object.keys(data)) {
			const n = parseInt(data[key], 10), kind = key[0] === 'l' ? 'lock' : 'trash';
			if (n === ALL || n > 0) p[kind][ClientData.unpack(key.slice(2))] = n;
		}
		picked = { lock: new Map(), trash: new Map() };
		save();
		try { const root = Inventory.getUI?.()?.getRoot?.(); if (root) paintAll(root, i => Inventory.getItemByIndex(i)); } catch (e) { /* mochila ainda não montada */ }
	},
});
/** As travas deste personagem já vieram do servidor? (o Auto Sell espera) */
export const ready = () => ClientData.ready('marks');

// Tipos com instância própria (refino, cartas/encantos, runas, quebra...):
// armadura 4, arma 5, armadura de pet 8, shadow 12.
const GEAR = new Set([4, 5, 8, 12]);
const isGearSig = sig => sig.startsWith('e:');

/**
 * A assinatura de uma cópia, com tudo o que o client recebe dela.
 * - Item de pilha (poção, Etc, carta...): só o ITID.
 * - Equipamento: `e:ITID:refino:cartas:runas:extras`. Cartas cobrem também os
 *   encantos (ficam nas vagas card2..4) e o nome de forjado (card1 0x00FF);
 *   runas = os 5 Options (afixos da Oficina, com valor e parâmetro); extras =
 *   identificado, quebrado, elemento, grau de encantamento e vínculo.
 *   É mais do que a "impressão digital" da Oficina de Afixos (id + runas).
 */
export function signature(item) {
	if (!item?.ITID) return '';
	const s = item.slot || {};
	const cards = [s.card1, s.card2, s.card3, s.card4].map(c => Number(c) || 0);
	const opts = (item.Options || [])
		.filter(o => o && o.index > 0)
		.map(o => `${o.index}.${o.value}.${o.param || 0}`);
	const gear = GEAR.has(Number(item.type));
	const plain = !item.RefiningLevel && cards.every(c => !c) && !opts.length;
	if (plain && !gear) return String(item.ITID);
	const extra = [
		item.IsIdentified ? 1 : 0, item.IsDamaged ? 1 : 0, item.attribute || 0,
		item.enchantgrade || 0, item.bindOnEquipType || 0
	].join('.');
	return `e:${item.ITID}:${item.RefiningLevel || 0}:${cards.join('.')}:${opts.join('/')}:${extra}`;
}

// ---------------------------------------------------------------------------
// Quais cópias da mochila levam a marca
// ---------------------------------------------------------------------------
function equippedIndexes() {
	try { return new Set(Inventory.equippedItems || []); } catch (e) { return new Set(); }
}

/** Índices (ordem crescente) das cópias desta versão na mochila, fora as vestidas. */
function copiesOf(sig) {
	let list = [];
	try { list = Inventory.list || []; } catch (e) { list = []; }
	return list
		.filter(it => it && !it.WearState && signature(it) === sig)
		.map(it => it.index)
		.sort((a, b) => a - b);
}

function pickSet(kind, sig) {
	let set = picked[kind].get(sig);
	if (!set) picked[kind].set(sig, (set = new Set()));
	return set;
}

/**
 * Cópias marcadas com `kind`: primeiro as clicadas nesta sessão (fixas pelo
 * índice), depois as de menor índice até completar n. Cópia clicada que está
 * vestida ocupa a vaga dela sem aparecer. No lixo, as travadas ficam de fora.
 */
function assigned(kind, sig) {
	const p = store();
	const n = p[kind][sig];
	const out = new Set();
	if (n === undefined) return out;
	const present = copiesOf(sig);
	const blocked = kind === 'trash' ? assigned('lock', sig) : new Set();
	const free = present.filter(i => !blocked.has(i));
	if (n === ALL) { free.forEach(i => out.add(i)); return out; }
	const pick = picked[kind].get(sig) || new Set();
	const worn = equippedIndexes();
	let room = n - [...pick].filter(i => worn.has(i)).length;
	for (const i of free) if (room > 0 && pick.has(i)) { out.add(i); room--; }
	for (const i of free) if (room > 0 && !out.has(i)) { out.add(i); room--; }
	return out;
}

/** Fixa as cópias marcadas agora (antes de mudar algo, para nada "pular"). */
function materialize(kind, sig) {
	const p = store();
	if (p[kind][sig] === undefined) return pickSet(kind, sig);
	const now = assigned(kind, sig);          // calcula ANTES de mexer nas fixadas
	const set = pickSet(kind, sig);
	const worn = equippedIndexes();
	for (const i of [...set]) if (!worn.has(i)) set.delete(i);
	now.forEach(i => set.add(i));
	return set;
}

function setCount(kind, sig, set) {
	const p = store();
	if (set.size) p[kind][sig] = set.size;
	else { delete p[kind][sig]; picked[kind].delete(sig); }
}

/** A cópia está na mochila (é ela mesma naquele índice)? */
function inInventory(item, sig) {
	if (!Number.isInteger(item?.index)) return false;
	let inv = null;
	try { inv = Inventory.getItemByIndex(item.index); } catch (e) { inv = null; }
	return !!inv && signature(inv) === sig;
}

/** 'lock' | 'trash' | null */
export function get(item) {
	const sig = signature(item);
	if (!sig) return null;
	const p = store();
	const inv = isGearSig(sig) && inInventory(item, sig);
	for (const kind of KINDS) {
		const n = p[kind][sig];
		if (n === undefined) continue;
		if (n === ALL && !inv) return kind;      // pilha, ou fora da mochila (Armazém)
		if (inv && assigned(kind, sig).has(item.index)) return kind;
	}
	return null;
}

export const isLocked = item => get(item) === 'lock';
export const isTrash = item => get(item) === 'trash';
/**
 * Trava que acompanha o item quando uma oficina muda a versão dele (refino, cartas, grade).
 * Chame antes, com o item da mochila ou vestido; devolve null se esta cópia não está travada. Depois da
 * mudança, chame a função devolvida com o item novo (mesmo índice): a trava sai da versão antiga e vai para a nova.
 */
export function followLock(item) {
	const old = signature(item), n = store().lock[old], index = item?.index;
	if (!old || n === undefined) return null;
	const inBag = inInventory(item, old);
	// Vestida: foi clicada nesta sessão, ou há mais travas do que cópias na mochila.
	if (n !== ALL && !(inBag ? assigned('lock', old).has(index) : pickSet('lock', old).has(index) || copiesOf(old).length < n)) return null;
	const gid = prefsGid;
	return now => {
		const sig = signature(now), p = store();
		if (!sig || sig === old || gid !== prefsGid) return;
		if (n !== ALL) {
			// Valores absolutos: o gancho do removeItem pode já ter descontado a versão antiga.
			if (n > 1) p.lock[old] = n - 1; else delete p.lock[old];
			picked.lock.get(old)?.delete(index);
		}
		if (p.lock[sig] !== ALL) p.lock[sig] = n === ALL ? ALL : (p.lock[sig] || 0) + 1;
		pickSet('lock', sig).add(index);
		save();
	};
}

/**
 * Se o item está travado, avisa no chat que `action` foi bloqueado e devolve
 * true (quem chamou desiste). Usado no soltar no chão (MapControl/MapEngine).
 */
export function refuse(item, action) {
	const card = globalThis.__itemGuard?.cardLock?.(item);   // #1282: carta equipada não vai para o chão
	if (card) { ChatBox.addText(`${name(item)} não pode ${action}. ${card}`, ChatBox.TYPE.ERROR, ChatBox.FILTER.PUBLIC_LOG); return true; }
	if (!item || !isLocked(item)) return false;
	ChatBox.addText(`${name(item)} está travado e não pode ${action}. Alt+clique nele na mochila destrava.`,
		ChatBox.TYPE.ERROR, ChatBox.FILTER.PUBLIC_LOG);
	return true;
}

/**
 * IDs com cópia COMUM travada (sem refino, carta nem runa). É o que o
 * auto-sell do servidor precisa: ele só vende cópias comuns e as escolhe pelo
 * ID, então qualquer cópia comum travada protege o ID inteiro (do lado seguro).
 */
export function lockedIds() {
	const ids = new Set();
	for (const sig of Object.keys(store().lock)) {
		if (/^\d+$/.test(sig)) { ids.add(Number(sig)); continue; }
		const [kind, id, refine, cards, opts] = sig.split(':');
		if (kind === 'e' && refine === '0' && cards === '0.0.0.0' && !opts) ids.add(Number(id));
	}
	return [...ids].filter(n => n > 0).sort((a, b) => a - b);
}

/**
 * O que o auto-sell do servidor precisa respeitar, cópia por cópia:
 * - ids:   itens de pilha travados (todas as cópias daquele ID);
 * - slots: índices da mochila (do CLIENT; o servidor desconta 2) de cada
 *   cópia de equipamento travada agora — as outras cópias iguais continuam
 *   vendáveis. Cópia vestida fica de fora (o auto-sell nunca mexe nela).
 */
export function autoSellLocks() {
	const p = store();
	const ids = [];
	const slots = new Set();
	for (const sig of Object.keys(p.lock)) {
		if (/^\d+$/.test(sig)) { ids.push(Number(sig)); continue; }
		if (isGearSig(sig)) assigned('lock', sig).forEach(i => slots.add(i));
	}
	return { ids: ids.sort((a, b) => a - b), slots: [...slots].sort((a, b) => a - b) };
}

function name(item) {
	try { return DB.getItemName(item) || `Item #${item.ITID}`; } catch (e) { return `Item #${item.ITID}`; }
}

/** Põe ou tira a marca, sem gravar. Equipamento da mochila: só esta cópia; o resto: todas as cópias. Devolve o texto das cópias iguais. */
function put(item, sig, kind, on) {
	const p = store();
	const other = kind === 'lock' ? 'trash' : 'lock';
	if (isGearSig(sig) && inInventory(item, sig)) {
		// equipamento: esta cópia entra/sai da contagem
		const mine = materialize(kind, sig);
		const theirs = materialize(other, sig);
		if (on) { theirs.delete(item.index); mine.add(item.index); }
		else mine.delete(item.index);
		setCount(kind, sig, mine);
		setCount(other, sig, theirs);
		const total = copiesOf(sig).length;
		return total > 1 ? ` (${mine.size} de ${total} cópias iguais)` : '';
	}
	// item de pilha (ou fora da mochila): todas as cópias
	if (on) { p[kind][sig] = ALL; delete p[other][sig]; }
	else delete p[kind][sig];
	return '';
}

/**
 * Vários de uma vez (menu da seleção, #1693): grava uma vez e não escreve no chat. Devolve os que ficaram como pedido e mudaram
 * agora; o que saiu da mochila (ou mudou de lugar) fica de fora.
 */
export function setMany(items, kind, on) {
	const done = [], piles = new Set();
	for (const item of items) {
		const sig = signature(item);
		if (!sig || !inInventory(item, sig)) continue;
		if (piles.has(sig)) { done.push(item); continue; }   // outra pilha do mesmo item: a marca é do item
		if ((get(item) === kind) === !!on) continue;
		put(item, sig, kind, !!on);
		if (!isGearSig(sig)) piles.add(sig);
		done.push(item);
	}
	if (done.length) save();
	return done;
}

function toggle(item, kind) {
	const sig = signature(item);
	if (!sig) return null;
	const cur = isGearSig(sig) && inInventory(item, sig) ? get(item) === kind : store()[kind][sig] !== undefined;
	const now = cur ? null : kind;
	const detail = put(item, sig, kind, !cur);
	save();
	const text = now === 'lock' ? `Travado: ${name(item)}${detail} — não aparece mais para venda nas lojas.`
		: now === 'trash' ? `Lixo: ${name(item)}${detail} — entra no "Marcar lixo" das lojas.`
		: kind === 'lock' ? `Destravado: ${name(item)}${detail}.` : `Tirado do lixo: ${name(item)}${detail}.`;
	ChatBox.addText(text, ChatBox.TYPE.BLUE, ChatBox.FILTER.PUBLIC_LOG);
	return now;
}

export const toggleLock = item => toggle(item, 'lock');
export const toggleTrash = item => toggle(item, 'trash');

/**
 * Cópia de equipamento marcada que SAI da mochila (vendida, solta, guardada,
 * Oficina...) desconta da marca. Equipar também passa pelo removeItem, mas o
 * índice entra no `equippedItems` logo em seguida — esse caso não desconta.
 */
let hookedUI = null;
function hookInventory() {
	let ui = null;
	try { ui = Inventory.getUI?.(); } catch (e) { ui = null; }
	if (!ui || ui === hookedUI || typeof ui.removeItem !== 'function' || ui.__itemMarksHook) return;
	const orig = ui.removeItem;
	ui.removeItem = function (index, count) {
		const before = this.getItemByIndex?.(index);
		let gone = null;
		if (before && count >= (before.count || 1)) {
			const sig = signature(before);
			if (isGearSig(sig)) {
				const kind = get(before);
				if (kind && store()[kind][sig] !== ALL) {
					materialize(kind, sig);
					gone = { kind, sig, index };
				}
			}
		}
		const result = orig.apply(this, arguments);
		if (gone) setTimeout(() => {
			if (equippedIndexes().has(gone.index)) return;   // foi vestido, não saiu
			// a lista foi recarregada (setItems tira e põe de novo): a cópia voltou
			if (sameBack(gone)) return;
			const set = pickSet(gone.kind, gone.sig);
			if (!set.delete(gone.index)) return;
			setCount(gone.kind, gone.sig, set);
			save();
		}, 0);
		return result;
	};
	ui.__itemMarksHook = true;
	hookedUI = ui;
}

function sameBack(gone) {
	let inv = null;
	try { inv = Inventory.getItemByIndex(gone.index); } catch (e) { inv = null; }
	return !!inv && signature(inv) === gone.sig;
}

/** Chamado a cada mudança (trava/lixo). Devolve a função que desliga. */
export function onChange(fn) {
	listeners.add(fn);
	return () => listeners.delete(fn);
}

/**
 * O CSS dos selos entra uma vez no shadow da janela, com o id dela como
 * prefixo (o tema da mochila usa `#InventoryV3 .content .item` com !important).
 */
function ensureStyle(el) {
	const rootNode = el.getRootNode?.();
	if (!rootNode || rootNode === document || rootNode.querySelector?.('style[data-item-marks]')) return;
	const win = el.closest('[id]');
	const style = document.createElement('style');
	style.dataset.itemMarks = '1';
	style.textContent = css(win ? `#${win.id}` : '');
	(rootNode.appendChild ? rootNode : document.head).appendChild(style);
}

/**
 * A mochila desenha cada slot (addItemSub) ANTES de pôr o item na lista
 * (setItems/addItem fazem o push depois). Nessa hora a cópia de equipamento
 * ainda não "está na mochila" e as cópias iguais que vêm depois também não,
 * então o selo sairia errado (sumia ao logar e depois de cada teleporte,
 * quando a lista é refeita). Por isso cada paint agenda um redesenho de todos
 * os slots daquela raiz para logo depois, com a lista já completa.
 */
const pendingRoots = new Set();
let repainting = false;
function repaintSoon(el) {
	const root = el.getRootNode?.();
	if (!root || pendingRoots.has(root)) return;
	pendingRoots.add(root);
	setTimeout(() => {
		pendingRoots.delete(root);
		repainting = true;
		try {
			paintAll(root, i => { try { return Inventory.getItemByIndex(i); } catch (e) { return null; } });
		} finally { repainting = false; }
	}, 0);
}

/** Desenha o selo num slot da mochila (`.item[data-index]`). */
export function paint(el, item) {
	if (!el) return;
	ensureStyle(el);
	if (!repainting) repaintSoon(el);
	const kind = item ? get(item) : null;
	el.classList.toggle('mk-lock', kind === 'lock');
	el.classList.toggle('mk-trash', kind === 'trash');
	let badge = el.querySelector(':scope > .mk');
	if (kind && !badge) {
		badge = document.createElement('i');
		badge.className = 'mk';
		el.append(badge);
	}
	if (badge) badge.title = kind === 'lock' ? 'Travado (Alt+clique destrava)' : kind === 'trash' ? 'Lixo (Alt+Shift+clique tira)' : '';
}

/** Redesenha todos os slots de uma raiz. `getItem(index)` acha o item. */
export function paintAll(root, getItem) {
	root?.querySelectorAll?.('.item[data-index]').forEach(el => paint(el, getItem(Number(el.getAttribute('data-index')))));
}

/**
 * CSS dos selos (a mochila injeta no shadow dela). Cadeado dourado / lixeira
 * vermelha no canto de cima à direita; o lixo fica levemente apagado.
 */
const LOCK_SVG = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12"><rect x="1.5" y="5" width="9" height="6.5" rx="1.3" fill="#e9b949" stroke="#5a3f0c" stroke-width="1"/><path d="M3.6 5V3.6a2.4 2.4 0 0 1 4.8 0V5" fill="none" stroke="#5a3f0c" stroke-width="1.4"/><circle cx="6" cy="8.1" r="1" fill="#5a3f0c"/></svg>');
const TRASH_SVG = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12"><path d="M2.5 3.6h7l-.7 7.4H3.2z" fill="#e0675a" stroke="#5c1610" stroke-width="1"/><path d="M1.6 3.1h8.8M4.6 3V1.6h2.8V3" fill="none" stroke="#5c1610" stroke-width="1.2"/><path d="M5 5v4.4M7 5v4.4" stroke="#5c1610" stroke-width=".9"/></svg>');
function css(pre) {
	const p = pre ? `${pre} ` : '';
	return `
${p}.item.mk-lock, ${p}.item.mk-trash { position: relative; }
${p}.item > i.mk { position: absolute; right: 1px; top: 1px; width: 12px; height: 12px; pointer-events: none; z-index: 2;
	background: center / contain no-repeat; filter: drop-shadow(0 0 1px #000a); }
${p}.item.mk-lock > i.mk { background-image: url("${LOCK_SVG}"); }
${p}.item.mk-trash > i.mk { background-image: url("${TRASH_SVG}"); }
${p}.item.mk-trash .icon { opacity: .6; }
${p}.content .item.mk-lock { border-color: #d6a63c !important; box-shadow: inset 0 0 0 1px #f3d58a !important; }
${p}.content .item.mk-trash { border-color: #d77a6e !important; box-shadow: inset 0 0 0 1px #f2b8ae !important; }
`;
}
export const CSS = css('');
export const ICONS = { lock: LOCK_SVG, trash: TRASH_SVG };

const ItemMarks = { signature, get, isLocked, isTrash, refuse, followLock, lockedIds, autoSellLocks, toggleLock, toggleTrash, setMany, onChange, ready, paint, paintAll, CSS, ICONS };
globalThis.__itemMarks = ItemMarks;
export default ItemMarks;
