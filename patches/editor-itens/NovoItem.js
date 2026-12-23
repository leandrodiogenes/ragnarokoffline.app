/**
 * NovoItem — itens criados no Editor de itens (#940, fase 4): novo item, rascunho, Criar item…, desativar, reativar e excluir.
 *
 * A ficha é a mesma de editar (ItemEditorWindow); aqui fica só o que é do ciclo de vida do item. Servidor: verbos `novos`, `novo`,
 * `rasc`, `criar`, `rascdel`, `excluir`, `desativar` e `reativar` do @itemedui (itemedit.hpp). Rascunho mora no servidor e só o GM o vê;
 * item criado chega a todo jogador pelo `since` (ItemEditLive). Com cópias no jogo, excluir só desativa: o nome ganha [DISABLED] no fim.
 *
 *   const novo = NovoItem.create(ctx);   novo.load(); novo.start(); novo.copy(id); novo.life(); novo.remove();
 */
import ItemEditLive from './ItemEditLive.js';

export const MIN = 2900000, MAX = 2999999;
export const inRange = id => id >= MIN && id <= MAX;
const KINDS = [['usavel', 'Usável'], ['etc', 'Diversos'], ['carta', 'Carta'], ['arma', 'Arma'], ['armadura', 'Armadura'], ['costume', 'Costume (visual)'],
	['shadow', 'Equipamento sombrio'], ['caixa', 'Caixa']];
const kindName = k => KINDS.find(x => x[0] === k)?.[1] || k;
/** Textos por estado (0 rascunho, 1 ativo, 2 desativado; `game` = item do jogo). */
export const STATE = ['rascunho', 'criado no editor', 'criado no editor, desativado'];
export const LIFE = {
	0: ['Criar item…', 'Mostra o resumo e põe o item no jogo'],
	1: ['Desativar', 'O item continua existindo, com [DISABLED] no fim do nome, e para de cair dos monstros e de sair das caixas'],
	2: ['Reativar', 'Tira o [DISABLED] do nome; ele volta a cair e a sair das caixas'],
	game: ['Novo a partir deste…', 'Cria um item novo (rascunho) com tudo deste'],
};
const DEL = ['Excluir item', 'Sem cópias no jogo, apaga de vez; com cópias, só desativa (2 cliques)'];
export const RESET = { 0: ['Descartar rascunho', 'Apaga o rascunho (2 cliques)'], 1: DEL, 2: DEL };
export const ARM = { 0: 'Clique de novo para apagar o rascunho.', 1: 'Clique de novo para excluir o item.', 2: 'Clique de novo para excluir o item.' };
/** Selo da lista ('' = item do jogo). */
export function tag(id) {
	const st = ItemEditLive.stateOf(id);
	return st === null ? '' : `<span class="ui-tag ${st === 1 ? 'ac' : 'warn'}">${['rascunho', 'criado', 'desativado'][st]}</span> `;
}

export const CSS = `
.nv-kinds{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.nv-from{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.nv-from .ui-btn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block}
.nv-sum{display:grid;grid-template-columns:110px 1fr;gap:4px 10px;align-items:center}
.nv-sum>span:nth-child(odd){color:var(--ui-tx-3)}
.nv-sum .ic{width:24px;height:24px}
.nv-warn{color:var(--ui-warn);min-height:18px}
`;

