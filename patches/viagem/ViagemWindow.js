/**
 * Janela Viagem (épico 102, #1714 e #1716): ida e volta ao farm, pontos com a célula gravada e os últimos lugares.
 * Prévia aprovada: ro-source/docs/viagem/preview.html. Dados e ações: Viagem.js; roda: ViagemRoda.js; pílula da tela: ViagemPilula.js; servidor: midgard/viagem.hpp.
 *
 * Teclas (HotkeyHub): `viagem.open` (T: tocar abre a janela, segurar abre a roda), `viagem.roda` (Shift+T), `viagem.volta` (Z), `viagem.gravar`;
 * com a janela na frente, 1 a 9 levam aos nove primeiros pontos.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys, { press } from 'Plugins/Ragnarok/HotkeyHub.mjs';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import DragSort from 'UI/Components/UiTheme/DragSort.js';
import { RETRY_TEXT } from 'UI/Components/UiTheme/LoadRetry.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import V, { request, cell, ago, secsOf, mapTitle, curMap, MAX_NAME } from './Viagem.js';
import { paint, thumb, toCell } from './ViagemMapa.js';
import Roda from './ViagemRoda.js';
import html from './ViagemWindow.html?raw';
import css from './ViagemWindow.css?raw';

const win = new GUIComponent('ViagemWindow', css);
win.render = () => html;
const icon = new GUIComponent('ViagemIcon', ':host{--ui-mod:#3cb5a0;right:3px;top:221px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px}');
icon.render = () => '<button class="ui-hudbtn" title="Viagem"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('ViagemWindow', { x: 0, y: 0, w: 0, h: 0 }, 1.0);
const HERE = '#2e9a5a', THERE = '#e04545';   // tema: dado, alfinete sobre a miniatura
let keepOpen = false, resizer = null, sorter = null, tab = 'pts', group = '', query = '', shown = [], closeDialog = null, controls = [];

const root = () => win.getRoot();
const $ = s => root().querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
const fold = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const keyText = id => Hotkeys.label(Hotkeys.get(id)?.key());

// ---------------------------------------------------------------- desenho
function drawEnd(box, caption, at, here) {
	const [small, name, where] = box.querySelector('div').children;
	box.classList.toggle('here', here);
	set(small, here ? 'Você está aqui' : caption);
	set(name, at ? at.name : 'Nenhum farm ainda');
	set(where, at ? `${at.map}${at.x ? `  ${cell(at.x, at.y)}` : ''}` : 'grava sozinho ao sair');
	paint(box.querySelector('canvas'), at?.map, at?.x ? [at.x, at.y] : null, here ? HERE : THERE);
}
function draw() {
	if (!win.__active) return;
	const h = V.here(), wild = V.wild(h.map), home = V.homeAt(), to = V.backTo(), me = { ...h, name: V.nameOf(h.map) }, atHome = !!home && home.map === h.map;
	drawEnd($('.vg-home'), V.homePt() ? 'Casa' : 'Casa (ponto de save)', home && { ...home, ...(atHome ? { x: h.x, y: h.y } : {}) }, atHome);
	drawEnd($('.vg-farm'), V.farm ? `Você saiu ${ago(secsOf(V.farm))}` : 'Onde você caçava', wild ? me : V.farm && { ...V.farm, name: V.nameOf(V.farm.map) }, wild);
	const b = $('.vg-back');
	b.disabled = !to;
	set(b.children[0], wild ? '← Ir para casa' : 'Voltar para lá →');
	set(b.children[1], keyText('viagem.volta'));
	$('.vg-bot').checked = !!V.pref.bot;
	$('.vg-pill').checked = !!V.pref.pill;
	$('.vg-autoclose').checked = !!V.pref.close;
	set($('.vg-hint'), [['viagem.open', 'abrir'], ['viagem.roda', 'roda'], ['viagem.volta', 'ida e volta'], ['viagem.gravar', 'gravar aqui']].map(([id, text]) => [keyText(id), text]).filter(([k]) => k).map(([k, text]) => `${k}: ${text}`).join('  ·  '));
	root().querySelectorAll('.vg-tabs button').forEach(x => x.classList.toggle('on', x.dataset.tab === tab));
	drawChips();
	drawList();
}
function drawChips() {
	const box = $('.vg-chips'), used = [...V.groups, V.NO_GROUP].filter(g => V.pts.some(p => V.groupOf(p) === g));
	if (group && !used.some(g => String(g.id) === group)) group = '';
	box.style.visibility = tab === 'pts' ? '' : 'hidden';
	const chip = (key, name, color) => {
		const c = el('button', `ui-chip${group === key ? ' on' : ''}`);
		if (color) { const i = el('i'); i.style.background = color; c.append(i); }
		c.append(name);
		c.dataset.group = key;
		return c;
	};
	box.replaceChildren(chip('', 'Todos'), ...(used.length > 1 ? used.map(g => chip(String(g.id), g.n, g.c)) : []));
}
const hit = (...texts) => !query || texts.some(t => fold(t).includes(query));
function drawList() {
	const list = $('.vg-list'), top = list.scrollTop;
	shown = [];
	if (V.failed && !V.ready) { list.replaceChildren(el('div', 'ui-empty vg-retry', RETRY_TEXT)); return; }
	if (tab === 'trail') {
		const rows = V.trail.filter(t => hit(t.map, mapTitle(t.map), V.nameOf(t.map)));
		list.replaceChildren(...rows.map(trailRow));
		if (!rows.length) list.append(el('div', 'ui-empty', !V.ready ? 'Lendo…' : V.trail.length ? 'Nada encontrado.' : 'Os lugares de que você sair aparecem aqui sozinhos.'));
	} else {
		const grid = el('div', 'vg-grid'), h = V.here(), add = el('button', 'pt add');
		V.pts.forEach((p, i) => { if ((!group || String(V.groupOf(p).id) === group) && hit(p.name, p.map, mapTitle(p.map))) { shown.push(() => V.go(p)); grid.append(card(p, i)); } });
		add.append(el('b', '', '+ Gravar aqui'), el('small', '', `${h.map}  ${cell(h.x, h.y)}`));
		grid.append(add);
		list.replaceChildren(grid);
	}
	list.scrollTop = top;
}
function card(p, i) {
	const c = el('div', `pt${V.isHere(p) ? ' here' : ''}`), mm = el('div', 'mm'), tx = el('div', 'tx'), ln = el('div', 'ln'), dot = el('i'), more = el('button', 'more', '⋯'), at = V.cellOf(p), g = V.groupOf(p);
	c.dataset.id = p.id;
	c.title = V.dims.get(p.map)?.ok === false ? 'Este mapa não existe mais neste servidor' : `${p.name}\n${mapTitle(p.map)} (${p.map})`;
	mm.append(thumb(164, p.map, at, g.c));
	if (i < 9) mm.append(el('span', 'no', i + 1));
	dot.style.background = g.c;
	ln.append(dot, el('span', 'g', p.id === V.home ? 'Casa' : p.last ? 'Onde parei' : g.n));
	if (p.key) ln.append(el('span', 'ui-kbd', Hotkeys.label(p.key)));
	tx.append(el('b', '', p.name), el('span', 'co', `${p.map}  ${at ? cell(...at) : 'sem célula ainda'}`), ln);
	more.title = 'Opções';
	c.append(mm, tx, more);
	return c;
}
function trailRow(t, i) {
	const r = el('div', 'tr'), nm = el('div', 'nm'), title = mapTitle(t.map), name = V.nameOf(t.map);
	const had = V.pts.some(p => { const at = p.map === t.map && V.cellOf(p); return at && Math.hypot(at[0] - t.x, at[1] - t.y) < 4; }), b = el('button', 'ui-btn sm', had ? 'Gravado' : 'Gravar');
	r.dataset.i = V.trail.indexOf(t);
	nm.append(el('b', '', title), el('small', '', name === title ? t.map : `${name} · ${t.map}`));
	b.disabled = had;
	r.append(thumb(80, t.map, [t.x, t.y], THERE), nm, el('span', 'co', cell(t.x, t.y)), el('span', 'ag', ago(secsOf(t))), b);
	shown.push(() => V.goCell(t.map, t.x, t.y));
	return r;
}

// ---------------------------------------------------------------- ações
function menu(p, x, y) {
	const h = V.here(), home = p.id === V.home;
	PopupMenu.open(x, y, [
		{ title: p.name },
		{ label: 'Ir para lá', action: () => V.go(p) },
		{ label: 'Editar…', action: () => edit(p) },
		p.map === h.map && { label: `Mudar para onde estou (${cell(h.x, h.y)})`, action: () => { Object.assign(p, { x: h.x, y: h.y, last: false }); V.commit(); V.say(`${p.name} agora é ${cell(p.x, p.y)}.`); } },
		{ label: 'Usar como casa', checked: home, action: () => { V.home = home ? '' : p.id; V.commit(); V.say(home ? 'A casa agora é o ponto de save.' : `${p.name} agora é a casa da ida e volta.`); } },
		'-',
		{ label: 'Remover', danger: true, disabled: home, hint: 'É a casa da ida e volta', action: () => V.remove(p) },
	]);
}
function saveHere() {
	const p = V.saveHere();
	if (!p) return;
	if (win.__active) edit(p, true);
	else V.say(`Gravado: ${p.name} · ${cell(p.x, p.y)}`);
}
function sorted(id, to, after) {
	const p = V.pts.find(o => o.id === id);
	V.pts.splice(V.pts.indexOf(p), 1);
	V.pts.splice(V.pts.findIndex(o => o.id === to) + (after ? 1 : 0), 0, p);
	V.commit();
}

// ---------------------------------------------------------------- diálogos
function dialog(body, onClose = null) {
	const d = $('.vg-dlg'), box = el('div', 'box');
	closeDialog?.();
	box.innerHTML = body;
	d.replaceChildren(box);
	d.hidden = false;
	closeDialog = () => { closeDialog = null; controls.forEach(c => c.cancel()); controls = []; d.hidden = true; d.replaceChildren(); onClose?.(); };
	return s => box.querySelector(s);
}
function keyRow(record, clear, id) { const h = Hotkeys.get(id); if (h) controls.push(mountHotkeyControl({ root: root(), record, clear, get: h.key, set: h.set })); }
function edit(p, fresh = false) {
	const cur = { ...p, name: p.name }, oldKey = p.key;
	let done = false;
	const f = dialog(`<h3>${fresh ? 'Novo ponto' : 'Editar ponto'}</h3><div class="ed"><div><canvas width="520" height="520"></canvas><div class="hint">Clique no mapa para mudar a célula</div></div><div class="f">
		<label class="l">Nome<input class="ui-input" maxlength="${MAX_NAME}"></label>
		<label class="l">Grupo (os do Atlas)<span class="ui-select"><select></select></span></label>
		<div><div class="ui-seg"><button data-last="0">Sempre nesta célula</button><button data-last="1">Onde parei</button></div><div class="hint how-last"></div></div>
		<div class="rw"><span class="xy"></span><button class="ui-btn sm" data-here>Usar onde estou</button></div>
		<div class="rw"><span class="lab">Tecla</span><button class="vg-rec"></button><button class="vg-clr">Limpar</button></div></div></div>
		<div class="acts"><button class="ui-btn danger" data-del>${fresh ? 'Descartar' : 'Remover'}</button><button class="ui-btn" data-no>Cancelar</button><button class="ui-btn pri" data-ok>Salvar</button></div>`, () => {
		if (done) return;
		if (fresh) { const i = V.pts.indexOf(p); if (i >= 0) V.pts.splice(i, 1); if (V.home === p.id) V.home = ''; } else p.key = oldKey;
		V.commit();
	});
	const canvas = f('canvas'), name = f('input'), sel = f('select');
	const show = () => {
		const at = V.cellOf(cur);
		paint(canvas, cur.map, at, V.groupOf(cur).c, 1);
		f('.xy').textContent = at ? cell(...at) : 'sem célula';
		root().querySelectorAll('.vg-dlg .ui-seg button').forEach(b => b.classList.toggle('on', (b.dataset.last === '1') === !!cur.last));
		f('.how-last').textContent = cur.last ? 'A célula muda sozinha: é a de quando você saiu do mapa.' : 'Cai sempre no lugar gravado.';
	};
	for (const g of [V.NO_GROUP, ...V.groups]) { const o = el('option', '', g.n); o.value = g.id; sel.append(o); }
	name.value = cur.name;
	sel.value = String(V.groupOf(cur).id);
	sel.addEventListener('change', () => { cur.g = Number(sel.value); show(); });
	f('.ui-seg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { cur.last = b.dataset.last === '1'; show(); } });
	canvas.addEventListener('click', async e => {
		const r = canvas.getBoundingClientRect(), at = toCell(cur.map, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
		if (!at) return;
		try {   // o servidor sabe onde dá para pisar e onde há portal
			const [x, y] = (await request(`perto ${cur.map} ${at[0]} ${at[1]}`)).split('|').map(Number);
			Object.assign(cur, { x, y, last: false });
			if (canvas.isConnected) show();
		} catch (error) { V.say(error.message, 'bad'); }
	});
	f('[data-here]').disabled = cur.map !== curMap();
	f('[data-here]').addEventListener('click', () => { const h = V.here(); Object.assign(cur, { x: h.x, y: h.y, last: false }); show(); });
	keyRow(f('.vg-rec'), f('.vg-clr'), `viagem.p.${p.id}`);
	f('[data-no]').addEventListener('click', () => closeDialog?.());
	f('[data-del]').disabled = !fresh && p.id === V.home;
	f('[data-del]').addEventListener('click', () => { if (!fresh) done = true; closeDialog?.(); if (!fresh) V.remove(p); });
	const ok = () => {
		done = true;
		Object.assign(p, { name: name.value.trim() || mapTitle(p.map), g: cur.g, last: cur.last, x: cur.x, y: cur.y });
		closeDialog?.();
		V.commit();
		V.say(`Salvo: ${p.name}.`);
	};
	f('[data-ok]').addEventListener('click', ok);
	name.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
	show();
	name.focus({ preventScroll: true });
	name.select();
}
function keysDialog() {
	const rows = [['viagem.open', 'Abrir a janela (segurar: roda)'], ['viagem.roda', 'Abrir a roda'], ['viagem.volta', 'Ida e volta'], ['viagem.gravar', 'Gravar onde estou']];
	const f = dialog(`<h3>Teclas da Viagem</h3><div class="keys">${rows.map(([id, text]) => `<div class="rw" data-id="${id}"><span class="lab">${text}</span><button class="vg-rec"></button><button class="vg-clr">Limpar</button></div>`).join('')}</div>
		<p>A tecla de cada ponto fica no ⋯ dele, em Editar.</p><div class="acts"><button class="ui-btn pri" data-no>Pronto</button></div>`, draw);
	for (const [id] of rows) { const r = f(`[data-id="${id}"]`); keyRow(r.querySelector('.vg-rec'), r.querySelector('.vg-clr'), id); }
	f('[data-no]').addEventListener('click', () => closeDialog?.());
}
function help() {
	const f = dialog(`<h3>Como funciona</h3><div class="how">
		<span><b>Ida e volta</b>: num mapa com monstros, leva para a sua casa. Fora dele, leva de volta ao último lugar em que você caçava, na mesma célula. Vale para qualquer jeito de sair: teleporte, portal, comando ou morte.</span>
		<span><b>Pontos</b>: clique para ir. Os nove primeiros também vão pelos números 1 a 9 com esta janela na frente, e cada um pode ter a sua tecla. Arraste para mudar a ordem (no toque, segure um instante antes).</span>
		<span><b>Onde parei</b>, no Editar, faz o ponto levar para a célula em que você estava ao sair daquele mapa.</span>
		<span><b>Roda</b>: os oito primeiros pontos em volta do ponteiro. Segure a tecla de abrir, aponte e solte; ou use a tecla da roda ou o botão, e toque no destino. No meio ou fora dela, só fecha.</span>
		<span><b>Casa</b>: escolha qual ponto é no ⋯ dele. Sem casa, a ida leva para o seu ponto de save.</span></div>
		<div class="acts"><button class="ui-btn pri" data-no>Entendi</button></div>`);
	f('[data-no]').addEventListener('click', () => closeDialog?.());
}

// ---------------------------------------------------------------- importar (#1716)
/** Os @warp dos macros do chat, com a tecla do macro. */
function macros() {
	const saved = Preferences.get('_MACRO_CMD', {}, 1.0), out = [];
	for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 0]) {
		const text = String(saved[`Num_${n}`] || '').trim(), m = /^[@#](?:warp|rura|mapmove)\s+([a-z0-9_-]+)(?:\.gat)?(?:[\s,]+(\d+)[\s,]+(\d+))?\s*$/i.exec(text);
		if (!m) continue;
		const hot = Hotkeys.get(`nat.Macro${n || 10}`), map = m[1].toLowerCase();
		out.push({ map, x: +m[2] || 0, y: +m[3] || 0, last: !m[2], note: `${hot?.key() ? `${Hotkeys.label(hot.key())} · ` : ''}${text}`, hot });
	}
	return out;
}
async function favourites() {
	const text = String(await askAny('atlasui', 'data', 12000));
	if (!text.startsWith('ok|')) throw Error(text.replace(/^err\|/, ''));
	const d = JSON.parse(text.slice(3)), titles = new Map(d.titles.map(([map, t]) => [map, t]));
	return d.favs.map(([map, , g]) => ({ map, x: 0, y: 0, last: true, name: titles.get(map) || '', g, note: map }));
}
async function importar() {
	const f = dialog(`<h3>Importar</h3><div class="imp"><div class="ui-empty">Lendo…</div></div><p>A tecla do macro passa para o ponto; o texto do macro continua lá. Favorito do Atlas não tem célula: a primeira visita grava.</p>
		<div class="acts"><button class="ui-btn" data-no>Cancelar</button><button class="ui-btn pri" data-ok disabled>Trazer marcados</button></div>`);
	const box = f('.imp'), all = [];
	f('[data-no]').addEventListener('click', () => closeDialog?.());
	const chat = macros();
	let favs = [], problem = '';
	try { favs = await favourites(); } catch (error) { problem = error.message; }
	if (!box.isConnected) return;
	const seen = new Set(V.pts.map(p => p.map)), section = (title, rows, empty) => {
		box.append(el('h4', '', title));
		if (!rows.length) box.append(el('div', 'ui-muted', empty));
		for (const r of rows) {
			const label = el('label', 'ui-check'), input = el('input'), had = seen.has(r.map);
			input.type = 'checkbox';
			input.checked = input.disabled = had;
			label.append(input, el('i'), el('b', '', r.name || V.nameOf(r.map)), el('small', '', had ? 'já gravado' : r.note));
			box.append(label);
			if (!had) all.push([input, r]);
		}
	};
	box.replaceChildren();
	section('Macros do chat', chat, 'Nenhum macro com @warp.');
	chat.forEach(r => seen.add(r.map));
	section('Favoritos do Atlas', favs, problem ? `Não consegui ler o Atlas: ${problem}` : 'Nenhum favorito no Atlas.');
	const ok = f('[data-ok]'), count = () => { ok.disabled = !all.some(([i]) => i.checked); };
	box.addEventListener('change', count);
	ok.addEventListener('click', async () => {
		const chosen = all.filter(([i]) => i.checked).map(([, r]) => r);
		ok.disabled = true;
		try {   // as medidas antes: só com elas se sabe o que é cidade (a primeira vira a casa) e o que não existe mais
			const d = JSON.parse(await request(`estado ${chosen.map(r => r.map).join(',')}`));
			for (const [map, w, h, wild, exists] of d.d) V.dims.set(map, { w, h, wild: !!wild, ok: !!exists });
		} catch (error) { V.say(error.message, 'bad'); count(); return; }
		const good = chosen.filter(r => V.dims.get(r.map)?.ok);
		for (const r of good) {
			if (V.full()) break;
			const key = r.hot?.key() || null;
			if (key) r.hot.set(null);
			V.add({ ...r, key });
		}
		closeDialog?.();
		V.commit();
		const lost = chosen.length - good.length;
		V.say(`Pontos trazidos: ${good.length}${lost ? `. Fora do servidor: ${lost}` : ''}.`, lost ? 'warn' : 'ok');
	});
}

