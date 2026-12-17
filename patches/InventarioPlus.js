/**
 * UI/Components/InventarioPlus/InventarioPlus.js — extras da Mochila e da Kafra.
 *
 *  - #170 Venda de bolso: botão "z" no título da Mochila (à esquerda da lixeira)
 *         abre a LojaWindow em modo venda sem NPC (`LojaWindow.openPocket('inv')`).
 *  - #171 Vender da Kafra: botão "Vender" na barra da Kafra (página aberta).
 *  - #173 Filtro "Uso": Todos / Posso usar / Poderei usar. Só esconde EQUIPAMENTO
 *         (consumível, carta, etc. continuam). Classe, sexo e nível efetivo (afixo 500)
 *         pelo ItemMeta; "Poderei usar" = classe atual ou futura, nível qualquer.
 *  - #172 "Agrupar": Faixa de nível (T1..T6, editável), Slot, Tipo, Classe ou Preço NPC
 *         (vende / sem preço). A escolha é lembrada POR ABA (Mochila) e por PÁGINA + ABA
 *         (Kafra): `prefs.groupBy['inv:<aba>']`, `prefs.groupBy['st:<página>:<aba>']`.
 *         Slot separa Visual e Sombra pela posição (Visual · Topo, Sombra · Arma...). O grid
 *         vira seções com cabeçalho (clique recolhe). Por classe: "Todas as classes",
 *         depois a família do personagem, depois as outras; item de várias famílias
 *         fica na 1ª permitida e ganha o selo "+N".
 *  - #174 "Guardar repetidos": com a Kafra aberta, guarda os itens da aba/busca atuais
 *         da Mochila que já existem em alguma página (índice do StoragePages), na página
 *         com mais unidades. Sem favoritos, travados, lixo e vestidos. 2º clique confirma.
 *  - #37  Painel "Organizar" preso à esquerda da Mochila (botão ▦ no título; aberto/fechado
 *         salvo). Grade de colunas×linhas configurável (⚙). Arrastar da Mochila põe uma
 *         REFERÊNCIA na célula (o item continua no grid); arrastar dentro do painel
 *         reposiciona/troca. A célula age como o item: tooltip, duplo clique usa/equipa,
 *         arrastar para Kafra/loja/equipamento. Botão direito: Usar, Detalhe, Remover do
 *         painel. Item que acabou fica apagado com 0 no lugar. Referência = assinatura do
 *         ItemMarks (pilha = ID; equipamento = versão). Preferences por personagem.
 *
 * Ganchos instalados por scripts/mochila/inventory_plus.py (InventoryCommon/StorageCommon):
 *   attachInventory/attachStorage, useOk(item, w), groupSort(list, w), decorate(w),
 *   grouped(w). w = 'inv' | 'st'. Doc: ro-source/MOCHILA-PROJECT.md.
 *
 * #208: Uso, Agrupar, faixas e os filtros avançados (#210/#211) agora são do ItemGrid
 * (UI-PADROES.md → "Grade de itens"); aqui as janelas nativas só se registram
 * (contextos 'inv' e 'st') e os nomes antigos repassam para ele.
 */
import Preferences from 'Core/Preferences.js';
import UIManager from 'UI/UIManager.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import ItemGrid from 'UI/Components/ItemGrid/ItemGrid.js';
import KafraLote from 'UI/Components/KafraLote/KafraLote.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import Session from 'Engine/SessionStorage.js';
import ClientData from 'Plugins/Ragnarok/ClientData.mjs';

// Uso, Agrupar, faixas e filtros avançados moraram aqui até a #208; agora são o
// ItemGrid (padrão único das grades). Ficam só os nomes que os ganchos do
// inventory_plus.py já chamam nas janelas nativas (__inventarioPlus.useOk etc.).
const prefs = ItemGrid.prefs;
const comps = { inv: null, st: null };
/** Chat (histórico) e aviso no alto da Mochila (#782, UI-PADROES: "Aviso de resultado na janela"): o chat sozinho passava despercebido. */
function say(t, err, tone = err ? 'bad' : 'ok') {
	ChatBox.addText(t, err ? ChatBox.TYPE.ERROR : ChatBox.TYPE.INFO, ChatBox.FILTER.PUBLIC_LOG);
	if (comps.inv?.__active) UiTheme.winResult(comps.inv, t, tone);
}
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

