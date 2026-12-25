/**
 * MobPicker — escolher monstros (um ou vários) entre todos os do servidor: busca por nome ou ID, filtro por mapa, nível, raça, elemento e tipo,
 * com o desenho de cada um. Nasceu no "Adicionar monstro…" da aba Onde cai (#942); o Editor de monstros (épico 66) usa o mesmo. Só GM 99.
 *
 *   await MobPicker.load(call);                    // `call('monstros')` do @itemedui; uma vez por sessão. Devolve { mobs: Map, mm }
 *   box.innerHTML = MobPicker.HTML + ...;          // dentro de um .ui-dialog da janela; a CSS da janela soma MobPicker.CSS
 *   const pick = MobPicker.attach(box, { prefs, taken: id => 'já cai: 5%', changed: chosen => ... });
 *   attach(box, { start: [ids] })                  // já marcados ao abrir
 *   attach(box, { only: id => bool })              // filtro de quem abre (ex.: só os que andam); pick.refresh() aplica de novo quando ele muda
 *   Ordem (nível, nome ou ID) e sentido: `prefs.pickSort` e `prefs.pickDesc`, lembrados entre um diálogo e outro.
 *   attach(box, { one: true })                     // um só: clicar em outro troca
 *   pick.chosen                                    // Set de ids; pick.onlyMvp(true) limita a MVPs; pick.refresh() relê `taken`
 *   MobPicker.mobOf(id), nameOf(id), line(mob), tag(mob), whereHtml(mob), canvasHtml(id) + watch(el)   // para uma linha de lista própria
 */
import MobTooltip, { mapDisplay, mobLabel } from 'UI/Components/Tooltips/MobTooltip.js';
import MobLook from 'DB/Monsters/MobLook.js';
import { bounds, drawMob, loadMob } from 'UI/Components/BestiarioWindow/MobSprite.js';
import { RACES, ELEMENTS, SIZES } from 'UI/Components/CacadasWindow/CacadasShared.js';

const collator = new Intl.Collator('pt-BR');
const STEP = 200;   // linhas por vez; o resto entra ao rolar
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = n => Number(n).toLocaleString('pt-BR');
export const lower = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const CSS = `
.mp-row canvas{flex:none;width:40px;height:40px}
.mp-row .t{flex:1;min-width:0}
.mp-row b{font-weight:600}
.mp-row .n{display:flex;gap:6px;align-items:center}
.mp-row .n b{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mp-row .n .ui-tag{flex:none}
.mp-row small,.mp-where{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.mp-where span[data-map]{color:var(--ui-tx-2)}
.mp-flt{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;flex:none}
.mp-flt .ui-search{flex:1;min-width:150px}
.mp-flt .lv{width:58px}
.mp-flt [hidden]{display:none}
.mp-ord{display:inline-flex;gap:4px;align-items:center;flex:none}.mp-ord .mp-dir{flex:none;width:30px;padding:0}
.mp-flt label{color:var(--ui-tx-2);display:inline-flex;gap:5px;align-items:center}
.mp-list{flex:1;min-height:0;overflow:auto;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-well)}
.mp-row{display:flex;align-items:center;gap:8px;padding:2px 10px;height:46px;box-sizing:border-box;cursor:pointer;content-visibility:auto;contain-intrinsic-size:auto 46px}
.mp-row:hover{background:var(--ui-tile-h)}
.mp-row.on{background:var(--ui-sel);box-shadow:inset 3px 0 0 var(--ui-ac)}
.mp-row.has{cursor:default;opacity:.6}
.mp-row .mk{width:16px;flex:none;text-align:center;color:var(--ui-ac)}
.mp-row .mp-where{width:38%;flex:none}
.mp-row .has-t{width:110px;flex:none;text-align:right;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.mp-chips{display:flex;gap:4px;align-items:center;flex:none;height:32px;overflow-x:auto;overflow-y:hidden}
.mp-chips .ui-chip{flex:none}
.mp-chips .ui-chip .x{cursor:pointer;margin-left:5px;color:var(--ui-tx-3)}
`;

