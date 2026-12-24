/**
 * ItemPicker — escolher vários itens entre todos os do servidor: busca por nome ou ID, tipo (as abas da Mochila) e o preço no NPC de cada um.
 * Irmão do MobPicker (monstros). Nasceu no "Adicionar item…" da aba Drops do Editor de monstros (#1046).
 *
 *   box.innerHTML = ItemPicker.HTML + ...;          // dentro de um .ui-dialog da janela; a CSS da janela soma ItemPicker.CSS
 *   const pick = ItemPicker.attach(box, { taken: id => 'já cai: 5%', changed: chosen => ... });
 *   // opcionais: algo à direita de cada linha e filtros próprios, que podem depender de dado que ainda vai chegar
 *   attach(box, { side: id => elemento, filters: [['', 'Todos'], ['x', 'Só os X', id => bool]], filter: 'x', filtered: v => ... })
 *   attach(box, { one: true })                      // um item só: marcar outro troca (produto de uma receita, #1189)
 *   pick.ready()                                    // o dado chegou: liga o filtro e preenche o que já está na tela (o lugar é reservado)
 *   pick.chosen                                     // Set de ids; pick.refresh() relê `taken`; pick.focus()
 */
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { CATEGORIES, categoryOf } from 'UI/Components/ItemCategory/ItemCategory.js';
import ItemEditLive from './ItemEditLive.js';

const STEP = 200;   // linhas por vez; o resto entra ao rolar
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = n => Number(n).toLocaleString('pt-BR');
const lower = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const slotItem = id => ({ ITID: id, IsIdentified: 1 });
export const nameOf = id => itemName(id) || `#${id}`;

export const CSS = `
.ip-flt{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;flex:none}
.ip-flt .ui-search{flex:1;min-width:180px}
.ip-list{flex:1;min-height:0;overflow:auto;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-well)}
.ip-row{display:flex;align-items:center;gap:8px;padding:2px 10px;height:44px;box-sizing:border-box;cursor:pointer;content-visibility:auto;contain-intrinsic-size:auto 44px}
.ip-row:hover{background:var(--ui-tile-h)}
.ip-row.on{background:var(--ui-sel);box-shadow:inset 3px 0 0 var(--ui-ac)}
.ip-row.has{cursor:default;opacity:.6}
.ip-row .mk{width:16px;flex:none;text-align:center;color:var(--ui-ac)}
.ip-row .ph{width:36px;height:36px;flex:none}
.ip-row .t{flex:1;min-width:0}
.ip-row b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ip-row small,.ip-row .r{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ip-row .sd{width:212px;flex:none;display:flex;gap:3px;justify-content:flex-end;align-items:center}
.ip-row .r{width:130px;flex:none;text-align:right;font-variant-numeric:tabular-nums}
.ip-chips{display:flex;gap:4px;align-items:center;flex:none;height:32px;overflow-x:auto;overflow-y:hidden}
.ip-chips .ui-chip{flex:none}
.ip-chips .ui-chip .x{cursor:pointer;margin-left:5px;color:var(--ui-tx-3)}
`;
export const HTML = `<div class="ip-flt"><input class="ip-q" data-ui-search placeholder="Nome ou ID do item">
		<span class="ui-select"><select class="ip-cat" title="Tipo"><option value="">Todos os tipos</option>${CATEGORIES.map(c => `<option value="${c.id}">${c.label}</option>`).join('')}</select></span>
		<span class="hint ip-cnt">&nbsp;</span></div>
	<div class="ip-list"></div><div class="ip-chips"></div>`;

const names = new Map();   // id → nome dobrado, para a busca não refazer 32 mil a cada tecla
if (typeof window !== 'undefined') ItemEditLive.onChange(ids => ids.forEach(id => names.delete(id)));
const folded = id => { let n = names.get(id); if (n === undefined) names.set(id, (n = lower(nameOf(id)))); return n; };

