/**
 * DropRate — o que as duas abas de drops têm em comum: "Onde cai" do Editor de itens (#942) e "Drops" do Editor de monstros (#1046).
 * Texto das edições (o mesmo do servidor, mobedit.hpp), chance ("1 em N" ou %), estado de cada drop, células e cliques da linha.
 * `id` = o outro lado: o monstro, no Editor de itens; o item, no de monstros. Chave de um drop: "id.n" (normal) ou "id.m" (prêmio de MVP).
 *
 *   const m = DropRate.model({ natives: () => Map, text: () => draft, write: texto => ... });   // natives: chave → { rate, steal, n, sum }
 *   m.now(chave) → { rate (0 = tirado), steal, was: o do jogo ou null, chg }   m.put({ chave: { rate, steal } | null })   m.sources()
 *   tr.innerHTML = `<td>…</td><td>…</td>${DropRate.cells(mvp)}`;   DropRate.fillRow(tr, m.now(chave), { unit, busy, typing })
 *   DropRate.bindRows(tbody, { model: m, unit: () => 'one', after: (tr, digitando) => ... });
 *   DropRate.rebase(base, meu, novo)   // outro editor salvou com o rascunho aberto: as mudanças daqui por cima do que está no jogo agora
 */
export const MAX = 10000;   // 100%, em 0,01%
export const DEFAULT_RATE = 20;   // 1 em 500

// ---------------------------------------------------------------- texto <-> edições
/** "1002.n.20.0_1039.m.500.1" → Map("1002.n" → { rate, steal }); rate 0 = tirado. */
export function parseEdits(text) {
	const out = new Map();
	for (const tok of String(text || '').split('_')) {
		const [id, list, rate, steal] = tok.split('.');
		if (id && (list === 'n' || list === 'm')) out.set(`${Number(id)}.${list}`, { rate: Number(rate) || 0, steal: steal === '1' });
	}
	return out;
}
export const split = key => { const [id, list] = key.split('.'); return { id: Number(id), mvp: list === 'm' }; };
/** Na ordem do servidor (id, depois drop antes de prêmio): o mesmo conteúdo dá sempre o mesmo texto. */
export function editsText(edits) {
	const cmp = (a, b) => { const x = split(a), y = split(b); return x.id - y.id || x.mvp - y.mvp; };
	return [...edits.keys()].sort(cmp).map(k => { const e = edits.get(k); return `${k}.${e.rate}.${e.rate && e.steal ? 1 : 0}`; }).join('_');
}
/** O que mudou de `base` para `mine`, por cima de `theirs` (os três em texto). */
export function rebase(base, mine, theirs) {
	const b = parseEdits(base), m = parseEdits(mine), out = parseEdits(theirs), one = (map, k) => { const e = map.get(k); return e ? `${e.rate}.${e.steal}` : ''; };
	for (const k of new Set([...b.keys(), ...m.keys()])) {
		if (one(b, k) === one(m, k)) continue;
		if (m.has(k)) out.set(k, m.get(k)); else out.delete(k);
	}
	return editsText(out);
}

// ---------------------------------------------------------------- chance
export const br = (n, d) => n.toLocaleString('pt-BR', { maximumFractionDigits: d });
export const pct = rate => `${br(rate / 100, 2)}%`;
const perKill = rate => MAX / rate;
export const oneIn = rate => { const n = perKill(rate); return br(n, n < 10 ? 2 : 0); };
/** "1.000", "2,5" ou "2.5" → número (NaN se não der). */
function typed(text) {
	let s = String(text || '').trim();
	if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
	else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
	return s && /^\d*\.?\d*$/.test(s) ? Number(s) : NaN;
}
/** O que foi digitado, na unidade escolhida, → chance em 0,01% (0 = não dá). */
export function rateOf(text, unit) {
	const n = typed(text);
	if (!(n > 0)) return 0;
	const rate = unit === 'pct' ? n * 100 : n < 1 ? 0 : MAX / n;
	return rate ? Math.min(MAX, Math.max(1, Math.round(rate))) : 0;
}
export const shown = (rate, unit) => (unit === 'pct' ? br(rate / 100, 2) : oneIn(rate));
/** A outra leitura da mesma chance e a conta de abates. */
export const explain = (rate, unit) => (rate >= MAX ? 'cai sempre' : unit === 'pct' ? `média: 1 em ${oneIn(rate)} abates` : `${pct(rate)} · média ${br(perKill(rate), perKill(rate) < 10 ? 1 : 0)} abates`);
export const UNITS = '<span class="ui-seg oc-unit" title="Como digitar a chance"><button data-u="one">1 em N</button><button data-u="pct">%</button></span>';
export const CHANCE_TIP = 'A chance que vale no jogo, sem os bônus do personagem. Vai de 0,01% (1 em 10.000) a 100%, em passos de 0,01%';

