/**
 * Janela Atributos (#104): entra no lugar da Status nativa (WinStatsV2), com o mesmo contrato
 * (update, toggle, embed/unembed/isEmbedded, onRequestUpdate). Alt+A, janela básica, Equipamento e controle abrem esta.
 * Valores principais vêm dos pacotes normais (update); os escondidos, do @statui (attributes.hpp).
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import DB from 'DB/DBManager.js';
import MonsterTable from 'DB/Monsters/MonsterTable.js';
import { el, fmt, mobName } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { BASE, TRAITS, TABS, build, canAdd, costOf, search } from './AtributosConta.js';
import html from './AtributosWindow.html?raw';
import css from './AtributosWindow.css?raw';

const win = new GUIComponent('AtributosWindow', css);
win.render = () => html;
const prefs = Preferences.get('AtributosWindow', { x: 120, y: 120, show: false, compact: false, tab: 'Resumo' }, 1.0);

let ask = null, data = null, error = '', who = null;
let v = {}, add = {}, selected = '';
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
		if (gid === Session.GID) { data = got; error = ''; }
	} catch (e) { if (gid === Session.GID) { error = e.message; later(5000); } }
	busy = false;
	if (again) { again = false; later(100); }
	redraw();
}
function later(ms) { if (!timer) timer = setTimeout(refresh, ms); }
win.setTransport = fn => { ask = fn; if (visible()) later(500); };
/** "changed": o servidor recalculou (troca de item, buff, ponto). Pede na hora; mudanças seguidas respeitam o GAP. */
win.serverEvent = text => { if (text === 'changed' && visible() && !isCompact()) later(Math.max(0, asked + GAP - Date.now())); };

// ---------------------------------------------------------------- pontos
const points = k => num(k ? 'trait_point' : 'statuspoint');
const spent = list => list.reduce((sum, s) => sum + costOf(s, num(s.key), add[s.key] || 0, Session.isRenewal), 0);
const left = k => points(k) - spent(k ? TRAITS : BASE);
const mayAdd = (s, k) => canAdd(s, num(s.key), add[s.key] || 0, left(k), num(`${s.key}3`), data?.cap, Session.isRenewal);
function change(s, k, delta, event) {
	for (let n = event.shiftKey ? 10 : 1; n > 0 && (delta < 0 ? add[s.key] > 0 : mayAdd(s, k)); n--) add[s.key] = (add[s.key] || 0) + delta;
	redraw();
}
const pending = () => Object.values(add).some(n => n > 0);
function undo() { add = {}; redraw(); }
function apply() {
	const list = [...BASE, ...TRAITS].filter(s => add[s.key] > 0).map(s => [s.id, add[s.key]]);
	add = {};
	for (const [id, n] of list) win.onRequestUpdate(id, n);
	redraw();
}

