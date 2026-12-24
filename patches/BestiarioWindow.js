/**
 * Bestiário do Midgard (DEC-19): ranks por abate, bônus da conta e atalhos para caçar.
 * Protocolo em third-party/midgard/files/src/map/midgard/bestiary.hpp. O teleporte é o da Forja
 * (@forgeui go) e o Auto Caça, o pedido das Caçadas (@botui cacada).
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';   // #1016: bordas e cantos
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
import DropChance from 'UI/Components/DropChance/DropChance.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { ELEMENTS, RACES, SIZES, el, elementWeak, mapName, mobName, screenToast } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import { createViewer, viewerCss } from 'UI/Components/SpriteViewer/SpriteViewer.js';
import { bounds, drawMob, loadMob, mobSource } from './MobSprite.js';
import { MARKS, RANKS, bestMaps, pointsOf, rankOf } from './BestiarioConta.js';
import { MVP_PLACE } from './MvpLugares.js';
import GuiaQuestsWindow from 'UI/Components/GuiaQuestsWindow/GuiaQuestsWindow.js';
import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';
import html from './BestiarioWindow.html?raw';
import css from './BestiarioWindow.css?raw';

const CMD = 'bestui', PAGE = 24, FRAME = 100;
const REWARDS = ['', 'HP do alvo', 'Folha de sprites'];   // o que cada rank libera: C, no AlvoWidget; B, no visualizador
const SHEET_RANK = 2;           // rank B libera a folha de sprites
// Tamanho (WinResize, #1016): prefs.w/bh = largura e altura da janela inteira (0 = padrão do CSS: 1040 x cabeçalho + 540).
// `h` antigo era a altura só da lista (.be-main): vira `bh` no primeiro onAppend com a janela na tela (prefs.rs = 1).
const SIZE = { w: 1040, h: 540, minW: 860, minH: 360 };   // h = área da lista
const MIN = { w: SIZE.minW, h: SIZE.minH };   // h ganha o resto da janela (título, abas, filtros, rodapé) no applySize
let resizer = null;
const ABOVE = 15, BELOW = 60;   // "perto do meu nível"

// Maestria de MVPs (DEC-20): bit da estrela, nome, letra e como ganhar.
const STARS = [[1, 'Veloz', s => `Matar em até ${s} segundos, contados do primeiro dano`], [2, 'Sem cair', () => 'Nenhum personagem seu morre durante a luta'], [4, 'Na mão', () => 'Auto Caça desligado do começo ao fim da luta']];
const SHIELD = [0, 1, 2, 3, 5];
const clock = ms => ms >= 60000 ? `${Math.floor(ms / 60000)} min ${Math.floor(ms / 1000) % 60} s` : `${(ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s`;

const win = new GUIComponent('BestiarioWindow', css + viewerCss);
win.render = () => html;
const icon = new GUIComponent('BestiarioIcon', ':host{--ui-mod:#8fae6a;right:3px;top:121px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button class="ui-hudbtn" title="Bestiário"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M12 6c-2-2-5-2-9-2v14c4 0 7 0 9 2 2-2 5-2 9-2V4c-4 0-7 0-9 2zM12 6v14"/><path style="stroke:var(--ui-gold)" d="M6 9h2M6 12h3M16 9h2M15 12h3"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('BestiarioWindow', { x: 180, y: 70, hotkey: null, tab: 'mobs', show: 'near', near: true, only: false, names: -1 }, 1.0);
mobRank.always = prefs.names ?? -1;
let ask = null, keepOpen = false, keyControl = null, busy = false, epoch = 0;
let cat = null, maps = null, stale = false, data = null, picked = 0, info = null, page = 0;
/** #778: monstros sem spawn (invocados, de evento, de quest): só consulta, não contam. Pedidos à parte, na 1ª vez que o jogador
 * escolhe "Todos"/"Sem spawn" ou busca: null = ainda não pediu, Promise = pedindo, true = já estão no `cat` (com `db: true`). */
