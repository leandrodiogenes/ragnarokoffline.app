/**
 * NpcCampos — os campos de uma peça da conversa (épico 94), iguais em toda parte: ação de uma fala, condição de uma opção, quem vê o NPC, ícone.
 *   const c = create(ctx);  c.html(T, peça, chave)       // o HTML dos campos; a chave diz onde a peça mora no NPC:
 *     a.<fala>.<i> ação | c.<fala>.<opção>.<i> condição da opção | d.<fala>.<desvio>.<i> do desvio | v.<i> quem vê | h.<i> do ícone
 *   c.bind(elemento, back?)                              // liga os cliques e a digitação; `back` reabre o diálogo depois de escolher um item, monstro...
 *   c.dress(elemento)                                    // depois de pôr o HTML: ícones de item, máscara de número e campo de código
 *   listOf(npc, chave) -> a lista da peça;  tableOf(chave) -> COND ou ACT
 *   ctx: { npc(), change(fn, typing), busy(), here(), windows(), jobs, dialog, close, pickItem, pickMob, pickSkill, newMark(done, back), newMission(done, back) }
 */
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import CodeArea from 'UI/Components/UiTheme/CodeArea.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import MobPicker from 'UI/Components/ItemEditor/MobPicker.js';
import { nameOf } from 'UI/Components/ItemEditor/ItemPicker.js';
import { mapDisplay } from 'UI/Components/Tooltips/MobTooltip.js';
import { COMMANDS } from './NpcModelos.js';
import { ACT, BUFFS, COND, Known, jobName, make, skillName, slots } from './NpcPecas.js';

