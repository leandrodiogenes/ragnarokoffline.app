/**
 * UI/Components/ItemGrid/ItemGrid.js — PADRÃO ÚNICO das grades de item (#164, épico 17).
 *
 * Toda grade de item (Mochila, Kafra, Armazém do Mercado, Caixa, Lixeira...) usa
 * este módulo para ordenar, agrupar, filtrar e lembrar as escolhas. Duas camadas:
 *
 *  1. Lógica (todas as grades). A janela registra um CONTEXTO e recebe o resto:
 *       ItemGrid.register('wh', {
 *         label: 'Armazém do Mercado',           // título do diálogo de filtros
 *         theme: 'dark',                          // 'light' (padrão) ou 'dark'
 *         host: () => elemento posicionado onde os diálogos abrem,
 *         refresh: () => redesenha a grade,
 *         groupKey: () => `wh:${aba}`,            // memória do agrupar (por aba/página)
 *         items: () => todos os itens da janela,  // contagem de afixos no diálogo
 *         sortMode: () => ...,                    // só janelas nativas (ordem fica nelas)
 *       });
 *       ItemGrid.controls('wh', barra, { sort: true });   // Ordenar + Agrupar + ⚙ + Filtros
 *     Funções: passes(item, ctx) (filtros avançados), sortList, groupSort,
 *     decorate (cabeçalhos das seções), marketValue (#209), activeFilters, isPlain.
 *
 *  2. Desenho (só as janelas nossas; as nativas InventoryV3/StorageV3 desenham do
 *     jeito delas e chamam a lógica pelos ganchos do inventory_plus.py):
 *       ItemGrid.render('wh', grid, entradas, { itemOf, keyOf, cell, empty });
 *
 * Memória (Preferences 'InventarioPlus', a mesma de antes — nada se perde):
 *   groupBy[groupKey]  agrupar, por aba (Mochila `inv:<aba>`, Kafra `st:<página>:<aba>`,
 *                      Armazém `wh:<aba>`); sortBy[ctx] ordenar (só grades nossas);
 *   filters[ctx]       filtros avançados, POR JANELA: { use, affixes[], affixMode, minTier };
 *   folded[ctx]        seções recolhidas; bands  faixas de nível (todas as grades).
 *
 * Doc e checklist de grade nova: ro-source/UI-PADROES.md → "Grade de itens".
 * Instalado por scripts/mochila/item_grid.py.
 */
import Preferences from 'Core/Preferences.js';
import DB from 'DB/DBManager.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import AffixRarity from 'UI/Components/AffixRarity/AffixRarity.js';
import MarketPrices from 'UI/Components/MarketPrices/MarketPrices.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';

// ---------------------------------------------------------------------------
// Preferências
// ---------------------------------------------------------------------------
export const DEFAULT_BANDS = [
	{ name: 'T1', min: 1, max: 30 }, { name: 'T2', min: 31, max: 60 }, { name: 'T3', min: 61, max: 99 },
	{ name: 'T4', min: 100, max: 150 }, { name: 'T5', min: 151, max: 199 }, { name: 'T6', min: 200, max: 0 },
];
const prefs = Preferences.get('InventarioPlus', {
	inv: { use: 'all', group: 'none' }, st: { use: 'all', group: 'none' }, groupBy: {},
	bands: DEFAULT_BANDS, folded: { inv: [], st: [] }, sortBy: {}, filters: {},
}, 1.0);
const obj = v => v && typeof v === 'object' && !Array.isArray(v);
if (!Array.isArray(prefs.bands) || !prefs.bands.length) prefs.bands = DEFAULT_BANDS;
if (!obj(prefs.folded)) prefs.folded = { inv: [], st: [] };
if (!obj(prefs.groupBy)) prefs.groupBy = {};
if (!obj(prefs.sortBy)) prefs.sortBy = {};
if (!obj(prefs.filters)) prefs.filters = {};
let saveT = 0;
const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { prefs.save(); } catch (_e) {} }, 300); };

/** Filtros avançados da janela (o "Uso" antigo de inv/st migra para cá). */
function filt(ctx) {
	let f = prefs.filters[ctx];
	if (!obj(f)) f = prefs.filters[ctx] = { use: prefs[ctx]?.use || 'all', affixes: [], affixMode: 'any', minTier: 0 };
	if (!['all', 'now', 'later'].includes(f.use)) f.use = 'all';
	if (!Array.isArray(f.affixes)) f.affixes = [];
	if (f.affixMode !== 'all') f.affixMode = 'any';
	f.minTier = Math.max(0, Math.min(4, Number(f.minTier) || 0));
	return f;
}

