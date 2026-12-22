/**
 * ComboPane — modo Combos do Editor de itens (#938): os conjuntos de itens (bônus que liga com todas as peças de uma combinação
 * vestidas). Plano: ro-source/docs/editor-itens/PLANO.md → "Fase 2b"; prévia aprovada: ro-source/docs/editor-itens/preview.html.
 *
 * - Ocupa a janela inteira abaixo do título (lista à esquerda, abas dos conjuntos abertos, ficha, rodapé próprio); o seletor
 *   Itens | Combos fica no título.
 * - Abas (DocTabs do kit): cada conjunto aberto guarda o próprio rascunho; clique na lista abre aba provisória (itálico), clique
 *   duplo fixa. Ctrl+W / Ctrl+Tab da janela valem aqui quando o modo Combos está na frente (closeActive / cycle).
 * - Peças: combinações com peças em comum aparecem como "Em todas" + as variações (ex.: armadura + botas + manto + 1 de 12 armas).
 *   Tooltip de item em toda peça e ícone (ItemTooltip.delegate, data-tip-item).
 * - Lista: ícones das peças, busca por nome/ID de qualquer peça, filtros (Editados, Criados, Desligados, tipo de peça, quantas
 *   peças, uma ou várias combinações).
 * - Servidor: @itemedui combos | combo <gid> | comboset <gid|0> n= p= s= off= | combodel <gid> (itemedit.hpp).
 * - Script: CodeArea do kit; Validar pelo @itemedui check. Bloco "When equipped with …" sugerido (ScriptDesc) para copiar.
 *
 *   const combos = ComboPane.create(ctx);   combos.show(gid?)  combos.hide()  combos.newWith(id)  combos.visible()
 *   ComboPane.summarize(linhas) / title(linhas) / piecesHtml(comuns, variações, idDoItem)   (também a aba Combos da ficha)
 */
import CodeArea from 'UI/Components/UiTheme/CodeArea.js';
import ScriptDesc from './ScriptDesc.js';
import { scriptCompletions, errText } from './BonusPane.js';
import FxRecipes from './FxRecipes.js';

const PAGE = 150;
const FLAG = { 1: 'editado', 2: 'criado', 4: 'desligado' };
const ICONS = 5;
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const parseP = p => String(p || '').split(';').filter(Boolean).map(x => x.split(',').map(Number).filter(Boolean));
const textP = list => list.filter(l => l.length).map(l => [...l].sort((a, b) => a - b).join(',')).join(';');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let nameOf = id => `#${id}`;

/** Peças em todas as combinações (na ordem da 1ª) e o que muda em cada uma. Uma combinação só: tudo em `common`. */
export function summarize(lines) {
	if (!lines.length) return { common: [], variants: [] };
	if (lines.length === 1) return { common: [...lines[0]], variants: [] };
	const common = lines[0].filter(id => lines.every(l => l.includes(id)));
	return { common, variants: lines.map(l => l.filter(id => !common.includes(id))) };
}
/** Nome curto: "A + B + C" ou "A + B + 1 de 12". */
export function title(lines) {
	const { common, variants } = summarize(lines);
	const base = common.map(nameOf).join(' + ');
	if (!variants.length) return base || '(sem peças)';
	return `${base}${base ? ' + ' : ''}1 de ${variants.length}`;
}
const chip = (id, me, extra = '') => `<span class="cpart${id === me ? ' me' : ''}" data-tip-item="${id}"><span class="ic" data-id="${id}"></span><span>${esc(nameOf(id))}<small>#${id}${id === me ? ' · este item' : ''}</small></span>${extra}</span>`;
/** Peças só para ler (aba Combos da ficha): "Em todas" e "E uma destas". */
export function piecesHtml(common, variants, me) {
	const plus = '<span class="plus">+</span>';
	if (!variants.length) return `<div class="cmb"><span class="cmb-k">Peças</span><div class="cmb-p">${common.map(id => chip(id, me)).join(plus)}</div></div>`;
	return `${common.length ? `<div class="cmb"><span class="cmb-k">Em todas</span><div class="cmb-p">${common.map(id => chip(id, me)).join(plus)}</div></div>` : ''}
		<div class="cmb"><span class="cmb-k">${common.length ? 'E uma destas' : 'Uma destas'} <b>${variants.length}</b></span><div class="cmb-p cmb-opts">${variants.map((v, i) =>
		`<span class="cmb-opt"><span class="ord">${i + 1}</span>${v.length ? v.map(id => chip(id, me)).join(plus) : '<span class="hint">(só as de cima)</span>'}</span>`).join('')}</div></div>`;
}