const BIG = 2000000000;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const opts = (list, cur) => list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(t)}</option>`).join('');
const DAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'], LONG = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export const tableOf = key => (key[0] === 'a' ? ACT : COND);
export function listOf(n, key) {
	const [k, u, i] = key.split('.');
	if (k === 'v') return n.see;
	if (k === 'h') return n.icon.conds;
	const p = n.pages.find(x => x.u === Number(u));
	return k === 'a' ? p.acts : k === 'd' ? p.detours[i].conds : p.opts[i].conds;
}
const index = key => Number(key.split('.').at(-1));
export const CSS = `
.nf{display:flex;flex-wrap:wrap;gap:6px;align-items:center;min-width:0}.nf .ui-input.n{width:74px;text-align:right}.nf .ui-input.z{width:118px;text-align:right}.nf .ui-input.w{width:190px}.nf .ui-select{max-width:100%}.nf .ui-select select{max-width:210px}
.nf .it{display:flex;gap:6px;align-items:center;max-width:230px}.nf .it .ui-btn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block;max-width:190px}.nf .lb{color:var(--ui-tx-3)}.nf .br{flex-basis:100%;height:0}
.nf .code{flex-basis:100%;height:150px;display:flex}.nf .code>*{flex:1;min-width:0;min-height:0}.nf .dy{display:flex;gap:3px}.nf .dy .ui-chip{width:30px;justify-content:center;padding:0}
`;
export function create(ctx) {
	const find = (n, key) => listOf(n, key)[index(key)];
	function field({ f, at }, p, key) {
		const v = p.v[at], id = `${key}|${at}`, lb = f[2] && f[0] !== 'code' ? `<span class="lb">${esc(f[2])}</span>` : '', sel = list => `${lb}<span class="ui-select"><select data-pf="${id}">${opts(list, v)}</select></span>`;
		switch (f[0]) {
			case 'n': return `${lb}<input class="ui-input n" data-pf="${id}" data-num="${f[3]}.${f[4]}" value="${esc(v)}">`;
			case 'z': return `<input class="ui-input z" data-pf="${id}" data-num="0.${BIG}" value="${esc(v)}">${f[2] ? lb : p.k === 'exp' ? '' : '<span class="lb">zeny</span>'}`;
			case 'item': return `${lb}<span class="it">${v > 0 ? `<span data-slot="${v}"></span>` : ''}<button class="ui-btn sm" data-pick="item|${id}" title="${esc(v > 0 ? nameOf(v) : '')}">${v > 0 ? esc(nameOf(v)) : 'Escolher item…'}</button></span>`;
			case 'mob': return `${lb}<button class="ui-btn sm" data-pick="mob|${id}">${esc(v > 0 ? MobPicker.nameOf(Number(v)) : 'Escolher monstro…')}</button>`;
			case 'skill': return `${lb}<button class="ui-btn sm" data-pick="skill|${id}">${esc(v > 0 ? skillName(Number(v)) : 'Escolher skill…')}</button>`;
			case 'mark': return sel([[0, f[3] === 'none' ? 'nenhuma marca' : 'Escolha a marca'], ...[...Known.marks.values()].map(m => [m.id, m.name]), ['new', '+ Nova marca…']]);
			case 'mission': return sel([[0, 'Escolha a missão'], ...[...Known.missions.values()].map(m => [m.id, m.name]), ['new', '+ Nova missão…']]);
			case 'job': return `${lb}<span class="ui-select"><select data-pf="${id}">${ctx.jobs.map(([t, ids]) => `<optgroup label="${t}">${opts(ids.map(j => [j, jobName(j)]), v)}</optgroup>`).join('')}</select></span>`;
			case 'win': return sel([['', 'Qual janela?'], ...ctx.windows().map(w => [w.id, w.label])]);
			case 'buff': return sel(BUFFS.map(([k, t]) => [k, t]));
			case 'pick': return sel(f[3]);
			case 'text': return `${lb}<input class="ui-input w" data-pf="${id}" maxlength="${f[3]}" value="${esc(v)}">`;
			case 'days': return `<span class="dy">${DAYS.map((d, i) => `<button class="ui-chip${v[i] === '1' ? ' on' : ''}" data-day="${id}|${i}" title="${LONG[i]}">${d}</button>`).join('')}</span>`;
			case 'place': return `<button class="ui-btn sm" data-pick="place|${id}">${v === '-' ? 'Onde ele estiver' : v ? `${esc(mapDisplay(v) || v)} ${esc(p.v[at + 1])}, ${esc(p.v[at + 2])}` : 'Escolher o lugar…'}</button>`;
			case 'code': return `<span class="code" data-code="${id}" data-ph="${f[2] === 'cond' ? 'BaseLevel >= 50' : 'getitem 501,1;'}"></span>`;
			default: return '';
		}
	}
	function html(T, p, key) {
		const rows = T[p.k]?.rows, all = slots(T, p), head = all.filter(s => s.row === undefined);
		let out = head.map(s => field(s, p, key)).join('');
		if (rows) {
			const unit = rows.unit.length, count = (p.v.length - rows.head) / unit;
			for (let r = 0; r < count; r++) out += `<span class="br"></span>${all.filter(s => s.row === r).map(s => field(s, p, key)).join('')}<button class="ui-iconbtn" data-rowcut="${key}|${r}" title="Tirar"${count < 2 ? ' disabled' : ''}>×</button>`;
			out += `<span class="br"></span><button class="ui-btn sm" data-rowadd="${key}"${count >= rows.max ? ' disabled' : ''}>${rows.add}</button>`;
		}
		return `<span class="nf">${out}</span>`;
	}
	function dress(el) {
		for (const s of el.querySelectorAll('[data-slot]')) s.replaceWith(ItemSlot.create({ ITID: Number(s.dataset.slot), IsIdentified: 1 }));
		for (const i of el.querySelectorAll('input[data-num]')) { const [min, max] = i.dataset.num.split('.').map(Number); UiTheme.numMask(i, { min, max }); }
		for (const box of el.querySelectorAll('[data-code]')) {
			const [key, at] = box.dataset.code.split('|'), p = find(ctx.npc(), key);
			const area = CodeArea.attach(box, { value: p.v[at], lang: 'rathena', placeholder: box.dataset.ph, completions: () => COMMANDS, onChange: text => ctx.change(n => { find(n, key).v[at] = text.replace(/\t/g, '  '); }, box) });
			area.setDisabled(ctx.busy());
		}
	}
	const put = (key, at, value, typing = null) => ctx.change(n => { find(n, key).v[at] = String(value); }, typing);
	function placeDialog(key, at, back) {
		const free = tableOf(key)[find(ctx.npc(), key).k].f[0][1] === '-', now = () => find(ctx.npc(), key).v;
		const dlg = ctx.dialog(`<h3>Que lugar?</h3><div class="nd">${free ? '<div class="nd-ln"><button class="ui-btn sm" data-free>Onde o jogador estiver</button><span class="hint grow">Vale o lugar em que ele fala com o NPC.</span></div>' : ''}<div class="nd-ln"><span class="k">Mapa</span><input class="ui-input grow" data-pm="0" maxlength="11" placeholder="Ex.: prontera"><button class="ui-btn sm" data-me>Onde estou agora</button></div><div class="nd-ln"><span class="k">Posição</span><input class="ui-input n s" data-pm="1" inputmode="numeric" maxlength="3" placeholder="X"><input class="ui-input n s" data-pm="2" inputmode="numeric" maxlength="3" placeholder="Y"></div></div><div class="acts"><span class="grow"></span><button class="ui-btn pri" data-x>Pronto</button></div>`);
		const fill = () => { for (const i of dlg.querySelectorAll('[data-pm]')) { const v = now()[at + Number(i.dataset.pm)]; i.value = v === '-' || v === '0' ? '' : v; } };
		dlg.addEventListener('input', e => { const k = e.target.dataset.pm; if (k) put(key, at + Number(k), k === '0' ? e.target.value.trim().replace(/[^\w-]/g, '') : String(Number(e.target.value.replace(/\D/g, '')) || 0)); });
		dlg.addEventListener('click', e => {
			const d = e.target.closest('button')?.dataset, h = ctx.here(), set = (a, b, c) => ctx.change(n => { find(n, key).v.splice(at, 3, a, String(b), String(c)); });
			if (!d) return;
			if ('me' in d && h) { set(h.map, h.x, h.y); fill(); } else if ('free' in d) { set('-', 0, 0); ctx.close(); back?.(); } else if ('x' in d) { ctx.close(); back?.(); }
		});
		fill();
	}
	function bind(root, back = null) {
		root.addEventListener('input', e => {
			const el = e.target, id = el.dataset?.pf;
			if (!id || el.tagName !== 'INPUT') return;
			const [key, at] = id.split('|');
			put(key, at, 'num' in el.dataset ? Math.min(BIG, Number(el.value.replace(/\D/g, '')) || 0) : el.value, el);
		});
		root.addEventListener('change', e => {
			const el = e.target, id = el.dataset?.pf;
			if (!id || el.tagName !== 'SELECT') return;
			const [key, at] = id.split('|'), type = slots(tableOf(key), find(ctx.npc(), key)).find(s => s.at === Number(at)).f[0];
			if (el.value === 'new') { el.value = find(ctx.npc(), key).v[at]; (type === 'mark' ? ctx.newMark : ctx.newMission)(made => put(key, at, made), back); return; }
			put(key, at, el.value);
			if (type === 'buff') { const top = BUFFS.find(b => b[0] === el.value)[2]; if (Number(find(ctx.npc(), key).v[1]) > top || top === 1) put(key, 1, top); }
			back?.();
		});
		root.addEventListener('click', e => {
			const d = e.target.closest('button')?.dataset;
			if (!d) return;
			if (d.day) { const [key, at, i] = d.day.split('|'); ctx.change(n => { const p = find(n, key), s = [...p.v[at]]; s[i] = s[i] === '1' ? '0' : '1'; p.v[at] = s.join(''); }); back?.(); }
			else if (d.rowadd) { const T = tableOf(d.rowadd); ctx.change(n => { const p = find(n, d.rowadd); p.v.push(...make(T, p.k).v.slice(T[p.k].rows.head)); }); back?.(); }
			else if (d.rowcut) { const [key, r] = d.rowcut.split('|'), rows = tableOf(key)[find(ctx.npc(), key).k].rows; ctx.change(n => { find(n, key).v.splice(rows.head + r * rows.unit.length, rows.unit.length); }); back?.(); }
			else if (d.pick) {
				const [what, key, at] = d.pick.split('|'), spot = slots(tableOf(key), find(ctx.npc(), key)).find(s => s.at === Number(at)), done = v => put(key, at, v);
				if (what === 'item') ctx.pickItem({ title: 'Que item?', stack: spot.f[3] === 'stack', done, back: () => back?.() });
				else if (what === 'mob') ctx.pickMob({ done, back: () => back?.() });
				else if (what === 'skill') ctx.pickSkill({ done, back: () => back?.() });
				else placeDialog(key, Number(at), back);
			}
		});
	}
	return { html, dress, bind };
}