/** O item passa nos filtros avançados (Uso + afixos) da janela? */
const useOk = (item, w) => ItemGrid.passes(item, w);
/** Ordena (estável) por grupo, mantendo a ordem escolhida dentro de cada grupo. */
const groupSort = (list, w) => ItemGrid.groupSort(list, w);
const grouped = w => ItemGrid.grouped(w);
const groupOf = ItemGrid.groupOf;
const syncControls = w => ItemGrid.syncControls(w);
/** Depois do requestFilter: cabeçalhos das seções, recolher e selo "+N". */
function decorate(w) {
	const content = comps[w]?.getRoot?.()?.querySelector('.container .content');
	if (!content) return;
	ItemGrid.decorate(w, content, Array.from(content.querySelectorAll('.item[data-index]:not(.igrid-copy)')), n => Number(n.dataset.index));
}

const STYLE = `
:is(#InventoryV3, #Storage) .ip-gear, :is(#InventoryV3, #Storage) .ip-btn { height: 22px; padding: 0 6px; border: 1px solid var(--ui-line-2); border-radius: 5px; background: var(--ui-panel); color: var(--ui-ac); font: calc(var(--ui-fs) - 2px) var(--ui-font); cursor: pointer; }
:is(#InventoryV3, #Storage) .ip-gear:hover, :is(#InventoryV3, #Storage) .ip-btn:hover { background: var(--ui-bg); }
:is(#InventoryV3, #Storage) .ip-btn.confirm { background: var(--ui-ac-soft); border-color: var(--ui-ac-line); color: var(--ui-zeny); font-weight: bold; }
:is(#InventoryV3, #Storage) .ip-bands-row { display: flex; gap: 6px; margin-top: 6px; }
:is(#InventoryV3, #Storage) .ip-bands-row button { height: 22px; border: 1px solid var(--ui-line-2); border-radius: 5px; background: var(--ui-panel); cursor: pointer; }
#InventoryV3 .ip-area { display: none; position: absolute; top: 0; right: calc(100% + 6px); padding: 0 6px 6px; background: var(--ui-bg); border: 1px solid var(--ui-line-2); border-radius: 10px; box-shadow: 0 10px 36px rgba(0, 0, 0, .35); color: var(--ui-tx); font: calc(var(--ui-fs) - 2px) var(--ui-font); }
#InventoryV3.ip-area-on .ip-area { display: block; }
#InventoryV3 .ip-area-head { display: flex; align-items: center; gap: 6px; height: 30px; color: var(--ui-zeny); font-size: calc(var(--ui-fs) - 1px); }
#InventoryV3 .ip-area-head b { flex: 1; }
#InventoryV3 .ip-area-head span { color: var(--ui-tx-2); font-size: calc(var(--ui-fs) - 3px); }
#InventoryV3 .ip-area-grid { display: grid; grid-auto-rows: 40px; background: var(--ui-bg); border-radius: 6px; }
#InventoryV3 .ip-cell { position: relative; width: 40px; height: 40px; box-sizing: border-box; background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Crect x='2' y='2' width='36' height='36' rx='5' fill='%23ffffff' fill-opacity='.45' stroke='%23c3ccd9'/%3E%3C/svg%3E"); }
:host-context(html[data-ui-theme="dark"]) #InventoryV3 .ip-cell { background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Crect x='2' y='2' width='36' height='36' rx='5' fill='%23000000' fill-opacity='.22' stroke='%23ffffff' stroke-opacity='.10'/%3E%3C/svg%3E"); } /* tema: molde de slot vazio (SVG) na versão escura */
#InventoryV3 .ip-cell .islot { margin: 2px; }
#InventoryV3 .ip-cell.ghost .islot { opacity: .35; }
#InventoryV3 .ip-cell .ip-zero { position: absolute; left: 4px; bottom: 2px; color: var(--ui-bad); font: bold calc(var(--ui-fs) - 3px) var(--ui-font); text-shadow: 0 0 2px #fff; pointer-events: none; }
#InventoryV3 .ip-area-hint { max-width: 220px; margin: 5px 0 0; color: var(--ui-tx-2); font-size: calc(var(--ui-fs) - 3px); }
#InventoryV3 .ip-area-cfg { position: absolute; top: 32px; left: 6px; right: 6px; z-index: 110; display: flex; flex-direction: column; gap: 5px; padding: 9px; background: var(--ui-panel); border: 1px solid var(--ui-ac); border-radius: 7px; box-shadow: 0 6px 18px #0005; }
#InventoryV3 .ip-area-cfg input { width: 48px; margin-left: 4px; }
#InventoryV3 .ip-area-toggle { width: 24px; height: 24px; padding: 0; border: 1px solid var(--ui-line-2); border-radius: 5px; background: var(--ui-panel); color: var(--ui-ac); font: calc(var(--ui-fs) + 1px) var(--ui-font); }
#InventoryV3 .ip-area-toggle:hover, #InventoryV3 .ip-area-toggle[aria-pressed="true"] { background: var(--ui-bg); }
#InventoryV3 .inv-toolbar, #Storage .st-toolbar { flex-wrap: wrap !important; row-gap: 4px !important; height: auto !important; }
#InventoryV3 .inv-toolbar .ui-search, #Storage .ui-search:has(> .st-search) { flex: 1 1 110px !important; min-width: 90px !important; }
#InventoryV3 .footer .inv-tabweight { margin-left: auto !important; padding-right: 22px !important; }
#InventoryV3 .ip-sell { width: 24px; height: 24px; padding: 0; border: 1px solid var(--ui-line-2); border-radius: 5px; background: var(--ui-panel); color: var(--ui-zeny); font: bold calc(var(--ui-fs) + 1px) var(--ui-font); }
#InventoryV3 .ip-sell:hover { background: var(--ui-bg); }
#Storage .ip-st-countcell { margin-left: auto !important; justify-content: flex-end !important; padding-right: 22px !important; }
#Storage .footer tr:has(.filter-buttons) { display: none !important; }
#Storage .titlebar .ip-tb { flex: 0 0 auto; }
#Storage .ip-st-countcell .st-count { display: inline-block !important; }
#Storage .ip-st-sell { border-color: var(--ui-ac-line) !important; background: var(--ui-bg) !important; color: var(--ui-zeny) !important; font-weight: bold !important; }
#Storage .ip-st-sell:hover { background: var(--ui-ac-soft) !important; }
`;
function style(root) {
	if (root.querySelector('style[data-ip]')) return;
	const node = document.createElement('style');
	node.dataset.ip = '1';
	node.textContent = STYLE;
	root.append(node);
}

