/**
 * ItemSlot — o ícone de item PADRÃO das janelas nossas.
 *
 * Um slot já vem com: ícone (identificado/não identificado), quantidade (só em
 * item que empilha), "+N" do refino, bolinhas dos afixos na cor da raridade
 * (AffixRarity), tooltip rico (ItemTooltip) e clique direito = detalhe
 * (ItemInfo) ou um menu próprio (PopupMenu).
 *
 *   import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
 *
 *   // slot completo, com moldura própria (36px, tema escuro; { light: true } = claro)
 *   row.append(ItemSlot.create(item, { count: 12, note: () => 'Preço: 10z' }));
 *
 *   // preencher um elemento que a janela já estiliza (mantém a moldura dela)
 *   ItemSlot.fill(span, item, { tooltip: false });
 *
 *   // só a <img> do ícone
 *   box.append(ItemSlot.img(item));
 *
 *   // nível requerido EFETIVO (ItemMeta, com o afixo 500; sem dado = descrição; 0 = não diz)
 *   ItemSlot.requiredLevel(item)   // ou globalThis.__itemSlot.requiredLevel(item)
 *
 * `item`: id ou objeto como o inventário guarda ({ ITID, IsIdentified, count,
 * RefiningLevel, slot, Options, type }). Opções de fill/create:
 *   count   — número a mostrar; padrão item.count; 0/false esconde. Só aparece se > 1.
 *   tooltip — false desliga; `note` = linha extra do tooltip (string ou função).
 *   info    — false desliga o clique direito = detalhe.
 *   menu    — (item, event) => entradas do PopupMenu; no lugar do detalhe
 *             (Shift+botão direito continua abrindo o detalhe).
 *   badges  — false desliga "+N" e bolinhas.
 * Chamar fill de novo no mesmo elemento atualiza (não duplica tooltip/eventos).
 *
 * Janelas NATIVAS (Mochila, Kafra...) montam o slot do jeito delas e só chamam
 * `globalThis.__itemBadges.decorate(slot, item)` — mesmo visual de selos.
 * Instalado por scripts/mochila/item_slot.py.
 */
import DB from 'DB/DBManager.js';
import Client from 'Core/Client.js';
import ItemInfo from 'UI/Components/ItemInfo/ItemInfo.js';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import { decorate, stackable } from 'UI/Components/ItemBadges/ItemBadges.js';

const CSS = `
.islot {
	position: relative; display: inline-flex; align-items: center; justify-content: center; flex: none;
	width: 36px; height: 36px; box-sizing: border-box; border-radius: min(7px, var(--ui-r-max, 99px));
	background: var(--ui-slot-bg); border: 1px solid var(--ui-slot-line);
}
/* .islot.light: sem efeito desde o tema global (épico 33); a moldura segue --ui-slot-bg/--ui-slot-line */
.islot > img.is-img, .islot > img { width: 24px; height: 24px; image-rendering: pixelated; pointer-events: none; }
b.is-count {
	position: absolute; left: 2px; bottom: 0; z-index: 2; pointer-events: none;
	color: #fff; font: bold 10px/12px Arial, sans-serif;
	text-shadow: -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000,
		0 -1px 0 #000, 0 1px 0 #000, -1px 0 0 #000, 1px 0 0 #000;
}
`;

function ensureStyle(el, tries = 0) {
	if (!el.isConnected) {
		if (tries < 20) requestAnimationFrame(() => ensureStyle(el, tries + 1));
		return;
	}
	const rootNode = el.getRootNode?.();
	if (!(rootNode instanceof ShadowRoot) && rootNode !== document) return;
	if (rootNode.querySelector('style[data-item-slot]')) return;
	const style = document.createElement('style');
	style.dataset.itemSlot = '1';
	style.textContent = CSS;
	if (rootNode === document) document.head.appendChild(style);
	else rootNode.appendChild(style);
}

const asItem = item => (typeof item === 'object' && item ? item : { ITID: Number(item) || 0, IsIdentified: 1 });
const fmt = n => Number(n || 0).toLocaleString('pt-BR');

// cache por arquivo de ícone (o mesmo .bmp serve várias janelas)
const urlCache = new Map();
/** Promise com a URL do ícone (ou '' se não houver). */
export function iconUrl(item) {
	const it = asItem(item);
	const info = DB.getItemInfo(it.ITID);
	if (!info) return Promise.resolve('');
	const unid = it.IsIdentified === 0 || it.IsIdentified === false;
	const res = (unid ? info.unidentifiedResourceName : info.identifiedResourceName) || info.identifiedResourceName;
	if (!res) return Promise.resolve('');
	const path = `${DB.INTERFACE_PATH}item/${res}.bmp`;
	if (!urlCache.has(path)) {
		urlCache.set(path, new Promise(resolve => {
			try { Client.loadFile(path, url => resolve(url || ''), () => resolve('')); } catch (_e) { resolve(''); }
		}));
		// falhou: a próxima janela que desenhar o item tenta de novo
		urlCache.get(path).then(url => { if (!url) urlCache.delete(path); });
	}
	return urlCache.get(path);
}

/** Só a <img> do ícone. */
export function img(item, className = 'is-img') {
	const node = document.createElement('img');
	node.className = className;
	node.alt = '';
	node.draggable = false;
	iconUrl(item).then(url => { if (url) node.src = url; });
	return node;
}