// ---------------------------------------------------------------------------
// Contextos
// ---------------------------------------------------------------------------
const ctxs = new Map();
const BASE = { label: 'Itens', theme: 'light', refresh() {}, host: () => null, items: () => [] };
function info(ctx) {
	if (!ctxs.has(ctx)) ctxs.set(ctx, Object.assign({}, BASE, { groupKey: () => ctx }));
	return ctxs.get(ctx);
}
/** Registra (ou atualiza) uma grade. Chamar de novo só troca as funções passadas. */
export function register(ctx, opts) {
	Object.assign(info(ctx), opts || {});
	return info(ctx);
}
function refresh(ctx) { try { info(ctx).refresh?.(); } catch (e) { console.error('[ItemGrid]', e); } }

// ---------------------------------------------------------------------------
// Filtros avançados (Uso + afixos)
// ---------------------------------------------------------------------------
function useOk(item, ctx) {
	const mode = filt(ctx).use;
	if (mode === 'all' || !item) return true;
	const ok = mode === 'now' ? ItemMeta.canEquipNow(item) : ItemMeta.canEquipLater(item);
	return ok !== false;   // não-equipamento (null) sempre passa
}
function affixOk(item, ctx) {
	const f = filt(ctx);
	if (!f.affixes.length && !f.minTier) return true;
	const opts = AffixRarity.affixesOf(item);
	if (f.minTier && !opts.some(o => AffixRarity.tierOf(o) >= f.minTier)) return false;
	if (!f.affixes.length) return true;
	const have = new Set(opts.map(o => Number(o.index)));
	return f.affixMode === 'all' ? f.affixes.every(id => have.has(id)) : f.affixes.some(id => have.has(id));
}
/** O item passa nos filtros avançados da janela? */
export function passes(item, ctx) { return useOk(item, ctx) && affixOk(item, ctx); }
/** Quantos filtros avançados estão ligados (0 = nenhum). */
export function activeFilters(ctx) {
	const f = filt(ctx);
	return (f.use !== 'all' ? 1 : 0) + (f.affixes.length ? 1 : 0) + (f.minTier ? 1 : 0);
}
function clearFilters(ctx) {
	const f = filt(ctx);
	f.use = 'all'; f.affixes = []; f.affixMode = 'any'; f.minTier = 0;
	save();
}

/** Nome legível de um afixo (id de opção), sem os códigos de cor do jogo. */
export function affixName(id) {
	let text = '';
	try { text = String(DB.getOptionName(id) || ''); } catch (_e) { text = ''; }
	text = text.replace(/\^[0-9a-fA-F]{6}/g, '').replace(/%d/g, 'N').replace(/%%/g, '%').replace(/\s+/g, ' ').trim();
	return text || `Opção #${id}`;
}

// ---------------------------------------------------------------------------
// Ordenar
// ---------------------------------------------------------------------------
export const SORT_OPTS = [
	['default', 'Ordem'], ['name', 'Nome'], ['type', 'Tipo'], ['amount', 'Qtd'], ['weight', 'Peso'],
	['level', 'Nível'], ['npc', 'Valor NPC'], ['npcunit', 'Valor NPC (un.)'],
	['market', 'Mercado'], ['marketunit', 'Mercado (un.)'],
];
/**
 * Valor de mercado para ordenar (#209): preço base × quantidade ('market') ou por
 * unidade ('marketunit'). Sem preço ainda = -1 (vai para o fim) e o preço é pedido;
 * quando chega, as grades com essa ordem se redesenham sozinhas.
 */
export function marketValue(item, mode) {
	const id = Number(item?.ITID) || 0;
	const p = MarketPrices.price(id);
	if (p === undefined) { MarketPrices.want([id]); return -1; }
	return mode === 'marketunit' ? p : p * (item.count || 1);
}
/** Pede de uma vez os preços de uma lista (antes de ordenar). */
export function wantMarket(list, itemOf = x => x) { MarketPrices.want((list || []).map(x => itemOf(x)?.ITID)); }

export function sortMode(ctx) {
	const c = info(ctx);
	return (typeof c.sortMode === 'function' ? c.sortMode() : prefs.sortBy[ctx]) || 'default';
}
function setSort(ctx, mode) {
	if (mode === 'default') delete prefs.sortBy[ctx]; else prefs.sortBy[ctx] = mode;
	save();
}

