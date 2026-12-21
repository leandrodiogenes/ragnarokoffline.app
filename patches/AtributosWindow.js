/**
 * Janela Atributos (#104): entra no lugar da Status nativa (WinStatsV2), com o mesmo contrato
 * (update, toggle, embed/unembed/isEmbedded, onRequestUpdate). Alt+A, janela básica, Equipamento e controle abrem esta.
 * Valores principais vêm dos pacotes normais (update); os escondidos, do @statui (attributes.hpp).
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';   // #1016: bordas e cantos
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import DB from 'DB/DBManager.js';
import MonsterTable from 'DB/Monsters/MonsterTable.js';
import { el, fmt, mobName, screenToast } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { POWERS } from 'UI/Components/LegadoWindow/LegadoPoderes.js';
import { createPanels } from './AtributosAbas.js';
import { BASE, TRAITS, TABS, build, canAdd, costOf, minOf, missingText, search, sourcesOf, statRowOf } from './AtributosConta.js';
import html from './AtributosWindow.html?raw';
import css from './AtributosWindow.css?raw';

const win = new GUIComponent('AtributosWindow', css);
win.render = () => html;
const prefs = Preferences.get('AtributosWindow', { x: 120, y: 120, show: false, compact: false, tab: 'Resumo' }, 1.0);
const WIDTH = 1180, HEIGHT = 590, DRAWER = 300;   // tamanho padrão e mínimo (sem a barra de título); largura da gaveta
if (prefs.tab === 'Presets') prefs.tab = 'Resumo';

let ask = null, data = null, error = '', who = null;
let v = {}, goal = null, sending = false, selected = '';   // goal: valores pedidos que o servidor ainda não confirmou
let origin = null, wanted = null, tracing = false;   // { key, list | error } da linha escolhida; linha a pedir; pedido em andamento
const GAP = 400;                   // ms entre pedidos quando o servidor recalcula sem parar (combate)
let busy = false, again = false, timer = 0, frame = 0, asked = 0;
let anchor = null, observer = null;

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
const visible = () => win.__active && win._host.style.display !== 'none';
const isCompact = () => Boolean(anchor) || prefs.compact;
const btn = (text, click, cls = '') => { const b = el('button', cls, text); b.addEventListener('click', click); return b; };
const num = key => Number(v[key]) || 0;
const skillName = id => DB.getSkillName(id) || `Habilidade #${id}`;
/** Peça vestida pelo índice. Sem import: Equipamento, Mochila e ItemSlot importam esta janela, direta ou indiretamente. */
const worn = (index, id) => { let item = null; try { item = index ? UIManager.getComponent('Equipment').getWorn(index) : null; } catch (_e) { /* ainda não montado */ } return item?.ITID === id ? item : null; };
const itemName = (id, index) => globalThis.__itemTooltip?.itemName(worn(index, id) || id) || `Item #${id}`;

