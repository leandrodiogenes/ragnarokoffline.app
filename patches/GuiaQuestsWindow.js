/**
 * Guia de Quests (épico 12): corrente de episódios, passo atual, mapa com o alvo, quadro fixo na tela e marcas no minimapa.
 * Passos e caminhos em GuiaQuestsDados.js; progresso e teleporte no servidor (@questui, quest_guide.hpp).
 * Dungeons (#1427): passo com `dg` mostra a situação e abre a ficha; a ficha abre aqui com `follow`, que segue o caminho até ela na linha de cima.
 * Aviso do servidor: "@@event quests <variável> <valor>" quando a história anda.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import Session from 'Engine/SessionStorage.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import MiniMap from 'UI/Components/MiniMap/MiniMap.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { el, fmt, mapName, mapPicture, screenToast } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import { EPISODES, GOALS, VALKYRIE, WARPS, areas, current, nextStop, pathText, pathTo, points } from './GuiaQuestsDados.js';
import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import html from './GuiaQuestsWindow.html?raw';
import css from './GuiaQuestsWindow.css?raw';
import boardCss from './GuiaQuestsWidget.css?raw';

const MARK = 'guia', MARK_COLOR = 0xff4fd8, TICK = 1000, WALKABLE = 2, BOARD = 290;
const LINKED = new Set(WARPS.flatMap(w => [w[0], w[3]]));   // mapas com passagens conhecidas

const win = new GUIComponent('GuiaQuestsWindow', css);
win.render = () => html;
const board = new GUIComponent('GuiaQuestsWidget', boardCss);
board.render = () => '<div id="GuiaQuestsWidget" hidden></div>';
board.needFocus = false;
const icon = new GUIComponent('GuiaQuestsIcon', ':host{--ui-mod:#8fae6a;right:3px;top:325px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button class="ui-hudbtn" title="Guia de Quests"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/><path style="stroke:var(--ui-gold)" stroke-width="2.600" d="M12 8v4.500M12 15.500v.1"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('GuiaQuestsWindow', { x: 180, y: 70, hotkey: null, tab: 'episodes', goal: '', board: true, boardX: null, boardY: 340 }, 1.0);
let ask = null, keepOpen = false, keyControl = null, busy = false, epoch = 0;
let state = null, owner = 0, now = { episode: -1, step: -1 }, pick = { episode: 0, step: 0 };
let timer = null, eventTimer = null, marks = 0, boardKey = '';

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
/** A janela de Dungeons, pedida na hora (uma importa os dados da outra, nunca a janela). */
const dungeons = () => { try { return UIManager.getComponent('DungeonWindow'); } catch { return null; } };
/** O que o jogador segue: um dos GOALS ou o caminho até uma dungeon ('dg31'). { name, until, dg, path } */
function following() {
	const id = prefs.goal, own = GOALS.find(g => g.id === id), dg = own ? own.dg : +(/^dg(\d+)$/.exec(id)?.[1] || 0), path = dg && state ? pathTo(dg, state) : null;
	return own ? { ...own, path } : path ? { name: dungeons()?.summary(dg).n || '', until: path.episode, dg, path } : null;
}
const btn = (text, click, cls = '') => { const b = el('button', cls, text); b.addEventListener('click', click); return b; };
function setMessage(text, tone = '') { if (!win.__active) { if (text && tone === 'error') screenToast({ icon: '!', title: 'Guia de Quests', text }); return; } const box = $('.gq-message'); box.textContent = text; box.className = `gq-message ${tone}`; UiTheme.winResult(win, text, tone); }   // #782: resultado também no alto da janela
async function request(line, cmd = 'questui') {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask(cmd, line, 8000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '0');
}
/** Lê o progresso. O passo escolhido na janela acompanha o atual quando ele anda. solo: quem pediu foi a janela de Dungeons, que lê o dela junto. */
async function refresh(quiet = false, solo = false) {
	const mine = ++epoch, who = Session.GID || 0;
	if (who !== owner) { owner = who; state = null; drawBoard(); }
	if (!quiet) setMessage('Carregando…');
	try {
		const raw = await request('get');
		if (mine !== epoch) return true;
		const before = state && now;
		state = { lv: raw.lv, vars: raw.vars, quests: new Map(raw.quests) };
		now = current(state);
		if (!before || before.episode !== now.episode || before.step !== now.step) {
			pick = { episode: Math.max(0, now.episode), step: Math.max(0, now.step) };
			if (before) announce(before);
		}
		if (!quiet) setMessage('');
	} catch (error) { if (mine === epoch && !quiet) setMessage(error.message, 'error'); return mine !== epoch; }
	draw();
	boardKey = '';
	tick();
	if (!solo && (win.__active || dungeons()?.__active)) dungeons()?.storyChanged?.();
	return true;
}
function announce(before) {
	const e = EPISODES[now.episode], s = e?.steps?.[now.step];
	if (now.episode !== before.episode) screenToast({ icon: '✓', title: `${EPISODES[before.episode]?.name || 'Episódio'}: concluído`, text: e ? `Próximo: ${e.name}` : 'Você terminou todos os episódios do guia.', click: () => win.open() });
	else if (s && now.step > before.step) screenToast({ icon: '✓', title: 'Passo concluído', text: `Agora: ${s.title}`, click: () => win.open() });
}
async function act(work) {
	if (busy) return;
	busy = true;
	try { await work(); } catch (error) { setMessage(error.message, 'error'); }
	busy = false;
}
const go = ({ map, x, y, land }) => act(async () => { await request(`go ${map} ${land?.[0] ?? x} ${land?.[1] ?? y}`); setMessage('', 'good'); });
/** Vai ao mapa e liga o Auto Caça só nos alvos. */
const hunt = ([map, mobs]) => act(async () => {
	const r = String(await ask('botui', `cacada 2 ${map} -1 ${mobs.join(',')}`, 6000));
	if (!r.startsWith('ok')) throw Error(`Auto Caça: ${r.split('|')[1] || 'pedido recusado'}`);
	await request(`go ${map}`, 'forgeui');
});
const owned = id => (Inventory.getUI()?.list || []).reduce((n, item) => n + (item.ITID === id ? item.count || 1 : 0), 0);

