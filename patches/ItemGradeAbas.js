/**
 * UI/Components/ItemGradeAbas/ItemGradeAbas.js — grade de itens PRONTA, só para ver: abas do inventário, busca, Ordenar, Agrupar e Filtros (#1848).
 * Para lista de itens por ID e quantidade (loot de missão, de caça, de baú). É a soma do ItemGrid (lógica), do ItemTile (slot de 48) e do
 * ItemCategory (abas da Mochila), com a parte que toda janela repetia.
 *
 *   import ItemGradeAbas from 'UI/Components/ItemGradeAbas/ItemGradeAbas.js';
 *   const grade = ItemGradeAbas.create({
 *     ctx: 'missao',                    // contexto do ItemGrid: um por janela (ordem, grupos, filtros e aba lembrados por ele)
 *     label: 'Itens da missão',         // título do diálogo de filtros
 *     host: () => elementoPosicionado,  // onde o diálogo de filtros abre
 *     state: (id, n) => ({ goal: .5 }), // opcional: estado a mais do ItemTile (meta, marcado, destaque...)
 *     note: (id, n) => 'Meta: 5',       // opcional: linha extra do tooltip
 *     empty: 'Nada ainda.',             // texto da lista vazia
 *   });
 *   caixa.append(grade.el);             // ocupa a altura que a caixa der; quem rola é a grade, a barra não sai do lugar
 *   grade.set([[909, 12], [4001, 1]]);  // [id, quantidade] na ordem que vale como "Ordem"; null = carregando
 *   grade.set(lista, outraCoisa);       // 2º parâmetro: de quem é a lista. Mudou (outra missão): redesenha já e volta ao topo
 *
 * Pode chamar `set` a cada poucos segundos: quantidade nova muda no mesmo slot. Item novo ou ordem nova só entram quando o mouse sai da grade
 * (como no SteadyList), para nada andar embaixo dele. Equipamento mostra ×N, porque aqui a conta é por ID. CSS: .ui-igrade no UiKit.css.
 * Instalado por scripts/mochila/item_grid.py. Doc: ro-source/UI-PADROES.md → "Grade de itens".
 */
import Preferences from 'Core/Preferences.js';
import ItemCategory, { CATEGORIES } from 'UI/Components/ItemCategory/ItemCategory.js';
import ItemGrid from 'UI/Components/ItemGrid/ItemGrid.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemTile from 'UI/Components/ItemTile/ItemTile.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';

const ABAS = [['all', 'Todos'], ...CATEGORIES.map(c => [c.id, c.label])];
const AMMO = 10;
const prefs = Preferences.get('ItemGradeAbas', { aba: {} }, 1.0);
if (!prefs.aba || typeof prefs.aba !== 'object') prefs.aba = {};
const plano = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** O que não muda de um ID: tipo, posição, aba e se o slot mostra ×N (equipamento) ou a quantidade. */
const fixos = new Map();
function fixo(id) {
	if (fixos.has(id)) return fixos.get(id);
	const type = ItemCategory.typeOf(id), location = ItemMeta.locationMask?.({ ITID: id }) || 0;
	const f = { type, location, aba: ItemCategory.categoryOf({ ITID: id, type, location }), nome: plano(itemName(id)), gear: !!ItemMeta.get(id)?.equip && type !== AMMO };
	if (f.nome) fixos.set(id, f);   // sem nome: a tabela do client ainda não chegou
	return f;
}

