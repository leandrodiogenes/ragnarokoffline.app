/**
 * MobSkillPane — aba Habilidades do Editor de monstros (#1050, DEC-44): o que o monstro usa, quando e em quem, em frases.
 *
 * - Uma frase por habilidade; a mesma em vários momentos (batendo, perseguindo...) é uma só. As do jogo que você tirou ficam no fim, apagadas.
 * - O editor à direita muda a escolhida na hora, no rascunho. Vale para monstro do jogo e criado; Testar no Campo de Treino usa o rascunho.
 * - Copiar de outro monstro: soma ou troca todas. Capangas são habilidades de chamar monstros.
 * - `known(call)`: habilidades que monstros usam (`@mobedui skills`), uma vez por sessão.
 */
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import SkillInfo from 'DB/Skills/SkillInfo.js';
import SkillTooltip from 'UI/Components/Tooltips/SkillTooltip.js';
import MobPicker, { lower, nameOf } from 'UI/Components/ItemEditor/MobPicker.js';
import MobLuta, { CONDS, MOMENTS, TARGETS, condOf, group, sameGroup, say, summons, ungroup } from './MobLuta.js';

let all = null, asking = null;   // Map id → { id, code, desc, lv, users, ground, target }
export function known(call) {
	asking ||= call('skills', 30000).then(b => {
		all = new Map(JSON.parse(b).d.map(([id, code, desc, lv, users, ground, target]) => [id, { id, code, desc, lv, users, ground: !!ground, target }]));
		MobLuta.setSummons([...all.values()].filter(s => /^NPC_(SUMMONSLAVE|SUMMONMONSTER|DEATHSUMMON)$/.test(s.code)).map(s => s.id));
		return all;
	}).catch(e => { asking = null; throw e; });
	return asking;
}
const clean = n => String(n || '').replace(/_/g, ' ').trim();
export const skillName = id => clean(DB.getSkillName(id)) || all?.get(id)?.desc || clean(SkillInfo[id]?.Name) || `Habilidade ${id}`;
export const words = { skill: skillName, mob: nameOf };
const icons = new Map();
function icon(img) {
	const id = Number(img.dataset.sk), file = SkillInfo[id]?.Name || all?.get(id)?.code;
	if (!file) return;
	const put = url => { if (url) { img.src = url; img.style.visibility = ''; } };
	if (icons.has(id)) { put(icons.get(id)); return; }
	Client.loadFile(`${DB.INTERFACE_PATH}item/${file.toLowerCase()}.bmp`, url => { icons.set(id, typeof url === 'string' ? url : ''); if (img.isConnected) put(icons.get(id)); }, () => icons.set(id, ''));
}
const iconHtml = id => `<span class="mk-ic"><img alt="" data-sk="${id}" style="visibility:hidden"></span>`;
const opts = (list, on) => list.map(([v, t]) => `<option value="${v}"${v === on ? ' selected' : ''}>${t}</option>`).join('');

export const HTML = `<div class="pane mk" data-p="skills" hidden><div class="mk-l">
	<div class="mk-bar"><button class="ui-btn pri" data-a="new">+ Habilidade…</button><button class="ui-btn" data-a="slaves" title="Monstros que ele chama para lutar junto">+ Capangas…</button><button class="ui-btn" data-a="copy" title="Traz as habilidades de outro monstro">Copiar de outro…</button><span class="hint mk-n">&nbsp;</span></div>
	<div class="ui-panel ui-list mk-list"></div></div>
	<div class="mk-r"></div></div>`;