/** Ordena uma cópia; 'default' mantém a ordem recebida. Empate: nome, depois a ordem original. */
export function sortList(list, mode, itemOf = x => x) {
	if (!mode || mode === 'default') return list.slice();
	if (mode === 'market' || mode === 'marketunit') wantMarket(list, itemOf);
	const VAL = {
		amount: it => it.count || 1,
		weight: it => (ItemMeta.weight(it) || 0) * (it.count || 1),
		level: it => globalThis.__itemSlot?.requiredLevel?.(it) || 0,
		npc: it => ItemMeta.sellPrice(it) * (it.count || 1),
		npcunit: it => ItemMeta.sellPrice(it),
		market: it => marketValue(it, 'market'),
		marketunit: it => marketValue(it, 'marketunit'),
		type: it => -(Number(it.type) || 0),   // tipo crescente
	};
	const rows = list.map((x, i) => {
		const it = itemOf(x) || {};
		return { x, i, it, n: String(itemName(it) || '').toLowerCase() };
	});
	const val = VAL[mode];
	if (val) for (const r of rows) r.v = Number(val(r.it)) || 0;
	rows.sort((a, b) => (val ? b.v - a.v : 0) || a.n.localeCompare(b.n) || a.i - b.i);
	return rows.map(r => r.x);
}

// quando chegam preços, quem está ordenado por mercado redesenha
MarketPrices.onChange(() => {
	for (const ctx of ctxs.keys()) {
		if (!/^market/.test(sortMode(ctx))) continue;
		if (info(ctx).host?.()?.isConnected === false) continue;   // janela fechada: redesenha ao abrir
		refresh(ctx);
	}
});

// ---------------------------------------------------------------------------
// Agrupar (#172)
// ---------------------------------------------------------------------------
export const GROUP_OPTS = [['none', 'Sem grupos'], ['level', 'Agrupar: nível'], ['slot', 'Agrupar: slot'], ['type', 'Agrupar: tipo'],
	['class', 'Agrupar: classe'], ['npc', 'Agrupar: preço NPC']];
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
export function groupOf(item, mode) {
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

const lastGroups = new Map();   // ctx -> Map(chave do item -> grupo)
export function groupKey(ctx) { return info(ctx).groupKey(); }
export function groupMode(ctx) { return prefs.groupBy[groupKey(ctx)] || 'none'; }
export function grouped(ctx) { return groupMode(ctx) !== 'none'; }

/** Ordena (estável) por grupo, mantendo a ordem escolhida dentro de cada grupo. */
export function groupSort(list, ctx, { itemOf = x => x, keyOf = x => x.index } = {}) {
	const mode = groupMode(ctx);
	const map = new Map();
	lastGroups.set(ctx, map);
	if (mode === 'none') return list;
	const rows = list.map((x, i) => {
		const g = groupOf(itemOf(x), mode);
		map.set(keyOf(x), g);
		return { x, i, g };
	});
	rows.sort((a, b) => (a.g.order - b.g.order) || (a.g.sortLabel ? a.g.label.localeCompare(b.g.label) : 0) || (a.i - b.i));
	return rows.map(r => r.x);
}

/**
 * Depois de desenhar: cabeçalhos das seções (clique recolhe, lembrado), selo "+N"
 * e a barra ressincronizada. `nodes` = células na ordem; `keyOfNode` = a mesma
 * chave usada no groupSort.
 */
export function decorate(ctx, content, nodes, keyOfNode) {
	if (!content) return;
	content.querySelectorAll('.igrid-gh, .igrid-plus').forEach(n => n.remove());
	const on = grouped(ctx);
	content.classList.toggle('igrid-grouped', on);
	syncControls(ctx);
	if (!on) return;
	const groups = lastGroups.get(ctx) || new Map();
	const folded = new Set(prefs.folded[ctx] || []);
	const counts = new Map();
	for (const node of nodes) {
		const g = groups.get(keyOfNode(node));
		if (g) counts.set(g.key, (counts.get(g.key) || 0) + 1);
	}
	let lastKey = null;
	for (const node of nodes) {
		const g = groups.get(keyOfNode(node)) || OTHER;
		const hidden = folded.has(g.key);
		node.style.display = hidden ? 'none' : '';
		if (g.key !== lastKey) {
			lastKey = g.key;
			const head = el('div', 'igrid-gh' + (hidden ? ' folded' : ''));
			head.append(el('b', '', `${hidden ? '▸' : '▾'} ${g.label}`), el('span', '', String(counts.get(g.key) || 0)));
			head.title = hidden ? 'Mostrar a seção' : 'Recolher a seção';
			head.addEventListener('mousedown', e => e.stopPropagation());
			head.addEventListener('click', () => {
				const list = new Set(prefs.folded[ctx] || []);
				if (list.has(g.key)) list.delete(g.key); else list.add(g.key);
				prefs.folded[ctx] = [...list];
				save();
				decorate(ctx, content, nodes, keyOfNode);
			});
			node.before(head);
		}
		if (g.extra > 0 && !hidden) {
			const plus = el('span', 'igrid-plus', `+${g.extra}`);
			plus.title = `Também serve a mais ${g.extra} ${g.extra === 1 ? 'família' : 'famílias'} de classe`;
			node.append(plus);
		}
	}
}

// ---------------------------------------------------------------------------
// Desenho das grades nossas
// ---------------------------------------------------------------------------
/** Sem ordem, grupo nem filtro: a janela pode desenhar a grade "crua" (ex.: Caixa com espaços vazios). */
export function isPlain(ctx) { return sortMode(ctx) === 'default' && !grouped(ctx) && !activeFilters(ctx); }

/**
 * Filtra (avançado), ordena, agrupa e desenha. `entries` já vem com a busca/aba da
 * janela aplicadas. `cell(entry)` monta a célula (eventos da janela ficam nela).
 * Devolve { shown, total, hidden } (hidden = escondidos pelos filtros avançados).
 */
export function render(ctx, grid, entries, { itemOf = e => e.item ?? e, keyOf = e => e.key, cell, empty } = {}) {
	const key = e => String(keyOf(e));
	const kept = entries.filter(e => passes(itemOf(e), ctx));
	const list = groupSort(sortList(kept, sortMode(ctx), itemOf), ctx, { itemOf, keyOf: key });
	grid.replaceChildren();
	if (!list.length) {
		const text = typeof empty === 'function' ? empty({ total: entries.length, hidden: entries.length - kept.length })
			: (empty || (entries.length ? 'Nenhum item passa nos filtros.' : 'Vazio.'));
		const n = el('div', 'igrid-empty', text);
		n.style.gridColumn = '1 / -1';
		grid.append(n);
	}
	const nodes = list.map(e => {
		const n = cell(e);
		n.dataset.igKey = key(e);
		grid.append(n);
		return n;
	});
	decorate(ctx, grid, nodes, n => n.dataset.igKey);
	if (!nodes.length) syncControls(ctx);
	return { shown: list.length, total: entries.length, hidden: entries.length - kept.length };
}

// ---------------------------------------------------------------------------
// Barra: Ordenar, Agrupar, ⚙ faixas, Filtros
// ---------------------------------------------------------------------------
function el(tag, cls, text) {
	const n = document.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined) n.textContent = text;
	return n;
}
const stopKeys = node => ['keydown', 'keyup', 'keypress'].forEach(t => node.addEventListener(t, e => {
	e.stopPropagation();
	if (t === 'keydown' && e.key === 'Escape') closeDialog();
}));
function select(cls, opts, value, title) {
	const s = el('select', cls);
	s.title = title;
	for (const [v, label] of opts) { const o = el('option', '', label); o.value = v; s.append(o); }
	s.value = value;
	stopKeys(s);
	s.addEventListener('mousedown', e => e.stopPropagation());
	return s;
}
function button(cls, text, title) {
	const b = el('button', cls, text);
	b.type = 'button';
	if (title) b.title = title;
	b.addEventListener('mousedown', e => e.stopPropagation());
	return b;
}