// ---------------------------------------------------------------- monstros (todos os do servidor, uma vez por sessão)
let cat = null, loading = null;
export function load(call) {
	if (cat) return Promise.resolve(cat);
	loading ||= call('monstros', 30000).then(body => {
		const raw = JSON.parse(body), mobs = new Map();
		for (const [id, name, lv, race, ele, eleLv, size, boss, maps, made = 0] of raw.d)
			mobs.set(id, { id, name: mobLabel(id).startsWith('Monstro #') ? name : mobLabel(id), en: name, lv, race, ele, eleLv, size, boss, made,
				maps: maps.map(([m, q]) => [raw.maps[m], q]).sort((a, b) => b[1] - a[1]) });
		cat = { mobs, mm: raw.mm };
		return cat;
	}).finally(() => { loading = null; });
	return loading;
}
export const mobOf = id => cat?.mobs.get(id) || null;
/** O Editor de monstros mudou nível, raça, elemento... (#1047). Devolve se algo mudou. */
export function update(id, fields) {
	const m = mobOf(id);
	if (!m || Object.keys(fields).every(k => m[k] === fields[k])) return false;
	Object.assign(m, fields);
	return true;
}
/** Monstro criado agora (#1048): entra na lista sem ler tudo de novo. */
export function add(m) { cat?.mobs.set(m.id, { en: m.name, ...m }); return mobOf(m.id); }
export const nameOf = id => mobOf(id)?.name || mobLabel(id);
const TAGS = ['', '<span class="ui-tag info">chefe</span>', '<span class="ui-tag warn">MVP</span>'];
const MADE = { 1: ['ok', 'criado', 'Criado no editor'], 2: ['', 'desativado', 'Criado no editor e desativado: não aparece no jogo'], 3: ['warn', 'rascunho', 'Rascunho: ainda não existe no jogo'] };   // e_mob_state (mobnovo.hpp)
export const DRAFT = 3;
export const tag = m => (m ? (MADE[m.made] ? `<span class="ui-tag ${MADE[m.made][0]}" title="${MADE[m.made][2]}">${MADE[m.made][1]}</span>` : '') + TAGS[m.boss] : '');
export const line = m => `#${m.id} · nv ${m.lv} · ${RACES[m.race] || '?'} · ${ELEMENTS[m.ele] || '?'} ${m.eleLv} · ${SIZES[m.size] || '?'}`;

/** Desenho parado do monstro, só quando a linha aparece. */
const lazy = new IntersectionObserver(entries => {
	for (const e of entries) {
		if (!e.isIntersecting) continue;
		lazy.unobserve(e.target);
		const canvas = e.target;
		loadMob(Number(canvas.dataset.id)).then(mob => { if (mob && canvas.isConnected) drawMob(canvas, mob, { box: bounds(mob, 0), time: 0, max: 2 }); }).catch(() => {});
	}
}, { rootMargin: '200px' });
export const canvasHtml = id => `<canvas width="80" height="80" data-id="${id}"></canvas>`;
export const watch = el => el.querySelectorAll('canvas[data-id]').forEach(c => lazy.observe(c));

