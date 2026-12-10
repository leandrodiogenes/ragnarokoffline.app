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
 */
import Preferences from 'Core/Preferences.js';
import UIManager from 'UI/UIManager.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import Session from 'Engine/SessionStorage.js';

const DEFAULT_BANDS = [
	{ name: 'T1', min: 1, max: 30 }, { name: 'T2', min: 31, max: 60 }, { name: 'T3', min: 61, max: 99 },
	{ name: 'T4', min: 100, max: 150 }, { name: 'T5', min: 151, max: 199 }, { name: 'T6', min: 200, max: 0 },
];
const prefs = Preferences.get('InventarioPlus', {
	inv: { use: 'all', group: 'none' }, st: { use: 'all', group: 'none' }, groupBy: {},
	bands: DEFAULT_BANDS, folded: { inv: [], st: [] },
}, 1.0);
if (!Array.isArray(prefs.bands) || !prefs.bands.length) prefs.bands = DEFAULT_BANDS;
if (!prefs.folded || typeof prefs.folded !== 'object') prefs.folded = { inv: [], st: [] };
if (!prefs.groupBy || typeof prefs.groupBy !== 'object') prefs.groupBy = {};
let saveT = 0;
const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { prefs.save(); } catch (_e) {} }, 300); };

const comps = { inv: null, st: null };
const say = (t, err) => ChatBox.addText(t, err ? ChatBox.TYPE.ERROR : ChatBox.TYPE.INFO, ChatBox.FILTER.PUBLIC_LOG);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

// ---------------------------------------------------------------------------
// #173 Filtro de uso
// ---------------------------------------------------------------------------
/** O item passa no filtro "Uso" da janela? (não-equipamento sempre passa) */
function useOk(item, w) {
	const mode = prefs[w]?.use || 'all';
	if (mode === 'all' || !item) return true;
	const ok = mode === 'now' ? ItemMeta.canEquipNow(item) : ItemMeta.canEquipLater(item);
	return ok !== false;
}

// ---------------------------------------------------------------------------
// #172 Agrupar
// ---------------------------------------------------------------------------
const SLOT_GROUPS = [
	['Topo', n => n === 'Head_Top'], ['Meio', n => n === 'Head_Mid'], ['Baixo', n => n === 'Head_Low'],
	['Armadura', n => n === 'Armor'], ['Arma', n => n === 'Right_Hand' || n === 'Both_Hand'], ['Escudo', n => n === 'Left_Hand'],
	['Capa', n => n === 'Garment'], ['Calçado', n => n === 'Shoes'], ['Acessório', n => /Accessory$/.test(n) && !/^Shadow/.test(n)],
	['Visual', n => /^Costume_/.test(n)], ['Sombra', n => /^Shadow_/.test(n)], ['Munição', n => n === 'Ammo'],
];
// Visual e Sombra divididos pela posição (como o agrupar por tipo)
const SUB_SLOT = [
	['Costume_Head_Top', 'Topo'], ['Costume_Head_Mid', 'Meio'], ['Costume_Head_Low', 'Baixo'], ['Costume_Garment', 'Capa'],
	['Shadow_Armor', 'Armadura'], ['Shadow_Weapon', 'Arma'], ['Shadow_Shield', 'Escudo'], ['Shadow_Shoes', 'Calçado'],
	['Shadow_Right_Accessory', 'Acessório'], ['Shadow_Left_Accessory', 'Acessório'],
];
function subSlot(loc, prefix) {
	const names = [];
	for (const [key, label] of SUB_SLOT) if (key.startsWith(prefix) && loc.includes(key) && !names.includes(label)) names.push(label);
	const order = SUB_SLOT.findIndex(([key]) => key.startsWith(prefix) && loc.includes(key));
	return { names, order: Math.max(0, order) };
}
const OTHER = { key: 'zz', label: 'Outros itens', order: 999 };