export const CSS = `
.mk{gap:var(--ui-gap)}
.mk-l{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px}
.mk-bar{display:flex;gap:6px;align-items:center;flex:none}.mk-n{flex:1;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mk-list{flex:1;min-height:0;overflow:auto}
.mk-row{flex:none;display:flex;align-items:center;gap:8px;min-height:46px;padding:4px 10px;box-sizing:border-box;cursor:pointer;border-bottom:1px solid var(--ui-line)}
.mk-row:hover{background:var(--ui-tile-h)}
.mk-row.sel{background:var(--ui-sel);box-shadow:inset 3px 0 0 var(--ui-ac)}
.mk-row.off{cursor:default;opacity:.55}
.mk-row .t{flex:1;min-width:0}.mk-row b{display:block;font-weight:600}
.mk-row.off b{text-decoration:line-through}
.mk-row small{display:block;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.mk-row .ui-tag{flex:none}
.mk-ic{width:26px;height:26px;flex:none;display:flex;align-items:center;justify-content:center;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-slot-bg)}
.mk-ic img{width:24px;height:24px;image-rendering:pixelated}
.mk-r{width:330px;flex:none;overflow:auto;display:flex;flex-direction:column;gap:var(--ui-gap)}
.mk-r .ui-card{flex:none}
.mk-g{display:grid;grid-template-columns:78px minmax(0,1fr);gap:8px 10px;align-items:center}
.mk-g>span{color:var(--ui-tx-2)}
.mk-g .f{display:flex;gap:6px;align-items:center;min-width:0;height:28px}
.mk-g .f .ui-input{width:74px;text-align:right;box-sizing:border-box}.mk-g .f .ui-input.w{width:100%;text-align:left}
.mk-g .f .ui-select{flex:1;min-width:0}.mk-g .f .ui-select select{width:100%}
.mk-g .f small{color:var(--ui-tx-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mk-who{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mk-mom{display:flex;flex-wrap:wrap;gap:4px}
.mk-pick{flex:1;min-height:240px;max-height:52vh;overflow:auto}
.mk-pick .ui-li{gap:8px}.mk-pick .nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mk-pick small{color:var(--ui-tx-3)}
`;