// ---------------------------------------------------------------- servidor
/** Um pedido por vez. */
async function refresh() {
	clearTimeout(timer); timer = 0;
	if (!visible() || !ask) return;
	if (busy) { again = true; return; }
	busy = true; asked = Date.now();
	const gid = Session.GID;
	try {
		const text = String(await ask('statui', 'get', 8000)), cut = text.indexOf('|');
		if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
		const got = JSON.parse(text.slice(cut + 1));
		if (gid === Session.GID) { data = got; error = ''; if (selected) wanted = selected; if (!isCompact()) panels.load(prefs.tab); }
	} catch (e) { if (gid === Session.GID) { error = e.message; later(5000); } }
	busy = false;
	if (again) { again = false; later(100); }
	redraw();
}
const partsOf = row => row.parts || (row.from ? [row.from] : []);
/** "De onde vem" da linha escolhida. "wait" = o servidor adiou o recálculo: tenta de novo, mantendo a lista na tela. */
async function trace() {
	const row = wanted && rowOf(wanted);
	if (tracing || !ask || !visible() || isCompact()) return;
	wanted = null;
	const parts = row ? partsOf(row) : [];
	if (!parts.length) return;
	tracing = true;
	try {
		const lists = [];
		let state = 'ok';
		for (const { name, subs, extra } of parts) {
			const text = String(await ask('statui', `from ${name} ${subs} ${extra}`, 8000)), cut = text.indexOf('|');
			state = text.slice(0, cut);
			if (state === 'wait') break;
			if (state !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
			lists.push(JSON.parse(text.slice(cut + 1)));
		}
		if (state === 'ok') origin = { key: row.key, lists };
		else setTimeout(() => { if (selected === row.key) { wanted = wanted || selected; redraw(); } }, 500);
	} catch (e) { if (origin?.key !== row.key) origin = { key: row.key, error: e.message }; }
	tracing = false;
	redraw();
}
function later(ms) { if (!timer) timer = setTimeout(refresh, ms); }
win.setTransport = fn => { ask = fn; if (visible()) later(500); };
/** "changed": o servidor recalculou (troca de item, buff, ponto). Pede na hora; mudanças seguidas respeitam o GAP. */
win.serverEvent = text => { if (text === 'changed' && visible() && !isCompact()) later(Math.max(0, asked + GAP - Date.now())); };

// ---------------------------------------------------------------- pontos
const ALL = [...BASE, ...TRAITS];
const val = s => goal?.[s.key] ?? num(s.key);
const values = () => ALL.map(val);
const left = k => num(k ? 'trait_point' : 'statuspoint') + (k ? TRAITS : BASE).reduce((sum, s) => sum + costOf(s, minOf(s), num(s.key) - minOf(s), Session.isRenewal) - costOf(s, minOf(s), val(s) - minOf(s), Session.isRenewal), 0);
const mayAdd = (s, k) => canAdd(s, val(s), 0, left(k), val(s) === num(s.key) ? num(`${s.key}3`) : 1, data?.cap, Session.isRenewal);
const mayDrop = s => val(s) > minOf(s);
let sayTimer = 0;
/** Rodapé e, se for resultado de ação, aviso no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela"). */
function say(text, tone = '') {
	const box = $('.at-message');
	box.textContent = text; box.className = `at-message ${tone}`;
	clearTimeout(sayTimer);
	// Preset trocado pelo atalho com a janela fechada ou compacta: avisa na tela.
	if (text && (!visible() || isCompact())) screenToast({ icon: '◆', title: 'Atributos', text });
	else UiTheme.winResult(win, text, tone);
	if (text) sayTimer = setTimeout(() => say(''), 6000);
}
async function request(line) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask('statui', line, 8000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1));
}
/** Cada clique vale na hora. Cliques seguidos se juntam: vai um pedido por vez, sempre com o valor mais novo. */
async function send(done = '', slot = -1) {
	if (sending) return;
	sending = true;
	const gid = Session.GID;
	try {
		for (let last = ''; gid === Session.GID && goal && last !== values().join();) { last = values().join(); const sent = values(); await request(`set ${last}${slot >= 0 ? ` ${slot}` : ''}`); panels.changed(sent, slot); slot = -1; }
		if (done) say(done, 'good');
	} catch (e) { say(e.message, 'error'); }
	goal = null; sending = false;
	redraw();
}
function change(s, k, delta, event) {
	for (let n = event.shiftKey ? 10 : 1; n > 0 && (delta < 0 ? mayDrop(s) : mayAdd(s, k)); n--) goal = { ...goal, [s.key]: val(s) + delta };
	if (goal) send();
	redraw();
}
const panels = createPanels({
	request, values, say, redraw: () => redraw(), skillName: id => DB.getSkillName(id), prefs,
	dialog: () => $('.at-over'), build: (x, d) => build(x, d, skillName, mobName, Session.isRenewal),
	open: tab => visible() && (!tab || (!isCompact() && prefs.tab === tab)),
	active: () => win.__active,   // atalhos dos presets: no mapa, mesmo com a janela fechada
	missing: want => missingText(values(), want, [left(0), left(1)], data?.cap, Session.isRenewal),
	apply: p => { if (sending) return false; goal = Object.fromEntries(ALL.map((s, i) => [s.key, p.values[i]])); send(`Preset "${p.name}" aplicado.`, p.slot); redraw(); return true; }
});
/** A gaveta abre para a esquerda: o resto da janela fica onde está. */
function toggleDrawer() {
	prefs.drawer = !prefs.drawer; prefs.save?.();
	win._host.style.left = `${Math.max(0, (parseInt(win._host.style.left, 10) || 0) + (prefs.drawer ? -DRAWER : DRAWER))}px`;
	draw();
	win._fixPositionOverflow();
	if (prefs.drawer) panels.load(prefs.tab);
}
function openTab(tab) { prefs.tab = tab; prefs.save?.(); $('.at-search').value = ''; draw(); panels.load(tab); }

