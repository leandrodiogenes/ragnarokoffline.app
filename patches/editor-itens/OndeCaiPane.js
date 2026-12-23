/**
 * OndeCaiPane — aba Onde cai do Editor de itens (#942, épico 61, DEC-40): de que monstros o item cai, com que chance, e mudar isso ao vivo.
 * Desenho aprovado: ro-source/docs/editor-monstros/PLANO.md → "Onde cai (#942)". Servidor: mobedit.hpp (base comum com o Editor de monstros).
 *
 * - O servidor manda na ficha `ds` (os drops do jogo), `dr` (as edições) e `dm` (drops do próprio mapa, só leitura). O rascunho guarda as
 *   edições em `draft.dr`, no mesmo texto do servidor ("1002.n.20.0_1039.m.500.0"), sempre em ordem: igual = nada mudou.
 *   Salvar é o da janela (`dr=` no set); Desfazer, Descartar e Voltar ao original da janela também valem para isto.
 * - Chance: a que vale no jogo (0,01% a 100%), digitada como "1 em N" ou em %. As taxas do servidor não mexem nela.
 * - Equipamento: um item só por abate, parte das vezes com afixos (`af` na ficha, %; mobedit.hpp).
 * - Linha tirada fica riscada no lugar até trocar de item: a lista não pula.
 *
 * - Texto das edições, chance e linha da tabela: DropRate.js, os mesmos da aba Drops do Editor de monstros (#1046). Clique no monstro abre ele lá.
 *
 *   const pane = OndeCaiPane.create(ctx);   pane.paint(); pane.onShow(); pane.count();
 */
import MobTooltip, { mapDisplay } from 'UI/Components/Tooltips/MobTooltip.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import MobPicker, { mobOf, nameOf as nameOfMob, lower, whereHtml, canvasHtml, watch } from './MobPicker.js';
import ItemEditLive from './ItemEditLive.js';
import DropRate, { DEFAULT_RATE, UNITS, CHANCE_TIP, CHANCE_FIELD, br, parseEdits, pct, split } from './DropRate.js';

const mobKey = key => { const { id, mvp } = split(key); return { mob: id, mvp }; };

export const HTML = `<div class="pane ocpane" data-p="drops" hidden>
	<div class="col grow oc-col">
		<div class="oc-bar"><button class="ui-btn sm pri oc-add" title="Escolhe um ou vários monstros para dropar este item">Adicionar monstro…</button>
			<button class="ui-btn sm oc-copy" title="Este item passa a cair dos mesmos monstros, com as mesmas chances">Copiar as fontes de outro item…</button>
			<button class="ui-btn sm ghost oc-orig" title="Tira todas as mudanças desta aba (só no rascunho; vale ao Salvar)">Drops originais</button>
			<span class="grow"></span><input class="oc-q" data-ui-search placeholder="Filtrar a lista">${UNITS}</div>
		<div class="hint oc-note">&nbsp;</div>
		<div class="ui-panel oc-list"><table class="ui-table"><colgroup><col class="c1"><col class="c2"><col class="c3"><col class="c4"><col class="c5"></colgroup>
			<thead><tr><th data-sort="name">Monstro</th><th>Onde nasce</th><th data-sort="rate" title="${CHANCE_TIP}">Chance</th>
				<th>Origem</th><th></th></tr></thead><tbody class="oc-body"></tbody></table>
			<div class="oc-maps"></div></div>
	</div>
</div>`;

export const CSS = `${MobPicker.CSS}${DropRate.CSS}
.oc-note{flex:none;height:1.5em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.oc-note.w{color:var(--ui-warn)}
.oc-mob{display:flex;align-items:center;gap:8px;min-width:0}
.oc-mob canvas{flex:none;width:40px;height:40px}
.oc-mob .t{flex:1;min-width:0}
.oc-mob b{font-weight:600;cursor:pointer}.oc-mob b:hover{color:var(--ui-ac);text-decoration:underline}
.oc-mob .n{display:flex;gap:6px;align-items:center}
.oc-mob .n b{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.oc-mob .n .ui-tag{flex:none}
.oc-mob small,.oc-where{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.oc-where span[data-map]{color:var(--ui-tx-2)}
.oc-maps{padding:0 10px}
.oc-maps:empty{display:none}
.oc-maps .ui-sec{padding:10px 0 4px}
.oc-maps li{padding:2px 0;color:var(--ui-tx-2)}
.oc-maps ul{list-style:none;margin:0;padding:0 0 10px}
/* Adicionar monstro */
.oc-dl .oc-cnt{min-width:210px}
`;

