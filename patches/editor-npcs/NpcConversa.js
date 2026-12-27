/**
 * NpcConversa — a conversa do Editor de NPCs (#1208), escrita de cima para baixo: o que o NPC fala, as opções do jogador e o que cada uma faz.
 * Quando uma opção faz o NPC responder, a resposta aparece logo embaixo dela, recuada.
 *   const talk = create(ctx); talk.paint(typing);   // dentro de um elemento com o HTML daqui; a CSS da janela soma CSS
 *   talk.reveal(u, opt)                             // rola até a fala (ou a opção) e a marca: o que falta para salvar
 *   starter(npc, id => rótulo da janela)                  // as falas de uma conversa nova, já pronta para salvar
 *   ctx: { box, npc(), change(fn, typing), busy(), here(), dialog(html, cls), close(), toast(texto, tom), windows(),
 *          pickItem({ title, stack, taken, done, back }), pickArt({ file, side, done, back }), poses() }
 * Guardado em npc.pages (NpcTexto): a 1ª é o começo e `u` identifica a fala, para reordenar não mexer nos limites que os jogadores já usaram.
 * A ordem da lista é sempre a da tela; fala a que nada mais leva sai dela (e volta se a opção voltar a "O NPC responde").
 */
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { nameOf } from 'UI/Components/ItemEditor/ItemPicker.js';
import { AMOUNT, OFICIOS, OPTIONS, PAGES, THINGS, ZENY, blankGo, blankOption, blankPage, craftsOf, hasGesture } from './NpcTexto.js';
import { SIDES, show } from './NpcArte.js';
import { readInput, row as gestureRow } from './NpcGesto.js';

