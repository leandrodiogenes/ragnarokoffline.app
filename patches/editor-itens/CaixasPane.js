/**
 * CaixasPane — aba Caixas do Editor de itens (#943, DEC-47): em que caixas o item está, com que peso, quantidade e chance; se o item é uma
 * caixa criada, o caminho para a lista e as regras dela.
 *
 * As listas são as do módulo `caixas`, as mesmas do Esc → Caixas (CaixasApi): nada é copiado para a ficha do item. Por isso mudar aqui
 * vale na hora, sem Salvar, e Desfazer/Histórico da ficha não mexem nisto.
 * - Chave ligada = está na lista e ativo. Desligar só desativa (peso e quantidade ficam); × tira da lista.
 * - A chance é a do servidor, entre todos os itens ativos da caixa (`de <item>`).
 * - No fim, só para consulta, as caixas do próprio jogo que entregam o item e se dá para conseguir cada uma (#1162).
 *
 *   const pane = CaixasPane.create(ctx);   pane.paint(); pane.onShow();
 */
import UIManager from 'UI/UIManager.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import CaixasApi from 'UI/Components/CaixasWindow/CaixasApi.js';
import ItemEditLive from './ItemEditLive.js';

export const HTML = `<div class="pane cxpane" data-p="caixas" hidden>
	<div class="col grow">
		<div class="cp-bar"><span class="hint cp-note">&nbsp;</span><button class="ui-btn sm cp-list" title="Só para caixa criada por você ou do jogo administrada aqui: o que sai dela">Itens desta caixa…</button>
			<button class="ui-btn sm cp-rules" title="Só para caixa criada por você ou do jogo administrada aqui: como cai, afixos e quem pode abrir">Chances e regras…</button><button class="ui-btn sm cp-new" title="Cria um item do tipo Caixa (rascunho)">Nova caixa…</button></div>
		<div class="ui-panel cp-tab"><table class="ui-table"><colgroup><col><col style="width:68px"><col style="width:86px"><col style="width:114px"><col style="width:118px"><col style="width:76px"></colgroup>
			<thead><tr><th>Caixa</th><th>Está nela</th><th class="r">Peso</th><th class="r" title="Quantos saem de uma vez. Só item que empilha.">Quantidade</th><th class="r" title="Entre todos os itens ativos da caixa">Chance na caixa</th><th></th></tr></thead>
			<tbody class="cp-body"></tbody></table></div>
	</div>
</div>`;

export const CSS = `
.cp-bar{display:flex;align-items:center;gap:6px;flex:none;height:32px}
.cp-bar .ui-btn{flex:none}
.cp-note{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cp-note.w{color:var(--ui-warn)}
.cp-tab{flex:1;min-height:0;overflow:auto}
.cp-tab table{table-layout:fixed;min-width:610px}
.cp-tab th,.cp-tab td{padding-left:8px;padding-right:8px}
.cp-tab td{height:36px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cp-tab td.r{font-variant-numeric:tabular-nums}
.cp-tab tr.sep td{height:26px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);text-transform:uppercase;letter-spacing:.05em}
.cp-tab input.ui-input{text-align:right}
.cp-tab [data-w]{width:66px}
.cp-tab [data-q]{width:42px;text-align:center!important;padding:0 2px}
.cp-tab .off{color:var(--ui-tx-3)}
.cp-tab .gw{position:relative;display:inline-flex;align-items:center;gap:8px;max-width:100%;min-height:26px;vertical-align:middle}
.cp-tab .gw>span{min-width:0;overflow:hidden;text-overflow:ellipsis}
.cp-tab .gw>img{width:24px;height:24px;object-fit:contain;flex:none;image-rendering:pixelated}
.cp-tab tr.far .gw>img{opacity:.4}.cp-tab tr.far td{color:var(--ui-tx-3)}
`;

const GROUP = { ARPG: 'Caixas ARPG', Novas: 'Caixas novas', Criadas: 'Criadas por você', Jogo: 'Do jogo, administradas aqui' };
const GAME_MAX = 60;
const fmt = (n, d = 0) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: d });
const pct = n => `${fmt(n, n >= 1 ? 2 : n >= 0.01 ? 3 : 4)}%`;