// ---------------------------------------------------------------------------
// #174 Guardar repetidos
// ---------------------------------------------------------------------------
const storage = () => UIManager.getComponent('Storage');
let armed = 0, plan = null;

function buildPlan() {
	const st = storage();
	if (!st?.__active || typeof st.stIndex !== 'function') return { error: 'Abra a Kafra para guardar os repetidos.' };
	const idx = st.stIndex();
	const pages = st.stPages?.()?.list?.map(p => p.id) || [];
	const cur = st.stCurrentPage?.() || 1;
	const missing = pages.filter(id => !idx[id]);
	const best = new Map();   // ITID -> página
	const pick = itid => {
		if (best.has(itid)) return best.get(itid);
		let page = 0, most = 0;
		for (const id of pages) {
			const n = idx[id]?.items?.[itid] || 0;
			if (n > most || (n === most && n > 0 && id === cur)) { most = n; page = id; }
		}
		best.set(itid, page);
		return page;
	};
	const marks = globalThis.__itemMarks;
	const inv = comps.inv;
	const byPage = new Map();
	for (const item of Inventory.list || []) {
		if (!item || item.WearState || item.PlaceETCTab) continue;
		if (marks?.get?.(item)) continue;              // travado ou lixo
		if (inv?.ipVisible && !inv.ipVisible(item)) continue;  // aba, busca e filtro de uso atuais
		const page = pick(item.ITID);
		if (!page) continue;
		if (!byPage.has(page)) byPage.set(page, []);
		byPage.get(page).push(item);
	}
	const total = [...byPage.values()].reduce((n, l) => n + l.length, 0);
	return { st, cur, byPage, total, missing };
}