// ---------------------------------------------------------------- desenho
/** Com o botão do mouse apertado não redesenha: trocar o botão da tela no meio do clique perderia o clique. */
let held = false;
/** Com a lista de habilidades aberta também não: redesenhar a fecharia. */
function redraw() { if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (visible() && !held && !root().activeElement?.matches('select')) draw(); }); }
for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, () => { if (held) { held = false; setTimeout(redraw); } }, true);
function statRow(s, k) {
	const row = el('div', 'at-stat'), now = val(s), base = el('span', '', fmt(now)), bonus = num(`${s.key}2`);
	row.title = s.help;
	if (bonus) base.append(' ', el('small', '', `${bonus > 0 ? '+' : ''}${fmt(bonus)}`));
	const minus = btn('−', e => change(s, k, -1, e)), plus = btn('+', e => change(s, k, 1, e)), atMax = data?.cap ? now >= data.cap[s.cap] : !num(`${s.key}3`);
	minus.disabled = !mayDrop(s); plus.disabled = !mayAdd(s, k);
	minus.title = 'Tirar 1 ponto e receber o custo de volta. Com Shift: 10'; plus.title = 'Somar 1 ponto. Com Shift: 10';
	const cost = el('i', '', atMax ? 'máx' : fmt(costOf(s, now, 1, Session.isRenewal)));
	cost.title = 'Custo do próximo ponto';
	const label = btn(s.name, () => select(s.key), `at-name${selected === s.key ? ' on' : ''}`);
	row.append(label, base, el('span', 'at-total', fmt(now + bonus)), minus, plus, cost);
	return row;
}
function drawMini() {
	const cell = (s, k) => {
		const c = el('div', 'at-cell');
		c.title = s.help;
		c.append(el('span', '', s.name), el('b', '', fmt(val(s) + num(`${s.key}2`))));
		if (mayAdd(s, k)) c.append(btn('+', e => change(s, k, 1, e)));
		return c;
	};
	const plain = (name, value, wide) => { const c = el('div', 'at-cell two'); c.append(el('span', '', name), el('b', '', value)); if (wide) c.style.gridColumn = '1 / -1'; return c; };
	const head = el('h4', '', 'Pontos'), grid = el('div', 'at-grid'), foot = el('div', 'at-foot'), right = el('span'), re = Session.isRenewal;
	right.append(el('b', '', fmt(left(0))), ...(re ? [' / ', el('b', '', fmt(left(1)))] : []));
	right.title = re ? 'Atributos / Talentos' : 'Atributos';
	head.append(right);
	BASE.forEach((s, i) => grid.append(cell(s, 0), ...(re ? [cell(TRAITS[i], 1)] : [])));
	grid.append(plain('ATK', `${fmt(num('atak'))} + ${fmt(num('atak2'))}`, true), plain('DEF', `${fmt(num('def'))} + ${fmt(num('def2'))}`, true));
	for (const [name, key] of [...(re ? [['P.Atk', 'patk']] : [['Esquiva', 'flee']]), ['ASPD', 'aspd'], ['Crítico', 'critical'], ['Precisão', 'hit']]) grid.append(plain(name, fmt(num(key))));
	foot.append(btn('Abrir completa', openFull));
	$('.at-mini').replaceChildren(head, grid, foot);
}
function select(key) { selected = wanted = key; draw(); }
let tabs = {};
const rowOf = key => { const s = [...BASE, ...TRAITS].find(x => x.key === key); return s ? statRowOf(s, v) : Object.values(tabs).flat().flatMap(c => c.rows || []).find(r => r.key === key); };
function sourceNode(s) {
	const box = el('div', 'at-source'), text = el('div', 'at-text');
	// Conjunto: uma fileira com todas as peças, para não parecer que o bônus é só da primeira.
	if (s.set && globalThis.__itemSlot) {
		const row = el('div', 'at-set');
		row.append(...s.set.map(id => globalThis.__itemSlot.create(id, { count: 0 })));
		box.classList.add('wrap');
		box.append(row);
	} else if (s.item && globalThis.__itemSlot) box.append(globalThis.__itemSlot.create(worn(s.index, s.item) || s.item, { count: 0 }));
	text.append(s.title, el('small', '', s.note));
	box.append(text, el('b', '', s.value));
	return box;
}
function originNodes(row) {
	const parts = partsOf(row), lists = origin?.key === row.key ? origin.lists : null, steps = row.steps ? [el('h4', '', 'Como chega nesse valor'), ...row.steps.map(([title, note, value]) => sourceNode({ title, note, value }))] : [];
	if (!parts.length) return steps;
	const nodes = lists?.length === parts.length ? parts.flatMap((from, i) => sourcesOf(from, lists[i], itemName, skillName, n => POWERS[n]?.[0] || 'Poder')).map(sourceNode) : [];
	return [...steps, el('h4', '', 'De onde vem'), ...(nodes.length ? nodes : [el('p', '', lists ? 'Nada de itens ou bônus. Vem dos seus atributos, habilidades e buffs.' : origin?.key === row.key ? `Não consegui ler: ${origin.error}` : 'Lendo…')]),
		...(nodes.length && !row.parts && row.from.raw === undefined && row.from.text(1) !== 'Sim' ? [el('p', '', 'O resto vem dos seus atributos, habilidades e buffs.')] : [])];
}
function rowNode(r) {
	const b = el('button', `at-row${r.key === selected ? ' on' : ''}`), value = el('b', r.hidden ? 'new' : '');
	if (r.note) value.append(el('em', '', r.note), ' ');
	value.append(r.value);
	b.append(el('span', '', r.label), value);
	b.addEventListener('click', () => select(r.key));
	return b;
}
/** Só refaz o painel quando algo mudou: refazer sempre piscaria os ícones e o tooltip durante o combate. */
function drawInfo() {
	const row = selected && rowOf(selected), info = $('.at-info'), look = JSON.stringify([selected, row?.label, row?.value, row?.help, row?.from?.raw, row?.steps, row && partsOf(row).map(p => p.raw), origin?.key === selected ? origin : 0]);
	if (info.dataset.look === look) return;
	const top = info.dataset.key === selected ? info.scrollTop : 0;
	if (info.matches(':hover')) globalThis.__itemTooltip?.hide?.();
	$('.at-detail').replaceChildren(...(row ? [el('h3', '', row.label), el('div', 'at-value', row.value), ...[].concat(row.help || []).map(t => el('p', '', t)), ...originNodes(row)]
		: [el('h3', '', 'Detalhes'), el('p', '', 'Clique num valor, ou no nome de um atributo, para ver o que ele faz e de onde vem.'), el('p', '', 'Em dourado: o que a janela antiga não mostrava.')]));
	info.dataset.look = look; info.dataset.key = selected; info.scrollTop = top;
}
function drawFull() {
	const e = Session.Entity;
	$('.at-who').replaceChildren(e?.display?.name || '', el('small', '', [MonsterTable[e?.job] || '', `Base ${e?.clevel || 0}`, `Job ${e?.joblevel || 0}`, v.guildname].filter(Boolean).join(' · ')));
	$('.at-p0').textContent = fmt(left(0)); $('.at-p1').textContent = fmt(left(1));
	$('.at-s0').replaceChildren(...BASE.map(s => statRow(s, 0)));
	$('.at-s1').replaceChildren(...TRAITS.map(s => statRow(s, 1)));
	$('.at-traits').style.display = Session.isRenewal ? '' : 'none';

	const query = $('.at-search').value.trim(), all = tabs = build(v, data, skillName, mobName, Session.isRenewal), where = query ? `?${query}` : prefs.tab;
	root().querySelectorAll('.at-tabs button').forEach(b => b.classList.toggle('on', !query && b.textContent === prefs.tab));
	$('.at-presets').textContent = prefs.drawer ? '« Esconder presets' : '» Presets';
	if (prefs.drawer) { const panel = panels.draw('Presets'); if (!panel.parentNode) $('.at-drawer').append(panel); }
	const solo = !query && panels.has(prefs.tab);
	$('.at-main').classList.toggle('solo', solo);
	if (solo) {
		const panel = panels.draw(prefs.tab), body = $('.at-body');
		body.className = 'at-body';
		if (panel.parentNode !== body) body.replaceChildren(panel);
		$('.at-cards').dataset.where = where;
		return;
	}
	const cards = query ? [{ title: 'Resultado', rows: search(all, query) }] : all[prefs.tab] || all.Resumo, box = $('.at-cards'), top = box.dataset.where === where ? box.scrollTop : 0;
	const out = cards.filter(c => c.steps || c.rows.length).map(c => {
		const card = el('div', `at-card${c.steps || query ? ' wide' : ''}`), steps = el('div', 'at-steps');
		if (c.steps) steps.append(...c.steps.map((t, i) => el('span', '', `${i + 1}. ${t}`)));
		card.append(el('h3', '', c.title), ...(c.steps ? [steps] : c.rows.map(rowNode)));
		return card;
	});
	if (data && !query && prefs.tab === 'Magia') out.splice(2, 0, panels.castCard());
	if (!data) out.push(el('div', 'at-empty', error ? `Não consegui ler os bônus: ${error}` : 'Lendo os bônus…'));
	else if (!out.length) out.push(el('div', 'at-empty', query ? 'Nenhum atributo encontrado.' : 'Nenhum bônus deste tipo agora.'));
	// A barra de rolagem do jogo mora dentro de quem rola (.at-cards, .at-info): troque só o conteúdo.
	$('.at-body').className = 'at-body at-cols';
	$('.at-body').replaceChildren(...out);
	box.dataset.where = where; box.scrollTop = top;
	drawInfo();
	if (wanted) trace();
}
/**
 * Tamanho (WinResize, #1016). prefs.w = largura sem a gaveta de presets, prefs.h = altura do corpo (.at-full, sem o título);
 * 0 = padrão (WIDTH x HEIGHT, que também é o mínimo). Os prefs não mudaram de sentido: o `size` do WinResize converte o
 * tamanho da janela inteira para eles. A compacta (e a presa ao Equipamento) não muda de tamanho: as pegas somem no CSS.
 */