const LIMITS = ['Sem limite', 'Uma vez por personagem', 'Uma vez por dia, por personagem', 'Uma vez por conta', 'Uma vez por dia, por conta'];
const CONDS = [['', 'Todos veem'], ['n', 'Só a partir de um nível'], ['z', 'Só quem tem zeny'], ['i', 'Só quem tem um item']];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = n => Number(n || 0).toLocaleString('pt-BR');
const slotItem = id => ({ ITID: id, IsIdentified: 1 });
const opts = (list, cur) => list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(t)}</option>`).join('');
const select = (attr, list, cur, cls = '') => `<span class="ui-select ${cls}"><select ${attr}>${opts(list, cur)}</select></span>`;
const words = p => { const t = p.talk.trim().split('\n').find(Boolean) || 'sem texto'; return t.length > 32 ? `${t.slice(0, 32)}…` : t; };

export const CSS = `
.nc{flex:1;min-height:0;overflow:hidden scroll}.nc-in{display:flex;flex-direction:column;padding:0 6px 12px 0}
.nc-card{border:1px solid var(--ui-line);border-radius:var(--ui-r-md);background:var(--ui-card);padding:8px 10px;display:flex;flex-direction:column;gap:6px}
.nc-card .nc-card{margin:2px 0 6px 18px;border-left:3px solid var(--ui-ac-line)}
.nc-h{display:flex;gap:8px;align-items:center;min-height:28px}.nc-h b{flex:none}.nc-h .sum{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:right}
.nc textarea{height:62px;resize:none;width:100%;box-sizing:border-box}
.nc-lb{color:var(--ui-tx-2);min-height:20px;display:flex;align-items:center}
.nc-o{display:grid;grid-template-columns:minmax(120px,1.2fr) minmax(150px,1fr) minmax(130px,1fr) 118px 28px 28px 28px;gap:5px;align-items:center}
.nc-o .ui-select,.nc-o .ui-select select,.nc-o .ui-input{width:100%;box-sizing:border-box;min-width:0}.nc-o .ui-btn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block}
.nc-end{display:grid;grid-template-columns:auto minmax(150px,1fr) minmax(130px,1fr);gap:8px;align-items:center}.nc-end .ui-select,.nc-end .ui-select select{width:100%}
.nc-look{outline:2px solid var(--ui-warn);outline-offset:2px;border-radius:var(--ui-r-sm)}
.nd{display:flex;flex-direction:column;gap:6px;overflow:hidden auto;min-height:0}
.nd-ln{display:flex;gap:8px;align-items:center;min-height:36px;flex:none}.nd-ln>.k{width:92px;flex:none;color:var(--ui-tx-2)}.nd-ln .grow{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nd-ln .ui-select{flex:none}.nd-ln .ui-select.grow{flex:1}.nd-ln .ui-select.grow select{width:100%}.nd-ln .n{width:112px;text-align:right}.nd-ln .n.s{width:70px}
.nd-ln img.th{width:36px;height:36px;object-fit:contain;flex:none}.nd-ln img.th:not([src]){visibility:hidden}
.nt{height:340px;position:relative;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-well);overflow:hidden}
.nt img{position:absolute;bottom:0;max-height:100%;max-width:55%}.nt img[data-side="0"]{left:0}.nt img[data-side="1"]{left:50%;transform:translateX(-50%)}.nt img[data-side="2"]{right:0}.nt img:not([src]){display:none}
.nt .bx{position:absolute;left:50%;top:16px;transform:translateX(-50%);width:360px;max-height:calc(100% - 32px);overflow:auto;background:var(--ui-bg);border:1px solid var(--ui-line-2);border-radius:var(--ui-r-md);padding:12px 14px;box-sizing:border-box}
.nt .bx p{margin:0 0 8px;white-space:pre-wrap;overflow-wrap:anywhere}.nt .bx .ui-btn{width:100%;margin-top:4px;justify-content:flex-start;text-align:left}
`;
export const HTML = '<div class="nc"><div class="nc-in"></div></div>';

const ASK = { Alquimia: 'Fazer alquimia', Cozinha: 'Cozinhar', Forja: 'Usar a forja' };
/** A conversa já nasce com uma opção para a janela que ele abria e uma para cada ofício marcado (#1437). */
export function starter(n, labelOf) {
	const p = blankPage(1), wins = new Set([n.window, ...craftsOf(n).map(k => OFICIOS.find(o => o.key === k)?.janela)].filter(Boolean));
	p.talk = n.talk.trim() ? n.talk : 'Olá! O que deseja fazer?';
	p.opts = [...[...wins].map(w => blankOption(ASK[w] || `Abrir ${labelOf(w) || 'a janela'}`, blankGo('w', { window: w }))), blankOption('Nada, obrigado')];
	return [p];
}

export function create(ctx) {
	const { box } = ctx, scroller = box.querySelector('.nc'), root = box.querySelector('.nc-in'), gone = new WeakMap();   // go -> falas tiradas com ele
	let high = 0;   // maior número de fala já usado neste NPC: número de uma apagada não volta, senão o limite antigo dos jogadores valeria na nova
	const pages = () => ctx.npc()?.pages || [];
	const at = (n, u) => n.pages.find(p => p.u === Number(u));
	const goOf = (n, key) => { const [u, i] = key.split('.'), p = at(n, u); return i === undefined || i === '' ? p?.go : p?.opts[i]?.go; };
	/** Falas na ordem da tela, a partir da primeira. `own`: go -> fala desenhada embaixo dele. */
	function walk(all) {
		const list = [], own = new Map(), by = new Map(all.map(p => [p.u, p]));
		const visit = p => {
			list.push(p);
			for (const g of p.opts.length ? p.opts.map(o => o.go) : [p.go]) {
				const q = g.t === 'p' ? by.get(g.page) : null;
				if (q && !list.includes(q)) { own.set(g, q); visit(q); }
			}
		};
		if (all[0]) visit(all[0]);
		return { list, own };
	}
	/** Mudança que mexe na forma da conversa: refaz a ordem e guarda o que ficou solto. */
	const change = (fn, typing = null) => ctx.change(n => {
		const before = walk(n.pages).own;
		fn(n);
		const now = walk(n.pages).list, lost = n.pages.filter(p => !now.includes(p));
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
	function actions(g, p, own, list, last) {
		const mine = own.get(g), rest = list.filter(x => x !== list[0] && x !== mine && x !== p);
		return { cur: g.t === 'p' ? (mine ? 'new' : `p:${g.page}`) : g.t,
			all: [['', 'Termina a conversa'], ['w', 'Abre uma janela'], ['new', last ? 'Continua com outra fala' : 'O NPC responde'], ['m', 'Leva para um mapa'], ...(p !== list[0] ? [[`p:${list[0].u}`, 'Volta ao começo']] : []), ...rest.map(x => [`p:${x.u}`, `Vai para “${words(x)}”`])] };
	}
	const target = (g, key) => (g.t === 'w' ? select(`data-gw="${key}"`, [['', 'Qual janela?'], ...ctx.windows().map(w => [w.id, w.label])], g.window) : g.t === 'm' ? `<button class="ui-btn sm" data-gm="${key}">${g.map ? esc(`${g.map} ${g.x}, ${g.y}`) : 'Escolher destino…'}</button>` : '<span></span>');
	const condText = c => (c.t === 'n' ? `Nível ${c.a || '?'} ou mais` : c.t === 'z' ? `Com ${num(c.a)} zeny` : c.t === 'i' ? `Com ${num(c.b)} × ${c.a ? nameOf(c.a) : '?'}` : 'Todos veem');
	const list = xs => xs.map(x => (x.t === 'h' ? 'cura' : x.t === 'z' ? `${num(x.n)} zeny` : `${num(x.n)} × ${nameOf(x.id)}`)).join(', ');
	const extras = p => [p.cost.length && `Cobra ${list(p.cost)}`, p.give.length && `Dá ${list(p.give)}`, p.limit && LIMITS[p.limit].toLowerCase(), p.art && 'arte própria', hasGesture(p.gesture) && 'gesto'].filter(Boolean).join(' · ');
	function card(p, w, first) {
		const rows = p.opts.map((o, i) => {
			const a = actions(o.go, p, w.own, w.list), key = `${p.u}.${i}`, next = w.own.get(o.go);
			return `<div class="nc-o" data-at="${key}"><input class="ui-input" data-ot="${key}" maxlength="60" placeholder="Ex.: Fazer alquimia" value="${esc(o.text)}">${select(`data-go="${key}"`, a.all, a.cur)}${target(o.go, key)}<button class="ui-btn sm" data-oc="${key}" title="Quem vê esta opção">${esc(condText(o.cond))}</button><button class="ui-iconbtn" data-ou="${key}" title="Subir: a resposta vai junto"${i ? '' : ' disabled'}>↑</button><button class="ui-iconbtn" data-od="${key}" title="Descer: a resposta vai junto"${i < p.opts.length - 1 ? '' : ' disabled'}>↓</button><button class="ui-iconbtn" data-ox="${key}" title="Tirar a opção">×</button></div>${next ? card(next, w, false) : ''}`;
		}).join('');
		const e = actions(p.go, p, w.own, w.list, true), next = p.opts.length ? null : w.own.get(p.go);
		return `<div class="nc-card" data-u="${p.u}"><div class="nc-h"><b>${first ? 'O NPC fala' : 'O NPC responde'}</b><span class="hint sum" title="${esc(extras(p))}">${esc(extras(p))}</span><button class="ui-btn sm" data-more="${p.u}" title="Cobrar ou dar itens e zeny, curar, limitar, e uma arte ou um gesto só desta fala">Trocas, arte e gesto…</button></div>
			<textarea class="ui-input" data-talk="${p.u}" placeholder="O que ele diz. Cada linha é uma linha da caixa de conversa.">${esc(p.talk)}</textarea>
			${p.opts.length ? `<div class="nc-lb">O jogador escolhe:</div>${rows}` : `<div class="nc-end" data-at="${p.u}."><span class="nc-lb">Quando ele fechar a fala:</span>${select(`data-go="${p.u}."`, e.all, e.cur)}${target(p.go, `${p.u}.`)}</div>${next ? card(next, w, false) : ''}`}
			<div><button class="ui-btn sm" data-oadd="${p.u}"${p.opts.length >= OPTIONS ? ' disabled' : ''}>+ Opção para o jogador</button></div></div>`;
	}
	function paint(typing = null) {
		if (ctx.npc()?.kind !== 'conversa') return;
		high = Math.max(high, ...pages().map(p => p.u));
		if (typing && root.contains(typing)) return;
		const top = scroller.scrollTop, w = walk(pages());
		root.innerHTML = w.list.length ? card(w.list[0], w, true) : '';
		if (ctx.busy()) for (const el of root.querySelectorAll('button,input,select,textarea')) el.disabled = true;
		scroller.scrollTop = top;
	}
	function reveal(u, opt = -1) {
		const el = opt >= 0 ? root.querySelector(`[data-at="${u}.${opt}"]`) : root.querySelector(`[data-u="${u}"]`);
		if (!el) return;
		scroller.scrollTop += el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 20;
		el.classList.add('nc-look');
		setTimeout(() => el.classList.remove('nc-look'), 2500);
		(opt >= 0 ? el.querySelector('input') : el.querySelector('textarea'))?.focus({ preventScroll: true });
	}

	// ------------------------------------------------------------ mudanças
	const digits = (el, max) => Math.min(max, Number(String(el.value).replace(/\D/g, '')) || 0);
	const option = (n, key) => { const [u, i] = key.split('.'); return at(n, u).opts[i]; };
	root.addEventListener('input', e => {
		const el = e.target, d = el.dataset;
		if (d.talk) change(n => { at(n, d.talk).talk = el.value; }, el);
		else if (d.ot) change(n => { option(n, d.ot).text = el.value; }, el);
	});
	root.addEventListener('change', e => {
		const el = e.target, d = el.dataset;
		if (d.go) { change(n => setGo(n, goOf(n, d.go), el.value)); const g = goOf(ctx.npc(), d.go); if (el.value === 'new' && g?.t === 'p' && !at(ctx.npc(), g.page)?.talk) reveal(g.page); }
		else if (d.gw) change(n => { goOf(n, d.gw).window = el.value; });
	});
	root.addEventListener('click', e => {
		const d = e.target.closest('button')?.dataset;
		if (!d) return;
		if (d.oadd) { change(n => { const p = at(n, d.oadd); p.opts.push(blankOption('', p.opts.length ? blankGo() : { ...p.go })); if (p.opts.length === 1) p.go = blankGo(); }); reveal(d.oadd, at(ctx.npc(), d.oadd).opts.length - 1); }
		else if (d.ox) { const [u, i] = d.ox.split('.'); change(n => { at(n, u).opts.splice(i, 1); }); }
		else if (d.ou || d.od) { const [u, i] = (d.ou || d.od).split('.').map(Number), to = d.ou ? i - 1 : i + 1; change(n => { const o = at(n, u).opts; if (o[to]) [o[i], o[to]] = [o[to], o[i]]; }); }
		else if (d.oc) condition(d.oc);
		else if (d.gm) place(d.gm);
		else if (d.more) more(Number(d.more));
	});

	// ------------------------------------------------------------ diálogos
	const foot = '<div class="acts"><span class="grow"></span><button class="ui-btn pri" data-x>Pronto</button></div>';
	function condition(key) {
		const c = () => option(ctx.npc(), key).cond, dlg = ctx.dialog(`<h3>Quem vê esta opção?</h3><div class="nd"></div>${foot}`), body = dlg.querySelector('.nd');
		const draw = () => {
			const x = c();
			body.innerHTML = `<div class="nd-ln">${select('data-ct', CONDS, x.t, 'grow')}</div><div class="nd-ln">${x.t === 'i' ? `${x.a ? `<span data-slot="${x.a}"></span>` : ''}<button class="ui-btn sm grow" data-ci>${x.a ? esc(nameOf(x.a)) : 'Escolher item…'}</button><span>Quantos</span><input class="ui-input n s" data-cn="b" inputmode="numeric" maxlength="5" value="${x.b || ''}">`
				: x.t ? `<span class="grow">${x.t === 'n' ? 'Nível mínimo' : 'Zeny mínimo'}</span><input class="ui-input n" data-cn="a" ${x.t === 'z' ? 'data-zeny' : 'inputmode="numeric" maxlength="3"'} value="${x.a || ''}">` : '<span class="hint">Aparece para qualquer jogador.</span>'}</div>`;
			dress(body);
		};
		body.addEventListener('change', e => { if ('ct' in e.target.dataset) { change(n => { option(n, key).cond = { t: e.target.value, a: 0, b: e.target.value === 'i' ? 1 : 0 }; }); draw(); } });
		body.addEventListener('input', e => { const k = e.target.dataset.cn; if (k) change(n => { option(n, key).cond[k] = digits(e.target, k === 'b' ? AMOUNT : ZENY); }); });
		dlg.addEventListener('click', e => { if (e.target.closest('[data-x]')) ctx.close(); else if (e.target.closest('[data-ci]')) ctx.pickItem({ title: 'Quem tem qual item?', done: id => change(n => { option(n, key).cond.a = id; }), back: () => condition(key) }); });
		draw();
	}
	function place(key) {
		const dlg = ctx.dialog(`<h3>Para onde ele leva?</h3><div class="nd"><div class="nd-ln"><span class="k">Mapa</span><input class="ui-input grow" data-pm="map" maxlength="11" placeholder="Ex.: prontera"><button class="ui-btn sm" data-ph>Onde estou agora</button></div><div class="nd-ln"><span class="k">Posição</span><input class="ui-input n s" data-pm="x" inputmode="numeric" maxlength="3" placeholder="X"><input class="ui-input n s" data-pm="y" inputmode="numeric" maxlength="3" placeholder="Y"></div></div>${foot}`);
		const fill = () => { const g = goOf(ctx.npc(), key); for (const i of dlg.querySelectorAll('[data-pm]')) i.value = g[i.dataset.pm] || ''; };
		dlg.addEventListener('input', e => { const k = e.target.dataset.pm; if (k) change(n => { goOf(n, key)[k] = k === 'map' ? e.target.value.trim().replace(/[^\w-]/g, '') : digits(e.target, 999); }); });
		dlg.addEventListener('click', e => { if (e.target.closest('[data-x]')) ctx.close(); else if (e.target.closest('[data-ph]')) { const h = ctx.here(); if (h) { change(n => { Object.assign(goOf(n, key), { map: h.map, x: h.x, y: h.y }); }); fill(); } } });
		fill();
	}
	function dress(el) {
		for (const s of el.querySelectorAll('[data-slot]')) s.replaceWith(ItemSlot.create(slotItem(Number(s.dataset.slot))));
		for (const i of el.querySelectorAll('[data-zeny]')) UiTheme.numMask(i, { min: 1, max: ZENY });
	}
	const thing = (x, side, i) => `<div class="nd-ln"><span class="k"></span>${x.t === 'i' ? `<span data-slot="${x.id}"></span><span class="grow">${esc(nameOf(x.id))}</span><input class="ui-input n s" data-n="${side}.${i}" inputmode="numeric" maxlength="5" value="${x.n || ''}" title="Quantos">`
		: x.t === 'z' ? `<span class="grow">Zeny</span><input class="ui-input n" data-n="${side}.${i}" data-zeny value="${x.n || ''}">` : '<span class="grow">Cura todo o HP e o SP</span>'}<button class="ui-iconbtn" data-cut="${side}.${i}" title="Tirar">×</button></div>`;
	const things = (p, side, label) => `<div class="nd-ln"><span class="k">${label}</span><button class="ui-btn sm" data-put="${side}.i"${p[side].length >= THINGS ? ' disabled' : ''}>Item…</button><button class="ui-btn sm" data-put="${side}.z"${p[side].some(x => x.t === 'z') ? ' disabled' : ''}>Zeny</button>${side === 'give' ? `<button class="ui-btn sm" data-put="give.h"${p.give.some(x => x.t === 'h') ? ' disabled' : ''}>Cura</button>` : ''}
		<span class="grow hint">${p[side].length ? '' : 'Nada'}</span></div>${p[side].map((x, i) => thing(x, side, i)).join('')}`;
	function more(u) {
		const p = () => at(ctx.npc(), u), dlg = ctx.dialog(`<h3>Trocas, arte e gesto desta fala</h3><p>Acontecem quando o jogador chega nesta fala.</p><div class="nd"></div>${foot}`), body = dlg.querySelector('.nd');
		const draw = () => {
			const x = p(), art = x.art || ctx.npc().art;
			body.innerHTML = `${things(x, 'cost', 'Cobra')}${things(x, 'give', 'Dá')}<div class="nd-ln"><span class="k">Limite</span>${select('data-limit', LIMITS.map((t, v) => [v, t]), x.limit, 'grow')}</div>
				<div class="nd-ln"><span class="hint">${!x.give.some(g => g.t !== 'h') ? 'Se faltar o que ela cobra, o NPC avisa e nada é cobrado.' : !x.cost.length && !x.limit ? 'Atenção: sem cobrar e sem limite, dá para pegar quantas vezes quiser.' : 'Tudo ou nada: se faltar algo ou não couber na mochila, nada acontece.'}</span></div>
				<div class="nd-ln"><span class="k">Arte de canto</span><img class="th" alt=""><span class="grow">${x.art ? `Só desta fala, ${SIDES[x.art.side][1].toLowerCase()}` : art ? 'A mesma do NPC' : 'Nenhuma'}</span><button class="ui-btn sm" data-art>Trocar…</button><button class="ui-btn sm" data-noart${x.art ? '' : ' disabled'}>Usar a do NPC</button></div>
				<div class="nd-ln"><span class="k">Gesto</span>${gestureRow('p', x.gesture, { talk: true, text: false, poses: ctx.poses() })}</div>`;
			show(body.querySelector('img.th'), art?.file);
			dress(body);
		};
		const edit = fn => { change(n => fn(at(n, u))); draw(); };
		body.addEventListener('input', e => { const k = e.target.dataset.n; if (!k) return; const [side, i] = k.split('.'); change(n => { const x = at(n, u)[side][i]; x.n = digits(e.target, x.t === 'z' ? ZENY : AMOUNT); }); });
		body.addEventListener('change', e => { if (e.target.dataset.g) edit(x => { readInput(e.target, x.gesture); if (x.gesture.pose >= 0 && !x.gesture.secs && e.target.dataset.g.endsWith('pose')) x.gesture.secs = 99; }); else if ('limit' in e.target.dataset) edit(x => { x.limit = Number(e.target.value); }); });
		dlg.addEventListener('click', e => {
			const d = e.target.closest('button')?.dataset, back = () => more(u);
			if (!d) return;
			if ('x' in d) ctx.close();
			else if (d.cut) { const [side, i] = d.cut.split('.'); edit(x => { x[side].splice(i, 1); }); }
			else if (d.put) {
				const [side, t] = d.put.split('.');
				if (t === 'i') ctx.pickItem({ title: side === 'cost' ? 'Que item ela cobra?' : 'Que item ela dá?', stack: side === 'cost', taken: id => (p()[side].some(x => x.id === id) ? 'já está na lista' : ''), done: id => change(n => { at(n, u)[side].push({ t: 'i', id, n: 1 }); }), back });
				else edit(x => { x[side].push({ t, id: 0, n: t === 'z' ? 1000 : 0 }); });
			} else if ('art' in d) { const a = p().art || ctx.npc().art; ctx.pickArt({ file: a?.file || '', side: a?.side ?? 2, done: art => change(n => { at(n, u).art = art; }), back }); }
			else if ('noart' in d) edit(x => { x.art = null; });
		});
		draw();
	}

	// ------------------------------------------------------------ teste
	const ends = g => (g.t === 'w' ? `abre ${ctx.windows().find(w => w.id === g.window)?.label || 'a janela'}` : g.t === 'm' ? `vai para ${g.map} ${g.x}, ${g.y}` : '');
	function test() {
		const n = ctx.npc(), dlg = ctx.dialog(`<h3>Teste: ${esc(n.name || 'NPC')}</h3><div class="nt"><img alt=""><div class="bx"></div></div><div class="acts"><span class="hint nt-i">&nbsp;</span><span class="grow"></span><button class="ui-btn ghost" data-t="again">Do começo</button><button class="ui-btn" data-t="no">Fechar</button></div>`), bx = dlg.querySelector('.bx'), img = dlg.querySelector('img'), info = dlg.querySelector('.nt-i');
		let gos = [];
		const go = g => {
			const p = g.t === 'p' ? at(n, g.page) : null;
			if (!p) { bx.innerHTML = `<p class="hint">Fim da conversa${ends(g) ? `: ${esc(ends(g))}` : ''}.</p>`; show(img, ''); info.textContent = '\u00a0'; return; }
			const a = p.art || n.art, more_ = p.opts.length ? p.opts : [{ text: p.go.t === 'p' ? 'Continuar' : 'Fechar', cond: { t: '' }, go: p.go }];
			gos = more_.map(o => o.go);
			img.dataset.side = a?.side ?? 2;
			show(img, a?.file);
			info.textContent = extras(p) || '\u00a0';
			bx.innerHTML = `<p><b>${esc(n.name || 'NPC')}</b></p><p>${esc(p.talk)}</p>${more_.map((o, i) => `<button class="ui-btn" data-g="${i}">${esc(o.text || '…')}${o.cond.t ? ` <span class="hint">(${esc(condText(o.cond).toLowerCase())})</span>` : ''}</button>`).join('')}`;
			bx.scrollTop = 0;
		};
		const first = blankGo('p', { page: n.pages[0].u });
		dlg.addEventListener('click', e => { const d = e.target.closest('button')?.dataset; if (d?.g !== undefined) go(gos[d.g]); else if (d?.t === 'again') go(first); else if (d?.t === 'no') ctx.close(); });
		go(first);
	}
	return { paint, reveal, test, start: () => { high = 0; scroller.scrollTop = 0; } };
}