export function create({ ctx, label = 'Itens', host, state = () => null, note = () => '', empty = 'Nada ainda.' }) {
	const el = document.createElement('div');
	el.className = 'ui-igrade';
	el.innerHTML = `<div class="ui-tabs">${ABAS.map(([k, t]) => `<button type="button" data-aba="${k}" data-t="${t}">${t}</button>`).join('')}</div>
		<div class="ui-igrade-bar"><input type="text" placeholder="Procurar item" spellcheck="false"><span class="ui-igrade-n"></span></div>
		<div class="ui-panel ui-igrade-box"><div class="ui-igrade-g"></div></div>`;
	const $ = s => el.querySelector(s), box = $('.ui-igrade-box'), grid = $('.ui-igrade-g'), campo = $('input'), abas = [...el.querySelectorAll('[data-aba]')];
	let lista = null, dono, tela = '', pend = false, mouse = false;
	const slots = new Map();   // id -> slots dele na tela (o agrupar por classe pode repetir o item)
	const aba = () => (ABAS.some(a => a[0] === prefs.aba[ctx]) ? prefs.aba[ctx] : 'all');
	const qtd = id => lista?.find(e => e.key === id)?.item.count || 0;
	const estado = e => ({ count: e.item.count, copies: fixo(e.key).gear ? e.item.count : 0, ...state(e.key, e.item.count) });
	const visiveis = () => { const a = aba(), q = plano(campo.value).split(/\s+/).filter(Boolean); return (lista || []).filter(e => { const f = fixo(e.key); return (a === 'all' || f.aba === a) && q.every(x => f.nome.includes(x)); }); };

	function celula(e) {
		const slot = ItemTile.create(e.item, estado(e), { note: () => note(e.key, qtd(e.key)) });
		if (!slots.has(e.key)) slots.set(e.key, []);
		slots.get(e.key).push(slot);
		return slot;
	}
	function marcaAbas() {
		const tem = new Set((lista || []).map(e => fixo(e.key).aba)), a = aba();
		for (const b of abas) { b.classList.toggle('on', b.dataset.aba === a); b.classList.toggle('zero', !!lista && b.dataset.aba !== 'all' && !tem.has(b.dataset.aba)); }
	}
	const ordem = v => ItemGrid.sortList(v, ItemGrid.sortMode(ctx), e => e.item).map(e => e.key).join();
	function desenhar(topo = false) {
		const y = topo ? 0 : box.scrollTop, v = visiveis();
		pend = false;
		marcaAbas();
		slots.clear();
		tela = ordem(v);
		if (!lista) {
			ItemGrid.syncControls(ctx);
			grid.classList.remove('igrid-grouped');
			grid.replaceChildren(...Array.from({ length: 12 }, () => { const s = document.createElement('span'); s.className = 'ui-sk'; return s; }));
			$('.ui-igrade-n').textContent = '';
			return;
		}
		const r = ItemGrid.render(ctx, grid, v, { itemOf: e => e.item, keyOf: e => e.key, cell: celula,
			empty: () => (!lista.length ? empty : v.length ? 'Nenhum item passa nos filtros.' : campo.value.trim() ? 'Nenhum item com esse nome nesta aba.' : 'Nada desta aba.') });
		const n = r.shown;
		$('.ui-igrade-n').textContent = n === lista.length ? `${n} ${n === 1 ? 'item' : 'itens'}` : `${n} de ${lista.length}`;
		box.scrollTop = y;
	}
	function set(pares, de = dono) {
		const outro = de !== dono, antes = lista;
		dono = de;
		lista = pares && pares.map(([id, n]) => { const f = fixo(+id); return { key: +id, item: { ITID: +id, IsIdentified: 1, count: +n || 0, type: f.type, location: f.location } }; });
		if (outro || !antes || !lista) { if (outro || antes !== lista) desenhar(outro); return; }
		for (const e of lista) for (const s of slots.get(e.key) || []) ItemTile.dress(s, e.item, estado(e));   // quantidade nova no mesmo slot
		if (ordem(visiveis()) === tela) return;
		if (mouse && box.matches(':hover')) pend = true; else desenhar();
	}

	$('.ui-tabs').addEventListener('click', e => {
		const b = e.target.closest('[data-aba]');
		if (!b) return;
		if (b.dataset.aba === 'all') delete prefs.aba[ctx]; else prefs.aba[ctx] = b.dataset.aba;
		prefs.save?.();
		desenhar(true);
	});
	campo.addEventListener('input', () => desenhar(true));
	box.addEventListener('pointerenter', e => { mouse = e.pointerType === 'mouse'; });   // no toque o :hover fica preso: não segura a lista
	box.addEventListener('pointerleave', () => { mouse = false; if (pend) desenhar(); });
	ItemGrid.register(ctx, { label, host, affixes: false, refresh: () => desenhar(), groupKey: () => `${ctx}:${aba()}`, items: () => (lista || []).map(e => e.item) });
	UiTheme.search(campo);
	const barra = document.createElement('span');
	$('.ui-igrade-n').before(barra);
	ItemGrid.controls(ctx, barra, { sort: true });
	desenhar();
	return { el, set };
}

const ItemGradeAbas = { create };
export default ItemGradeAbas;