async function runPlan(p) {
	const { st, cur, byPage } = p;
	let done = 0, failed = 0;
	const order = [...byPage.keys()].sort((a, b) => (a === cur ? -1 : b === cur ? 1 : 0));
	// uma entrada na fila por página: abre a página uma vez e guarda tudo em sequência
	for (const page of order) {
		await st.stEnqueue(async () => {
			for (const item of byPage.get(page)) {
				try { await st.stStoreToPage(item, page, item.count || 1, false); done++; }
				catch (e) { failed++; say(`Guardar repetidos: ${e.message}`, true); }
			}
		});
	}
	await st.stEnqueue(() => st.stOpenPage(cur));
	say(`Guardar repetidos: ${done} ${done === 1 ? 'item guardado' : 'itens guardados'}${failed ? `, ${failed} com falha` : ''}.`, !!failed);
}

function quickStore(btn) {
	if (armed && plan) {
		clearTimeout(armed); armed = 0;
		btn.classList.remove('confirm'); btn.textContent = 'Guardar repetidos';
		const p = plan; plan = null;
		runPlan(p);
		return;
	}
	const p = buildPlan();
	if (p.error) { say(p.error, true); return; }
	if (p.st.stBusy?.()) { say('A Kafra ainda está movendo itens; espere terminar.', true); return; }
	if (!p.total) {
		say(`Nada nesta aba da mochila que já exista na Kafra${p.missing.length ? ` (sem índice: ${p.missing.map(id => p.st.stPageName(id)).join(', ')} — use "Índice" na Kafra)` : ''}.`, false, 'warn');
		return;
	}
	plan = p;
	const lines = [...p.byPage.entries()].map(([page, list]) => `${list.length} → ${p.st.stPageName(page)}`);
	btn.classList.add('confirm');
	btn.textContent = `Confirmar: ${p.total} ${p.total === 1 ? 'item' : 'itens'}`;
	btn.title = lines.join('\n') + (p.missing.length ? `\nSem índice: ${p.missing.map(id => p.st.stPageName(id)).join(', ')}` : '');
	say(`Guardar repetidos: ${lines.join(' · ')}. Clique de novo para confirmar.`, false, 'warn');
	armed = setTimeout(() => {
		armed = 0; plan = null;
		btn.classList.remove('confirm'); btn.textContent = 'Guardar repetidos';
		btn.title = QS_TITLE;
	}, 5000);
}
const QS_TITLE = 'Com a Kafra aberta: guarda os itens desta aba que já existem em alguma página da Kafra (na página com mais unidades)';