/** { key, label, order, extra } do item no modo de agrupamento. */
function groupOf(item, mode) {
	const meta = ItemMeta.get(item);
	if (mode === 'npc') {
		if (!ItemMeta.known(item)) return { key: 'n:unknown', label: 'Sem dados do servidor', order: 2 };
		return ItemMeta.sellPrice(item) > 0
			? { key: 'n:yes', label: 'Vende ao NPC', order: 0 }
			: { key: 'n:no', label: 'Sem preço no NPC (pode ter uso)', order: 1 };
	}
	if (mode === 'type') {
		const t = ItemMeta.typeText(item);
		return t ? { key: `t:${t}`, label: t, order: meta?.equip ? 0 : 1, sortLabel: true } : OTHER;
	}
	if (!meta?.equip) return OTHER;
	if (mode === 'level') {
		const b = ItemMeta.bandOf(item, prefs.bands);
		if (b < 0) return OTHER;
		const band = prefs.bands[b];
		return { key: `l:${b}`, label: `${band.name} · ${band.min}${band.max ? `–${band.max}` : '+'}`, order: b };
	}
	if (mode === 'slot') {
		const loc = meta.loc || [];
		const i = SLOT_GROUPS.findIndex(([, test]) => loc.some(test));
		if (i < 0) return OTHER;
		const base = SLOT_GROUPS[i][0];
		if (base === 'Visual' || base === 'Sombra') {
			const sub = subSlot(loc, base === 'Visual' ? 'Costume_' : 'Shadow_');
			const label = sub.names.length ? `${base} · ${sub.names.join(' + ')}` : base;
			return { key: `s:${i}:${label}`, label, order: i + sub.order / 100 };
		}
		return { key: `s:${i}`, label: base, order: i };
	}
	if (mode === 'class') {
		const fam = ItemMeta.families(item);
		if (!fam) return OTHER;
		if (fam.all) return { key: 'c:all', label: 'Todas as classes', order: 0 };
		if (!fam.list.length) return { key: 'c:none', label: 'Nenhuma classe', order: 998 };
		const mine = ItemMeta.playerFamily();
		const extra = fam.list.length - 1;
		if (mine && fam.list.includes(mine)) {
			return { key: 'c:mine', label: `Minha família — ${ItemMeta.familyName(mine)}`, order: 1, extra };
		}
		const first = ItemMeta.FAMILIES.find(f => fam.list.includes(f.key));
		return { key: `c:${first.key}`, label: first.name, order: 2 + ItemMeta.FAMILIES.indexOf(first), extra };
	}
	return OTHER;
}

const lastGroups = { inv: new Map(), st: new Map() };
/** Chave da escolha de agrupamento: aba da Mochila; página + aba da Kafra. */
function groupKey(w) {
	const comp = comps[w];
	const tab = comp?.ipTab?.() ?? 'x';
	if (w === 'st') return `st:${comp?.stCurrentPage?.() || 1}:${tab}`;
	return `inv:${tab}`;
}
function groupMode(w) { return prefs.groupBy[groupKey(w)] || 'none'; }
function grouped(w) { return groupMode(w) !== 'none'; }

/** Ordena (estável) por grupo, mantendo a ordem escolhida dentro de cada grupo. */
function groupSort(list, w) {
	const mode = groupMode(w);
	lastGroups[w] = new Map();
	if (mode === 'none') return list;
	const withG = list.map((item, i) => {
		const g = groupOf(item, mode);
		lastGroups[w].set(item.index, g);
		return { item, i, g };
	});
	withG.sort((a, b) => (a.g.order - b.g.order) || (a.g.sortLabel ? a.g.label.localeCompare(b.g.label) : 0) || (a.i - b.i));
	return withG.map(x => x.item);
}