export const CSS = `
.oc-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;flex:none;min-height:30px}
.oc-bar .ui-btn,.oc-bar .ui-seg{flex:none}
.oc-bar .grow{flex:1}
.oc-bar .ui-search{width:170px;flex:none}
.oc-list{flex:1;min-height:0;overflow:auto}
.oc-list table{table-layout:fixed;width:100%;min-width:660px}
.oc-list .c2{width:21%}.oc-list .c3{width:158px}.oc-list .c4{width:104px}.oc-list .c5{width:128px}
.oc-list td{height:46px;padding-top:3px;padding-bottom:3px;vertical-align:middle}
.oc-list tr[hidden]{display:none}
.oc-sub{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.oc-ch{display:flex;align-items:center;gap:5px;color:var(--ui-tx-2)}
.oc-ch .ui-input{width:84px;flex:none;text-align:right;font-variant-numeric:tabular-nums;min-height:0;height:24px}
.oc-ch .p{width:32px;flex:none;text-align:right;white-space:nowrap;overflow:hidden}.oc-ch .s{width:12px;flex:none}
.oc-ch.pct .p{visibility:hidden;width:0}.oc-ch:not(.pct) .s{visibility:hidden}
.oc-sub{font-variant-numeric:tabular-nums}
.oc-act{display:flex;gap:4px;align-items:center;justify-content:flex-end}
.oc-act .ui-btn{min-width:88px;padding-left:4px;padding-right:4px}
.oc-st{display:flex;height:16px;margin-top:3px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);white-space:nowrap}
.oc-st i{transform:scale(.8)}
.oc-back{visibility:hidden}
tr.chg .oc-back{visibility:visible}
tr.out .oc-nm b,tr.out .oc-ch,tr.out .oc-where,tr.out .oc-sub{text-decoration:line-through;opacity:.6}
.oc-how{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;flex:none}
.oc-how .oc-ex{min-width:190px;color:var(--ui-tx-3);font-variant-numeric:tabular-nums}
.oc-dl [data-a="ok"]{min-width:150px}
`;

// ---------------------------------------------------------------- estado de cada drop
export function model({ natives, text, write }) {
	const edits = () => parseEdits(text());
	const now = (key, list = edits()) => {
		const was = natives().get(key) || null, e = list.get(key);
		return { rate: e ? e.rate : was?.rate || 0, steal: e ? e.steal : !!was?.steal, was, chg: !!e };
	};
	return {
		edits, now,
		keys: (list = edits()) => [...new Set([...natives().keys(), ...list.keys()])],
		sources(list = edits()) { return this.keys(list).filter(k => now(k, list).rate > 0); },
		/** Muda drops no rascunho: { chave: { rate, steal } | null (como no jogo) }. Edição igual ao jogo não é edição. */
		put(changes) {
			const list = edits();
			for (const [key, e] of Object.entries(changes)) {
				const was = natives().get(key);
				const same = !e || (was ? e.rate === was.rate && (!e.rate || !!e.steal === was.steal) : !e.rate);
				if (same) list.delete(key);
				else list.set(key, { rate: e.rate, steal: !!e.steal });
			}
			write(editsText(list));
		},
	};
}

// ---------------------------------------------------------------- linha da tabela: chance, origem e ações (as duas primeiras colunas são da aba)
export const cells = mvp => `<td><div class="oc-ch"><span class="p">1 em</span><input class="ui-input" inputmode="decimal" title="${CHANCE_TIP}"><span class="s">%</span></div><div class="oc-sub">&nbsp;</div></td>
	<td><span class="ui-tag oc-tag"></span>${mvp ? '<div class="oc-st oc-prizest" title="Vai direto para quem fez mais dano">prêmio de MVP</div>'
		: '<label class="ui-check oc-st" title="Marcado: o Steal não rouba este item do monstro"><input type="checkbox" class="oc-steal"><i></i>sem Steal</label>'}</td>
	<td><div class="oc-act"><button class="ui-iconbtn oc-back" title="Voltar ao do jogo">↺</button><button class="ui-btn sm oc-out"></button></div></td>`;