export const HTML = `<div class="ie-cmode" hidden>
	<div class="cm-side">
		<div class="flt">
			<input class="cm-q" data-ui-search placeholder="ID ou nome de qualquer peça">
			<div class="chips cm-chips"><button class="ui-chip" data-c="all">Todos</button><button class="ui-chip" data-c="1">Editados <span class="n" data-n="1">0</span></button>
				<button class="ui-chip" data-c="2">Criados <span class="n" data-n="2">0</span></button><button class="ui-chip" data-c="4">Desligados <span class="n" data-n="4">0</span></button></div>
			<div class="cm-flt">
				<span class="ui-select" title="Tem pelo menos uma peça deste tipo"><select class="cm-cat"></select></span>
				<span class="ui-select" title="Quantas peças numa combinação"><select class="cm-np"><option value="">Peças: todas</option><option value="2">2 peças</option><option value="3">3 peças</option><option value="4">4 ou mais</option></select></span>
				<span class="ui-select" title="Uma combinação só ou várias versões (ex.: a mesma armadura com 12 armas)"><select class="cm-nc"><option value="">Versões: todas</option><option value="1">Uma só</option><option value="n">Várias versões</option></select></span>
			</div>
			<span class="hint cm-total">&nbsp;</span>
		</div>
		<div class="list cm-list ui-list"></div>
		<div class="tail"><button class="ui-btn sm pri cm-new">+ Novo combo</button></div>
	</div>
	<div class="cm-main">
		<div class="cm-tabs" title="Conjuntos abertos: clique troca; botão do meio ou Ctrl+W fecha; Ctrl+Tab passa"></div>
		<div class="head cm-head">
			<label class="ui-field cm-namef"><span>Nome do conjunto <small class="hint">(só para você achar; o jogo não mostra)</small></span><input class="ui-input cm-name" maxlength="120"></label>
			<span class="grow"></span><span class="ui-tag cm-tag">&nbsp;</span>
		</div>
		<div class="cm-body">
			<div class="col grow cm-l">
				<div class="ui-sec cm-sec">Peças <small class="hint">o bônus liga quando TODAS as peças de uma combinação estão vestidas</small></div>
				<div class="cm-vars"></div>
				<div class="row cm-addrow"><button class="ui-btn sm cm-addvar" title="Outra combinação: as peças de &quot;Em todas&quot; mais a que você escolher">+ Outra combinação</button>
					<span class="hint">Escolha as peças pelo nome ou ID; o servidor grava o AegisName sozinho.</span></div>
				<div class="slab"><span><b>Script do combo</b> <small>vale enquanto o conjunto estiver completo</small></span></div>
				<div class="code cm-script"></div>
				<div class="bbar"><button class="ui-btn sm cm-check" title="O servidor compila sem gravar">Validar</button><span class="bres cm-res">&nbsp;</span></div>
			</div>
			<div class="col fixed cm-r">
				<div class="ui-card"><h3 class="ui-sec">Como aparece na descrição</h3><div class="ui-card-body">
					<pre class="cm-desc">&nbsp;</pre>
					<div class="hint">Sugestão a partir do script. Cole na descrição de cada peça (aba Texto), no bloco "When equipped with…".</div>
					<div class="row"><button class="ui-btn sm cm-copy">Copiar o bloco</button></div>
					<div class="cm-open"></div>
				</div></div>
				<div class="ui-card cm-fxcard"><h3 class="ui-sec">Efeitos por script <small class="hint">receitas: escolha o efeito, Inserir ou Copiar</small></h3><div class="ui-card-body cm-fx"></div></div>
			</div>
		</div>
		<div class="ui-win-foot foot cm-foot"><span class="st cm-st">&nbsp;</span><span class="grow"></span>
			<button class="ui-btn ghost cm-off" disabled title="Desliga o conjunto no jogo sem apagar (vale ao Salvar)">Desligar</button>
			<button class="ui-btn ghost danger cm-del" disabled title="Nativo: volta ao do item_db. Criado: apaga (2 cliques)">Voltar ao original</button>
			<button class="ui-btn ghost cm-discard" disabled>Descartar</button>
			<button class="ui-btn pri cm-save" disabled>Salvar</button></div>
	</div>
</div>`;