export function create(ctx) {
	const { toast, esc, nameOf } = ctx;
	const map = new Map();   // id -> { st, kind, base, aegis }
	let stamp = 0, busy = false, again = 0;
	const call = (line, ms = 15000) => ItemEditLive.call(line, ms);

	/** Lê rascunhos e criados; a lista e as abas abertas acompanham. */
	async function load() {
		let list;
		try {
			list = JSON.parse(await call('novos')).d || [];
		} catch (error) {
			console.warn('[itemedit] novos:', error?.message || error);
			return;
		}
		const old = [...map.keys()];
		map.clear();
		for (const [id, st, kind, base, aegis, n, i, k] of list) {
			map.set(id, { st, kind, base, aegis });
			if (st === 0 && ItemEditLive.stateOf(id) !== 0) ItemEditLive.draftEntry(id, { n, i, k });
		}
		for (const id of new Set([...old, ...ctx.openIds().filter(inRange)])) {
			if (map.has(id)) continue;
			if (ItemEditLive.stateOf(id) === 0) ItemEditLive.forget(id);
			ctx.drop(id);
		}
		stamp++;
		ctx.changed([...new Set([...old, ...map.keys()])]);
	}
	/** Ficha que voltou do servidor: estado, tipo e AegisName atuais. */
	function note(f) {
		if (!f?.novo) return;
		const { st, k, base, aegis } = f.novo;
		map.set(f.id, { st, kind: k, base, aegis });
		stamp++;
		ctx.changed([f.id]);
	}
	/** Mudança vinda do servidor (since): só relê a lista se o estado de algum criado não é o que se conhece. */
	function sync(ids) {
		if (!ids.some(id => inRange(id) && (map.get(id)?.st ?? null) !== ItemEditLive.stateOf(id))) return;
		clearTimeout(again);
		again = setTimeout(load, 200);
	}
	function gone(id) {
		ctx.drop(id);
		ItemEditLive.forget(id);
		map.delete(id);
		stamp++;
		ctx.changed([id]);
	}

	async function make(kind, base, fields) {
		if (busy) return;
		busy = true;
		try {
			const parts = Object.entries(fields).filter(([, v]) => v !== '' && v !== undefined).map(([k, v]) => `${k}=${k === 'c' ? Number(v) : ItemEditLive.pack(v)}`);
			const f = JSON.parse(await call(`novo ${kind} ${base} ${parts.join(' ')}`));
			ItemEditLive.applyFicha(f, true);
			note(f);
			await ctx.open(f.id, 'texto');
			toast(`Rascunho #${f.id} aberto. Só entra no jogo em Criar item…`, 'ok');
		} catch (error) {
			toast(error.message || String(error), 'bad');
		} finally {
			busy = false;
		}
	}
	function copy(id) {
		const { n, d, i, a, c } = ctx.current(id);
		return make('-', id, { n: `${n} (cópia)`, d, i, a, c: ItemEditLive.wearsView(id) ? '' : c });   // chapéu e capa: o ClassNum segue o View da cópia
	}
	/** Caixa nova (#943): já vem com o ícone da Caixa de Costume; a lista do que sai se escolhe depois de criar. */
	function newBox() {
		return make('caixa', 0, { n: 'Caixa nova', i: ItemEditLive.original(59923).res, d: 'Abra para receber um dos itens desta caixa.' });
	}
	/** + Novo item…: copiar um item ou do zero, por tipo. */
	function start() {
		const cur = ctx.sel(), can = cur && ItemEditLive.stateOf(cur) !== 0;
		const box = ctx.dialog(`<h3>Novo item</h3>
			<div class="ui-sec">Copiar um item (traz textos, imagens, dados e bônus)</div>
			<div class="nv-from"><button class="ui-btn" data-a="pick">Escolher o item…</button>
				<button class="ui-btn" data-a="cur"${can ? '' : ' disabled'}>${can ? `Copiar ${esc(nameOf(cur))}` : 'Copiar o item aberto'}</button></div>
			<div class="ui-sec">Do zero</div>
			<div class="nv-kinds">${KINDS.map(([k, l]) => `<button class="ui-btn sm" data-k="${k}">${l}</button>`).join('')}</div>
			<div class="hint">Abre como rascunho na mesma ficha de editar. Nada vai para o jogo até Criar item…</div>
			<div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button></div>`);
		box.addEventListener('click', e => {
			const b = e.target.closest('button');
			if (!b || b.disabled) return;
			ctx.closeDialog();
			if (b.dataset.k === 'caixa') newBox();
			else if (b.dataset.k) make(b.dataset.k, 0, { n: 'Item novo' });
			else if (b.dataset.a === 'cur') copy(cur);
			else if (b.dataset.a === 'pick') ctx.pickItem('Copiar qual item?', copy, true);
		});
	}

	/** Resumo antes de criar. */
	function confirmCreate() {
		const id = ctx.sel(), d = ctx.draft(), f = ctx.ficha(), nv = f.novo;
		const has = [d.s && 'Script', d.e && 'EquipScript', d.u && 'UnEquipScript'].filter(Boolean).join(', ');
		const miss = [!d.i && 'sem ícone', !String(d.d || '').trim() && 'sem descrição'].filter(Boolean).join(' e ');
		const box = ctx.dialog(`<h3>Criar item</h3><div class="nv-sum">
			<span>Item</span><span><span class="ic" data-id="${id}"></span> <b>${esc(d.n || '(sem nome)')}</b> #${id}</span>
			<span>Tipo</span><span>${esc(kindName(nv.k))}</span>
			<span>Partiu de</span><span>${nv.base ? `${esc(nameOf(nv.base))} #${nv.base}` : 'do zero'}</span>
			<span>AegisName</span><input class="ui-input nv-ae" maxlength="49" value="${esc(nv.aegis)}" placeholder="pode deixar em branco: é gerado do nome" title="Nome interno do servidor: letras sem acento, números e _">
			<span>View</span><span>${esc(d.w || 'nenhum')}</span>
			<span>Bônus</span><span>${has || 'nenhum'}</span>
			<span>Imagens</span><span>${esc(d.i || 'nenhuma')}</span></div>
			<div class="nv-warn">${miss ? `O item vai ficar ${miss}. Dá para corrigir depois.` : ''}</div>
			<div class="hint">AegisName é o nome interno do servidor, usado em scripts e combos; o jogador não vê.</div>
			<div class="hint">Passa a existir no jogo na hora, para todos. Continua editável aqui; o ID não muda.</div>
			<div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn pri" data-a="ok">Criar item</button></div>`);
		ctx.fillIcons(box);
		box.addEventListener('click', async e => {
			const b = e.target.closest('[data-a]');
			if (!b) return;
			const ae = box.querySelector('.nv-ae').value.trim();
			if (b.dataset.a === 'ok' && !/^\w*$/.test(ae)) { toast('AegisName: só letras sem acento, números e _.', 'bad'); return; }
			ctx.closeDialog();
			if (b.dataset.a !== 'ok' || ctx.sel() !== id) return;
			if (ae !== nv.aegis && !(await ctx.step(`rasc ${id} ae=${ae}`, ''))) return;
			if (nv.k === 'caixa') {
				if (await ctx.step(`criar ${id}`, 'Caixa criada. Agora escolha o que sai dela em Itens desta caixa…')) await ctx.open(id, 'caixas');
				return;
			}
			await ctx.step(`criar ${id}`, 'Item criado. Ele ainda não cai de nenhum monstro: escolha na aba Onde cai. Para receber agora: Pegar um.');
		});
	}
	/** Botão de ciclo de vida do rodapé. */
	async function life() {
		const id = ctx.sel(), st = ItemEditLive.stateOf(id);
		if (!id || ctx.busy()) return;
		if (st === null) { copy(id); return; }
		if (st === 0) {
			if (ctx.dirty() && !(await ctx.save())) return;   // o resumo mostra o que está gravado
			if (ctx.sel() === id) confirmCreate();
			return;
		}
		if (ctx.dirty()) { toast('Salve ou descarte as mudanças antes.', 'warn'); return; }
		ctx.step(`${st === 1 ? 'desativar' : 'reativar'} ${id}`, st === 1 ? 'Item desativado: o nome ganhou [DISABLED] no fim; ele não cai nem sai de caixa.' : 'Item reativado.');
	}
	/** Descartar o rascunho ou excluir o item criado (o 2º clique já confirmou). */
	async function remove() {
		const id = ctx.sel(), st = ItemEditLive.stateOf(id);
		if (busy || ctx.busy() || st === null) return;
		busy = true;
		try {
			const r = JSON.parse(await call(`${st === 0 ? 'rascdel' : 'excluir'} ${id}`, 30000));
			if (r.del) {
				gone(id);
				toast(st === 0 ? 'Rascunho apagado.' : 'Item excluído. O ID não volta a ser usado.', 'ok');
				return;
			}
			ItemEditLive.applyFicha(r);
			note(r);
			toast(`Há cópias no jogo (${(r.copias || []).map(([l, q]) => `${l}: ${q}`).join(', ')}). O item foi só desativado.`, 'warn');
		} catch (error) {
			toast(error.message || String(error), 'bad');
		} finally {
			busy = false;
		}
	}
	return { load, note, sync, start, box: newBox, copy, life, remove, ids: () => [...map.keys()], stamp: () => stamp };
}

export default { create, CSS, STATE, LIFE, RESET, ARM, tag, inRange };