let extra = null, extraErr = false;
/** Monstro único pedido por outra janela (Bossnia, #316); qualquer filtro mexido volta à lista normal. */
let solo = 0;

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
const fmt = n => Number(n || 0).toLocaleString('pt-BR');
const chance = n => `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
const plain = id => ({ ITID: id, IsIdentified: 1 });
/** Rodapé e, se for resultado de ação (tom), aviso no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela"). */
function setMessage(text, tone = '') { const box = $('.be-message'); box.textContent = text; box.className = `be-message ${tone}`; UiTheme.winResult(win, text, tone); }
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
		if (stale) maps = null;
		// #1192: catálogo, mapas e lista saem juntos (cada um só se falta)
		const wantMaps = (prefs.tab === 'maps' || prefs.tab === 'mvps' || prefs.show === 'here' || prefs.show === 'bossnia') && !maps;
		const [c, m, raw] = await Promise.all([!cat || stale ? request('cat') : null, wantMaps ? request('maps') : null, request('list')]);
		if (c) { cat = c.map(([id, name, level, race, element, elementLevel, size, mvp]) => ({ id, name, level, race, element, elementLevel, size, mvp: !!mvp })); extra = null; }
		if (m) maps = m.map(([map, warp, mobs]) => ({ map, warp, mobs }));
		stale = false;
		if (mine !== epoch) return;
		merge(raw);
		syncRanks();
		if (!quiet) setMessage('');
	} catch (error) { if (mine === epoch && win.__active && (!quiet || !data)) setMessage(error.message, 'error'); return; }
	if (!win.__active) return;
	draw();
	if (wantsExtra()) loadExtra();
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
			const [, mob, map, state, next] = row.split(':'), key = `${mob}:${map}`, old = found.get(key), cur = { on: +state === 1, next: +state === 0 ? +next : 0, why: { 4: 'outro do grupo está vivo', 5: 'nasce por abates' }[state] };
			if (!old || cur.on || (!old.on && cur.next && (!old.next || cur.next < old.next))) found.set(key, cur);
		}
		aliveSkew = +now - Date.now() / 1000;
		alive = found;
	} catch (_e) { return; }   // sem resposta: fica como estava, e sem dado o botão continua ativo
	if (!win.__active || viewer.active) return;
	if (prefs.tab === 'mvps') drawMvps(); else if (prefs.tab === 'mobs' && info && cat.find(m => m.id === picked)?.mvp) drawDetail();
}
/** Mapa escondido pela opção "Esconder Bossnia". */
const hiddenMap = map => prefs.noBossnia && /^bossnia/.test(map);
const accessNote = map => /^bossnia/.test(map) ? 'Guardião em Prontera (140,180)' : 'sem teleporte';
/** Botão do Auto Caça; de MVP, só ativo com ele vivo. Mapa fora do relógio das Caçadas fica ativo. */
function huntButtons(map, m) {
	const hunt = btn('Auto Caça', () => travel(map, [m.id]), 'be-hunt'), state = m.mvp ? alive?.get(`${m.id}:${map}`) : null, out = [btn('Ir', () => travel(map)), hunt];
	if (!state) return out;
	if (state.on) return [el('small', 'be-have', 'vivo'), ...out];
	const left = Math.ceil((state.next - Date.now() / 1000 - aliveSkew) / 60);
	hunt.disabled = true;
	hunt.title = 'O MVP está morto';
	return [el('small', 'be-dead', state.why ? state.why : !state.next ? 'desligado' : left > 90 ? `nasce em ${Math.floor(left / 60)} h ${left % 60} min` : left > 0 ? `nasce em ${left} min` : 'nascendo'), ...out];
}
/** MVP de instância ou de script: como achar, Ir até a entrada e, se for de episódio, o Guia de Quests. */
function placeBox(id) {
	const { text, go, guide } = MVP_PLACE.get(id), box = el('div', 'be-place');
	box.append(el('span', '', text));
	if (guide) box.append(btn('Guia', () => GuiaQuestsWindow.open()));
	if (go) box.append(btn('Ir', async () => { try { await request(`go ${go.join(' ')}`, 'questui'); setMessage('Boa caçada!', 'good'); } catch (error) { setMessage(error.message, 'error'); } }));
	return box;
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
let viewer = null;
function renderSprites() {
	const now = Date.now();
	if (!win.__active) return;
	viewer.render(now);
	if (now - last < FRAME) return;
	last = now;
	sprites = sprites.filter(s => s.canvas.isConnected);
	if (!viewer.active) for (const s of sprites) drawMob(s.canvas, s.mob, { box: s.box, time: now });
}
function openView(m) {
	viewer.open(nameOf(m), mobSource(m.id), { missing: 'Este monstro não tem imagem em sprite.', sheetLock: m.rank >= SHEET_RANK ? '' : `rank ${RANKS[SHEET_RANK]}, faltam ${fmt(m.steps[SHEET_RANK - 1] - m.kills)} abates` });
}
/** Aviso do servidor: "rank <monstro> <rank> <pontos> <dust> <bônus melhorou>". */
win.serverEvent = function (text) {
	const [verb, id, rank, points, dust, better] = String(text || '').trim().split(/\s+/);
	if (verb === 'mvp') { mvpToast(...String(text).trim().split(/\s+/).slice(1).map(Number)); if (this.__active && !viewer.active) refresh(true); return; }
	if (verb !== 'rank') return;
	WorldData.resetRanks();
	if (mobRank.ranks.has(+id)) { mobRank.ranks.set(+id, +rank); redrawNames(new Set([+id])); }
	const m = cat?.find(x => x.id === +id) || { id: +id, name: '' }, canvas = el('canvas');
	canvas.width = canvas.height = 112;
	loadMob(m.id).then(mob => { if (mob) drawMob(canvas, mob, { time: 0 }); });
	screenToast({ icon: canvas, title: `${nameOf(m)} chegou ao rank ${RANKS[rank]}!`, cls: 'rank', click: () => { prefs.tab = 'mobs'; this.open(); pickLater = m.id; },
		text: `+${points} pontos, ${dust} Dust a receber${+better ? ' · bônus melhorado!' : ''}${REWARDS[rank] ? ` · liberado: ${REWARDS[rank]}` : ''} · clique para ver` });
	if (this.__active && !viewer.active) refresh(true);
};
let pickLater = 0;
// Monstro criado no Editor de monstros entrou, saiu ou mudou de mapa (#1139): os catálogos guardados não valem mais.
window.addEventListener('ro-mobcriado', () => { stale = true; WorldData.resetRanks(); if (win.__active && !viewer.active) refresh(true); });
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
/** Nome do mapa com o tooltip de mapa (#375). */
function mapCell(map) { const s = el('span', 'be-map', mapName(map)); s.dataset.map = map; return s; }
function grid(head, rows) {
	const t = el('table'), tr = el('tr');
	tr.append(...head.map(h => el('th', '', h)));
	t.append(tr, ...rows.map(cells => { const r = el('tr'); r.append(...cells.map(c => { const td = el('td'); td.append(...[].concat(c)); return td; })); return r; }));
	return t;
}
/** Monstros que nascem no mapa onde o personagem está: id -> quantidade. */
/** #778: a lista pedida precisa dos monstros sem spawn? ("Todos", "Sem spawn" ou busca por texto, que procura em todos) */
const wantsExtra = () => prefs.tab === 'mobs' && !solo && (prefs.show === 'all' || prefs.show === 'db' || $('.be-search').value.trim().length >= 2);
/** Pede uma vez os monstros sem spawn e os junta ao catálogo. Falhou: volta a null, e a próxima escolha tenta de novo. */
function loadExtra() {
	if (extra || !cat || !data) return;
	const base = cat;
	extraErr = false;
	extra = request('catdb').then(rows => {
		if (cat !== base) return;   // o catálogo foi relido no meio: este pedido é do antigo
		const have = new Set(cat.map(m => m.id));
		for (const [id, name, level, race, element, elementLevel, size, mvp] of rows)
			if (!have.has(id)) cat.push({ id, name, level, race, element, elementLevel, size, mvp: !!mvp, db: true });
		extra = true;
		merge(data);
		if (win.__active && prefs.tab === 'mobs') drawMobs();
	}).catch(error => { extra = null; extraErr = true; if (win.__active && prefs.tab === 'mobs') { drawMobs(); if (prefs.show === 'db') setMessage(error.message, 'error'); } });
}
function bossniaMobs() {
	const out = new Set();
	for (const { map, mobs } of maps || []) if (/^bossnia/.test(map)) for (const [id] of mobs) out.add(id);
	return out;
}
function hereMobs() {
	const name = String(MapRenderer.currentMap || '').replace(/\.gat$/i, '');
	return new Map(maps?.find(x => x.map === name)?.mobs || []);
}
function filtered() {
	if (solo) return cat.filter(m => m.id === solo);
	const text = $('.be-search').value.trim().toLowerCase(), race = $('.be-race').value, element = $('.be-element').value, size = $('.be-size').value;
	const left = m => m.next - m.kills, show = prefs.show;
	const here = show === 'here' ? hereMobs() : null, boss = show === 'bossnia' ? bossniaMobs() : null;
	// Sem spawn (m.db) só entra em "Todos", em "Sem spawn" e na busca: os outros filtros são de progresso.
	const shown = { here: m => here.has(m.id), all: () => true, db: m => m.db, bossnia: m => boss.has(m.id), near: m => near(m.level) && !m.mvp && !m.db, soon: m => m.kills && m.next && !m.mvp && !m.db,
		new: m => !m.kills && !m.db, mvp: m => m.mvp && !m.db }[show] || (() => true);
	// Busca por texto procura em todos.
	const list = cat.filter(m => (text ? nameOf(m).toLowerCase().includes(text) || String(m.id) === text : shown(m))
		&& (race === '' || m.race === +race) && (element === '' || m.element === +element) && (size === '' || m.size === +size));
	const order = here ? (a, b) => (here.get(b.id) || 0) - (here.get(a.id) || 0) : show === 'soon' ? (a, b) => left(a) - left(b) : show === 'near' ? (a, b) => Math.abs(a.level - data.level) - Math.abs(b.level - data.level) : (a, b) => a.level - b.level;
	return list.sort((a, b) => order(a, b) || a.id - b.id);
}
function drawMobs() {
	const list = filtered(), pages = Math.max(1, Math.ceil(list.length / PAGE)), only = $('.be-solo');
	only.hidden = !solo;
	if (solo) only.textContent = `Só ${nameOf(list[0] || { id: solo, name: '' })} ×`;
	page = Math.max(0, Math.min(page, pages - 1));
	$('.be-list').replaceChildren(...(list.length ? list.slice(page * PAGE, (page + 1) * PAGE).map(m => {
		const card = btn('', () => pick(m.id), `be-card${m.id === picked ? ' on' : ''}${m.kills ? '' : ' new'}`);
		card.dataset.id = m.id;
		card.append(badge(m.rank), sprite(m.id, 220), el('b', '', nameOf(m)), el('small', m.mvp ? 'be-mvp' : '', `${m.mvp ? 'MVP · ' : ''}Nv ${m.level} · ${RACES[m.race] || ''}`),
			el('small', '', m.db ? 'Sem spawn · só consulta' : m.next ? `${fmt(m.kills)} / ${fmt(m.next)}` : `${fmt(m.kills)} abates`), bar(m));
		card.title = m.db ? `${nameOf(m)}: não nasce em nenhum mapa; não conta abates nem pontos` : nameOf(m);
		return card;
	}) : [el('div', 'be-empty', prefs.show === 'here' ? 'Nenhum monstro nasce neste mapa.' : prefs.show === 'db' && extraErr ? 'Não deu para ler os monstros sem spawn. Clique em ↻ para tentar de novo.' : prefs.show === 'db' && extra !== true ? 'Lendo os monstros sem spawn…'
		: prefs.show === 'bossnia' ? 'A Bossnia está sem chefes (ou desligada).' : 'Nenhum monstro com esses filtros.')]));
	$('.be-pages span').textContent = `${page + 1} de ${pages} · ${fmt(list.length)} monstros`;
	$('.be-prev').disabled = page === 0;
	$('.be-next').disabled = page >= pages - 1;
}
/** #1193: a ficha não veio. No lugar do "Lendo…", um texto que deixa pedir de novo. */
let infoErr = false;
function retryNote(cls) {
	const n = el('div', cls, 'Sem resposta do servidor. Clique aqui para tentar de novo ↻');
	n.style.cursor = 'pointer';
	n.addEventListener('click', () => pick(picked));
	return n;
}
async function pick(id) {
	picked = id; info = null; infoErr = false;
	root().querySelectorAll('.be-card').forEach(c => c.classList.toggle('on', +c.dataset.id === id));
	drawDetail();
	$('.be-detail').scrollTop = 0;
	try { const raw = await request(`get ${id}`); if (picked === id) { info = raw; drawDetail(); if (cat.find(m => m.id === id)?.mvp) readAlive(); } } catch (error) { if (picked === id) { infoErr = true; drawDetail(); } setMessage(error.message, 'error'); }
}
function drops(title, list) {
	if (!list.length) return [];
	const box = el('div', 'be-drops');
	// Drop comum: [item, chance, 0, chance com os seus bônus] (como o @mobinfo); extra do mapa: [item, chance, mapas].
	box.append(...[...list].sort((a, b) => (b[3] ?? b[1]) - (a[3] ?? a[1])).map(([id, rate, count, mine = rate]) => {
		const row = el('div', 'be-drop'), text = el('span', '', itemName(plain(id)));
		text.append(el('small', '', DropChance.text(rate, mine, 'm') + (count && info.maps.length > count ? ` em ${fmt(count)} de ${fmt(info.maps.length)} mapas` : '')));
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
		if (REWARDS[i + 1]) s.append(el('small', '', REWARDS[i + 1]));
		if (i === 0) s.title = 'O alvo do Auto Caça na tela passa a mostrar o HP deste monstro';
		steps.append(s);
	});
	const out = [head, steps];
	if (m.mvp) {
		const line = el('div', 'be-mastery');
		line.append(starBox(m), el('span', '', m.mastery.best ? `Melhor luta: ${clock(m.mastery.best)}, com ${m.mastery.who}` : 'Nenhuma luta cronometrada ainda'));
		out.push(line);
	}
	if (!info) out.push(infoErr ? retryNote('be-empty') : el('div', 'be-empty', 'Lendo mapas e drops…'));
	else {
		out.push(...drops('Drops', info.drops), ...drops('Prêmio de MVP', info.mvp), ...drops('Drops extras do mapa', info.extra));
		const stats = el('div', 'be-stats');
		for (const [label, value] of [['HP', fmt(info.hp)], ['ATK', `${fmt(info.atk[0])} a ${fmt(info.atk[1])}`], ['DEF', fmt(info.def)], ['MDEF', fmt(info.mdef)], ['EXP base', fmt(info.exp)], ['EXP classe', fmt(info.job)],
			['HIT', fmt(info.hit)], ['FLEE', fmt(info.flee)], ['STR', info.str], ['AGI', info.agi], ['VIT', info.vit], ['INT', info.int], ['DEX', info.dex], ['LUK', info.luk],
			['Alcance', info.range], ['Agressivo', info.aggro ? 'sim' : 'não'], ...(info.mexp ? [['EXP de MVP', fmt(info.mexp)]] : [])]) stats.append(el('span', '', label), el('b', '', String(value)));
		out.push(el('h4', '', 'Atributos'), stats);
		const places = info.maps.filter(([map]) => !hiddenMap(map));
		out.push(el('h4', '', 'Onde encontrar'), places.length ? grid(['Mapa', 'Qtd', 'Do mapa', ''], places.sort((a, b) => b[1] - a[1]).map(([map, qty, all, warp]) =>
			[mapCell(map), fmt(qty), `${Math.round(qty / all * 100)}%`, warp ? huntButtons(map, m) : accessNote(map)])) : el('div', '', info.maps.length ? 'Só na Bossnia, escondida nesta lista.' : MVP_PLACE.has(m.id) ? '' : m.db ? 'Não nasce em nenhum mapa: só consulta, não conta abates nem pontos.' : 'Não nasce em nenhum mapa.'));
		if (MVP_PLACE.has(m.id)) out.push(placeBox(m.id));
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
			chip.dataset.mob = mob.id;   // tooltip de monstro (#371) no lugar do title
			list.append(chip);
		}
		return [mapCell(r.map), fmt(r.level), r.score.toLocaleString('pt-BR', { maximumFractionDigits: 1 }), list, r.warp ? [btn('Ir', () => travel(r.map)), btn('Auto Caça', () => travel(r.map, r.mobs.map(x => x.mob.id)), 'be-hunt')] : accessNote(r.map)];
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
	for (const { map, warp, mobs } of maps || []) if (!hiddenMap(map)) for (const [id] of mobs) where.set(id, [...(where.get(id) || []), { map, warp }]);
	const rows = cat.filter(m => m.mvp && !m.db && (!text || nameOf(m).toLowerCase().includes(text) || (where.get(m.id) || []).some(w => mapName(w.map).toLowerCase().includes(text)) || (MVP_PLACE.get(m.id)?.text || '').toLowerCase().includes(text))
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
		if (MVP_PLACE.has(m.id)) places.append(placeBox(m.id));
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
	$('.be-bossnia').hidden = tab !== 'mobs' && tab !== 'mvps';
	$('.be-bossnia input').checked = !!prefs.noBossnia;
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
/** Abre numa aba; com `id`, mostra o monstro. Usado pelo Compêndio. */
win.openTab = function (tab, id = 0) { solo = 0; prefs.tab = tab; pickLater = id; this.open(); };
/** Abre (ou traz para a frente) mostrando só este monstro, já escolhido. Usado pela Bossnia. */
win.showMob = function (id) { solo = id; page = 0; prefs.tab = 'mobs'; pickLater = id; if (this.__active) this.focus(); this.open(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
/** Mínimo da janela inteira e conversão única do tamanho salvo antes do #1016 (h = altura da lista). */
function applySize() {
	const box = $('#BestiarioWindow'), main = $('.be-main');
	const rest = box && main && box.offsetHeight ? box.offsetHeight - main.offsetHeight : 0;   // 0 = ainda fora da tela
	if (rest) MIN.h = SIZE.minH + rest;
	if (!prefs.rs && rest) {
		prefs.rs = 1;
		prefs.bh = prefs.h && prefs.h !== SIZE.h ? Math.round(prefs.h + rest) : 0;
		if (prefs.w === SIZE.w) prefs.w = 0;
		delete prefs.h;
		prefs.save?.();
	}
	resizer?.apply();
}
function initResize() {
	resizer = WinResize.attach(win, { box: () => $('#BestiarioWindow'), prefs, min: MIN, keyH: 'bh' });
}
win.init = function () {
	// tooltips (#371, #375): cartões da grade e chips de monstro; nomes de mapa
	MobTooltip.delegate(this.getRoot(), '.be-card[data-id]', n => +n.dataset.id, { foot: ['Clique: ficha'] });
	MobTooltip.delegate(this.getRoot(), '.be-chip[data-mob]', n => +n.dataset.mob);
	MapTooltip.delegate(this.getRoot(), '[data-map]', n => n.dataset.map);
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.be-title');
	initResize();
	viewer = createViewer($('#BestiarioWindow'), text => setMessage(text, 'error'));
	const options = (sel, label, list) => $(sel).append(...[['', label], ...list].map(([value, text]) => { const o = el('option', '', text); o.value = value; return o; }));
	options('.be-race', 'Todas as raças', Array.from({ length: 10 }, (_, i) => [i, RACES[i]]));
	options('.be-element', 'Todos os elementos', Array.from({ length: 10 }, (_, i) => [i, ELEMENTS[i]]));
	options('.be-size', 'Todos os tamanhos', [0, 1, 2].map(i => [i, SIZES[i]]));
	const again = () => { solo = 0; page = 0; if (data) draw(); };
	$('.be-solo').addEventListener('click', again);
	for (const s of ['.be-race', '.be-element', '.be-size']) $(s).addEventListener('change', again);
	$('.be-search').addEventListener('input', () => { again(); if (data && wantsExtra()) loadExtra(); });
	$('.be-show').addEventListener('change', event => {
		prefs.show = event.target.value; prefs.save?.(); again();
		if ((prefs.show === 'here' || prefs.show === 'bossnia') && !maps) refresh(true); else if (data && wantsExtra()) loadExtra();
	});
	$('.be-near input').addEventListener('change', event => { prefs.near = event.target.checked; prefs.save?.(); again(); });
	$('.be-bossnia input').addEventListener('change', event => { prefs.noBossnia = event.target.checked; prefs.save?.(); if (data) draw(); });
	$('.be-only input').addEventListener('change', event => { prefs.only = event.target.checked; prefs.save?.(); });
	$('.be-names').addEventListener('change', event => { mobRank.always = prefs.names = Number(event.target.value); prefs.save?.(); });
	$('.be-prev').addEventListener('click', () => { page--; drawMobs(); });
	$('.be-next').addEventListener('click', () => { page++; drawMobs(); });
	$('.be-claim').addEventListener('click', claim);
	$('.be-refresh').addEventListener('click', () => refresh());
	$('.be-close').addEventListener('click', () => this.close());
	$('.be-help').addEventListener('click', () => { $('.be-over').hidden = false; });
	$('.be-help-done').addEventListener('click', () => { $('.be-over').hidden = true; });
	root().querySelectorAll('.be-tabs button').forEach(b => b.addEventListener('click', () => { solo = 0; prefs.tab = b.dataset.tab; prefs.save?.(); draw(); refresh(true); }));
	keyControl = mountHotkeyControl({
		root: root(), record: $('.be-key'), clear: $('.be-key-clear'), theme: 'dark',
		get: hotkey.key, set: hotkey.set
	});
};
// Renderer.stop() limpa os callbacks no teleporte: registra de novo.
win.onAppend = function () {
	Renderer.render(renderSprites);
	draw();
	applySize();
	clearInterval(aliveTimer);
	aliveTimer = setInterval(() => { if (prefs.tab === 'mvps' || (prefs.tab === 'mobs' && cat?.find(m => m.id === picked)?.mvp)) readAlive(); }, 30000);
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (!$('.be-over').hidden) $('.be-over').hidden = true; else if (viewer.active) viewer.close(); else this.close();
	return false;
};
win.onRemove = function () {
	Renderer.stop(renderSprites);
	clearInterval(aliveTimer);
	viewer.close();
	keyControl?.cancel?.();
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.();
};
// Só vale dentro do mapa: o ícone está montado.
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
// Atalho pelo hub (épico 40): abre/fecha no mapa; a HUD lê a tecla do hub (icon.hotkey). prefs.hotkey segue como cópia.
const hotkey = Hotkeys.register({
	id: 'bestiario.open', label: 'Abrir o Bestiário', module: 'Bestiário', group: 'midgard', icon: bestiarioIcon,
	legacy: { prefs: prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});
export default UIManager.addComponent(win);