export const CSS = `
.ie-cmode{position:absolute;left:0;right:0;bottom:0;top:var(--ie-title-h,36px);display:flex;background:var(--ui-bg);z-index:5}
.ie-cmode[hidden]{display:none}
.cm-side{width:var(--ie-left,300px);flex:none;display:flex;flex-direction:column;border-right:1px solid var(--ui-line);min-height:0}
.cm-side .flt{padding:var(--ui-pad);display:flex;flex-direction:column;gap:6px}
.cm-flt{display:grid;grid-template-columns:1fr 1fr;gap:4px}
.cm-flt .ui-select:first-child{grid-column:1/3}
.cm-side .tail{padding:var(--ui-pad);border-top:1px solid var(--ui-line);display:flex}
.cm-side .tail .ui-btn{flex:1}
.cm-list{flex:1;min-height:0;overflow:auto}
.cm-list .ui-li{gap:6px;padding:4px 8px;flex:none;content-visibility:auto;contain-intrinsic-size:auto 58px;align-items:flex-start;flex-direction:column}
.cm-list .ui-li .r1{display:flex;gap:6px;align-items:center;width:100%;min-width:0}
.cm-list .ui-li .nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cm-list .ui-li .ics{display:flex;gap:2px;align-items:center;min-height:24px}
.cm-list .ui-li .ics img{width:24px;height:24px;image-rendering:pixelated}
.cm-list .ui-li .ics .mo{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);margin-left:4px}
.cm-list .ui-li .ui-tag{flex:none}
.cm-list .more{padding:8px;color:var(--ui-tx-3)}
.cm-main{flex:1;min-width:0;display:flex;flex-direction:column}
.cm-head{gap:10px}
.cm-namef{min-width:260px;max-width:420px;flex:1}
.cm-namef small{font-weight:400}
.cm-tag{min-width:110px;text-align:center}
.cm-body{flex:1;min-height:0;display:flex;padding:var(--ui-pad);gap:0}
.cm-l{min-width:360px}
.cm-sec small{font-weight:400;margin-left:6px}
.cm-vars{flex:none;max-height:42%;min-height:46px;overflow:auto;display:flex;flex-direction:column;gap:6px}
.cm-grp{display:flex;flex-direction:column;gap:4px}
.cm-grp>.k{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.cvrow{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:var(--ui-r-md);background:var(--ui-card-bg);border:1px solid var(--ui-line)}
.cvrow.all{border-color:var(--ui-ac-line)}
.cvrow .ord{width:22px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);flex:none;font-variant-numeric:tabular-nums;text-align:right}
.cvrow .cvar{flex:1;display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
.cpart{display:inline-flex;align-items:center;gap:6px;padding:2px 6px 2px 2px;border-radius:var(--ui-r-md);background:var(--ui-well);font-size:calc(var(--ui-fs) - 1px)}
.cpart img{width:24px;height:24px;image-rendering:pixelated}
.cpart small{display:block;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 3px)}
.cpart.me{box-shadow:inset 0 0 0 1px var(--ui-ac-line)}
.cpart .x{cursor:pointer;color:var(--ui-tx-3);padding:0 2px}
.cpart .x:hover{color:var(--ui-bad)}
.plus{color:var(--ui-tx-3);margin:0 2px}
.cm-addrow{margin:6px 0 10px;flex:none}
.cm-script{flex:1;min-height:90px}
.cm-r{width:420px;margin-left:var(--ui-gap)}
.cm-offl{margin:6px 0;padding-left:18px;max-height:240px;overflow:auto;text-align:left}
.cm-offl li{margin:2px 0}
.cm-offl code{font-family:var(--ui-mono);color:var(--ui-ac)}
.cm-r{display:flex;flex-direction:column;min-height:0}
.cm-fxcard{flex:1;min-height:0;display:flex;flex-direction:column}
.cm-fxcard .ui-sec small{font-weight:400;text-transform:none;letter-spacing:0;margin-left:6px}
.cm-fx{flex:1;min-height:0;display:flex;flex-direction:column}
.cm-desc{margin:0;padding:6px 8px;border-radius:var(--ui-r-sm);background:var(--ui-well);font:calc(var(--ui-fs) - 1px)/1.5 var(--ui-mono);white-space:pre-wrap;word-break:break-word;height:110px;overflow:auto}
.cm-open{display:flex;flex-direction:column;gap:2px;margin-top:6px;max-height:130px;overflow:auto}
.cm-open a{color:var(--ui-info);cursor:pointer;font-size:calc(var(--ui-fs) - 1px)}
.cm-foot{flex:none}
/* peças só para ler (aba Combos da ficha): "Em todas" e "E uma destas" */
.cmb{display:grid;grid-template-columns:104px 1fr;gap:6px;align-items:start}
.cmb-k{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);padding-top:6px}
.cmb-k b{color:var(--ui-tx-2);font-weight:600}
.cmb-p{display:flex;flex-wrap:wrap;gap:4px 2px;align-items:center}
.cmb-opts{gap:6px}
.cmb-opt{display:inline-flex;align-items:center;gap:4px;padding:2px 6px 2px 4px;border:1px solid var(--ui-line);border-radius:var(--ui-r-md)}
.cmb-opt .ord{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 3px);font-variant-numeric:tabular-nums}
.cpane .cset{border:1px solid var(--ui-line);border-radius:var(--ui-r-lg);background:var(--ui-card-bg);padding:10px 12px;display:flex;flex-direction:column;gap:8px}
.cpane .cset-h{display:flex;align-items:center;gap:8px}
.cpane .cset-h .grow{flex:1}
.cpane .cscr{margin:0;padding:6px 8px;border-radius:var(--ui-r-sm);background:var(--ui-well);font:calc(var(--ui-fs) - 1px)/1.5 var(--ui-mono);white-space:pre-wrap;max-height:110px;overflow:auto}
`;

