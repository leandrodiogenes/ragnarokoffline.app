/**
 * NpcMapa — o desenho da conversa (épico 94): um balão por fala, com as ações e as opções, e uma linha de cada opção até a fala aonde ela leva.
 *   const map = create({ box, pick(u) });  map.paint(npc, u escolhida)      // `box` é o elemento que rola; clique num balão chama pick
 *   O quadro se arrasta com o botão esquerdo (DragPan).
 *   map.reveal(u)                                                           // rola só o mapa até o balão
 * A altura de cada balão é uma conta (linhas de 24 px), então nada precisa ser medido. Opção que volta a uma fala já desenhada mostra "↩ volta".
 */
import DragPan from 'UI/Components/UiTheme/DragPan.js';
import { ACT, COND, sentence } from './NpcPecas.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const W = 228, GX = 64, GY = 18, HEAD = 46, LINE = 24, PAD = 14;
export const words = (p, n = 58) => { const t = p.talk.replace(/\s+/g, ' ').trim() || (p.acts.some(a => a.k !== 'prepara') ? (p.detours.length ? '(não fala: confere e faz)' : '(não fala: só faz)') : p.detours.length ? '(não fala: só confere)' : p.acts.length ? '(não fala: só faz)' : 'Sem texto'); return t.length > n ? `${t.slice(0, n)}…` : t; };
export const CSS = `
.nk{flex:1;min-height:0;overflow:auto;position:relative;border:1px solid var(--ui-line);border-radius:var(--ui-r-md);background:var(--ui-well)}.nk .in{position:relative}
.nk svg{position:absolute;left:0;top:0;pointer-events:none;fill:none;stroke:var(--ui-line-2);stroke-width:2}.nk svg .hot{stroke:var(--ui-ac)}
.nk-n{position:absolute;width:${W}px;box-sizing:border-box;border:1px solid var(--ui-line-2);border-radius:var(--ui-r-md);background:var(--ui-card);cursor:pointer;overflow:hidden}.nk,.nk.panning,.nk.panning *{cursor:pointer}.nk.panning{user-select:none}
.nk-n:hover{border-color:var(--ui-ac-line)}.nk-n.on{border-color:var(--ui-ac);box-shadow:0 0 0 1px var(--ui-ac)}
.nk-n .t{height:44px;box-sizing:border-box;padding:4px 9px;line-height:17px;overflow:hidden;border-bottom:1px solid var(--ui-line)}
.nk-n .a,.nk-n .o{height:24px;box-sizing:border-box;padding:0 9px;display:flex;gap:6px;align-items:center}.nk-n .a{color:var(--ui-ac)}.nk-n .o{border-top:1px solid var(--ui-line);background:var(--ui-bg)}
.nk-n .o em{font-style:normal;color:var(--ui-tx-3);flex:none}.nk-n span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}.nk-n .o span{flex:1}
`;
export function create({ box, pick }) {
	let at = new Map();
	const goes = p => [...p.detours.map(d => ({ t: 'p', page: d.page })), ...(p.opts.length ? p.opts.map(o => o.go) : [p.go])], rows = p => p.detours.length + p.acts.length + (p.opts.length || (p.go.t ? 1 : 0));
	function layout(n) {
		const by = new Map(n.pages.map(p => [p.u, p])), pos = new Map(), high = p => HEAD + rows(p) * LINE;
		const put = (p, depth, y) => {
			pos.set(p.u, { x: PAD + depth * (W + GX), y, h: high(p) });
			let next = y;
			for (const g of goes(p)) { const q = g.t === 'p' ? by.get(g.page) : null; if (q && !pos.has(q.u)) next = put(q, depth + 1, next); }
			return Math.max(y + high(p) + GY, next);
		};
		if (n.pages[0]) put(n.pages[0], 0, PAD);
		return pos;
	}
	const out = (g, from) => { const to = g.t === 'p' ? at.get(g.page) : null; return g.t === 'w' ? 'janela' : g.t === 'm' ? g.map || 'mapa' : !to ? 'fim' : to.x <= from.x ? '↩ volta' : ''; };
	const row = a => `<div class="a"><i>▸</i><span title="${esc(sentence(ACT, a))}">${esc(sentence(ACT, a))}</span></div>`;
	function paint(n, now) {
		at = layout(n);
		let w = 0, h = 0, lines = '', nodes = '';
		for (const p of n.pages) {
			const me = at.get(p.u);
			if (!me) continue;
			w = Math.max(w, me.x + W + PAD);
			h = Math.max(h, me.y + me.h + PAD);
			const opts = p.opts.length ? p.opts : p.go.t ? [{ text: p.go.t === 'p' ? 'Continuar' : 'Ao fechar', conds: [], go: p.go }] : [];
			nodes += `<div class="nk-n${p.u === now ? ' on' : ''}" data-node="${p.u}" style="left:${me.x}px;top:${me.y}px"><div class="t">${esc(words(p))}</div>${p.acts.filter(a => a.k === 'prepara').map(row).join('')}${p.detours.map(d => `<div class="o" title="${esc(`Se ele ${d.conds.map(c => sentence(COND, c)).join(' e ')}, vai direto para outra fala`)}"><span>↷ se ${esc(d.conds.map(c => sentence(COND, c)).join(' e ') || '…')}</span><em>${at.get(d.page)?.x <= me.x ? '↩' : ''}</em></div>`).join('')}${p.acts.filter(a => a.k !== 'prepara').map(row).join('')}${opts.map(o => `<div class="o" title="${esc(o.conds.map(c => sentence(COND, c)).join(' e ') || 'Todos veem')}"><span>${esc(o.text || 'Sem texto')}</span>${o.conds.length ? `<em>🔒 ${o.conds.length}</em>` : ''}<em>${esc(out(o.go, me))}</em></div>`).join('')}</div>`;
			[...p.detours.map((d, i) => [{ t: 'p', page: d.page }, p.acts.filter(a => a.k === 'prepara').length + i]), ...opts.map((o, i) => [o.go, p.detours.length + p.acts.length + i])].forEach(([go, line]) => {
				const to = go.t === 'p' ? at.get(go.page) : null;
				if (!to || to.x <= me.x) return;
				const x1 = me.x + W, y1 = me.y + HEAD + line * LINE + LINE / 2, y2 = to.y + 22, m = (x1 + to.x) / 2;
				lines += `<path class="${p.u === now || go.page === now ? 'hot' : ''}" d="M${x1} ${y1} C${m} ${y1} ${m} ${y2} ${to.x} ${y2}"/>`;
			});
		}
		const top = box.scrollTop, left = box.scrollLeft;
		box.innerHTML = `<div class="in" style="width:${w}px;height:${h}px"><svg width="${w}" height="${h}">${lines}</svg>${nodes}</div>`;
		box.scrollTop = top;
		box.scrollLeft = left;
	}
	function reveal(u) {
		const p = at.get(u);
		if (!p) return;
		if (p.x < box.scrollLeft || p.x + W > box.scrollLeft + box.clientWidth) box.scrollLeft = Math.max(0, p.x - 30);
		if (p.y < box.scrollTop || p.y + p.h > box.scrollTop + box.clientHeight) box.scrollTop = Math.max(0, p.y - 30);
	}
	DragPan.attach(box);
	box.addEventListener('click', e => { const el = e.target.closest('[data-node]'); if (el) pick(Number(el.dataset.node)); });
	return { paint, reveal, clear: () => { box.innerHTML = ''; box.scrollTop = box.scrollLeft = 0; } };
}