// ---------------------------------------------------------------- terreno, marcas e quadro
const lands = {}, loading = new Map();
/** Terreno do mapa: tamanho, áreas ligadas e planta. */
function loadLand(map) {
	if (!loading.has(map)) loading.set(map, new Promise(resolve => Client.loadFile(`data/${DB.mapalias[`${map}.gat`] || `${map}.gat`}`, gat => {
		lands[map] = areas(gat.width, gat.height, i => gat.cells[i * 5 + 4] & WALKABLE);
		resolve(lands[map]);
	}, () => { loading.delete(map); resolve(null); })));
	return loading.get(map);
}
const hereMap = () => String(MapRenderer.currentMap || '').replace(/\.(gat|rsw)$/i, '').toLowerCase();
/** Paradas no mapa atual para os alvos do passo: [{ x, y, text }]. */
function stops(s) {
	const map = hereMap(), pos = Session.Entity?.position, targets = points(s, state);
	if (!pos) return [];
	if (!LINKED.has(s.map)) return s.map === map ? targets : [];
	if (!LINKED.has(map)) return [];
	const same = s.map === map ? targets : [];
	const missing = [...LINKED].filter(m => !lands[m]);
	if (missing.length) { missing.forEach(loadLand); return []; }
	const from = { map, x: Math.round(pos[0]), y: Math.round(pos[1]) }, out = new Map();
	for (const t of targets) { const stop = nextStop(from, t, state, lands); if (stop) out.set(`${stop.x},${stop.y}`, stop); }
	return out.size ? [...out.values()] : same;   // sem caminho conhecido: mostra o alvo
}
function showMarks(list) {
	const mini = MiniMap.getUI?.();
	if (!mini?.addNpcMark) return;
	list.forEach((p, i) => mini.addNpcMark(`${MARK}${i}`, p.x, p.y, MARK_COLOR, Infinity));
	for (let i = list.length; i < marks; ++i) mini.removeNpcMark(`${MARK}${i}`);
	marks = list.length;
}
/** Uma vez por segundo: marcas, texto do caminho e contagem dos itens do passo. */
function tick() {
	const s = state && EPISODES[now.episode]?.steps?.[now.step], list = s && prefs.board ? stops(s) : [], key = JSON.stringify([s?.title, list[0]?.text, list.length, s?.need && owned(s.need[0]), hereMap()]);
	if (!board.__active) return;
	showMarks(list);
	if (key === boardKey) return;
	boardKey = key;
	drawBoard(list);
	if (s?.need && win.__active) draw();
}
function actions(s) {
	const out = [btn('Ir', () => go(s), 'go')];
	out[0].title = `${mapName(s.map)} ${s.x},${s.y}`;
	const prey = s.hunt || s.need?.[3];
	if (prey) out.push(btn('Auto Caça', () => hunt(prey)));
	return out;
}
function drawBoard(list = []) {
	if (!board.__active) return;
	const box = board.getRoot().querySelector('#GuiaQuestsWidget'), e = EPISODES[now.episode], s = state && e?.steps?.[now.step];
	box.hidden = !prefs.board || !s;
	if (box.hidden) return;
	const head = el('div', 'head'), foot = el('div', 'foot'), close = btn('×', () => { prefs.board = false; prefs.save?.(); boardKey = ''; tick(); if (win.__active) draw(); }, 'close');
	close.title = 'Esconder o quadro (volta pela janela do Guia)';
	head.append(el('span', '', e.name), el('span', '', `${now.step + 1} de ${e.steps.length}`), close);
	foot.append(...actions(s), ...(s.dg ? [btn('Dungeon', () => dungeons()?.openAt(s.dg, 'f'))] : []), btn('Detalhes', () => win.open()));
	const lines = [list[0]?.text || s.text];
	if (s.need) lines.push(`${itemName({ ITID: s.need[0], IsIdentified: 1 })}: ${fmt(owned(s.need[0]))} de ${fmt(s.need[1])}`);
	if (state.lv < (e.level || 0)) lines.push(`Precisa de nível ${e.level}.`);
	box.replaceChildren(head, el('b', '', s.title), ...lines.map(t => el('p', '', t)), foot);
}

