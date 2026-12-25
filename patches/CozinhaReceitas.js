/**
 * Admin das receitas da Cozinha (épico 81), só GM 99: criar receitas (com itens do jogo ou do Editor de itens) e mudar as que vieram
 * prontas. Protocolo rec/recset/recdel/rechist em cozinha.hpp; o servidor confere tudo de novo. Mesmo desenho do admin da Alquimia
 * (#1189): a CSS é a do AlquimiaReceitas.css.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import ItemPicker from 'UI/Components/ItemEditor/ItemPicker.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import css from 'UI/Components/AlquimiaWindow/AlquimiaReceitas.css?raw';
import { FAMILIES } from './CozinhaConta.js';
import { blank, checks, diff, read, write } from './CozinhaReceitaTexto.js';
import html from './CozinhaReceitas.html?raw';

const win = new GUIComponent('CozinhaReceitas', `${css.replaceAll('#AlquimiaReceitas', '#CozinhaReceitas').replace('--ui-mod: #6fae7c', '--ui-mod: #d08a4e')}\n.ar-top { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto auto; gap: 10px; align-items: center; height: 60px; padding: 0 12px; }\n.ar-top .ar-none { width: 40px; height: 40px; }\n${ItemPicker.CSS}`);
win.render = () => html;
const prefs = Preferences.get('CozinhaReceitas', { x: 220, y: 80, w: 0, h: 0, tab: 'own' }, 1.0);

let ask = null, keepOpen = false, resizer = null, busy = false, epoch = 0;
let own = [], game = [];              // salvas: { id, rec, ... }
let edit = blank(), base = blank();   // aberta e como está salva
let query = '', armed = 0, picker = null, picking = '', stale = false;
let want = null;   // receita que acabou de ser salva: abre na próxima leitura

const LIMIT = 12;
const root = () => win.getRoot();
const $ = s => root().querySelector(s);
const $$ = s => [...root().querySelectorAll(s)];
const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
const plain = id => ({ ITID: id, IsIdentified: 1 });
const nameOf = id => itemName(plain(id)) || `#${id}`;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const label = id => esc(nameOf(id));
const created = id => id >= 2900000 && id < 3000000;
const NO_STACK = new Set(['Weapon', 'Armor', 'Shadowgear', 'Petegg', 'Petarmor']);
const stacks = id => !NO_STACK.has(ItemMeta.get(id)?.type);
const sellOf = id => ItemMeta.sellPrice(id);
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const slot = id => id ? `<span class="islot" data-slot="${id}"></span>` : '<span class="ar-none">+</span>';
const fillSlots = box => box.querySelectorAll('[data-slot]').forEach(s => ItemSlot.fill(s, plain(+s.dataset.slot), { count: 0 }));
const toast = (text, tone = 'ok') => UiTheme.winToast(win, text, tone);
const dirty = () => write(edit) !== write(base);
const familyName = r => FAMILIES.find(f => f[0] === r.family)?.[1] || 'Especiais';

async function request(line) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask('cozui', line, 15000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '0');
}
async function refresh() {
	const mine = ++epoch;
	stale = false;
	try {
		const raw = await request('rec');
		if (mine !== epoch) return;
		own = raw.own.map(([id, text]) => ({ id, rec: read(text, { ...blank(), id }) }));
		game = raw.game.map(([id, first, text]) => {
			const start = read(first, { ...blank(), id, own: false });
			return { id, first: start, rec: text ? read(text, structuredClone(start)) : start, changed: !!text };
		});
		const id = want ?? edit.id, hit = find(id);
		if (hit && (want !== null || !dirty())) load(hit);
		else if (hit) base = structuredClone(hit.rec);   // mudança de outro GM: a sua fica na tela
		want = null;
	} catch (error) { toast(error.message, 'bad'); }
	draw();
}
const find = id => id ? (id >= 1000 ? own : game).find(r => r.id === id) : null;
function load(hit) { base = structuredClone(hit.rec); edit = structuredClone(hit.rec); armed = 0; }
const isNew = () => edit.id === null;
function choose(hit) {
	if (dirty()) { toast('Salve ou descarte as mudanças antes de abrir outra receita.', 'warn'); return; }
	if (hit) load(hit); else { base = blank(); edit = blank(); }
	draw();
}

// ---------------------------------------------------------------- desenho
function draw() { if (!win.__active) return; drawList(); drawForm(); drawSide(); }
function drawList() {
	const q = norm(query), box = $('.ar-list'), top = box.scrollTop;
	const hit = ({ rec }) => !q || [rec.item, rec.top, ...rec.mats.map(m => m[0])].some(id => id && norm(nameOf(id)).includes(q));
	$$('.ar-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === prefs.tab));
	$('.ar-n').textContent = `(${own.length})`;
	const edited = game.filter(r => r.changed).length;
	$('.ar-g').textContent = `(${edited} ${edited === 1 ? 'mudada' : 'mudadas'})`;
	const list = (prefs.tab === 'own' ? own : game).filter(hit).sort((a, b) => a.rec.level - b.rec.level || a.id - b.id);
	box.innerHTML = list.map(({ id, rec, changed }) => `<div class="ar-row${id === edit.id ? ' on' : ''}" data-id="${id}">${slot(rec.item)}<span class="nm"><b>${label(rec.item)}</b><small>nível ${rec.level} · ${familyName(rec)}</small></span>${
		rec.own || changed ? `<span class="ui-tag ${rec.on ? 'ok' : ''}">${!rec.on ? 'Desligada' : rec.own ? 'No jogo' : 'Mudada'}</span>` : ''}</div>`).join('') || `<div class="ui-empty">${q ? 'Nada encontrado.' : 'Nenhuma receita criada ainda.'}</div>`;
	fillSlots(box);
	box.scrollTop = top;
}
const NUM = { level: [1, 100], exp: [0, 5000], lo: [1, 999], hi: [1, 999], chance: [1, 1000], zeny: [0, 999999999], day: [0, 9999] };
function drawForm() {
	const r = edit, box = $('.ar-form'), top = box.querySelector('.ar-mats')?.scrollTop || 0;
	const field = (k, text, value = r[k], tip = '') => `<div class="ui-card ar-f" title="${tip}"><span>${text}</span><input class="ui-input" data-k="${k}" value="${value}"></div>`;
	box.innerHTML = `<div class="ui-card ar-prod">${slot(r.item)}<h3>${r.item ? label(r.item) : 'Escolha o prato'}</h3><button class="ui-btn sm" data-act="product">${r.item ? 'Trocar…' : 'Escolher…'}</button>
			<span class="line">Sai de <input class="ui-input" data-k="lo" inputmode="numeric" value="${r.lo}"> a <input class="ui-input" data-k="hi" inputmode="numeric" value="${r.hi}"> por vez</span><span class="ar-dim">${r.item ? `#${r.item}${created(r.item) ? ' · criado' : ''}` : ''}</span></div>
		<div class="ui-card ar-top">${slot(r.top)}<span><b>${r.top ? label(r.top) : 'Porção em dobro'}</b><br><small class="ar-dim">o que sai no capricho</small></span><button class="ui-btn sm" data-act="top">Escolher…</button><button class="ui-btn sm ghost" data-act="notop" ${r.top ? '' : 'disabled'}>Em dobro</button></div>
		<div class="ar-head"><b>Ingredientes por vez</b><span class="ar-dim">${r.mats.length} de ${LIMIT}</span><span class="grow"></span><button class="ui-btn sm" data-act="mats" ${r.mats.length < LIMIT ? '' : 'disabled'}>+ Adicionar ingredientes…</button></div>
		<div class="ar-mats">${r.mats.map(([id, n], k) => `<div class="ar-row">${slot(id)}<span class="nm"><span>${label(id)}</span><small>#${id}${created(id) ? ' · criado' : ''} · ${fmt(sellOf(id))} z no NPC</small></span><input class="ui-input" data-m="${k}" inputmode="numeric" value="${n}"><button class="ui-iconbtn" data-cut="${k}" title="Tirar">×</button></div>`).join('') || '<div class="ui-empty">Sem ingredientes ainda.</div>'}</div>
		<div class="ar-two">${field('level', 'Nível de Cozinha')}${field('chance', 'Dá certo em (%)', String(r.chance / 10).replace('.', ','), 'No nível da receita; sobe 2,5% por nível acima')}${field('exp', 'EXP (%)', r.exp, '100 é o normal do nível da receita')}
			<div class="ui-card ar-f"><span>Aparece em</span><span class="ui-select"><select data-k="family">${FAMILIES.map(([k, t]) => [k === 'esp' ? '' : k, t]).map(([k, t]) => `<option value="${k}" ${k === r.family ? 'selected' : ''}>${t}</option>`).join('')}</select></span></div>
			${field('zeny', 'Zeny por vez', fmt(r.zeny))}${field('day', 'Limite por dia (conta)', r.day, '0 = sem limite. Zera à meia-noite')}</div>`;
	fillSlots(box);
	box.querySelector('.ar-mats').scrollTop = top;
}
const context = () => ({ nameOf, sellOf, created, stacks, others: [...own, ...game].map(o => o.rec).filter(o => o.on && o.id !== edit.id) });
const wrong = () => checks(edit, context()).some(c => c[0] === 'bad');
function drawSide() {
	const list = checks(edit, context()), bad = list.some(c => c[0] === 'bad');
	$('.ar-checks').innerHTML = list.map(([k, t]) => `<p class="${k}"><i>${k === 'ok' ? '✓' : k === 'warn' ? '!' : '×'}</i><span>${esc(t)}</span></p>`).join('');
	const saved = !isNew(), hit = saved ? find(edit.id) : null, state = $('.ar-state'), change = dirty();
	state.textContent = !saved ? 'Rascunho' : !base.on ? 'Desligada' : base.own ? 'No jogo' : hit?.changed ? 'Mudada' : 'Original';
	state.className = `ui-tag ar-state ${saved && base.on ? 'ok' : ''}`;
	$('.ar-info').textContent = change ? 'Mudanças não salvas' : '';
	const off = (act, on, text) => { const b = $(`[data-act=${act}]`); b.disabled = !!on; if (text) b.textContent = text; };
	off('save', bad || !change || busy);
	off('undo', !change || busy);
	off('toggle', !saved || change || busy, base.on ? 'Desligar' : 'Pôr no jogo');
	off('hist', !saved);
	off('dup', !edit.item);
	off('del', !saved || busy || (!base.own && !hit?.changed), armed ? 'Clique de novo' : base.own || !saved ? 'Excluir' : 'Voltar à original');
}
const redraw = () => { drawForm(); drawSide(); };

// ---------------------------------------------------------------- ações
async function send(line, text) {
	if (busy) return null;
	busy = true;
	drawSide();
	let id = null;
	try { id = await request(line); toast(text); } catch (error) { toast(error.message, 'bad'); }
	busy = false;
	if (id !== null) { want = id; await refresh(); } else drawSide();
	return id;
}
const store = (r, text) => send(`recset ${r.id ?? 0} ${write(r)}`, text);
async function save() {
	const fresh = isNew();
	if (wrong()) { toast('Corrija o que está em vermelho na Conferência.', 'warn'); return; }
	if (fresh) prefs.tab = 'own';
	if (await store(edit, fresh ? 'Receita salva, ainda desligada. Clique em Pôr no jogo.' : base.on ? 'Receita salva; já vale para todos.' : 'Receita salva.') !== null) prefs.save?.();
}
async function remove() {
	if (!armed) { armed = setTimeout(() => { armed = 0; if (win.__active) drawSide(); }, 3000); drawSide(); return; }
	clearTimeout(armed); armed = 0;
	const mine = base.own, id = edit.id;
	busy = true;
	try {
		await request(`recdel ${id}`);
		toast(mine ? 'Receita excluída.' : 'Receita de volta à original.');
		if (mine) { base = blank(); edit = blank(); }
		busy = false;
		want = mine ? null : id;
		await refresh();
	} catch (error) { busy = false; toast(error.message, 'bad'); drawSide(); }
}
/** what: 'item' (o prato), 'top' (o caprichado) ou 'mats' (vários ingredientes). */
function pick(what) {
	const box = $('.ar-pick > .box'), one = what !== 'mats', used = new Set(edit.mats.map(m => m[0])), room = LIMIT - edit.mats.length;
	picking = what;
	box.innerHTML = `<h3>${what === 'item' ? 'O prato da receita' : what === 'top' ? 'O prato que sai no capricho' : `Adicionar ingredientes (cabem ${room})`}</h3>${ItemPicker.HTML}<div class="acts"><button class="ui-btn ghost" data-act="pick-close">Cancelar</button><button class="ui-btn pri" data-act="pick-ok" disabled>Usar</button></div>`;
	UiTheme.searchAll(box);
	$('.ar-pick').hidden = false;
	picker = ItemPicker.attach(box, {
		one,
		taken: id => used.has(id) ? 'já é ingrediente' : what !== 'item' && id === edit.item ? 'é o prato' : what !== 'top' && id === edit.top ? 'é o caprichado' : !stacks(id) ? 'não empilha' : '',
		filters: [['', 'Todos os itens'], ['own', 'Só os criados', created]],
		changed: chosen => { const b = box.querySelector('[data-act=pick-ok]'); b.disabled = !chosen.size || (!one && chosen.size > room); b.title = !one && chosen.size > room ? `Só cabem mais ${room}` : ''; },
	});
	picker.ready();
	picker.focus();
}
function closePick() { picker?.close(); picker = null; $('.ar-pick').hidden = true; $('.ar-pick > .box').replaceChildren(); }
function usePick() {
	const ids = [...picker.chosen];
	if (picking === 'mats') edit.mats.push(...ids.map(id => [id, 1])); else edit[picking] = ids[0];
	closePick();
	redraw();
}
async function openHistory() {
	const box = $('.ar-hist-list');
	box.innerHTML = '<div class="ui-empty">Lendo…</div>';
	$('.ar-hist').hidden = false;
	try {
		const list = await request(`rechist ${edit.id}`), start = () => edit.own ? { ...blank(), id: edit.id } : structuredClone(find(edit.id).first);
		const recs = list.map(([, , text]) => text && text !== 'x' ? read(text, start()) : null);
		box.innerHTML = list.map(([at, who], k) => `<div class="ar-row"><span class="nm"><b>${new Date(at).toLocaleString('pt-BR')} · ${esc(who)}</b><small title="${esc(diff(recs[k], recs[k + 1], nameOf))}">${esc(diff(recs[k], recs[k + 1], nameOf))}</small></span>${k && recs[k] ? `<button class="ui-btn sm" data-back="${k}">Voltar a esta</button>` : k ? '' : '<span class="ui-tag ok">atual</span>'}</div>`).join('') || '<div class="ui-empty">Esta receita nunca foi mudada.</div>';
		box.onclick = event => { const b = event.target.closest('[data-back]'); if (!b) return; $('.ar-hist').hidden = true; edit = { ...recs[+b.dataset.back], id: edit.id }; draw(); toast('Versão aberta. Clique em Salvar para valer.', ''); };
	} catch (error) { box.innerHTML = `<div class="ui-empty">${esc(error.message)}</div>`; }
}
function onChange({ target: n }) {
	const k = n.dataset.k;
	const num = (text, [low, high], tenths) => { const v = tenths ? Math.round(parseFloat(String(text).replace(',', '.')) * 10) : parseInt(String(text).replace(/[.\s]/g, ''), 10); return Math.max(low, Math.min(high, Number.isFinite(v) ? v : low)); };
	if (n.dataset.m) edit.mats[+n.dataset.m][1] = num(n.value, [1, 9999]);
	else if (k === 'family') edit.family = n.value;
	else if (k) edit[k] = num(n.value, NUM[k], k === 'chance');
	else return;
	redraw();
}
function onClick(event) {
	const b = event.target.closest('button, .ar-list [data-id]'), d = b?.dataset;
	if (!b || b.disabled) return;
	if (d.tab) { prefs.tab = d.tab; prefs.save?.(); drawList(); }
	else if (d.id !== undefined) choose(find(+d.id));
	else if (d.cut !== undefined) { edit.mats.splice(+d.cut, 1); redraw(); }
	else if (b.classList.contains('ar-new')) choose(null);
	else if (d.act === 'product') pick('item');
	else if (d.act === 'top') pick('top');
	else if (d.act === 'notop') { edit.top = 0; redraw(); }
	else if (d.act === 'mats') pick('mats');
	else if (d.act === 'pick-close') closePick();
	else if (d.act === 'pick-ok') usePick();
	else if (d.act === 'save') save();
	else if (d.act === 'undo') { edit = structuredClone(base); draw(); }
	else if (d.act === 'toggle') store({ ...base, on: base.on ? 0 : 1 }, base.on ? 'Desligada: some da Cozinha dos jogadores.' : 'No jogo: já aparece na Cozinha de todos.');
	else if (d.act === 'dup') { if (dirty() && !isNew()) { toast('Salve ou descarte as mudanças antes de copiar.', 'warn'); return; } edit = { ...structuredClone(edit), id: null, own: true, on: 0 }; base = blank(); draw(); toast('Cópia aberta. Mude o que quiser e salve.', ''); }
	else if (d.act === 'del') remove();
	else if (d.act === 'hist') openHistory();
	else if (d.act === 'hist-close') $('.ar-hist').hidden = true;
	else if (d.act === 'help-close') $('.ar-help-back').hidden = true;
}