// ---------------------------------------------------------------------------
// #37 Painel "Organizar"
// ---------------------------------------------------------------------------
const AREA_MIN = 1, AREA_MAX = 16;
let areaPref = null, areaGid = -1, areaT = 0;
function area() {
	const gid = Session.GID || 0;
	if (!areaPref || areaGid !== gid) {
		areaGid = gid;
		areaPref = Preferences.get(`InventarioArea_${gid}`, { show: true, cols: 4, rows: 6, cells: {} }, 1.0);
		if (!areaPref.cells || typeof areaPref.cells !== 'object') areaPref.cells = {};
	}
	return areaPref;
}
let areaSaveT = 0;
const areaSave = () => { clearTimeout(areaSaveT); areaSaveT = setTimeout(() => { try { area().save(); ClientData.touch('area'); } catch (_e) {} }, 300); };
// #280: o painel no banco, por personagem. Chaves: show, cols, rows e c<posição> = assinatura do item.
ClientData.bind('area', {
	owner: () => Number(Session.GID) || 0,
	read() {
		const a = area(), cells = Object.keys(a.cells).filter(k => a.cells[k]);
		const out = {};
		if (!cells.length && a.show && a.cols === 4 && a.rows === 6) return out;   // nunca usado: nada a guardar
		out.show = a.show ? '1' : '0'; out.cols = String(a.cols); out.rows = String(a.rows);
		for (const k of cells) out[`c${k}`] = ClientData.pack(a.cells[k]);
		return out;
	},
	apply(data) {
		const a = area(), num = (v, d) => Math.min(AREA_MAX, Math.max(AREA_MIN, parseInt(v, 10) || d));
		a.show = data.show !== '0';
		a.cols = num(data.cols, 4);
		a.rows = num(data.rows, 6);
		a.cells = {};
		for (const key of Object.keys(data)) if (/^c\d+$/.test(key)) a.cells[key.slice(1)] = ClientData.unpack(data[key]);
		areaSave();
		renderArea();
	},
});
const sigOf = item => globalThis.__itemMarks?.signature?.(item) || String(item.ITID);

/** assinatura -> { item, count } com o que está na mochila agora (sem os vestidos). */
function inventoryBySig() {
	const map = new Map();
	for (const it of Inventory.list || []) {
		if (!it || it.WearState) continue;
		const sig = sigOf(it);
		const hit = map.get(sig);
		if (hit) hit.count += it.count || 1;
		else map.set(sig, { item: it, count: it.count || 1 });
	}
	return map;
}
function itemOfSig(sig) {
	const id = Number(String(sig).replace(/^e:/, '').split(':')[0]) || 0;
	return { ITID: id, IsIdentified: 1, count: 0 };
}

function areaMenu(pos) {
	return item => {
		const real = item && item.index !== undefined ? item : null;
		const out = [{ title: (itemName(item) || 'Item') + (real ? '' : ' (acabou)') }];
		if (real) out.push({ label: 'Usar / equipar', action: () => Inventory.useItem(real) });
		out.push({ label: 'Ver detalhe', action: () => ItemSlot.showInfo(item) });
		out.push('-', { label: 'Remover do painel', danger: true, action: () => { delete area().cells[pos]; areaSave(); renderArea(); } });
		return out;
	};
}

function renderArea() {
	const root = comps.inv?.getRoot?.();
	const box = root?.querySelector('.ip-area');
	if (!box) return;
	const a = area();
	root.querySelector('#InventoryV3')?.classList.toggle('ip-area-on', !!a.show);
	const toggle = root.querySelector('.ip-area-toggle');
	toggle?.setAttribute('aria-pressed', String(!!a.show));
	if (!a.show) return;
	const grid = box.querySelector('.ip-area-grid');
	grid.style.gridTemplateColumns = `repeat(${a.cols}, 40px)`;
	grid.replaceChildren();
	const have = inventoryBySig();
	const total = a.cols * a.rows;
	for (let pos = 0; pos < total; pos++) {
		const cell = el('div', 'ip-cell');
		cell.dataset.pos = pos;
		const sig = a.cells[pos];
		if (sig) {
			const hit = have.get(sig);
			const item = hit ? hit.item : itemOfSig(sig);
			const slot = ItemSlot.create(item, { light: true, count: hit ? hit.count : 0, menu: areaMenu(pos) });
			cell.append(slot);
			cell.draggable = true;
			if (!hit) { cell.classList.add('ghost'); cell.append(el('b', 'ip-zero', '0')); }
			cell.addEventListener('dblclick', () => { if (hit) Inventory.useItem(hit.item); });
		}
		grid.append(cell);
	}
	box.querySelector('.ip-area-count').textContent = `${Object.keys(a.cells).filter(k => +k < total).length}/${total}`;
}
function renderAreaSoon() { clearTimeout(areaT); areaT = setTimeout(renderArea, 60); }