// ---------------------------------------------------------------- janela
/** Mapa com os alvos (mapPicture: a miniatura, ou a planta do terreno quando ela vem vazia, como nos quartos do castelo). */
async function paintMap(canvas, map, targets) {
	const [land, url] = await Promise.all([loadLand(map), mapPicture(map)]), size = canvas.width, c = canvas.getContext('2d');
	if (!land) return;
	const max = Math.max(land.width, land.height), ox = (max - land.width) / 2, oy = (max - land.height) / 2;
	if (url) {
		const img = new Image();
		img.src = url;
		await img.decode().catch(() => {});
		if (img.width) c.drawImage(img, 0, 0, size, size);
	}
	for (const t of targets) {
		const x = (ox + t.x) / max * size, y = size - (oy + t.y) / max * size;
		for (const [width, color] of [[6, '#000'], [3, '#ff4fd8']]) { c.lineWidth = width; c.strokeStyle = color; c.beginPath(); c.arc(x, y, 8, 0, 7); c.stroke(); }
		c.fillStyle = '#fff';
		c.beginPath(); c.arc(x, y, 2.5, 0, 7); c.fill();
	}
}
function skipBox(e) {
	const box = el('div', 'gq-skip');
	box.append(el('b', '', 'Prefere pular a história?'), el('p', '', `A Valkyrie de Prontera vende um ticket de ${e.skip} milhões de zeny que conclui este episódio. Você não ganha a EXP nem os prêmios dele, e os anteriores precisam estar feitos.`), btn('Ir até a Valkyrie', () => go(VALKYRIE)));
	return box;
}
/** O passo é uma dungeon: nome, situação (a mesma da janela Dungeons) e a ficha dela. */
function dungeonBox(s) {
	const d = dungeons()?.summary(s.dg), box = el('div', 'gq-inst'), text = el('span'), tag = el('span', `ui-tag ${d?.tone || ''}`, d?.label || '…'), open = btn(d?.how ? 'Como fazer' : 'Ver a ficha', () => dungeons()?.openAt(s.dg, 'f'));
	tag.title = d?.why || '';
	open.title = 'Abre a ficha em Dungeons: passo a passo, chefes e prêmios';
	text.append(el('b', '', d?.n || 'Dungeon'), el('small', '', s.inst));
	box.append(text, tag, open);
	return box;
}
function drawDetail() {
	const e = EPISODES[pick.episode], s = e.steps?.[pick.step], here = pick.episode === now.episode && pick.step === now.step, out = [];
	if (!s) out.push(el('h3', '', e.name), el('p', '', `${e.info}. Os passos deste episódio ainda não estão no guia.`));
	else {
		const buttons = el('div', 'gq-acts'), place = el('div', 'gq-map'), canvas = el('canvas'), targets = points(s, state);
		out.push(el('div', 'gq-tag', `Passo ${pick.step + 1} de ${e.steps.length}${here ? ', você está aqui' : ''}`), el('h3', '', s.title), el('p', '', s.text));
		if (here && state.lv < (e.level || 0)) out.push(el('p', 'gq-warn', `Este episódio precisa de nível ${e.level}. Você está no ${state.lv}.`));
		if (s.need) {
			const row = el('div', 'gq-need'), text = el('span'), [id, count, tip] = s.need, have = owned(id);
			text.append(el('b', '', itemName({ ITID: id, IsIdentified: 1 })), el('small', '', tip));
			row.append(ItemSlot.create(id), text, el('b', have >= count ? 'gq-ok' : '', `${fmt(have)} de ${fmt(count)}`));
			out.push(row);
		}
		if (s.list) { const ul = el('ul', 'gq-list'); ul.append(...s.list.map(i => { const ok = i[3](state); return el('li', ok ? 'gq-ok' : '', `${ok ? '✓' : '○'} ${i[0]}`); })); out.push(ul); }
		if (s.dg) out.push(dungeonBox(s));
		buttons.append(...actions(s));
		canvas.width = canvas.height = 230;
		const where = el('small', '', targets.length > 1 ? mapName(s.map) : `${mapName(s.map)} ${s.x},${s.y}`);
		where.dataset.map = s.map;   // tooltip de mapa (#395)
		place.append(canvas, where);
		paintMap(canvas, s.map, targets);
		out.push(buttons, place);
	}
	if (e.skip && !e.done(state)) out.push(skipBox(e));
	$('.gq-detail').replaceChildren(...out);
}
function drawEpisodes() {
	const e = EPISODES[pick.episode], goal = following(), end = goal?.path, top = $('.gq-steps').scrollTop;
	$('.gq-eps').replaceChildren(...EPISODES.map((x, i) => {
		const b = btn('', () => { pick = { episode: i, step: i === now.episode ? Math.max(0, now.step) : 0 }; draw(); }, `gq-ep${i === pick.episode ? ' on' : ''}${goal && i > goal.until ? ' off' : ''}`), fin = x.done(state);
		b.append(el('b', '', x.name), el('small', fin ? 'gq-ok' : i === now.episode ? 'gq-tag' : '', fin ? '✓ Concluído' : i === now.episode && x.steps ? `Passo ${now.step + 1} de ${x.steps.length}` : i === now.episode ? 'É o próximo' : x.info));
		return b;
	}));
	$('.gq-steps').replaceChildren(...(e.steps || []).map((s, i) => {
		const fin = e.done(state) || (pick.episode === now.episode && i < now.step), on = pick.episode === now.episode && i === now.step, b = btn('', () => { pick.step = i; draw(); }, `gq-step${fin ? ' done' : on ? ' now' : ''}${i === pick.step ? ' on' : ''}`);
		b.append(el('i', '', fin ? '✓' : String(i + 1)), el('span', '', s.title));
		if (end?.left && end.episode === pick.episode && end.step === i) { const flag = el('span', 'ui-tag', 'Destino'); flag.title = goal.name; b.append(flag); }
		return b;
	}));
	if (!e.steps) $('.gq-steps').append(el('div', 'gq-empty', 'Passos em breve. Enquanto isso, use a janela de quests do jogo ou a Valkyrie.'));
	$('.gq-steps').scrollTop = top;
	drawDetail();
}
function drawGoals() {
	const rows = GOALS.map(g => {
		const left = g.ready?.(state) ? [] : EPISODES.slice(0, g.until + 1).filter(e => !e.done(state)), price = left.reduce((n, e) => n + (e.skip || 0), 0), row = el('div', `gq-goal${prefs.goal === g.id ? ' on' : ''}`), text = el('div'), foot = el('div', 'gq-acts');
		text.append(el('b', '', g.name), el('p', '', left.length ? `Falta: ${left.map(e => e.name).join(', ')}.` : `Liberado. ${g.after}`));
		if (price) text.append(el('p', 'gq-dim', `Pulando com tickets da Valkyrie: ${price} milhões de zeny${left[0].skip ? '' : ', depois do Novo Mundo'}.`));
		if (left.length) foot.append(btn(prefs.goal === g.id ? 'Seguindo' : 'Seguir', () => { prefs.goal = g.id; prefs.tab = 'episodes'; prefs.save?.(); pick = { episode: now.episode, step: Math.max(0, now.step) }; draw(); }, 'go'));
		else if (g.go) foot.append(btn('Ir', () => go({ map: g.go[0], x: g.go[1], y: g.go[2] }), 'go'));
		foot.append(btn('Dungeon', () => dungeons()?.openAt(g.dg, 'f')));
		row.append(text, foot);
		return row;
	});
	$('.gq-goals').replaceChildren(el('p', '', 'Escolha o que você quer alcançar. O guia destaca só os episódios que faltam para isso.'), ...rows);
}
/** Linha de cima: o que está sendo seguido e quanto falta. Sempre no lugar; sem nada, os botões ficam desligados. */
function drawFollow() {
	const goal = following(), box = $('.gq-follow'), text = box.querySelector('span'), [see, drop] = box.querySelectorAll('button');
	const p = goal?.path, left = !p ? '' : !p.left ? 'a história já chegou lá' : p.missing ? `o Guia ainda não tem os passos do ${p.missing}` : p.left > 1 ? `faltam ${p.left} passos` : 'falta 1 passo';
	text.textContent = goal ? `Seguindo: ${goal.name}${left ? ` (${left})` : ''}` : 'Nenhum objetivo seguido';
	text.title = goal ? `${goal.name}. ${p ? pathText(p) : ''}` : 'Escolha na aba Objetivos, ou no botão Guia da ficha de uma dungeon';
	see.disabled = !goal?.dg; drop.disabled = !goal;
}
function draw() {
	if (!win.__active) return;
	drawFollow();
	root().querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === prefs.tab));
	$('.gq-board input').checked = prefs.board;
	$('.gq-main').hidden = !state || prefs.tab !== 'episodes';
	$('.gq-goals').hidden = !state || prefs.tab !== 'goals';
	if (state) (prefs.tab === 'goals' ? drawGoals : drawEpisodes)();
}

