/**
 * Bestiário do Midgard (DEC-19): ranks por abate, bônus da conta e atalhos para caçar.
 * Protocolo em third-party/midgard/files/src/map/midgard/bestiary.hpp. O teleporte é o da Forja
 * (@forgeui go) e o Auto Caça, o pedido das Caçadas (@botui cacada).
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Renderer from 'Renderer/Renderer.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import EntityManager from 'Renderer/EntityManager.js';
import Entity from 'Renderer/Entity/Entity.js';
import { mobRank } from 'Renderer/Entity/MobRank.js';
import Network from 'Network/NetworkManager.js';
import PACKET from 'Network/PacketStructure.js';
import PACKETVER from 'Network/PacketVerManager.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { ELEMENTS, RACES, SIZES, el, elementWeak, mapName, mobName, screenToast } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { hotkeyTyping, isRecordingHotkey, matchesHotkey, mountHotkeyControl, normalizeHotkey } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import { ACTIONS, actionCount, bounds, drawMob, drawSheet, loadMob, timing } from './MobSprite.js';
import { RANKS, bestMaps, pointsOf, rankOf } from './BestiarioConta.js';
import html from './BestiarioWindow.html?raw';
import css from './BestiarioWindow.css?raw';

const CMD = 'bestui', PAGE = 24, FRAME = 100;
const SHEET_RANK = 2;           // rank B libera a folha de sprites
const SIZE = { w: 1040, h: 540, minW: 860, minH: 360 };   // h = área da lista
const ABOVE = 15, BELOW = 60;   // "perto do meu nível"
const MARKS = ['HP máximo +1%', 'ATK e MATK +10', 'Todos os atributos +2', 'HP e SP máximos +3%', 'ATK e MATK +30', 'Todos os atributos +5'];

// Maestria de MVPs (DEC-20): bit da estrela, nome, letra e como ganhar.
const STARS = [[1, 'Veloz', s => `Matar em até ${s} segundos, contados do primeiro dano`], [2, 'Sem cair', () => 'Nenhum personagem seu morre durante a luta'], [4, 'Na mão', () => 'Auto Caça desligado do começo ao fim da luta']];
const SHIELD = [0, 1, 2, 3, 5];
const clock = ms => ms >= 60000 ? `${Math.floor(ms / 60000)} min ${Math.floor(ms / 1000) % 60} s` : `${(ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s`;

const win = new GUIComponent('BestiarioWindow', css);
win.render = () => html;
const icon = new GUIComponent('BestiarioIcon', ':host{right:3px;top:121px;width:48px;height:48px}button{width:43px;height:43px;padding:0;border:1px solid #8fae6a;border-radius:8px;background:linear-gradient(#4c6331,#212a18);cursor:pointer;box-shadow:0 2px 6px #0008;display:flex;align-items:center;justify-content:center}button:hover{background:#607d3e}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button title="Bestiário"><svg viewBox="0 0 24 24" fill="none" stroke="#e6f7cf" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M12 6c-2-2-5-2-9-2v14c4 0 7 0 9 2 2-2 5-2 9-2V4c-4 0-7 0-9 2zM12 6v14"/><path stroke="#f5d38b" d="M6 9h2M6 12h3M16 9h2M15 12h3"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('BestiarioWindow', { x: 180, y: 70, hotkey: null, tab: 'mobs', show: 'near', near: true, only: false, names: -1 }, 1.0);
mobRank.always = prefs.names ?? -1;
let hotkey = normalizeHotkey(prefs.hotkey);
let ask = null, keepOpen = false, keyControl = null, busy = false, epoch = 0;
let cat = null, maps = null, data = null, picked = 0, info = null, page = 0;

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
const fmt = n => Number(n || 0).toLocaleString('pt-BR');
const chance = n => `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
const plain = id => ({ ITID: id, IsIdentified: 1 });
function setMessage(text, tone = '') { const box = $('.be-message'); box.textContent = text; box.className = `be-message ${tone}`; }
function btn(text, click, cls = '') { const b = el('button', cls, text); b.addEventListener('click', click); return b; }

async function request(line, cmd = CMD) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask(cmd, line, 15000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '0');
}
const nameOf = m => { const own = mobName(m.id); return own.startsWith('Monstro #') ? m.name || own : own; };
const near = level => level <= data.level + ABOVE && level >= data.level - BELOW;

/** Junta o catálogo (fixo) com os abates da conta. */
function merge(raw) {
	const kills = new Map(raw.kills.map(([id, n]) => [id, n])), mvps = new Map(raw.mvps.map(([id, stars, best, who, first]) => [id, { stars, best, who, first }]));
	data = raw;
	for (const m of cat) {
		m.kills = kills.get(m.id) || 0;
		m.steps = m.mvp ? raw.m : raw.c;
		m.mastery = m.mvp ? mvps.get(m.id) || { stars: 0, best: 0, who: '', first: '' } : null;
		m.rank = rankOf(m.kills, m.steps);
		m.next = m.steps[m.rank] || 0;
		m.from = m.rank ? m.steps[m.rank - 1] : 0;
	}
}
/** Leva os ranks para o nome dos monstros no mapa e redesenha os que mudaram. */
function syncRanks() {
	const changed = new Set();
	for (const m of cat) if (mobRank.ranks.get(m.id) !== m.rank) { mobRank.ranks.set(m.id, m.rank); changed.add(m.id); }
	if (changed.size) redrawNames(changed);
}
function redrawNames(ids) {
	EntityManager.forEach(entity => {
		if (entity.objecttype === Entity.TYPE_MOB && ids.has(entity.job) && entity.display.load === entity.display.TYPE.COMPLETE) entity.display.refresh(entity);
	});
}
// O mesmo pedido que o jogo faz ao passar o mouse (EntityControl.onMouseOver).
mobRank.ask = entity => {
	entity.display.load = entity.display.TYPE.LOADING;
	const pkt = PACKETVER.value >= 20180307 ? new PACKET.CZ.REQNAME2() : new PACKET.CZ.REQNAME();
	pkt.AID = entity.GID;
	Network.sendPacket(pkt);
};
async function refresh(quiet = false) {
	const mine = ++epoch;
	if (!quiet) setMessage('Carregando…');
	try {
		if (!cat) cat = (await request('cat')).map(([id, name, level, race, element, elementLevel, size, mvp]) => ({ id, name, level, race, element, elementLevel, size, mvp: !!mvp }));
		if ((prefs.tab === 'maps' || prefs.tab === 'mvps' || prefs.show === 'here') && !maps) maps = (await request('maps')).map(([map, warp, mobs]) => ({ map, warp, mobs }));
		const raw = await request('list');
		if (mine !== epoch) return;
		merge(raw);
		syncRanks();
		if (!quiet) setMessage('');
	} catch (error) { if (mine === epoch && win.__active && (!quiet || !data)) setMessage(error.message, 'error'); return; }
	if (!win.__active) return;
	draw();
	if (pickLater) { pick(pickLater); pickLater = 0; }
	if (prefs.tab === 'mvps') readAlive();
}
// ---------------------------------------------------------------- MVP vivo ou morto (relógio das Caçadas)
let alive = null, aliveSkew = 0, aliveTimer = null;   // "monstro:mapa" -> { on, next }; next = segundos unix, 0 = desligado
async function readAlive() {
	if (!ask) return;
	try {
		const [ok, now, text = ''] = String(await ask('cacadasui', 'mvpstate', 8000)).split('|'), found = new Map();
		if (ok !== 'ok') return;
		for (const row of text.split('~').filter(Boolean)) {
			const [, mob, map, state, next] = row.split(':'), key = `${mob}:${map}`, old = found.get(key), cur = { on: +state === 1, next: +state === 0 ? +next : 0 };
			if (!old || cur.on || (!old.on && cur.next && (!old.next || cur.next < old.next))) found.set(key, cur);
		}
		aliveSkew = +now - Date.now() / 1000;
		alive = found;
	} catch (_e) { return; }   // sem resposta: fica como estava, e sem dado o botão continua ativo
	if (!win.__active || view) return;
	if (prefs.tab === 'mvps') drawMvps(); else if (prefs.tab === 'mobs' && info && cat.find(m => m.id === picked)?.mvp) drawDetail();
}
/** Botão do Auto Caça; de MVP, só ativo com ele vivo. Mapa fora do relógio das Caçadas fica ativo. */
function huntButtons(map, m) {
	const hunt = btn('Auto Caça', () => travel(map, [m.id]), 'be-hunt'), state = m.mvp ? alive?.get(`${m.id}:${map}`) : null, out = [btn('Ir', () => travel(map)), hunt];
	if (!state) return out;
	if (state.on) return [el('small', 'be-have', 'vivo'), ...out];
	const left = Math.ceil((state.next - Date.now() / 1000 - aliveSkew) / 60);
	hunt.disabled = true;
	hunt.title = 'O MVP está morto';
	return [el('small', 'be-dead', !state.next ? 'desligado' : left > 90 ? `nasce em ${Math.floor(left / 60)} h ${left % 60} min` : left > 0 ? `nasce em ${left} min` : 'nascendo'), ...out];
}
async function claim() {
	if (busy) return;
	busy = true;
	try { setMessage(`Você recebeu ${fmt(await request('claim'))} de Essence Dust.`, 'good'); } catch (error) { setMessage(error.message, 'error'); }
	busy = false;
	await refresh(true);
}
/** Teleporta; com alvos, o Auto Caça liga ao chegar. */
async function travel(map, targets = null) {
	if (busy) return;
	busy = true;
	try {
		if (targets) {
			const r = String(await ask('botui', `cacada ${prefs.only ? 2 : 1} ${map} -1 ${targets.slice(0, 25).join(',')}`, 6000));
			if (!r.startsWith('ok')) throw Error(`Auto Caça: ${r.split('|')[1] || 'pedido recusado'}`);
		}
		await request(`go ${map}`, 'forgeui');
		setMessage(`Boa caçada em ${mapName(map)}!`, 'good');
	} catch (error) { setMessage(error.message, 'error'); }
	busy = false;
}

