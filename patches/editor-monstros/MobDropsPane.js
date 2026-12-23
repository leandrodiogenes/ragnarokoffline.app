/**
 * MobDropsPane — aba Drops do Editor de monstros (#1046): os itens que o monstro solta e o prêmio de MVP, com a conta de quanto ele rende.
 * O mesmo cadastro da aba Onde cai do Editor de itens (mobedit.hpp, DEC-40), visto pelo monstro. Texto, chance e linhas: DropRate.js.
 *
 * - `ficha.ds` = drops do jogo [item, prêmio, chance, sem Steal, vezes na lista, soma das chances]; o rascunho é o texto das edições.
 * - Sorteios do prêmio (#1081): edição com o item 0 ("0.m.2.0" = 2 por morte, sem repetir). Chance real de cada prêmio: PrizeOdds.js.
 * - Rendimento: a cada N abates (N em `prefs.farm`), quantos itens, quanto eles valem no NPC (sem Overcharge) e o zeny do próprio monstro.
 */
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import { mapDisplay } from 'UI/Components/Tooltips/MobTooltip.js';
import MobPicker, { lower } from 'UI/Components/ItemEditor/MobPicker.js';
import ItemPicker, { nameOf as itemName } from 'UI/Components/ItemEditor/ItemPicker.js';
import DropRate, { UNITS, CHANCE_TIP, CHANCE_FIELD, br, parseEdits, pct, split } from 'UI/Components/ItemEditor/DropRate.js';
import { prizeOdds } from './PrizeOdds.js';

const DRAWS = '0.m', DRAWS_MAX = 10;
const num = n => Math.round(n).toLocaleString('pt-BR');

export const HTML = `<div class="pane me-drops" data-p="drops" hidden><div class="col">
	<div class="oc-bar"><button class="ui-btn sm pri md-add" title="Escolhe um ou vários itens para este monstro soltar">Adicionar item…</button>
		<button class="ui-btn sm md-copy" title="Traz os drops de outro monstro, com as mesmas chances">Copiar de outro monstro…</button>
		<button class="ui-btn sm ghost md-orig" title="Tira todas as mudanças desta aba (só no rascunho; vale ao Salvar)">Drops originais</button>
		<span class="grow"></span><input class="md-q" data-ui-search placeholder="Filtrar a lista">${UNITS}</div>
	<div class="md-farm"><label title="Quantos abates entram na conta">A cada <input class="ui-input md-n" inputmode="numeric" maxlength="7"> abates</label>
		<div class="md-sum"><div class="md-now">&nbsp;</div><div class="hint md-was">&nbsp;</div></div></div>
	<div class="ui-panel oc-list md-list"><table class="ui-table"><colgroup><col class="c1"><col class="c2"><col class="c3"><col class="c4"><col class="c5"></colgroup>
		<thead><tr><th data-sort="name">Item</th><th title="Em quantos outros monstros o item também cai">Também cai de</th><th data-sort="rate" title="${CHANCE_TIP}">Chance</th><th>Origem</th><th></th></tr></thead>
		<tbody class="md-body md-norm"></tbody><tbody class="md-body md-prize"></tbody></table><div class="md-maps"></div></div>
</div></div>`;

export const CSS = `${ItemPicker.CSS}
.me-drops .col{flex:1}
.md-list .c2{width:15%}.md-list table{min-width:620px}
.me-drops .oc-bar{flex-wrap:nowrap}.me-drops .oc-bar .ui-search{flex:0 1 170px;min-width:90px}
.md-farm{flex:none;display:flex;align-items:center;gap:14px;height:44px;padding:0 10px;border:1px solid var(--ui-line);border-radius:var(--ui-r-md);background:var(--ui-tile)}
.md-farm label{display:flex;align-items:center;gap:6px;flex:none;color:var(--ui-tx-2)}
.md-farm .md-n{width:64px;text-align:right;font-variant-numeric:tabular-nums}
.md-sum{flex:1;min-width:0;font-variant-numeric:tabular-nums}
.md-sum>div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.md-it{display:flex;align-items:center;gap:8px;min-width:0}
.md-it .t{flex:1;min-width:0}
.md-it b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}
.md-it b:hover,.md-else:hover{color:var(--ui-ac);text-decoration:underline}
.md-it small{display:block;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.md-else{color:var(--ui-tx-2);cursor:pointer;white-space:nowrap}
.md-list tr.sec td{height:32px;background:var(--ui-well);color:var(--ui-tx-2);font-weight:600}
.md-list tr.sec .in{display:flex;align-items:center;gap:10px}
.md-list tr.sec small{font-weight:400;color:var(--ui-tx-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0}
.md-list tr.sec label{display:flex;align-items:center;gap:6px;font-weight:400;flex:none}
.md-prize .oc-prizest.w{color:var(--ui-warn)}
.md-maps{padding:0 10px}
.md-maps:empty{display:none}
.md-maps .ui-sec{padding:10px 0 4px}
.md-maps ul{list-style:none;margin:0;padding:0 0 10px;color:var(--ui-tx-2)}
.md-maps li{padding:2px 0}
.md-pick{flex:1;min-height:0;overflow:auto;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-well)}
.md-pick .has-t{width:80px}
`;