/**
 * Põe os controles padrão na barra da janela. `sort: true` inclui o Ordenar (grades
 * nossas; as nativas têm o seletor delas com as mesmas opções).
 */
export function controls(ctx, bar, { sort = false } = {}) {
	const c = info(ctx);
	const theme = c.theme === 'dark' ? ' igrid-dark' : '';
	style(bar);
	const box = el('span', 'igrid-bar' + theme);
	if (sort) {
		const s = select('igrid-ctl igrid-sort', SORT_OPTS, sortMode(ctx), 'Ordenar (Mercado = preço base do Mercado Central)');
		s.addEventListener('change', () => { setSort(ctx, s.value); refresh(ctx); });
		box.append(s);
		c.sortEl = s;
	}
	const group = select('igrid-ctl igrid-group', GROUP_OPTS, groupMode(ctx), 'Dividir a grade em seções (lembrado por aba)');
	const gear = button('igrid-ctl igrid-gear', '⚙', 'Editar as faixas de nível');
	const filter = button('igrid-ctl igrid-filter', '', 'Filtros avançados: uso e afixos');
	filter.append(el('span', '', 'Filtros'), el('em', 'igrid-fcount'));
	group.addEventListener('change', () => {
		const key = groupKey(ctx);
		if (group.value === 'none') delete prefs.groupBy[key]; else prefs.groupBy[key] = group.value;
		save(); refresh(ctx); syncControls(ctx);
	});
	gear.addEventListener('click', () => editBands(ctx));
	filter.addEventListener('click', () => openFilters(ctx));
	box.append(group, gear, filter);
	bar.append(box);
	c.groupEl = group; c.gearEl = gear; c.filterEl = filter;
	syncControls(ctx);
	return box;
}