// ---------------------------------------------------------------- sprites
let sprites = [], last = 0;   // [{ canvas, mob, box }]
function sprite(id, size) {
	const canvas = el('canvas');
	canvas.width = canvas.height = size;
	loadMob(id).then(mob => {
		if (!mob) { canvas.title = 'Sem imagem'; return; }
		const s = { canvas, mob, box: bounds(mob, 0) };
		drawMob(canvas, mob, s);
		sprites.push(s);
	});
	return canvas;
}
let view = null;   // visualizador: { id, mob, action, direction, spin, play, zoom, time, at, turned, sheet }
function renderSprites() {
	const now = Date.now();
	if (!win.__active) return;
	if (view?.mob && !view.sheet) drawView(now);
	if (now - last < FRAME) return;
	last = now;
	sprites = sprites.filter(s => s.canvas.isConnected);
	if (!view) for (const s of sprites) drawMob(s.canvas, s.mob, { box: s.box, time: now });
}
function drawView(now) {
	if (view.play) view.time += now - view.at;
	view.at = now;
	if (view.spin && now - view.turned > 700) { view.direction = (view.direction + 1) % 8; view.turned = now; }
	drawMob($('.be-stage'), view.mob, { action: view.action, direction: view.direction, time: view.time, box: view.box, max: 6, zoom: view.zoom });
	const { count, delay } = timing(view.mob, view.action, view.direction), frame = count ? Math.floor(view.time / delay) % count : 0, slider = $('.be-frame');
	slider.max = Math.max(0, count - 1);
	slider.value = frame;
	$('.be-frame-text').textContent = `Quadro ${frame + (count ? 1 : 0)} de ${count}`;
}
/** Para a animação e mostra um quadro; passa do fim para o começo e vice-versa. */
function showFrame(n) {
	if (!view?.mob) return;
	const { count, delay } = timing(view.mob, view.action, view.direction);
	if (!count) return;
	view.play = false;
	view.time = ((n % count + count) % count + 0.5) * delay;   // meio do quadro: sem erro de arredondamento
	$('.be-play').textContent = 'Continuar';
}
const ALL = [0, 1, 2, 3, 4, 5, 6, 7];
async function openView(m) {
	view = { id: m.id, mob: null, action: 0, direction: 0, spin: false, play: true, zoom: 1, time: 0, at: Date.now(), turned: 0, sheet: false };
	const mine = view;
	$('.be-view-title').textContent = nameOf(m);
	$('.be-view').hidden = false;
	paintView(m);
	const mob = await loadMob(m.id);
	if (view !== mine) return;
	view.mob = mob;
	if (mob) view.box = bounds(mob, 0, ALL);
	paintView(m);
}
function closeView() { view = null; $('.be-view').hidden = true; }
/** Botões do visualizador. A folha é a recompensa do rank B. */
function paintView(m) {
	const { mob } = view, acts = $('.be-acts'), open = m.rank >= SHEET_RANK;
	$('.be-stage').hidden = view.sheet;
	$('.be-sheet').hidden = $('.be-save').hidden = !view.sheet;
	$('.be-turn').hidden = $('.be-frames').hidden = view.sheet;
	if (!mob) { acts.replaceChildren(el('span', '', 'Carregando a imagem…')); loadMob(m.id).then(found => { if (!found && view?.id === m.id) acts.replaceChildren(el('span', '', 'Este monstro não tem imagem em sprite.')); }); return; }
	const sheet = btn(open ? 'Folha de sprites' : `Folha de sprites (rank ${RANKS[SHEET_RANK]})`, () => {
		view.sheet = true;
		drawSheet($('.be-sheet canvas'), mob);
		paintView(m);
	}, view.sheet ? 'on' : '');
	sheet.disabled = !open;
	sheet.title = open ? 'Todos os quadros, de frente e de costas' : `Faltam ${fmt(m.steps[SHEET_RANK - 1] - m.kills)} abates para liberar`;
	acts.replaceChildren(...Array.from({ length: actionCount(mob) }, (_, i) => btn(ACTIONS[i], () => { Object.assign(view, { action: i, sheet: false, time: 0, box: bounds(mob, i, ALL) }); paintView(m); }, !view.sheet && view.action === i ? 'on' : '')), sheet);
	$('.be-spin').classList.toggle('on', view.spin);
	$('.be-play').textContent = view.play ? 'Pausar' : 'Continuar';
}
/** Aviso do servidor: "rank <monstro> <rank> <pontos> <dust> <bônus melhorou>". */
win.serverEvent = function (text) {
	const [verb, id, rank, points, dust, better] = String(text || '').trim().split(/\s+/);
	if (verb === 'mvp') { mvpToast(...String(text).trim().split(/\s+/).slice(1).map(Number)); if (this.__active && !view) refresh(true); return; }
	if (verb !== 'rank') return;
	if (mobRank.ranks.has(+id)) { mobRank.ranks.set(+id, +rank); redrawNames(new Set([+id])); }
	const m = cat?.find(x => x.id === +id) || { id: +id, name: '' }, canvas = el('canvas');
	canvas.width = canvas.height = 112;
	loadMob(m.id).then(mob => { if (mob) drawMob(canvas, mob, { time: 0 }); });
	screenToast({ icon: canvas, title: `${nameOf(m)} chegou ao rank ${RANKS[rank]}!`, cls: 'rank', click: () => { prefs.tab = 'mobs'; this.open(); pickLater = m.id; },
		text: `+${points} pontos, ${dust} Dust a receber${+better ? ' · bônus melhorado!' : ''}${+rank === SHEET_RANK ? ' · folha de sprites liberada' : ''} · clique para ver` });
	if (this.__active && !view) refresh(true);
};
let pickLater = 0;
/** Estrela nova ou recorde de tempo num MVP. */
function mvpToast(id, stars, ms, record, dust) {
	const m = cat?.find(x => x.id === id) || { id, name: '' }, canvas = el('canvas'), won = STARS.filter(s => stars & s[0]).map(s => s[1]);
	canvas.width = canvas.height = 112;
	loadMob(id).then(mob => { if (mob) drawMob(canvas, mob, { time: 0 }); });
	screenToast({ icon: canvas, cls: 'fav', title: won.length ? `${nameOf(m)}: ${won.length > 1 ? 'estrelas' : 'estrela'} ${won.join(', ')}!` : `${nameOf(m)}: novo recorde!`,
		text: `Luta de ${clock(ms)}${won.length && record ? ', novo recorde' : ''}${dust ? ` · ${dust} Dust a receber` : ''} · clique para ver`, click: () => { prefs.tab = 'mvps'; win.open(); } });
}

