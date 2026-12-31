/**
 * UI/Components/AutoSellWindow/AutoSellWindow.js — a janela do Auto Sell.
 *
 * O servidor é o C++ do map-server (@autosell, third-party/autocaca/.../autoitens.cpp;
 * o antigo NPC do mod auto-sell foi aposentado). A janela abre pelo botão fixo da
 * HUD (AutoSellIcon, segunda fila) e roda aqui o tick de 8 s e a sincronização das
 * travas da mochila (ItemMarks). O Auto Store tem a janela dele (AutoStoreWindow).
 *
 * Regras:
 *   - por ID     (`set <id> <gatilho> <manter> <ativa> <escopo>`): vende cópias
 *                 sem refino/carta/encantamento/vínculo/aluguel/favorito
 *                 (runas/afixos não protegem — decisão do mod);
 *   - por ASSINATURA (`sset <id> <gatilho> <manter> <ativa> <escopo> <refino>
 *                 <c1..c4> <15 números das runas>`): só aquela versão exata,
 *                 mesmo refinada/com carta. Cópia coberta por regra de
 *                 assinatura não é tocada pela regra por ID.
 * A aba Mochila mostra cada VERSÃO (refino + cartas + runas) numa linha, com o
 * ItemTooltip, para escolher entre as duas.
 *
 * Instalado por scripts/mochila/autosell.py. Doc: ro-source/LOJA-NPC-PROJECT.md §9.
 */
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';   // #1016: bordas e cantos
import Preferences from 'Core/Preferences.js';
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import Session from 'Engine/SessionStorage.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import ItemInfo from 'UI/Components/ItemInfo/ItemInfo.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import ItemTooltip, { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemMarks from 'UI/Components/ItemMarks/ItemMarks.js';
import ItemGuard from 'UI/Components/ItemGuard/ItemGuard.js';
import { searchItems } from 'Plugins/Ragnarok/PluginWindows.mjs';
import { makeHudIcon } from './HudIcon.js';
import DragLote from 'UI/Components/UiTheme/DragLote.js';
import * as RegraLote from './RegraLote.js';
import html from './AutoSellWindow.html?raw';
import css from './AutoSellWindow.css?raw';

const CMD = 'autosell';
const AutoSellWindow = new GUIComponent('AutoSellWindow', css);
AutoSellWindow.render = () => html;

// Tamanho (WinResize, #1016): prefs.w/h = largura e altura do #AutoSellWindow (0 = padrão do CSS, 720 x 600).
const SIZE = { w: 720, h: 600, minW: 560, minH: 420 };
let resizer = null;
const prefs = Preferences.get('AutoSellWindow', { x: 200, y: 80, w: SIZE.w, h: SIZE.h }, 1.0);

const GROUPS = [
	['all', 'Todos'], ['usable', 'Usáveis'], ['equip', 'Equipamentos'],
	['etc', 'Etc'], ['card', 'Cartas'], ['ammo', 'Munição'], ['other', 'Outros']
];
const GEAR = new Set([4, 5, 8, 12]);
const SCOPE = { 0: 'Global', 1: 'Conta', 2: 'Personagem' };

function group(type) {
	if ([0, 2, 11, 18].includes(type)) return 'usable';
	if ([4, 5, 12].includes(type)) return 'equip';
	if (type === 3) return 'etc';
	if (type === 6) return 'card';
	if (type === 10) return 'ammo';
	return 'other';
}

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
let ask = null;
let src = 'rules';
let cat = 'all';
let enabled = null;          // null = ainda não sabe (lista não chegou)
let busy = false;
let ticking = false;
let lockSynced = null;
let gid = -1;
let catalog = [];
let editor = null;           // { id, core, item, mode, rule }
const idRules = new Map();   // id -> { id, trigger, keep, active, scope }
const sigRules = new Map();  // chave "<id>_<hash>" -> { key, id, trigger, keep, active, scope, core:[20], item }
const meta = new Map();      // id -> { type, price }
const ignores = new Set();
const selected = new Set();

const root = () => AutoSellWindow.getRoot();
const $ = s => root()?.querySelector(s);
const fmt = n => Number(n || 0).toLocaleString('pt-BR');

function el(tag, className, text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

/** Rodapé; `result = false` (venda automática do tick): sem aviso no alto da janela. */
function status(text, kind, result = true) {
	const s = $('.aw-status');
	if (!s) return;
	s.textContent = text || '';
	s.className = `aw-status ${kind || ''}`;
	if (result) UiTheme.winResult(AutoSellWindow, text, kind);   // resultado de ação também no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela")
}

function baseName(id) {
	return DB.getItemInfo(id)?.identifiedDisplayName || `Item #${id}`;
}
function nameOf(item) {
	return itemName(item) || baseName(item.ITID);
}
function typeOf(id, item) {
	const t = meta.get(id)?.type ?? item?.type ?? DB.getItemInfo(id)?.type;
	return Number.isFinite(t) ? Number(t) : -1;
}

function iconInto(img, item) {
	const info = DB.getItemInfo(item.ITID);
	if (!info) return;
	const res = item.IsIdentified === 0 ? info.unidentifiedResourceName : info.identifiedResourceName;
	if (res) Client.loadFile(`${DB.INTERFACE_PATH}item/${res}.bmp`, url => { if (url) img.src = url; });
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

// ---------------------------------------------------------------------------
// Versão de uma cópia: refino + 4 cartas + 5 runas (20 números) — o mesmo
// "núcleo" que o servidor compara (S_Core).
// ---------------------------------------------------------------------------
function coreOf(item) {
	const s = item.slot || {};
	const out = [item.RefiningLevel || 0, s.card1 || 0, s.card2 || 0, s.card3 || 0, s.card4 || 0];
	for (let k = 1; k <= 5; k++) {
		const o = item.Options?.[k];
		out.push(o?.index || 0, o?.index ? o.value || 0 : 0, o?.index ? o.param || 0 : 0);
	}
	return out.map(n => Number(n) || 0);
}
const coreKey = (id, core) => `${id}:${core.join(':')}`;
const protectedCore = core => core[0] > 0 || core[1] || core[2] || core[3] || core[4];
const hasRunes = core => core.slice(5).some((n, i) => i % 3 === 0 && n > 0);

/** Resumo da versão para a linha: "comum", "+4 · 1 carta · 2 runas"... */
function describe(core) {
	const parts = [];
	if (core[0] > 0) parts.push(`+${core[0]}`);
	const cards = [core[1], core[2], core[3], core[4]];
	if ([0x00ff, 0x00fe, 0xff00].includes(cards[0])) parts.push('forjado/nomeado');
	else {
		const n = cards.filter(Boolean).length;
		if (n) parts.push(n === 1 ? '1 carta/encanto' : `${n} cartas/encantos`);
	}
	const runes = [0, 1, 2, 3, 4].filter(k => core[5 + k * 3] > 0).length;
	if (runes) parts.push(runes === 1 ? '1 runa' : `${runes} runas`);
	return parts.length ? parts.join(' · ') : 'comum';
}

function itemFromCore(id, core, type) {
	const Options = [];
	for (let k = 1; k <= 5; k++) {
		const b = 5 + (k - 1) * 3;
		Options[k] = { index: core[b], value: core[b + 1], param: core[b + 2] };
	}
	return {
		ITID: id, IsIdentified: 1, count: 1, RefiningLevel: core[0],
		slot: { card1: core[1], card2: core[2], card3: core[3], card4: core[4] },
		Options, type: Number.isFinite(type) ? type : DB.getItemInfo(id)?.type
	};
}

function sigRuleFor(id, core) {
	const k = coreKey(id, core);
	for (const r of sigRules.values()) if (r.id === id && coreKey(r.id, r.core) === k) return r;
	return null;
}

/**
 * A mochila agrupada: id -> { id, type, versions: Map(coreKey -> versão) }.
 * Ficam de fora (o Auto Sell nunca vende): vestidos, favoritos (aba Fav) e
 * travados (Alt+clique) e com carta protegida (#1282) — contados em `hidden` para o aviso no topo.
 */
let hidden = { fav: 0, lock: 0, card: 0 };
function inventoryGroups() {
	const groups = new Map();
	hidden = { fav: 0, lock: 0, card: 0 };
	let list = [];
	try { list = Inventory.list || []; } catch (e) { list = []; }
	for (const it of list) {
		if (!it || !it.ITID || it.WearState) continue;
		if (it.PlaceETCTab) { hidden.fav += 1; continue; }
		if (ItemMarks.isLocked(it)) { hidden.lock += 1; continue; }
		if (ItemGuard.cardLock(it)) { hidden.card += 1; continue; }   // #1282
		let g = groups.get(it.ITID);
		if (!g) groups.set(it.ITID, (g = { id: it.ITID, type: it.type, total: 0, versions: new Map() }));
		const core = coreOf(it);
		const k = coreKey(it.ITID, core);
		let v = g.versions.get(k);
		if (!v) g.versions.set(k, (v = { key: k, id: it.ITID, core, item: it, count: 0, locked: 0, trash: 0, fav: 0 }));
		const n = it.count || 1;
		v.count += n;
		g.total += n;
		if (ItemMarks.isTrash(it)) v.trash += n;
	}
	return groups;
}

// ---------------------------------------------------------------------------
// Servidor
// ---------------------------------------------------------------------------
let queue = Promise.resolve();
function request(line, timeout = 9000) {
	if (!ask) return Promise.reject(new Error('Servidor indisponível.'));
	const run = queue.then(async () => {
		try {
			const reply = String(await ask(CMD, line, timeout));
			if (reply.startsWith('err|')) throw new Error(reply.slice(4));
			if (!reply.startsWith('ok|')) throw new Error('O servidor não reconheceu o pedido do Auto Sell.');
			return reply.slice(3);
		} finally { await new Promise(r => setTimeout(r, 60)); }
	});
	queue = run.catch(() => {});
	return run;
}

function checkCharacter() {
	const now = Session.GID || 0;
	if (now === gid) return;
	gid = now;
	enabled = null;
	lockSynced = null;
	idRules.clear();
	sigRules.clear();
	ignores.clear();
}

async function sync(quiet) {
	checkCharacter();
	const body = await request('list');
	const sep = body.indexOf('|');
	if (sep < 0) throw new Error('Lista de regras inválida.');
	enabled = body.slice(0, sep) === '1';
	idRules.clear();
	sigRules.clear();
	for (const entry of body.slice(sep + 1).split(',').filter(Boolean)) {
		const p = entry.split(':');
		if (entry[0] === 'S') {
			// S<id>_<hash>:gatilho:manter:ativa:<20 do núcleo>:escopo  (25 campos)
			if (p.length !== 25) continue;
			const key = p[0].slice(1);
			const id = Number(key.split('_')[0]);
			const core = p.slice(4, 24).map(Number);
			sigRules.set(key, {
				key, id, trigger: +p[1], keep: +p[2], active: p[3] === '1', scope: +p[24], core,
				item: itemFromCore(id, core)
			});
		} else {
			const [id, trigger, keep, active, scope] = p.map(Number);
			if (Number.isInteger(id)) idRules.set(id, { id, trigger, keep, active: active === 1, scope: Number.isInteger(scope) ? scope : 2 });
		}
	}
	const ign = await request('ignores');
	ignores.clear();
	for (const x of ign.split(',')) if (Number(x) > 0) ignores.add(Number(x));
	sellIcon.update(enabled);
	await loadMeta([...idRules.keys(), ...[...sigRules.values()].map(r => r.id), ...ignores]);
	if (!quiet) status('Regras atualizadas.', 'ok');
}

/**
 * Tipo e preço de venda (do servidor). Devolve quantos chegaram de verdade.
 * Cada ID entra no `meta` ANTES do pedido (como "pedido"): o servidor ignora
 * IDs que não reconhece, e sem isso a aba pedia de novo e redesenhava sem
 * parar (o tooltip piscava).
 */
const asked = new Set();
async function loadMeta(ids) {
	const missing = [...new Set(ids)].filter(id => id > 0 && !meta.has(id) && !asked.has(id));
	if (!missing.length) return 0;
	missing.forEach(id => asked.add(id));
	let got = 0;
	for (let i = 0; i < missing.length; i += 7) {
		const body = await request(`info ${missing.slice(i, i + 7).join(' ')}`);
		for (const e of body.split(',').filter(Boolean)) {
			const [id, type, price] = e.split(':').map(Number);
			if (Number.isInteger(id) && !meta.has(id)) { meta.set(id, { type, price }); got++; }
		}
	}
	return got;
}

/** Busca preços que faltam e redesenha quando chegam (só 1x: depois já estão em cache). */
function metaThenDraw(ids) {
	loadMeta(ids).then(n => { if (n) draw(); }).catch(() => {});
}

/** Travas da mochila -> servidor: IDs de pilha e os slots das cópias travadas. */
async function syncLocks() {
	const { ids, slots } = ItemMarks.autoSellLocks();
	const tokens = ids.map(String).concat(slots.map(i => `s${i}`));
	const key = tokens.join(',');
	if (key === lockSynced) return;
	await request('lockclear');
	for (let i = 0; i < tokens.length; i += 20) await request(`lockadd ${tokens.slice(i, i + 20).join(' ')}`);
	lockSynced = key;
}

async function tick() {
	if (!ask || ticking || busy || !Session.Entity) return;
	if (!ItemMarks.ready()) return;   // #279: sem as travas do servidor, venderia item travado
	ticking = true;
	try {
		checkCharacter();
		if (enabled === null) await sync(true);
		if (!enabled) return;
		await syncLocks();
		const [sold, earned, discarded] = (await request('tick')).split('|').map(Number);
		if (sold > 0 || discarded > 0) {
			const parts = [];
			if (sold > 0) parts.push(`Auto Sell: vendeu ${fmt(sold)} ${sold === 1 ? 'item' : 'itens'} por ${fmt(earned)} z`);
			if (discarded > 0) parts.push(`descartou ${fmt(discarded)} sem valor`);
			const text = `${parts.join(' · ')}.`;
			ChatBox.addText(text, ChatBox.TYPE.BLUE, ChatBox.FILTER.PUBLIC_LOG);
			status(text, 'ok', false);   // automático: não é ação do jogador (#782)
			if (AutoSellWindow.__active) setTimeout(draw, 400);
		}
	} catch (e) {
		// automático: troca de mapa/warp perde pedidos; tenta de novo no próximo tick
	} finally {
		ticking = false;
	}
}
setInterval(tick, 8000);

async function mutate(line, success) {
	if (busy) return false;
	busy = true;
	try {
		await request(line);
		await sync(true);
		status(success, 'ok');
		return true;
	} catch (e) {
		status(e.message, 'error');
		return false;
	} finally {
		busy = false;
		draw();
	}
}

// ---------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------
function query() {
	const q = ($('.aw-search')?.value || '').trim().toLowerCase();
	if (!q) return () => true;
	const id = /^#?\d+$/.test(q) ? Number(q.replace('#', '')) : 0;
	return (itemId, name) => (id && itemId === id) || String(name).toLowerCase().includes(q);
}

function drawChips(types) {
	const box = $('.aw-chips');
	box.textContent = '';
	const counts = { all: types.length };
	for (const t of types) counts[group(t)] = (counts[group(t)] || 0) + 1;
	for (const [key, label] of GROUPS) {
		if (key !== 'all' && !counts[key]) continue;
		const b = el('button', `aw-chip${cat === key ? ' on' : ''}`);
		b.append(label, el('em', '', fmt(counts[key] || 0)));
		b.addEventListener('click', () => { cat = key; draw(); });
		box.append(b);
	}
}

function iconCell(item, count) {
	// ícone padrão (tooltip/clique direito: `tip()` de quem chama)
	return ItemSlot.fill(el('span', 'aw-icon'), item, { count, tooltip: false, info: false });
}

function tip(target, item, note) {
	ItemTooltip.attach(target, () => item, { note });
	target.addEventListener('contextmenu', e => itemInfo(item, e));
}

function tag(text, cls) { return el('span', `aw-tag ${cls || ''}`, text); }

function priceText(id) {
	const p = meta.get(id)?.price;
	if (p == null) return '';
	return p > 0 ? `${fmt(p)} z/un` : 'sem valor (descarta)';
}

function ruleText(r) {
	return `Mais que ${fmt(r.trigger)} · manter ${fmt(r.keep)} · ${SCOPE[r.scope] || 'Personagem'}${r.active ? '' : ' · pausada'}`;
}

function confirmBtn(label, armedLabel, run) {
	const b = el('button', 'aw-btn small danger', label);
	let armed = 0;
	b.addEventListener('click', () => {
		if (!armed) {
			armed = setTimeout(() => { armed = 0; b.classList.remove('confirm'); b.textContent = label; }, 3000);
			b.classList.add('confirm');
			b.textContent = armedLabel;
			return;
		}
		clearTimeout(armed);
		armed = 0;
		run();
	});
	return b;
}

function draw() {
	if (!AutoSellWindow.__active) return;
	ItemTooltip.hide();
	root().querySelectorAll('.aw-src').forEach(b => b.classList.toggle('on', b.dataset.src === src));
	$('.aw-n-rules').textContent = fmt(idRules.size + sigRules.size);
	$('.aw-n-ign').textContent = fmt(ignores.size);
	const sw = $('.aw-enabled');
	sw.checked = !!enabled;
	sw.disabled = busy || enabled === null;
	$('.aw-unruled').closest('label').hidden = !(src === 'inv' || src === 'catalog');
	const list = $('.aw-list');
	list.textContent = '';
	if (src === 'rules') drawRules(list);
	else if (src === 'inv') drawInventory(list);
	else if (src === 'catalog') drawCatalog(list);
	else drawIgnored(list);
	updateBatch();
}

function empty(list, text) { list.append(el('div', 'aw-empty', text)); }

function drawRules(list) {
	const match = query();
	const rules = [
		...[...idRules.values()].map(r => ({ r, kind: 'id', id: r.id, item: { ITID: r.id, IsIdentified: 1, count: 1 }, name: baseName(r.id) })),
		...[...sigRules.values()].map(r => ({ r, kind: 'sig', id: r.id, item: r.item, name: nameOf(r.item) }))
	];
	drawChips(rules.map(x => typeOf(x.id, x.item)));
	const shown = rules
		.filter(x => (cat === 'all' || group(typeOf(x.id, x.item)) === cat) && match(x.id, x.name))
		.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR') || (a.kind === 'id' ? -1 : 1));
	if (!rules.length) return empty(list, 'Nenhuma regra ainda. Abra a aba Mochila (ou Catálogo) e crie uma regra por ID ou pela assinatura de uma versão.');
	if (!shown.length) return empty(list, 'Nenhuma regra com esse filtro.');
	const groups = inventoryGroups();
	const sec = el('div', 'aw-section');
	for (const x of shown) {
		const row = el('div', `aw-row${x.r.active ? ' hasrule' : ''}`);
		const g = groups.get(x.id);
		let have = 0;
		if (g) for (const v of g.versions.values()) {
			if (x.kind === 'sig' ? coreKey(v.id, v.core) === coreKey(x.id, x.r.core) : !protectedCore(v.core) && !sigRuleFor(v.id, v.core)) have += v.count;
		}
		const icon = iconCell(x.item, 0);
		const info = el('div', 'aw-info');
		const name = el('div', 'aw-name');
		name.append(el('span', 'aw-nm', x.name), el('small', '', `#${x.id}`),
			tag(x.kind === 'id' ? 'Por ID' : 'Assinatura', x.kind), ...(x.r.active ? [] : [tag('Pausada', 'off')]));
		const metaLine = el('div', 'aw-meta');
		metaLine.textContent = [ruleText(x.r), have ? `${fmt(have)} na mochila` : '', priceText(x.id)].filter(Boolean).join(' · ');
		info.append(name, metaLine);
		tip(icon, x.item, x.kind === 'sig' ? 'Regra pela assinatura: só esta versão' : 'Regra por ID: cópias sem refino/carta');
		tip(info, x.item, x.kind === 'sig' ? 'Regra pela assinatura: só esta versão' : 'Regra por ID: cópias sem refino/carta');
		const act = el('div', 'aw-actions');
		const edit = el('button', 'aw-btn small', 'Editar');
		edit.addEventListener('click', () => openEditor(x.id, x.kind === 'sig' ? x.r.core : null, x.item, x.kind));
		act.append(edit, confirmBtn('Remover', 'Confirmar?', () =>
			mutate(x.kind === 'id' ? `remove ${x.id}` : `sremove ${x.r.key}`, 'Regra removida.')));
		row.append(el('span', 'aw-sel'), icon, info, act);
		sec.append(row);
	}
	list.append(sec);
}

function drawInventory(list) {
	const match = query();
	const onlyNew = $('.aw-unruled').checked;
	const groups = [...inventoryGroups().values()].filter(g => !ignores.has(g.id));
	drawChips(groups.map(g => typeOf(g.id, g.versions.values().next().value.item)));
	const shown = groups
		.filter(g => cat === 'all' || group(typeOf(g.id, g.versions.values().next().value.item)) === cat)
		.filter(g => match(g.id, baseName(g.id)) || [...g.versions.values()].some(v => match(g.id, nameOf(v.item))))
		.filter(g => !onlyNew || (!idRules.has(g.id) && ![...g.versions.values()].some(v => sigRuleFor(g.id, v.core))))
		.sort((a, b) => baseName(a.id).localeCompare(baseName(b.id), 'pt-BR'));
	if (hidden.fav || hidden.lock || hidden.card) {
		const parts = [];
		if (hidden.fav) parts.push(`${fmt(hidden.fav)} da aba Fav`);
		if (hidden.lock) parts.push(`${fmt(hidden.lock)} travado(s)`);
		if (hidden.card) parts.push(`${fmt(hidden.card)} com carta`);
		const note = el('div', 'aw-hiddennote', `Ocultos: ${parts.join(', ')} — o Auto Sell nunca vende esses itens.`);
		list.append(note);
	}
	if (!groups.length) return empty(list, 'Nada na mochila que o Auto Sell possa vender (vestidos, favoritos, travados e com carta não aparecem).');
	if (!shown.length) return empty(list, 'Nenhum item com esse filtro.');
	metaThenDraw(shown.map(g => g.id));
	const flat = el('div', 'aw-section');
	for (const g of shown) {
		const versions = [...g.versions.values()].sort((a, b) => b.count - a.count);
		const gear = GEAR.has(Number(g.type)) || versions.length > 1 || versions.some(v => protectedCore(v.core) || hasRunes(v.core));
		if (!gear) { flat.append(versionRow(g, versions[0], false)); continue; }
		const sec = el('div', 'aw-section');
		const head = el('div', 'aw-shead');
		const rule = idRules.get(g.id);
		head.append(el('span', '', baseName(g.id)), el('em', '', `${fmt(g.total)}x`),
			tag(`${versions.length} ${versions.length === 1 ? 'versão' : 'versões'}`, ''),
			...(rule ? [tag(`Por ID: ${rule.active ? 'ativa' : 'pausada'}`, rule.active ? 'id' : 'off')] : []));
		const idBtn = el('button', 'aw-btn small', rule ? 'Editar regra por ID' : 'Regra por ID');
		idBtn.style.marginLeft = 'auto';
		idBtn.addEventListener('click', () => openEditor(g.id, null, { ITID: g.id, IsIdentified: 1, count: 1, type: g.type }, 'id'));
		head.append(idBtn);
		sec.append(head);
		for (const v of versions) sec.append(versionRow(g, v, true));
		list.append(sec);
	}
	if (flat.childNodes.length) {
		const head = el('div', 'aw-shead');
		head.append(el('span', '', 'Itens comuns'), el('em', '', fmt(flat.childNodes.length)), el('small', '', 'uma linha por ID'));
		flat.prepend(head);
		list.querySelector('.aw-hiddennote') ? list.querySelector('.aw-hiddennote').after(flat) : list.prepend(flat);
	}
}

/** Uma versão (ou um item comum inteiro, quando `sub` = false). */
function versionRow(g, v, sub) {
	const idRule = idRules.get(g.id);
	const sigRule = sigRuleFor(g.id, v.core);
	const prot = protectedCore(v.core);
	const row = el('div', `aw-row${sub ? ' sub' : ''}${sigRule?.active || (!sub && idRule?.active) ? ' hasrule' : prot && !sigRule ? ' prot' : ''}`);
	const sel = el('span', 'aw-sel');
	if (!sub && !idRule) {
		const cb = el('input');
		cb.type = 'checkbox';
		cb.checked = selected.has(g.id);
		cb.addEventListener('change', () => { if (cb.checked) selected.add(g.id); else selected.delete(g.id); updateBatch(); });
		sel.append(cb);
	}
	const icon = iconCell(v.item, v.count);
	const info = el('div', 'aw-info');
	const name = el('div', 'aw-name');
	if (v.trash) { const mk = el('img', 'aw-mk'); mk.src = ItemMarks.ICONS.trash; mk.title = `${v.trash} marcada(s) como lixo`; name.append(mk); }
	name.append(el('span', 'aw-nm', sub ? nameOf(v.item) : baseName(g.id)), el('small', '', `#${g.id}`));
	if (sigRule) name.append(tag(`Assinatura${sigRule.active ? '' : ' · pausada'}`, sigRule.active ? 'sig' : 'off'));
	else if (!sub && idRule) name.append(tag(`Por ID${idRule.active ? '' : ' · pausada'}`, idRule.active ? 'id' : 'off'));
	const metaLine = el('div', 'aw-meta');
	const bits = [`${fmt(v.count)} na mochila`];
	if (sub) bits.unshift(describe(v.core));
	metaLine.textContent = bits.join(' · ') + ' · ';
	let effect;
	if (sigRule) effect = el('span', sigRule.active ? 'ok' : '', ruleText(sigRule));
	else if (prot) effect = el('span', 'warn', idRule ? 'Refino/carta: a regra por ID não vende esta versão' : 'Refino/carta: só regra pela assinatura vende');
	else if (idRule) effect = el('span', idRule.active ? 'ok' : '', idRule.active ? `Vendida pela regra por ID (${ruleText(idRule)})` : 'Regra por ID pausada');
	else effect = el('span', '', 'Sem regra');
	metaLine.append(effect);
	const pt = priceText(g.id);
	if (pt) metaLine.append(` · ${pt}`);
	info.append(name, metaLine);
	const note = () => [`${fmt(v.count)} na mochila`, sigRule ? 'Regra pela assinatura' : prot ? 'Protegida da regra por ID' : idRule ? 'Regra por ID' : ''].filter(Boolean).join(' · ');
	tip(icon, v.item, note);
	tip(info, v.item, note);
	const act = el('div', 'aw-actions');
	if (!sub) {
		const b = el('button', 'aw-btn small', idRule ? 'Editar' : 'Regra por ID');
		b.addEventListener('click', () => openEditor(g.id, null, v.item, 'id'));
		act.append(b);
		const ign = el('button', 'aw-btn small', 'Ignorar');
		ign.title = 'Oculta da Mochila e do Catálogo (não mexe em regras)';
		ign.addEventListener('click', () => setIgnore(g.id, true));
		act.append(ign);
	} else {
		const b = el('button', 'aw-btn small', sigRule ? 'Editar assinatura' : 'Pela assinatura');
		b.title = 'Regra só para esta versão (refino + cartas + runas)';
		b.addEventListener('click', () => openEditor(g.id, v.core, v.item, 'sig'));
		act.append(b);
	}
	row.append(sel, icon, info, act);
	return row;
}

function drawCatalog(list) {
	const q = ($('.aw-search')?.value || '').trim();
	const onlyNew = $('.aw-unruled').checked;
	catalog = q ? searchItems(q.replace(/^#/, ''), 100) : [];
	drawChips(catalog.map(x => typeOf(x.id)));
	if (!q) return empty(list, 'Digite um nome ou #id para buscar no catálogo de itens.');
	const shown = catalog.filter(x => !ignores.has(x.id) && (!onlyNew || !idRules.has(x.id)) && (cat === 'all' || group(typeOf(x.id)) === cat));
	if (!shown.length) return empty(list, 'Nada encontrado.');
	metaThenDraw(shown.map(x => x.id));
	const sec = el('div', 'aw-section');
	for (const x of shown) {
		const item = { ITID: x.id, IsIdentified: 1, count: 1 };
		const rule = idRules.get(x.id);
		const row = el('div', `aw-row${rule?.active ? ' hasrule' : ''}`);
		const sel = el('span', 'aw-sel');
		if (!rule) {
			const cb = el('input');
			cb.type = 'checkbox';
			cb.checked = selected.has(x.id);
			cb.addEventListener('change', () => { if (cb.checked) selected.add(x.id); else selected.delete(x.id); updateBatch(); });
			sel.append(cb);
		}
		const icon = iconCell(item, 0);
		const info = el('div', 'aw-info');
		const name = el('div', 'aw-name');
		name.append(el('span', 'aw-nm', x.name), el('small', '', `#${x.id}`), ...(rule ? [tag('Por ID', rule.active ? 'id' : 'off')] : []));
		const metaLine = el('div', 'aw-meta');
		metaLine.textContent = [rule ? ruleText(rule) : 'Sem regra', priceText(x.id)].filter(Boolean).join(' · ');
		info.append(name, metaLine);
		tip(icon, item);
		tip(info, item);
		const act = el('div', 'aw-actions');
		const b = el('button', 'aw-btn small', rule ? 'Editar' : 'Regra por ID');
		b.addEventListener('click', () => openEditor(x.id, null, item, 'id'));
		const ign = el('button', 'aw-btn small', 'Ignorar');
		ign.addEventListener('click', () => setIgnore(x.id, true));
		act.append(b, ign);
		row.append(sel, icon, info, act);
		sec.append(row);
	}
	list.append(sec);
	if (catalog.length === 100) empty(list, 'Mostrando os primeiros 100. Refine a busca.');
}

function drawIgnored(list) {
	const match = query();
	const ids = [...ignores].filter(id => match(id, baseName(id))).sort((a, b) => baseName(a).localeCompare(baseName(b), 'pt-BR'));
	drawChips(ids.map(id => typeOf(id)));
	if (!ignores.size) return empty(list, 'Nenhum item ignorado. "Ignorar" na Mochila ou no Catálogo esconde um item dessas listas.');
	const sec = el('div', 'aw-section');
	for (const id of ids) {
		if (cat !== 'all' && group(typeOf(id)) !== cat) continue;
		const item = { ITID: id, IsIdentified: 1, count: 1 };
		const row = el('div', 'aw-row');
		const icon = iconCell(item, 0);
		const info = el('div', 'aw-info');
		const name = el('div', 'aw-name');
		name.append(el('span', 'aw-nm', baseName(id)), el('small', '', `#${id}`));
		info.append(name);
		tip(icon, item);
		const back = el('button', 'aw-btn small', 'Devolver');
		back.addEventListener('click', () => setIgnore(id, false));
		const act = el('div', 'aw-actions');
		act.append(back);
		row.append(el('span', 'aw-sel'), icon, info, act);
		sec.append(row);
	}
	list.append(sec);
}

async function setIgnore(id, flag) {
	if (busy) return;
	busy = true;
	try {
		await request(`ignore ${id} ${flag ? 1 : 0}`);
		if (flag) ignores.add(id); else ignores.delete(id);
		selected.delete(id);
		status(flag ? `${baseName(id)} ocultado da lista.` : `${baseName(id)} devolvido à lista.`, 'ok');
	} catch (e) { status(e.message, 'error'); }
	busy = false;
	draw();
}

function updateBatch() {
	const show = src === 'inv' || src === 'catalog';
	const bar = $('.aw-batch');
	bar.hidden = !show;
	if (!show) return;
	for (const id of [...selected]) if (idRules.has(id)) selected.delete(id);
	$('.aw-selcount').textContent = `${fmt(selected.size)} ${selected.size === 1 ? 'selecionado' : 'selecionados'}`;
	const boxes = [...root().querySelectorAll('.aw-list .aw-sel input')];
	$('.aw-selall').checked = boxes.length > 0 && boxes.every(b => b.checked);
	root().querySelectorAll('[data-batch]').forEach(b => { b.disabled = busy || !selected.size; });
}

/** A mesma regra por ID para vários itens, num pedido só (#1789). */
const salvaVarios = (ids, trigger, keep, active, scope) => RegraLote.gravar(CMD, ids, lista => request(`setm ${trigger} ${keep} ${active} ${scope} ${lista}`),
	id => request(`set ${id} ${trigger} ${keep} ${active} ${scope}`));

async function batchAdd(scope) {
	const ids = [...selected].filter(id => !idRules.has(id));
	if (!ids.length || busy) return;
	busy = true;
	let ok = 0, fail = 0, last = '';
	try { ({ ok, nao: fail, por: last } = await salvaVarios(ids, 0, 0, 1, scope)); } catch (e) { fail = ids.length; last = e.message; }
	selected.clear();
	try { await sync(true); } catch (e) { /* mostra o resultado mesmo assim */ }
	busy = false;
	status(`${fmt(ok)} regra(s) 0/0 por ID criada(s) (${scope === '0' ? 'global' : 'personagem'})${fail ? ` · ${fail} falhou: ${last}` : '.'}`, fail ? 'error' : 'ok');
	draw();
}

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------
function openEditor(id, core, item, mode) {
	editor = { id, core, item, mode };
	const ed = $('.aw-editor');
	ed.hidden = false;
	ed.classList.remove('lote');
	const img = $('.aw-ed-icon img');
	img.removeAttribute('src');
	iconInto(img, item);
	root().querySelector('.aw-mode[data-mode="sig"]').disabled = !core;
	setMode(mode === 'sig' && core ? 'sig' : 'id');
	loadMeta([id]).then(() => { if (editor?.id === id) $('.aw-ed-warn').hidden = !(meta.get(id)?.price <= 0); }).catch(() => {});
	$('.aw-ed-warn').textContent = 'Sem valor de venda no NPC — esta regra vai DESCARTAR (apagar) o excedente, sem receber zeny.';
	$('.aw-ed-warn').hidden = !(meta.get(id)?.price <= 0);
	$('.aw-trigger').focus({ preventScroll: true });
}

/** Regra para vários itens (#1789): sempre por ID; gatilho, manter e onde aplicar valem para todos. */
function openLote(itens) {
	const ids = RegraLote.tipos(itens);
	if (!ids.length) return;
	const ed = $('.aw-editor'), mine = editor = { lote: true, ids, itens, conflito: '' };
	ed.hidden = false;
	ed.classList.add('lote');
	drawLote();
	$('.aw-trigger').value = '0';
	$('.aw-keep').value = '0';
	$('.aw-scope').value = '2';
	$('.aw-active').checked = true;
	loadMeta(ids).then(() => { if (editor === mine) drawLote(); }).catch(() => {});
	RegraLote.conflitos(ids, 'sell').then(c => {
		if (editor !== mine || !(c.store + c.recicla)) return;
		mine.conflito = `${[c.recicla && `${fmt(c.recicla)} com regra de Reciclagem, que para enquanto esta existir`, c.store && `${fmt(c.store)} com regra de Auto Store: as duas vão valer`].filter(Boolean).join('; ')}.`;
		drawLote();
	});
	$('.aw-trigger').focus({ preventScroll: true });
}
/** A lista do editor em lote: grade, contas e avisos. Os números digitados não são tocados. */
function drawLote() {
	const { ids, itens, conflito } = editor, ja = ids.filter(id => idRules.has(id)).length, warn = $('.aw-ed-warn'), img = $('.aw-ed-icon img');
	const semValor = id => meta.get(id)?.price <= 0, zero = ids.filter(semValor).length;
	img.removeAttribute('src');
	iconInto(img, itens[0]);
	$('.aw-ed-name').textContent = `Regra para ${RegraLote.conta(itens.length, ids.length)}`;
	$('.aw-ed-sub').textContent = ja ? `${fmt(ja)} já ${ja === 1 ? 'tem regra: ela será substituída' : 'têm regra: elas serão substituídas'}` : 'Nenhum deles tem regra ainda.';
	$('.aw-ed-hint').textContent = `Vale para as cópias sem refino, carta, encantamento, vínculo, aluguel ou favorito. Travadas nunca são vendidas.\n${conflito}`;
	warn.textContent = `${zero === ids.length ? 'Nenhum deles tem' : `${fmt(zero)} sem`} valor de venda no NPC (borda vermelha): a regra vai DESCARTAR (apagar) o excedente, sem zeny.`;
	warn.hidden = !zero;
	RegraLote.grade($('.aw-ed-grade'), itens, {
		aviso: id => (semValor(id) ? 'Sem valor de venda: o excedente é apagado' : ''),
		nota: id => (idRules.has(id) ? `Já tem regra: ${ruleText(idRules.get(id))}` : ''),
		tira: id => { editor.ids = ids.filter(x => x !== id); editor.itens = itens.filter(i => Number(i.ITID) !== id); drawLote(); },
	});
}
async function saveLote({ ids }, trigger, keep, active, scope) {
	if (busy) return;
	busy = true;
	let r = null, err = '';
	status('Salvando…');
	try { r = await salvaVarios(ids, trigger, keep, active, scope); await sync(true); } catch (e) { err = e.message; }
	busy = false;
	if (r) closeEditor();
	const what = r && `${RegraLote.plural(r.ok, 'regra salva', 'regras salvas')}`;
	status(!r ? err : r.nao ? `${what}; ${fmt(r.nao)} ${r.nao === 1 ? 'recusada' : 'recusadas'} (${baseName(r.ids[0])}: ${r.por})` : `${what}.`, !r || r.nao ? 'error' : 'ok');
	draw();
	if (r?.ok) tick();
}

function setMode(mode) {
	if (!editor || editor.lote) return;
	editor.mode = mode;
	root().querySelectorAll('.aw-mode').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
	const id = editor.id;
	const rule = mode === 'sig' ? sigRuleFor(id, editor.core) : idRules.get(id);
	editor.rule = rule;
	$('.aw-ed-name').textContent = mode === 'sig' ? nameOf(editor.item) : baseName(id);
	$('.aw-ed-sub').textContent = `#${id} · ${rule ? 'editando regra' : 'nova regra'} ${mode === 'sig' ? 'pela assinatura' : 'por ID'}`;
	$('.aw-ed-hint').textContent = mode === 'sig'
		? 'Pela assinatura: vale só para esta versão exata (mesmo refino, cartas/encantos e runas), inclusive se for refinada ou tiver carta. Nunca vende cópia vestida, favorita, vinculada, alugada ou travada. Esta versão sai da regra por ID do item.'
		: 'Por ID: vale para as cópias sem refino, carta, encantamento, vínculo, aluguel ou favorito — runas/afixos não protegem. Versões com regra pela assinatura ficam de fora. Travadas na mochila nunca são vendidas.';
	$('.aw-trigger').value = String(rule?.trigger ?? 0);
	$('.aw-keep').value = String(rule?.keep ?? 0);
	$('.aw-scope').value = String(rule?.scope ?? 2);
	$('.aw-active').checked = rule?.active ?? true;
}

function closeEditor() {
	editor = null;
	$('.aw-editor').hidden = true;
	ItemTooltip.hide();
}

async function saveEditor() {
	if (!editor) return;
	const trigger = Number($('.aw-trigger').value.trim());
	const keep = Number($('.aw-keep').value.trim());
	if (![trigger, keep].every(n => Number.isInteger(n) && n >= 0 && n <= 100000)) {
		status('Use quantidades inteiras de 0 a 100000.', 'error');
		return;
	}
	const active = $('.aw-active').checked ? 1 : 0;
	const scope = $('.aw-scope').value;
	if (editor.lote) { saveLote(editor, trigger, keep, active, scope); return; }
	const { id, core, mode, item } = editor;
	const line = mode === 'sig'
		? `sset ${id} ${trigger} ${keep} ${active} ${scope} ${core.join(' ')}`
		: `set ${id} ${trigger} ${keep} ${active} ${scope}`;
	const label = mode === 'sig' ? nameOf(item) : baseName(id);
	if (await mutate(line, `Regra ${mode === 'sig' ? 'pela assinatura' : 'por ID'} salva para ${label}.`)) {
		closeEditor();
		tick();
	}
}

// ---------------------------------------------------------------------------
// Tamanho
// ---------------------------------------------------------------------------
function initResize() {
	resizer = WinResize.attach(AutoSellWindow, {
		box: () => $('#AutoSellWindow'), prefs, min: { w: SIZE.minW, h: SIZE.minH },
	});
	resizer.apply();
}

// ---------------------------------------------------------------------------
// Ciclo de vida
// ---------------------------------------------------------------------------
AutoSellWindow.setTransport = fn => { ask = fn; };

AutoSellWindow.open = async function () {
	if (!this.__active) this.append();
	draw();
	try { await sync(true); } catch (e) { status(`${e.message} Tente de novo em instantes (↻).`, 'error'); }
	draw();
};
AutoSellWindow.toggle = function () { if (this.__active) this.remove(); else this.open(); };
/** Filtro de Loot (épico 48, #885): texto da regra do item ('' = sem regra), sem abrir a janela. */
AutoSellWindow.ruleFor = async function (id) {
	if (enabled === null || gid !== (Session.GID || 0)) await sync(true);
	const r = idRules.get(Number(id)) || [...sigRules.values()].find(x => x.id === Number(id));
	return r ? ruleText(r) : '';
};
/** Menu do item: abre a janela no editor da regra deste item (assinatura se for versão protegida ou já tiver). */
AutoSellWindow.editFor = async function (item) {
	if (!item) return;
	await this.open();
	const core = coreOf(item);
	const mode = sigRuleFor(item.ITID, core) || protectedCore(core) ? 'sig' : 'id';
	openEditor(item.ITID, core, item, mode);
};

/** Vários itens (#1789), da Mochila ou da Kafra. */
AutoSellWindow.editMany = async function (itens) {
	if (!itens?.length) return;
	await this.open();
	openLote(itens);
};

/** Soltar um ou vários itens em qualquer ponto da janela cria a regra (#1789). */
function initDrop() {
	const box = $('#AutoSellWindow'), DE = ['Inventory', 'Storage', 'CartItems'];
	const um = () => { const d = window._OBJ_DRAG_; return d?.type === 'item' && DE.includes(d.from) && d.data?.ITID > 0 ? d.data : null; };
	const stop = () => box.classList.remove('aw-dragging', 'aw-over');
	document.addEventListener('dragstart', () => setTimeout(() => { if (AutoSellWindow.__active && (um() || DragLote.arrastando())) box.classList.add('aw-dragging'); }), true);
	document.addEventListener('dragend', stop, true);
	document.addEventListener('drop', () => setTimeout(stop), true);
	box.addEventListener('dragover', e => {
		if (!um()) return;
		e.preventDefault(); e.stopImmediatePropagation();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
		box.classList.add('aw-dragging', 'aw-over');
	});
	box.addEventListener('dragleave', e => { if (!box.contains(e.relatedTarget)) box.classList.remove('aw-over'); });
	box.addEventListener('drop', e => {
		const item = um();
		stop();
		if (!item) return;
		e.preventDefault(); e.stopImmediatePropagation();
		delete window._OBJ_DRAG_;
		AutoSellWindow.editFor(item);
	});
	DragLote.destino(AutoSellWindow, { de: DE, marca: e => box.classList.toggle('aw-over', !!e), soltar: l => { stop(); AutoSellWindow.editMany(l.reais); } });
}

AutoSellWindow.init = function () {
	this._host.style.left = `${prefs.x}px`;
	this._host.style.top = `${prefs.y}px`;
	this.draggable('.aw-titlebar');
	$('.aw-close').addEventListener('click', () => this.remove());
	root().querySelectorAll('.aw-src').forEach(b => b.addEventListener('click', () => {
		src = b.dataset.src;
		cat = 'all';
		selected.clear();
		draw();
	}));
	$('.aw-refresh').addEventListener('click', async () => {
		try { await sync(); } catch (e) { status(e.message, 'error'); }
		draw();
	});
	$('.aw-enabled').addEventListener('change', async e => {
		const on = e.target.checked;
		if (await mutate(`enabled ${on ? 1 : 0}`, on ? 'Venda automática ligada.' : 'Venda automática desligada.') && on) tick();
	});
	let typing = 0;
	$('.aw-search').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(draw, 200); });
	$('.aw-unruled').addEventListener('change', draw);
	$('.aw-selall').addEventListener('change', e => {
		root().querySelectorAll('.aw-list .aw-sel input').forEach(cb => {
			cb.checked = e.target.checked;
			cb.dispatchEvent(new Event('change'));
		});
	});
	root().querySelectorAll('[data-batch]').forEach(b => b.addEventListener('click', () => batchAdd(b.dataset.batch)));
	root().querySelectorAll('.aw-mode').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
	$('.aw-ed-save').addEventListener('click', saveEditor);
	$('.aw-ed-cancel').addEventListener('click', closeEditor);
	$('.aw-guard').addEventListener('click', () => ItemGuard.openPanel($('#AutoSellWindow')));
	// o jogo não pode ler as teclas digitadas nos campos
	root().querySelectorAll('input, select').forEach(i => i.addEventListener('keydown', e => {
		e.stopPropagation();
		if (e.key === 'Enter' && i.closest('.aw-editor')) saveEditor();
		if (e.key === 'Escape') { if (editor) closeEditor(); else AutoSellWindow.remove(); }
	}));
	ItemMarks.onChange(() => { if (this.__active && src === 'inv') draw(); });
	initDrop();
	ItemTooltip.attach($('.aw-ed-icon'), () => editor?.item);
	initResize();
};

AutoSellWindow.onAppend = function () {
	resizer?.apply();
	closeEditor();
};

AutoSellWindow.onKeyDown = function (event) {
	if (event.key === 'Escape') { if (ItemGuard.panelOpen()) ItemGuard.closePanel(); else if (editor) closeEditor(); else this.remove(); return false; }
	return true;
};

AutoSellWindow.onRemove = function () {
	ItemTooltip.hide();
	ItemGuard.closePanel();
	prefs.x = this._host.offsetLeft;
	prefs.y = this._host.offsetTop;
	prefs.save?.();
};

globalThis.__autoSellWindow = AutoSellWindow;

// Botão fixo da HUD (segunda fila, embaixo do Auto Caça). Arte própria: moeda com seta saindo.
export const sellIcon = makeHudIcon({
	name: 'AutoSellIcon',
	right: 455,
	title: 'Auto Sell',
	svg: '<svg viewBox="0 0 32 32" aria-hidden="true">'
		+ '<circle cx="13" cy="17" r="9" fill="none" style="stroke:var(--ui-gold)" stroke-width="2.4"/>'
		+ '<path d="M13 12.5v9M10.5 14.5c0-1.2 1.1-2 2.5-2s2.5.8 2.5 2-1.1 1.8-2.5 2.2-2.5 1-2.5 2.3 1.1 2 2.5 2 2.5-.8 2.5-2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'
		+ '<path d="M21 9l6-6M22 3h5v5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'
		+ '</svg>',
	onClick: () => AutoSellWindow.toggle()
});

export default UIManager.addComponent(AutoSellWindow);
