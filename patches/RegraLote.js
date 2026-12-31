/**
 * RegraLote — a mesma regra para vários itens (#1789): o que o Auto Store, o Auto Sell e a Reciclagem têm em comum.
 *
 *   tipos(itens)                      ids sem repetir
 *   conta(n, tipos)                   "12 itens (8 tipos)"
 *   gravar(cmd, ids, lote, um)        grava num pedido só. `lote(texto)` manda o `setm` com a lista de ids e devolve "gravadas|recusadas|motivo|ids";
 *                                     `um(id)` manda a regra de um item, para o servidor antigo. Devolve { ok, nao, por, ids }
 *   conflitos(ids, menos)             { store, sell, recicla }: quantos já têm regra nos outros automáticos (`menos` = quem está perguntando)
 *   grade(caixa, itens, { aviso, nota, tira })
 *                                     a grade dos itens da regra, em slots de 48 (ItemTile) e duas linhas fixas que rolam. `itens`: os do jogo (o `reais` do
 *                                     DragLote), porque equipamento aparece cópia por cópia, com afixos, refino e tooltip; só as iguais somam (×N); `aviso(id)` devolve o texto do problema (borda vermelha e linha no tooltip); `nota(id)`, só a linha; `tira(id)` no clique
 */
import ItemTile from 'UI/Components/ItemTile/ItemTile.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';

export const fmt = n => Number(n || 0).toLocaleString('pt-BR');
export const plural = (n, um, varios) => `${fmt(n)} ${n === 1 ? um : varios}`;
export const tipos = itens => [...new Set(itens.map(i => Number(i.ITID)).filter(id => id > 0))];
export const conta = (n, t) => plural(n, 'item', 'itens') + (t < n ? ` (${plural(t, 'tipo', 'tipos')})` : '');

export async function gravar(cmd, ids, lote, um) {
	const cabe = (globalThis.__ponte?.limit?.(cmd) ?? 0) > 4000 ? 12000 : 150;   // sem a ponte, a linha do chat tem 254 bytes
	const soma = { ok: 0, nao: 0, por: '', ids: [] };
	for (let i = 0; i < ids.length;) {
		let texto = String(ids[i++]);
		while (i < ids.length && texto.length + String(ids[i]).length < cabe) texto += `,${ids[i++]}`;
		let r;
		try { r = String(await lote(texto)).split('|'); } catch (e) {
			if (!/desconhecid|inv[aá]lid/i.test(e.message)) throw e;
			r = [0, 0, '', ''];   // servidor de antes do `setm`: um pedido por item
			for (const id of texto.split(',')) try { await um(id); r[0]++; } catch (x) { r[1]++; r[2] ||= x.message; r[3] += `${r[3] ? ',' : ''}${parseInt(id, 10)}`; }
		}
		soma.ok += Number(r[0]) || 0;
		soma.nao += Number(r[1]) || 0;
		soma.por ||= r[2] || '';
		soma.ids.push(...String(r[3] || '').split(',').map(Number).filter(Boolean));
	}
	return soma;
}

const EQUIPAMENTO = [4, 5, 12];
const mochila = () => { try { return Inventory.list || []; } catch { return []; } };
/** Os itens da mochila com estes ids, para quem só sabe o id; o que não está nela vem de `sem(id)`. */
export const copias = (ids, sem) => ids.flatMap(id => { const v = mochila().filter(i => Number(i?.ITID) === id && !i.WearState); return v.length ? v : [sem(id)]; });
export function grade(caixa, itens, { aviso = () => '', nota = () => '', tira = null } = {}) {
	const n = new Map(), porId = new Map(), equip = i => globalThis.__itemMeta?.get?.(i.ITID)?.equip || EQUIPAMENTO.includes(Number(i.type));
	const marca = i => (mochila().includes(i) ? globalThis.__itemMarks?.get?.(i) || '' : '');   // a posição só diz a trava em item da Mochila
	for (const i of itens) {
		const eq = equip(i), mark = marca(i), k = eq ? JSON.stringify([i.ITID, i.RefiningLevel || 0, i.enchantgrade || 0, i.IsDamaged || 0, Object.values(i.slot || {}), (i.Options || []).map(o => [o?.index, o?.value, o?.param]), mark]) : String(i.ITID);
		const g = n.get(k);
		if (g) g.count += Number(i.count) || 1;
		else { n.set(k, { item: i, eq, mark, count: Number(i.count) || (eq ? 1 : 0) }); porId.set(Number(i.ITID), (porId.get(Number(i.ITID)) || 0) + 1); }
	}
	const topo = caixa.scrollTop, um = porId.size < 2;
	caixa.classList.add('rl-grade');
	caixa.replaceChildren(...[...n.values()].map(({ item, eq, mark, count }) => {
		const ITID = Number(item.ITID), por = aviso(ITID), slot = ItemTile.create({ IsIdentified: 1, ...item, ITID, count }, { count, copies: eq ? count : 0, mark },
			{ note: [por, nota(ITID), tira && (um ? 'É o único item da regra' : porId.get(ITID) > 1 ? 'Clique tira da lista, com as outras cópias dele' : 'Clique tira da lista')].filter(Boolean).join(' · ') });
		slot.classList.toggle('rl-no', !!por);
		if (tira && !um) slot.addEventListener('click', () => tira(ITID));
		return slot;
	}));
	caixa.scrollTop = topo;
	if (!caixa.getRootNode().querySelector('style[data-rl]')) {
		const st = document.createElement('style');
		st.dataset.rl = '1';
		// duas linhas de 52 e sempre a mesma altura: tirar um item não mexe no resto do editor
		st.textContent = `.rl-grade{box-sizing:border-box;height:${ItemTile.STEP * 2 + 6}px;overflow-x:hidden;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,${ItemTile.SIZE}px);
grid-auto-rows:${ItemTile.SIZE}px;gap:${ItemTile.STEP - ItemTile.SIZE}px;align-content:start;padding:4px;border:1px solid var(--ui-line);border-radius:var(--ui-r-md);background:var(--ui-panel)}
.rl-grade>*{cursor:pointer}.rl-grade>.rl-no{border-color:var(--ui-bad)!important}`;
		caixa.before(st);
	}
}

const JANELAS = { store: () => globalThis.__autoStoreWindow, sell: () => globalThis.__autoSellWindow, recicla: () => globalThis.__reciclagemWindow };
export async function conflitos(ids, menos) {
	const out = {};
	for (const [nome, janela] of Object.entries(JANELAS)) {
		out[nome] = 0;
		if (nome === menos || !janela()?.ruleFor) continue;
		try { for (const id of ids) if (await janela().ruleFor(id)) out[nome]++; } catch { /* janela sem resposta: não conta */ }
	}
	return out;
}