// ---------------------------------------------------------------- desenho
const badge = rank => el('span', `be-rank r${rank}`, RANKS[rank]);
function bar(m) {
	const box = el('div', 'be-bar'), fill = el('i');
	fill.style.width = `${m.next ? Math.min(100, (m.kills - m.from) / (m.next - m.from) * 100) : 100}%`;
	box.append(fill);
	return box;
}
function grid(head, rows) {
	const t = el('table'), tr = el('tr');
	tr.append(...head.map(h => el('th', '', h)));
	t.append(tr, ...rows.map(cells => { const r = el('tr'); r.append(...cells.map(c => { const td = el('td'); td.append(...[].concat(c)); return td; })); return r; }));
	return t;
}
/** Monstros que nascem no mapa onde o personagem está: id -> quantidade. */
function hereMobs() {
	const name = String(MapRenderer.currentMap || '').replace(/\.gat$/i, '');
	return new Map(maps?.find(x => x.map === name)?.mobs || []);
}
function filtered() {
	const text = $('.be-search').value.trim().toLowerCase(), race = $('.be-race').value, element = $('.be-element').value, size = $('.be-size').value;
	const left = m => m.next - m.kills, show = prefs.show;
	const here = show === 'here' ? hereMobs() : null;
	const shown = { here: m => here.has(m.id), all: () => true, near: m => near(m.level) && !m.mvp, soon: m => m.kills && m.next && !m.mvp, new: m => !m.kills, mvp: m => m.mvp }[show];
	// Busca por texto procura em todos.
	const list = cat.filter(m => (text ? nameOf(m).toLowerCase().includes(text) || String(m.id) === text : shown(m))
		&& (race === '' || m.race === +race) && (element === '' || m.element === +element) && (size === '' || m.size === +size));
	const order = here ? (a, b) => (here.get(b.id) || 0) - (here.get(a.id) || 0) : show === 'soon' ? (a, b) => left(a) - left(b) : show === 'near' ? (a, b) => Math.abs(a.level - data.level) - Math.abs(b.level - data.level) : (a, b) => a.level - b.level;
	return list.sort((a, b) => order(a, b) || a.id - b.id);
}
function drawMobs() {
	const list = filtered(), pages = Math.max(1, Math.ceil(list.length / PAGE));
	page = Math.max(0, Math.min(page, pages - 1));
	$('.be-list').replaceChildren(...(list.length ? list.slice(page * PAGE, (page + 1) * PAGE).map(m => {
		const card = btn('', () => pick(m.id), `be-card${m.id === picked ? ' on' : ''}${m.kills ? '' : ' new'}`);
		card.dataset.id = m.id;
		card.append(badge(m.rank), sprite(m.id, 220), el('b', '', nameOf(m)), el('small', m.mvp ? 'be-mvp' : '', `${m.mvp ? 'MVP · ' : ''}Nv ${m.level} · ${RACES[m.race] || ''}`),
			el('small', '', m.next ? `${fmt(m.kills)} / ${fmt(m.next)}` : `${fmt(m.kills)} abates`), bar(m));
		card.title = nameOf(m);
		return card;
	}) : [el('div', 'be-empty', prefs.show === 'here' ? 'Nenhum monstro nasce neste mapa.' : 'Nenhum monstro com esses filtros.')]));
	$('.be-pages span').textContent = `${page + 1} de ${pages} · ${fmt(list.length)} monstros`;
	$('.be-prev').disabled = page === 0;
	$('.be-next').disabled = page >= pages - 1;
}
async function pick(id) {
	picked = id; info = null;
	root().querySelectorAll('.be-card').forEach(c => c.classList.toggle('on', +c.dataset.id === id));
	drawDetail();
	$('.be-detail').scrollTop = 0;
	try { const raw = await request(`get ${id}`); if (picked === id) { info = raw; drawDetail(); if (cat.find(m => m.id === id)?.mvp) readAlive(); } } catch (error) { setMessage(error.message, 'error'); }
}
function drops(title, list) {
	if (!list.length) return [];
	const box = el('div', 'be-drops');
	box.append(...[...list].sort((a, b) => b[1] - a[1]).map(([id, rate, count]) => {
		const row = el('div', 'be-drop'), text = el('span', '', itemName(plain(id)));
		text.append(el('small', '', chance(rate) + (count && info.maps.length > count ? ` em ${fmt(count)} de ${fmt(info.maps.length)} mapas` : '')));
		row.append(ItemSlot.create(plain(id)), text);
		return row;
	}));
	return [el('h4', '', title), box];
}
function drawDetail() {
	const m = cat.find(x => x.id === picked), box = $('.be-detail');
	if (!m) { box.replaceChildren(el('div', 'be-empty', 'Escolha um monstro para ver mapas, drops e atributos.')); return; }
	const weak = elementWeak(m.element + 20 * m.elementLevel).slice(0, 4);
	const head = el('div', 'be-head'), text = el('div', 'be-info'), steps = el('div', 'be-steps'), dust = m.mvp ? data.dm : data.dc;
	text.append(el('h3', '', nameOf(m)), el('div', m.mvp ? 'be-mvp' : '', `${m.mvp ? 'MVP · ' : ''}Nível ${m.level}`), el('div', '', `${RACES[m.race] || 'Raça desconhecida'} · ${ELEMENTS[m.element] || ''} ${m.elementLevel} · ${SIZES[m.size] || ''}`),
		el('div', '', `${fmt(m.kills)} abates${m.next ? `, faltam ${fmt(m.next - m.kills)} para o rank ${RANKS[m.rank + 1]}` : ', rank máximo'}`), bar(m), el('div', 'be-have', weak.length ? `Fraco contra ${weak.map(w => `${w.name} (${w.pct}%)`).join(', ')}` : 'Sem fraqueza elemental'), el('div', '', `#${m.id}`));
	const art = btn('', () => openView(m), 'be-art');
	art.title = 'Ver grande, com animações';
	art.append(sprite(m.id, 260), el('small', '', 'Ver animações'));
	head.append(art, text);
	m.steps.forEach((n, i) => {
		const s = el('div', `be-step${m.rank > i ? ' done' : ''}`);
		s.append(badge(i + 1), el('small', '', `${fmt(n)} ${n === 1 ? 'abate' : 'abates'}`), el('small', '', `+${pointsOf(i + 1, m.mvp) - pointsOf(i, m.mvp)} pts, ${fmt(dust[i])} Dust`));
		steps.append(s);
	});
	const out = [head, steps];
	if (m.mvp) {
		const line = el('div', 'be-mastery');
		line.append(starBox(m), el('span', '', m.mastery.best ? `Melhor luta: ${clock(m.mastery.best)}, com ${m.mastery.who}` : 'Nenhuma luta cronometrada ainda'));
		out.push(line);
	}
	if (!info) out.push(el('div', 'be-empty', 'Lendo mapas e drops…'));
	else {
		out.push(...drops('Drops', info.drops), ...drops('Prêmio de MVP', info.mvp), ...drops('Drops extras do mapa', info.extra));
		const stats = el('div', 'be-stats');
		for (const [label, value] of [['HP', fmt(info.hp)], ['ATK', `${fmt(info.atk[0])} a ${fmt(info.atk[1])}`], ['DEF', fmt(info.def)], ['MDEF', fmt(info.mdef)], ['EXP base', fmt(info.exp)], ['EXP classe', fmt(info.job)],
			['HIT', fmt(info.hit)], ['FLEE', fmt(info.flee)], ['STR', info.str], ['AGI', info.agi], ['VIT', info.vit], ['INT', info.int], ['DEX', info.dex], ['LUK', info.luk],
			['Alcance', info.range], ['Agressivo', info.aggro ? 'sim' : 'não'], ...(info.mexp ? [['EXP de MVP', fmt(info.mexp)]] : [])]) stats.append(el('span', '', label), el('b', '', String(value)));
		out.push(el('h4', '', 'Atributos'), stats);
		out.push(el('h4', '', 'Onde encontrar'), info.maps.length ? grid(['Mapa', 'Qtd', 'Do mapa', ''], [...info.maps].sort((a, b) => b[1] - a[1]).map(([map, qty, all, warp]) =>
			[mapName(map), fmt(qty), `${Math.round(qty / all * 100)}%`, warp ? huntButtons(map, m) : 'sem teleporte'])) : el('div', '', 'Não nasce em nenhum mapa.'));
	}
	const top = box.scrollTop;
	box.replaceChildren(...out);
	box.scrollTop = top;
}
function drawMaps() {
	const box = $('.be-wide');
	box.dataset.tab = 'maps';
	if (!maps) { box.replaceChildren(el('div', 'be-empty', 'Lendo os mapas…')); return; }
	const text = $('.be-search').value.trim().toLowerCase();
	const rows = bestMaps(maps, new Map(cat.map(m => [m.id, m]))).filter(r => (!prefs.near || near(r.level)) && (!text || mapName(r.map).toLowerCase().includes(text) || r.mobs.some(x => nameOf(x.mob).toLowerCase().includes(text)))).slice(0, 40);
	box.replaceChildren(rows.length ? grid(['Mapa', 'Nível máximo', 'Pontos por 100 abates', 'Abates que faltam para o próximo rank', ''], rows.map(r => {
		const list = el('div', 'be-chips');
		for (const { mob, qty } of r.mobs) {
			const chip = el('span', 'be-chip');
			chip.append(badge(mob.rank), ` ${nameOf(mob)}: ${fmt(mob.next - mob.kills)}`);
			chip.title = `Nível ${mob.level}, ${fmt(qty)} no mapa; faltam ${fmt(mob.next - mob.kills)} abates para o rank ${RANKS[mob.rank + 1]}`;
			list.append(chip);
		}
		return [mapName(r.map), fmt(r.level), r.score.toLocaleString('pt-BR', { maximumFractionDigits: 1 }), list, r.warp ? [btn('Ir', () => travel(r.map)), btn('Auto Caça', () => travel(r.map, r.mobs.map(x => x.mob.id)), 'be-hunt')] : 'sem teleporte'];
	})) : el('div', 'be-empty', 'Nenhum mapa com esses filtros.'));
}
function starBox(m) {
	const box = el('span', 'be-stars');
	for (const [bit, name, how] of STARS) {
		const s = el('span', m.mastery.stars & bit ? 'won' : '', '★');
		s.title = `${name}: ${how(data.star[0])}${m.mastery.stars & bit ? ' (conquistada)' : ''}`;
		box.append(s);
	}
	return box;
}
/** Aba MVPs: estrelas, recordes e onde caçar. */
async function drawMvps() {
	const box = $('.be-wide'), top = box.dataset.tab === 'mvps' ? box.scrollTop : 0, text = $('.be-search').value.trim().toLowerCase(), want = prefs.mvp || 'all';
	const where = new Map();
	for (const { map, warp, mobs } of maps || []) for (const [id] of mobs) where.set(id, [...(where.get(id) || []), { map, warp }]);
	const rows = cat.filter(m => m.mvp && (!text || nameOf(m).toLowerCase().includes(text) || (where.get(m.id) || []).some(w => mapName(w.map).toLowerCase().includes(text)))
		&& (want === 'all' || (want === 'new' ? !m.kills : want === 'left' ? m.mastery.stars !== 7 : !(m.mastery.stars & +want))))
		.sort((a, b) => a.level - b.level || a.id - b.id);
	const next = (steps, n) => steps.find(s => n < s), st = next(data.st, data.stars), vt = next(data.vt, data.variety), level = (steps, n) => steps.filter(s => n >= s).length;
	const goal = (title, n, now, more) => { const c = el('div', 'be-goal'); c.append(el('span', '', title), el('b', '', fmt(n)), el('div', 'be-have', now), el('small', '', more)); return c; };
	const goals = el('div', 'be-goals'), sl = level(data.st, data.stars), vl = level(data.vt, data.variety);
	goals.append(goal('Estrelas', data.stars, sl ? `Dano contra chefes +${sl}%` : 'Sem bônus ainda', st ? `+${sl + 1}% com ${fmt(st)} estrelas` : 'Máximo'),
		goal('MVPs diferentes', data.variety, vl ? `Dano recebido de chefes -${SHIELD[vl]}%` : 'Sem bônus ainda', vt ? `-${SHIELD[vl + 1]}% com ${fmt(vt)}` : 'Máximo'));
	const show = el('select');
	for (const [value, label] of [['all', 'Todos os MVPs'], ['left', 'Faltando estrela'], ...STARS.map(([bit, name]) => [String(bit), `Falta: ${name}`]), ['new', 'Nunca mortos']]) { const o = el('option', '', label); o.value = value; show.append(o); }
	show.value = want;
	show.addEventListener('change', () => { prefs.mvp = show.value; prefs.save?.(); drawMvps(); });
	goals.append(show);
	box.replaceChildren(goals, rows.length ? grid(['MVP', 'Nível', 'Estrelas', 'Abates', 'Melhor luta', 'Primeiro abate', 'Onde'], rows.map(m => {
		const name = btn(nameOf(m), () => { prefs.tab = 'mobs'; pickLater = m.id; refresh(true); }, 'be-link'), best = el('span', '', m.mastery.best ? clock(m.mastery.best) : '-'), places = el('div', 'be-places');
		name.title = 'Ver no álbum';
		if (m.mastery.best) best.append(el('small', '', m.mastery.who));
		for (const { map, warp } of where.get(m.id) || []) {
			const line = el('div');
			line.append(el('span', '', mapName(map)));
			if (warp) line.append(...huntButtons(map, m));
			places.append(line);
		}
		return [name, fmt(m.level), starBox(m), fmt(m.kills), best, m.mastery.first ? m.mastery.first.split('-').reverse().join('/') : '-', places.childNodes.length ? places : maps ? '-' : '…'];
	})) : el('div', 'be-empty', 'Nenhum MVP com esses filtros.'));
	box.dataset.tab = 'mvps';
	box.scrollTop = top;
}
function drawBonus() {
	const total = data.total, level = (steps, n) => steps.filter(s => n >= s).length, sl = level(data.st, data.stars), vl = level(data.vt, data.variety);
	$('.be-wide').dataset.tab = 'bonus';
	$('.be-wide').replaceChildren(el('h4', '', 'Contra cada raça: dano físico e mágico'), grid(['Raça', 'Pontos', 'Bônus atual', 'Próximo'], data.race.map((n, r) => {
		const l = level(data.rt, n);
		return [RACES[r] || `Raça ${r}`, fmt(n), el('span', l ? 'be-have' : '', l ? `+${l}%` : 'nenhum'), l < data.rt.length ? `+${l + 1}% com ${fmt(data.rt[l])} pontos` : 'máximo'];
	})), el('h4', '', 'Pelo total de pontos'), grid(['Pontos', 'Bônus', ''], data.gt.map((n, i) => {
		const replaced = total >= (data.gt[i + 3] ?? Infinity);   // 1º e 4º, 2º e 5º, 3º e 6º são do mesmo tipo
		return [fmt(n), MARKS[i], el('span', total >= n && !replaced ? 'be-have' : '', total < n ? `faltam ${fmt(n - total)}` : replaced ? 'trocado pelo maior' : 'ativo')];
	})), el('h4', '', 'Contra chefes (aba MVPs)'), grid(['De onde', 'Você tem', 'Bônus atual', 'Próximo'], [
		['Estrelas', fmt(data.stars), el('span', sl ? 'be-have' : '', sl ? `dano +${sl}%` : 'nenhum'), sl < data.st.length ? `+${sl + 1}% com ${fmt(data.st[sl])}` : 'máximo'],
		['MVPs diferentes', fmt(data.variety), el('span', vl ? 'be-have' : '', vl ? `dano recebido -${SHIELD[vl]}%` : 'nenhum'), vl < data.vt.length ? `-${SHIELD[vl + 1]}% com ${fmt(data.vt[vl])}` : 'máximo']]),
	el('p', '', 'Vale para todos os personagens da conta. O marco maior substitui o menor do mesmo tipo.'));
}
function draw() {
	if (!win.__active) return;
	const tab = prefs.tab;
	root().querySelectorAll('.be-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
	$('.be-left').hidden = $('.be-detail').hidden = tab !== 'mobs';
	$('.be-wide').hidden = tab === 'mobs';
	$('.be-filters').style.visibility = tab === 'bonus' ? 'hidden' : '';
	for (const s of ['.be-show', '.be-race', '.be-element', '.be-size']) $(s).hidden = tab !== 'mobs';
	$('.be-near').hidden = tab !== 'maps';
	$('.be-show').value = prefs.show;
	$('.be-near input').checked = prefs.near;
	$('.be-only input').checked = prefs.only;
	$('.be-names').value = String(mobRank.always);
	if (!data) return;
	const next = data.gt.findIndex(n => data.total < n), from = next > 0 ? data.gt[next - 1] : 0;
	$('.be-points').textContent = fmt(data.total);
	$('.be-mark i').style.width = `${next < 0 ? 100 : (data.total - from) / (data.gt[next] - from) * 100}%`;
	$('.be-mark small').textContent = next < 0 ? 'Todos os marcos alcançados' : `Próximo: ${MARKS[next]} com ${fmt(data.gt[next])} pontos`;
	$('.be-claim').textContent = data.dust ? `Receber ${fmt(data.dust)} Dust` : 'Nada a receber';
	$('.be-claim').disabled = busy || !data.dust;
	if (tab === 'mobs') { drawMobs(); drawDetail(); } else if (tab === 'maps') drawMaps(); else if (tab === 'mvps') drawMvps(); else drawBonus();
}

win.setTransport = fn => { ask = fn; };
win.open = function () { keepOpen = true; if (!this.__active) this.append(); refresh(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
function applySize(w, h) {
	win._host.style.width = `${Math.max(SIZE.minW, Math.min(window.innerWidth - 20, w))}px`;
	$('.be-main').style.height = `${Math.max(SIZE.minH, Math.min(window.innerHeight - 230, h))}px`;
}
function initResize() {
	const handle = $('.be-resize'), main = $('.be-main');
	handle.addEventListener('mousedown', event => {
		event.preventDefault(); event.stopImmediatePropagation();
		const host = win._host, scale = host.getBoundingClientRect().width / host.offsetWidth || 1;   // escala da HUD
		const sx = event.clientX, sy = event.clientY, sw = host.offsetWidth, sh = main.offsetHeight;
		const move = ev => applySize(sw + (ev.clientX - sx) / scale, sh + (ev.clientY - sy) / scale);
		const up = () => {
			document.removeEventListener('mousemove', move, true); document.removeEventListener('mouseup', up, true);
			prefs.w = host.offsetWidth; prefs.h = main.offsetHeight; prefs.save?.();
		};
		document.addEventListener('mousemove', move, true); document.addEventListener('mouseup', up, true);
	});
	handle.addEventListener('dblclick', () => { prefs.w = SIZE.w; prefs.h = SIZE.h; prefs.save?.(); applySize(SIZE.w, SIZE.h); });
	applySize(prefs.w || SIZE.w, prefs.h || SIZE.h);
}
function initView() {
	const stage = $('.be-stage'), turn = n => { if (view) { view.direction = (view.direction + n + 8) % 8; view.spin = false; $('.be-spin').classList.remove('on'); } };
	$('.be-save').addEventListener('click', () => $('.be-sheet canvas').toBlob(blob => {
		if (!blob) { setMessage('Não consegui gerar a imagem.', 'error'); return; }
		const link = el('a'), url = URL.createObjectURL(blob);
		link.href = url;
		link.download = `${$('.be-view-title').textContent.replace(/[^\p{L}\p{N} _-]/gu, '') || 'monstro'} - folha de sprites.png`;
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 60000);
	}));
	const slider = $('.be-frame');
	slider.addEventListener('input', () => showFrame(+slider.value));
	slider.addEventListener('keydown', event => { if (event.key !== 'Escape') event.stopPropagation(); });   // setas não andam com o personagem
	$('.be-frame-prev').addEventListener('click', () => showFrame(+slider.value - 1));
	$('.be-frame-next').addEventListener('click', () => showFrame(+slider.value + 1));
	$('.be-view-close').addEventListener('click', closeView);
	$('.be-left-turn').addEventListener('click', () => turn(1));
	$('.be-right-turn').addEventListener('click', () => turn(-1));
	$('.be-spin').addEventListener('click', event => { view.spin = !view.spin; event.target.classList.toggle('on', view.spin); });
	$('.be-play').addEventListener('click', event => { view.play = !view.play; event.target.textContent = view.play ? 'Pausar' : 'Continuar'; });
	stage.addEventListener('wheel', event => { event.preventDefault(); event.stopPropagation(); if (view) view.zoom = Math.max(0.4, Math.min(4, view.zoom * (event.deltaY < 0 ? 1.15 : 1 / 1.15))); }, { passive: false });
	stage.addEventListener('mousedown', event => {
		event.preventDefault(); event.stopImmediatePropagation();
		let x = event.clientX;
		const move = ev => { if (Math.abs(ev.clientX - x) >= 35) { turn(ev.clientX > x ? -1 : 1); x = ev.clientX; } };
		const up = () => { document.removeEventListener('mousemove', move, true); document.removeEventListener('mouseup', up, true); };
		document.addEventListener('mousemove', move, true); document.addEventListener('mouseup', up, true);
	});
}
win.init = function () {
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.be-title');
	initResize();
	initView();
	const options = (sel, label, list) => $(sel).append(...[['', label], ...list].map(([value, text]) => { const o = el('option', '', text); o.value = value; return o; }));
	options('.be-race', 'Todas as raças', Array.from({ length: 10 }, (_, i) => [i, RACES[i]]));
	options('.be-element', 'Todos os elementos', Array.from({ length: 10 }, (_, i) => [i, ELEMENTS[i]]));
	options('.be-size', 'Todos os tamanhos', [0, 1, 2].map(i => [i, SIZES[i]]));
	const again = () => { page = 0; if (data) draw(); };
	for (const s of ['.be-race', '.be-element', '.be-size']) $(s).addEventListener('change', again);
	$('.be-search').addEventListener('input', again);
	$('.be-show').addEventListener('change', event => { prefs.show = event.target.value; prefs.save?.(); again(); if (prefs.show === 'here' && !maps) refresh(true); });
	$('.be-near input').addEventListener('change', event => { prefs.near = event.target.checked; prefs.save?.(); again(); });
	$('.be-only input').addEventListener('change', event => { prefs.only = event.target.checked; prefs.save?.(); });
	$('.be-names').addEventListener('change', event => { mobRank.always = prefs.names = Number(event.target.value); prefs.save?.(); });
	$('.be-prev').addEventListener('click', () => { page--; drawMobs(); });
	$('.be-next').addEventListener('click', () => { page++; drawMobs(); });
	$('.be-claim').addEventListener('click', claim);
	$('.be-refresh').addEventListener('click', () => refresh());
	$('.be-close').addEventListener('click', () => this.close());
	$('.be-help').addEventListener('click', () => { $('.be-over').hidden = false; });
	$('.be-help-done').addEventListener('click', () => { $('.be-over').hidden = true; });
	root().querySelectorAll('.be-tabs button').forEach(b => b.addEventListener('click', () => { prefs.tab = b.dataset.tab; prefs.save?.(); draw(); refresh(true); }));
	keyControl = mountHotkeyControl({
		root: root(), record: $('.be-key'), clear: $('.be-key-clear'), theme: 'dark',
		get: () => hotkey, set: value => { hotkey = value; prefs.hotkey = value; prefs.save?.(); }
	});
};
// Renderer.stop() limpa os callbacks no teleporte: registra de novo.
win.onAppend = function () {
	Renderer.render(renderSprites);
	draw();
	clearInterval(aliveTimer);
	aliveTimer = setInterval(() => { if (prefs.tab === 'mvps' || (prefs.tab === 'mobs' && cat?.find(m => m.id === picked)?.mvp)) readAlive(); }, 30000);
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (!$('.be-over').hidden) $('.be-over').hidden = true; else if (view) closeView(); else this.close();
	return false;
};
win.onRemove = function () {
	Renderer.stop(renderSprites);
	clearInterval(aliveTimer);
	closeView();
	keyControl?.cancel?.();
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.();
};
// Só vale dentro do mapa: o ícone está montado.
document.addEventListener('keydown', event => {
	if (!icon.__active || event.repeat || isRecordingHotkey() || hotkeyTyping(event) || !matchesHotkey(hotkey, event)) return;
	event.preventDefault(); event.stopPropagation();
	win.toggle();
}, true);
icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
// Ao voltar de uma troca de mapa, espera o personagem entrar.
icon.onAppend = function () {
	if (keepOpen && !win.__active) win.append();
	setTimeout(() => { if (icon.__active && (win.__active || !data)) refresh(true); }, 2500);   // sem a janela: só até ter os ranks dos nomes
};
export const bestiarioIcon = UIManager.addComponent(icon);
export default UIManager.addComponent(win);
