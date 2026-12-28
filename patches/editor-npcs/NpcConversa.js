/**
 * NpcConversa — a conversa do Editor de NPCs (#1208, épico 94): o mapa das falas no meio e, à direita, a fala escolhida: o que ele diz, o que faz nessa hora e
 * o que o jogador escolhe, com as condições de cada opção.
 *   const talk = create(ctx); talk.paint(typing);   // dentro de um elemento com o HTML daqui; a CSS da janela soma CSS
 *   talk.reveal(u, opt)                             // escolhe a fala e marca a opção: o que falta para salvar
 *   starter(npc, id => rótulo da janela)            // as falas de uma conversa nova, já pronta para salvar
 *   ctx: { box, npc(), change(fn, typing), busy(), here(), jobs, dialog(html, cls), close(), toast(texto, tom), windows(), poses(),
 *          pickItem({ title, stack, taken, done, back }), pickMob, pickSkill, pickArt({ file, side, done, back }), newMark, newMission, saveOwn(peça, done) }
 * Guardado em npc.pages (NpcTexto): a 1ª é o começo e `u` identifica a fala, para reordenar não mexer nos limites que os jogadores já usaram.
 * Fala a que nada mais leva sai da conversa (e volta se a opção voltar a "O NPC responde", ou no Desfazer).
 */
import { OPTIONS, PAGES, OFICIOS, blankGo, blankOption, blankPage, craftsOf, hasGesture } from './NpcTexto.js';
import { SIDES, show } from './NpcArte.js';
import { readInput, row as gestureRow } from './NpcGesto.js';
import { ACT, COND, Known, make, sentence, titleOf } from './NpcPecas.js';
import * as Campos from './NpcCampos.js';
import * as Mapa from './NpcMapa.js';
import * as Teste from './NpcTeste.js';
import { problems, summary } from './NpcResumo.js';