export function fillRow(tr, s, { unit, busy = false, typing = false }) {
	const last = Number(tr.dataset.last) || s.was?.rate || DEFAULT_RATE;
	if (s.rate) tr.dataset.last = s.rate;
	const rate = s.rate || last, input = tr.querySelector('.oc-ch .ui-input'), off = !s.rate;
	tr.classList.toggle('out', off);
	tr.classList.toggle('chg', s.chg && !!s.was);
	tr.querySelector('.oc-ch').classList.toggle('pct', unit === 'pct');
	if (!typing) input.value = shown(rate, unit);
	input.disabled = off || busy;
	tr.querySelector('.oc-sub').textContent = (rate >= MAX && split(tr.dataset.k).mvp ? 'acerta sempre' : explain(rate, unit)) + (s.was?.n > 1 && !s.chg ? ` · ${s.was.n} vezes na lista` : '');
	const steal = tr.querySelector('.oc-steal');
	if (steal) { steal.checked = s.steal; steal.disabled = off || busy; }
	const tag = tr.querySelector('.oc-tag');
	tag.textContent = off ? 'tirado' : !s.was ? 'criado' : s.chg ? 'mudado' : 'do jogo';
	tag.className = `ui-tag oc-tag ${off ? 'bad' : !s.was ? 'ac' : s.chg ? 'warn' : ''}`;
	tag.title = s.was && s.chg ? `No jogo: ${pct(s.was.rate)} (1 em ${oneIn(s.was.rate)})${s.was.steal ? ', sem Steal' : ''}` : '';
	const out = tr.querySelector('.oc-out');
	out.textContent = off ? 'Pôr de volta' : 'Tirar';
	out.disabled = tr.querySelector('.oc-back').disabled = busy;
}

/** Cliques e teclas das linhas. `after(tr, digitando)`: a aba redesenha a linha e o que depende dela. */
export function bindRows(body, { model: m, unit, after }) {
	body.addEventListener('input', e => {
		if (!e.target.matches('.oc-ch .ui-input')) return;
		const tr = e.target.closest('tr'), rate = rateOf(e.target.value, unit());
		if (!rate) { tr.querySelector('.oc-sub').textContent = 'de 0,01% a 100%'; return; }
		m.put({ [tr.dataset.k]: { rate, steal: m.now(tr.dataset.k).steal } });
		after(tr, true);
	});
	body.addEventListener('change', e => {
		const tr = e.target.closest('tr[data-k]');
		if (!tr) return;
		if (e.target.matches('.oc-steal')) m.put({ [tr.dataset.k]: { rate: m.now(tr.dataset.k).rate, steal: e.target.checked } });
		after(tr, false);   // no campo de chance: mostra o valor que ficou (passos de 0,01%)
	});
	body.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.oc-ch .ui-input')) e.target.blur(); });
	body.addEventListener('click', e => {
		const tr = e.target.closest('tr[data-k]'), k = tr?.dataset.k;
		if (e.target.closest('.oc-back')) m.put({ [k]: null });
		else if (e.target.closest('.oc-out')) {
			const s = m.now(k);
			m.put({ [k]: s.rate ? { rate: 0 } : s.was ? null : { rate: Number(tr.dataset.last) || DEFAULT_RATE, steal: false } });
		} else return;
		after(tr, false);
	});
}

/** O campo de chance de um diálogo de adicionar (`.oc-rate`, UNITS, `.oc-ex`). Devolve { rate() }. */
export function chanceField(box, { unit, setUnit, changed }) {
	const q = s => box.querySelector(s);
	let rate = DEFAULT_RATE;
	const draw = write => {
		const u = unit();
		q('.oc-ch').classList.toggle('pct', u === 'pct');
		box.querySelectorAll('.oc-unit button').forEach(b => b.classList.toggle('on', b.dataset.u === u));
		if (write) q('.oc-rate').value = shown(rate || DEFAULT_RATE, u);
		q('.oc-ex').textContent = rate ? explain(rate, u) : 'Digite a chance';
	};
	box.addEventListener('input', e => { if (e.target.matches('.oc-rate')) { rate = rateOf(e.target.value, unit()); draw(false); changed(); } });
	box.addEventListener('change', e => { if (e.target.matches('.oc-rate')) draw(!!rate); });   // mostra o valor que vai valer (passos de 0,01%)
	box.addEventListener('click', e => { const u = e.target.closest('.oc-unit button'); if (u) { setUnit(u.dataset.u); draw(true); } });
	draw(true);
	return { rate: () => rate };
}
export const CHANCE_FIELD = `<span class="oc-ch"><span class="p">1 em</span><input class="ui-input oc-rate" inputmode="decimal" title="${CHANCE_TIP}"><span class="s">%</span></span>${UNITS}<span class="oc-ex"></span>`;

export default { MAX, DEFAULT_RATE, parseEdits, split, editsText, rebase, br, pct, oneIn, rateOf, shown, explain, UNITS, CHANCE_TIP, CHANCE_FIELD, CSS, model, cells, fillRow, bindRows, chanceField };