export function create(ctx) {
	const { $, $$, prefs, toast, esc } = ctx;
	const unit = () => (prefs.dropUnit === 'pct' ? 'pct' : 'one');
	const farm = () => Math.max(1, Math.min(1000000, Math.round(Number(prefs.farm)) || 100));
	let order = [], orderOf = 0, sort = { k: 'rate', dir: -1 }, dsOf = null, ds = new Map(), extra = new Map();
	const ready = () => !!ctx.sel() && !!ctx.ficha();
	function natives() {
		const f = ctx.ficha();
		if (dsOf !== f) {
			dsOf = f;
			ds = new Map((f?.ds || []).map(([item, mvp, rate, steal, n, sum]) => [`${item}.${mvp ? 'm' : 'n'}`, { rate, steal: !!steal, n, sum: sum || rate }]));
		}
		return ds;
	}
	const drops = DropRate.model({ natives, text: () => ctx.draft(), write: ctx.write });
	const { now, put } = drops;
	const keys = list => drops.keys(list).filter(k => k !== DRAWS);
	const draws = (list = drops.edits()) => list.get(DRAWS)?.rate || 1;
	const isMvp = () => ctx.ficha()?.ch === 2;
	/** [em quantos outros monstros, % com afixos] do item; o que entrou agora é perguntado ao servidor (`onde`). */
	const about = item => ctx.ficha()?.it?.[item] || extra.get(item) || null;
	const equip = item => ItemMeta.isEquip(item);

	// ------------------------------------------------------------ chance real do prêmio e rendimento
	function odds(list) {
		const all = keys(list).filter(k => split(k).mvp && now(k, list).rate > 0), rates = all.map(k => now(k, list).rate / DropRate.MAX);
		const each = ctx.ficha()?.mm === 2 && !list.has(DRAWS), got = each ? rates : prizeOdds(rates, draws(list));
		return new Map(all.map((k, i) => [k, got[i]]));
	}
	/** Por abate, em média: { items, npc } com as edições de `list`. */
	function yieldOf(list) {
		let items = 0, npc = 0;
		const prize = isMvp() ? odds(list) : new Map();
		for (const k of keys(list)) {
			const { id, mvp } = split(k), s = now(k, list);
			// item comum repetido na lista do jogo: cada linha é um sorteio; equipamento sai um só
			const each = mvp ? prize.get(k) || 0 : (s.was?.n > 1 && !s.chg && !equip(id) ? s.was.sum : s.rate) / DropRate.MAX;
			items += each;
			npc += each * ItemMeta.sellPrice(id);
		}
		return { items, npc };
	}
	function sumText({ items, npc }, n) {
		const zn = ctx.ficha().zn || 0;
		return [`${num((npc + zn) * n)} z`, `${items * n < 10 ? br(items * n, 1) : num(items * n)} itens valendo ${num(npc * n)} z no NPC`, `${num(zn * n)} z do próprio monstro`];
	}
	function head() {
		const ok = ready(), list = drops.edits(), n = farm();
		if (ok) {
			const [total, items, own] = sumText(yieldOf(list), n);
			$('.md-now').innerHTML = `<b class="ui-zeny">${total}</b> = ${items} + ${own}`;
			$('.md-was').textContent = ctx.draft() ? (([t, i, o]) => `No jogo original: ${t} = ${i} + ${o}`)(sumText(yieldOf(new Map()), n)) : 'Média de quem mata sozinho, sem bônus de drop. O zeny do monstro depende do nível dele, não do seu.';
			$('.md-sum').title = 'Venda ao NPC pelo preço normal, sem Overcharge. Prêmio de MVP entra pela chance real de sair. Em grupo que divide EXP, o zeny do monstro é dividido.';
		} else for (const c of ['.md-now', '.md-was']) $(c).textContent = '\u00a0';
		for (const c of ['.md-add', '.md-copy', '.md-q']) $(c).disabled = !ok || ctx.busy();
		$('.md-orig').disabled = !ok || ctx.busy() || !ctx.draft();
		$$('.me-drops .oc-bar .oc-unit button').forEach(b => b.classList.toggle('on', b.dataset.u === unit()));
		$$('.md-list th[data-sort]').forEach(th => { if (th.dataset.sort === sort.k) th.setAttribute('aria-sort', sort.dir > 0 ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort'); });
	}
	const count = () => (ready() ? keys().filter(k => now(k).rate > 0).length : 0);

	// ------------------------------------------------------------ lista
	function sorted(list) {
		const e = drops.edits(), val = k => (sort.k === 'name' ? itemName(split(k).id) : now(k, e).rate);
		return [...list].sort((a, b) => { const x = val(a), y = val(b); return (sort.k === 'name' ? x.localeCompare(y, 'pt-BR') : x - y) * sort.dir || split(a).id - split(b).id; });
	}
	function elseText(item) {
		const a = about(item);
		return !a ? '…' : a[0] ? `${num(a[0])} ${a[0] === 1 ? 'outro monstro' : 'outros'}` : 'só dele';
	}
	function row(k) {
		const { id, mvp } = split(k), tr = document.createElement('tr'), sell = ItemMeta.sellPrice(id);
		tr.dataset.k = k;
		tr.innerHTML = `<td><div class="md-it"><div class="t oc-nm"><b data-item="${id}" title="${esc(itemName(id))}: abrir no Editor de itens">${esc(itemName(id))}</b><small>#${id} · ${esc(ItemMeta.typeText(id) || '')}${sell ? ` · ${num(sell)} z` : ''}</small></div></div></td>
			<td><span class="md-else oc-where" data-item="${id}" title="Ver de onde ele cai, no Editor de itens">${elseText(id)}</span></td>${DropRate.cells(mvp)}`;
		tr.querySelector('.md-it').prepend(ItemSlot.create({ ITID: id, IsIdentified: 1 }, {}));
		return tr;
	}
	const fill = (tr, list, typing = false) => DropRate.fillRow(tr, now(tr.dataset.k, list), { unit: unit(), busy: ctx.busy(), typing });
	/** "sai em 25%": muda em todos os prêmios quando um muda. */
	function prizes(list = drops.edits()) {
		const o = odds(list);
		for (const tr of $('.md-prize').querySelectorAll('tr[data-k]')) {
			const p = o.get(tr.dataset.k), el = tr.querySelector('.oc-prizest');
			el.textContent = p === undefined ? '\u00a0' : `sai em ${br(p * 100, p < 0.01 ? 2 : 1)}%`;
			el.title = 'A chance de este prêmio sair numa morte, contando os outros prêmios e os sorteios';
		}
		const sel = $('.md-draws');
		if (sel) { sel.value = String(draws(list)); sel.disabled = ctx.busy(); }
	}
	const SEC = {
		n: '<tr class="sec"><td colspan="5"><div class="in">Drops normais<small>cada item tem o próprio sorteio; equipamento cai no máximo 1 por abate, parte das vezes com afixos</small></div></td></tr>',
		m: `<tr class="sec"><td colspan="5"><div class="in">Prêmio de MVP<small>direto para quem fez mais dano, em ordem sorteada</small><label title="Cada sorteio entrega um prêmio, e quem já saiu não repete">Sorteios por morte
			<span class="ui-select"><select class="md-draws">${Array.from({ length: DRAWS_MAX }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}</select></span></label></div></td></tr>`,
	};
	const none = text => { const tr = document.createElement('tr'); tr.className = 'none'; tr.innerHTML = `<td colspan="5" class="ui-muted">${text}</td>`; return tr; };
	function filter() {
		const q = lower($('.md-q').value.trim());
		for (const tr of $$('.md-body tr[data-k]')) { const { id } = split(tr.dataset.k); tr.hidden = !!q && !(/^\d+$/.test(q) ? String(id).startsWith(q) : lower(itemName(id)).includes(q)); }
	}
	let built = '';
	function paint() {
		if (!ctx.visible('drops')) return;
		const id = ctx.sel();
		head();
		if (!ready()) {
			if (orderOf !== id) { $('.md-norm').replaceChildren(); $('.md-prize').replaceChildren(); $('.md-maps').replaceChildren(); built = ''; orderOf = 0; }
			return;
		}
		const list = drops.edits(), all = keys(list);
		if (orderOf !== id) { order = sorted(all); orderOf = id; $('.md-q').value = ''; built = ''; }
		else for (const k of all) if (!order.includes(k)) order.push(k);
		const want = `${id}|${isMvp()}|${order.join()}`;
		if (built !== want) {
			const have = built.startsWith(`${id}|`) ? new Map($$('.md-body tr[data-k]').map(tr => [tr.dataset.k, tr])) : new Map();
			for (const [sel, mvp, empty] of [['.md-norm', false, 'Não solta nada: use Adicionar item…'], ['.md-prize', true, 'Sem prêmio.']]) {
				const box = $(sel), part = order.filter(k => split(k).mvp === mvp);
				box.innerHTML = !mvp || isMvp() || part.length ? SEC[mvp ? 'm' : 'n'] : '';
				if (part.length) box.append(...part.map(k => have.get(k) || row(k)));
				else if (box.children.length) box.append(none(empty));
			}
			built = want;
			filter();
			const dm = ctx.ficha().dm || [];
			$('.md-maps').innerHTML = dm.length ? `<h3 class="ui-sec">Drops do próprio mapa (só leitura)</h3><ul>${dm.slice(0, 60).map(([map, item, rate, own]) => `<li>${esc(itemName(item))}: ${br(rate / 1000, 3)}% em <span data-map="${esc(map)}">${esc(mapDisplay(map))}</span>${own ? '' : ', de qualquer monstro do mapa'}</li>`).join('')}${dm.length > 60 ? `<li class="ui-muted">e mais ${dm.length - 60}</li>` : ''}</ul>` : '';
			ask();
		}
		const typing = ctx.root()?.activeElement;
		for (const tr of $$('.md-body tr[data-k]')) fill(tr, list, typing?.closest?.('tr') === tr && typing.matches('.ui-input'));
		prizes(list);
	}
	/** "Também cai de" do que não veio na ficha (item recém-adicionado). */
	function ask() {
		const miss = [...new Set(order.map(k => split(k).id))].filter(i => !about(i));
		if (!miss.length) return;
		ctx.call(`onde ${miss.join(',')}`).then(body => {
			for (const [k, v] of Object.entries(JSON.parse(body).it)) extra.set(Number(k), v);
			for (const el of $$('.md-else')) el.textContent = elseText(Number(el.dataset.item));
		}).catch(() => {});
	}

	// ------------------------------------------------------------ adicionar e copiar
	function add() {
		const id = ctx.sel(), done = drops.edits(), mvp = isMvp();
		const box = ctx.dialog(`<h3>Adicionar item a ${esc(ctx.nameOf(id))}</h3>${ItemPicker.HTML}
			<div class="oc-how">${CHANCE_FIELD}
				<span class="ui-seg oc-kind"><button data-m="n" class="on">Drop normal</button><button data-m="m"${mvp ? ' title="Vai direto para quem fez mais dano"' : ' disabled title="Só MVP tem prêmio"'}>Prêmio de MVP</button></span>
				<label class="ui-check" title="O Steal não rouba este item do monstro"><input type="checkbox" class="oc-as"><i></i>Protegido contra Steal</label></div>
			<div class="acts"><span class="hint">Equipamento cai no máximo 1 por abate, parte das vezes com afixos.</span><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn pri" data-a="ok" disabled>Adicionar</button></div>`, 'wide oc-dl', () => pick.close());
		const q = s => box.querySelector(s), ok = q('[data-a="ok"]');
		let kind = 'n', field = null;
		const button = chosen => { ok.disabled = !chosen.size || !field?.rate(); ok.textContent = chosen.size > 1 ? `Adicionar ${chosen.size}` : 'Adicionar'; };
		const pick = ItemPicker.attach(box, { taken: item => { const r = now(`${item}.${kind}`, done).rate; return r ? `já cai: ${pct(r)}` : ''; }, changed: button });
		field = DropRate.chanceField(box, { unit, setUnit, changed: () => button(pick.chosen) });
		box.addEventListener('click', e => {
			const k = e.target.closest('.oc-kind button'), a = e.target.closest('[data-a]')?.dataset.a;
			if (k && !k.disabled) {
				kind = k.dataset.m;
				box.querySelectorAll('.oc-kind button').forEach(b => b.classList.toggle('on', b === k));
				q('.oc-as').disabled = kind === 'm';
				pick.refresh();
			} else if (a === 'no') ctx.closeDialog();
			else if (a === 'ok' && pick.chosen.size && field.rate()) {
				const chosen = [...pick.chosen], rate = field.rate(), steal = kind === 'n' && q('.oc-as').checked;
				if (done.size + chosen.length > 500) { toast('No máximo 500 mudanças por monstro.', 'warn'); return; }
				ctx.closeDialog();
				if (ctx.sel() !== id) return;
				put(Object.fromEntries(chosen.map(i => [`${i}.${kind}`, { rate, steal }])));
				paint();
				reveal(`${chosen[chosen.length - 1]}.${kind}`);
				toast(`${chosen.length === 1 ? itemName(chosen[0]) : `${chosen.length} itens`} na lista. Vale ao Salvar.`, 'ok');
			}
		});
		pick.focus();
	}
	/** Rola só a lista até a linha (nunca scrollIntoView: rola a página do jogo). */
	function reveal(k) {
		const tr = $$('.md-body tr[data-k]').find(x => x.dataset.k === k), box = $('.md-list');
		if (tr) box.scrollTop += tr.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2;
	}
	function copy() {
		const id = ctx.sel();
		let from = 0, all = false;
		const box = ctx.dialog(`<h3>Copiar os drops de qual monstro?</h3><div class="mp-flt"><input class="mc-q" data-ui-search placeholder="Nome ou ID do monstro"></div><div class="md-pick"></div>
			<div class="oc-how"><span class="ui-seg oc-kind"><button data-m="add" class="on" title="O que ele já solta fica; item igual passa a ter a chance do outro">Juntar aos que já tem</button><button data-m="all" title="O que ele solta hoje sai da lista">Trocar a lista inteira</button></span></div>
			<div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn pri" data-a="ok" disabled>Copiar</button></div>`, 'wide oc-dl');
		const q = s => box.querySelector(s), list = q('.md-pick');
		let timer = 0;
		const find = () => {
			const text = lower(q('.mc-q').value.trim()), byId = /^\d+$/.test(text);
			const hits = ctx.mobs().filter(m => m.id !== id && (byId ? String(m.id).startsWith(text) : !text || lower(m.name).includes(text) || lower(m.en).includes(text))).sort((a, b) => a.lv - b.lv || a.id - b.id);
			list.innerHTML = hits.slice(0, 200).map(m => `<div class="mp-row${m.id === from ? ' on' : ''}" data-id="${m.id}">${MobPicker.canvasHtml(m.id)}<div class="t"><div class="n"><b>${esc(m.name)}</b>${MobPicker.tag(m)}</div><small>${MobPicker.line(m)}</small></div><div class="mp-where">${MobPicker.whereHtml(m)}</div></div>`).join('')
				+ (hits.length > 200 ? `<div class="hint" style="padding:8px">Mostrando 200 de ${num(hits.length)}: busque pelo nome.</div>` : '') || '<div class="ui-empty">Nenhum monstro com esse nome.</div>';
			MobPicker.watch(list);
		};
		q('.mc-q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(find, 150); });
		box.addEventListener('click', e => {
			const r = e.target.closest('.mp-row'), k = e.target.closest('.oc-kind button'), a = e.target.closest('[data-a]')?.dataset.a;
			if (r) { from = Number(r.dataset.id); list.querySelectorAll('.mp-row').forEach(x => x.classList.toggle('on', x === r)); q('[data-a="ok"]').disabled = false; }
			else if (k) { all = k.dataset.m === 'all'; box.querySelectorAll('.oc-kind button').forEach(b => b.classList.toggle('on', b === k)); }
			else if (a === 'no') ctx.closeDialog();
			else if (a === 'ok' && from) { ctx.closeDialog(); copyFrom(id, from, all); }
		});
		find();
		q('.mc-q').focus({ preventScroll: true });
	}
	async function copyFrom(id, from, all) {
		try {
			const f = JSON.parse(await ctx.call(`get ${from}`)), changes = {};
			if (ctx.sel() !== id || !ready()) return;
			if (all) for (const k of keys()) changes[k] = { rate: 0 };
			let n = 0, skipped = 0;
			const src = new Map((f.ds || []).map(([i, mvp, rate, steal]) => [`${i}.${mvp ? 'm' : 'n'}`, { rate, steal: !!steal }]));
			for (const [k, e] of parseEdits(f.dr)) src.set(k, e);
			for (const [k, e] of src) {
				if (!e.rate || k === DRAWS) continue;
				if (split(k).mvp && !isMvp()) { skipped++; continue; }   // prêmio só existe em MVP
				changes[k] = e;
				n++;
			}
			if (!n) { toast(`${ctx.nameOf(from)} não tem drop que sirva aqui.`, 'warn'); return; }
			put(changes);
			paint();
			toast(`${n} ${n === 1 ? 'drop copiado' : 'drops copiados'} de ${ctx.nameOf(from)}${skipped ? ` (${skipped} de prêmio ficaram de fora: este não é MVP)` : ''}. Vale ao Salvar.`, 'ok');
		} catch (error) { toast(error.message || String(error), 'bad'); }
	}
	function setUnit(u) { prefs.dropUnit = u; prefs.save?.(); paint(); }

	// ------------------------------------------------------------ ligações
	$('.md-add').addEventListener('click', () => { if (ready()) add(); });
	$('.md-copy').addEventListener('click', () => { if (ready()) copy(); });
	$('.md-orig').addEventListener('click', () => { ctx.write(''); paint(); });
	$('.me-drops .oc-bar').addEventListener('click', e => { const b = e.target.closest('.oc-unit [data-u]'); if (b) setUnit(b.dataset.u); });
	let timer = 0;
	$('.md-q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(filter, 120); });
	const field = $('.md-n');
	field.value = String(farm());
	field.addEventListener('input', () => { const n = Number(field.value.replace(/\D/g, '')); if (n > 0) { prefs.farm = n; prefs.save?.(); head(); } });
	field.addEventListener('change', () => { field.value = String(farm()); });
	const table = $('.md-list');
	table.querySelector('thead').addEventListener('click', e => {
		const th = e.target.closest('[data-sort]');
		if (!th || !ready()) return;
		sort = { k: th.dataset.sort, dir: sort.k === th.dataset.sort ? -sort.dir : th.dataset.sort === 'name' ? 1 : -1 };
		order = sorted(order);
		paint();
	});
	for (const body of $$('.md-body')) DropRate.bindRows(body, { model: drops, unit, after: (tr, typing) => { head(); fill(tr, undefined, typing); prizes(); } });
	table.addEventListener('change', e => {
		if (!e.target.matches('.md-draws')) return;
		const n = Number(e.target.value);
		put({ [DRAWS]: n > 1 ? { rate: n, steal: false } : null });
		head();
		prizes();
	});
	table.addEventListener('click', e => { const el = e.target.closest('[data-item]'); if (el) globalThis.__itemEditor?.open(Number(el.dataset.item), 'drops'); });
	MapTooltip.delegate(table, '[data-map]', el => el.dataset.map);

	return { paint, count, forget: () => { orderOf = 0; } };
}

/** Uma linha do histórico em texto: "Jellopy: 0,2% → tirado". */
export function opText([item, mvp, r0, s0, r1, s1]) {
	if (item === 0) return `Sorteios do prêmio: ${r0 < 0 ? 1 : r0} → ${r1 < 0 ? 1 : r1}`;
	const say = r => (r < 0 ? 'como no jogo' : r === 0 ? 'não cai' : pct(r));
	return `${itemName(item)}${mvp ? ' (prêmio)' : ''}: ${r0 === r1 && s0 !== s1 ? `${say(r1)}, ${s1 ? 'protegido contra Steal' : 'sem proteção contra Steal'}` : `${say(r0)} → ${say(r1)}`}`;
}
export default { HTML, CSS, create, opText };