export function create(ctx) {
	const { $, esc, toast, dialog, closeDialog } = ctx;
	let sel = null, shown = null;   // sel = o grupo escolhido (objeto do rascunho em `cur`)
	let cur = [], curKey = null;
	const native = () => ctx.ficha()?.lu0 || '-', luta = () => MobLuta.parse(ctx.luta());
	const game = () => group(MobLuta.rows(native()));
	/** Grupos do rascunho; os objetos ficam os mesmos enquanto o texto é o que esta aba escreveu. */
	function groups() {
		const key = `${ctx.sel()}|${ctx.luta()}|${native()}`;
		if (key !== curKey) { const l = luta(); cur = l.k ? group(l.k) : game(); curKey = key; sel = cur.find(g => sel && sameGroup(g, sel)) || null; }
		return cur;
	}
	function put() {
		const l = luta();
		l.k = ungroup(cur);
		ctx.writeLuta(MobLuta.text(l, native()));
		curKey = `${ctx.sel()}|${ctx.luta()}|${native()}`;
	}
	const talk = t => { const id = /^@(\d+)$/.exec(t || '')?.[1]; if (!id) return t || ''; const x = ctx.ficha()?.fa?.[id]; try { return x ? decodeURIComponent(x) : `fala do jogo nº ${id}`; } catch { return x; } };

	function drawList() {
		const list = groups(), base = game(), gone = base.filter(b => !list.some(g => sameGroup(g, b))), off = ctx.busy();
		const html = list.map((g, i) => {
			const { head, tail } = say(g, words), mine = !base.some(b => sameGroup(b, g));
			return `<div class="mk-row${g === sel ? ' sel' : ''}" data-i="${i}">${iconHtml(g.id)}<div class="t"><b>${esc(head)}</b><small>${esc(tail)}${g.talk ? ` · diz "${esc(talk(g.talk))}"` : ''}</small></div>${mine ? '<span class="ui-tag info">sua</span>' : ''}<button class="ui-iconbtn" data-del title="Tirar esta habilidade"${off ? ' disabled' : ''}>✕</button></div>`;
		}).join('') + gone.map((g, i) => `<div class="mk-row off" data-g="${i}">${iconHtml(g.id)}<div class="t"><b>${esc(say(g, words).head)}</b><small>do ${ctx.ficha()?.nv ? 'modelo' : 'jogo'}, tirada por você</small></div><button class="ui-iconbtn" data-back title="Devolver"${off ? ' disabled' : ''}>↺</button></div>`).join('');
		const box = $('.mk-list'), top = box.scrollTop;
		box.innerHTML = html || '<div class="ui-empty">Este monstro não usa habilidade nenhuma: só o golpe comum.</div>';
		box.scrollTop = top;
		box.querySelectorAll('img[data-sk]').forEach(icon);
		$('.mk-n').textContent = `${ungroup(list).length} de 50 linhas`;
		$('.mk-n').title = 'O jogo guarda até 50 linhas por monstro. Cada momento marcado numa habilidade conta uma.';
	}
	function drawSide() {
		const g = sel, off = ctx.busy() ? ' disabled' : '', s = g && all?.get(g.id), sum = g && summons(g.id);
		if (!g) { $('.mk-r').innerHTML = '<div class="ui-card"><h3 class="ui-sec">Como é usada</h3><div class="ui-card-body"><span class="hint">Escolha uma habilidade na lista para mudar quando, em quem e com que frequência ele usa.</span></div></div>'; return; }
		const c = condOf(g.cond), two = g.cond === 2 || g.cond === 4, num = (f, v, max, unit, tip = '') => `<input class="ui-input" data-f="${f}" data-max="${max}" value="${v}" inputmode="decimal" title="${tip}"${off}><small>${unit}</small>`;
		const targets = TARGETS.filter(([t]) => t < 5 || s?.ground || t === g.target);
		$('.mk-r').innerHTML = `<div class="ui-card"><h3 class="ui-sec">${sum ? 'Capangas' : 'Habilidade'}</h3><div class="ui-card-body"><div class="mk-g">
			<span>${sum ? 'Quem' : 'Qual'}</span><div class="f">${iconHtml(g.id)}<span class="mk-who" title="${esc(sum ? g.v.filter(v => v > 0).map(nameOf).join(', ') : skillName(g.id))}">${esc(sum ? g.v.filter(v => v > 0).map(nameOf).join(', ') || 'ninguém' : skillName(g.id))}</span><button class="ui-btn sm" data-a="${sum ? 'who' : 'swap'}"${off}>Mudar…</button></div>
			<span>${sum ? 'Quantos' : 'Nível'}</span><div class="f">${num('lv', g.lv, sum ? 20 : 100, sum ? 'de cada vez' : s ? `até ${s.lv} no jogo` : '')}</div>
			<span>Em quem</span><div class="f"><span class="ui-select"><select data-f="target"${off || (sum ? ' disabled' : '')}>${opts(targets, g.target)}</select></span></div></div></div></div>
		<div class="ui-card"><h3 class="ui-sec">Quando</h3><div class="ui-card-body"><div class="mk-g">
			<span>Condição</span><div class="f"><span class="ui-select"><select data-f="cond"${off}>${opts(CONDS, g.cond)}</select></span></div>
			<span>Valor</span><div class="f">${c[3] ? num('c2', g.c2, 99999999999, c[3]) + (two ? num('v0', g.v[0], 100, '%') : '') : '<small>esta condição não tem valor</small>'}</div></div>
			<div class="mk-mom" title="Marque um ou mais momentos">${MOMENTS.map(([m, t, tip]) => `<button class="ui-chip${g.st.includes(m) ? ' on' : ''}" data-m="${m}" title="${tip}"${off}>${t}</button>`).join('')}</div></div></div>
		<div class="ui-card"><h3 class="ui-sec">Com que frequência</h3><div class="ui-card-body"><div class="mk-g">
			<span>Chance</span><div class="f">${num('rate', (g.rate / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2, useGrouping: false }), 100, '% das vezes')}</div>
			<span>Recarga</span><div class="f">${num('delay', (g.delay / 1000).toLocaleString('pt-BR', { useGrouping: false }), 86400, 'segundos')}</div>
			<span>Conjuração</span><div class="f">${num('cast', (g.cast / 1000).toLocaleString('pt-BR', { useGrouping: false }), 600, 'segundos')}</div>
			<span>Interromper</span><div class="f"><label class="ui-switch"><input type="checkbox" data-f="cancel"${g.cancel ? ' checked' : ''}${off}><i></i>Bater nele corta a conjuração</label></div>
			<span>Fala</span><div class="f"><input class="ui-input w" data-f="talk" maxlength="120" placeholder="O que ele diz ao usar" value="${esc(talk(g.talk))}"${off}></div></div></div></div>`;
		$('.mk-r').querySelectorAll('img[data-sk]').forEach(icon);
	}
	function paint() {
		if (!ctx.visible('skills')) return;
		const f = ctx.ficha();
		$('.mk').style.visibility = f && all ? '' : 'hidden';   // o lugar já é o final
		if (!all && !asking) known(ctx.call).then(() => paint(), e => toast(e.message || String(e), 'bad'));
		if (!f || !all) return;
		for (const b of $('.mk-bar').querySelectorAll('button')) b.disabled = ctx.busy();
		groups();
		const key = `${curKey}|${ctx.busy()}`;
		if (key === shown) return;
		shown = key;
		drawList();
		drawSide();
	}
	const redraw = side => { put(); shown = `${curKey}|${ctx.busy()}`; drawList(); if (side) drawSide(); };
	const fresh = (id, extra = {}) => { const s = all.get(id); return { st: [4, 6], id, lv: s?.lv || 1, rate: 2000, cast: 500, delay: 5000, cancel: 1, target: s?.target ?? 0, cond: 0, c2: 0, v: [0, 0, 0, 0, 0], emo: -1, talk: '', ...extra }; };
	function add(g) { groups(); cur.push(g); sel = g; redraw(true); const box = $('.mk-list'), el = box.querySelector('.sel'); if (el) box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - 60; }

	/** Devolve uma do jogo no lugar dela: a lista volta a ser igual à original. */
	function back(g) {
		const base = game(), after = base.slice(base.findIndex(b => sameGroup(b, g)) + 1), at = cur.findIndex(c => after.some(b => sameGroup(b, c)));
		cur.splice(at < 0 ? cur.length : at, 0, g);
		sel = g;
		redraw(true);
	}

	/** Escolher uma habilidade entre as que monstros usam. */
	function choose(title, done) {
		const box = dialog(`<h3>${title}</h3><input class="mk-q" data-ui-search placeholder="Nome da habilidade"><div class="ui-panel ui-list mk-pick"></div><div class="acts"><span class="hint" style="flex:1">Só as que algum monstro do jogo usa.</span><button class="ui-btn ghost" data-a="no">Cancelar</button></div>`, '');
		const q = box.querySelector('.mk-q'), out = box.querySelector('.mk-pick'), list = [...all.values()].filter(s => !summons(s.id)).map(s => ({ ...s, name: skillName(s.id) })).sort((a, b) => b.users - a.users);
		const draw = () => {
			const t = lower(q.value.trim());
			out.innerHTML = list.filter(s => !t || lower(s.name).includes(t) || lower(s.code).replace(/_/g, ' ').includes(t) || String(s.id) === t)
				.map(s => `<div class="ui-li" data-id="${s.id}">${iconHtml(s.id)}<span class="nm" data-tip-skill="${s.id}">${esc(s.name)}</span><small>${s.ground ? 'no chão · ' : ''}${s.users} ${s.users > 1 ? 'monstros usam' : 'monstro usa'}</small></div>`).join('') || '<div class="ui-empty">Nenhuma habilidade com esse nome.</div>';
			out.scrollTop = 0;
			out.querySelectorAll('img[data-sk]').forEach(icon);
		};
		draw();
		SkillTooltip.delegate(out, '[data-tip-skill]', el => Number(el.dataset.tipSkill));
		q.addEventListener('input', draw);
		q.focus({ preventScroll: true });
		box.addEventListener('click', e => { const id = e.target.closest('.ui-li')?.dataset.id; if (id || e.target.closest('[data-a]')) closeDialog(); if (id) done(Number(id)); });
	}
	const slaves = (title, now, done) => pickMobs(ctx, title, now, done);
	function copy() {
		const box = dialog(`<h3>Copiar habilidades de outro monstro</h3>${MobPicker.HTML}<div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn" data-a="add" disabled title="Ficam as deste e entram as do outro">Somar às dele</button><button class="ui-btn pri" data-a="all" disabled title="Saem todas as deste e entram as do outro">Trocar todas</button></div>`, 'wide');
		const go = [...box.querySelectorAll('[data-a=add],[data-a=all]')], pick = MobPicker.attach(box, { prefs: ctx.prefs, one: true, taken: id => (id === ctx.sel() ? 'é este' : ''), changed: c => { for (const b of go) b.disabled = !c.size; } });
		pick.focus();
		box.addEventListener('click', async e => {
			const a = e.target.closest('[data-a]')?.dataset.a;
			if (a === 'no') closeDialog();
			if (a !== 'add' && a !== 'all') return;
			const id = [...pick.chosen][0], target = ctx.sel();
			try {
				const f = JSON.parse(await ctx.call(`get ${id}`)), l = MobLuta.parse(f.lu), got = group(l.k || MobLuta.rows(f.lu0));
				if (target !== ctx.sel()) return;
				closeDialog();
				if (!got.length) { toast(`${nameOf(id)} não usa habilidade nenhuma.`, 'warn'); return; }
				groups();
				const mine = a === 'all' ? [] : cur, next = [...mine, ...got.filter(g => !mine.some(x => sameGroup(x, g)))];
				if (ungroup(next).length > 50) { toast('Passaria de 50 linhas: tire algumas antes de somar.', 'bad'); return; }
				cur = next;
				sel = null;
				redraw(true);
				toast(`${next.length - mine.length} ${next.length - mine.length === 1 ? 'habilidade' : 'habilidades'} de ${nameOf(id)} no rascunho.`, 'ok');
			} catch (error) { toast(error.message || String(error), 'bad'); }
		});
	}

	const pane = $('.mk');
	pane.addEventListener('click', e => {
		const row = e.target.closest('.mk-row'), a = e.target.closest('[data-a]')?.dataset.a, m = e.target.closest('[data-m]')?.dataset.m;
		if (a === 'new') choose('Que habilidade ele vai usar?', id => add(fresh(id)));
		else if (a === 'slaves') slaves('Quem ele chama para lutar junto?', [], ids => add(fresh([...all.values()].find(s => s.code === 'NPC_SUMMONSLAVE')?.id || 196, { lv: Math.max(2, ids.length), rate: 10000, cast: 700, delay: 30000, cancel: 0, target: 2, cond: 12, c2: 0, st: [4, 0], v: [...ids, 0, 0, 0, 0, 0].slice(0, 5) })));
		else if (a === 'copy') copy();
		else if (a === 'swap' && sel) choose('Trocar por qual habilidade?', id => { const s = all.get(id); Object.assign(sel, { id, lv: s.lv, target: s.target }); redraw(true); });
		else if (a === 'who' && sel) slaves('Quem ele chama?', sel.v.filter(v => v > 0), ids => { sel.v = [...ids, 0, 0, 0, 0, 0].slice(0, 5); redraw(true); });
		else if (m !== undefined && sel) {
			const n = Number(m), on = sel.st.includes(n);
			if (on && sel.st.length === 1) { toast('Precisa de pelo menos um momento.', 'warn'); return; }
			sel.st = on ? sel.st.filter(x => x !== n) : n === -1 ? [-1] : [...sel.st.filter(x => x !== -1), n];
			redraw(true);
		} else if (e.target.closest('[data-del]')) { const g = cur[Number(row.dataset.i)]; cur = cur.filter(x => x !== g); if (sel === g) sel = null; redraw(true); }
		else if (e.target.closest('[data-back]')) { const gone = game().filter(b => !cur.some(g => sameGroup(g, b))); back(gone[Number(row.dataset.g)]); }
		else if (row?.dataset.i) { sel = cur[Number(row.dataset.i)]; drawList(); drawSide(); }
	});
	pane.addEventListener('change', e => {
		const f = e.target.dataset.f;
		if (!f || !sel) return;
		if (f === 'cancel') sel.cancel = e.target.checked ? 1 : 0;
		else if (f === 'talk') { if (e.target.value !== talk(sel.talk)) sel.talk = e.target.value.trim().replace(/^@+/, ''); }
		else if (f === 'cond') { sel.cond = Number(e.target.value); sel.c2 = condOf(sel.cond)[4] || 0; if (sel.cond === 2 || sel.cond === 4) sel.v[0] = 60; }
		else if (f === 'target') sel.target = Number(e.target.value);
		else {
			const n = Math.max(0, Math.min(Number(e.target.dataset.max), Number(String(e.target.value).replace(/\./g, '').replace(',', '.')) || 0));
			if (f === 'lv') sel.lv = Math.max(1, Math.round(n));
			else if (f === 'rate') sel.rate = Math.max(1, Math.round(n * 100));
			else if (f === 'delay' || f === 'cast') sel[f] = Math.round(n * 1000);
			else if (f === 'c2') sel.c2 = Math.round(n);
			else if (f === 'v0') sel.v[0] = Math.round(n);
		}
		redraw(true);
	});
	pane.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.ui-input')) e.target.blur(); });
	SkillTooltip.delegate($('.mk-list'), '.mk-ic img', el => Number(el.dataset.sk));
	return { paint, forget() { shown = curKey = null; } };
}
/** Escolher de 1 a 5 monstros (capangas), também para as fases. */
export function pickMobs(ctx, title, now, done) {
	const box = ctx.dialog(`<h3>${title}</h3>${MobPicker.HTML}<div class="acts"><span class="hint" style="flex:1">Até 5 tipos: com mais de um, ele alterna entre eles.</span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn pri" data-a="ok" disabled>Usar</button></div>`, 'wide');
	const ok = box.querySelector('[data-a=ok]'), pick = MobPicker.attach(box, { prefs: ctx.prefs, start: now, taken: id => (id === ctx.sel() ? 'é este' : MobPicker.mobOf(id)?.made === MobPicker.DRAFT && ctx.ficha()?.nv !== MobPicker.DRAFT ? 'rascunho' : ''), changed: c => { ok.disabled = !c.size || c.size > 5; } });
	box.querySelector('.mp-all').hidden = true;
	pick.focus();
	box.addEventListener('click', e => { const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return; const ids = [...pick.chosen]; ctx.closeDialog(); if (a === 'ok') done(ids); });
}
export default { HTML, CSS, create, known, skillName, words, pickMobs };