/** A aba/página mudou ou um filtro mudou: a barra mostra o estado guardado. */
export function syncControls(ctx) {
	const c = info(ctx);
	const mode = groupMode(ctx);
	if (c.groupEl && c.groupEl.value !== mode) c.groupEl.value = mode;
	if (c.gearEl) c.gearEl.hidden = mode !== 'level';
	if (c.sortEl && typeof c.sortMode !== 'function' && c.sortEl.value !== sortMode(ctx)) c.sortEl.value = sortMode(ctx);
	if (c.filterEl) {
		const n = activeFilters(ctx);
		c.filterEl.classList.toggle('on', n > 0);
		c.filterEl.querySelector('.igrid-fcount').textContent = n ? String(n) : '';
	}
}

// ---------------------------------------------------------------------------
// Diálogos (z-index >= 100, dentro da janela; Esc fecha o diálogo primeiro)
// ---------------------------------------------------------------------------
let dialog = null;   // { node, ctx }
function onEsc(e) {
	if (e.key !== 'Escape' || !dialog) return;
	if (!dialog.node.isConnected) { closeDialog(); return; }   // a janela fechou com o diálogo aberto
	e.preventDefault();
	e.stopImmediatePropagation();
	closeDialog();
}
export function closeDialog() {
	if (!dialog) return;
	dialog.node.remove();
	dialog = null;
	window.removeEventListener('keydown', onEsc, true);
}
function openDialog(ctx, title, cls) {
	closeDialog();
	const c = info(ctx);
	const host = c.host?.();
	if (!host) return null;
	style(host);
	const over = el('div', `igrid-over${c.theme === 'dark' ? ' igrid-dark' : ''}`);
	const panel = el('div', `igrid-panel ${cls || ''}`);
	const head = el('div', 'igrid-phead');
	const close = button('igrid-x', '×', 'Fechar (Esc)');
	close.addEventListener('click', closeDialog);
	head.append(el('b', '', title), close);
	panel.append(head);
	over.append(panel);
	over.addEventListener('mousedown', e => { e.stopPropagation(); if (e.target === over) closeDialog(); });
	over.addEventListener('wheel', e => e.stopPropagation());
	// Esc com o foco dentro do diálogo (evento que não sai do Shadow DOM também fecha)
	over.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeDialog(); } });
	host.append(over);
	dialog = { node: over, ctx };
	window.addEventListener('keydown', onEsc, true);
	return panel;
}

function bandsText(bands) { return bands.map(b => `${b.name} ${b.min}${b.max ? `-${b.max}` : '+'}`).join(', '); }
function parseBands(text) {
	const out = [];
	for (const part of String(text).split(',')) {
		const m = /^\s*(\S+)\s+(\d+)\s*(?:-\s*(\d+)|\+)\s*$/.exec(part);
		if (!m) return null;
		out.push({ name: m[1].slice(0, 8), min: +m[2], max: m[3] ? +m[3] : 0 });
	}
	return out.length ? out : null;
}
/** ⚙ do agrupar por nível: as faixas valem para todas as grades. */
export function editBands(ctx) {
	const panel = openDialog(ctx, 'Faixas de nível', 'igrid-bands');
	if (!panel) return;
	panel.append(el('p', 'igrid-hint', 'Nome, mínimo e máximo, separados por vírgula. Ex.: T1 1-30, T6 200+. Vale para todas as grades.'));
	const input = el('input', 'igrid-input');
	input.value = bandsText(prefs.bands);
	stopKeys(input);
	const msg = el('small', 'igrid-err');
	const row = el('div', 'igrid-row');
	const ok = button('igrid-btn primary', 'Salvar'), reset = button('igrid-btn', 'Padrão');
	row.append(ok, reset);
	panel.append(input, row, msg);
	ok.addEventListener('click', () => {
		const b = parseBands(input.value);
		if (!b) { msg.textContent = 'Formato inválido.'; return; }
		prefs.bands = b; save(); closeDialog();
		for (const k of ctxs.keys()) if (groupMode(k) === 'level') refresh(k);
	});
	reset.addEventListener('click', () => { input.value = bandsText(DEFAULT_BANDS); });
	input.focus();
}

const USE_OPTS = [['all', 'Todos'], ['now', 'Posso usar'], ['later', 'Poderei usar']];
const TIER_OPTS = [[0, 'Qualquer'], [2, 'Incomum ou melhor'], [3, 'Raro ou melhor'], [4, 'Só Épico']];