/** Os dois lugares com mais monstros (nome repetido, como os "Prontera Field", conta uma vez) e quantos mapas faltam. */
export function whereHtml(m) {
	if (!m) return '';
	if (!m.maps.length) return 'não nasce em mapa';
	const seen = new Map();
	for (const [map] of m.maps) { const n = mapDisplay(map); if (!seen.has(n)) seen.set(n, map); }
	const list = [...seen].slice(0, 2);
	return list.map(([n, map]) => `<span data-map="${esc(map)}">${esc(n)}</span>`).join(', ') + (m.maps.length > list.length ? ` · ${m.maps.length} mapas` : '');
}
const opt = (list, all) => `<option value="">${all}</option>${list.map((t, i) => `<option value="${i}">${t}</option>`).join('')}`;
export const HTML = `<div class="mp-flt"><input class="mp-q" data-ui-search placeholder="Nome ou ID do monstro"><input class="mp-map" data-ui-search placeholder="Mapa (nome ou código)">
		<span class="mp-ord"><span class="ui-select"><select class="mp-sort" title="Ordem da lista"><option value="lv">Por nível</option><option value="name">Por nome</option><option value="id">Por ID</option></select></span><button class="ui-iconbtn mp-dir" type="button"></button></span></div>
	<div class="mp-flt"><label>Nível <input class="ui-input lv mp-lo" inputmode="numeric" placeholder="de"> a <input class="ui-input lv mp-hi" inputmode="numeric" placeholder="até"></label>
		<span class="ui-select"><select class="mp-race" title="Raça">${opt(RACES, 'Toda raça')}</select></span><span class="ui-select"><select class="mp-ele" title="Elemento">${opt(ELEMENTS, 'Todo elemento')}</select></span>
		<span class="ui-select"><select class="mp-boss" title="Tipo"><option value="">Comuns, chefes e MVPs</option><option value="0">Só comuns</option><option value="1">Só chefes</option><option value="2">Só MVPs</option></select></span>
		<label class="ui-switch" title="Desligado: mostra também os de evento, invocados e de instância"><input type="checkbox" class="mp-only"><i></i>Só quem nasce em mapa</label></div>
	<div class="mp-list"></div>
	<div class="mp-flt"><button class="ui-btn sm mp-all" title="Marca todos os que passam no filtro">Marcar todos do filtro</button><button class="ui-btn sm ghost mp-none">Desmarcar todos</button><span class="hint mp-cnt">&nbsp;</span></div>
	<div class="mp-chips"></div>`;