/** Liga o escolhedor num elemento que já tem o HTML acima. `taken(id)`: texto de quem não pode ser marcado ('' = pode). */
export function attach(box, { taken = () => '', changed = () => {}, side = null, filters = null, filter = '', filtered = () => {}, one = false } = {}) {
	const q = s => box.querySelector(s), list = q('.ip-list'), chosen = new Set();
	let hits = [], out = 0, timer = 0, loaded = !side && !filters;
	if (filters) q('.ip-cat').parentElement.insertAdjacentHTML('afterend', `<span class="ui-select"><select class="ip-ext" title="Mostrar só" disabled>${filters.map(([v, t]) => `<option value="${v}"${v === filter ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></span>`);
	/** Preenche a direita da linha; só das que já apareceram (com o ícone do item). */
	const fillSide = row => { const el = row.querySelector('.sd'); if (el && loaded && !el.childElementCount) { const got = side(Number(row.dataset.id)); if (got) el.append(got); } };
	const lazy = new IntersectionObserver(entries => {
		for (const e of entries) {
			if (!e.isIntersecting) continue;
			lazy.unobserve(e.target);
			const row = e.target.closest('.ip-row');
			e.target.replaceWith(ItemSlot.create(slotItem(Number(e.target.dataset.id)), { info: false }));
			if (side) fillSide(row);
		}
	}, { root: list, rootMargin: '200px' });
	const draw = () => {
		const part = hits.slice(out, out + STEP);
		list.insertAdjacentHTML('beforeend', part.map(id => {
			const has = taken(id), on = chosen.has(id), sell = ItemMeta.sellPrice(id);
			return `<div class="ip-row${on ? ' on' : ''}${has ? ' has' : ''}" data-id="${id}"><span class="mk">${on ? '✓' : ''}</span><span class="ph" data-id="${id}"></span>
				<div class="t"><b>${esc(nameOf(id))}</b><small>#${id} · ${esc(ItemMeta.typeText(id) || 'tipo desconhecido')}</small></div>${side ? '<span class="sd"></span>' : ''}<span class="r">${esc(has) || (sell ? `${num(sell)} z no NPC` : '')}</span></div>`;
		}).join(''));
		out += part.length;
		list.querySelectorAll('.ph').forEach(p => lazy.observe(p));
	};
	const marks = () => {
		for (const r of list.querySelectorAll('.ip-row')) { const on = chosen.has(Number(r.dataset.id)); r.classList.toggle('on', on); r.querySelector('.mk').textContent = on ? '✓' : ''; }
		q('.ip-chips').innerHTML = [...chosen].slice(0, 60).map(id => `<span class="ui-chip on">${esc(nameOf(id))}<span class="x" data-x="${id}" title="Desmarcar">✕</span></span>`).join('')
			+ (chosen.size > 60 ? `<span class="hint">e mais ${chosen.size - 60}</span>` : '') || `<span class="hint">${one ? 'Clique no item da lista.' : 'Clique nos itens da lista para marcar quantos quiser.'}</span>`;
		q('.ip-cnt').textContent = `${num(hits.length)} no filtro · ${num(chosen.size)} ${chosen.size === 1 ? 'marcado' : 'marcados'}`;
		changed(chosen);
	};
	const find = () => {
		const text = lower(q('.ip-q').value.trim()), cat = q('.ip-cat').value, byId = /^\d+$/.test(text), ext = loaded && filters?.find(f => f[0] === q('.ip-ext').value)?.[2];
		hits = ItemMeta.ids().filter(id => (byId ? String(id).startsWith(text) : !text || folded(id).includes(text)) && (!cat || categoryOf(id) === cat) && ItemEditLive.stateOf(id) !== 0 && (!ext || ext(id))).sort((a, b) => a - b);
		out = 0;
		lazy.disconnect();
		list.replaceChildren();
		list.scrollTop = 0;
		if (hits.length) draw();
		else list.innerHTML = '<div class="ui-empty">Nenhum item com esse filtro.</div>';
		marks();
	};
	list.addEventListener('scroll', () => { if (out < hits.length && list.scrollTop + list.clientHeight > list.scrollHeight - 400) draw(); });
	q('.ip-q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(find, 150); });
	q('.ip-cat').addEventListener('change', find);
	q('.ip-ext')?.addEventListener('change', e => { filtered(e.target.value); find(); });
	box.addEventListener('click', e => {
		const x = e.target.closest('.ip-chips [data-x]'), r = e.target.closest('.ip-row');
		if (x) chosen.delete(Number(x.dataset.x));
		else if (r && !r.classList.contains('has')) { const id = Number(r.dataset.id); if (!chosen.delete(id)) { if (one) chosen.clear(); chosen.add(id); } }
		else return;
		marks();
	});
	find();
	const ready = () => {
		loaded = true;
		if (filters) q('.ip-ext').disabled = false;
		if (q('.ip-ext')?.value) find();
		else for (const r of list.querySelectorAll('.ip-row')) if (!r.querySelector('.ph')) fillSide(r);
	};
	return { chosen, ready, focus: () => q('.ip-q').focus({ preventScroll: true }), refresh() { for (const id of [...chosen]) if (taken(id)) chosen.delete(id); find(); }, close: () => lazy.disconnect() };
}

export default { nameOf, HTML, CSS, attach };