const MIN = { w: WIDTH, h: HEIGHT };   // da janela inteira: ganha a gaveta e o título no applySize
const titleH = () => $('.at-title')?.offsetHeight || 0;
function applySize() {
	const extra = prefs.drawer ? DRAWER : 0;
	MIN.w = WIDTH + extra;
	MIN.h = HEIGHT + titleH();
	win._host.style.width = isCompact() ? '' : `${Math.max(WIDTH, prefs.w || 0) + extra}px`;
	$('.at-full').style.height = `${Math.max(HEIGHT, prefs.h || 0)}px`;
}
function initResize() {
	WinResize.attach(win, {
		box: () => $('#AtributosWindow'),
		min: MIN,
		// w/h = tamanho pedido da janela inteira (0 = voltar ao padrão)
		size: (w, h) => {
			if (isCompact()) return;
			// tamanho atual + a diferença pedida: título e bordas ficam fora da conta (medir pelo offset somava a borda a cada passo)
			const box = $('#AtributosWindow'), full = $('.at-full');
			prefs.w = w ? Math.round(Math.max(WIDTH, (prefs.w || WIDTH) + (w - box.offsetWidth))) : 0;
			prefs.h = h ? Math.round(Math.max(HEIGHT, (parseFloat(full.style.height) || full.offsetHeight) + (h - box.offsetHeight))) : 0;
			applySize();
		},
		onEnd: () => { prefs.save?.(); redraw(); },
	});
}
function draw() {
	win._host.classList.toggle('compact', isCompact());
	win._host.classList.toggle('embed', Boolean(anchor));
	win._host.classList.toggle('drawer', Boolean(prefs.drawer) && !isCompact());
	applySize();
	$('.at-mode').textContent = isCompact() ? 'Completa' : 'Compacta';
	if (isCompact()) drawMini(); else drawFull();
}