function areaDragStart(e) {
	const cell = e.target.closest?.('.ip-cell');
	if (!cell) return;
	const pos = +cell.dataset.pos;
	const sig = area().cells[pos];
	if (!sig) { e.preventDefault(); return; }
	const hit = inventoryBySig().get(sig);
	const data = hit ? { type: 'item', from: 'Inventory', data: hit.item, ipArea: pos } : { type: 'ip-area', ipArea: pos };
	window._OBJ_DRAG_ = data;
	e.dataTransfer.setData('Text', JSON.stringify(data));
	const img = cell.querySelector('img');
	if (img) e.dataTransfer.setDragImage(img, 12, 12);
	e.stopPropagation();
}
function areaDrop(e) {
	const cell = e.target.closest?.('.ip-cell');
	e.preventDefault();
	e.stopImmediatePropagation();
	if (!cell) return;
	let data = null;
	try { data = JSON.parse(e.dataTransfer.getData('Text')); } catch (_e) { return; }
	const a = area(), pos = +cell.dataset.pos;
	if (data?.ipArea !== undefined) {
		const from = +data.ipArea;
		if (from === pos) return;
		const moving = a.cells[from], there = a.cells[pos];
		if (there) a.cells[from] = there; else delete a.cells[from];
		if (moving) a.cells[pos] = moving;
	} else if (data?.type === 'item' && data.from === 'Inventory' && data.data) {
		const sig = sigOf(data.data);
		for (const k of Object.keys(a.cells)) if (a.cells[k] === sig) delete a.cells[k];
		a.cells[pos] = sig;
	} else return;
	areaSave();
	renderArea();
}

function areaConfig(anchor) {
	const root = comps.inv?.getRoot?.();
	root?.querySelector('.ip-area-cfg')?.remove();
	const a = area();
	const box = el('div', 'ip-area-cfg');
	const num = (label, value) => {
		const wrap = el('label', '', label);
		const inp = el('input');
		inp.type = 'number'; inp.min = AREA_MIN; inp.max = AREA_MAX; inp.value = value;
		['keydown', 'keyup', 'keypress'].forEach(t => inp.addEventListener(t, ev => ev.stopPropagation()));
		wrap.append(inp);
		return [wrap, inp];
	};
	const [cw, ci] = num('Colunas ', a.cols), [rw, ri] = num('Linhas ', a.rows);
	const ok = el('button', '', 'Aplicar'), clear = el('button', '', 'Esvaziar'), close = el('button', '', '×');
	const row = el('div', 'ip-bands-row');
	row.append(ok, clear, close);
	box.append(el('b', '', 'Painel Organizar'), cw, rw, row);
	box.addEventListener('mousedown', ev => ev.stopPropagation());
	const clamp = v => Math.min(AREA_MAX, Math.max(AREA_MIN, parseInt(v, 10) || AREA_MIN));
	ok.addEventListener('click', () => { a.cols = clamp(ci.value); a.rows = clamp(ri.value); areaSave(); box.remove(); renderArea(); });
	let armedClear = 0;
	clear.addEventListener('click', () => {
		if (!armedClear) { clear.textContent = 'Confirmar'; armedClear = setTimeout(() => { armedClear = 0; clear.textContent = 'Esvaziar'; }, 3000); return; }
		clearTimeout(armedClear); a.cells = {}; areaSave(); box.remove(); renderArea();
	});
	close.addEventListener('click', () => box.remove());
	anchor.closest('.ip-area')?.append(box);
}