// ---------------------------------------------------------------- ciclo de vida
let askAny = () => Promise.reject(Error('Ponte com o servidor indisponível.'));
win.setTransport = fn => { askAny = fn; V.setTransport(fn); };
win.open = function () { keepOpen = true; Roda.close(); if (!this.__active) this.append(); this.focus?.(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };

win.init = function () {
	const r = this.getRoot();
	this._host.style.left = `${prefs.x || Math.max(10, (window.innerWidth - 800) / 2)}px`;
	this._host.style.top = `${prefs.y || Math.max(10, (window.innerHeight - 644) / 2)}px`;
	this.draggable('.ui-win-title');
	r.querySelector('.vg-close').addEventListener('click', () => this.close());
	r.querySelector('.vg-help').addEventListener('click', help);
	r.querySelector('.vg-wheel').addEventListener('click', wheelInMiddle);
	r.querySelector('.vg-back').addEventListener('click', () => V.back());
	r.querySelector('.vg-import').addEventListener('click', importar);
	r.querySelector('.vg-keys').addEventListener('click', keysDialog);
	for (const [cls, key] of [['.vg-bot', 'bot'], ['.vg-pill', 'pill'], ['.vg-autoclose', 'close']]) r.querySelector(cls).addEventListener('change', e => { V.pref[key] = e.target.checked; V.savePref(); });
	r.querySelector('.vg-tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.dataset.tab !== tab) { tab = b.dataset.tab; r.querySelector('.vg-list').scrollTop = 0; draw(); } });
	r.querySelector('.vg-chips').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { group = b.dataset.group; draw(); } });
	let typing = 0;
	r.querySelector('.vg-q').addEventListener('input', e => { clearTimeout(typing); typing = setTimeout(() => { query = fold(e.target.value.trim()); if (win.__active) drawList(); }, 120); });
	const list = r.querySelector('.vg-list');
	sorter = DragSort.attach(list, { item: '.pt[data-id]', layer: () => r.querySelector('#ViagemWindow'), skip: '.more', drop: sorted });
	list.addEventListener('click', e => {
		if (sorter.moved()) return;
		if (e.target.closest('.vg-retry')) { V.failed = ''; V.load(); draw(); return; }
		if (e.target.closest('.pt.add')) { saveHere(); return; }
		const c = e.target.closest('.pt'), row = e.target.closest('.tr');
		if (c) { const p = V.pts.find(o => o.id === c.dataset.id); if (p) { if (e.target.closest('.more')) menu(p, e.clientX, e.clientY); else V.go(p); } } else if (row) {
			const t = V.trail[row.dataset.i], b = e.target.closest('button');
			if (!b) V.goCell(t.map, t.x, t.y);
			else if (!V.full()) { const p = V.add({ map: t.map, x: t.x, y: t.y, g: V.groups.find(g => (t.wild ? /farm/i : /npc|cidade/i).test(g.n))?.id || 0 }); V.commit(); edit(p, true); }
		}
	});
	list.addEventListener('contextmenu', e => { e.preventDefault(); const c = e.target.closest('.pt[data-id]'), p = c && V.pts.find(o => o.id === c.dataset.id); if (p && !sorter.active()) menu(p, e.clientX, e.clientY); });
	r.addEventListener('keydown', e => {
		if (e.target.classList?.contains('vg-q') && e.key === 'Enter') shown[0]?.();
		if (e.target.matches?.('input, select') && e.key !== 'Escape') e.stopPropagation();
	});
	resizer = WinResize.attach(this, { box: () => r.querySelector('#ViagemWindow'), prefs, min: { w: 720, h: 420 } });
};
win.onAppend = function () { resizer?.apply(); draw(); V.load(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (sorter?.cancel()) return false;
	if (closeDialog) closeDialog(); else this.close();
	return false;
};
win.onRemove = function () {
	sorter?.cancel();
	closeDialog?.();
	prefs.x = this._host.offsetLeft;
	prefs.y = this._host.offsetTop;
	prefs.save?.();
};
V.onChange(() => { if (win.__active && !sorter?.active()) draw(); });
window.addEventListener('ro-hotkey-changed', () => { if (win.__active && !closeDialog) draw(); });

icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
icon.onAppend = function () { V.entered(); if (keepOpen && !win.__active) win.open(); };
export const viagemIcon = UIManager.addComponent(icon);

// ---------------------------------------------------------------- teclas
export function wheelOrWindow(stay, point) { if (win.__active) win.close(); if (!Roda.open(stay, point)) { win.open(); V.say('A roda mostra os seus pontos: grave o primeiro.', 'warn'); } }
const wheelInMiddle = () => wheelOrWindow(true, [window.innerWidth / 2, window.innerHeight / 2]);
const inMap = () => icon.__active;
Hotkeys.register({
	id: 'viagem.open', label: 'Abrir a Viagem (segurar: roda)', module: 'Viagem', group: 'midgard', icon: viagemIcon, default: { code: 'KeyT' }, when: inMap,
	run: event => {
		if (Roda.shown()) Roda.close();
		else if (win.__active) win.close();
		else press(event, { tap: () => win.open(), hold: () => wheelOrWindow(false), up: () => { if (Roda.shown()) Roda.release(); } });
	},
});
Hotkeys.register({ id: 'viagem.roda', label: 'Abrir a roda da Viagem', module: 'Viagem', group: 'midgard', default: { code: 'KeyT', shift: true }, when: inMap, run: () => { if (Roda.shown()) Roda.close(); else wheelOrWindow(true); } });
Hotkeys.register({ id: 'viagem.volta', label: 'Ida e volta ao farm', module: 'Viagem', group: 'midgard', default: { code: 'KeyZ' }, when: inMap, run: () => { Roda.close(); V.back(); } });
Hotkeys.register({ id: 'viagem.gravar', label: 'Gravar onde estou na Viagem', module: 'Viagem', group: 'midgard', default: null, when: inMap, run: saveHere });
for (let n = 1; n <= 9; n++) for (const code of [`Digit${n}`, `Numpad${n}`]) {
	Hotkeys.register({ id: `viagem.n.${code}`, label: `Ponto ${n} da Viagem`, module: 'Viagem', group: 'midgard', scope: 'window:ViagemWindow', hidden: true, silent: true, default: { code },
		when: () => win.__active && !closeDialog, run: () => { const p = V.pts[n - 1]; if (p) V.go(p); } });
}
globalThis.__viagemWindow = win;
export default UIManager.addComponent(win);
