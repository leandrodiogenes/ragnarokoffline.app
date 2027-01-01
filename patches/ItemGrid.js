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
 *         dock: true,                             // Filtros abre colado do lado de fora da janela (direita)
 *         dockLeft: () => px,                     // espaço já ocupado à esquerda, se precisar abrir desse lado
 *         refresh: () => redesenha a grade,
 *         groupKey: () => `wh:${aba}`,            // memória do agrupar (por aba/página)
 *         items: () => todos os itens da janela,  // contagem de afixos no diálogo
 *         affixes: false,                         // lista por ID, sem a cópia do item (#1848): Filtros sem a parte de afixos
 *         sortMode: () => ...,                    // só janelas nativas (ordem fica nelas)
 *         sortByKey: true,                        // ordem lembrada por groupKey (aba/depósito), não por janela
 *       });
 *       ItemGrid.controls('wh', barra, { sort: true });   // Ordenar + Agrupar + ⚙ + Filtros
 *       ItemGrid.controls('as', barra, { sort: true, tools: false });   // só o Ordenar (lista sem grade)
 *     Funções: passes(item, ctx) (filtros avançados), sortList, groupSort,
 *     decorate (cabeçalhos das seções), marketValue (#209), activeFilters, isPlain.
 *
 *  2. Desenho (só as janelas nossas; as nativas InventoryV3/StorageV3 desenham do
 *     jeito delas e chamam a lógica pelos ganchos do inventory_plus.py):
 *       ItemGrid.render('wh', grid, entradas, { itemOf, keyOf, cell, empty });
 *
 * Memória (Preferences 'InventarioPlus', a mesma de antes — nada se perde):
 *   groupBy[groupKey]  agrupar, por aba (Mochila `inv:<aba>`, Kafra `st:<página>:<aba>`,
 *                      Armazém `wh:<aba>`); sortBy[ctx] ordenar (grades nossas);
 *                      sortBy[groupKey] ordenar da Mochila e da Kafra, por aba/depósito (#263),
 *                      e das grades nossas com sortByKey (Auto Store, #383);
 *   filters[ctx]       filtros avançados, POR JANELA: { use, affixes[], affixMode, minTier, look };
 *                      look: '' | 'novo' | 'tem' = visual que o Armário ainda não tem / já tem (épico 69);
 *   view[ctx]          exibição, POR JANELA: { dim (#233: escurece em vez de ocultar),
 *                      split (#234: agrupar por classe repete o item em cada classe) };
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
import UiTheme from 'UI/Components/UiTheme/UiTheme.js'; // campo de busca único (#555)
import { compareNames } from 'UI/Components/UiTheme/NameSort.js';   // #1662: Nv 2 antes de Nv 10
// Preferências
// ---------------------------------------------------------------------------
export const DEFAULT_BANDS = [
	{ name: 'T1', min: 1, max: 30 }, { name: 'T2', min: 31, max: 60 }, { name: 'T3', min: 61, max: 99 },
	{ name: 'T4', min: 100, max: 150 }, { name: 'T5', min: 151, max: 199 }, { name: 'T6', min: 200, max: 0 },
];
const prefs = Preferences.get('InventarioPlus', {
	inv: { use: 'all', group: 'none' }, st: { use: 'all', group: 'none' }, groupBy: {},
	bands: DEFAULT_BANDS, folded: { inv: [], st: [] }, sortBy: {}, filters: {}, view: {},
}, 1.0);
const obj = v => v && typeof v === 'object' && !Array.isArray(v);
if (!Array.isArray(prefs.bands) || !prefs.bands.length) prefs.bands = DEFAULT_BANDS;
if (!obj(prefs.folded)) prefs.folded = { inv: [], st: [] };
if (!obj(prefs.groupBy)) prefs.groupBy = {};
if (!obj(prefs.sortBy)) prefs.sortBy = {};
if (!obj(prefs.filters)) prefs.filters = {};
if (!obj(prefs.view)) prefs.view = {};
let saveT = 0;
const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { prefs.save(); } catch (_e) {} }, 300); };

// minTier 5 = "Com afixo perfeito" (#294): valor no teto, de qualquer raridade (AffixRarity.isPerfect).
const PERFECT_TIER = 5;
/** Filtros avançados da janela (o "Uso" antigo de inv/st migra para cá). */
function filt(ctx) {
	let f = prefs.filters[ctx];
	if (!obj(f)) f = prefs.filters[ctx] = { use: prefs[ctx]?.use || 'all', affixes: [], affixMode: 'any', minTier: 0 };
	if (!['all', 'now', 'later'].includes(f.use)) f.use = 'all';
	if (!Array.isArray(f.affixes)) f.affixes = [];
	if (f.affixMode !== 'all') f.affixMode = 'any';
	if (!['novo', 'tem'].includes(f.look)) f.look = '';
	f.minTier = Math.max(0, Math.min(PERFECT_TIER, Number(f.minTier) || 0));
	return f;
}

/** Exibição da janela (#233, #234). "Limpar filtros" não mexe nela. */
function view(ctx) {
	let v = prefs.view[ctx];
	if (!obj(v)) v = prefs.view[ctx] = { dim: false, split: false };
	return v;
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
	if (f.minTier === PERFECT_TIER ? !opts.some(AffixRarity.isPerfect)
		: f.minTier && !opts.some(o => AffixRarity.tierOf(o) >= f.minTier)) return false;
	if (!f.affixes.length) return true;
	const have = new Set(opts.map(o => Number(o.index)));
	return f.affixMode === 'all' ? f.affixes.every(id => have.has(id)) : f.affixes.some(id => have.has(id));
}
/** Visual no Armário (épico 69): com o filtro ligado só sobram os itens com visual naquele estado. */
function lookOk(item, ctx) {
	const want = filt(ctx).look;
	return !want || !item || !globalThis.__armario?.data || globalThis.__armario.state(item) === want;
}
/** O item passa nos filtros avançados da janela? */
export function passes(item, ctx) { return useOk(item, ctx) && affixOk(item, ctx) && lookOk(item, ctx); }
/** #233: a grade desenha o item? (reprovado também aparece, escurecido, no modo Escurecer) */
export function draws(item, ctx) { return view(ctx).dim || passes(item, ctx); }
/** #233: escurece a célula de um item reprovado pelos filtros avançados. */
export function mark(node, item, ctx) { node?.classList.toggle('igrid-dim', view(ctx).dim && !passes(item, ctx)); }
/** Quantos filtros avançados estão ligados (0 = nenhum). */
export function activeFilters(ctx) {
	const f = filt(ctx);
	return (f.use !== 'all' ? 1 : 0) + (f.affixes.length ? 1 : 0) + (f.minTier ? 1 : 0) + (f.look ? 1 : 0);
}
function clearFilters(ctx) {
	const f = filt(ctx);
	f.use = 'all'; f.affixes = []; f.affixMode = 'any'; f.minTier = 0; f.look = '';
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

/** Onde a ordem da grade é guardada: por janela (padrão) ou por aba/depósito (sortByKey). */
const sortSlot = ctx => (info(ctx).sortByKey ? groupKey(ctx) : ctx);
export function sortMode(ctx) {
	const c = info(ctx);
	return (typeof c.sortMode === 'function' ? c.sortMode() : prefs.sortBy[sortSlot(ctx)]) || 'default';
}
function setSort(ctx, mode) {
	if (mode === 'default') delete prefs.sortBy[ctx]; else prefs.sortBy[ctx] = mode;
	save();
}

/**
 * #263: nas janelas nativas o seletor é delas e lê/grava `component[prop]`; aqui essa propriedade
 * passa a ser a ordem salva da aba (e do depósito) aberta, na mesma chave do agrupar.
 */
export function bindSort(ctx, component, prop) {
	Object.defineProperty(component, prop, {
		configurable: true,
		get: () => prefs.sortBy[groupKey(ctx)] || 'default',
		set: mode => setSort(groupKey(ctx), mode || 'default'),
	});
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
	rows.sort((a, b) => (val ? b.v - a.v : 0) || compareNames(a.n, b.n) || a.i - b.i);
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
/** Item com redução de nível que vale (afixo 500 e nível exigido)? */
const reduced = item => ItemMeta.levelReduction(item) > 0 && ItemMeta.requiredBase(item) > 0;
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
		// #248: com redução de nível (afixo 500) = seção própria logo abaixo do tier, do menor nível efetivo para o maior
		if (reduced(item)) return { key: `l:${b}r`, label: `${band.name} · nível reduzido`, order: b + 0.5, rank: ItemMeta.requiredLevel(item) };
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

/** Grupos em que o item aparece (o 1º é o principal). Mais de um só no modo "Repetir em cada classe" (#234). */
function groupsOf(item, mode, ctx) {
	const main = groupOf(item, mode);
	if (mode !== 'class' || !view(ctx).split || !main.extra) return [main];
	const mine = ItemMeta.playerFamily(), list = ItemMeta.families(item).list;
	const rest = ItemMeta.FAMILIES.filter(f => list.includes(f.key) && main.key !== `c:${f.key}` && !(main.key === 'c:mine' && f.key === mine))
		.map(f => ({ key: `c:${f.key}`, label: f.name, order: 2 + ItemMeta.FAMILIES.indexOf(f), extra: main.extra }));
	return [main, ...rest];
}

const lastGroups = new Map();   // ctx -> Map(chave do item -> { groups, i })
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
		const groups = groupsOf(itemOf(x), mode, ctx);
		map.set(keyOf(x), { groups, i });
		return { x, i, g: groups[0] };
	});
	rows.sort((a, b) => (a.g.order - b.g.order) || (a.g.sortLabel ? a.g.label.localeCompare(b.g.label) : 0) || ((a.g.rank || 0) - (b.g.rank || 0)) || (a.i - b.i));
	return rows.map(r => r.x);
}

// ---------------------------------------------------------------------------
// Cópias (#234): o mesmo item em mais de uma seção
// ---------------------------------------------------------------------------
// As janelas nativas só atualizam a 1ª célula `.item[data-index]` que acham (ícone
// que carrega depois, quantidade, remoção). As cópias delas são clones que espelham
// a célula original: um MutationObserver por grade repete nelas o que muda nela.
const mirrors = new WeakMap();   // content -> MutationObserver
function mirrorCopies(content, copiesOf) {
	mirrors.get(content)?.disconnect();   // descarta também o que estava pendente
	mirrors.delete(content);
	if (!copiesOf.size) return;
	const watch = new MutationObserver(records => {
		const touched = new Set();
		for (const r of records) {
			for (const n of r.removedNodes) {
				if (!copiesOf.has(n) || content.contains(n)) continue;
				copiesOf.get(n).forEach(c => c.remove());
				copiesOf.delete(n);
			}
			const node = r.target.nodeType === 1 ? r.target : r.target.parentElement;
			const cell = node?.closest('[data-ig-src]');
			if (cell && copiesOf.has(cell)) touched.add(cell);
		}
		for (const cell of touched) for (const copy of copiesOf.get(cell)) {
			copy.className = `${cell.className} igrid-copy`;   // o display (seção recolhida) é de cada uma
			copy.replaceChildren(...Array.from(cell.childNodes, n => n.cloneNode(true)));
		}
	});
	watch.observe(content, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'class'] });
	mirrors.set(content, watch);
}