export function create(ctx) {
	const { $, prefs, toast, esc } = ctx;
	const unit = () => (prefs.dropUnit === 'pct' ? 'pct' : 'one');
	let order = [], orderOf = 0, sort = { k: 'rate', dir: -1 };
	let dsOf = null, ds = new Map();   // drops do jogo da ficha aberta: chave → { rate, steal, n }

	/** Equipamento, com os afixos ligados: quantos vêm com afixos ('' = não se aplica). */
	function affixText() {
		const af = ctx.ficha()?.af || 0;
		return af ? `Cai no máximo 1 por abate, ${af === 50 ? 'metade' : `${af}%`} das vezes com afixos.` : '';
	}
	const ready = () => !!ctx.sel() && ctx.ficha()?.id === ctx.sel() && ctx.draft()?.dr !== undefined && ItemEditLive.stateOf(ctx.sel()) !== 0;
	function natives() {
		const f = ctx.ficha();
		if (dsOf !== f) {
			dsOf = f;
			ds = new Map((f?.ds || []).map(([mob, mvp, rate, steal, n]) => [`${mob}.${mvp ? 'm' : 'n'}`, { rate, steal: !!steal, n }]));
		}
		return ds;
	}
	const drops = DropRate.model({ natives, text: () => ctx.draft()?.dr, write: text => { ctx.draft().dr = text; ctx.changed(); } });
	const { now, put } = drops, sources = list => drops.sources(list);

	// ------------------------------------------------------------ lista
	function sortKeys(keys, edits) {
		const val = k => (sort.k === 'name' ? nameOfMob(mobKey(k).mob) : now(k, edits).rate);
		return keys.sort((a, b) => {
			const x = val(a), y = val(b);
			return (sort.k === 'name' ? x.localeCompare(y, 'pt-BR') : x - y) * sort.dir || mobKey(a).mob - mobKey(b).mob;
		});
	}
	function row(key) {
		const { mob, mvp } = mobKey(key), m = mobOf(mob), tr = document.createElement('tr');
		tr.dataset.k = key;
		tr.innerHTML = `<td><div class="oc-mob" data-mob="${mob}">${canvasHtml(mob)}<div class="t"><div class="n oc-nm"><b class="oc-open" title="Abrir no Editor de monstros">${esc(nameOfMob(mob))}</b>${MobPicker.tag(m)}</div><small>${m ? MobPicker.line(m) : `#${mob}`}</small></div></div></td>
			<td><div class="oc-where"${m?.maps.length > 1 ? ` title="${esc(m.maps.slice(0, 40).map(([x]) => `${mapDisplay(x)} (${x})`).join('\n'))}"` : ''}>${whereHtml(m)}</div></td>
			${DropRate.cells(mvp)}`;
		return tr;
	}
	const fill = (tr, edits, typing = false) => DropRate.fillRow(tr, now(tr.dataset.k, edits), { unit: unit(), busy: ctx.busy(), typing });
	function head() {
		const f = ctx.ficha(), id = ctx.sel(), st = id ? ItemEditLive.stateOf(id) : null, ok = ready(), note = $('.oc-note');
		const list = ok ? sources() : [], prize = list.filter(k => mobKey(k).mvp).length, maps = ok ? (f.dm || []).length : 0;
		const none = ok && !list.length && !maps;
		note.textContent = !id ? '\u00a0' : st === 0 ? 'Rascunho ainda não existe no jogo: clique em Criar item… e depois escolha de onde ele cai.' : !ok ? 'Lendo o servidor…'
			: st === 2 ? 'Item desativado: não cai de nenhum monstro. O que está aqui fica guardado e volta a valer ao Reativar.'
				: none ? (st === 1 ? 'Este item criado não cai em lugar nenhum: use Adicionar monstro…' : 'Nenhum monstro deixa cair este item (ele pode vir de caixa, loja ou missão).')
					: `Cai de ${list.length} ${list.length === 1 ? 'monstro' : 'monstros'}${prize ? `, ${prize} como prêmio de MVP` : ''}. ${affixText() || 'A chance é a que vale no jogo, sem os bônus do personagem.'}`;
		note.classList.toggle('w', st === 0 || (ok && (st === 2 || (none && st === 1))));
		for (const c of ['.oc-add', '.oc-copy', '.oc-q']) $(c).disabled = !ok || ctx.busy();
		$('.oc-orig').disabled = !ok || ctx.busy() || !ctx.draft().dr;
		ctx.$$('.ocpane .oc-unit button').forEach(b => b.classList.toggle('on', b.dataset.u === unit()));
		ctx.$$('.oc-list th[data-sort]').forEach(th => { if (th.dataset.sort === sort.k) th.setAttribute('aria-sort', sort.dir > 0 ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort'); });
	}
	function count() {
		return ready() ? sources().length : 0;
	}
	function filter() {
		const q = lower($('.oc-q').value.trim());
		for (const tr of $('.oc-body').children) {
			const { mob } = mobKey(tr.dataset.k || '0.n');
			tr.hidden = !!q && !(/^\d+$/.test(q) ? String(mob).startsWith(q) : lower(nameOfMob(mob)).includes(q));
		}
	}
	let built = '', known = null;   // known: a lista de monstros do servidor já chegou
	function paint() {
		if (!ctx.visible()) return;
		const body = $('.oc-body'), id = ctx.sel();
		head();
		if (!ready()) {   // relendo o mesmo item: a lista fica como está (senão piscava e mudava de ordem)
			if (orderOf !== id || ItemEditLive.stateOf(id) === 0) { body.replaceChildren(); $('.oc-maps').replaceChildren(); built = ''; orderOf = 0; }
			return;
		}
		const edits = parseEdits(ctx.draft().dr), keys = new Set([...natives().keys(), ...edits.keys()]);
		if (orderOf !== id) { order = sortKeys([...keys], edits); orderOf = id; $('.oc-q').value = ''; built = ''; }
		else for (const k of keys) if (!order.includes(k)) order.push(k);
		const want = `${id}|${!!known}|${order.join()}`;
		if (built !== want) {
			const have = built.startsWith(`${id}|${!!known}|`) ? new Map([...body.children].map(tr => [tr.dataset.k, tr])) : new Map();
			body.replaceChildren(...order.map(k => have.get(k) || row(k)));
			built = want;
			watch(body);
			filter();
			const dm = ctx.ficha().dm || [];
			$('.oc-maps').innerHTML = dm.length ? `<h3 class="ui-sec">Drops do próprio mapa (só leitura)</h3><ul>${dm.map(([map, rate, mob]) => `<li><span data-map="${esc(map)}">${esc(mapDisplay(map))}</span>: ${br(rate / 1000, 3)}%, ${mob ? `de ${esc(nameOfMob(mob))}` : 'de qualquer monstro do mapa'}</li>`).join('')}</ul>` : '';
		}
		const typing = ctx.root()?.activeElement;
		for (const tr of body.children) fill(tr, edits, typing?.closest?.('tr') === tr && typing.matches('.ui-input'));
	}
	function onShow() {
		paint();
		if (!known && ctx.sel()) MobPicker.load(ctx.call).then(c => { known = c; paint(); }).catch(error => toast(error.message || String(error), 'bad'));
	}

	// ------------------------------------------------------------ adicionar
	function add() {
		const id = ctx.sel(), done = parseEdits(ctx.draft().dr);
		const box = ctx.dialog(`<h3>Adicionar monstro a ${esc(ctx.nameOf(id))}</h3>${MobPicker.HTML}
			<div class="oc-how">${CHANCE_FIELD}
				<span class="ui-seg oc-kind"><button data-m="n" class="on">Drop normal</button><button data-m="m" title="Só de MVP: vai direto para quem fez mais dano">Prêmio de MVP</button></span>
				<label class="ui-check" title="O Steal não rouba este item do monstro"><input type="checkbox" class="oc-as"><i></i>Protegido contra Steal</label></div>
			<div class="hint oc-prize">${affixText() || '&nbsp;'}</div>
			<div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn pri" data-a="ok" disabled>Adicionar</button></div>`, 'wide oc-dl');
		const q = s => box.querySelector(s), ok = q('[data-a="ok"]');
		let kind = 'n', field = null;
		const rateNow = () => (field ? field.rate() : DEFAULT_RATE);
		const key = mob => `${mob}.${kind}`;
		const button = chosen => { ok.disabled = !chosen.size || !rateNow(); ok.textContent = chosen.size > 1 ? `Adicionar ${chosen.size}` : 'Adicionar'; };
		const pick = MobPicker.attach(box, { prefs, taken: mob => { const r = now(key(mob), done).rate; return r ? `já cai: ${pct(r)}` : ''; }, changed: button });
		field = DropRate.chanceField(box, { unit, setUnit, changed: () => button(pick.chosen) });
		box.addEventListener('click', e => {
			const rate = rateNow(), k = e.target.closest('.oc-kind button'), a = e.target.closest('[data-a]')?.dataset.a;
			if (k) {
				kind = k.dataset.m;
				box.querySelectorAll('.oc-kind button').forEach(b => b.classList.toggle('on', b === k));
				q('.oc-as').disabled = kind === 'm';
				q('.oc-prize').textContent = kind !== 'm' ? affixText() || '\u00a0' : known.mm === 2 ? 'Cada prêmio da lista do MVP é sorteado sozinho: pode vir mais de um.'
					: 'O MVP sorteia um prêmio por morte, em ordem embaralhada. Mais de um sorteio: aba Drops do Editor de monstros.';
				pick.onlyMvp(kind === 'm');
			} else if (a === 'no') ctx.closeDialog();
			else if (a === 'ok' && pick.chosen.size && rate) {
				const steal = kind === 'n' && q('.oc-as').checked, chosen = [...pick.chosen];
				if (done.size + chosen.length > 500) { toast('No máximo 500 mudanças por item.', 'warn'); return; }
				ctx.closeDialog();
				if (ctx.sel() !== id) return;
				put(Object.fromEntries(chosen.map(m => [key(m), { rate, steal }])));
				paint();
				const panel = $('.oc-list');
				panel.scrollTop = panel.scrollHeight;   // os novos entram no fim da lista
				toast(`${chosen.length === 1 ? nameOfMob(chosen[0]) : `${chosen.length} monstros`} na lista. Vale ao Salvar.`, 'ok');
			}
		});
		pick.focus();
	}
	function copyFrom(other) {
		const id = ctx.sel();
		ctx.call(`get ${other}`).then(body => {
			const f = JSON.parse(body), edits = parseEdits(f.dr), changes = {};
			for (const [mob, mvp, rate, steal] of f.ds || []) changes[`${mob}.${mvp ? 'm' : 'n'}`] = { rate, steal: !!steal };
			for (const [k, e] of edits) changes[k] = e;
			for (const k of Object.keys(changes)) if (!changes[k].rate) delete changes[k];
			const n = Object.keys(changes).length;
			if (ctx.sel() !== id || !ready()) return;
			if (!n) { toast(`${ctx.nameOf(other)} não cai de nenhum monstro.`, 'warn'); return; }
			if (n > 500) { toast(`${ctx.nameOf(other)} cai de ${n} monstros; o máximo é 500 mudanças por item.`, 'warn'); return; }
			put(changes);
			paint();
			toast(`${n} ${n === 1 ? 'fonte copiada' : 'fontes copiadas'} de ${ctx.nameOf(other)}, com as mesmas chances. Vale ao Salvar.`, 'ok');
		}).catch(error => toast(error.message || String(error), 'bad'));
	}
	function setUnit(u) {
		prefs.dropUnit = u;
		prefs.save?.();
		paint();
	}

	// ------------------------------------------------------------ ligações
	$('.oc-add').addEventListener('click', () => MobPicker.load(ctx.call).then(c => { known = c; if (ready()) add(); }).catch(error => toast(error.message || String(error), 'bad')));
	$('.oc-copy').addEventListener('click', () => ctx.pickItem('Copiar as fontes de qual item?', copyFrom));
	$('.oc-orig').addEventListener('click', () => { ctx.draft().dr = ''; ctx.changed(); paint(); });
	$('.ocpane .oc-unit').addEventListener('click', e => { const b = e.target.closest('[data-u]'); if (b) setUnit(b.dataset.u); });
	let timer = 0;
	$('.oc-q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(filter, 120); });
	$('.oc-list thead').addEventListener('click', e => {
		const th = e.target.closest('[data-sort]');
		if (!th || !ready()) return;
		sort = { k: th.dataset.sort, dir: sort.k === th.dataset.sort ? -sort.dir : th.dataset.sort === 'name' ? 1 : -1 };
		order = sortKeys(order, parseEdits(ctx.draft().dr));
		paint();
	});
	const body = $('.oc-body');
	DropRate.bindRows(body, { model: drops, unit, after: (tr, typing) => { head(); fill(tr, undefined, typing); } });
	body.addEventListener('click', e => { const el = e.target.closest('.oc-open'); if (el) globalThis.__mobEditor?.open(Number(el.closest('[data-mob]').dataset.mob), 'drops'); });
	MobTooltip.delegate(body, '.oc-mob[data-mob]', el => Number(el.dataset.mob));
	MapTooltip.delegate($('.oc-list'), '[data-map]', el => el.dataset.map);

	return { paint, onShow, count, add };
}

/** Uma operação do histórico em texto: "Poring: 0,2% → tirado". */
export function opText([mob, mvp, r0, , r1]) {
	const say = r => (r < 0 ? 'como no jogo' : r === 0 ? 'não cai' : pct(r));
	return `${nameOfMob(mob)}${mvp ? ' (prêmio)' : ''}: ${say(r0)} → ${say(r1)}`;
}
/** Os nomes dos monstros que o client não conhece vêm do servidor. */
export const loadNames = call => MobPicker.load(call);

export default { create, HTML, CSS, opText, loadNames };