function attachArea(inventory, root) {
	const win = root.querySelector('#InventoryV3');
	const title = root.querySelector('#InventoryV3 .titlebar .right');
	if (!win || root.querySelector('.ip-area')) return;
	const box = el('section', 'ip-area');
	const head = el('div', 'ip-area-head');
	const gear = el('button', 'ip-gear', '⚙');
	gear.title = 'Colunas e linhas do painel';
	gear.addEventListener('click', () => areaConfig(gear));
	head.append(el('b', '', 'Organizar'), el('span', 'ip-area-count'), gear);
	const grid = el('div', 'ip-area-grid');
	box.append(head, grid, el('p', 'ip-area-hint', 'Arraste da Mochila para cá. Duplo clique usa; botão direito remove.'));
	box.addEventListener('mousedown', e => e.stopPropagation());
	grid.addEventListener('dragstart', areaDragStart);
	grid.addEventListener('dragover', e => { e.preventDefault(); e.stopImmediatePropagation(); });
	grid.addEventListener('drop', areaDrop);
	win.append(box);
	if (title) {
		const toggle = el('button', 'ip-area-toggle', '▦');
		toggle.type = 'button';
		toggle.title = 'Mostrar/ocultar o painel Organizar';
		toggle.addEventListener('mousedown', e => e.stopPropagation());
		toggle.addEventListener('click', () => { const a = area(); a.show = !a.show; areaSave(); renderArea(); });
		title.insertBefore(toggle, title.querySelector('.mini'));
	}
	// a lista da mochila mudou: redesenha o painel
	for (const fn of ['addItem', 'removeItem', 'updateItem', 'setItems']) {
		const orig = inventory[fn];
		if (typeof orig !== 'function' || orig.__ipWrapped) continue;
		inventory[fn] = function (...args) { const r = orig.apply(this, args); renderAreaSoon(); return r; };
		inventory[fn].__ipWrapped = true;
	}
	renderArea();
}

// ---------------------------------------------------------------------------
// Ligação com as janelas
// ---------------------------------------------------------------------------
/** A lista da janela nativa mudou: avisa o diálogo de filtros aberto (contagem de afixos). */
function watchItems(component, w) {
	for (const fn of ['addItem', 'removeItem', 'updateItem', 'setItems', 'stOnCount']) {
		const orig = component[fn];
		if (typeof orig !== 'function' || orig.__igWatched) continue;
		component[fn] = function (...args) { const r = orig.apply(this, args); ItemGrid.itemsChanged(w); return r; };
		component[fn].__igWatched = true;
	}
}

function attachInventory(inventory) {
	comps.inv = inventory;
	watchItems(inventory, 'inv');
	ItemGrid.register('inv', {   // #208: padrão único das grades
		label: 'Mochila',
		groupKey: () => `inv:${inventory.ipTab?.() ?? 'x'}`,
		refresh: () => inventory.ipRefresh?.(),
		host: () => inventory.getRoot?.()?.querySelector('#InventoryV3'),
		dock: true,   // Filtros colado à direita da Mochila (o Organizar fica à esquerda)
		dockLeft: () => {
			const box = inventory.getRoot?.()?.querySelector('.ip-area');
			return box?.offsetWidth ? box.offsetWidth + 6 : 0;
		},
		sortMode: () => inventory._invSort || 'default',
		items: () => (Inventory.list || []).filter(Boolean),
	});
	ItemGrid.bindSort('inv', inventory, '_invSort');   // #263: ordem por aba
	const root = inventory.getRoot?.();
	if (!root || root.querySelector('.ip-sell')) return;
	style(root);
	ItemGrid.style(root);   // CSS da grade padrão na raiz da janela (a barra ainda está fora da página)
	const title = root.querySelector('#InventoryV3 .titlebar .right');
	if (title) {
		const sell = el('button', 'ip-sell', 'z');
		sell.type = 'button';
		sell.title = 'Vender itens (venda de bolso, sem NPC)';
		sell.setAttribute('aria-label', sell.title);
		sell.addEventListener('mousedown', e => e.stopPropagation());
		sell.addEventListener('click', () => globalThis.__lojaWindow?.openPocket?.('inv'));
		title.insertBefore(sell, title.querySelector('.mini'));
	}
	const bar = root.querySelector('#InventoryV3 .inv-toolbar');
	if (bar) {
		ItemGrid.controls('inv', bar);
		const qs = el('button', 'ip-btn ip-qs', 'Guardar repetidos');
		qs.title = QS_TITLE;
		qs.addEventListener('mousedown', e => e.stopPropagation());
		qs.addEventListener('click', () => quickStore(qs));
		bar.append(qs);
		const store = el('button', 'ip-btn', 'Guardar nas casas');   // #246
		store.type = 'button';
		store.title = 'Com a Kafra aberta: manda cada item da mochila para o depósito onde ele mora (mostra a prévia antes)';
		store.addEventListener('mousedown', e => e.stopPropagation());
		store.addEventListener('click', () => {
			if (!storage()?.__active) { say('Abra a Kafra para guardar os itens.', true); return; }
			globalThis.__kafraOrganizar?.open({ scope: 'mochila' });
		});
		bar.append(store);
		KafraLote.attach('inv', inventory);   // #241: marcar e mover em lote
	}
	// peso da aba no rodapé, à direita (pedido do usuário)
	const weight = root.querySelector('#InventoryV3 .inv-tabweight'), footer = root.querySelector('#InventoryV3 .footer');
	if (weight && footer) { footer.style.display = 'flex'; footer.style.alignItems = 'center'; footer.append(weight); }
	attachArea(inventory, root);
}

