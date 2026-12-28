/**
 * NpcVisto — quem vê o NPC, o ícone na cabeça e a conversa que começa sozinha (épico 94). Três cartões no alto da aba Vida.
 *   const v = create({ box, npc(), change(fn, typing), busy(), ...o que o NpcConversa pede, campos });  v.paint(typing)   // dentro do HTML daqui
 */
import { bindChips, condChips } from './NpcConversa.js';
import { words } from './NpcMapa.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ICONS = [[-1, 'Nenhum'], [0, 'Exclamação: tem missão'], [1, 'Interrogação: missão em andamento'], [2, 'Trabalho'], [3, 'Trabalho, em andamento'], [4, 'Evento'], [5, 'Evento, em andamento'], [6, 'Aviso']];
export const HTML = `
<div class="ui-card"><h3 class="ui-sec">Quem vê este NPC</h3><div class="ui-card-body"><div class="nc-c" data-v="see"></div><span class="hint">Quem não cumpre não vê nem clica nele. Dia e hora também servem: ele aparece só naquele horário.</span></div></div>
<div class="ui-card"><h3 class="ui-sec">Ícone em cima da cabeça</h3><div class="ui-card-body"><div class="ln"><span>Mostra</span><div><span class="ui-select"><select data-v="icon">${ICONS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></span></div></div><div class="nc-c" data-v="iconif"></div></div></div>
<div class="ui-card"><h3 class="ui-sec">Começa a conversa sozinho</h3><div class="ui-card-body"><div class="ln"><span>Ao chegar</span><div><label class="ui-switch"><input type="checkbox" data-v="on"><i></i></label><span>a até</span><input class="ui-input n" data-v="range" inputmode="numeric" maxlength="2"><span>células</span><span class="hint ne-sum" data-v="why"></span></div></div>
	<div class="ln"><span>Na fala</span><div><span class="ui-select"><select data-v="page"></select></span><span>de novo só depois de</span><input class="ui-input n" data-v="again" inputmode="numeric" maxlength="5"><span>s</span></div></div></div></div>`;
export function create(ctx) {
	const q = k => ctx.box.querySelector(`[data-v=${k}]`), num = (el, max) => Math.min(max, Number(el.value.replace(/\D/g, '')) || 0);
	function paint(typing = null) {
		const n = ctx.npc(), off = !n || ctx.busy(), talk = n?.kind === 'conversa', t = n?.touch;
		q('see').innerHTML = condChips(n?.see || [], 'v', '(todos veem)');
		q('icon').value = String(n?.icon ? n.icon.n : -1);
		q('iconif').innerHTML = condChips(n?.icon?.conds || [], 'h', '(todos)');
		q('on').checked = !!t && talk;
		for (const k of ['range', 'again']) if (q(k) !== typing) q(k).value = t ? t[k] : '';
		q('page').innerHTML = talk ? n.pages.map(p => `<option value="${p.u}"${t?.page === p.u ? ' selected' : ''}>${esc(words(p, 40))}</option>`).join('') : '';
		const why = !n || talk ? '' : 'Só com o tipo Conversa, na aba O que faz.';
		if (q('why').textContent !== why) q('why').textContent = why;
		for (const el of ctx.box.querySelectorAll('button,input,select')) el.disabled = off;
		for (const b of q('iconif').querySelectorAll('button')) b.disabled = off || !n.icon;
		q('on').disabled = off || !talk;
		for (const k of ['range', 'again', 'page']) q(k).disabled = off || !talk || !t;
	}
	bindChips(ctx.box, ctx, ctx.campos);
	ctx.box.addEventListener('change', e => {
		const k = e.target.dataset.v;
		if (k === 'icon') ctx.change(n => { const v = Number(e.target.value); n.icon = v < 0 ? null : { n: v, conds: n.icon?.conds || [] }; });
		else if (k === 'on') ctx.change(n => { n.touch = e.target.checked ? { range: 4, again: 60, page: n.pages[0].u } : null; });
		else if (k === 'page') ctx.change(n => { n.touch.page = Number(e.target.value); });
	});
	ctx.box.addEventListener('input', e => { const k = e.target.dataset.v; if (k === 'range' || k === 'again') ctx.change(n => { n.touch[k] = k === 'range' ? Math.max(1, num(e.target, 14)) : num(e.target, 86400); }, e.target); });
	return { paint };
}