win.setTransport = fn => { ask = fn; };
win.serverEvent = () => { clearTimeout(eventTimer); eventTimer = setTimeout(() => refresh(true), 400); };
/** Rola só a lista até o passo escolhido (scrollIntoView sobe a tela inteira do jogo). */
function showPick() {
	const box = $('.gq-steps'), on = box.querySelector('.gq-step.on');
	if (!on) return;
	const a = on.getBoundingClientRect(), b = box.getBoundingClientRect();
	if (a.top < b.top || a.bottom > b.bottom) box.scrollTop += a.top - b.top - (b.height - a.height) / 2;
}
win.open = function () { keepOpen = true; if (!this.__active) this.append(); else this.focus?.(); refresh().then(() => { if (this.__active) showPick(); }); };
/** Segue até uma dungeon (id de DungeonDados.js): abre no passo de agora e marca o destino. */
win.follow = function (id) {
	prefs.goal = `dg${id}`; prefs.tab = 'episodes'; prefs.save?.();
	if (state) pick = { episode: Math.max(0, now.episode), step: Math.max(0, now.step) };
	draw();
	this.open();
};
// para a janela de Dungeons: o progresso lido, reler junto com ela e redesenhar quando a situação dela muda
win.progress = () => state;
win.reread = () => refresh(true, true);
win.redraw = draw;
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.init = function () {
	// tooltips de monstro e de mapa (#371, #375)
	MobTooltip.delegate(this.getRoot(), '[data-mob]', n => +n.dataset.mob);
	MapTooltip.delegate(this.getRoot(), '[data-map]', n => n.dataset.map);
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.gq-title');
	$('.gq-close').addEventListener('click', () => this.close());
	$('.gq-refresh').addEventListener('click', () => refresh());
	const [see, drop] = root().querySelectorAll('.gq-follow button');
	see.addEventListener('click', () => { const goal = following(); if (goal?.dg) dungeons()?.openAt(goal.dg, 'f'); });
	drop.addEventListener('click', () => { prefs.goal = ''; prefs.save?.(); draw(); });
	$('.gq-board input').addEventListener('change', event => { prefs.board = event.target.checked; prefs.save?.(); boardKey = ''; tick(); });
	root().querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { prefs.tab = b.dataset.tab; prefs.save?.(); draw(); }));
	keyControl = mountHotkeyControl({
		root: root(), record: $('.gq-key'), clear: $('.gq-key-clear'), theme: 'dark',
		get: hotkey.key, set: hotkey.set
	});
};
win.onAppend = draw;
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	this.close();
	return false;
};
win.onRemove = function () {
	keyControl?.cancel?.();
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.();
};

