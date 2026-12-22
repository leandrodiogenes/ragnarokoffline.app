/**
 * BonusPane — aba Bônus do Editor de itens (#934). Plano: ro-source/docs/editor-itens/PLANO.md → "Fase 2"; prévia aprovada:
 * ro-source/docs/editor-itens/preview.html (aba Bônus).
 *
 * - Script, EquipScript e UnEquipScript um embaixo do outro (SplitStack do kit: divisórias de altura em %, guardadas).
 * - Validar: o servidor compila sem gravar (@itemedui check); erro com linha e o trecho, e a linha fica selecionada no campo.
 *   Salvar (da janela) manda os scripts junto com o resto; o servidor recusa script que não compila e aplica ao vivo.
 * - Coluna da direita: Combos do item (resumo; edição no #938) e as abas Ajuda (AjudaBonus.js, #935) e Scripts de outro item
 *   (busca por nome/ID no client ou por bônus no servidor: @itemedui uses; scripts por @itemedui src).
 * - Gerar descrição: ScriptDesc monta as linhas no padrão do tooltip; a janela põe na descrição.
 *
 *   const pane = BonusPane.create(ctx);   // ctx: ver o fim do ItemEditorWindow.js (bonusPane)
 *   pane.paint()        // item trocado ou ficha chegou
 *   pane.onShow()       // a aba ficou visível
 *   pane.showError(msg) // erro do Salvar ("Script, linha N: ...")
 * Nada aqui muda de tamanho com o conteúdo: a linha do resultado, o cartão Combos e as listas têm altura reservada.
 */
import SplitStack from 'UI/Components/UiTheme/SplitStack.js';
import CodeArea from 'UI/Components/UiTheme/CodeArea.js';
import AJUDA from './AjudaBonus.js';
import ScriptDesc from './ScriptDesc.js';
import FxRecipes from './FxRecipes.js';
import ItemVisual from 'UI/Components/ItemVisual/ItemVisual.js';

export const KEYS = ['s', 'e', 'u'];
export const LABEL = { s: 'Script', e: 'EquipScript', u: 'UnEquipScript' };
const MAX_ROWS = 200;

export const HTML = `<div class="pane bpane" data-p="bonus" hidden>
	<div class="col grow bl">
		<div class="bstack">
			<div class="ui-ss-pane sbox"><div class="slab"><span><b>Script</b> <small class="ie-slab-s">sempre que equipado</small></span><span data-ss-pct></span></div>
				<div class="code ie-scr" data-k="s"></div></div>
			<div class="ui-ss-pane sbox"><div class="slab"><span><b>EquipScript</b> <small>uma vez, ao equipar</small></span><span data-ss-pct></span></div>
				<div class="code ie-scr" data-k="e"></div></div>
			<div class="ui-ss-pane sbox"><div class="slab"><span><b>UnEquipScript</b> <small>uma vez, ao tirar</small></span><span data-ss-pct></span></div>
				<div class="code ie-scr" data-k="u"></div></div>
		</div>
		<div class="bbar"><button class="ui-btn sm ie-bcheck" title="O servidor compila os três scripts sem gravar nada">Validar</button>
			<span class="bres ie-bres">&nbsp;</span>
			<button class="ui-btn sm ie-bgen" title="Monta as linhas da descrição a partir do Script (sugestão: você confere antes de pôr)">Gerar descrição…</button></div>
	</div>
	<div class="isplit" data-for="bcol" title="Arraste para mudar a largura"></div>
	<div class="col fixed br" style="width:var(--ie-bcol,380px)">
		<div class="ui-card bcombo"><h3 class="ui-sec" title="Conjuntos em que este item entra (o bônus liga com todas as peças de uma linha vestidas). Editar o bônus do conjunto: aba Combos (fase 2b).">Combos <span class="c ie-bcn">0</span></h3><div class="ui-card-body ie-bcombo">&nbsp;</div></div>
		<div class="ui-card hcard">
			<div class="ui-tabs ie-htabs"><button class="on" data-h="ajuda">Ajuda</button><button data-h="outro">Scripts de outro item</button><button data-h="efeitos" title="Receitas de efeito visual por script (#1040)">Efeitos</button></div>
			<div class="hbody" data-h="ajuda">
				<input class="ie-hq" data-ui-search placeholder="Buscar: atk, dano, refino, bAtkRate…">
				<span class="ui-seg ie-hkind"><button class="on" data-k="bonus">Bônus <span class="c">${AJUDA.bonus.length}</span></button><button data-k="cmd">Comandos de item <span class="c">${AJUDA.comandos.length}</span></button></span>
				<div class="hlist ie-hlist"></div>
				<div class="hint ie-hfoot">&nbsp;</div>
			</div>
			<div class="hbody ie-hfx" data-h="efeitos" hidden></div>
			<div class="hbody" data-h="outro" hidden>
				<input class="ie-oq" data-ui-search placeholder="Item (nome ou ID) ou bônus (ex.: bAtkRate)">
				<div class="hint ie-oinfo">&nbsp;</div>
				<div class="olist ie-olist"></div>
				<div class="ocode ie-ocode"><div class="hint">Escolha um item na lista acima.</div></div>
			</div>
		</div>
	</div>
</div>`;

