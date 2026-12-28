/**
 * NpcTeste — testar a conversa com um jogador fingido (épico 94): nada é dado nem cobrado.
 *   open(ctx)      // ctx: { npc(), dialog(html, cls), close(), windows() }; CSS
 * O que a conversa cita vira campo: nível, zeny, itens, marcas e missões. O que não dá para simular (classe, dia, código…) vira uma caixinha "considerar que…".
 */
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import { nameOf } from 'UI/Components/ItemEditor/ItemPicker.js';
import { ACT, COND, Known, sentence } from './NpcPecas.js';
import { show } from './NpcArte.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LIMIT = ['', 'uma vez por personagem', 'uma vez por dia', 'uma vez por conta', 'uma vez por dia, por conta'];
const STATES = [[0, 'Pode pegar'], [1, 'Em andamento'], [2, 'Pronta para entregar'], [3, 'Já feita']];
export const CSS = `
.nx{flex:1;min-height:0;display:grid;grid-template-columns:270px minmax(0,1fr);gap:14px}.nx-f{overflow:hidden auto;display:flex;flex-direction:column;gap:6px;padding-right:6px}
.nx-f label.f{display:grid;grid-template-columns:minmax(0,1fr) 118px;gap:8px;align-items:center;min-height:30px}.nx-f label.f>span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.nx-f .ui-input,.nx-f .ui-select,.nx-f select{width:100%;box-sizing:border-box}
.nx-s{display:flex;flex-direction:column;gap:8px;min-height:0}.nx-d{flex:1;min-height:0;position:relative;overflow:hidden;border:1px solid var(--ui-line-2);border-radius:var(--ui-r-md);background:var(--ui-well)}
.nx-d img{position:absolute;bottom:0;max-height:100%;max-width:45%;opacity:.9}.nx-d img[data-side="0"]{left:0}.nx-d img[data-side="1"]{left:50%;transform:translateX(-50%)}.nx-d img[data-side="2"]{right:0}.nx-d img:not([src]){display:none}
.nx-b{position:absolute;inset:12px;margin:auto;width:min(420px,calc(100% - 24px));overflow:auto;background:var(--ui-bg);border:1px solid var(--ui-line-2);border-radius:var(--ui-r-md);padding:12px 14px;box-sizing:border-box}
.nx-b p{margin:0 0 10px;white-space:pre-wrap;overflow-wrap:anywhere}.nx-b .ui-btn{display:flex;width:100%;margin-top:5px;justify-content:flex-start;text-align:left}.nx-b .no{margin-top:5px;padding:5px 10px;color:var(--ui-tx-3);border:1px dashed var(--ui-line-2);border-radius:var(--ui-r-sm)}
.nx-l{height:116px;flex:none;overflow:auto;padding:6px 10px;border:1px solid var(--ui-line);border-radius:var(--ui-r-md);background:var(--ui-well)}
`;
const said = t => t.replaceAll('{nome}', 'Fulano').replaceAll('{classe}', 'Knight').replaceAll('{nivel}', '99').replaceAll('{zeny}', '1.000.000').replace(/\{=[^}]*\}/g, '…');
const should = t => t.replace(/^é /, 'seja ').replace(/^já é /, 'já seja ').replace(/^tem /, 'tenha ').replace(/^não tem /, 'não tenha ').replace(/^veste /, 'vista ').replace(/^sabe /, 'saiba ').replace(/^está /, 'esteja ');