/** Depois do requestFilter: cabeçalhos das seções, recolher e selo "+N". */
function decorate(w) {
	const comp = comps[w];
	const content = comp?.getRoot?.()?.querySelector('.container .content');
	if (!content) return;
	content.querySelectorAll('.ip-gh').forEach(n => n.remove());
	content.querySelectorAll('.ip-plus').forEach(n => n.remove());
	const on = grouped(w);
	content.classList.toggle('ip-grouped', on);
	syncControls(w);
	if (!on) return;
	const folded = new Set(prefs.folded[w] || []);
	const items = Array.from(content.querySelectorAll('.item[data-index]'));
	const counts = new Map();
	for (const node of items) {
		const g = lastGroups[w].get(Number(node.dataset.index));
		if (g) counts.set(g.key, (counts.get(g.key) || 0) + 1);
	}
	let lastKey = null;
	for (const node of items) {
		const g = lastGroups[w].get(Number(node.dataset.index)) || OTHER;
		const hidden = folded.has(g.key);
		node.style.display = hidden ? 'none' : '';
		if (g.key !== lastKey) {
			lastKey = g.key;
			const head = el('div', 'ip-gh' + (hidden ? ' folded' : ''));
			head.append(el('b', '', `${hidden ? '▸' : '▾'} ${g.label}`), el('span', '', String(counts.get(g.key) || 0)));
			head.title = hidden ? 'Mostrar a seção' : 'Recolher a seção';
			head.addEventListener('mousedown', e => e.stopPropagation());
			head.addEventListener('click', () => {
				const list = new Set(prefs.folded[w] || []);
				if (list.has(g.key)) list.delete(g.key); else list.add(g.key);
				prefs.folded[w] = [...list];
				save();
				decorate(w);
			});
			node.before(head);
		}
		if (g.extra > 0 && !hidden) {
			const plus = el('span', 'ip-plus', `+${g.extra}`);
			plus.title = `Também serve a mais ${g.extra} ${g.extra === 1 ? 'família' : 'famílias'} de classe`;
			node.append(plus);
		}
	}
}

// ---------------------------------------------------------------------------
// Controles na barra (Uso, Agrupar, faixas)
// ---------------------------------------------------------------------------
const USE_OPTS = [['all', 'Uso: todos'], ['now', 'Posso usar'], ['later', 'Poderei usar']];
const GROUP_OPTS = [['none', 'Sem grupos'], ['level', 'Agrupar: nível'], ['slot', 'Agrupar: slot'], ['type', 'Agrupar: tipo'],
	['class', 'Agrupar: classe'], ['npc', 'Agrupar: preço NPC']];

/** A aba/página mudou: o seletor mostra a escolha guardada para ela. */
function syncControls(w) {
	const root = comps[w]?.getRoot?.();
	const group = root?.querySelector('.ip-group');
	if (!group) return;
	const mode = groupMode(w);
	if (group.value !== mode) group.value = mode;
	const gear = root.querySelector('.ip-gear');
	if (gear) gear.hidden = mode !== 'level';
}

function select(cls, opts, value, title) {
	const s = el('select', cls);
	s.title = title;
	for (const [v, label] of opts) { const o = el('option', '', label); o.value = v; s.append(o); }
	s.value = value;
	['keydown', 'keyup', 'keypress'].forEach(t => s.addEventListener(t, e => e.stopPropagation()));
	s.addEventListener('mousedown', e => e.stopPropagation());
	return s;
}

function refresh(w) { comps[w]?.ipRefresh?.(); }