/**
 * Nível de base requerido, lido da descrição do item (o client não tem esse
 * campo). Formatos: "Required Level : 50", "Requires Level: 1" e o bloco
 * "Requirement: / Base Level 65". "Base Level N" só conta DEPOIS de
 * "Requirement" — no texto de efeito ("a cada 10 Base Level") não. 0 = não diz.
 */
const levelCache = new Map();
export function requiredLevel(item) {
	const meta = ItemMeta.requiredLevel(asItem(item));  // #169: nível efetivo da cópia
	if (meta !== null) return meta;
	const id = asItem(item).ITID;
	if (levelCache.has(id)) return levelCache.get(id);
	let lv = 0;
	try {
		const inf = DB.getItemInfo(id);
		let d = inf?.identifiedDescriptionName || inf?.unidentifiedDescriptionName || '';
		if (Array.isArray(d)) d = d.join('\n');
		d = String(d).replace(/\^[0-9a-fA-F]{6}/g, '');
		let m = d.match(/Require[sd]?\s+Level\s*:?\s*(\d+)/i);
		if (!m) {
			const req = d.search(/Requirement/i);
			if (req >= 0) m = d.slice(req).match(/Base\s+Level\s*:?\s*(\d+)/i);
		}
		if (m) lv = parseInt(m[1], 10) || 0;
	} catch (_e) { lv = 0; }
	levelCache.set(id, lv);
	return lv;
}

/** Detalhe nativo (ItemInfo); clicar de novo no mesmo item fecha. */
export function showInfo(item) {
	const it = asItem(item);
	if (!it.ITID || !DB.getItemInfo(it.ITID)) return;
	ItemTooltip.hide();
	if (ItemInfo.uid === it.ITID && ItemInfo.__active) { ItemInfo.remove(); return; }
	ItemInfo.append();
	ItemInfo.uid = it.ITID;
	ItemInfo.setItem(it);
}

/** Preenche `box` (que a janela já estiliza) com o slot do item. */
export function fill(box, item, opts = {}) {
	if (!box) return box;
	const it = asItem(item);
	ensureStyle(box);
	box.__isItem = it;
	box.__isOpts = opts;

	// ícone: reaproveita a <img> se já existe
	let pic = box.querySelector(':scope > img');
	if (!pic) { pic = img(it); box.prepend(pic); }
	else if (pic.dataset.itid !== String(it.ITID) + ':' + it.IsIdentified) {
		pic.removeAttribute('src');
		iconUrl(it).then(url => { if (url && box.__isItem === it) pic.src = url; });
	}
	pic.dataset.itid = String(it.ITID) + ':' + it.IsIdentified;

	// quantidade (só em item que empilha)
	const n = opts.count === undefined ? (it.count || 0) : (Number(opts.count) || 0);
	let cnt = box.querySelector(':scope > b.is-count');
	if (n > 1 && (it.type === undefined || stackable(it))) {
		if (!cnt) { cnt = document.createElement('b'); cnt.className = 'is-count'; box.append(cnt); }
		cnt.textContent = fmt(n);
	} else cnt?.remove();

	if (opts.badges !== false) decorate(box, it);
	else decorate(box, null);

	if (!box.__isWired) {
		box.__isWired = true;
		if (opts.tooltip !== false) {
			ItemTooltip.attach(box, () => box.__isItem, {
				note: () => {
					const note = box.__isOpts?.note;
					return typeof note === 'function' ? note(box.__isItem) : note || '';
				},
			});
		}
		box.addEventListener('contextmenu', event => {
			const o = box.__isOpts || {};
			// #1022: entradas do registro único do ItemMenu (Mercado ▸; Editor de itens para o GM). Shift = detalhe direto.
			// Slot sem clique direito próprio (info false e sem menu) avisa 'slot-inerte': o Mercado não entra ali.
			let extra = [];
			try {
				const reg = globalThis.__itemMenu?.extras;
				const where = o.info === false && !o.menu ? 'slot-inerte' : 'slot';
				if (!event.shiftKey && reg) extra = [...reg(box.__isItem, where, 'meio'), ...reg(box.__isItem, where, 'fim')];
			} catch (_e) { extra = []; }
			if (o.info === false && !o.menu && !extra.length) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			if (o.menu && !event.shiftKey) {
				const entries = o.menu(box.__isItem, event);
				if (entries && PopupMenu.open(event.clientX, event.clientY, [...entries, ...(extra.length ? ['-', ...extra] : [])])) return;
			}
			if (extra.length) {
				const it = box.__isItem;
				const head = [{ title: DB.getItemInfo(it?.ITID ?? it)?.identifiedDisplayName || `#${it?.ITID ?? it}` }];
				if (o.info !== false) head.push({ label: 'Ver detalhe', icon: '🔍', action: () => showInfo(it) });
				if (PopupMenu.open(event.clientX, event.clientY, [...head, ...extra])) return;
			}
			if (o.info !== false) showInfo(box.__isItem);
		});
	}
	return box;
}

/** Slot completo com moldura própria. */
export function create(item, opts = {}) {
	const box = document.createElement('span');
	box.className = 'islot' + (opts.light ? ' light' : '') + (opts.className ? ` ${opts.className}` : '');
	return fill(box, item, opts);
}

const ItemSlot = { create, fill, img, iconUrl, showInfo, requiredLevel };
globalThis.__itemSlot = ItemSlot;
export default ItemSlot;