/** Diálogo de filtros avançados da janela (Uso + afixos). As mudanças valem na hora. */
export function openFilters(ctx) {
	const c = info(ctx);
	const panel = openDialog(ctx, `Filtros avançados — ${c.label}`, 'igrid-filters');
	if (!panel) return;
	const f = filt(ctx);
	const changed = () => { save(); syncControls(ctx); refresh(ctx); };

	// Uso (equipamentos)
	const useBox = el('section', 'igrid-sec');
	useBox.append(el('h4', '', 'Uso'), el('p', 'igrid-hint', 'Esconde só equipamentos. "Poderei usar" inclui as classes futuras do personagem, em qualquer nível.'));
	const seg = el('div', 'igrid-seg');
	const segBtns = USE_OPTS.map(([v, label]) => {
		const b = button('igrid-btn', label);
		b.addEventListener('click', () => { f.use = v; segBtns.forEach(x => x.classList.toggle('on', x === b)); changed(); });
		b.classList.toggle('on', f.use === v);
		return b;
	});
	seg.append(...segBtns);
	useBox.append(seg);

	// Afixos
	const affBox = el('section', 'igrid-sec');
	affBox.append(el('h4', '', 'Afixos'));
	const opts = el('div', 'igrid-row');
	const mode = select('igrid-ctl', [['any', 'Tem qualquer um dos marcados'], ['all', 'Tem todos os marcados']], f.affixMode, 'Como combinar os afixos marcados');
	mode.addEventListener('change', () => { f.affixMode = mode.value; changed(); });
	const tier = select('igrid-ctl', TIER_OPTS.map(([v, l]) => [String(v), `Raridade: ${l}`]), String(f.minTier), 'Só itens com pelo menos um afixo desta raridade');
	tier.addEventListener('change', () => { f.minTier = Number(tier.value) || 0; changed(); });
	opts.append(mode, tier);
	const findRow = el('div', 'igrid-row');
	const find = el('input', 'igrid-input');
	find.placeholder = 'Procurar afixo...';
	find.spellcheck = false;
	stopKeys(find);
	const allLbl = el('label', 'igrid-check');
	const all = el('input');
	all.type = 'checkbox';
	allLbl.append(all, document.createTextNode('Todos os conhecidos'));
	allLbl.title = 'Mostrar também afixos que nenhum item desta janela tem';
	findRow.append(find, allLbl);
	const list = el('div', 'igrid-afflist');
	affBox.append(opts, findRow, list);

	// contagem: quantos itens da janela têm cada afixo
	const counts = new Map();
	for (const it of c.items?.() || []) {
		const seen = new Set();
		for (const o of AffixRarity.affixesOf(it)) {
			const id = Number(o.index);
			if (seen.has(id)) continue;
			seen.add(id);
			counts.set(id, (counts.get(id) || 0) + 1);
		}
	}
	const names = new Map();
	const nameOf = id => { if (!names.has(id)) names.set(id, affixName(id)); return names.get(id); };
	function drawList() {
		const q = find.value.trim().toLowerCase();
		const ids = new Set([...counts.keys(), ...f.affixes]);
		if (all.checked) for (const k of Object.keys(AffixRarity.META || {})) ids.add(Number(k));
		const chosen = new Set(f.affixes);
		const rows = [...ids].filter(id => id > 0 && (!q || nameOf(id).toLowerCase().includes(q) || String(id) === q))
			.sort((a, b) => (chosen.has(b) - chosen.has(a)) || ((counts.get(b) || 0) - (counts.get(a) || 0)) || nameOf(a).localeCompare(nameOf(b)));
		list.replaceChildren();
		if (!rows.length) list.append(el('p', 'igrid-hint', counts.size || all.checked ? 'Nenhum afixo com esse nome.' : 'Nenhum item desta janela tem afixo. Marque "Todos os conhecidos" para ver a lista inteira.'));
		for (const id of rows.slice(0, 400)) {
			const row = el('label', 'igrid-aff' + (chosen.has(id) ? ' on' : ''));
			const box = el('input');
			box.type = 'checkbox';
			box.checked = chosen.has(id);
			const t = AffixRarity.tierOf(id);
			const dot = el('i', 'igrid-dot');
			dot.style.background = `var(--affix-t${t})`;
			const name = el('span', 'igrid-affname', nameOf(id));
			name.style.color = t ? `var(--affix-t${t})` : '';
			name.title = `${nameOf(id)} (opção #${id}${t ? ` · ${AffixRarity.nameOf(t)}` : ''})`;
			row.append(box, dot, name, el('em', '', counts.has(id) ? String(counts.get(id)) : ''));
			box.addEventListener('change', () => {
				const set = new Set(f.affixes);
				if (box.checked) set.add(id); else set.delete(id);
				f.affixes = [...set];
				row.classList.toggle('on', box.checked);
				changed();
			});
			list.append(row);
		}
	}
	find.addEventListener('input', drawList);
	all.addEventListener('change', drawList);
	drawList();

	const foot = el('div', 'igrid-row igrid-foot');
	const clear = button('igrid-btn', 'Limpar filtros');
	const close = button('igrid-btn primary', 'Fechar');
	clear.addEventListener('click', () => {
		clearFilters(ctx); syncControls(ctx); refresh(ctx);
		mode.value = 'any'; tier.value = '0';
		segBtns.forEach((b, i) => b.classList.toggle('on', i === 0));
		drawList();
	});
	close.addEventListener('click', closeDialog);
	foot.append(clear, close);
	panel.append(useBox, affBox, foot);
}