function bandsText() {
	return prefs.bands.map(b => `${b.name} ${b.min}${b.max ? `-${b.max}` : '+'}`).join(', ');
}
function parseBands(text) {
	const out = [];
	for (const part of String(text).split(',')) {
		const m = /^\s*(\S+)\s+(\d+)\s*(?:-\s*(\d+)|\+)\s*$/.exec(part);
		if (!m) return null;
		out.push({ name: m[1].slice(0, 8), min: +m[2], max: m[3] ? +m[3] : 0 });
	}
	return out.length ? out : null;
}
function editBands(anchor, w) {
	const root = comps[w]?.getRoot?.();
	if (!root) return;
	root.querySelector('.ip-bands')?.remove();
	const box = el('div', 'ip-bands');
	box.append(el('b', '', 'Faixas de nível'), el('p', '', 'Nome, mínimo e máximo, separados por vírgula. Ex.: T1 1-30, T6 200+'));
	const input = el('input');
	input.value = bandsText();
	['keydown', 'keyup', 'keypress'].forEach(t => input.addEventListener(t, e => e.stopPropagation()));
	const row = el('div', 'ip-bands-row');
	const ok = el('button', '', 'Salvar'), reset = el('button', '', 'Padrão'), close = el('button', '', '×');
	row.append(ok, reset, close);
	const msg = el('small', '');
	box.append(input, row, msg);
	box.addEventListener('mousedown', e => e.stopPropagation());
	ok.addEventListener('click', () => {
		const b = parseBands(input.value);
		if (!b) { msg.textContent = 'Formato inválido.'; return; }
		prefs.bands = b; save(); box.remove(); refresh('inv'); refresh('st');
	});
	reset.addEventListener('click', () => { input.value = DEFAULT_BANDS.map(b => `${b.name} ${b.min}${b.max ? `-${b.max}` : '+'}`).join(', '); });
	close.addEventListener('click', () => box.remove());
	anchor.closest('#InventoryV3, #Storage')?.append(box);
	input.focus();
}

function controls(w, bar) {
	const use = select('ip-use', USE_OPTS, prefs[w].use, 'Mostrar só equipamentos que o personagem pode usar agora ou depois de evoluir');
	const group = select('ip-group', GROUP_OPTS, groupMode(w), 'Dividir o grid em seções (lembrado por aba' + (w === 'st' ? ' e por página' : '') + ')');
	const gear = el('button', 'ip-gear', '⚙');
	gear.title = 'Editar as faixas de nível';
	gear.hidden = groupMode(w) !== 'level';
	gear.addEventListener('mousedown', e => e.stopPropagation());
	gear.addEventListener('click', () => editBands(gear, w));
	use.addEventListener('change', () => { prefs[w].use = use.value; save(); refresh(w); });
	group.addEventListener('change', () => {
		const key = groupKey(w);
		if (group.value === 'none') delete prefs.groupBy[key]; else prefs.groupBy[key] = group.value;
		gear.hidden = group.value !== 'level';
		save(); refresh(w);
	});
	bar.append(use, group, gear);
}

