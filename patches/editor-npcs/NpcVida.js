/**
 * NpcVida — a aba Vida do Editor de NPCs (#1213, #1214, #1237, #1238): animação normal, som, gestos ao interagir, o que ele faz quando alguém
 * chega perto, andar (com a pausa de cada ponto) e falas de tempos em tempos.
 *   const v = create(ctx); v.paint(typing);   // dentro de um elemento com o HTML daqui; a CSS da janela soma CSS
 *   v.ground()          // o que marcar no chão: [{ x, y, rx, ry, label }]
 *   v.poses()           // [[número, nome]] do desenho de agora, para a conversa oferecer os mesmos gestos
 *   ctx: { box, npc(), change(fn, typing), busy(), here(), toast(texto, tom), show(gesto), pick({ label, done(x, y) }), stopPick(), picking(), repaint() }
 * Tudo em npc.life (NpcTexto). As três listas têm altura fixa: linha nova não tira nada do lugar.
 */
import { MOMENTS, POINTS, blankGesture, inArea } from './NpcTexto.js';
import * as Som from './NpcSom.js';
import { HEAD, posesOf, readInput, row, walks } from './NpcGesto.js';

const FIXED = [['click', 'Ao clicar nele', true], ['bye', 'Fim da conversa', false]];
const LISTS = { g: 'greets', m: 'moments' };   // letra da chave de um gesto -> lista em npc.life
const SPEEDS = [[350, 'Bem devagar'], [250, 'Devagar'], [200, 'Normal'], [150, 'Rápido'], [100, 'Correndo']];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const options = list => list.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('');
const num = (attr, max = 3, more = '') => `<input class="ui-input n" ${attr} inputmode="numeric" maxlength="${max}" ${more}>`;

export const CSS = `
.nv .ui-card{flex:none}.nv-g{display:grid;grid-template-columns:120px minmax(0,1fr) 32px;gap:8px;align-items:center;min-height:36px}.nv-g>div{min-width:0}.nv-g>span:first-child{color:var(--ui-tx-2)}
.nv-g.li{grid-template-columns:minmax(0,1fr) repeat(4,30px);gap:4px;padding:0 4px}
.nv .n{width:52px;text-align:right}.nv-w .ui-seg button{min-width:86px}
.nv-l{height:124px;overflow:hidden auto;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-well);position:relative;margin:4px 0}
.nv-p{display:grid;grid-template-columns:28px 84px auto minmax(0,1fr) repeat(3,30px);gap:6px;align-items:center;min-height:36px;padding:0 6px}.nv-p b{text-align:center;color:var(--ui-ac)}.nv-p .tm{display:flex;gap:6px;align-items:center}
${Som.CSS}`;
const list = (key, add) => `<div class="nv-l" data-list="${key}"></div><div><button class="ui-btn sm" data-more="${key}">${add}</button></div>`;
export const HTML = `
<div class="ui-card"><h3 class="ui-sec">Jeito dele</h3><div class="ui-card-body">
	<div class="ln"><span>Normalmente</span><div><span class="ui-select"><select data-base></select></span><span class="hint ne-sum">A animação em que ele fica e para a qual sempre volta.</span></div></div>
	<div class="ln"><span>Atenção</span><div><label class="ui-switch"><input type="checkbox" data-turn><i></i>Vira para quem fala com ele e depois volta</label></div></div></div></div>
<div class="ui-card"><h3 class="ui-sec">Sons do desenho</h3><div class="ui-card-body">
	<div class="ln"><span>Todos</span><div><label class="ui-switch"><input type="checkbox" data-mute><i></i>Calar todos</label><span class="hint ne-sum">Ou escolha abaixo quais ele não faz.</span></div></div>
	<div class="nv-l" data-sounds></div></div></div>
<div class="ui-card"><h3 class="ui-sec">Ao falar com ele</h3><div class="ui-card-body"><div class="nv-g"><span></span>${HEAD}<span></span></div>
	${FIXED.map(([k, t]) => `<div class="nv-g"><span>${t}</span><div data-fix="${k}"></div><button class="ui-iconbtn" data-see="${k}" title="Ver na prévia">▶</button></div>`).join('')}</div></div>
<div class="ui-card"><h3 class="ui-sec">Quando alguém chega perto</h3><div class="ui-card-body">
	<div class="ln"><span>Para por</span><div>${num('data-stop', 2)}<span>segundos (0 = não para), a até</span>${num('data-range', 2)}<span>células</span></div></div>
	<div class="ln"><span></span><div><label class="ui-switch"><input type="checkbox" data-look><i></i>Olha para a pessoa enquanto está parado</label></div></div>
	<div class="ln"><span>De novo</span><div><span>Com a mesma pessoa, só depois de</span>${num('data-again', 4)}<span>s longe dele</span></div></div>
	<div class="hint">Ele faz um destes gestos ou falas, sorteado. Depois volta ao que estava fazendo.</div>${list('g', '+ Gesto ou fala')}</div></div>
<div class="ui-card nv-w"><h3 class="ui-sec">Andar</h3><div class="ui-card-body">
	<div class="ln"><span>Movimento</span><div><span class="ui-seg"><button data-walk="">Parado</button><button data-walk="a">Numa área</button><button data-walk="r">Numa rota</button></span><span class="hint ne-sum" data-why></span></div></div>
	<div class="ln"><span>Onde</span><div><button class="ui-btn sm" data-mark style="min-width:150px"></button><button class="ui-btn sm" data-wipe>Apagar pontos</button><span class="hint ne-sum" data-where></span></div></div>
	<div class="ln"><span>Velocidade</span><div><span class="ui-select"><select data-speed>${options(SPEEDS)}</select></span></div></div>
	<div class="ln"><span>Pausa</span><div><span>De</span>${num('data-lo')}<span>a</span>${num('data-hi')}<span>s em cada ponto</span><span class="hint ne-sum">Sorteia entre os dois. 0 e 0: passa sem parar.</span></div></div>
	<div class="ln"><span>No fim da rota</span><div><span class="ui-seg"><button data-loop="1">Volta ao 1º ponto</button><button data-loop="0">Refaz de trás para a frente</button></span></div></div>
	<div class="nv-l" data-points></div></div></div>
<div class="ui-card"><h3 class="ui-sec">De tempos em tempos</h3><div class="ui-card-body">
	<div class="ln"><span>A cada</span><div>${num('data-every', 4)}<span>segundos</span><label class="ui-switch"><input type="checkbox" data-shuffle><i></i>Sorteia a ordem</label><span class="hint ne-sum">Só com gente por perto.</span></div></div>
	${list('m', '+ Gesto ou fala')}</div></div>`;