/**
 * Depois de desenhar: cabeçalhos das seções (clique recolhe, lembrado), selo "+N"
 * e a barra ressincronizada. `nodes` = células na ordem; `keyOfNode` = a mesma
 * chave usada no groupSort; `copyOf(node)` monta outra célula do mesmo item (grades
 * nossas; sem ela a cópia é um clone espelhado, que serve às nativas).
 */
export function decorate(ctx, content, nodes, keyOfNode, copyOf) {
	if (!content) return;
	mirrors.get(content)?.disconnect();
	mirrors.delete(content);
	content.querySelectorAll('.igrid-gh, .igrid-plus, .igrid-copy').forEach(n => n.remove());
	const on = grouped(ctx);
	content.classList.toggle('igrid-grouped', on);
	syncControls(ctx);
	if (!on) return;
	const groups = lastGroups.get(ctx) || new Map();
	let cells = [];
	const copiesOf = new Map();   // célula -> cópias espelhadas
	for (const node of nodes) {
		if (node.parentNode !== content) continue;   // o item saiu desde o último desenho
		const hit = groups.get(keyOfNode(node)) || { groups: [OTHER], i: cells.length };
		const [main, ...rest] = hit.groups;
		if (main.extra > 0) {
			const plus = el('span', 'igrid-plus', `+${main.extra}`);
			node.append(plus);
		}
		cells.push({ node, g: main, i: hit.i });
		for (const g of rest) {
			const copy = copyOf ? copyOf(node) : node.cloneNode(true);
			copy.classList.add('igrid-copy');
			if (copyOf) copy.append(el('span', 'igrid-plus', `+${main.extra}`));
			else {
				if (!copiesOf.has(node)) copiesOf.set(node, []);
				copiesOf.get(node).push(copy);
				node.dataset.igSrc = '1';
				delete copy.dataset.igSrc;
			}
			cells.push({ node: copy, g, i: hit.i });
		}
	}
	if (cells.some(c => c.node.classList.contains('igrid-copy'))) {
		// a célula original fica na 1ª seção dela: é a 1ª no DOM, a que as nativas acham
		cells = cells.sort((a, b) => (a.g.order - b.g.order) || (a.i - b.i));
		content.append(...cells.map(c => c.node));
	}
	const sections = new Map();
	for (const c of cells) {
		if (!sections.has(c.g.key)) sections.set(c.g.key, { g: c.g, nodes: [] });
		sections.get(c.g.key).nodes.push(c.node);
	}
	for (const { g, nodes: list } of sections.values()) {
		const head = el('div', 'igrid-gh');
		const name = el('b'), dim = list.filter(n => n.classList.contains('igrid-dim')).length;
		head.append(name, el('span', '', dim ? `${list.length - dim}/${list.length}` : String(list.length)));
		const fold = () => {
			const hidden = (prefs.folded[ctx] || []).includes(g.key);
			head.classList.toggle('folded', hidden);
			name.textContent = `${hidden ? '▸' : '▾'} ${g.label}`;
			head.title = hidden ? 'Mostrar a seção' : 'Recolher a seção';
			for (const n of list) n.style.display = hidden ? 'none' : '';
		};
		head.addEventListener('mousedown', e => e.stopPropagation());
		head.addEventListener('click', () => {
			const keys = new Set(prefs.folded[ctx] || []);
			if (keys.has(g.key)) keys.delete(g.key); else keys.add(g.key);
			prefs.folded[ctx] = [...keys];
			save();
			fold();
		});
		list[0].before(head);
		fold();
	}
	mirrorCopies(content, copiesOf);
}