/** Liga o escolhedor num elemento que já tem o HTML acima. `taken(id)`: texto de quem não pode ser marcado ('' = pode). `prefs.dropAnyMob` guarda o "Só quem nasce em mapa". */
export function attach(box, { prefs = {}, taken = () => '', changed = () => {}, one = false, start = [], only: also = null } = {}) {
	const q = s => box.querySelector(s), list = q('.mp-list'), chosen = new Set(start);
	let hits = [], out = 0, timer = 0, mvp = false;
	const by = (a, b) => (prefs.pickSort === 'name' ? collator.compare(a.name, b.name) : prefs.pickSort === 'id' ? a.id - b.id : a.lv - b.lv);
	const paintDir = () => { const b = q('.mp-dir'); b.textContent = prefs.pickDesc ? '↓' : '↑'; b.title = `${prefs.pickDesc ? 'Do maior para o menor, ou de Z a A' : 'Do menor para o maior, ou de A a Z'} (clique inverte)`; };
	const draw = () => {
		const part = hits.slice(out, out + STEP);
		list.insertAdjacentHTML('beforeend', part.map(m => {
			const has = taken(m.id), on = chosen.has(m.id);
			return `<div class="mp-row${on ? ' on' : ''}${has ? ' has' : ''}" data-id="${m.id}"><span class="mk">${on ? '✓' : ''}</span>${canvasHtml(m.id)}
				<div class="t"><div class="n"><b>${esc(m.name)}</b>${tag(m)}</div><small>${line(m)}</small></div><div class="mp-where">${whereHtml(m)}</div><span class="has-t">${esc(has)}</span></div>`;
		}).join(''));
		out += part.length;
		watch(list);
	};
	const marks = () => {
		for (const r of list.querySelectorAll('.mp-row')) { const on = chosen.has(Number(r.dataset.id)); r.classList.toggle('on', on); r.querySelector('.mk').textContent = on ? '✓' : ''; }
		q('.mp-chips').innerHTML = [...chosen].slice(0, 60).map(m => `<span class="ui-chip on">${esc(nameOf(m))}<span class="x" data-x="${m}" title="Desmarcar">✕</span></span>`).join('')
			+ (chosen.size > 60 ? `<span class="hint">e mais ${chosen.size - 60}</span>` : '') || `<span class="hint">${one ? 'Clique num monstro da lista.' : 'Clique nos monstros da lista para marcar quantos quiser.'}</span>`;
		q('.mp-cnt').textContent = `${num(hits.length)} no filtro · ${num(chosen.size)} ${chosen.size === 1 ? 'marcado' : 'marcados'}`;
		q('.mp-none').disabled = !chosen.size;
		changed(chosen);
	};
	const find = () => {
		const text = lower(q('.mp-q').value.trim()), map = lower(q('.mp-map').value.trim()), lo = Number(q('.mp-lo').value) || 0, hi = Number(q('.mp-hi').value) || Infinity;
		const race = q('.mp-race').value, ele = q('.mp-ele').value, boss = mvp ? '2' : q('.mp-boss').value, only = q('.mp-only').checked;
		hits = [...cat.mobs.values()].filter(m => m.lv >= lo && m.lv <= hi && (!race || m.race === +race) && (!ele || m.ele === +ele) && (!boss || m.boss === +boss) && (!only || m.maps.length || m.made) && (!also || also(m.id))
			&& (!text || (/^\d+$/.test(text) ? String(m.id).startsWith(text) : lower(m.name).includes(text) || lower(m.en).includes(text)))
			&& (!map || m.maps.some(([x]) => x.includes(map) || lower(mapDisplay(x)).includes(map)))).sort((a, b) => (prefs.pickDesc ? -1 : 1) * by(a, b) || a.id - b.id);
		out = 0;
		list.replaceChildren();
		list.scrollTop = 0;
		if (hits.length) draw();
		else list.innerHTML = '<div class="ui-empty">Nenhum monstro com esse filtro.</div>';
		marks();
	};
	const refresh = () => { for (const m of [...chosen]) if (taken(m) || (mvp && mobOf(m)?.boss !== 2)) chosen.delete(m); find(); };
	q('.mp-only').checked = !prefs.dropAnyMob;
	q('.mp-sort').value = ['name', 'id'].includes(prefs.pickSort) ? prefs.pickSort : 'lv';
	paintDir();
	q('.mp-sort').addEventListener('change', e => { prefs.pickSort = e.target.value; prefs.save?.(); });   // o `input` da faixa refaz a lista
	q('.mp-dir').addEventListener('click', () => { prefs.pickDesc = !prefs.pickDesc; prefs.save?.(); paintDir(); find(); });
	if (one) q('.mp-all').hidden = true;   // antes de aparecer: nada sai do lugar depois
	list.addEventListener('scroll', () => { if (out < hits.length && list.scrollTop + list.clientHeight > list.scrollHeight - 400) draw(); });
	box.addEventListener('input', e => { if (e.target.closest('.mp-flt')) { clearTimeout(timer); timer = setTimeout(find, 150); } });
	q('.mp-only').addEventListener('change', e => { prefs.dropAnyMob = !e.target.checked; prefs.save?.(); });
	box.addEventListener('click', e => {
		const x = e.target.closest('.mp-chips [data-x]'), r = e.target.closest('.mp-row');
		if (x) chosen.delete(Number(x.dataset.x));
		else if (r && !r.classList.contains('has')) { const m = Number(r.dataset.id); if (one) { chosen.clear(); chosen.add(m); } else if (!chosen.delete(m)) chosen.add(m); }
		else if (e.target.closest('.mp-all')) { for (const m of hits) if (!taken(m.id)) chosen.add(m.id); }
		else if (e.target.closest('.mp-none')) chosen.clear();
		else return;
		marks();
	});
	MobTooltip.delegate(list, '.mp-row canvas', el => Number(el.dataset.id));
	find();
	return { chosen, refresh, onlyMvp(on) { mvp = !!on; q('.mp-boss').disabled = mvp; refresh(); }, focus: () => q('.mp-q').focus({ preventScroll: true }) };
}

window.addEventListener('ro-mobvisual', e => {   // nome trocado, situação mudada ou rascunho descartado (também por outro GM)
	for (const id of e.detail.ids) {
		const m = mobOf(id), l = MobLook.get(id);
		if (!m || !MobLook.isMade(id)) continue;
		if (l) Object.assign(m, { name: l.n, en: l.n, made: l.st });
		else cat.mobs.delete(id);
	}
});

export default { DRAFT, load, add, update, mobOf, nameOf, line, tag, whereHtml, canvasHtml, watch, lower, HTML, CSS, attach };