// ---------------------------------------------------------------------------
// Estilo (uma vez por raiz: as janelas vivem em Shadow DOM). Tema claro por
// padrão; `.igrid-dark` troca as variáveis.
// ---------------------------------------------------------------------------
const STYLE = `
.igrid-bar { display: inline-flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.igrid-ctl { height: 22px; box-sizing: border-box; border: 1px solid var(--ig-bd, #b7c0d0); border-radius: 5px; background: var(--ig-bg, #fff); color: var(--ig-fg, #26354e); font: 11px Tahoma, Arial, sans-serif; }
select.igrid-ctl { max-width: 120px; padding: 0 2px; }
button.igrid-ctl { padding: 0 6px; background: var(--ig-btn, #f7f9fc); color: var(--ig-btnfg, #384d73); cursor: pointer; }
button.igrid-ctl:hover { background: var(--ig-hover, #e5ecfa); }
.igrid-gear[hidden] { display: none; }
.igrid-filter { display: inline-flex; align-items: center; gap: 4px; }
.igrid-filter em { font-style: normal; font-weight: bold; }
.igrid-filter.on { border-color: var(--ig-accent, #2f66c8); background: var(--ig-on, #dbe6f8); }
.igrid-filter.on em { min-width: 14px; height: 14px; border-radius: 7px; background: var(--ig-accent, #2f66c8); color: var(--ig-accentfg, #fff); font-size: 9px; line-height: 14px; text-align: center; }
.igrid-dark { --ig-bg: #12161c; --ig-bd: #4b4a46; --ig-fg: #eee6d4; --ig-btn: #2b2a27; --ig-btnfg: #f3e5c5; --ig-hover: #3a3833; --ig-accent: #c9a35a; --ig-accentfg: #1a1408; --ig-on: #3a3326; --ig-panel: #1b1f26; --ig-line: #3a3d44; --ig-muted: #9a9384; --ig-head: #e9d5a6; --ig-headbg: #2d323a; }
.igrid-grouped { background-image: none !important; grid-auto-rows: auto !important; align-content: start !important; }
.igrid-grouped .slot { display: none !important; }
/* Mochila/Kafra nativas: o CSS delas desenha os espaços vazios no fundo com !important e ID */
:is(#InventoryV3, #Storage) .content.igrid-grouped { background-image: none !important; grid-auto-rows: auto !important; align-content: start !important; }
:is(#InventoryV3, #Storage) .content.igrid-grouped .slot { display: none !important; }
.igrid-gh { grid-column: 1 / -1; display: flex; justify-content: space-between; align-items: center; height: 20px; margin: 4px 4px 1px 2px; padding: 0 6px; border-bottom: 1px solid var(--ig-line, #c3ccd9); color: var(--ig-head, #3a4d72); font: bold 11px Tahoma, Arial, sans-serif; cursor: pointer; user-select: none; }
.igrid-gh span { color: var(--ig-muted, #6b778d); font-weight: normal; }
.igrid-gh:hover { background: var(--ig-headbg, #e3eaf6); }
.igrid-gh.folded { opacity: .75; }
.igrid-plus { position: absolute; right: 1px; top: 1px; padding: 0 2px; border-radius: 3px; background: #2f66c8; color: #fff; font: bold 8px/10px Tahoma, Arial, sans-serif; pointer-events: none; z-index: 2; }
.igrid-empty { padding: 14px 10px; color: var(--ig-muted, #6b778d); font: 12px Tahoma, Arial, sans-serif; }
.igrid-over { position: absolute; inset: 0; z-index: 110; display: flex; align-items: flex-start; justify-content: center; padding-top: 8px; background: rgba(15, 20, 30, .25); border-radius: inherit; }
.igrid-panel { display: flex; flex-direction: column; gap: 6px; width: min(360px, calc(100% - 16px)); max-height: calc(100% - 16px); box-sizing: border-box; padding: 10px; overflow: auto; background: var(--ig-panel, #f8faff); border: 1px solid var(--ig-bd2, #8a9ab5); border-radius: 8px; box-shadow: 0 8px 26px #0006; color: var(--ig-fg, #26354e); font: 11px Tahoma, Arial, sans-serif; }
.igrid-panel > * { flex-shrink: 0; }
.igrid-phead { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; }
.igrid-x { width: 22px; height: 22px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: inherit; font: 16px Arial; cursor: pointer; }
.igrid-x:hover { background: var(--ig-hover, #e5ecfa); }
.igrid-sec { display: flex; flex-direction: column; gap: 5px; min-height: 0; padding-top: 6px; border-top: 1px solid var(--ig-line, #d3dae6); }
.igrid-sec h4 { margin: 0; font-size: 11px; color: var(--ig-head, #3a4d72); }
.igrid-hint { margin: 0; color: var(--ig-muted, #5b6780); font-size: 10px; }
.igrid-err { color: #b0413e; }
.igrid-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.igrid-row select.igrid-ctl { flex: 1 1 140px; max-width: none; }
.igrid-input { flex: 1 1 120px; min-width: 0; height: 24px; box-sizing: border-box; padding: 0 6px; border: 1px solid var(--ig-bd, #b7c0d0); border-radius: 5px; background: var(--ig-bg, #fff); color: var(--ig-fg, #26354e); font: 11px Tahoma, Arial, sans-serif; user-select: text; }
.igrid-btn { height: 22px; padding: 0 8px; border: 1px solid var(--ig-bd, #b7c0d0); border-radius: 5px; background: var(--ig-btn, #fff); color: var(--ig-btnfg, #26354e); font: 11px Tahoma, Arial, sans-serif; cursor: pointer; }
.igrid-btn:hover { background: var(--ig-hover, #e5ecfa); }
.igrid-btn.on, .igrid-btn.primary { border-color: var(--ig-accent, #2f66c8); background: var(--ig-on, #dbe6f8); font-weight: bold; }
.igrid-seg { display: flex; gap: 4px; }
.igrid-seg .igrid-btn { flex: 1; }
.igrid-check { display: inline-flex; align-items: center; gap: 3px; white-space: nowrap; cursor: pointer; }
.igrid-afflist { min-height: 60px; max-height: 220px; overflow: auto; border: 1px solid var(--ig-line, #d3dae6); border-radius: 5px; background: var(--ig-bg, #fff); }
.igrid-aff { display: flex; align-items: center; gap: 5px; padding: 2px 6px; cursor: pointer; }
.igrid-aff:hover { background: var(--ig-hover, #eef3fb); }
.igrid-aff.on { background: var(--ig-on, #e3ecfb); }
.igrid-aff input { margin: 0; }
.igrid-dot { flex: 0 0 8px; width: 8px; height: 8px; border-radius: 50%; box-shadow: 0 0 0 1px #0004; }
.igrid-affname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-shadow: 0 0 1px #0007; }
.igrid-aff em { font-style: normal; color: var(--ig-muted, #6b778d); }
.igrid-foot { justify-content: flex-end; padding-top: 6px; border-top: 1px solid var(--ig-line, #d3dae6); }
.igrid-bands .igrid-input { flex: none; width: 100%; }
`;
/**
 * Põe o CSS uma vez na raiz certa. Aceita ShadowRoot, Document ou um elemento: um
 * elemento ainda fora da página (getRootNode() = ele mesmo) recebe o <style> dentro
 * dele, que vale quando ele entrar no shadow root (pegadinha "slot montado fora da página").
 */
export function style(root) {
	let target = root;
	if (target?.nodeType === 1) {
		const r = target.getRootNode?.();
		if (r && (r.nodeType === 11 || r.nodeType === 9)) target = r;
	}
	if (target?.nodeType === 9) target = target.head;
	if (!target) target = document.head;
	if (target.querySelector?.('style[data-igrid]')) return;
	const node = document.createElement('style');
	node.dataset.igrid = '1';
	node.textContent = STYLE;
	target.append(node);
}

const ItemGrid = {
	register, controls, syncControls, render, decorate, passes, activeFilters, isPlain, sortList, sortMode, groupSort,
	groupOf, grouped, groupMode, groupKey, marketValue, wantMarket, openFilters, editBands, closeDialog, affixName, style,
	prefs, SORT_OPTS, GROUP_OPTS, DEFAULT_BANDS,
};
globalThis.__itemGrid = ItemGrid;
export default ItemGrid;