// ---------------------------------------------------------------- janela
function show() {
	win._host.style.display = '';
	draw();
	win._fixPositionOverflow();
	refresh();
}
function setCompact(on) { prefs.compact = on; prefs.save?.(); show(); }
function openFull() {
	if (anchor) win.unembed();
	setCompact(false);
	win.focus();
}
function place() { win._host.style.left = `${Math.max(0, prefs.x)}px`; win._host.style.top = `${Math.max(0, prefs.y)}px`; }
/** Guarda o lugar da janela solta; presa ao Equipamento, o lugar é o dele. */
function remember() { if (!anchor) { prefs.x = parseInt(win._host.style.left, 10) || 0; prefs.y = parseInt(win._host.style.top, 10) || 0; } }

win.init = function () {
	this.draggable('.titlebar');
	root().addEventListener('pointerdown', () => { held = true; }, true);
	root().querySelectorAll('.at-title button').forEach(b => b.addEventListener('mousedown', event => event.stopImmediatePropagation()));
	$('.at-close').addEventListener('click', () => this.toggle());
	$('.at-mode').addEventListener('click', () => setCompact(!prefs.compact));
	$('.at-presets').addEventListener('click', toggleDrawer);
	initResize();
	// a busca fica dentro da caixa do kit (label.ui-search, #555): as abas entram antes da caixa, não do input
	const searchBox = $('.at-search').closest('.ui-search') || $('.at-search');
	for (const tab of TABS) $('.at-tabs').insertBefore(btn(tab, () => openTab(tab)), searchBox);
	$('.at-search').addEventListener('input', redraw);
};
win.toggle = function () {
	if (anchor) { this.unembed(); return; }
	if (this._host.style.display === 'none') { show(); this.focus(); }
	else { remember(); panels.close(); this._host.style.display = 'none'; }
};
win.embed = function (host) {
	if (!this.__loaded) this.prepare();
	if (!this._host.parentNode) document.body.appendChild(this._host);
	if (visible()) remember();
	observer?.disconnect();
	anchor = host;
	const follow = () => { const r = host.getBoundingClientRect(); this._host.style.left = `${r.left}px`; this._host.style.top = `${r.top + r.height}px`; };
	follow();
	observer = new MutationObserver(follow);
	observer.observe(host, { attributes: true, attributeFilter: ['style'] });
	this._host.style.display = '';
	draw();
	if (!data) later(500);
};
win.unembed = function () {
	observer?.disconnect(); observer = null; anchor = null;
	this._host.style.display = 'none';
	place();
};
win.isEmbedded = () => anchor !== null;
const fixPosition = win._fixPositionOverflow;
win._fixPositionOverflow = function () { if (!anchor) fixPosition.call(this); };
/** Atalhos dos presets: registrados no hub pelo AtributosAbas (#572). */
/** Esc (EscapeRouter): primeiro o diálogo de comparação. */
win.escapeAction = function () { if (!panels.escape()) this.toggle(); };
win.onShortCut = function (key) { if (key.cmd === 'TOGGLE') this.toggle(); };
win.onAppend = function () {
	if (who !== Session.GID) { who = Session.GID; data = null; error = ''; selected = ''; origin = wanted = goal = null; panels.reset(); }
	if (!anchor) {
		place();
		if (!prefs.show) { this._host.style.display = 'none'; return; }
	}
	draw();
	later(2500);   // pedido enviado durante a troca de mapa se perde
};
win.onRemove = function () {
	clearTimeout(timer); timer = 0; panels.stopKeys();
	if (!anchor) {
		if (this._host.style.display !== 'none') remember();
		prefs.show = this._host.style.display !== 'none';
	}
	prefs.save?.();
};
/** Como na janela nativa: str = valor base, str2 = bônus, str3 = custo do próximo ponto. */
win.update = function (type, value) {
	const now = type === 'aspd' ? Math.floor(200 - value / 10) : value;
	if (v[type] === now) return;
	v[type] = now;
	redraw();
};
/** Valor atual de um atributo (hit, flee, ...): o tooltip de monstro usa (#371), mesmo com a janela fechada. */
win.stat = key => num(key);
/** Contrato da janela nativa; aqui os pontos vão pelo @statui set. */
win.onRequestUpdate = function (/* id, quantidade */) {};

export default UIManager.addComponent(win);