export const CSS = `
.pane.bpane{gap:0}
.bl{min-width:320px}
.bstack{flex:1;min-height:0}
.bstack>.sbox{gap:4px;min-height:56px}
.slab{display:flex;justify-content:space-between;align-items:baseline;color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 1px)}
.slab small{color:var(--ui-tx-3);margin-left:4px}
.sbox>.code{flex:1}
.bbar{flex:none;display:flex;gap:8px;align-items:center;height:30px}
.bres{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
.bres.ok{color:var(--ui-ok)} .bres.bad{color:var(--ui-bad)} .bres.warn{color:var(--ui-warn)}
.br{margin-left:var(--ui-gap)}
.bcombo{flex:none}
.bcombo .ui-sec .c{color:var(--ui-tx-3);font-weight:400;margin-left:4px;font-variant-numeric:tabular-nums}
.ie-bcombo{height:58px;overflow:auto;font-size:calc(var(--ui-fs) - 1px);color:var(--ui-tx-2);display:flex;flex-direction:column;gap:2px}
.ie-bcombo .cl{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}
.ie-bcombo .cl:hover{color:var(--ui-ac)}
.hcard{flex:1;min-height:0;display:flex;flex-direction:column;padding:0 var(--ui-pad) 0}
.hcard>.ui-tabs{margin-top:8px;flex:none}
.hbody{flex:1;min-height:0;display:flex;flex-direction:column;gap:6px;padding:8px 0 10px}
.hbody[hidden]{display:none}
.hbody .ui-search{flex:none}
.hlist,.olist{min-height:0;overflow:auto;display:flex;flex-direction:column;gap:3px}
.hlist{flex:1}
.olist{flex:0 0 30%}
.hrow{flex:none;padding:5px 8px;border-radius:var(--ui-r-sm);background:var(--ui-well);font-size:calc(var(--ui-fs) - 1px);display:grid;grid-template-columns:1fr auto;gap:2px 8px}
.hrow code{font-family:var(--ui-mono);color:var(--ui-ac);word-break:break-all}
.hrow .d{grid-column:1;color:var(--ui-tx-2)}
.hrow .d .st{color:var(--ui-warn)}
.hrow .x{grid-column:1;font:calc(var(--ui-fs) - 2px)/1.4 var(--ui-mono);color:var(--ui-tx-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hrow .u{grid-column:1;font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-3)}
.hrow .u a{color:var(--ui-info);cursor:pointer}
.hrow .u a:hover{text-decoration:underline}
.hrow>button{grid-row:1/5;grid-column:2;align-self:center}
.orow{flex:none;display:flex;justify-content:space-between;gap:8px;padding:3px 8px;border-radius:var(--ui-r-sm);cursor:pointer;font-size:calc(var(--ui-fs) - 1px)}
.orow:hover{background:var(--ui-tile-h)}
.orow.on{background:var(--ui-sel);box-shadow:inset 3px 0 0 var(--ui-ac)}
.orow .nm{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.orow small{color:var(--ui-tx-3);font-variant-numeric:tabular-nums}
.ocode{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:6px}
.ocode .blk{display:flex;flex-direction:column;gap:3px}
.ocode .bh{display:flex;align-items:center;gap:6px;font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-3)}
.ocode .bh .grow{flex:1}
.ocode pre{margin:0;padding:6px 8px;border-radius:var(--ui-r-sm);background:var(--ui-well);font:calc(var(--ui-fs) - 1px)/1.5 var(--ui-mono);white-space:pre-wrap;word-break:break-word}
.ocode mark{background:var(--ui-ac-soft);color:inherit;border-radius:2px}
.gd-pre{margin:0;padding:6px 8px;border-radius:var(--ui-r-sm);background:var(--ui-well);font:calc(var(--ui-fs) - 1px)/1.5 var(--ui-mono);white-space:pre-wrap;max-height:120px;overflow:auto}
.gd-ta{min-height:160px;resize:vertical;font-family:var(--ui-mono)}
`;