// ---------------------------------------------------------------------------
// Desenho das grades nossas
// ---------------------------------------------------------------------------
/** Sem ordem, grupo nem filtro: a janela pode desenhar a grade "crua" (ex.: Caixa com espaços vazios). */
export function isPlain(ctx) { return sortMode(ctx) === 'default' && !grouped(ctx) && !activeFilters(ctx); }

/**
 * Filtra (avançado), ordena, agrupa e desenha. `entries` já vem com a busca/aba da
 * janela aplicadas. `cell(entry)` monta a célula (eventos da janela ficam nela).
 * Devolve { shown, total, hidden } (hidden = escondidos pelos filtros avançados; 0 no Escurecer).
 */
export function render(ctx, grid, entries, { itemOf = e => e.item ?? e, keyOf = e => e.key, cell, empty } = {}) {
	const key = e => String(keyOf(e));
	const kept = entries.filter(e => draws(itemOf(e), ctx));   // #233: no Escurecer, todos
	const list = groupSort(sortList(kept, sortMode(ctx), itemOf), ctx, { itemOf, keyOf: key });
	grid.replaceChildren();
	if (!list.length) {
		const text = typeof empty === 'function' ? empty({ total: entries.length, hidden: entries.length - kept.length })
			: (empty || (entries.length ? 'Nenhum item passa nos filtros.' : 'Vazio.'));
		const n = el('div', 'igrid-empty', text);
		n.style.gridColumn = '1 / -1';
		grid.append(n);
	}
	const entryOf = new Map();
	const build = e => {
		const n = cell(e);
		n.dataset.igKey = key(e);
		mark(n, itemOf(e), ctx);
		return n;
	};
	const nodes = list.map(e => {
		const n = build(e);
		entryOf.set(n, e);
		grid.append(n);
		return n;
	});
	decorate(ctx, grid, nodes, n => n.dataset.igKey, n => build(entryOf.get(n)));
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
export function controls(ctx, bar, { sort = false, tools = true } = {}) {
	const c = info(ctx);
	const theme = c.theme === 'dark' ? ' igrid-dark' : '';
	style(bar);
	const box = el('span', 'igrid-bar' + theme);
	if (sort) {
		const s = select('igrid-ctl igrid-sort', SORT_OPTS, sortMode(ctx), 'Ordenar (Mercado = preço base do Mercado Central)');
		s.addEventListener('change', () => { setSort(sortSlot(ctx), s.value); refresh(ctx); });
		box.append(s);
		c.sortEl = s;
	}
	if (!tools) {   // só o Ordenar (lista que não é grade: sem agrupar nem filtros)
		bar.append(box);
		syncControls(ctx);
		return box;
	}
	const group = select('igrid-ctl igrid-group', GROUP_OPTS, groupMode(ctx), 'Dividir a grade em seções (lembrado por aba)');
	const gear = button('igrid-ctl igrid-gear', '⚙', 'Editar as faixas de nível');
	const filter = button('igrid-ctl igrid-filter', '', c.affixes === false ? 'Filtros avançados: uso e visuais' : 'Filtros avançados: uso e afixos');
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
	itemsChanged(ctx);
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
let dialog = null;   // { node, ctx, recount? }
let recountT = 0;
/** Os itens da janela mudaram (outra página, item novo...): o diálogo de filtros aberto reconta os afixos. */
export function itemsChanged(ctx) {
	if (dialog?.ctx !== ctx || !dialog.recount) return;
	clearTimeout(recountT);
	recountT = setTimeout(() => { if (dialog?.ctx === ctx) dialog.recount?.(); }, 80);
}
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
const DOCK_W = 360, DOCK_GAP = 6;
/**
 * Lado em que o painel cabe fora da janela: 'right', 'left' ou '' (nenhum: abre por
 * cima da janela). `left` conta o que já está colado à esquerda (painel Organizar).
 */
function dockSide(c, host) {
	const r = host.getBoundingClientRect();
	const scale = host.offsetWidth ? r.width / host.offsetWidth : 1;
	const need = (DOCK_W + DOCK_GAP) * scale;
	if (r.right + need <= window.innerWidth) return 'right';
	return r.left - (c.dockLeft?.() || 0) * scale >= need ? 'left' : '';
}
function openDialog(ctx, title, cls, dock = false) {
	closeDialog();
	const c = info(ctx);
	const host = c.host?.();
	if (!host) return null;
	style(host);
	const side = dock && c.dock ? dockSide(c, host) : '';
	const over = el('div', `igrid-over${c.theme === 'dark' ? ' igrid-dark' : ''}${side ? ` igrid-dock igrid-dock-${side}` : ''}`);
	if (side === 'left') over.style.right = `calc(100% + ${DOCK_GAP + (c.dockLeft?.() || 0)}px)`;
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
const LOOK_OPTS = [['', 'Todos'], ['novo', 'Visual novo'], ['tem', 'Já no Armário']];
const TIER_OPTS = [[0, 'Qualquer'], [2, 'Incomum ou melhor'], [3, 'Raro ou melhor'], [4, 'Só Épico'], [PERFECT_TIER, 'Com afixo perfeito']];

/** Diálogo de filtros avançados da janela (Exibição + Uso + afixos). As mudanças valem na hora. */
export function openFilters(ctx) {
	const c = info(ctx);
	// colado à janela o botão continua à mostra: clicar de novo fecha
	const open = dialog?.ctx === ctx && dialog.node.isConnected && dialog.node.classList.contains('igrid-dock');
	if (open && dialog.node.querySelector('.igrid-filters')) { closeDialog(); return; }
	const panel = openDialog(ctx, `Filtros avançados — ${c.label}`, 'igrid-filters', true);
	if (!panel) return;
	const f = filt(ctx);
	const changed = () => { save(); syncControls(ctx); refresh(ctx); };

	// Exibição (#233, #234): por janela; "Limpar filtros" não mexe
	const v = view(ctx);
	const viewBox = el('section', 'igrid-sec');
	viewBox.append(el('h4', '', 'Exibição'));
	const choice = (label, key, names, hint) => {
		const seg = el('div', 'igrid-seg');
		const btns = names.map((text, i) => {
			const b = button('igrid-btn', text);
			b.classList.toggle('on', !!v[key] === !!i);
			b.addEventListener('click', () => { v[key] = !!i; btns.forEach(x => x.classList.toggle('on', x === b)); changed(); });
			return b;
		});
		seg.append(...btns);
		viewBox.append(el('p', 'igrid-hint', `${label}${hint}`), seg);
	};
	choice('Itens fora do filtro', 'dim', ['Ocultar', 'Escurecer'], ' (a busca e as abas sempre ocultam)');
	choice('Agrupar por classe', 'split', ['Item uma vez', 'Repetir em cada classe'], ' (o "+N" diz a quantas outras classes o item serve)');

	// Uso (equipamentos)
	const useBox = el('section', 'igrid-sec');
	useBox.append(el('h4', '', 'Uso'), el('p', 'igrid-hint', 'Filtra só equipamentos. "Poderei usar" inclui as classes futuras do personagem, em qualquer nível.'));
	const seg = el('div', 'igrid-seg');
	const segBtns = USE_OPTS.map(([v, label]) => {
		const b = button('igrid-btn', label);
		b.addEventListener('click', () => { f.use = v; segBtns.forEach(x => x.classList.toggle('on', x === b)); changed(); });
		b.classList.toggle('on', f.use === v);
		return b;
	});
	seg.append(...segBtns);
	useBox.append(seg);

	// Armário de visuais (épico 69)
	const lookBox = el('section', 'igrid-sec');
	lookBox.append(el('h4', '', 'Armário de visuais'), el('p', 'igrid-hint', 'Mostra só chapéus e capas. "Já no Armário": cópias que você pode vender sem perder o visual.'));
	const lookSeg = el('div', 'igrid-seg');
	const lookBtns = LOOK_OPTS.map(([v, label]) => {
		const b = button('igrid-btn', label);
		b.addEventListener('click', () => { f.look = v; lookBtns.forEach(x => x.classList.toggle('on', x === b)); changed(); });
		b.classList.toggle('on', f.look === v);
		return b;
	});
	lookSeg.append(...lookBtns);
	lookBox.append(lookSeg);

	// Afixos
	const affBox = el('section', 'igrid-sec');
	affBox.append(el('h4', '', 'Afixos'));
	const opts = el('div', 'igrid-row');
	const mode = select('igrid-ctl', [['any', 'Tem qualquer um dos marcados'], ['all', 'Tem todos os marcados']], f.affixMode, 'Como combinar os afixos marcados');
	mode.addEventListener('change', () => { f.affixMode = mode.value; changed(); });
	const tier = select('igrid-ctl', TIER_OPTS.map(([v, l]) => [String(v), `Raridade: ${l}`]), String(f.minTier), 'Só itens com pelo menos um afixo desta raridade (Perfeito: valor no teto, qualquer raridade)');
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
	findRow.append(UiTheme.search(find), allLbl);
	const list = el('div', 'igrid-afflist');
	affBox.append(opts, findRow, list);

	// contagem: quantos itens da janela têm cada afixo
	const countAffixes = () => {
		const out = new Map();
		for (const it of c.items?.() || []) {
			for (const id of new Set(AffixRarity.affixesOf(it).map(o => Number(o.index)))) out.set(id, (out.get(id) || 0) + 1);
		}
		return out;
	};
	let counts = countAffixes();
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
	dialog.recount = () => {
		const now = countAffixes();
		if (now.size === counts.size && [...now].every(([id, n]) => counts.get(id) === n)) return;   // igual: não mexe na lista
		counts = now;
		const top = list.scrollTop;
		drawList();
		list.scrollTop = top;
	};

	const foot = el('div', 'igrid-row igrid-foot');
	const clear = button('igrid-btn', 'Limpar filtros');
	const close = button('igrid-btn primary', 'Fechar');
	clear.addEventListener('click', () => {
		clearFilters(ctx); syncControls(ctx); refresh(ctx);
		mode.value = 'any'; tier.value = '0';
		segBtns.forEach((b, i) => b.classList.toggle('on', i === 0));
		lookBtns.forEach((b, i) => b.classList.toggle('on', i === 0));
		drawList();
	});
	close.addEventListener('click', closeDialog);
	foot.append(clear, close);
	panel.append(viewBox, useBox, lookBox, ...(c.affixes === false ? [] : [affBox]), foot);
}

// ---------------------------------------------------------------------------
// Estilo (uma vez por raiz: as janelas vivem em Shadow DOM). Tema claro por
// padrão; as variáveis --ig-* seguem o tema global (épico 33); a opção theme do register não muda mais nada.
// ---------------------------------------------------------------------------
const STYLE = `
.igrid-bar { display: inline-flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.igrid-ctl { height: 22px; box-sizing: border-box; border: 1px solid var(--ig-bd); border-radius: min(5px, var(--ui-r-max, 99px)); background: var(--ig-bg); color: var(--ig-fg); font: calc(var(--ui-fs) - 2px) var(--ui-font); }
select.igrid-ctl { max-width: 120px; padding: 0 2px; }
button.igrid-ctl { padding: 0 6px; background: var(--ig-btn); color: var(--ig-btnfg); cursor: pointer; }
button.igrid-ctl:hover { background: var(--ig-hover); }
.igrid-gear[hidden] { display: none; }
.igrid-filter { display: inline-flex; align-items: center; gap: 4px; }
.igrid-filter em { font-style: normal; font-weight: bold; }
.igrid-filter.on { border-color: var(--ig-accent); background: var(--ig-on); }
.igrid-filter.on em { min-width: 14px; height: 14px; border-radius: 7px; background: var(--ig-accent); color: var(--ig-accentfg); font-size: calc(var(--ui-fs) - 4px); line-height: 14px; text-align: center; }
:host, :root { --ig-bg: var(--ui-field); --ig-bd: var(--ui-line-2); --ig-fg: var(--ui-tx); --ig-btn: var(--ui-btn-bg); --ig-btnfg: var(--ui-tx); --ig-hover: var(--ui-tile-h); --ig-accent: var(--ui-ac); --ig-accentfg: var(--ui-on-ac); --ig-on: var(--ui-ac-soft); --ig-panel: var(--ui-bg); --ig-line: var(--ui-line); --ig-muted: var(--ui-tx-3); --ig-head: var(--ui-tx-2); --ig-headbg: var(--ui-tile-h); }
.igrid-grouped { background-image: none !important; grid-auto-rows: auto !important; align-content: start !important; }
.igrid-grouped .slot { display: none !important; }
/* Mochila/Kafra nativas: o CSS delas desenha os espaços vazios no fundo com !important e ID */
:is(#InventoryV3, #Storage) .content.igrid-grouped { background-image: none !important; grid-auto-rows: auto !important; align-content: start !important; }
:is(#InventoryV3, #Storage) .content.igrid-grouped .slot { display: none !important; }
.igrid-gh { grid-column: 1 / -1; display: flex; justify-content: space-between; align-items: center; height: 20px; margin: 4px 4px 1px 2px; padding: 0 6px; border-bottom: 1px solid var(--ig-line); color: var(--ig-head); font: bold calc(var(--ui-fs) - 2px) var(--ui-font); cursor: pointer; user-select: none; }
.igrid-gh span { color: var(--ig-muted); font-weight: normal; }
.igrid-gh:hover { background: var(--ig-headbg); }
.igrid-gh.folded { opacity: .75; }
.igrid-dim { opacity: .3 !important; filter: grayscale(1) !important; }
.igrid-dim:hover { opacity: 1 !important; filter: none !important; }
/* "+N" (#234): no meio à direita, na altura da grade do ItemBadges e acima das bolinhas de afixo */
.igrid-plus { position: absolute; right: 1px; top: calc(50% - 3px); min-width: 12px; height: 12px; box-sizing: border-box; padding: 0 1px; border: 1px solid #000; border-radius: 3px; background: linear-gradient(#4f8cf0, #2353a8); color: #fff; font: bold calc(var(--ui-fs) - 5px)/10px var(--ui-font); text-align: center; text-shadow: 0 1px 0 #0008; pointer-events: none; z-index: 3; } /* tema:amostra (selo sobre o ícone, igual nos dois temas) */
.igrid-empty { padding: 14px 10px; color: var(--ig-muted); font: calc(var(--ui-fs) - 1px) var(--ui-font); }
.igrid-over { position: absolute; inset: 0; z-index: 110; display: flex; align-items: flex-start; justify-content: center; padding-top: 8px; background: var(--ui-scrim); border-radius: inherit; }
.igrid-panel { display: flex; flex-direction: column; gap: 6px; width: min(360px, calc(100% - 16px)); max-height: calc(100% - 16px); box-sizing: border-box; padding: 10px; overflow: auto; background: var(--ig-panel); border: 1px solid var(--ig-bd2); border-radius: min(8px, var(--ui-r-max, 99px)); box-shadow: 0 8px 26px #0006; color: var(--ig-fg); font: calc(var(--ui-fs) - 2px) var(--ui-font); }
.igrid-dock { inset: auto; top: 0; padding: 0; background: none; border-radius: 0; }
.igrid-dock-right { left: calc(100% + 6px); }
.igrid-dock .igrid-panel { width: 360px; max-height: min(640px, 90vh); }
.igrid-panel > * { flex-shrink: 0; }
.igrid-phead { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: calc(var(--ui-fs) - 1px); }
.igrid-x { width: 22px; height: 22px; padding: 0; border: 0; border-radius: min(4px, var(--ui-r-max, 99px)); background: transparent; color: inherit; font: calc(var(--ui-fs) + 3px) var(--ui-font); cursor: pointer; }
.igrid-x:hover { background: var(--ig-hover); }
.igrid-sec { display: flex; flex-direction: column; gap: 5px; min-height: 0; padding-top: 6px; border-top: 1px solid var(--ig-line); }
.igrid-sec h4 { margin: 0; font-size: calc(var(--ui-fs) - 2px); color: var(--ig-head); }
.igrid-hint { margin: 0; color: var(--ig-muted); font-size: calc(var(--ui-fs) - 3px); }
.igrid-err { color: var(--ui-bad); }
.igrid-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.igrid-row select.igrid-ctl { flex: 1 1 140px; max-width: none; }
.igrid-input { flex: 1 1 120px; min-width: 0; height: 24px; box-sizing: border-box; padding: 0 6px; border: 1px solid var(--ig-bd); border-radius: min(5px, var(--ui-r-max, 99px)); background: var(--ig-bg); color: var(--ig-fg); font: calc(var(--ui-fs) - 2px) var(--ui-font); user-select: text; }
.igrid-btn { height: 22px; padding: 0 8px; border: 1px solid var(--ig-bd); border-radius: min(5px, var(--ui-r-max, 99px)); background: var(--ig-btn); color: var(--ig-btnfg); font: calc(var(--ui-fs) - 2px) var(--ui-font); cursor: pointer; }
.igrid-btn:hover { background: var(--ig-hover); }
.igrid-btn.on, .igrid-btn.primary { border-color: var(--ig-accent); background: var(--ig-on); font-weight: bold; }
.igrid-seg { display: flex; gap: 4px; }
.igrid-seg .igrid-btn { flex: 1; }
.igrid-check { display: inline-flex; align-items: center; gap: 3px; white-space: nowrap; cursor: pointer; }
.igrid-afflist { min-height: 60px; max-height: 220px; overflow: auto; border: 1px solid var(--ig-line); border-radius: min(5px, var(--ui-r-max, 99px)); background: var(--ig-bg); }
.igrid-aff { display: flex; align-items: center; gap: 5px; padding: 2px 6px; cursor: pointer; }
.igrid-aff:hover { background: var(--ig-hover); }
.igrid-aff.on { background: var(--ig-on); }
.igrid-aff input { margin: 0; }
.igrid-dot { flex: 0 0 8px; width: 8px; height: 8px; border-radius: 50%; box-shadow: 0 0 0 1px #0004; }
.igrid-affname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-shadow: 0 0 1px #0007; }
.igrid-aff em { font-style: normal; color: var(--ig-muted); }
.igrid-foot { justify-content: flex-end; padding-top: 6px; border-top: 1px solid var(--ig-line); }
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
	register, controls, syncControls, render, decorate, passes, draws, mark, itemsChanged, activeFilters, isPlain, sortList, sortMode, bindSort, groupSort,
	groupOf, grouped, groupMode, groupKey, marketValue, wantMarket, openFilters, editBands, closeDialog, affixName, style,
	prefs, SORT_OPTS, GROUP_OPTS, DEFAULT_BANDS,
};
globalThis.__itemGrid = ItemGrid;
export default ItemGrid;