const STYLE = `
:is(#InventoryV3, #Storage) .ip-use, :is(#InventoryV3, #Storage) .ip-group { height: 22px; max-width: 112px; border: 1px solid #b7c0d0; border-radius: 5px; background: #fff; color: #26354e; font: 11px Tahoma, Arial, sans-serif; }
:is(#InventoryV3, #Storage) .ip-gear, :is(#InventoryV3, #Storage) .ip-btn { height: 22px; padding: 0 6px; border: 1px solid #b7c0d0; border-radius: 5px; background: #f7f9fc; color: #384d73; font: 11px Tahoma, Arial, sans-serif; cursor: pointer; }
:is(#InventoryV3, #Storage) .ip-gear:hover, :is(#InventoryV3, #Storage) .ip-btn:hover { background: #e5ecfa; }
:is(#InventoryV3, #Storage) .ip-btn.confirm { background: #fff1c9; border-color: #c9a64a; color: #6b4d0c; font-weight: bold; }
:is(#InventoryV3, #Storage) .ip-gear[hidden] { display: none; }
:is(#InventoryV3, #Storage) .content.ip-grouped { background-image: none !important; grid-auto-rows: auto !important; align-content: start !important; }
:is(#InventoryV3, #Storage) .content.ip-grouped .slot { display: none !important; }
:is(#InventoryV3, #Storage) .ip-gh { grid-column: 1 / -1; display: flex; justify-content: space-between; align-items: center; height: 20px; margin: 4px 4px 1px 2px; padding: 0 6px; border-bottom: 1px solid #c3ccd9; color: #3a4d72; font: bold 11px Tahoma, Arial, sans-serif; cursor: pointer; user-select: none; }
:is(#InventoryV3, #Storage) .ip-gh span { color: #6b778d; font-weight: normal; }
:is(#InventoryV3, #Storage) .ip-gh:hover { background: #e3eaf6; }
:is(#InventoryV3, #Storage) .ip-gh.folded { opacity: .75; }
:is(#InventoryV3, #Storage) .item .ip-plus { position: absolute; right: 1px; top: 1px; padding: 0 2px; border-radius: 3px; background: #2f66c8; color: #fff; font: bold 8px/10px Tahoma, Arial, sans-serif; pointer-events: none; z-index: 2; }
:is(#InventoryV3, #Storage) .ip-bands { position: absolute; top: 70px; left: 10px; right: 10px; z-index: 110; padding: 10px; background: #f8faff; border: 1px solid #8a9ab5; border-radius: 7px; box-shadow: 0 6px 18px #0005; color: #26354e; font: 11px Tahoma, Arial, sans-serif; }
:is(#InventoryV3, #Storage) .ip-bands p { margin: 4px 0 6px; color: #5b6780; }
:is(#InventoryV3, #Storage) .ip-bands input { width: 100%; box-sizing: border-box; height: 24px; border: 1px solid #b7c0d0; border-radius: 5px; padding: 0 6px; }
:is(#InventoryV3, #Storage) .ip-bands-row { display: flex; gap: 6px; margin-top: 6px; }
:is(#InventoryV3, #Storage) .ip-bands-row button { height: 22px; border: 1px solid #b7c0d0; border-radius: 5px; background: #fff; cursor: pointer; }
:is(#InventoryV3, #Storage) .ip-bands small { color: #b0413e; }
#InventoryV3 .ip-area { display: none; position: absolute; top: 0; right: calc(100% + 6px); padding: 0 6px 6px; background: #e9ecf2; border: 1px solid #9aa5b8; border-radius: 10px; box-shadow: 0 10px 36px rgba(0, 0, 0, .35); color: #2b3140; font: 11px Tahoma, Arial, sans-serif; }
#InventoryV3.ip-area-on .ip-area { display: block; }
#InventoryV3 .ip-area-head { display: flex; align-items: center; gap: 6px; height: 30px; color: #7a5a1e; font-size: 12px; }
#InventoryV3 .ip-area-head b { flex: 1; }
#InventoryV3 .ip-area-head span { color: #6b778d; font-size: 10px; }
#InventoryV3 .ip-area-grid { display: grid; grid-auto-rows: 40px; background: #eef1f6; border-radius: 6px; }
#InventoryV3 .ip-cell { position: relative; width: 40px; height: 40px; box-sizing: border-box; background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Crect x='2' y='2' width='36' height='36' rx='5' fill='%23ffffff' fill-opacity='.45' stroke='%23c3ccd9'/%3E%3C/svg%3E"); }
#InventoryV3 .ip-cell .islot { margin: 2px; }
#InventoryV3 .ip-cell.ghost .islot { opacity: .35; }
#InventoryV3 .ip-cell .ip-zero { position: absolute; right: 4px; bottom: 2px; color: #b0413e; font: bold 10px Tahoma, Arial, sans-serif; text-shadow: 0 0 2px #fff; pointer-events: none; }
#InventoryV3 .ip-area-hint { max-width: 220px; margin: 5px 0 0; color: #6b778d; font-size: 10px; }
#InventoryV3 .ip-area-cfg { position: absolute; top: 32px; left: 6px; right: 6px; z-index: 110; display: flex; flex-direction: column; gap: 5px; padding: 9px; background: #f8faff; border: 1px solid #8a9ab5; border-radius: 7px; box-shadow: 0 6px 18px #0005; }
#InventoryV3 .ip-area-cfg input { width: 48px; margin-left: 4px; }
#InventoryV3 .ip-area-toggle { width: 24px; height: 24px; padding: 0; border: 1px solid #aeb8ca; border-radius: 5px; background: #f7f9fc; color: #384d73; font: 14px Arial; }
#InventoryV3 .ip-area-toggle:hover, #InventoryV3 .ip-area-toggle[aria-pressed="true"] { background: #dbe6f8; }
#InventoryV3 .inv-toolbar, #Storage .st-toolbar { flex-wrap: wrap !important; row-gap: 4px !important; height: auto !important; }
#InventoryV3 .inv-search, #Storage .st-search { flex: 1 1 110px !important; min-width: 90px !important; }
#InventoryV3 .footer .inv-tabweight { margin-left: auto !important; padding-right: 22px !important; }
#InventoryV3 .ip-sell { width: 24px; height: 24px; padding: 0; border: 1px solid #aeb8ca; border-radius: 5px; background: #f7f9fc; color: #9a7413; font: bold 14px Arial; }
#InventoryV3 .ip-sell:hover { background: #fdf3d6; }
#Storage .ip-st-countcell { margin-left: auto !important; justify-content: flex-end !important; padding-right: 22px !important; }
#Storage .footer tr:has(.filter-buttons) { display: none !important; }
#Storage .titlebar .ip-tb { flex: 0 0 auto; }
#Storage .ip-st-countcell .st-count { display: inline-block !important; }
#Storage .ip-st-sell { border-color: #c9a64a !important; background: #fff8e3 !important; color: #7a5a12 !important; font-weight: bold !important; }
#Storage .ip-st-sell:hover { background: #fdeec0 !important; }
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
		say(`Nada nesta aba da mochila que já exista na Kafra${p.missing.length ? ` (sem índice: ${p.missing.map(id => p.st.stPageName(id)).join(', ')} — use "Índice" na Kafra)` : ''}.`);
		return;
	}
	plan = p;
	const lines = [...p.byPage.entries()].map(([page, list]) => `${list.length} → ${p.st.stPageName(page)}`);
	btn.classList.add('confirm');
	btn.textContent = `Confirmar: ${p.total} ${p.total === 1 ? 'item' : 'itens'}`;
	btn.title = lines.join('\n') + (p.missing.length ? `\nSem índice: ${p.missing.map(id => p.st.stPageName(id)).join(', ')}` : '');
	say(`Guardar repetidos: ${lines.join(' · ')}. Clique de novo para confirmar.`);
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
const areaSave = () => { clearTimeout(areaSaveT); areaSaveT = setTimeout(() => { try { area().save(); } catch (_e) {} }, 300); };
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
function attachInventory(inventory) {
	comps.inv = inventory;
	const root = inventory.getRoot?.();
	if (!root || root.querySelector('.ip-sell')) return;
	style(root);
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
		controls('inv', bar);
		const qs = el('button', 'ip-btn ip-qs', 'Guardar repetidos');
		qs.title = QS_TITLE;
		qs.addEventListener('mousedown', e => e.stopPropagation());
		qs.addEventListener('click', () => quickStore(qs));
		bar.append(qs);
	}
	// peso da aba no rodapé, à direita (pedido do usuário)
	const weight = root.querySelector('#InventoryV3 .inv-tabweight'), footer = root.querySelector('#InventoryV3 .footer');
	if (weight && footer) { footer.style.display = 'flex'; footer.style.alignItems = 'center'; footer.append(weight); }
	attachArea(inventory, root);
}

function attachStorage(st) {
	comps.st = st;
	const root = st.getRoot?.();
	if (!root || root.querySelector('.ip-st-sell')) return;
	style(root);
	const bar = root.querySelector('#Storage .st-toolbar');
	if (!bar) return;
	controls('st', bar);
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
	syncControls('st');
}

const InventarioPlus = { attachInventory, attachStorage, useOk, groupSort, decorate, grouped, groupOf, prefs, renderArea, syncControls };
globalThis.__inventarioPlus = InventarioPlus;
export default InventarioPlus;