export function create(ctx) {
	const { $, toast, esc } = ctx;
	let rows = null, game = [], of = 0, error = '', busy = false, seq = 0;   // rows: caixa -> [caixa,peso,ativo,mín,máx,chance]
	const isBox = () => ctx.ficha()?.novo?.k === 'caixa' || CaixasApi.boxes().some(b => b.own && b.k === String(ctx.sel()));   // criada ou assumida
	const ready = () => !!ctx.sel() && ItemEditLive.stateOf(ctx.sel()) !== 0;

	async function read() {
		const id = ctx.sel(), my = ++seq;
		if (!ready()) { rows = null; of = id; return paint(); }
		try {
			const got = await CaixasApi.call(`de ${id}`);
			if (!Object.keys(got).length) throw new Error('resposta vazia');
			await CaixasApi.load();
			if (my !== seq) return undefined;
			rows = new Map(got.b.map(r => [r[0], r]));
			game = (got.j || []).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
			error = '';
		} catch (e) {
			if (my !== seq) return undefined;
			rows = null;
			error = e.message || String(e);
		}
		of = id;
		return paint();
	}
	/** Uma mudança nas listas; a tabela relê as chances (mudam para todos). */
	async function edit(line, text) {
		if (busy) return;
		busy = true;
		paint();
		try {
			const n = (await CaixasApi.call(line)).n;
			toast(n ? text : 'Nada mudou: o servidor não aceitou.', n ? 'ok' : 'warn');
			CaixasApi.changed('editor');
		} catch (e) {
			toast(e.message || String(e), 'bad');
		}
		busy = false;
		await read();
	}

	function rowHtml(b) {
		const id = ctx.sel(), r = rows.get(b.k), no = r ? '' : CaixasApi.refuses(b, id), dis = busy ? ' disabled' : '', out = r && r[2] && !r[5];
		const chance = !r ? '—' : !r[2] ? 'desligado' : out ? (ItemEditLive.stateOf(id) === 2 ? 'item desativado' : 'não sai') : `${pct(r[5] / 1e4)}${b.rule ? '*' : ''}`;
		const why = out && /^t\d$/.test(b.k) ? 'Costume e shadow não saem das Caixas ARPG (Esc → Caixas → Caixas ARPG → Conteúdo)' : b.rule ? 'Entre todos os itens: a chance real depende da classe e do nível de quem abre' : '';
		const qty = !r ? '' : !CaixasApi.stacks(id) ? '<span class="off" title="Este item não empilha: sai um por caixa">1</span>'
			: `<input class="ui-input" data-q="3" inputmode="numeric" title="Mínimo" value="${r[3]}"${dis}> a <input class="ui-input" data-q="4" inputmode="numeric" title="Máximo" value="${r[4]}"${dis}>`;
		return `<tr data-k="${b.k}"><td><span class="gw" data-img="${CaixasApi.iconOf(b.k)}"><span>${esc(b.t)}</span></span></td>
			<td><label class="ui-switch"${no ? ` title="${esc(no)}"` : ''}><input type="checkbox" class="cp-on"${r?.[2] ? ' checked' : ''}${no || busy ? ' disabled' : ''}><i></i></label></td>
			${!r && no ? `<td class="r off" colspan="2">${esc(no)}</td>` : `<td class="r">${r ? `<input class="ui-input" data-w inputmode="numeric" value="${r[1] < 0 ? '' : r[1]}"${b.rule ? ' placeholder="regra" title="Vazio = pela regra de nível"' : ''}${dis}>` : ''}</td><td class="r">${qty}</td>`}
			<td class="r${r?.[2] && !out ? '' : ' off'}" title="${esc(why)}">${chance}</td>
			<td class="r"><button class="ui-iconbtn" data-open title="Abrir esta caixa no Esc → Caixas">↗</button><button class="ui-iconbtn" data-rm title="Tirar da lista desta caixa"${r && !busy ? '' : ' disabled'}>×</button></td></tr>`;
	}
	/** As do jogo: as que dá para conseguir primeiro; é a última parte da tabela, então pode ter o tamanho que for. */
	function gameHtml() {
		const some = game.slice(0, GAME_MAX), can = game.filter(g => g[1]).length;
		return `<tr class="sep"><td colspan="6">Caixas do próprio jogo que entregam este item${game.length ? ` · ${fmt(game.length)}, dá para conseguir ${fmt(can)}` : ''}</td></tr>`
			+ (game.length ? some.map(([id, on]) => `<tr class="gm${on ? '' : ' far'}"><td colspan="3"><span class="gw" data-img="${id}"><span>${esc(ctx.nameOf(id))}</span></span></td>
				<td colspan="3" class="r off">${on ? 'dá para conseguir' : 'não achei como conseguir'}</td></tr>`).join('') : '<tr><td colspan="6" class="off">Nenhuma.</td></tr>')
			+ (game.length > some.length ? `<tr><td colspan="6" class="off">e mais ${fmt(game.length - some.length)}</td></tr>` : '');
	}
	function paint() {
		const id = ctx.sel(), own = !!id && isBox(), st = id ? ItemEditLive.stateOf(id) : null, fresh = of === id;
		$('.cp-list').disabled = $('.cp-rules').disabled = !own || st === 0;
		$('.cp-list').classList.toggle('pri', own && st !== 0);
		const note = $('.cp-note');
		note.classList.toggle('w', !!error && fresh);
		note.textContent = !id ? ' ' : st === 0 ? (own ? 'Rascunho de caixa: clique em Criar item… e depois escolha o que sai dela.' : 'Crie o item primeiro; depois ele pode entrar nas caixas.') : error && fresh ? `Não consegui ler as caixas: ${error}`
			: `${own ? 'Este item é uma caixa. ' : ''}As mesmas listas do Esc → Caixas. Mudar aqui vale na hora, sem Salvar.`;
		note.title = note.textContent;
		const body = $('.cp-body');
		if (!fresh || !rows) {
			body.innerHTML = '';
			if (ctx.visible() && id && !fresh) read();
			return;
		}
		let g = '';
		body.innerHTML = CaixasApi.boxes().map(b => (b.g !== g ? `<tr class="sep"><td colspan="6">${GROUP[g = b.g]}</td></tr>` : '') + rowHtml(b)).join('') + gameHtml();
		body.querySelectorAll('[data-img]').forEach(x => ItemSlot.fill(x, Number(x.dataset.img), { count: 0, badges: false }));   // tooltip e clique direito de item
	}
	const openBox = (k, list) => UIManager.getComponent('CaixasWindow')?.openBox?.(String(k), list);
	const root = $('.cxpane');
	root.addEventListener('click', e => {
		const t = e.target, tr = t.closest('tr[data-k]'), id = ctx.sel();
		if (t.closest('.cp-new')) return ctx.newBox();
		if (t.closest('.cp-list')) return openBox(id, true);
		if (t.closest('.cp-rules')) return openBox(id, false);
		if (!tr) return undefined;
		if (t.closest('[data-open]')) return openBox(tr.dataset.k, true);
		if (t.closest('[data-rm]')) return edit(`del ${tr.dataset.k} ${id}`, 'Tirado da caixa.');
		return undefined;
	});
	root.addEventListener('change', e => {
		const t = e.target, tr = t.closest('tr[data-k]');
		if (!tr) return undefined;
		const k = tr.dataset.k, id = ctx.sel(), r = rows?.get(k), v = parseInt(t.value, 10), rule = CaixasApi.boxes().find(b => b.k === k)?.rule;
		if (t.matches('.cp-on')) return edit(r ? `on ${k} ${t.checked ? 1 : 0} ${id}` : `add ${k} ${id}`, t.checked ? 'O item já pode sair desta caixa.' : 'O item não sai mais desta caixa.');
		if (t.matches('[data-w]')) {
			if (rule && !t.value.trim()) return edit(`w ${k} -1 ${id}`, 'Peso pela regra da caixa.');
			if (!(v >= 0 && v <= 1e6)) { toast('Peso: de 0 a 1.000.000.', 'bad'); return paint(); }
			return edit(`w ${k} ${v} ${id}`, 'Peso gravado.');
		}
		if (t.matches('[data-q]')) {
			if (!(v >= 1 && v <= 1000)) { toast('Quantidade: de 1 a 1.000.', 'bad'); return paint(); }
			const lo = t.dataset.q === '3' ? v : Math.min(r[3], v), hi = t.dataset.q === '4' ? v : Math.max(r[4], v);
			return edit(`q ${k} ${lo} ${hi} ${id}`, 'Quantidade gravada.');
		}
		return undefined;
	});
	CaixasApi.onChange(who => { if (who === 'editor') return; of = 0; if (ctx.visible()) read(); });
	return { paint, onShow: read };
}

export default { HTML, CSS, create };
