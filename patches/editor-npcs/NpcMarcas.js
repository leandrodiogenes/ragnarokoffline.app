/**
 * NpcMarcas — o que os NPCs têm em comum (épico 94): marcas (a memória), missões e as ações em código guardadas no catálogo.
 *   const c = create(ctx);   // ctx: { call(linha), dialog, close, toast, fail, pickItem, pickMob, uses(tipo, id) -> [nome de NPC], changed() }
 *   c.open('marcas' | 'missoes' | 'acoes')                 // a janela com as três listas
 *   c.newMark(done, back), c.newMission(done, back)        // criar no meio de outra coisa: done(id)
 *   c.saveOwn({ id?, name?, code }, done)                  // guardar ou mudar uma ação sua: done(id)
 */
import CodeArea from 'UI/Components/UiTheme/CodeArea.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import MobPicker from 'UI/Components/ItemEditor/MobPicker.js';
import { nameOf } from 'UI/Components/ItemEditor/ItemPicker.js';
import { COMMANDS } from './NpcModelos.js';
import { Known, REPEAT, TERMS, missionAsks, writeMission } from './NpcPecas.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const encode = s => encodeURIComponent(s).replace(/[!'()*~]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const select = (attr, list, cur) => `<span class="ui-select"><select ${attr}>${list.map(([v, t]) => `<option value="${v}"${String(v) === String(cur) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></span>`;
const TABS = { marcas: 'Marcas', missoes: 'Missões', acoes: 'Minhas ações' };
const ABOUT = { marcas: 'Uma marca guarda que o jogador já fez algo. Um NPC põe, e qualquer outro pode perguntar.', missoes: 'A missão entra no diário do jogador (Alt+U), e o jogo conta os abates sozinho. Um NPC dá, e qualquer um pode receber.', acoes: 'Código seu, com nome, para usar em qualquer NPC. Mudou aqui, muda em todos.' };

export const CSS = `
.nzl{flex:1;min-height:0;overflow:hidden auto;position:relative;border:1px solid var(--ui-line);border-radius:var(--ui-r-md);background:var(--ui-well)}
.nz-r{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1.5fr) minmax(0,1.1fr) auto;gap:10px;align-items:center;min-height:42px;padding:2px 10px;box-sizing:border-box}.nz-r+.nz-r{border-top:1px solid var(--ui-line)}.nz-r>span,.nz-r>b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.nz-r .bt{display:flex;gap:5px}
.nz-c{flex:1;min-height:220px;display:flex}.nz-c>*{flex:1;min-width:0;min-height:0}.nz-t{height:70px;resize:none;width:100%;box-sizing:border-box;flex:none}
`;
export function create(ctx) {
	const uses = (kind, id) => { const who = [...new Set(ctx.uses(kind, id))]; return who.length ? `Em ${who.join(', ')}` : 'Ainda sem uso'; };
	const LIST = {
		marcas: () => [...Known.marks.values()].map(m => [m.id, m.name, `${m.account ? 'Da conta' : 'Do personagem'}, ${TERMS[m.term]}`, uses('marca', m.id)]),
		missoes: () => [...Known.missions.values()].map(m => [m.id, m.name, `${missionAsks(m)} · ${REPEAT[m.repeat]}`, uses('missao', m.id)]),
		acoes: () => [...Known.own.values()].map(o => [o.id, o.name, o.code.trim().split('\n')[0], uses('meu', o.id)]),
	};
	const send = async (line, set) => { const id = Known[set](await ctx.call(line)); ctx.changed(); return id; };
	function open(tab = 'marcas') {
		const rows = LIST[tab]().map(([id, name, what, where]) => `<div class="nz-r"><b title="${esc(name)}">${esc(name)}</b><span class="hint" title="${esc(what)}">${esc(what)}</span><span class="hint" title="${esc(where)}">${esc(where)}</span><span class="bt"><button class="ui-btn sm" data-edit="${id}">Mudar…</button><button class="ui-btn sm danger" data-cut="${id}">Apagar</button></span></div>`).join('');
		const dlg = ctx.dialog(`<h3>O que os NPCs têm em comum</h3><div class="ui-tabs">${Object.entries(TABS).map(([k, t]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${t}</button>`).join('')}</div><span class="hint">${ABOUT[tab]}</span><div class="nzl">${rows || '<div class="ne-none">Nada aqui ainda.</div>'}</div><div class="acts"><button class="ui-btn" data-new>${{ marcas: 'Nova marca…', missoes: 'Nova missão…', acoes: 'Nova ação…' }[tab]}</button><span class="grow"></span><button class="ui-btn" data-x>Fechar</button></div>`, 'wide');
		const back = () => open(tab), make = { marcas: markForm, missoes: missionForm, acoes: ownForm }[tab], map = { marcas: Known.marks, missoes: Known.missions, acoes: Known.own }[tab];
		dlg.addEventListener('click', async e => {
			const d = e.target.closest('button')?.dataset;
			if (!d) return;
			if ('x' in d) ctx.close();
			else if (d.tab) open(d.tab);
			else if ('new' in d) make(null, back, back);
			else if (d.edit) make(map.get(Number(d.edit)), back, back);
			else if (d.cut) try { await send(`${{ marcas: 'tiramarca', missoes: 'tiramissao', acoes: 'tirapeca' }[tab]} ${d.cut}`, { marcas: 'setMarks', missoes: 'setMissions', acoes: 'setOwn' }[tab]); back(); } catch (error) { ctx.fail(error); }
		});
	}
	/** Um formulário com Salvar que só fecha se o servidor aceitar. */
	function form(title, body, save, done, back, cls = '') {
		const dlg = ctx.dialog(`<h3>${title}</h3>${body}<div class="acts"><button class="ui-btn ghost" data-no>Cancelar</button><span class="grow"></span><button class="ui-btn pri" data-ok>Salvar</button></div>`, cls);
		dlg.addEventListener('click', async e => {
			const b = e.target.closest('button');
			if (!b) return;
			if ('no' in b.dataset) { ctx.close(); back?.(); }
			else if ('ok' in b.dataset) { b.disabled = true; try { const id = await save(dlg); ctx.close(); done?.(id); } catch (error) { ctx.fail(error); b.disabled = false; } }
		});
		return dlg;
	}
	function markForm(m, done, back) {
		const dlg = form(m ? 'Mudar a marca' : 'Nova marca', `<div class="nd"><div class="nd-ln"><span class="k">Nome</span><input class="ui-input grow" data-n maxlength="60" placeholder="Ex.: Já ajudou o ferreiro" value="${esc(m?.name || '')}"></div>
			<div class="nd-ln"><span class="k">Quem guarda</span>${select('data-w', [[0, 'O personagem'], [1, 'A conta: vale para todos os personagens']], m?.account ? 1 : 0)}</div>
			<div class="nd-ln"><span class="k">Dura</span>${select('data-t', TERMS.map((t, i) => [i, t[0].toUpperCase() + t.slice(1)]), m?.term || 0)}</div></div>`,
		dlg_ => send(`marca ${m?.id || 0} ${encode(dlg_.querySelector('[data-n]').value.trim() || ' ')} ${dlg_.querySelector('[data-w]').value} ${dlg_.querySelector('[data-t]').value}`, 'setMarks'), done, back);
		dlg.querySelector('[data-w]').disabled = !!m;
		dlg.querySelector('[data-n]').focus({ preventScroll: true });
	}
	function ownForm(o, done, back) {
		let code = o?.code || '';
		const dlg = form(o?.id ? 'Mudar a ação' : 'Guardar no catálogo', `<div class="nd-ln"><span class="k">Nome</span><input class="ui-input grow" data-n maxlength="60" placeholder="Ex.: Dar o prêmio da sorte" value="${esc(o?.name || '')}"></div><span class="hint">Comandos do rAthena. Salvar confere antes e aponta a linha do erro. Aparece em “Minhas ações”.</span><div class="nz-c"></div>`,
			async dlg_ => { try { return await send(`peca ${o?.id || 0} ${encode(dlg_.querySelector('[data-n]').value.trim() || ' ')} ${encode(code)}`, 'setOwn'); } catch (error) { const line = Number(/^Linha (\d+)/.exec(error.message)?.[1]); if (line) area.markError(line); throw error; } }, done, back, 'wide code');
		const area = CodeArea.attach(dlg.querySelector('.nz-c'), { value: code, lang: 'rathena', placeholder: 'getitem 501,1;', completions: () => COMMANDS, onChange: text => { code = text; area.markError(0); } });
		dlg.querySelector('[data-n]').focus({ preventScroll: true });
	}
	function missionForm(m, done, back) {
		const x = m ? { ...m, kills: m.kills.map(k => [...k]), items: m.items.map(i => [...i]) } : { name: '', about: '', kills: [], items: [], repeat: 0, hours: 0 };
		const show = () => {
			const row = (side, [id, n], i) => `<div class="nd-ln"><span class="k"></span>${side === 'items' ? `<span data-slot="${id}"></span>` : ''}<span class="grow">${esc(side === 'items' ? nameOf(id) : MobPicker.nameOf(id))}</span><input class="ui-input n s" data-q="${side}.${i}" inputmode="numeric" maxlength="5" value="${n}"><button class="ui-iconbtn" data-cut="${side}.${i}" title="Tirar">×</button></div>`;
			const dlg = form(m ? 'Mudar a missão' : 'Nova missão', `<div class="nd"><div class="nd-ln"><span class="k">Nome</span><input class="ui-input grow" data-k="name" maxlength="60" placeholder="Ex.: Limpar a floresta" value="${esc(x.name)}"></div>
				<div class="nd-ln"><span class="k">No diário</span><textarea class="ui-input nz-t" data-k="about" placeholder="O que o jogador lê no diário (Alt+U).">${esc(x.about)}</textarea></div>
				<div class="nd-ln"><span class="k">Matar</span><button class="ui-btn sm" data-add="kills"${x.kills.length > 2 ? ' disabled' : ''}>+ Monstro…</button><span class="hint grow">${x.kills.length ? '' : 'Nenhum. Até 3; o jogo conta sozinho.'}</span></div>${x.kills.map((k, i) => row('kills', k, i)).join('')}
				<div class="nd-ln"><span class="k">Trazer</span><button class="ui-btn sm" data-add="items"${x.items.length > 9 ? ' disabled' : ''}>+ Item…</button><span class="hint grow">${x.items.length ? '' : 'Nenhum. Até 10; são cobrados na entrega.'}</span></div>${x.items.map((k, i) => row('items', k, i)).join('')}
				<div class="nd-ln"><span class="k">Pode fazer</span>${select('data-k="repeat"', REPEAT.map((t, i) => [i, t[0].toUpperCase() + t.slice(1)]), x.repeat)}</div>
				<div class="nd-ln"><span class="k">Prazo</span><input class="ui-input n s" data-k="hours" inputmode="numeric" maxlength="3" value="${x.hours || ''}"><span class="hint grow">horas depois de aceitar. Vazio: sem prazo.</span></div></div>`,
			() => send(`missao ${m?.id || 0} ${writeMission(x)}`, 'setMissions'), done, back, 'wide'), body = dlg.querySelector('.nd');
			for (const s of body.querySelectorAll('[data-slot]')) s.replaceWith(ItemSlot.create({ ITID: Number(s.dataset.slot), IsIdentified: 1 }));
			const n = el => Math.min(30000, Number(el.value.replace(/\D/g, '')) || 0);
			body.addEventListener('input', e => { const d = e.target.dataset; if (d.q) { const [side, i] = d.q.split('.'); x[side][i][1] = n(e.target); } else if (d.k) x[d.k] = d.k === 'name' || d.k === 'about' ? e.target.value : d.k === 'hours' ? Math.min(720, n(e.target)) : Number(e.target.value); });
			body.addEventListener('click', e => {
				const d = e.target.closest('button')?.dataset;
				if (d?.cut) { const [side, i] = d.cut.split('.'); x[side].splice(i, 1); show(); }
				else if (d?.add) { const add = id => { if (!x[d.add].some(k => k[0] === Number(id))) x[d.add].push([Number(id), 10]); }; (d.add === 'items' ? ctx.pickItem : ctx.pickMob)({ title: 'Que item ele traz?', stack: true, done: add, back: show }); }
			});
		};
		show();
	}
	return { open, newMark: (done, back) => markForm(null, id => { done(id); back?.(); }, back), newMission: (done, back) => missionForm(null, id => { done(id); back?.(); }, back), saveOwn: (o, done) => ownForm(o, done) };
}
