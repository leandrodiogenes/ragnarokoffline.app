/**
 * NpcVida — a aba Vida do Editor de NPCs (#1213, #1214): animação normal, gestos ao interagir, falas de tempos em tempos e andar.
 *   const v = create(ctx); v.paint(typing);   // dentro de um elemento com o HTML daqui; a CSS da janela soma CSS
 *   v.ground()          // o que marcar no chão: [{ x, y, rx, ry, label }]
 *   v.poses()           // [[número, nome]] do desenho de agora, para a conversa oferecer os mesmos gestos
 *   ctx: { box, npc(), change(fn, typing), busy(), here(), toast(texto, tom), show(gesto), pick({ rx, ry, label, done(x, y) }), stopPick(), picking(), repaint() }
 * Tudo em npc.life (NpcTexto). A lista que cresce ("De tempos em tempos") fica por último, para nada sair do lugar.
 */
import { MOMENTS, POINTS, blankGesture } from './NpcTexto.js';
import { HEAD, posesOf, readInput, row, walks } from './NpcGesto.js';

const FIXED = [['click', 'Ao clicar nele', true], ['bye', 'Fim da conversa', false], ['near', 'Alguém por perto', false]];
const SPEEDS = [[350, 'Bem devagar'], [250, 'Devagar'], [200, 'Normal'], [150, 'Rápido'], [100, 'Correndo']];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const options = list => list.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('');

export const CSS = `
.nv .ui-card{flex:none}.nv-g{display:grid;grid-template-columns:120px minmax(0,1fr) 32px;gap:8px;align-items:center;min-height:36px}.nv-g>div{min-width:0}.nv-g>span:first-child{color:var(--ui-tx-2)}
.nv .n{width:60px;text-align:right}.nv-w .ui-seg button{min-width:86px}.nv-sum{min-height:20px}
`;
export const HTML = `
<div class="ui-card"><h3 class="ui-sec">Jeito dele</h3><div class="ui-card-body">
	<div class="ln"><span>Normalmente</span><div><span class="ui-select"><select data-base></select></span><span class="hint ne-sum">A animação em que ele fica e para a qual sempre volta.</span></div></div>
	<div class="ln"><span>Atenção</span><div><label class="ui-switch"><input type="checkbox" data-turn><i></i>Vira para quem fala com ele e depois volta</label></div></div></div></div>
<div class="ui-card"><h3 class="ui-sec">Gestos</h3><div class="ui-card-body"><div class="nv-g"><span></span>${HEAD}<span></span></div>
	${FIXED.map(([k, t]) => `<div class="nv-g"><span>${t}</span><div data-fix="${k}"></div><button class="ui-iconbtn" data-see="${k}" title="Ver na prévia">▶</button></div>`).join('')}
	<div class="ln"><span>Perto é</span><div><input class="ui-input n" data-range inputmode="numeric" maxlength="2"><span class="hint">células (1 a 14). A mesma pessoa só é saudada de novo 1 minuto depois de sair.</span></div></div></div></div>
<div class="ui-card nv-w"><h3 class="ui-sec">Andar</h3><div class="ui-card-body">
	<div class="ln"><span>Movimento</span><div><span class="ui-seg"><button data-walk="">Parado</button><button data-walk="a">Numa área</button><button data-walk="r">Numa rota</button></span><span class="hint ne-sum" data-why></span></div></div>
	<div class="ln"><span>Onde</span><div><button class="ui-btn sm" data-mark style="min-width:150px"></button><button class="ui-btn sm" data-wipe>Apagar pontos</button><span class="hint ne-sum" data-where></span></div></div>
	<div class="ln"><span>Velocidade</span><div><span class="ui-select"><select data-speed>${options(SPEEDS)}</select></span><span>Para por</span><input class="ui-input n" data-pause inputmode="numeric" maxlength="3"><span>s em cada ponto</span></div></div>
	<div class="ln"><span>No fim da rota</span><div><span class="ui-seg"><button data-loop="1">Volta ao 1º ponto</button><button data-loop="0">Refaz de trás para a frente</button></span></div></div></div></div>
<div class="ui-card"><h3 class="ui-sec">De tempos em tempos</h3><div class="ui-card-body">
	<div class="ln"><span>A cada</span><div><input class="ui-input n" data-every inputmode="numeric" maxlength="4"><span>segundos</span><label class="ui-switch"><input type="checkbox" data-shuffle><i></i>Sorteia a ordem</label><span class="hint ne-sum">Só com gente por perto.</span></div></div>
	<div class="nv-m"></div><div><button class="ui-btn sm" data-more>+ Gesto ou fala</button></div></div></div>`;