export function open(ctx) {
	const n = ctx.npc(), by = new Map(n.pages.map(p => [p.u, p])), conds = [...n.see, ...n.pages.flatMap(p => [...p.detours, ...p.opts].flatMap(o => o.conds))], acts = n.pages.flatMap(p => p.acts), all = [...conds, ...acts];
	const ids = (keys, i = 0) => [...new Set(all.filter(x => keys.includes(x.k)).map(x => Number(x.v[i])))].filter(Boolean);
	const items = [...new Set([...ids(['item', 'cobra', 'da', 'troca']), ...ids(['troca'], 2)])], marks = ids(['marca', 'semmarca', 'conta', 'tira', 'soma', 'pede', 'ondas']), quests = ids(['missao', 'entrega']);
	const loose = [...new Map(conds.filter(c => !COND[c.k]?.ok).map(c => [sentence(COND, c), c])).keys()];
	const fresh = () => ({ lv: 99, job: 50, zeny: 1000000, items: new Map(), marks: new Map(), quests: new Map(), yes: new Set(), used: new Set() });
	let me = fresh(), page = null, log = [], stop = '', hidden = [];
	const why = list => list.filter(c => (COND[c.k]?.ok ? !COND[c.k].ok(c.v, me) : !me.yes.has(sentence(COND, c))));
	const dlg = ctx.dialog(`<h3>Testar: ${esc(n.name || 'NPC')}</h3><div class="nx"><div class="nx-f"></div><div class="nx-s"><div class="nx-d"><img alt=""><div class="nx-b"></div></div><div class="nx-l"></div></div></div><div class="acts"><button class="ui-btn ghost" data-t="reset">Recomeçar do zero</button><span class="grow"></span><button class="ui-btn" data-t="close">Fechar</button></div>`, 'wide');
	const q = s => dlg.querySelector(s), body = q('.nx-b'), img = q('img');
	const field = (label, key, value) => `<label class="f"><span title="${esc(label)}">${esc(label)}</span><input class="ui-input" data-f="${key}" value="${value}"></label>`;
	function form() {
		q('.nx-f').innerHTML = `<b>Fingir que o jogador tem</b>${field('Nível de base', 'lv', me.lv)}${field('Nível de classe', 'job', me.job)}${field('Zeny', 'zeny', me.zeny)}${items.map(id => field(nameOf(id), `i.${id}`, me.items.get(id) || 0)).join('')}
			${marks.length ? `<b>Marcas (vezes)</b>${marks.map(id => field(Known.marks.get(id)?.name || 'marca apagada', `m.${id}`, me.marks.get(id) || 0)).join('')}` : ''}
			${quests.length ? `<b>Missões</b>${quests.map(id => `<label class="f"><span>${esc(Known.missions.get(id)?.name || 'missão apagada')}</span><span class="ui-select"><select data-f="q.${id}">${STATES.map(([v, t]) => `<option value="${v}"${(me.quests.get(id) || 0) === v ? ' selected' : ''}>${t}</option>`).join('')}</select></span></label>`).join('')}` : ''}
			${loose.length ? `<b>Considerar que ele</b>${loose.map((t, i) => `<label class="ui-check"><input type="checkbox" data-y="${i}"${me.yes.has(t) ? ' checked' : ''}><i></i><span>${esc(t)}</span></label>`).join('')}` : ''}`;
		for (const el of q('.nx-f').querySelectorAll('input[data-f]')) UiTheme.numMask(el, { min: 0, max: 2000000000 });
	}
	function enter(p, hops = 0) {
		for (const a of p.acts) if (a.k === 'prepara') log.push(`Aqui ele ${sentence(ACT, a)}.`);
		const turn = hops < 20 ? p.detours.find(d => !why(d.conds).length && by.has(d.page)) : null;
		if (turn) { log.push(`Desvio: ele ${turn.conds.map(c => sentence(COND, c)).join(' e ')}.`); enter(by.get(turn.page), hops + 1); return; }
		page = p;
		const lack = p.acts.map(a => ACT[a.k]?.need?.(a.v, me)).filter(Boolean);
		stop = p.limit && me.used.has(p.u) ? `Ele recusa: isto é ${LIMIT[p.limit]}.` : lack.length ? `Ele recusa: falta ${lack.join(' e ')}.` : '';
		if (stop) log.push(stop);
		else {
			for (const a of p.acts) if (a.k !== 'prepara') { ACT[a.k]?.run?.(a.v, me); log.push(`Aqui ele ${sentence(ACT, a)}.`); }
			if (p.limit) me.used.add(p.u);
		}
		hidden = p.opts.map(o => why(o.conds));
		draw();
	}
	function draw() {
		const p = page, art = p.art || n.art, end = stop || !p.opts.length, next = !stop && p.go.t === 'p' ? by.get(p.go.page) : null, silent = !p.talk.trim();
		img.dataset.side = art?.side ?? 2;
		show(img, silent ? '' : art?.file);
		body.innerHTML = `<p><b>${esc(n.name || 'NPC')}</b></p><p>${esc(stop || said(p.talk) || '(ele não fala nada, só faz)')}</p>${end ? '' : p.opts.map((o, i) => (hidden[i].length ? `<div class="no">${esc(o.text)}: escondida, porque pede que ele ${esc(hidden[i].map(c => should(sentence(COND, c))).join(' e '))}.</div>` : `<button class="ui-btn" data-say="${i}">${esc(o.text || '…')}</button>`)).join('')}
			${!end && hidden.every(h => h.length) ? '<button class="ui-btn" data-t="again">Até mais</button>' : ''}${end ? (next ? '<button class="ui-btn" data-t="next">Continuar</button>' : '<button class="ui-btn" data-t="again">Fim. Falar de novo</button>') : ''}`;
		q('.nx-l').innerHTML = log.map(l => `<div>${esc(l)}</div>`).join('') || '<span class="hint">O que ele faria aparece aqui. Nada é dado nem cobrado.</span>';
		q('.nx-l').scrollTop = q('.nx-l').scrollHeight;
		form();
	}
	function start() {
		const out = why(n.see);
		if (out.length) log.push(`Este jogador nem vê o NPC: ele pede que ${out.map(c => should(sentence(COND, c))).join(' e ')}.`);
		enter(n.pages[0]);
	}
	dlg.addEventListener('change', e => {
		const d = e.target.dataset;
		if (d.y !== undefined) { if (e.target.checked) me.yes.add(loose[d.y]); else me.yes.delete(loose[d.y]); }
		else if (d.f) { const v = Number(String(e.target.value).replace(/\D/g, '')) || 0, [k, id] = d.f.split('.'); if (k === 'i') me.items.set(Number(id), v); else if (k === 'm') me.marks.set(Number(id), v); else if (k === 'q') me.quests.set(Number(id), v); else me[k] = v; }
		else return;
		me.used.clear();
		log = [];
		start();
	});
	dlg.addEventListener('click', e => {
		const d = e.target.closest('button')?.dataset;
		if (!d) return;
		if (d.say !== undefined) {
			const o = page.opts[d.say];
			log.push(`Jogador: ${o.text}`);
			if (o.go.t === 'p' && by.has(o.go.page)) enter(by.get(o.go.page));
			else { log.push(o.go.t === 'w' ? `Abre ${ctx.windows().find(w => w.id === o.go.window)?.label || 'a janela'}.` : o.go.t === 'm' ? `Vai para ${o.go.map} ${o.go.x}, ${o.go.y}.` : 'Fim da conversa.'); start(); }
		} else if (d.t === 'next') enter(by.get(page.go.page));
		else if (d.t === 'again') start();
		else if (d.t === 'reset') { me = fresh(); log = []; start(); }
		else if (d.t === 'close') ctx.close();
	});
	start();
}