// ---------------------------------------------------------------- janela
win.setTransport = fn => { ask = fn; };
/** Outra janela ou outro GM salvou: relê (as suas mudanças não salvas ficam). */
win.changed = function () { if (busy) return; if (this.__active) refresh(); else stale = true; };
win.open = function () { keepOpen = true; if (!this.__active) this.append(); this.focus?.(); refresh(); };
win.close = function () {
	if (dirty() && !win._leave) { win._leave = setTimeout(() => { win._leave = 0; }, 4000); toast('Há mudanças não salvas. Feche de novo para descartar.', 'warn'); return; }
	clearTimeout(win._leave); win._leave = 0;
	keepOpen = false; base = blank(); edit = blank();
	this.remove();
};
win.init = function () {
	const r = this.getRoot();
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.ar-title');
	$('.ar-close').addEventListener('click', () => this.close());
	$('.ar-help').addEventListener('click', () => { $('.ar-help-back').hidden = false; });
	let typing = null;
	$('.ar-search').addEventListener('input', event => { query = event.target.value.trim(); clearTimeout(typing); typing = setTimeout(() => { if (win.__active) drawList(); }, 150); });
	$('#CozinhaReceitas').addEventListener('click', onClick);
	$('#CozinhaReceitas').addEventListener('change', onChange);
	r.addEventListener('keydown', event => { if (event.target.matches('input') && event.key !== 'Escape' && !event.ctrlKey) event.stopPropagation(); });
	resizer = WinResize.attach(win, { box: () => $('#CozinhaReceitas'), prefs, min: { w: 1100, h: 660 } });
};
win.onAppend = function () { resizer?.apply(); draw(); if (stale || !game.length) refresh(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (!$('.ar-pick').hidden) closePick();
	else { const open = $$('.ui-dialog').find(d => !d.hidden); if (open) open.hidden = true; else this.close(); }
	return false;
};
win.onRemove = function () { if (picker) closePick(); $$('.ui-dialog').forEach(d => { d.hidden = true; }); prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.(); };
/** Chamado a cada mapa pronto: a janela aberta volta depois do teleporte, com o que estava sendo editado. */
win.back = function () { if (keepOpen && !this.__active) this.append(); };
globalThis.__cozinhaReceitas = win;
Hotkeys.register({
	id: 'cozinha.recsave', label: 'Cozinha: salvar a receita aberta (admin)', module: 'Cozinha', group: 'midgard', default: { code: 'KeyS', ctrl: true },
	scope: 'window:CozinhaReceitas', typing: true, priority: 10,
	run: () => {
		if (busy || $$('.ui-dialog').some(d => !d.hidden)) return true;
		const back = UiTheme.commitField(root());
		if (!dirty()) toast('Nada mudou nesta receita.', 'warn'); else save().finally(back);
		return true;
	},
});

export default UIManager.addComponent(win);