const LIMITS = ['Quantas vezes quiser', 'Uma vez por personagem', 'Uma vez por dia, por personagem', 'Uma vez por conta', 'Uma vez por dia, por conta'];
const PIECES = 20;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plain = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const opts = (list, cur) => list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(t)}</option>`).join('');
const select = (attr, list, cur, cls = '') => `<span class="ui-select ${cls}"><select ${attr}>${opts(list, cur)}</select></span>`;

export const CSS = `
.nc{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) 392px;gap:12px}.nc-m,.nc-s{display:flex;flex-direction:column;gap:8px;min-height:0;min-width:0}
.nc-r{height:64px;flex:none;overflow:auto;padding:6px 10px;box-sizing:border-box;border:1px solid var(--ui-line);border-radius:var(--ui-r-md);background:var(--ui-card);line-height:1.5}
.nc-w{height:28px;flex:none;display:flex;align-items:center;gap:8px;color:var(--ui-ok)}.nc-w.bad{color:var(--ui-warn)}.nc-w span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nc-s{overflow:hidden auto;padding-right:4px}.nc-s>*{flex:none}.nc-s textarea{height:74px;resize:none;width:100%;box-sizing:border-box}
.nc-t{display:flex;align-items:center;gap:8px;min-height:30px}.nc-t b{flex:1;font-weight:600;color:var(--ui-tx-2)}
.nc-p{border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-card);padding:6px 6px 8px 10px;display:flex;flex-direction:column;gap:5px}.nc-p .h{display:flex;gap:4px;align-items:center;min-height:28px}.nc-p .h b{flex:1;min-width:0;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nc-o{border:1px solid var(--ui-line);border-radius:var(--ui-r-md);background:var(--ui-card);padding:8px;display:flex;flex-direction:column;gap:6px}.nc-o .l{display:flex;gap:5px;align-items:center;min-width:0}.nc-o .l .ui-input,.nc-o .l .ui-select{flex:1;min-width:0}.nc-o .l .ui-select select{width:100%}.nc-o .l .k{width:46px;flex:none;color:var(--ui-tx-3)}
.nc-c{display:flex;flex-wrap:wrap;gap:5px;align-items:center;min-height:28px}.nc-c .ui-chip{max-width:100%;height:auto;min-height:26px;white-space:normal;text-align:left}
.nc-look{outline:2px solid var(--ui-warn);outline-offset:2px;border-radius:var(--ui-r-sm)}
.nc-cat{flex:1;min-height:0;display:grid;grid-template-columns:150px minmax(0,1fr);gap:10px}.nc-cat .c{padding:7px 10px;cursor:pointer;border-radius:var(--ui-r-sm)}.nc-cat .c:hover{background:var(--ui-tile-h)}.nc-cat .c.on{background:var(--ui-sel);color:var(--ui-ac)}
.nc-its{overflow:hidden auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:6px;align-content:start;position:relative}.nc-it{border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-card);padding:7px 10px;cursor:pointer;height:62px;box-sizing:border-box;overflow:hidden}.nc-it:hover{border-color:var(--ui-ac)}.nc-it b{display:block;font-weight:600}
.box.code .nd,.box.code .nd-ln,.box.code .nf{flex:1;align-items:stretch}.box.code .nf .code{height:auto}.nd-ln>.nf{flex:1}
.nd{display:flex;flex-direction:column;gap:6px;overflow:hidden auto;min-height:0}
.nd-ln{display:flex;gap:8px;align-items:center;min-height:36px;flex:none}.nd-ln>.k{width:92px;flex:none;color:var(--ui-tx-2)}.nd-ln .grow{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nd-ln .ui-select{flex:none}.nd-ln .ui-select.grow{flex:1}.nd-ln .ui-select.grow select{width:100%}.nd-ln .n{width:112px;text-align:right}.nd-ln .n.s{width:70px}
.nd-ln img.th{width:36px;height:36px;object-fit:contain;flex:none}.nd-ln img.th:not([src]){visibility:hidden}
${Mapa.CSS}${Campos.CSS}${Teste.CSS}`;
export const HTML = '<div class="nc"><div class="nc-m"><div class="nc-r"></div><div class="nk"></div><div class="nc-w"></div></div><div class="nc-s"></div></div>';

const ASK = { Alquimia: 'Fazer alquimia', Cozinha: 'Cozinhar', Forja: 'Usar a forja' };
/** A conversa já nasce com uma opção para a janela que ele abria e uma para cada ofício marcado (#1437). */
export function starter(n, labelOf) {
	const p = blankPage(1), wins = new Set([n.window, ...craftsOf(n).map(k => OFICIOS.find(o => o.key === k)?.janela)].filter(Boolean));
	p.talk = n.talk.trim() ? n.talk : 'Olá! O que deseja fazer?';
	p.opts = [...[...wins].map(w => blankOption(ASK[w] || `Abrir ${labelOf(w) || 'a janela'}`, blankGo('w', { window: w }))), blankOption('Nada, obrigado')];
	return [p];
}

/** O catálogo: escolher uma ação ou condição. Serve a conversa, quem vê o NPC e o ícone. */
export function catalog(ctx, act, done, back = () => {}) {
	const T = act ? ACT : COND, all = [...Object.entries(T).filter(([, x]) => !x.hide).map(([k, x]) => ({ cat: x.cat, name: x.name, hint: x.hint, piece: () => make(T, k) })), ...(act ? [...Known.own.values()].map(o => ({ cat: 'Minhas ações', name: o.name, hint: 'Feita por você, em código', piece: () => ({ k: 'meu', v: [String(o.id)] }) })) : [])];
	const cats = [...new Set(all.map(x => x.cat))], dlg = ctx.dialog(`<h3>${act ? 'O que ele faz nesta hora?' : 'Vale só se o jogador…'}</h3><input class="ui-input nc-q" data-ui-search placeholder="Procurar: ${act ? 'zeny, marca, missão, bênção' : 'nível, marca, item, hora'}…"><div class="nc-cat"><div class="cs"></div><div class="nc-its"></div></div><div class="acts"><span class="grow"></span><button class="ui-btn" data-x>Fechar</button></div>`, 'wide');
	let cat = '', shown = [];
	const q = dlg.querySelector('.nc-q'), draw = () => {
		const find = plain(q.value);
		shown = all.filter(x => (!cat || x.cat === cat) && (!find || plain(`${x.name} ${x.hint} ${x.cat}`).includes(find)));
		dlg.querySelector('.cs').innerHTML = ['', ...cats].map(c => `<div class="c${c === cat ? ' on' : ''}" data-c="${esc(c)}">${esc(c || 'Tudo')}</div>`).join('');
		dlg.querySelector('.nc-its').innerHTML = shown.map((x, i) => `<div class="nc-it" data-i="${i}"><b>${esc(x.name)}</b><span class="hint">${esc(x.hint)}</span></div>`).join('') || '<span class="hint">Nada com esse nome.</span>';
	};
	q.addEventListener('input', draw);
	q.addEventListener('keydown', e => { if (e.key === 'Enter' && shown.length) { ctx.close(); done(shown[0].piece()); } });
	dlg.addEventListener('click', e => {
		const c = e.target.closest('[data-c]'), i = e.target.closest('[data-i]');
		if (c) { cat = c.dataset.c; draw(); } else if (i) { ctx.close(); done(shown[i.dataset.i].piece()); } else if (e.target.closest('[data-x]')) { ctx.close(); back(); }
	});
	draw();
	q.focus({ preventScroll: true });
}
/** Mudar ou tirar uma condição. `key` como no NpcCampos. */
const coded = (T, p) => T[p.k]?.f[0]?.[0] === 'code';
/** O código de uma ação num diálogo grande; o painel ao lado só se refaz ao fechar. */
function editCode(ctx, campos, key) {
	const p = Campos.listOf(ctx.npc(), key)[Number(key.split('.').at(-1))], dlg = ctx.dialog(`<h3>${esc(titleOf(ACT, p))}</h3><p>${esc(ACT[p.k].hint)}. Ctrl+Espaço mostra os comandos.</p><div class="nd"><div class="nd-ln">${campos.html(ACT, p, key)}</div></div><div class="acts"><span class="grow"></span><button class="ui-btn pri" data-x>Pronto</button></div>`, 'code');
	campos.dress(dlg);
	dlg.addEventListener('click', e => { if (e.target.closest('[data-x]')) ctx.close(); });
}
export function editCond(ctx, campos, key, after = () => {}) {
	const i = Number(key.split('.').at(-1)), now = () => Campos.listOf(ctx.npc(), key)[i], again = () => editCond(ctx, campos, key, after), p = now();
	if (!p) return;
	const dlg = ctx.dialog(`<h3>${esc(titleOf(COND, p))}</h3><p>${esc(COND[p.k].hint)}.</p><div class="nd"><div class="nd-ln">${campos.html(COND, p, key)}</div></div><div class="acts"><button class="ui-btn danger" data-cut>Tirar a condição</button><span class="grow"></span><button class="ui-btn pri" data-x>Pronto</button></div>`, coded(COND, p) ? 'code' : ''), body = dlg.querySelector('.nd');
	campos.dress(body);
	campos.bind(body, again);
	dlg.addEventListener('click', e => { if (e.target.closest('[data-x]')) { ctx.close(); after(); } else if (e.target.closest('[data-cut]')) { ctx.change(n => { Campos.listOf(n, key).splice(i, 1); }); ctx.close(); after(); } });
}
/** Os chips de uma lista de condições, com "+ Condição". `key` sem o número: v, h ou c.<fala>.<opção> */
export const condChips = (list, key, none) => `<span class="hint">Só se ele</span>${list.map((c, i) => `<button class="ui-chip on" data-econd="${key}.${i}" title="Mudar ou tirar">${esc(sentence(COND, c))}</button>`).join('<span class="hint">e</span>') || `<span class="hint">${none}</span>`}<button class="ui-btn sm ghost" data-acond="${key}"${list.length >= PIECES ? ' disabled' : ''}>+ Condição</button>`;
/** Liga os chips: clicar muda, "+ Condição" abre o catálogo. */
export function bindChips(root, ctx, campos) {
	root.addEventListener('click', e => {
		const d = e.target.closest('button')?.dataset;
		if (d?.econd) editCond(ctx, campos, d.econd);
		else if (d?.acond) catalog(ctx, false, piece => { let at = 0; ctx.change(n => { const l = Campos.listOf(n, `${d.acond}.0`); at = l.length; l.push(piece); }); if (COND[piece.k].f.length) editCond(ctx, campos, `${d.acond}.${at}`); });
	});
}

export function create(ctx) {
	const { box } = ctx, side = box.querySelector('.nc-s'), gone = new WeakMap(), campos = Campos.create(ctx);   // gone: go -> falas tiradas com ele
	let high = 0, sel = 0;   // high: maior número de fala já usado neste NPC: número de uma apagada não volta, senão o limite antigo dos jogadores valeria na nova
	const map = Mapa.create({ box: box.querySelector('.nk'), pick: u => { sel = u; paint(); side.scrollTop = 0; } });
	const at = (n, u) => n.pages.find(p => p.u === Number(u));
	const goOf = (n, key) => { const [u, i] = key.split('.'), p = at(n, u); return i === undefined || i === '' ? p?.go : p?.opts[i]?.go; };
	/** Falas na ordem da conversa, a partir da primeira. `own`: go -> fala que nasceu dele. */
	function walk(all, extra = 0) {
		const list = [], own = new Map(), by = new Map(all.map(p => [p.u, p]));
		const visit = p => {
			list.push(p);
			for (const g of [...p.detours, ...(p.opts.length ? p.opts.map(o => o.go) : [p.go])]) {   // o desvio também tem `page`
				const q = g.conds || g.t === 'p' ? by.get(g.page) : null;
				if (q && !list.includes(q)) { own.set(g, q); visit(q); }
			}
		};
		if (all[0]) visit(all[0]);
		if (extra && by.has(extra) && !list.includes(by.get(extra))) visit(by.get(extra));   // a fala que começa sozinha pode não ter opção que leve a ela
		return { list, own };
	}
	/** Mudança que mexe na forma da conversa: refaz a ordem e guarda o que ficou solto. */
	const change = (fn, typing = null) => ctx.change(n => {
		const before = walk(n.pages, n.touch?.page).own;
		fn(n);
		const now = walk(n.pages, n.touch?.page).list, lost = n.pages.filter(p => !now.includes(p));
		for (const [g, p] of before) if (lost.includes(p)) gone.set(g, [p, ...lost.filter(x => x !== p)]);
		n.pages = now;
	}, typing);
	function setGo(n, g, value) {
		const [t, page] = value.split(':');
		if (t === 'new') {
			const back = gone.get(g);
			if (back && back.every(p => !at(n, p.u))) { n.pages.push(...back); Object.assign(g, blankGo('p', { page: back[0].u })); gone.delete(g); return; }
			if (n.pages.length >= PAGES) { ctx.toast(`Cabem até ${PAGES} falas.`, 'warn'); return; }
			const u = Math.min(999, high + 1);
			n.pages.push(blankPage(u));
			Object.assign(g, blankGo('p', { page: u }));
		} else Object.assign(g, blankGo(t, { page: Number(page) || 0, window: g.window, map: g.map, x: g.x, y: g.y }));
	}

	// ------------------------------------------------------------ desenho
	function target(g, key, last) {
		const n = ctx.npc(), list = [['', 'Termina a conversa'], ['new', last ? 'Continua com uma fala nova' : 'O NPC responde (fala nova)'], ...n.pages.filter(x => x.u !== sel).map(x => [`p:${x.u}`, `Vai para “${Mapa.words(x, 26)}”`]), ['w', 'Abre uma janela'], ['m', 'Leva para um mapa']];
		return `${select(`data-go="${key}"`, list, g.t === 'p' ? `p:${g.page}` : g.t)}${g.t === 'w' ? select(`data-gw="${key}"`, [['', 'Qual janela?'], ...ctx.windows().map(w => [w.id, w.label])], g.window) : g.t === 'm' ? `<button class="ui-btn sm" data-gm="${key}">${g.map ? esc(`${g.map} ${g.x}, ${g.y}`) : 'Escolher destino…'}</button>` : ''}`;
	}
	function paintSide(p) {
		const acts = p.acts.map((a, i) => { const key = `a.${p.u}.${i}`; return `<div class="nc-p" data-act="${i}"><div class="h"><b title="${esc(ACT[a.k]?.hint || '')}">${esc(titleOf(ACT, a))}</b>${a.k === 'codigo' ? `<button class="ui-btn sm" data-keep="${key}" title="Guardar no catálogo: vira uma ação sua, para usar em outros NPCs">Guardar…</button>` : a.k === 'meu' ? `<button class="ui-btn sm" data-own="${a.v[0]}" title="Muda em todos os NPCs que a usam">Mudar o código…</button>` : ''}${coded(ACT, a) ? `<button class="ui-btn sm" data-wide="${key}" title="Abre o código num campo grande">Ampliar…</button>` : ''}<button class="ui-iconbtn" data-aup="${i}" title="Fazer antes"${i ? '' : ' disabled'}>↑</button><button class="ui-iconbtn" data-acut="${i}" title="Tirar">×</button></div>${a.v.length && a.k !== 'meu' ? campos.html(ACT, a, key) : ''}</div>`; }).join('');
		const others = ctx.npc().pages.filter(q => q !== p).map(q => [q.u, `Vai para “${Mapa.words(q, 26)}”`]);
		const detours = p.detours.map((d, i) => `<div class="nc-o"><div class="nc-c">${condChips(d.conds, `d.${p.u}.${i}`, 'escolha quando')}</div><div class="l"><span class="k">Então</span>${select(`data-dgo="${i}"`, [['', 'Escolha a fala'], ...others, ['new', '+ Uma fala nova']], d.page || '')}<button class="ui-iconbtn" data-dup="${i}" title="Conferir antes"${i ? '' : ' disabled'}>↑</button><button class="ui-iconbtn" data-dcut="${i}" title="Tirar">×</button></div></div>`).join('') || '<span class="hint">Nada: todos ouvem a mesma fala.</span>';
		const rows = p.opts.map((o, i) => { const key = `${p.u}.${i}`; return `<div class="nc-o" data-at="${key}"><div class="l"><input class="ui-input" data-ot="${key}" maxlength="60" placeholder="O que o jogador diz" value="${esc(o.text)}"><button class="ui-iconbtn" data-ou="${i}" title="Subir"${i ? '' : ' disabled'}>↑</button><button class="ui-iconbtn" data-ox="${i}" title="Tirar">×</button></div><div class="l"><span class="k">Depois</span>${target(o.go, key)}</div><div class="nc-c">${condChips(o.conds, `c.${key}`, '(todos veem)')}</div></div>`; }).join('');
		side.innerHTML = `<div class="nc-t"><b>${p === ctx.npc().pages[0] ? 'Ao clicar, o NPC fala' : 'O NPC responde'}</b></div><textarea class="ui-input" data-talk="${p.u}" title="{nome}, {nivel}, {classe} e {zeny} viram os do jogador" placeholder="O que ele diz. {nome} vira o nome do jogador. Vazio, ele só faz as ações abaixo.">${esc(p.talk)}</textarea>
			<div class="nc-t"><b title="Conferidos antes de tudo, de cima para baixo: o primeiro que valer leva o jogador para a outra fala">Mas antes, se ele…</b><button class="ui-btn sm" data-adddet${p.detours.length > 11 ? ' disabled' : ''}>+ Desvio</button></div>${detours}
			<div class="nc-t"><b>E nesta hora ele…</b><button class="ui-btn sm" data-addact${p.acts.length >= PIECES ? ' disabled' : ''}>+ Ação</button></div>${acts || '<span class="hint">Nada além de falar.</span>'}
			<div class="nc-t"><b>O jogador escolhe</b><button class="ui-btn sm" data-addopt${p.opts.length >= OPTIONS ? ' disabled' : ''}>+ Opção</button></div>${rows || `<div class="nc-o" data-at="${p.u}."><div class="l"><span class="k">Depois</span>${target(p.go, `${p.u}.`, true)}</div></div>`}
			<div class="nc-t"><b>Esta fala vale</b>${select('data-limit', LIMITS.map((t, v) => [v, t]), p.limit)}</div><div class="nc-t"><span class="hint" style="flex:1">${p.art ? 'Arte própria' : 'Arte do NPC'}${hasGesture(p.gesture) ? ', com gesto' : ''}</span><button class="ui-btn sm" data-more>Arte e gesto…</button></div>`;
		campos.dress(side);
		if (ctx.busy()) for (const el of side.querySelectorAll('button,input,select,textarea')) el.disabled = true;
	}
	function paint(typing = null) {
		const n = ctx.npc();
		if (n?.kind !== 'conversa' || !n.pages.length) return;
		high = Math.max(high, ...n.pages.map(p => p.u));
		if (!at(n, sel)) sel = n.pages[0].u;
		box.querySelector('.nc-r').innerHTML = summary(n).map(t => `<div>${t}</div>`).join('');
		const bad = problems(n), warn = box.querySelector('.nc-w');
		warn.classList.toggle('bad', bad.length > 0);
		warn.innerHTML = bad.length ? `<span title="${esc(bad.map(b => b.text).join('\n'))}">⚠ ${esc(bad[0].text)}${bad.length > 1 ? ` (e mais ${bad.length - 1})` : ''}</span><button class="ui-btn sm" data-see="${bad[0].u}">Ver</button>` : `<span>✓ Nenhum problema nesta conversa. ${n.pages.length === 1 ? 'Uma fala só.' : `${n.pages.length} falas; arraste o quadro para ver todas.`}</span>`;
		map.paint(n, sel);
		if (typing && (side.contains(typing) || typing.closest?.('.box.code'))) return;
		const top = side.scrollTop;
		paintSide(at(n, sel));
		side.scrollTop = top;
	}
	function reveal(u, opt = -1) {
		sel = Number(u);
		paint();
		map.reveal(sel);
		const el = opt >= 0 ? side.querySelector(`[data-at="${u}.${opt}"]`) : side.querySelector('textarea');
		if (!el) return;
		side.scrollTop += el.getBoundingClientRect().top - side.getBoundingClientRect().top - 20;
		el.classList.add('nc-look');
		setTimeout(() => el.classList.remove('nc-look'), 2500);
		(opt >= 0 ? el.querySelector('input') : el)?.focus({ preventScroll: true });
	}

	// ------------------------------------------------------------ mudanças
	const digits = (el, max) => Math.min(max, Number(String(el.value).replace(/\D/g, '')) || 0), here = n => at(n, sel);
	campos.bind(side);
	bindChips(side, ctx, campos);
	box.querySelector('.nc-w').addEventListener('click', e => { const u = e.target.closest('[data-see]')?.dataset.see; if (u) reveal(u); });
	side.addEventListener('input', e => {
		const el = e.target, d = el.dataset;
		if (d.talk) change(n => { here(n).talk = el.value; }, el);
		else if (d.ot) change(n => { here(n).opts[d.ot.split('.')[1]].text = el.value; }, el);
	});
	side.addEventListener('change', e => {
		const el = e.target, d = el.dataset;
		if (d.go) { change(n => setGo(n, goOf(n, d.go), el.value)); const g = goOf(ctx.npc(), d.go); if (el.value === 'new' && g?.t === 'p') reveal(g.page); }
		else if (d.dgo !== undefined) { change(n => { const t = here(n).detours[d.dgo]; if (el.value === 'new') { const u = Math.min(999, high + 1); n.pages.push(blankPage(u)); t.page = u; } else t.page = Number(el.value) || 0; }); if (el.value === 'new') reveal(here(ctx.npc()).detours[d.dgo].page); }
		else if (d.gw) change(n => { goOf(n, d.gw).window = el.value; });
		else if ('limit' in d) change(n => { here(n).limit = Number(el.value); });
	});
	side.addEventListener('click', e => {
		const d = e.target.closest('button')?.dataset;
		if (!d) return;
		if ('addact' in d) catalog(ctx, true, piece => { change(n => { here(n).acts.push(piece); }); const last = [...side.querySelectorAll('[data-act]')].at(-1); if (last) side.scrollTop += last.getBoundingClientRect().top - side.getBoundingClientRect().top - 60; });
		else if ('adddet' in d) { change(n => { here(n).detours.push({ conds: [], page: 0 }); }); const i = here(ctx.npc()).detours.length - 1; catalog(ctx, false, piece => { change(n => { here(n).detours[i].conds.push(piece); }); if (COND[piece.k].f.length) editCond(ctx, campos, `d.${sel}.${i}.0`); }); }
		else if (d.dcut) change(n => { here(n).detours.splice(d.dcut, 1); });
		else if (d.dup) change(n => { const l = here(n).detours, i = Number(d.dup); [l[i], l[i - 1]] = [l[i - 1], l[i]]; });
		else if (d.acut) change(n => { here(n).acts.splice(d.acut, 1); });
		else if (d.aup) change(n => { const l = here(n).acts, i = Number(d.aup); [l[i], l[i - 1]] = [l[i - 1], l[i]]; });
		else if (d.wide) editCode(ctx, campos, d.wide);
		else if (d.keep) ctx.saveOwn({ code: here(ctx.npc()).acts[d.keep.split('.')[2]].v[0] }, id => change(n => { here(n).acts[d.keep.split('.')[2]] = { k: 'meu', v: [String(id)] }; }));
		else if (d.own) ctx.saveOwn(Known.own.get(Number(d.own)), () => paint());
		else if ('addopt' in d) { change(n => { const p = here(n); p.opts.push(blankOption('', p.opts.length ? blankGo() : { ...p.go })); if (p.opts.length === 1) p.go = blankGo(); }); reveal(sel, here(ctx.npc()).opts.length - 1); }
		else if (d.ox) change(n => { here(n).opts.splice(d.ox, 1); });
		else if (d.ou) change(n => { const l = here(n).opts, i = Number(d.ou); [l[i], l[i - 1]] = [l[i - 1], l[i]]; });
		else if (d.gm) place(d.gm);
		else if ('more' in d) more(sel);
	});

	// ------------------------------------------------------------ diálogos
	const foot = '<div class="acts"><span class="grow"></span><button class="ui-btn pri" data-x>Pronto</button></div>';
	function place(key) {
		const dlg = ctx.dialog(`<h3>Para onde ele leva?</h3><div class="nd"><div class="nd-ln"><span class="k">Mapa</span><input class="ui-input grow" data-pm="map" maxlength="11" placeholder="Ex.: prontera"><button class="ui-btn sm" data-ph>Onde estou agora</button></div><div class="nd-ln"><span class="k">Posição</span><input class="ui-input n s" data-pm="x" inputmode="numeric" maxlength="3" placeholder="X"><input class="ui-input n s" data-pm="y" inputmode="numeric" maxlength="3" placeholder="Y"></div></div>${foot}`);
		const fill = () => { const g = goOf(ctx.npc(), key); for (const i of dlg.querySelectorAll('[data-pm]')) i.value = g[i.dataset.pm] || ''; };
		dlg.addEventListener('input', e => { const k = e.target.dataset.pm; if (k) change(n => { goOf(n, key)[k] = k === 'map' ? e.target.value.trim().replace(/[^\w-]/g, '') : digits(e.target, 999); }); });
		dlg.addEventListener('click', e => { if (e.target.closest('[data-x]')) ctx.close(); else if (e.target.closest('[data-ph]')) { const h = ctx.here(); if (h) { change(n => { Object.assign(goOf(n, key), { map: h.map, x: h.x, y: h.y }); }); fill(); } } });
		fill();
	}
	function more(u) {
		const p = () => at(ctx.npc(), u), dlg = ctx.dialog(`<h3>Arte e gesto desta fala</h3><div class="nd"></div>${foot}`), body = dlg.querySelector('.nd');
		const draw = () => {
			const x = p(), art = x.art || ctx.npc().art;
			body.innerHTML = `<div class="nd-ln"><span class="k">Arte de canto</span><img class="th" alt=""><span class="grow">${x.art ? `Só desta fala, ${SIDES[x.art.side][1].toLowerCase()}` : art ? 'A mesma do NPC' : 'Nenhuma'}</span><button class="ui-btn sm" data-art>Trocar…</button><button class="ui-btn sm" data-noart${x.art ? '' : ' disabled'}>Usar a do NPC</button></div>
				<div class="nd-ln"><span class="k">Gesto</span>${gestureRow('p', x.gesture, { talk: true, text: false, poses: ctx.poses() })}</div>`;
			show(body.querySelector('img.th'), art?.file);
		};
		const edit = fn => { change(n => fn(at(n, u))); draw(); };
		body.addEventListener('change', e => { if (e.target.dataset.g) edit(x => { readInput(e.target, x.gesture); if (x.gesture.pose >= 0 && !x.gesture.secs && e.target.dataset.g.endsWith('pose')) x.gesture.secs = 99; }); });
		dlg.addEventListener('click', e => {
			const d = e.target.closest('button')?.dataset;
			if (!d) return;
			if ('x' in d) ctx.close();
			else if ('art' in d) { const a = p().art || ctx.npc().art; ctx.pickArt({ file: a?.file || '', side: a?.side ?? 2, done: art => change(n => { at(n, u).art = art; }), back: () => more(u) }); }
			else if ('noart' in d) edit(x => { x.art = null; });
		});
		draw();
	}
	return { paint, reveal, campos, test: () => Teste.open(ctx), start: () => { high = 0; sel = 0; map.clear(); side.scrollTop = 0; } };
}