// ---------------------------------------------------------------- desenho
/** Com o botão do mouse apertado não redesenha: trocar o botão da tela no meio do clique perderia o clique. */
let held = false;
function redraw() { if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (visible() && !held) draw(); }); }
for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, () => { if (held) { held = false; setTimeout(redraw); } }, true);
function statRow(s, k) {
	const row = el('div', 'at-stat'), base = el('span', '', fmt(num(s.key))), n = add[s.key] || 0, bonus = num(`${s.key}2`);
	row.title = s.help;
	if (n) base.append(' ', el('span', 'at-add', `+${n}`));
	if (bonus) base.append(' ', el('small', '', `${bonus > 0 ? '+' : ''}${fmt(bonus)}`));
	const minus = btn('−', e => change(s, k, -1, e)), plus = btn('+', e => change(s, k, 1, e)), atMax = !num(`${s.key}3`) || (data?.cap && num(s.key) + n >= data.cap[s.cap]);
	minus.disabled = !n; plus.disabled = !mayAdd(s, k);
	minus.title = plus.title = 'Com Shift: 10 de uma vez';
	const cost = el('i', '', atMax ? 'máx' : fmt(costOf(s, num(s.key) + n, 1, Session.isRenewal)));
	cost.title = 'Custo do próximo ponto';
	row.append(el('b', '', s.name), base, el('span', 'at-total', fmt(num(s.key) + n + bonus)), minus, plus, cost);
	return row;
}
function drawMini() {
	const cell = (s, k) => {
		const c = el('div', 'at-cell'), n = add[s.key] || 0;
		c.title = s.help;
		c.append(el('span', '', s.name), el('b', n ? 'at-add' : '', fmt(num(s.key) + n + num(`${s.key}2`))));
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
	foot.append(...(pending() ? [btn('Desfazer', undo), btn('Confirmar', apply, 'at-apply')] : [btn('Abrir completa', openFull)]));
	$('.at-mini').replaceChildren(head, grid, foot);
}
function rowNode(r) {
	const b = el('button', `at-row${r.key === selected ? ' on' : ''}`), value = el('b', r.hidden ? 'new' : '');
	if (r.note) value.append(el('em', '', r.note), ' ');
	value.append(r.value);
	b.append(el('span', '', r.label), value);
	b.addEventListener('click', () => { selected = r.key; draw(); });
	return b;
}
function drawFull() {
	const e = Session.Entity;
	$('.at-who').replaceChildren(e?.display?.name || '', el('small', '', [MonsterTable[e?.job] || '', `Base ${e?.clevel || 0}`, `Job ${e?.joblevel || 0}`, v.guildname].filter(Boolean).join(' · ')));
	$('.at-p0').textContent = fmt(left(0)); $('.at-p1').textContent = fmt(left(1));
	$('.at-s0').replaceChildren(...BASE.map(s => statRow(s, 0)));
	$('.at-s1').replaceChildren(...TRAITS.map(s => statRow(s, 1)));
	$('.at-traits').style.display = Session.isRenewal ? '' : 'none';
	$('.at-undo').disabled = $('.at-confirm .at-apply').disabled = !pending();

	const query = $('.at-search').value.trim(), all = build(v, data, skillName, mobName, Session.isRenewal), where = query ? `?${query}` : prefs.tab;
	root().querySelectorAll('.at-tabs button').forEach(b => b.classList.toggle('on', !query && b.textContent === prefs.tab));
	const cards = query ? [{ title: 'Resultado', rows: search(all, query) }] : all[prefs.tab] || all.Resumo, box = $('.at-cards'), top = box.dataset.where === where ? box.scrollTop : 0;
	const out = cards.filter(c => c.steps || c.rows.length).map(c => {
		const card = el('div', `at-card${c.steps || query ? ' wide' : ''}`), steps = el('div', 'at-steps');
		if (c.steps) steps.append(...c.steps.map((t, i) => el('span', '', `${i + 1}. ${t}`)));
		card.append(el('h3', '', c.title), ...(c.steps ? [steps] : c.rows.map(rowNode)));
		return card;
	});
	if (!data) out.push(el('div', 'at-empty', error ? `Não consegui ler os bônus: ${error}` : 'Lendo os bônus…'));
	else if (!out.length) out.push(el('div', 'at-empty', query ? 'Nenhum atributo encontrado.' : 'Nenhum bônus deste tipo agora.'));
	box.replaceChildren(...out);
	box.dataset.where = where; box.scrollTop = top;
	const row = Object.values(all).flat().flatMap(c => c.rows || []).find(r => r.key === selected);
	$('.at-info').replaceChildren(...(row ? [el('h3', '', row.label), el('div', 'at-value', row.value), ...[].concat(row.help || []).map(t => el('p', '', t))]
		: [el('h3', '', 'Detalhes'), el('p', '', 'Clique num valor para ver o que ele faz.'), el('p', '', 'Em dourado: o que a janela antiga não mostrava.')]));
}
function draw() {
	win._host.classList.toggle('compact', isCompact());
	win._host.classList.toggle('embed', Boolean(anchor));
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
	$('.at-undo').addEventListener('click', undo);
	$('.at-confirm .at-apply').addEventListener('click', apply);
	for (const tab of TABS) $('.at-tabs').insertBefore(btn(tab, () => { prefs.tab = tab; prefs.save?.(); $('.at-search').value = ''; draw(); }), $('.at-search'));
	$('.at-search').addEventListener('input', redraw);
};
win.toggle = function () {
	if (anchor) { this.unembed(); return; }
	if (this._host.style.display === 'none') { show(); this.focus(); }
	else { remember(); add = {}; this._host.style.display = 'none'; }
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
	observer?.disconnect(); observer = null; anchor = null; add = {};
	this._host.style.display = 'none';
	place();
};
win.isEmbedded = () => anchor !== null;
const fixPosition = win._fixPositionOverflow;
win._fixPositionOverflow = function () { if (!anchor) fixPosition.call(this); };
win.onShortCut = function (key) { if (key.cmd === 'TOGGLE') this.toggle(); };
win.onAppend = function () {
	if (who !== Session.GID) { who = Session.GID; data = null; error = ''; selected = ''; }
	if (!anchor) {
		place();
		if (!prefs.show) { this._host.style.display = 'none'; return; }
	}
	draw();
	later(2500);   // pedido enviado durante a troca de mapa se perde
};
win.onRemove = function () {
	clearTimeout(timer); timer = 0; add = {};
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
win.onRequestUpdate = function (/* id, quantidade */) {};

export default UIManager.addComponent(win);