board.canStartDrag = event => !event.composedPath().some(n => n.tagName === 'BUTTON');
board.init = function () { this.draggable('#GuiaQuestsWidget'); };
// A HUD é remontada a cada mapa: as marcas antigas somem com ele, e o servidor só responde depois que o personagem entra.
board.onAppend = function () {
	const { style } = this._host;
	style.zIndex = '49';   // atrás de qualquer janela (elas começam em 50)
	style.left = `${Math.max(0, Math.min(innerWidth - BOARD, prefs.boardX ?? innerWidth - BOARD - 16))}px`;
	style.top = `${Math.max(0, Math.min(innerHeight - 120, prefs.boardY))}px`;
	marks = 0;
	boardKey = '';
	clearInterval(timer);
	timer = setInterval(tick, TICK);
	const read = tries => setTimeout(async () => { if (this.__active && !await refresh(true) && tries) read(tries - 1); }, 2500);
	read(4);
};
board.onRemove = () => clearInterval(timer);
// Salva ao soltar: fechar o jogo sem trocar de mapa não perde a posição.
board.onDragStop = function () { prefs.boardX = this._host.offsetLeft; prefs.boardY = this._host.offsetTop; prefs.save?.(); };
icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
icon.onAppend = function () { if (keepOpen && !win.__active) win.append(); };

export const guiaQuestsIcon = UIManager.addComponent(icon);
// Atalho pelo hub (épico 40): abre/fecha no mapa; a HUD lê a tecla do hub (icon.hotkey). prefs.hotkey segue como cópia.
const hotkey = Hotkeys.register({
	id: 'guia.open', label: 'Abrir o Guia de Quests', module: 'Guia de Quests', group: 'caca', icon: guiaQuestsIcon,
	legacy: { prefs: prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});
export const guiaQuestsWidget = UIManager.addComponent(board);
export default UIManager.addComponent(win);