function attachStorage(st) {
	comps.st = st;
	watchItems(st, 'st');
	ItemGrid.register('st', {   // #208: padrão único das grades
		label: 'Kafra',
		groupKey: () => `st:${st.stCurrentPage?.() || 1}:${st.ipTab?.() ?? 'x'}`,
		refresh: () => st.ipRefresh?.(),
		host: () => st.getRoot?.()?.querySelector('#Storage'),
		dock: true,   // Filtros colado à direita, como na Mochila
		sortMode: () => st._stSort || 'default',
		items: () => (st.stList?.() || []).filter(Boolean),
	});
	ItemGrid.bindSort('st', st, '_stSort');   // #263: ordem por depósito e aba
	const root = st.getRoot?.();
	if (!root || root.querySelector('.ip-st-sell')) return;
	style(root);
	ItemGrid.style(root);
	const bar = root.querySelector('#Storage .st-toolbar');
	if (!bar) return;
	ItemGrid.controls('st', bar);
	const count = root.querySelector('#Storage .st-count');
	const cell = root.querySelector('#Storage .item_num_display')?.closest('tr')?.lastElementChild;
	if (count && cell) { cell.classList.add('ip-st-countcell'); cell.append(count); }
	const reindex = el('button', 'sp-tbb ip-tb', 'Índice');
	reindex.title = 'Visitar as páginas para atualizar o índice usado pelo "Guardar repetidos" da Mochila';
	reindex.addEventListener('mousedown', e => e.stopPropagation());
	reindex.addEventListener('click', () => st.stReindex?.());
	const sell = el('button', 'sp-tbb ip-tb ip-st-sell', 'Vender');
	sell.type = 'button';
	sell.title = 'Vender itens desta página da Kafra ao NPC (sem tirar para a mochila)';
	sell.addEventListener('mousedown', e => e.stopPropagation());
	sell.addEventListener('click', () => globalThis.__lojaWindow?.openPocket?.('kafra'));
	// no título, à esquerda do botão do atalho (⌨); sem título (Kafra clássica), na barra
	const tb = root.querySelector('#Storage .titlebar .sp-tb');
	const key = tb?.querySelector('.st-key-open') || tb?.querySelector('.sp-tbb');
	if (tb) { tb.insertBefore(reindex, key); tb.insertBefore(sell, key); }
	else bar.append(reindex, sell);
	KafraLote.attach('st', st);   // #241
	const org = el('button', 'sp-tbb ip-tb', 'Organizar');   // #246
	org.type = 'button';
	org.title = 'Mandar cada item para o depósito onde ele mora, juntar repetidos';
	org.addEventListener('mousedown', e => e.stopPropagation());
	org.addEventListener('click', () => globalThis.__kafraOrganizar?.open());
	reindex.before(org);
	syncControls('st');
}

const InventarioPlus = { attachInventory, attachStorage, useOk, groupSort, decorate, grouped, groupOf, prefs, renderArea, syncControls };
globalThis.__inventarioPlus = InventarioPlus;
export default InventarioPlus;