export function create(ctx) {
	const { box } = ctx, q = s => box.querySelector(s), all = s => [...box.querySelectorAll(s)];
	let poses = [], canWalk = 0, lookFor = null, first = null, drawn = '', pointsFor = '', sounds = null, soundsFor = '';   // first: o 1º canto da área já marcado
	const life = () => ctx.npc()?.life;
	const gesture = (l, key) => (LISTS[key[0]] && /^\d/.test(key.slice(1)) ? l[LISTS[key[0]]][key.slice(1)] : l[key]);
	const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };

	/** O desenho mudou: relê que animações ele tem. */
	function learn(n) {
		const key = `${n.sprite}|${n.look ? 1 + n.look.sex : 0}`;
		if (key === lookFor) return;
		lookFor = key;
		sounds = null;
		Promise.all([posesOf(n), walks(n)]).then(([p, w]) => {
			if (key !== lookFor) return;
			poses = p;
			canWalk = w;
			drawn = '';
			ctx.repaint();
			return Som.soundsOf(n, p).then(s => { if (key === lookFor) { sounds = s; ctx.repaint(); } });
		});
	}
	const arrows = (kind, i, n) => `<button class="ui-iconbtn" data-up="${kind}${i}" title="Subir"${i ? '' : ' disabled'}>↑</button><button class="ui-iconbtn" data-down="${kind}${i}" title="Descer"${i < n - 1 ? '' : ' disabled'}>↓</button>`;
	function paintPoints(l, typing) {
		const el = q('[data-points]'), key = JSON.stringify([l.walk, l.points]);
		if ((typing && el.contains(typing)) || key === pointsFor) { pointsFor = typing && el.contains(typing) ? '' : key; return; }
		pointsFor = key;
		el.innerHTML = l.walk === 'r' && l.points.length ? l.points.map(([x, y, lo, hi], i) => `<div class="nv-p"><b>${i + 1}</b><span>${x}, ${y}</span><span class="tm"><span>Para de</span>${num(`data-plo="${i}"`, 3, `placeholder="${l.pause[0]}" value="${lo >= 0 ? lo : ''}"`)}<span>a</span>${num(`data-phi="${i}"`, 3, `placeholder="${l.pause[1]}" value="${lo >= 0 ? hi : ''}"`)}<span>s</span></span><span class="hint ne-sum">${lo < 0 ? 'vazio = a pausa da rota' : lo === 0 && hi === 0 ? 'passa sem parar' : ''}</span>${arrows('p', i, l.points.length)}<button class="ui-iconbtn" data-pdrop="${i}" title="Tirar o ponto">×</button></div>`).join('')
			: `<div class="ne-none">${l.walk === 'r' ? 'Os pontos da rota aparecem aqui, cada um com a pausa dele.' : 'Numa rota, dá para escolher a pausa de cada ponto aqui.'}</div>`;
	}
	function paintSounds(l) {
		const el = q('[data-sounds]'), key = JSON.stringify([sounds, l.mute, l.quiet, ctx.busy()]);
		if (key === soundsFor) return;
		soundsFor = key;
		const top = el.scrollTop;
		el.innerHTML = !sounds ? '<div class="ne-none">Lendo os sons…</div>' : Som.list(sounds, l) || '<div class="ne-none">Este desenho não faz som.</div>';
		el.scrollTop = top;
		if (ctx.busy()) for (const i of el.querySelectorAll('input')) i.disabled = true;
	}
	function paint(typing = null) {
		const n = ctx.npc(), l = n?.life;
		if (!l) { for (const el of all('button,input,select')) el.disabled = true; return; }
		learn(n);
		const inside = typing && box.contains(typing), key = JSON.stringify([poses, l.click, l.bye, l.greets, l.moments]);
		if (!inside && key !== drawn) {
			for (const [k, , talk] of FIXED) q(`[data-fix="${k}"]`).innerHTML = row(k, l[k], { talk, poses });
			for (const [k, name] of Object.entries(LISTS)) q(`[data-list="${k}"]`).innerHTML = l[name].map((g, i) => `<div class="nv-g li">${row(`${k}${i}`, g, { poses })}<button class="ui-iconbtn" data-see="${k}${i}" title="Ver na prévia">▶</button>${arrows(k, i, l[name].length)}<button class="ui-iconbtn" data-drop="${k}${i}" title="Tirar">×</button></div>`).join('') || '<div class="ne-none">Nada ainda.</div>';
		}
		drawn = inside ? '' : key;
		paintPoints(l, typing);
		paintSounds(l);
		const base = q('[data-base]'), opts = [[0, 'Parado'], ...poses];
		if (l.base && !opts.some(o => o[0] === l.base)) opts.push([l.base, `Animação ${l.base} (não tem neste desenho)`]);
		const optKey = JSON.stringify(opts);
		if (base.dataset.k !== optKey) { base.dataset.k = optKey; base.innerHTML = options(opts); }
		base.value = String(l.base);
		for (const k of ['turn', 'mute', 'look', 'shuffle']) q(`[data-${k}]`).checked = l[k];
		for (const [s, v] of [['range', l.range], ['stop', l.stop], ['again', l.again], ['every', l.every], ['lo', l.pause[0]], ['hi', l.pause[1]]]) if (q(`[data-${s}]`) !== typing) q(`[data-${s}]`).value = v;
		const speed = q('[data-speed]');
		if (!SPEEDS.some(s => s[0] === l.speed) && !speed.querySelector(`[value="${l.speed}"]`)) speed.insertAdjacentHTML('beforeend', `<option value="${l.speed}">${l.speed} ms por célula</option>`);
		speed.value = String(l.speed);
		const away = ctx.here() && n.map !== ctx.here().map, pts = l.points;
		for (const b of all('[data-walk]')) { b.classList.toggle('on', b.dataset.walk === l.walk); b.disabled = ctx.busy() || (!!b.dataset.walk && !canWalk); }
		for (const b of all('[data-loop]')) { b.classList.toggle('on', l.walk === 'r' && (b.dataset.loop === '1') === l.circle); b.disabled = ctx.busy() || l.walk !== 'r'; }
		setText(q('[data-why]'), !canWalk ? 'Este desenho não tem animação de andar.' : canWalk === 1 ? 'Ele desliza: neste desenho, andar é igual a ficar parado.' : l.walk ? 'Para quando alguém fala com ele, e só anda com gente por perto.' : '');
		setText(q('[data-mark]'), ctx.picking() ? 'Terminar' : l.walk === 'r' ? 'Marcar pontos' : 'Marcar a área');
		setText(q('[data-where]'), !l.walk ? '' : away ? 'Vá até o mapa dele para marcar.' : ctx.picking() ? (l.walk === 'r' ? `Clique no ponto ${pts.length + 1}. Esc termina.` : first ? 'Agora o canto oposto.' : 'Clique num canto da área.')
			: l.walk === 'r' ? (pts.length ? `${pts.length} ${pts.length === 1 ? 'ponto' : 'pontos'}` : 'Nenhum ponto ainda') : pts.length === 2 ? `${Math.abs(pts[0][0] - pts[1][0]) + 1} × ${Math.abs(pts[0][1] - pts[1][1]) + 1} células` : 'Nenhuma área ainda');
		for (const el of [q('[data-mark]'), q('[data-wipe]'), speed, q('[data-lo]'), q('[data-hi]')]) el.disabled = ctx.busy() || !l.walk;
		if (away) q('[data-mark]').disabled = true;
		q('[data-wipe]').disabled ||= !pts.length;
		for (const b of all('[data-more]')) b.disabled = ctx.busy() || l[LISTS[b.dataset.more]].length >= MOMENTS;
		for (const el of [base, ...['turn', 'mute', 'look', 'shuffle', 'range', 'stop', 'again', 'every'].map(k => q(`[data-${k}]`))]) el.disabled = ctx.busy();
	}

	// ------------------------------------------------------------ marcar no chão
	function mark() {
		const l = life();
		if (ctx.picking()) { ctx.stopPick(); return; }
		if (!l?.walk) return;
		if (l.walk === 'a') {
			first = null;
			ctx.pick({ label: 'Um canto da área', done: (x, y) => {
				first = [x, y];
				ctx.change(n => { n.life.points = [[x, y, -1, -1]]; });
				ctx.pick({ label: 'O canto oposto', done: (x2, y2) => { first = null; ctx.change(n => { n.life.points = [[x, y, -1, -1], [x2, y2, -1, -1]]; if (!inArea(n)) Object.assign(n, { x: Math.round((x + x2) / 2), y: Math.round((y + y2) / 2) }); }); ctx.toast('Área marcada. Salve para ele começar a andar.'); } });
				ctx.repaint();
			} });
		} else {
			const next = () => {
				if (life().points.length >= POINTS) { ctx.toast(`Cabem até ${POINTS} pontos.`, 'warn'); return; }
				ctx.pick({ label: `Ponto ${life().points.length + 1}`, done: (x, y) => { ctx.change(n => { n.life.points.push([x, y, -1, -1]); }); next(); ctx.repaint(); } });
			};
			next();
		}
		ctx.repaint();
	}
	function ground() {
		const l = life();
		if (!l?.walk) return [];
		if (l.walk === 'a' && l.points.length === 2) { const [[a, b], [c, d]] = l.points; return [{ x: (a + c) / 2, y: (b + d) / 2, rx: Math.abs(a - c) / 2, ry: Math.abs(b - d) / 2 }]; }
		return l.points.map(([x, y], i) => ({ x, y, rx: 0, ry: 0, label: l.walk === 'r' ? String(i + 1) : '' }));
	}

	// ------------------------------------------------------------ mudanças
	const digits = (el, max) => Math.min(max, Number(String(el.value).replace(/\D/g, '')) || 0);
	const NUMBERS = { range: [14, (l, v) => { l.range = Math.max(1, v); }], stop: [60, (l, v) => { l.stop = v; }], again: [3600, (l, v) => { l.again = v; }], every: [3600, (l, v) => { l.every = v; }],
		lo: [600, (l, v) => { l.pause[0] = v; }], hi: [600, (l, v) => { l.pause[1] = v; }] };
	box.addEventListener('input', e => {
		const el = e.target, d = el.dataset, k = Object.keys(NUMBERS).find(x => x in d);
		if (d.g?.endsWith('|text')) ctx.change(n => { readInput(el, gesture(n.life, d.g.split('|')[0])); }, el);
		else if (k) ctx.change(n => { NUMBERS[k][1](n.life, digits(el, NUMBERS[k][0])); }, el);
		else if (d.plo !== undefined || d.phi !== undefined) ctx.change(n => {
			const i = Number(d.plo ?? d.phi), line = el.closest('.nv-p'), [a, b] = [line.querySelector('[data-plo]'), line.querySelector('[data-phi]')], p = n.life.points[i];
			if (a.value.trim() === '' && b.value.trim() === '') { p[2] = p[3] = -1; return; }
			p[2] = digits(a.value.trim() === '' ? b : a, 600);
			p[3] = digits(b.value.trim() === '' ? a : b, 600);
		}, el);
	});
	/** Saiu do campo: o menor vem primeiro. */
	const sorted = l => { for (const p of [l.pause, ...l.points.map(x => x)]) { const o = p === l.pause ? 0 : 2; if (p[o] > p[o + 1]) [p[o], p[o + 1]] = [p[o + 1], p[o]]; } };
	box.addEventListener('change', e => {
		const el = e.target, d = el.dataset;
		if (d.g && !d.g.endsWith('|text')) { const key = d.g.split('|')[0]; ctx.change(n => { const g = gesture(n.life, key); readInput(el, g); if (d.g.endsWith('|pose') && key === 'click' && g.pose >= 0 && !g.secs) g.secs = 2; }); if (!d.g.endsWith('|emote')) see(key); }
		else if ('base' in d) ctx.change(n => { n.life.base = Number(el.value); });
		else if ('speed' in d) ctx.change(n => { n.life.speed = Number(el.value); });
		else if (d.hush !== undefined) ctx.change(n => Som.toggle(n.life, sounds, Number(d.hush), el.checked));
		else if (el.type === 'checkbox') { const k = ['turn', 'mute', 'look', 'shuffle'].find(x => x in d); if (k) ctx.change(n => { n.life[k] = el.checked; }); }
		else if ('lo' in d || 'hi' in d || d.plo !== undefined || d.phi !== undefined) { pointsFor = ''; ctx.change(n => sorted(n.life)); }
		else paint();
	});
	const see = key => { const g = life() && gesture(life(), key); if (g) ctx.show(g); };
	/** "m2" -> lista e posição; "p" são os pontos da rota. */
	const spot = (l, key) => [key[0] === 'p' ? l.points : l[LISTS[key[0]]], Number(key.slice(1))];
	box.addEventListener('click', e => {
		const d = e.target.closest('button')?.dataset;
		if (!d) return;
		if (d.see) see(d.see);
		else if (d.hear) Som.hear(sounds[d.hear]).then(ok => { if (!ok) ctx.toast('O arquivo deste som não existe no jogo.', 'warn'); });
		else if (d.up || d.down) ctx.change(n => { const [arr, i] = spot(n.life, d.up || d.down), to = d.up ? i - 1 : i + 1; if (arr[to]) [arr[i], arr[to]] = [arr[to], arr[i]]; });
		else if (d.more) { ctx.change(n => { n.life[LISTS[d.more]].push(blankGesture()); }); const el = q(`[data-list="${d.more}"]`); el.scrollTop = el.scrollHeight; }
		else if (d.drop) ctx.change(n => { const [arr, i] = spot(n.life, d.drop); arr.splice(i, 1); });
		else if (d.pdrop) ctx.change(n => { n.life.points.splice(d.pdrop, 1); });
		else if (d.walk !== undefined) { ctx.stopPick(); ctx.change(n => { if (n.life.walk !== d.walk) { n.life.walk = d.walk; n.life.points = []; } }); }
		else if (d.loop) ctx.change(n => { n.life.circle = d.loop === '1'; });
		else if ('mark' in d) mark();
		else if ('wipe' in d) { ctx.stopPick(); ctx.change(n => { n.life.points = []; }); }
	});
	return { paint, ground, poses: () => poses, stop: Som.stop };
}