// rAthena → português (o original fica no title)
const ERRS = [
	[/^need '(.+)'$/, (m) => `falta '${m[1]}'`],
	[/unexpected character/, () => 'caractere inesperado'],
	[/unexpected newline/, () => 'quebra de linha inesperada (texto entre aspas sem fechar?)'],
	[/expect command, missing function name or calling undeclared function/, () => 'comando desconhecido (nome errado ou função que não existe)'],
	[/unmatch(?:ed)? '\}'/, () => "'}' sem o '{' correspondente"],
	[/missing '\}'|need '\}'/, () => "falta '}' (bloco sem fechar)"],
	[/unexpected end of script/i, () => 'o script acabou no meio de um comando'],
	[/expect ',' or ';'/, () => "falta ',' ou ';'"],
	[/illegal use of/i, () => 'uso inválido'],
];
export function errText(msg) {
	const raw = String(msg || '').replace(/^parse_\w+:\s*/, '').trim();
	for (const [rx, fn] of ERRS) {
		const m = rx.exec(raw);
		if (m) return fn(m);
	}
	return raw;
}
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Sugestões do autocompletar dos scripts (CodeArea): bônus, comandos e constantes da Ajuda (#935). Também nos combos (#938). */
let hints = null;
export function scriptCompletions() {
	return hints || (hints = [
		...AJUDA.bonus.map(b => ({ label: b.nome, detail: b.sintaxe, info: b.pt || b.en, type: 'property' })),
		...AJUDA.comandos.map(c => ({ label: c.id, detail: [].concat(c.sintaxe)[0] || '', info: (c.pt || c.en || '').split('\n')[0], type: 'function' })),
		...Object.values(AJUDA.params || {}).flatMap(p => (p.valores || []).map(v => ({ label: v, detail: p.nome, type: 'constant' }))),
	].filter((o, i, a) => o.label && a.findIndex(x => x.label === o.label) === i));
}

export function create(ctx) {
	const { $, $$, prefs, call, toast, esc, nameOf } = ctx;
	let lastKey = 's';
	let checked = null;   // o texto validado ({s,e,u}) e o resultado
	let helpKind = 'bonus';
	let picked = 0, outroTimer = 0, outroSeq = 0;
	const dr = () => ctx.draft();
	// ---------- os três campos: CodeArea do kit (cores, números de linha, autocompletar com a Ajuda; #1034)
	const completions = scriptCompletions;
	const eds = {};
	for (const k of KEYS) {
		eds[k] = CodeArea.attach($(`.ie-scr[data-k="${k}"]`), {
			lang: 'rathena', completions,
			onChange: text => { const d = dr(); if (!d) return; d[k] = text; lastKey = k; edited(); },
			onFocus: () => { lastKey = k; },
		});
	}
	const ta = k => eds[k];

	// ---------- altura dos três (SplitStack do kit) e largura da coluna
	const stack = SplitStack.attach($('.bstack'), {
		pcts: () => prefs.bpct, defaults: [60, 20, 20], min: 10, minPx: 56,
		save: arr => { prefs.bpct = arr; prefs.save?.(); },
	});

	// ---------- campos
	function paint() {
		const d = dr();
		const has = !!d && d.s !== undefined;
		for (const k of KEYS) {
			const t = ta(k);
			t.setDisabled(!has);
			t.set(has ? d[k] : '');
			const ph = !ctx.sel() ? '' : has ? '(vazio)' : 'lendo o servidor…';
			if (t._ph !== ph) { t._ph = ph; t.setPlaceholder(ph); }
		}
		$('.ie-bcheck').disabled = !has;
		$('.ie-bgen').disabled = !has;
		const usable = ctx.sel() && /usável|usable|consum/i.test(ctx.typeText?.() || '');
		$('.ie-slab-s').textContent = usable ? 'ao usar o item' : 'sempre que equipado (carta: enquanto estiver no equipamento)';
		paintResult();
		paintCombos();
		paintFxWarn();
	}
	function paintResult(text, kind) {
		const el = $('.ie-bres');
		if (text !== undefined) {
			el.textContent = text;
			el.title = text;
			el.className = `bres ie-bres ${kind || ''}`;
			return;
		}
		const d = dr();
		if (!d || d.s === undefined) { el.textContent = ' '; el.className = 'bres ie-bres'; el.title = ''; return; }
		const same = checked && KEYS.every(k => checked.v[k] === d[k]);
		if (same) { el.textContent = checked.text; el.className = `bres ie-bres ${checked.kind}`; el.title = checked.title || checked.text; return; }
		const changed = KEYS.some(k => d[k] !== ctx.saved()?.[k]);
		el.textContent = changed ? 'Mudou: valide antes de salvar (o Salvar também confere).' : 'Igual ao que está no jogo.';
		el.className = `bres ie-bres ${changed ? 'warn' : ''}`;
		el.title = '';
	}
	function paintCombos() {
		const f = ctx.ficha();
		const list = (f && f.id === ctx.sel() && Array.isArray(f.cb)) ? f.cb : null;
		$('.ie-bcn').textContent = list ? String(list.length) : '…';
		const box = $('.ie-bcombo');
		if (!ctx.sel()) { box.innerHTML = '&nbsp;'; return; }
		if (!list) { box.innerHTML = '<span class="hint">lendo o servidor…</span>'; return; }
		if (!list.length) { box.innerHTML = '<span class="hint">Este item não entra em nenhum conjunto.</span>'; return; }
		// cb = [[gid, flags, "a,b;c,d"]] (#938): uma linha por conjunto (a 1ª combinação); clique abre no editor de combos
		box.innerHTML = list.map(([gid, , p]) => {
			const ids = String(p).split(';')[0].split(',').map(Number).filter(Boolean);
			return `<div class="cl" data-g="${gid}" title="Abrir no editor de combos · ${esc(ids.map(id => `${nameOf(id)} #${id}`).join(' + '))}">${esc(ids.map(id => id === ctx.sel() ? 'este item' : nameOf(id)).join(' + '))}</div>`;
		}).join('');
	}
	/** `bad`: { campo: linha } (linha 0 = campo com erro sem linha); {} tira tudo */
	let anyBad = false;
	function markBad(bad) {
		const some = Object.keys(bad).length > 0;
		if (!some && !anyBad) return;   // a cada tecla: nada marcado, nada a fazer
		anyBad = some;
		for (const k of KEYS) {
			$(`.ie-scr[data-k="${k}"]`).classList.toggle('bad', k in bad);
			ta(k).markError(bad[k] || 0);
		}
	}
	function selectLine(k, line) {
		if (ta(k) && line) ta(k).selectLine(line);   // o CodeArea rola só o próprio campo
	}

	async function check() {
		const d = dr();
		if (!d || d.s === undefined) return;
		const v = { s: d.s, e: d.e, u: d.u };
		paintResult('Conferindo no servidor…', '');
		try {
			const r = JSON.parse(await call(`check ${KEYS.map(k => `${k}=${ctx.pack(d[k])}`).join(' ')}`, 15000));
			const errs = r.e || [];
			markBad(Object.fromEntries(errs.map(e => [e[0], Number(e[1]) || 0])));
			if (!errs.length) checked = { v, kind: 'ok', text: 'Script válido (compilado no servidor; nada gravado).' };
			else {
				const [k, line, msg, txt] = errs[0];
				checked = { v, kind: 'bad', text: `${LABEL[k]}, linha ${line}: ${errText(msg)}${txt ? `  ·  ${txt.trim()}` : ''}`,
					title: `${LABEL[k]}, linha ${line}: ${msg}${errs.length > 1 ? `\n(+${errs.length - 1} campo com erro)` : ''}` };
				selectLine(k, line);
			}
			paintResult();
		} catch (error) {
			paintResult(error.message || String(error), 'bad');
		}
	}
	/** Erro do Salvar: "Script, linha 3: need ';'" */
	function showError(text) {
		const m = /^(Script|EquipScript|UnEquipScript), linha (\d+): (.*)$/.exec(String(text || ''));
		if (!m) return false;
		const k = KEYS.find(x => LABEL[x] === m[1]);
		markBad({ [k]: Number(m[2]) });
		const d = dr();
		checked = { v: { s: d.s, e: d.e, u: d.u }, kind: 'bad', text: `${m[1]}, linha ${m[2]}: ${errText(m[3])}`, title: text };
		paintResult();
		ctx.setTab('bonus');
		selectLine(k, Number(m[2]));
		return true;
	}

	// ---------- inserir no cursor (do último campo de script usado)
	function insert(text) {
		const k = lastKey;
		const t = ta(k);
		const d = dr();
		if (!t || !d || d.s === undefined) { toast('Abra um item primeiro.', 'warn'); return; }
		const st = t.view.state, { from, to } = st.selection.main, all = st.doc.toString();
		const before = all.slice(0, from);
		const pre = before && !before.endsWith('\n') ? '\n' : '';
		const body = String(text).replace(/\s+$/, '');
		const post = all.slice(to).startsWith('\n') || to === all.length ? '' : '\n';
		t.insert(pre + body + post);   // o onChange do campo atualiza o rascunho
		toast(`Posto no ${LABEL[k]}.`, 'ok');
	}
	function edited() {
		markBad({});
		paintResult();
		paintFxWarn();
		ctx.changed();
	}
	/** Inserir de uma receita de efeito (#1040) no campo certo; sem cursor nele, vai para o fim. */
	function insertInto(k, text) {
		const t = ta(k);
		if (t && !t.view.hasFocus) t.view.dispatch({ selection: { anchor: t.view.state.doc.length } });
		lastKey = k;
		insert(text);
	}
	// receitas de efeito por script (#1040): aba Efeitos da coluna da direita
	const fxr = FxRecipes.create($('.ie-hfx'), {
		mode: 'item', prefs, toast, esc, insert: insertInto, tryOn: id => ItemVisual.tryOn(id), untry: id => ItemVisual.untry(id),
		isOn: id => ItemVisual.isOn(id), playOnce: id => ItemVisual.playOnce(id),
		insertName: name => {
			const t = ta(lastKey), d = dr();
			if (!t || !d || d.s === undefined) { toast('Abra um item primeiro.', 'warn'); return; }
			let pre = '';
			if (!t.view.hasFocus) {   // sem cursor no campo: numa linha nova no fim
				const all = t.view.state.doc.toString();
				t.view.dispatch({ selection: { anchor: all.length } });
				if (all && !all.endsWith('\n')) pre = '\n';
			}
			t.insert(pre + name);
			toast(`Posto no ${LABEL[lastKey]}.`, 'ok');
		},
	});
	ctx.searchAll?.($('.ie-hfx'));
	/** aviso: efeito ligado no Script sem o desligar no UnEquipScript (fica preso no personagem) */
	function paintFxWarn() {
		const d = dr();
		if (!d || d.s === undefined) { fxr.warn([]); return; }
		fxr.warn(fxr.check(d), list => {
			for (const fx of list) insertInto('u', `hateffect ${fx},false;`);
		});
	}

	// ---------- Ajuda (#935)
	let helpTimer = 0;
	function paintHelp() {
		const q = fold($('.ie-hq').value.trim());
		const src = helpKind === 'bonus' ? AJUDA.bonus : AJUDA.comandos;
		const hit = !q ? src : src.filter(b => fold(`${b.id} ${b.nome || ''} ${[].concat(b.sintaxe).join(' ')} ${b.pt} ${b.en} ${b.grupo || ''} ${b.sub || ''}`).includes(q));
		const show = hit.slice(0, MAX_ROWS);
		$('.ie-hlist').innerHTML = show.map(b => {
			const sig = [].concat(b.sintaxe)[0] || b.id;
			const pt = b.pt || b.en;
			const st = b.estado === 'sem_traducao' || !b.pt ? '<span class="st">sem tradução · </span>' : b.estado === 'mudou' ? '<span class="st">o original mudou · </span>' : '';
			const ex = (b.ex || [])[0];
			const word = b.nome || b.id;
			return `<div class="hrow" title="${esc(b.en)}"><code>${esc(sig)}</code><span class="d">${st}${esc(pt.split('\n')[0])}</span>
				${ex ? `<span class="x" title="${esc(`${ex.nome} #${ex.id} (${ex.campo}): ${ex.linha}`)}">${esc(ex.nome)}: ${esc(ex.linha)}</span>` : ''}
				<span class="u">${b.usos ? `<a data-uses="${esc(word)}" title="Abre Scripts de outro item com os itens que usam">usado por ${b.usos.toLocaleString('pt-BR')} ${b.usos === 1 ? 'item' : 'itens'}</a>` : 'nenhum item do jogo usa'}</span>
				<button class="ui-btn sm" data-ins="${esc(sig)}" title="Põe no cursor do último campo de script">Inserir</button></div>`;
		}).join('') || '<div class="hint">Nada encontrado.</div>';
		$('.ie-hlist').scrollTop = 0;
		$('.ie-hfoot').textContent = hit.length > show.length ? `Mostrando ${show.length} de ${hit.length}: refine a busca.`
			: `Tradução nossa do doc do rAthena (${AJUDA.fonte?.rathena || '?'}); o original em inglês fica no hover.`;
	}

	// ---------- Scripts de outro item
	const isWord = q => /^[A-Za-z_]\w{2,39}$/.test(q) && (/^b[A-Z]/.test(q) || AJUDA.comandos.some(c => c.id === q) || AJUDA.bonus.some(b => b.nome === q));
	function outro(q, now = false) {
		clearTimeout(outroTimer);
		outroTimer = setTimeout(() => runOutro(q), now ? 0 : 250);
	}
	async function runOutro(q) {
		q = String(q || '').trim();
		const seq = ++outroSeq;
		const list = $('.ie-olist'), info = $('.ie-oinfo');
		if (!q) { list.innerHTML = ''; info.textContent = 'Digite o nome ou o ID de um item, ou um bônus (bAtkRate, getrefine…).'; return; }
		let ids = [];
		if (/^\d+$/.test(q)) {
			ids = [Number(q)];
			info.textContent = 'Item pelo ID.';
		} else if (isWord(q)) {
			info.textContent = `Procurando quem usa ${q}…`;
			try {
				const r = JSON.parse(await call(`uses ${q}`, 15000));
				if (seq !== outroSeq) return;
				ids = r.d || [];
				info.textContent = r.n ? `${r.n.toLocaleString('pt-BR')} ${r.n === 1 ? 'item usa' : 'itens usam'} ${q}${r.n > ids.length ? ` (mostrando ${ids.length})` : ''}.` : `Nenhum item usa ${q}.`;
			} catch (error) {
				if (seq !== outroSeq) return;
				info.textContent = error.message || String(error);
			}
		} else {
			const f = fold(q);
			for (const id of ctx.allIds()) {
				if (fold(nameOf(id)).includes(f)) ids.push(id);
				if (ids.length >= 100) break;
			}
			info.textContent = ids.length ? `${ids.length >= 100 ? '100 primeiros itens' : `${ids.length} ${ids.length === 1 ? 'item' : 'itens'}`} com "${q}" no nome.` : `Nenhum item com "${q}" no nome.`;
		}
		if (seq !== outroSeq) return;
		list.innerHTML = ids.map(id => `<div class="orow${id === picked ? ' on' : ''}" data-id="${id}"><span class="nm">${esc(nameOf(id))}</span><small>#${id}</small></div>`).join('');
		list.scrollTop = 0;
		list.dataset.q = q;
		if (ids.length === 1) loadOutro(ids[0]);
	}
	async function loadOutro(id) {
		picked = id;
		$$('.ie-olist .orow').forEach(r => r.classList.toggle('on', Number(r.dataset.id) === id));
		const box = $('.ie-ocode');
		box.innerHTML = '<div class="hint">Lendo…</div>';
		try {
			const r = JSON.parse(await call(`src ${id}`, 15000));
			if (picked !== id) return;
			const q = $('.ie-olist').dataset.q || '';
			const word = isWord(q) ? q : '';
			const mark = text => {
				const h = esc(text);
				return word ? h.replace(new RegExp(`\\b${word}\\b`, 'g'), m => `<mark>${m}</mark>`) : h;
			};
			const blocks = KEYS.map(k => {
				const ed = r.ed && Object.prototype.hasOwnProperty.call(r.ed, k);
				const text = ctx.unpack(ed ? r.ed[k] : r.src?.[k] || '');
				if (!text.trim()) return '';
				return `<div class="blk" data-k="${k}"><div class="bh"><b>${LABEL[k]}</b>${ed ? '<span class="ui-tag">editado</span>' : ''}<span class="grow"></span>
					<button class="ui-btn sm ghost" data-copy="${k}" title="Copia para a área de transferência">Copiar</button>
					<button class="ui-btn sm" data-put="${k}" title="Põe no cursor do último campo de script usado">Inserir no cursor</button></div><pre>${mark(text)}</pre></div>`;
			}).join('');
			box.innerHTML = `<div class="bh"><b>${esc(nameOf(id))}</b>&nbsp;#${id}<span class="grow"></span><button class="ui-btn sm ghost" data-open="${id}" title="Abre o item numa aba do editor">Abrir</button></div>`
				+ (blocks || '<div class="hint">Este item não tem script.</div>');
			box.scrollTop = 0;
			box._texts = Object.fromEntries(KEYS.map(k => [k, ctx.unpack(r.ed && k in r.ed ? r.ed[k] : r.src?.[k] || '')]));
		} catch (error) {
			if (picked === id) box.innerHTML = `<div class="hint">${esc(error.message || error)}</div>`;
		}
	}
	function setHtab(h) {
		$$('.ie-htabs > button').forEach(b => b.classList.toggle('on', b.dataset.h === h));
		$$('.hbody[data-h]').forEach(b => (b.hidden = b.dataset.h !== h));
		prefs.htab = h;
		prefs.save?.();
	}

	// ---------- Gerar descrição
	function generate() {
		const d = dr();
		if (!d || d.s === undefined) return;
		const { lines, skipped } = ScriptDesc.generate(d.s, { skillNames: ctx.skillName });
		if (!lines.length) {
			toast(skipped.length ? 'Nenhuma linha do Script tem tradução automática ainda.' : 'O Script está vazio.', 'warn');
			return;
		}
		const dlg = ctx.dialog(`<h3>Gerar descrição a partir do Script</h3>
			<p class="hint">Sugestão no padrão do tooltip (em inglês, como as descrições do jogo). Confira e edite antes de pôr.
			Entra antes do primeiro separador da descrição (onde ficam os bônus), ou no fim se não houver.</p>
			<textarea class="ui-textarea gd-ta" spellcheck="false">${esc(lines.join('\n'))}</textarea>
			${skipped.length ? `<div class="hint">Sem tradução automática (escreva à mão):</div><pre class="gd-pre">${esc(skipped.join('\n'))}</pre>` : ''}
			<div class="acts"><span class="grow"></span><button class="ui-btn" data-a="no">Cancelar</button><button class="ui-btn" data-a="copy">Copiar</button>
				<button class="ui-btn pri" data-a="ok">Pôr na descrição</button></div>`);
		dlg.addEventListener('click', e => {
			const a = e.target.closest('[data-a]')?.dataset.a;
			if (!a) return;
			const text = dlg.querySelector('.gd-ta')?.value || '';
			if (a === 'copy') { navigator.clipboard?.writeText(text).then(() => toast('Copiado.', 'ok'), () => toast('Não consegui copiar.', 'bad')); return; }
			ctx.closeDialog();
			if (a === 'ok') ctx.putInDesc(text);
		});
	}

	// ---------- eventos
	const root = ctx.root();
	root.addEventListener('input', e => {
		const t = e.target;
		if (t.matches?.('.ie-hq')) {
			clearTimeout(helpTimer);
			helpTimer = setTimeout(paintHelp, 120);
		} else if (t.matches?.('.ie-oq')) outro(t.value);
	});
	$('.ie-oq').addEventListener('keydown', e => { if (e.key === 'Enter') outro(e.target.value, true); });
	$('.ie-bcheck').addEventListener('click', () => check());
	$('.ie-bgen').addEventListener('click', () => generate());
	$('.ie-bcombo').addEventListener('click', e => { const c = e.target.closest('[data-g]'); if (c) ctx.openCombo?.(Number(c.dataset.g)); });
	$('.ie-htabs').addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (b) setHtab(b.dataset.h); });
	$('.ie-hkind').addEventListener('click', e => {
		const b = e.target.closest('[data-k]');
		if (!b) return;
		helpKind = b.dataset.k;
		$$('.ie-hkind > button').forEach(x => x.classList.toggle('on', x === b));
		paintHelp();
	});
	// os botões não tiram o foco (nem o cursor) do campo de script
	for (const sel of ['.ie-hlist', '.ie-ocode']) $(sel).addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
	$('.ie-hlist').addEventListener('click', e => {
		const ins = e.target.closest('[data-ins]');
		if (ins) { insert(ins.dataset.ins); return; }
		const u = e.target.closest('[data-uses]');
		if (u) {
			setHtab('outro');
			$('.ie-oq').value = u.dataset.uses;
			outro(u.dataset.uses, true);
		}
	});
	$('.ie-olist').addEventListener('click', e => { const r = e.target.closest('.orow[data-id]'); if (r) loadOutro(Number(r.dataset.id)); });
	$('.ie-ocode').addEventListener('click', e => {
		const box = $('.ie-ocode');
		const c = e.target.closest('[data-copy]');
		if (c) { navigator.clipboard?.writeText(box._texts?.[c.dataset.copy] || '').then(() => toast('Copiado.', 'ok'), () => toast('Não consegui copiar.', 'bad')); return; }
		const p = e.target.closest('[data-put]');
		if (p) { insert(box._texts?.[p.dataset.put] || ''); return; }
		const o = e.target.closest('[data-open]');
		if (o) ctx.openItem(Number(o.dataset.open));
	});
	setHtab(['outro', 'efeitos'].includes(prefs.htab) ? prefs.htab : 'ajuda');
	paintHelp();
	runOutro('');

	return {
		paint, showError, apply: () => stack?.apply(),
		onShow() { stack?.apply(); paint(); },
		/** item trocado: o resultado da validação era do anterior */
		reset() { checked = null; markBad({}); },
		/** janela fechada ou item trocado: tira a prova das receitas */
		fxReset: () => fxr.reset(),
	};
}

export default { create, HTML, CSS, KEYS, LABEL, errText, scriptCompletions };