export function create(ctx) {
	const { $, $$, prefs, call, toast } = ctx;
	nameOf = ctx.nameOf;
	let list = null, loading = null;            // [[gid, flags, "a,b;c,d", nome]]
	const meta = new Map();                      // gid -> { text, cats:Set, np, nc } (busca e filtros)
	let shown = PAGE, busy = false, seq = 0;
	const tabsOpen = [];                         // { key, gid, saved, draft, checked, temp }
	let act = null;
	const box = () => $('.ie-cmode');
	const draft = () => act?.draft || null;

	const ed = CodeArea.attach($('.cm-script'), {
		lang: 'rathena', completions: scriptCompletions,
		onChange: text => { const d = draft(); if (!d) return; d.s = text; act.checked = null; paintRes(); paintFoot(); paintDesc(); paintFxWarn(); },
	});
	for (const sel of ['.cm-list', '.cm-vars', '.cm-tabs']) ctx.tips($(sel));
	// receitas de efeito por script (#1040): no combo, o "ligar" vai no script do combo e o "desligar" no UnEquipScript das peças
	const fxr = FxRecipes.create($('.cm-fx'), {
		mode: 'combo', prefs, toast, esc, tryOn: ctx.tryOn, untry: ctx.untry, isOn: ctx.isOn, playOnce: ctx.playOnce,
		insertName: name => {
			if (!draft()) { toast('Abra um conjunto primeiro.', 'warn'); return; }
			let pre = '';
			if (!ed.view.hasFocus) {   // sem cursor no campo: numa linha nova no fim
				const all = ed.view.state.doc.toString();
				ed.view.dispatch({ selection: { anchor: all.length } });
				if (all && !all.endsWith('\n')) pre = '\n';
			}
			ed.insert(pre + name);
		},
		insert: (part, text) => {
			if (!draft()) { toast('Abra um conjunto primeiro.', 'warn'); return; }
			const v = ed.view, all = v.state.doc.toString();
			if (!v.hasFocus) v.dispatch({ selection: { anchor: all.length } });
			const { from } = v.state.selection.main;
			ed.insert(`${from && !all.slice(0, from).endsWith('\n') ? '\n' : ''}${String(text).replace(/\s+$/, '')}\n`);
			toast('Posto no script do combo.', 'ok');
		},
	});
	ctx.searchAll?.($('.cm-fx'));
	// #1041: efeito ligado no combo precisa do desligar no UnEquipScript de cada peça; o botão do aviso grava nas peças
	const offDone = new Set();   // "peças|efeito" já conferidos ou gravados nesta sessão (o aviso some)
	const pieceIds = d => [...new Set((d?.c || []).flat())].sort((a, b) => a - b);
	const offKey = (d, fx) => `${pieceIds(d).join(',')}|${fx}`;
	const offRe = fx => new RegExp(`hateffect\\s*\\(?\\s*${fx}\\s*,\\s*(false|0)\\b`);
	function paintFxWarn() {
		const d = draft();
		const on = d ? [...new Set([...String(d.s || '').matchAll(/hateffect\s*\(?\s*(\w+)\s*,\s*(true|1)/g)].map(m => m[1]))] : [];
		const left = on.filter(fx => !offDone.has(offKey(d, fx)));
		fxr.warn(left.map(fx => ({ fx, text: `${fx} liga no combo: o desligar (hateffect ${fx},false;) vai no UnEquipScript de cada peça.` })),
			left.length ? offOnPieces : null, 'Pôr o desligar nas peças');
	}
	/** Grava `hateffect X,false;` no UnEquipScript de cada peça que ainda não tem, depois de mostrar o que muda (#1041). */
	async function offOnPieces(fxs) {
		const d = draft();
		if (!d) return;
		const ids = pieceIds(d);
		if (!ids.length) { toast('O combo ainda não tem peças.', 'warn'); return; }
		let plan;
		try {
			plan = await Promise.all(ids.map(async id => {
				const f = JSON.parse(await call(`get ${id}`));
				if (!f.src) return { id, skip: 'o servidor não tem o texto do script dele' };
				if (ctx.itemBusy?.(id)) return { id, skip: 'aberto com mudanças não salvas: salve ou descarte antes' };
				const u = ctx.scriptsOf(f).u || '';
				return { id, u, miss: fxs.filter(fx => !offRe(fx).test(u)) };
			}));
		} catch (error) {
			toast(error.message || String(error), 'bad');
			return;
		}
		const todo = plan.filter(p => !p.skip && p.miss.length), skip = plan.filter(p => p.skip);
		if (!todo.length) {
			if (!skip.length) {
				for (const fx of fxs) offDone.add(offKey(d, fx));
				paintFxWarn();
				toast('Todas as peças já desligam esse efeito.', 'ok');
			} else toast(`Nada gravado: ${skip.map(p => `${nameOf(p.id)} (${p.skip})`).join('; ')}.`, 'warn');
			return;
		}
		const row = p => `<li><b>${esc(nameOf(p.id))}</b> <small>#${p.id}</small><br><code>${p.miss.map(fx => esc(`hateffect ${fx},false;`)).join('<br>')}</code></li>`;
		const html = `No fim do UnEquipScript de ${todo.length} ${todo.length === 1 ? 'peça' : 'peças'} (já vale no jogo):<ul class="cm-offl">${todo.map(row).join('')}</ul>`
			+ (skip.length ? `<p class="hint">Ficam de fora: ${skip.map(p => esc(`${nameOf(p.id)} (${p.skip})`)).join('; ')}.</p>` : '');
		if (!(await ctx.confirmDialog('Pôr o desligar nas peças?', html, 'Gravar'))) return;
		let ok = 0;
		for (const p of todo) {
			const text = `${p.u.replace(/\s+$/, '')}${p.u.trim() ? '\n' : ''}${p.miss.map(fx => `hateffect ${fx},false;`).join('\n')}`;
			try {
				const f = JSON.parse(await call(`set ${p.id} u=${ctx.pack(text)}`, 15000));
				ctx.itemSaved?.(p.id, f);
				ok++;
			} catch (error) {
				toast(`${nameOf(p.id)}: ${error.message || String(error)}`, 'bad');
			}
		}
		if (ok === todo.length && !skip.length) for (const fx of fxs) offDone.add(offKey(d, fx));
		paintFxWarn();
		if (ok) toast(`Desligar gravado em ${ok} ${ok === 1 ? 'peça' : 'peças'}.`, ok === todo.length ? 'ok' : 'warn');
	}

	// tipos de peça para o filtro: as abas da Mochila + Shadow
	$('.cm-cat').innerHTML = `<option value="">Tipo de peça: todos</option>${ctx.CATEGORIES.map(c => `<option value="${c.id}">Tem ${c.label.toLowerCase()}</option>`).join('')}<option value="shadow">Tem shadow</option>`;
	for (const [cls, key] of [['.cm-cat', 'comboCat'], ['.cm-np', 'comboNp'], ['.cm-nc', 'comboNc']]) {
		$(cls).value = prefs[key] || '';
		$(cls).addEventListener('change', e => { prefs[key] = e.target.value; prefs.save?.(); shown = PAGE; paintList(); });
	}

	// ---------------------------------------------------------------- lista
	async function load(force = false) {
		if (list && !force) return list;
		if (!loading) loading = call('combos', 20000).then(body => { list = JSON.parse(body).d || []; meta.clear(); return list; }).finally(() => { loading = null; });
		return loading;
	}
	const label = row => (row[3] ? ctx.unpack(row[3]) : title(parseP(row[2])) || `#${row[0]}`);
	function metaOf(row) {
		let m = meta.get(row[0]);
		if (m) return m;
		const lines = parseP(row[2]);
		const ids = [...new Set(lines.flat())];
		const cats = new Set(ids.map(ctx.catOf));
		if (ids.some(id => ctx.typeOf(id) === 'Shadowgear')) cats.add('shadow');
		m = { text: fold(`${row[3] ? ctx.unpack(row[3]) : ''} ${ids.join(' ')} ${ids.map(nameOf).join(' ')}`), cats, np: lines[0]?.length || 0, nc: lines.length, lines };
		meta.set(row[0], m);
		return m;
	}
	function paintList() {
		const el = $('.cm-list');
		if (!list) { el.innerHTML = '<div class="more">Lendo os conjuntos do servidor…</div>'; return; }
		const q = fold($('.cm-q').value.trim()), chipF = prefs.comboChip || 'all';
		const cat = prefs.comboCat || '', np = prefs.comboNp || '', nc = prefs.comboNc || '';
		const counts = { 1: 0, 2: 0, 4: 0 };
		const hit = [];
		for (const row of list) {
			for (const f of [1, 2, 4]) if (row[1] & f) counts[f]++;
			if (chipF !== 'all' && !(row[1] & Number(chipF))) continue;
			if (q || cat || np || nc) {
				const m = metaOf(row);
				if (q && !m.text.includes(q)) continue;
				if (cat && !m.cats.has(cat)) continue;
				if (np && (np === '4' ? m.np < 4 : m.np !== Number(np))) continue;
				if (nc && (nc === '1' ? m.nc !== 1 : m.nc < 2)) continue;
			}
			hit.push(row);
		}
		$$('.cm-chips [data-c]').forEach(b => b.classList.toggle('on', b.dataset.c === chipF));
		$$('.cm-chips [data-n]').forEach(n => (n.textContent = String(counts[n.dataset.n] || 0)));
		$('.cm-total').textContent = `${hit.length.toLocaleString('pt-BR')} de ${list.length.toLocaleString('pt-BR')} conjuntos`;
		const show = hit.slice(0, shown);
		el.innerHTML = show.map(row => {
			const { lines } = metaOf(row);
			const { common, variants } = summarize(lines);
			const ids = [...common, ...(variants[0] || [])];
			const tags = [1, 2, 4].filter(f => row[1] & f).map(f => `<span class="ui-tag">${FLAG[f]}</span>`).join('');
			const more = (variants.length > 1 ? `+${variants.length - 1} ${variants.length === 2 ? 'versão' : 'versões'}` : '') || (ids.length > ICONS ? `+${ids.length - ICONS}` : '');
			return `<div class="ui-li${row[0] === act?.gid ? ' sel' : ''}" data-g="${row[0]}"><span class="r1"><span class="nm">${esc(label(row))}</span>${tags}</span>
				<span class="ics">${ids.slice(0, ICONS).map(id => `<span class="ic" data-id="${id}" data-tip-item="${id}"></span>`).join('')}${more ? `<span class="mo">${more}</span>` : ''}</span></div>`;
		}).join('') + (hit.length > show.length ? `<div class="more"><button class="ui-btn sm cm-more">Mostrar mais (${(hit.length - show.length).toLocaleString('pt-BR')})</button></div>` : '')
			|| '<div class="more">Nenhum conjunto com esse filtro.</div>';
		// ícones: o ItemSlot.img troca o marcador; o data-tip-item vai junto para o tooltip
		for (const s of el.querySelectorAll('.ic[data-id]')) {
			const img = ctx.iconEl(Number(s.dataset.id));
			img.setAttribute('data-tip-item', s.dataset.id);
			s.replaceWith(img);
		}
	}

	// ---------------------------------------------------------------- abas (DocTabs do kit)
	const same = (a, b) => !!a && !!b && a.n === b.n && textP(a.c) === textP(b.c) && a.s === b.s && a.off === b.off;
	const tabDirty = t => !!t?.draft && !same(t.draft, t.saved);
	const dirty = () => tabDirty(act);
	const tabLabel = t => (t.draft?.n || (t.draft ? title(t.draft.c) : '') || (t.gid ? `Conjunto #${t.gid}` : 'Novo combo'));
	const docTabs = ctx.DocTabs.attach($('.cm-tabs'), {
		empty: 'Nenhum conjunto aberto: escolha um na lista.',
		onSelect: k => activate(tabsOpen.find(t => t.key === k)),
		onClose: k => closeTab(tabsOpen.find(t => t.key === k)),
		onPin: k => { const t = tabsOpen.find(x => x.key === k); if (t?.temp) { t.temp = false; paintTabs(); } },
	});
	function paintTabs() {
		docTabs.set(tabsOpen.map(t => {
			const first = t.draft?.c?.[0]?.[0];
			return { key: t.key, label: tabLabel(t), sub: t.gid ? `#${t.gid}` : 'novo', dirty: tabDirty(t), temp: t.temp,
				icon: first ? ctx.iconEl(first) : undefined, title: `${tabLabel(t)}${t.temp ? ' · aba provisória (clique duplo fixa)' : ''}` };
		}), act?.key);
		prefs.comboOpen = tabsOpen.filter(t => t.gid).map(t => t.gid);
		prefs.comboAct = act?.gid || 0;
		prefs.save?.();
	}
	const markTab = () => { if (act) { if (act.temp && dirty()) act.temp = false; docTabs.mark(act.key, { dirty: dirty(), label: tabLabel(act), temp: act.temp }); } };
	function fromServer(f) {
		return { gid: f.gid, flags: f.f, n: ctx.unpack(f.n || ''), c: parseP(f.p), c0: parseP(f.p0), s: ctx.unpack(f.s || ''), s0: ctx.unpack(f.s0 || ''),
			off: !!(f.f & 4), at: f.at, por: f.por };
	}
	const copyOf = f => ({ ...f, c: f.c.map(l => [...l]) });
	async function activate(t) {
		if (!t) return;
		act = t;
		paint();
		paintTabs();
		$$('.cm-list .ui-li').forEach(li => li.classList.toggle('sel', Number(li.dataset.g) === t.gid));
		if (t.saved || !t.gid) return;
		try {
			const f = fromServer(JSON.parse(await call(`combo ${t.gid}`)));
			t.saved = f;
			t.draft = copyOf(f);
		} catch (error) {
			toast(error.message || String(error), 'bad');
		}
		if (act === t) { paint(); paintTabs(); }
	}
	/** how: 'temp' (aba provisória: a próxima escolha entra no lugar) ou 'keep' */
	function open(g, how = 'temp') {
		let t = tabsOpen.find(x => x.gid === g);
		if (!t) {
			t = { key: `g${g}`, gid: g, saved: null, draft: null, checked: null, temp: how === 'temp' };
			const reuse = how === 'temp' ? tabsOpen.findIndex(x => x.temp && !tabDirty(x)) : -1;
			if (reuse >= 0) tabsOpen[reuse] = t;
			else tabsOpen.splice(act ? tabsOpen.indexOf(act) + 1 : tabsOpen.length, 0, t);
		} else if (how !== 'temp') t.temp = false;
		activate(t);
	}
	function startNew(withId) {
		const saved = { gid: 0, flags: 2, n: '', c: [], c0: [], s: '', s0: '', off: false };
		const t = { key: `n${++seq}`, gid: 0, saved, draft: { ...saved, c: [withId ? [withId] : []] }, checked: null, temp: false };
		tabsOpen.splice(act ? tabsOpen.indexOf(act) + 1 : tabsOpen.length, 0, t);
		activate(t);
		$('.cm-name').focus({ preventScroll: true });
	}
	async function closeTab(t) {
		if (!t) return;
		if (tabDirty(t) && !(await ctx.confirmDialog('Fechar sem salvar?', `As mudanças em ${esc(tabLabel(t))} se perdem.`, 'Fechar'))) return;
		const i = tabsOpen.indexOf(t);
		if (i < 0) return;
		tabsOpen.splice(i, 1);
		if (t !== act) { paintTabs(); return; }
		act = null;
		const next = tabsOpen[i] || tabsOpen[i - 1];
		if (next) { activate(next); return; }
		paint();
		paintTabs();
		$$('.cm-list .ui-li.sel').forEach(li => li.classList.remove('sel'));
	}

	// ---------------------------------------------------------------- ficha
	function paint() {
		const d = draft(), has = !!d;
		$('.cm-name').disabled = !has;
		if (has && $('.cm-name').value !== d.n) $('.cm-name').value = d.n;
		if (!has) $('.cm-name').value = '';
		const created = has && (act.gid === 0 || d.flags & 2);
		$('.cm-tag').textContent = !has ? (act?.gid ? 'lendo…' : ' ') : act.gid === 0 ? 'novo' : created ? 'criado' : act.saved.flags & 1 ? 'nativo · editado' : 'nativo';
		paintVars();
		ed.setDisabled(!has);
		ed.set(has ? d.s : '');
		$('.cm-addvar').disabled = !has;
		$('.cm-check').disabled = !has;
		paintRes();
		paintDesc();
		paintFoot();
		paintFxWarn();
	}
	const part = (id, x) => `<span class="cpart${id === ctx.sel() ? ' me' : ''}" data-tip-item="${id}">${ctx.icon(id)}<span>${esc(nameOf(id))}<small>#${id}</small></span><span class="x" ${x} title="Tirar esta peça">×</span></span>`;
	function paintVars() {
		const el = $('.cm-vars'), d = draft();
		if (!d) { el.innerHTML = `<div class="hint">${act?.gid ? 'Lendo o conjunto…' : 'Escolha um conjunto na lista ou crie um novo.'}</div>`; return; }
		const plus = '<span class="plus">+</span>';
		if (d.c.length < 2) {   // uma combinação: edita direto
			const line = d.c[0] || [];
			el.innerHTML = `<div class="cvrow" data-i="0"><div class="cvar">${line.map((id, j) => part(id, `data-x="${j}"`)).join(plus)}
				<button class="ui-btn sm ghost cm-addp" title="Escolher uma peça pelo nome ou ID">+ peça</button></div></div>`;
		} else {               // várias: o que é de todas uma vez só, e cada versão só com o que muda
			const { common, variants } = summarize(d.c);
			el.innerHTML = `<div class="cm-grp"><span class="k">Em todas as ${d.c.length} combinações</span>
				<div class="cvrow all"><div class="cvar">${common.map(id => part(id, `data-xall="${id}"`)).join(plus) || '<span class="hint">nenhuma peça em comum</span>'}
				<button class="ui-btn sm ghost cm-addall" title="Põe a peça em todas as combinações">+ peça em todas</button></div></div></div>
				<div class="cm-grp"><span class="k">E mais uma destas (cada linha é uma combinação)</span>${variants.map((v, i) => `<div class="cvrow" data-i="${i}"><span class="ord">${i + 1}</span>
				<div class="cvar">${v.map(id => part(id, `data-xid="${id}"`)).join(plus) || '<span class="hint">só as de cima</span>'}
				<button class="ui-btn sm ghost cm-addp" title="Escolher uma peça pelo nome ou ID">+ peça</button></div>
				<button class="ui-btn sm ghost danger cm-delvar" title="Tirar esta combinação">Tirar linha</button></div>`).join('')}</div>`;
		}
		ctx.fillIcons(el);
	}
	function paintRes(text, kind) {
		const el = $('.cm-res'), d = draft();
		if (text !== undefined) { el.textContent = text; el.className = `bres cm-res ${kind || ''}`; el.title = text; return; }
		if (!d) { el.textContent = ' '; el.className = 'bres cm-res'; return; }
		const c = act.checked;
		if (c && c.s === d.s) { el.textContent = c.text; el.className = `bres cm-res ${c.kind}`; el.title = c.text; return; }
		el.textContent = d.s !== act.saved?.s ? 'Mudou: valide antes de salvar (o Salvar também confere).' : 'Igual ao que está no jogo.';
		el.className = `bres cm-res ${d.s !== act.saved?.s ? 'warn' : ''}`;
	}
	function descBlock() {
		const d = draft();
		if (!d) return '';
		const { common, variants } = summarize(d.c);
		const { lines } = ScriptDesc.generate(d.s || '');
		const who = common.map(id => `^990099${nameOf(id)}^000000`);
		if (variants.length) who.push(`^990099${variants.length > 1 ? 'uma destas: ' : ''}${variants.map(v => v.map(nameOf).join(' + ')).join(' / ')}^000000`);
		const head = who.length ? `When equipped with ${who.length > 1 ? `${who.slice(0, -1).join(', ')} and ${who[who.length - 1]}` : who[0]}:` : 'When equipped with …:';
		return [head, ...(lines.length ? lines : ['(escreva aqui o que o script faz)'])].join('\n');
	}
	function paintDesc() {
		const d = draft();
		$('.cm-desc').textContent = d ? descBlock().replace(/\^[0-9a-fA-F]{6}/g, '') : ' ';
		const ids = d ? [...new Set(d.c.flat())] : [];
		$('.cm-open').innerHTML = ids.map(id => `<a data-open="${id}" data-tip-item="${id}" title="Abre a peça na aba Texto">Abrir ${esc(nameOf(id))} #${id}</a>`).join('');
		$('.cm-copy').disabled = !d;
	}
	function paintFoot() {
		const d = draft(), has = !!d, dd = dirty();
		$('.cm-save').disabled = !dd || busy;
		$('.cm-discard').disabled = !dd || busy;
		const off = $('.cm-off');
		off.disabled = !has || busy || act.gid === 0;
		off.textContent = has && d.off ? 'Ligar' : 'Desligar';
		const del = $('.cm-del');
		const created = has && act.saved && (act.saved.flags & 2);
		del.disabled = !has || busy || act.gid === 0 || !(act.saved.flags & 3);
		del.textContent = created ? 'Apagar' : 'Voltar ao original';
		if (del.disabled) del.classList.remove('armed');
		$('.cm-st').textContent = !has ? ' ' : busy ? 'Gravando…' : dd ? 'Mudanças não salvas' : d.off ? 'Desligado no jogo'
			: act.saved.flags & 2 ? 'Criado · igual ao que está no jogo' : act.saved.flags & 1 ? 'Editado · igual ao que está no jogo' : 'Original do item_db';
		markTab();
	}
	const changed = () => { paintVars(); paintFoot(); paintDesc(); };

	// ---------------------------------------------------------------- ações
	async function check() {
		const d = draft();
		if (!d) return;
		const s = d.s, t = act;
		paintRes('Conferindo no servidor…', '');
		try {
			const r = JSON.parse(await call(`check s=${ctx.pack(s)}`, 15000));
			const e = (r.e || [])[0];
			t.checked = { s, kind: e ? 'bad' : 'ok', text: e ? `Linha ${e[1]}: ${errText(e[2])}${e[3] ? `  ·  ${e[3].trim()}` : ''}` : 'Script válido (compilado no servidor; nada gravado).' };
			if (act === t) { ed.markError(e ? e[1] : 0); if (e) ed.selectLine(e[1]); }
		} catch (error) {
			t.checked = { s, kind: 'bad', text: error.message || String(error) };
		}
		if (act === t) paintRes();
	}
	async function save() {
		const d = draft(), t = act;
		if (!dirty() || busy) return;
		if (d.c.some(l => l.length < 2)) { toast('Cada combinação precisa de pelo menos 2 peças.', 'warn'); return; }
		const parts = [];
		if (t.gid === 0 || d.n !== t.saved.n) parts.push(`n=${ctx.pack(d.n)}`);
		if (t.gid === 0 || textP(d.c) !== textP(t.saved.c)) parts.push(`p=${textP(d.c)}`);
		if (t.gid === 0 || d.s !== t.saved.s) parts.push(`s=${ctx.pack(d.s)}`);
		if (t.gid !== 0 && d.off !== t.saved.off) parts.push(`off=${d.off ? 1 : 0}`);
		const line = `comboset ${t.gid} ${parts.join(' ')}`;
		if (line.length > 30000) { toast('Grande demais para um salvamento (teto ~30 KB).', 'bad'); return; }
		busy = true;
		paintFoot();
		try {
			const f = fromServer(JSON.parse(await call(line, 15000)));
			const isNew = t.gid === 0;
			t.gid = f.gid;
			t.key = `g${f.gid}`;
			t.saved = f;
			t.draft = copyOf(f);
			t.temp = false;
			upsert(f);
			toast(isNew ? 'Combo criado. Já vale no jogo.' : 'Salvo. Já vale no jogo; quem veste as peças foi recalculado.', 'ok');
		} catch (error) {
			const msg = error.message || String(error);
			const m = /linha (\d+)/.exec(msg);
			if (m && /Script/.test(msg) && act === t) { ed.markError(Number(m[1])); ed.selectLine(Number(m[1])); }
			toast(msg, 'bad');
		} finally {
			busy = false;
			if (act === t) paint();
			paintTabs();
			paintList();
		}
	}
	function upsert(f) {
		if (!list) return;
		const row = [f.gid, f.flags, textP(f.c), f.n ? ctx.pack(f.n) : ''];
		const i = list.findIndex(r => r[0] === f.gid);
		if (i >= 0) list[i] = row; else list.unshift(row);
		meta.delete(f.gid);
	}
	async function del() {
		const b = $('.cm-del'), t = act;
		if (!b.classList.contains('armed')) {
			b.classList.add('armed');
			setTimeout(() => b.classList.remove('armed'), 3000);
			toast(t.saved.flags & 2 ? 'Clique de novo para apagar o combo criado.' : 'Clique de novo para voltar ao combo do item_db.', 'warn');
			return;
		}
		b.classList.remove('armed');
		busy = true;
		paintFoot();
		try {
			const r = JSON.parse(await call(`combodel ${t.gid}`, 15000));
			if (!r.gid) {
				list = list?.filter(x => x[0] !== t.gid) || list;
				t.saved = t.draft = null;   // sem rascunho: fecha sem perguntar
				busy = false;
				await closeTab(t);
				toast('Combo apagado.', 'ok');
			} else {
				const f = fromServer(r);
				t.saved = f;
				t.draft = copyOf(f);
				upsert(f);
				toast('O conjunto voltou ao do item_db.', 'ok');
			}
		} catch (error) {
			toast(error.message || String(error), 'bad');
		} finally {
			busy = false;
			if (act) paint();
			paintTabs();
			paintList();
		}
	}
	/** Peça escolhida pelo diálogo de itens: `to` = índice da combinação, 'all' = em todas */
	function pickPiece(to) {
		ctx.pickItem('Peça do combo', id => {
			const d = draft();
			ctx.closeDialog();
			if (!d) return;
			const lines = to === 'all' ? d.c : [d.c.length < 2 ? (d.c[0] = d.c[0] || []) : d.c[to]];
			for (const l of lines) if (!l.includes(id)) l.push(id);
			changed();
		});
	}

	// ---------------------------------------------------------------- eventos
	const root = ctx.root();
	root.addEventListener('input', e => {
		const t = e.target;
		if (t.matches?.('.cm-q')) { clearTimeout(t._qt); t._qt = setTimeout(() => { shown = PAGE; paintList(); }, 150); }
		else if (t.matches?.('.cm-name') && draft()) { draft().n = t.value; paintFoot(); }
	});
	$('.cm-chips').addEventListener('click', e => {
		const b = e.target.closest('[data-c]');
		if (!b) return;
		prefs.comboChip = b.dataset.c;
		prefs.save?.();
		shown = PAGE;
		paintList();
	});
	$('.cm-list').addEventListener('click', e => {
		if (e.target.closest('.cm-more')) { shown += PAGE * 2; paintList(); return; }
		const li = e.target.closest('.ui-li[data-g]');
		if (li) open(Number(li.dataset.g), 'temp');
	});
	$('.cm-list').addEventListener('dblclick', e => { const li = e.target.closest('.ui-li[data-g]'); if (li) open(Number(li.dataset.g), 'keep'); });
	$('.cm-new').addEventListener('click', () => startNew(0));
	$('.cm-vars').addEventListener('click', e => {
		const d = draft();
		if (!d) return;
		const multi = d.c.length >= 2;
		const row = e.target.closest('.cvrow');
		const i = Number(row?.dataset.i);
		const x = e.target.closest('.x');
		if (x) {
			if (x.dataset.xall) { const id = Number(x.dataset.xall); for (const l of d.c) l.splice(l.indexOf(id), 1); }
			else if (x.dataset.xid) { const id = Number(x.dataset.xid); d.c[i].splice(d.c[i].indexOf(id), 1); }
			else d.c[0].splice(Number(x.dataset.x), 1);
			changed();
			return;
		}
		if (e.target.closest('.cm-delvar')) { d.c.splice(i, 1); changed(); return; }
		if (e.target.closest('.cm-addall')) { pickPiece('all'); return; }
		if (e.target.closest('.cm-addp')) pickPiece(multi ? i : 0);
	});
	$('.cm-addvar').addEventListener('click', () => {
		const d = draft();
		if (!d) return;
		const { common } = summarize(d.c);
		d.c.push(d.c.length < 2 ? [...(d.c[0] || [])] : [...common]);   // nova combinação: as peças de todas; escolha a que muda
		changed();
		const v = $('.cm-vars');
		v.scrollTop = v.scrollHeight;
	});
	$('.cm-check').addEventListener('click', () => check());
	$('.cm-save').addEventListener('click', () => save());
	$('.cm-discard').addEventListener('click', () => { if (act?.saved) { act.draft = copyOf(act.saved); act.checked = null; paint(); } });
	$('.cm-off').addEventListener('click', () => { const d = draft(); if (d) { d.off = !d.off; paintFoot(); } });
	$('.cm-del').addEventListener('click', () => del());
	$('.cm-copy').addEventListener('click', () => navigator.clipboard?.writeText(descBlock()).then(() => toast('Bloco copiado (com as cores do jogo).', 'ok'), () => toast('Não consegui copiar.', 'bad')));
	$('.cm-open').addEventListener('click', e => { const a = e.target.closest('[data-open]'); if (a) ctx.openItem(Number(a.dataset.open), 'texto'); });

	let restored = false;
	const api = {
		visible: () => !box().hidden,
		dirty,
		async show(g) {
			box().hidden = false;
			if (!restored) {   // abas da última vez (só os conjuntos, sem rascunho)
				restored = true;
				for (const id of prefs.comboOpen || []) if (Number(id)) tabsOpen.push({ key: `g${id}`, gid: Number(id), saved: null, draft: null, checked: null, temp: false });
				const t = tabsOpen.find(x => x.gid === Number(prefs.comboAct)) || tabsOpen[0];
				if (t && !g) activate(t);
			}
			paintTabs();
			paintList();
			if (!act) paint();
			await load().catch(error => toast(error.message || String(error), 'bad'));
			paintList();
			if (g) open(g, 'keep');
		},
		hide() { box().hidden = true; fxr.reset(); },
		/** janela fechada: tira a prova das receitas */
		fxReset: () => fxr.reset(),
		async newWith(id) { await api.show(); startNew(id); },
		/** Ctrl+W / Ctrl+Tab da janela com o modo Combos na frente */
		closeActive: () => closeTab(act),
		cycle(dir) { const k = act && docTabs.next(act.key, dir); const t = k && tabsOpen.find(x => x.key === k); if (t) { t.temp = false; activate(t); } },
		/** a aba Combos da ficha do item: o nome e o script de um conjunto */
		fetch: g => call(`combo ${g}`).then(b => fromServer(JSON.parse(b))),
		parseP, summarize, title, piecesHtml,
	};
	return api;
}

export default { create, HTML, CSS, parseP, summarize, title, piecesHtml };