export function create(ctx) {
	const { box } = ctx, q = s => box.querySelector(s), all = s => [...box.querySelectorAll(s)];
	let list = [], canWalk = 0, lookFor = null, first = null;   // first: o 1º canto da área já marcado
	const life = () => ctx.npc()?.life;
	const gesture = (l, key) => (key[0] === 'm' ? l.moments[key.slice(1)] : l[key]);
	const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };

	/** O desenho mudou: relê que animações ele tem. */
	function learn(n) {
		const key = `${n.sprite}|${n.look ? 1 : 0}`;
		if (key === lookFor) return;
		lookFor = key;
		Promise.all([posesOf(n), walks(n)]).then(([p, w]) => { if (key !== lookFor) return; list = p; canWalk = w; drawn = ''; ctx.repaint(); });
	}
	let drawn = '';
	function paint(typing = null) {
		const n = ctx.npc(), l = n?.life;
		if (!l) { for (const el of all('button,input,select')) el.disabled = true; return; }
		learn(n);
		const inside = typing && box.contains(typing), key = JSON.stringify([list, l.click, l.bye, l.near, l.moments]);
		if (!inside && key !== drawn) {
			for (const [k, , talk] of FIXED) q(`[data-fix="${k}"]`).innerHTML = row(k, l[k], { talk, poses: list });
			q('.nv-m').innerHTML = l.moments.map((g, i) => `<div class="nv-g" style="grid-template-columns:minmax(0,1fr) 34px 34px">${row(`m${i}`, g, { poses: list })}<button class="ui-iconbtn" data-see="m${i}" title="Ver na prévia">▶</button><button class="ui-iconbtn" data-drop="${i}" title="Tirar">×</button></div>`).join('');
		}
		drawn = inside ? '' : key;
		const base = q('[data-base]'), opts = [[0, 'Parado'], ...list];
		if (l.base && !opts.some(o => o[0] === l.base)) opts.push([l.base, `Animação ${l.base} (não tem neste desenho)`]);
		const optKey = JSON.stringify(opts);
		if (base.dataset.k !== optKey) { base.dataset.k = optKey; base.innerHTML = options(opts); }
		base.value = String(l.base);
		q('[data-turn]').checked = l.turn;
		q('[data-shuffle]').checked = l.shuffle;
		for (const [s, v] of [['range', l.range], ['every', l.every], ['pause', l.pause]]) if (q(`[data-${s}]`) !== typing) q(`[data-${s}]`).value = v;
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
		for (const el of [q('[data-mark]'), q('[data-wipe]'), speed, q('[data-pause]')]) el.disabled = ctx.busy() || !l.walk;
		if (away) q('[data-mark]').disabled = true;
		q('[data-wipe]').disabled ||= !pts.length;
		q('[data-more]').disabled = ctx.busy() || l.moments.length >= MOMENTS;
		for (const el of [base, q('[data-turn]'), q('[data-shuffle]'), q('[data-range]'), q('[data-every]')]) el.disabled = ctx.busy();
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
				ctx.change(n => { n.life.points = [[x, y]]; });
				ctx.pick({ label: 'O canto oposto', done: (x2, y2) => { first = null; ctx.change(n => { n.life.points = [[x, y], [x2, y2]]; if (!inArea(n)) Object.assign(n, { x: Math.round((x + x2) / 2), y: Math.round((y + y2) / 2) }); }); ctx.toast('Área marcada. Salve para ele começar a andar.'); } });
				ctx.repaint();
			} });
		} else {
			const next = () => {
				if (life().points.length >= POINTS) { ctx.toast(`Cabem até ${POINTS} pontos.`, 'warn'); return; }
				ctx.pick({ label: `Ponto ${life().points.length + 1}`, done: (x, y) => { ctx.change(n => { n.life.points.push([x, y]); }); next(); ctx.repaint(); } });
			};
			next();
		}
		ctx.repaint();
	}
	const inArea = n => { const [[a, b], [c, d]] = n.life.points; return n.x >= Math.min(a, c) && n.x <= Math.max(a, c) && n.y >= Math.min(b, d) && n.y <= Math.max(b, d); };
	function ground() {
		const l = life();
		if (!l?.walk) return [];
		if (l.walk === 'a' && l.points.length === 2) { const [[a, b], [c, d]] = l.points; return [{ x: (a + c) / 2, y: (b + d) / 2, rx: Math.abs(a - c) / 2, ry: Math.abs(b - d) / 2 }]; }
		return l.points.map(([x, y], i) => ({ x, y, rx: 0, ry: 0, label: l.walk === 'r' ? String(i + 1) : '' }));
	}

	// ------------------------------------------------------------ mudanças
	const digits = (el, max) => Math.min(max, Number(String(el.value).replace(/\D/g, '')) || 0);
	box.addEventListener('input', e => {
		const el = e.target, d = el.dataset;
		if (d.g?.endsWith('|text')) ctx.change(n => { readInput(el, gesture(n.life, d.g.split('|')[0])); }, el);
		else if ('range' in d) ctx.change(n => { n.life.range = Math.max(1, digits(el, 14)); }, el);
		else if ('every' in d) ctx.change(n => { n.life.every = digits(el, 3600); }, el);
		else if ('pause' in d) ctx.change(n => { n.life.pause = digits(el, 600); }, el);
	});
	box.addEventListener('change', e => {
		const el = e.target, d = el.dataset;
		if (d.g && !d.g.endsWith('|text')) { const key = d.g.split('|')[0]; ctx.change(n => { const g = gesture(n.life, key); readInput(el, g); if (d.g.endsWith('|pose') && key === 'click' && g.pose >= 0 && !g.secs) g.secs = 2; }); if (!d.g.endsWith('|emote')) see(key); }
		else if ('base' in d) ctx.change(n => { n.life.base = Number(el.value); });
		else if ('turn' in d) ctx.change(n => { n.life.turn = el.checked; });
		else if ('shuffle' in d) ctx.change(n => { n.life.shuffle = el.checked; });
		else if ('speed' in d) ctx.change(n => { n.life.speed = Number(el.value); });
		else paint();
	});
	const see = key => { const g = life() && gesture(life(), key); if (g) ctx.show(g); };
	box.addEventListener('click', e => {
		const d = e.target.closest('button')?.dataset;
		if (!d) return;
		if (d.see) see(d.see);
		else if ('more' in d) ctx.change(n => { n.life.moments.push(blankGesture()); });
		else if (d.drop) ctx.change(n => { n.life.moments.splice(d.drop, 1); });
		else if (d.walk !== undefined) { ctx.stopPick(); ctx.change(n => { if (n.life.walk !== d.walk) { n.life.walk = d.walk; n.life.points = []; } }); }
		else if (d.loop) ctx.change(n => { n.life.circle = d.loop === '1'; });
		else if ('mark' in d) mark();
		else if ('wipe' in d) { ctx.stopPick(); ctx.change(n => { n.life.points = []; }); }
	});
	return { paint, ground, poses: () => list };
}
