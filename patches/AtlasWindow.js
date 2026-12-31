/**
 * Atlas de mapas (épico 22, #338-#346): todos os mapas com monstros, drops e nível; títulos e notas da conta em
 * qualquer mapa; favoritos da conta ou do personagem, em grupos; busca por item, monstro, mapa ou título; sugestões;
 * mapa-múndi com balões; teleporte rápido. Servidor: @atlasui (midgard/atlas.hpp), que valida tudo.
 * Substitui o mod world-map-teleport. Prévia aprovada: %APPDATA%/Ragnarok Offline/previews/atlas-de-mapas.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';   // #1016: bordas e cantos
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Client from 'Core/Client.js';
import Session from 'Engine/SessionStorage.js';
import ClientData from 'Plugins/Ragnarok/ClientData.mjs';
import DB from 'DB/DBManager.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemTooltip, { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import Navigation from 'UI/Components/Navigation/Navigation.js';
import BestiarioWindow from 'UI/Components/BestiarioWindow/BestiarioWindow.js';
import { bounds, drawMob, loadMob } from 'UI/Components/BestiarioWindow/MobSprite.js';
import { RACES, ELEMENTS, SIZES, el, elementWeak, mapImage, mobName, minimap, screenToast, serverMobNames } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import { drawPins, hotPins, mapOfSection, midgard, regionOf, worldById, worldOf, worlds, PIN_CSS } from './AtlasMundo.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';
import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import html from './AtlasWindow.html?raw';
import css from './AtlasWindow.css?raw';

const CMD = 'atlasui';
const KINDS = [['Cidade', 'k0'], ['Campo', 'k1'], ['Dungeon', 'k2'], ['Outro', 'k3']];
const FLAGS = [[1, 'sem Asa de Mosca'], [2, 'sem memo'], [4, 'PvP'], [8, 'GvG'], [16, 'sem Galho'], [32, 'sem salvar']];
const RANKS = ['—', 'C', 'B', 'A', 'S'];
const COLORS = ['#e0a33a', '#3cb5a0', '#e05a5a', '#9a7be0', '#5aa0e0', '#9bc95a', '#e07ab8', '#c9c9c9'];
const NO_GROUP = { id: 0, n: 'Sem grupo', c: '#8a93a6' }; // tema: dado (cor de grupo)
const BELOW = 15, ABOVE = 10;   // "perto do meu nível": igual ao servidor (atlas.cpp)
/** Tipo do item no servidor (item_db) -> filtro dos drops. */
const kindOf = type => type === 6 ? 'card' : [4, 5, 8, 12].includes(type) ? 'equip' : [0, 2, 11, 18].includes(type) ? 'use' : 'etc';

const win = new GUIComponent('AtlasWindow', css + PIN_CSS);
win.render = () => html;
const icon = new GUIComponent('AtlasIcon', ':host{--ui-mod:#8a9ec6;right:3px;top:380px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button class="ui-hudbtn" title="Atlas de mapas"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/><path style="stroke:var(--ui-gold)" d="M18 2.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;
const quick = new GUIComponent('AtlasRapido', `
:host{left:calc(50% - 280px);top:90px;width:560px}
.pal{background:var(--ui-bg);border:1px solid var(--ui-win-line);border-radius:var(--ui-r-lg);box-shadow:var(--ui-shadow);overflow:hidden;font:var(--ui-fs)/1.4 var(--ui-font);color:var(--ui-tx)}
.pal *{box-sizing:border-box}
input{width:100%;border:0;border-bottom:1px solid var(--ui-line);background:var(--ui-panel);color:var(--ui-tx);padding:12px 14px;font:calc(var(--ui-fs) + 3px) var(--ui-font);outline:0}
.opts{max-height:360px;overflow:auto;padding:4px 0}
.opt{display:flex;align-items:center;gap:9px;padding:5px 12px;cursor:pointer}.opt.on,.opt:hover{background:var(--ui-sel)}
.opt.on:hover { filter: var(--ui-hov-f); }
.pic{width:34px;height:34px;flex:none;border-radius:min(4px, var(--ui-r-max, 99px));overflow:hidden;background:var(--ui-panel);border:1px solid var(--ui-line)}.pic img{width:100%;height:100%;object-fit:cover;image-rendering:pixelated}
.opt b{display:block;font-size:var(--ui-fs)}.opt small{color:var(--ui-tx-2)}.opt .r{margin-left:auto;color:var(--ui-tx-2);white-space:nowrap}
.foot{padding:6px 12px;font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-3);border-top:1px solid var(--ui-line);display:flex;gap:14px}
kbd{font:calc(var(--ui-fs) - 2px) var(--ui-font);padding:0 5px;border:1px solid var(--ui-line-2);border-bottom-width:2px;border-radius:min(4px, var(--ui-r-max, 99px));color:var(--ui-tx);background:var(--ui-tile)}
.none{padding:12px;color:var(--ui-tx-2)}
`);
quick.render = () => '<div class="pal"><input placeholder="Para onde? Digite um título, favorito ou mapa"><div class="opts"></div><div class="foot"><span><kbd>↑</kbd><kbd>↓</kbd> escolher</span><span><kbd>Enter</kbd> teleportar</span><span><kbd>Esc</kbd> fechar</span><span style="margin-left:auto">Favoritos e títulos primeiro</span></div></div>';

const prefs = Preferences.get('AtlasWindow', { x: 120, y: 40, w: 0, h: 0, split: 0, splitWorld: 0, world: '', rsrc: '1', hotkey: null, quickKey: null, tab: 'all', kind: '', sort: 'rel', drops: 'all', near: false, pinNames: 'fit', pinFilter: 'all', pinList: true }, 1.0);
let ask = null, keepOpen = false, keyControl = null, quickControl = null, epoch = 0;
/** Catálogo (uma vez por sessão), dados da conta e caches por mapa/item. */
let cat = null, acct = null, acctAt = 0, sugg = null;
const details = new Map(), itemMaps = new Map();
const TABS = ['all', 'fav', 'recent', 'sugg', 'world'];
const ui = { tab: TABS.includes(prefs.tab) ? prefs.tab : 'all', rsrc: prefs.rsrc === '0' ? '0' : '1', world: prefs.world || '', sel: '', item: 0, mob: 0, text: '', kind: prefs.kind ?? '', drops: prefs.drops || 'all', editing: false, favScope: '', tmpTg: null };

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
const fmt = n => Number(n || 0).toLocaleString('pt-BR');
const fmt2 = n => n > 0 && n < 0.01 ? '<0,01' : n >= 10 ? Math.round(n).toLocaleString('pt-BR') : n.toLocaleString('pt-BR', { maximumFractionDigits: n >= 1 ? 1 : 2 });
const pct = rate => `${(rate / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 3 })}%`;   // 0,001% -> %
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plain = id => ({ ITID: id, IsIdentified: 1 });
const display = id => DB.getMapName(`${id}.rsw`, '') || id;
const curMap = () => String(MapRenderer.currentMap || '').replace(/\.gat$/i, '');
const ago = s => s < 3600 ? `há ${Math.max(1, Math.round(s / 60))} min` : s < 86400 ? `há ${Math.round(s / 3600)} h` : s < 172800 ? 'ontem' : `há ${Math.round(s / 86400)} dias`;
const dur = min => min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
/** Rodapé e, se for resultado de ação (tom), aviso no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela"). */
function setMessage(text, tone = '') { const box = $('.at-message'); if (!box) return; box.textContent = text; box.className = `at-message ${tone}`; UiTheme.winResult(win, text, tone); }
function btn(text, click, cls = '') { const b = el('button', cls, text); b.addEventListener('click', click); return b; }
const toHex = text => [...new TextEncoder().encode(text)].map(b => b.toString(16).padStart(2, '0')).join('') || '-';

// ---------------------------------------------------------------- servidor
async function request(line, cmd = CMD, timeout = 20000) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask(cmd, line, timeout)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '0');
}
async function loadCat(force = false) {
	if (cat && !force) return;
	const raw = await request('cat', CMD, 60000);
	const mobs = new Map(raw.mobs.map(([id, name, lv, race, ele, eleLv, size, mvp]) => [id, { id, name, lv, race, ele, eleLv, size, mvp: !!mvp }]));
	const maps = raw.maps.map(([id, kind, warp, flags, lvAvg, lvMin, lvMax, tot, race, racePct, ele, eleLv, elePct, expHp, mvp, list]) =>
		({ id, kind, warp: !!warp, flags, lvAvg, lvMin, lvMax, tot, race, racePct, ele, eleLv, elePct, expHp: expHp / 100, mvp, mobs: list, display: display(id) }));
	cat = { lv: raw.lv, cur: raw.cur, maps, byId: new Map(maps.map(m => [m.id, m])), mobs, items: new Set(raw.items), mobMaps: new Map(), itemIndex: null };
	for (const m of maps) for (const [id] of m.mobs) (cat.mobMaps.get(id) || cat.mobMaps.set(id, []).get(id)).push(m.id);
	// monstro que a tabela do client não conhece (ex.: #22470 Anemone): o nome do servidor vale para o mobName de todas as janelas
	for (const m of mobs.values()) if (m.name && mobName(m.id).startsWith('Monstro #')) serverMobNames.set(m.id, m.name);
	WorldData.emit('cat');
}
async function loadAcct() {
	const raw = await request('data');
	acctAt = Date.now();
	acct = {
		titles: new Map(raw.titles.map(([map, t, n]) => [map, { t, n }])),
		favs: new Map(raw.favs.map(([map, s, g, o, tg]) => [map, { s, g, o, tg }])),
		groups: raw.groups.map(([id, n, c]) => ({ id, n, c })),
		recent: raw.recent.map(([map, secs, src]) => [map, secs, src ? 1 : 0]),
	};
	WorldData.emit('acct');
}
/** Recentes de uma origem (#356): 1 = teleportes pelo Atlas, 0 = todo mapa em que entrou. */
const recentOf = src => (acct?.recent || []).filter(r => r[2] === src);
/** Mapa -> segundos desde a última vez, juntando as duas origens. */
function recentMap() {
	const out = new Map();
	for (const r of acct?.recent || []) { const s = recentAgo(r); if (!out.has(r[0]) || s < out.get(r[0])) out.set(r[0], s); }
	return out;
}
const titleOf = id => acct?.titles.get(id)?.t || '';
const noteOf = id => acct?.titles.get(id)?.n || '';
const groupOf = id => acct?.groups.find(g => g.id === acct.favs.get(id)?.g) || NO_GROUP;
const mapInfo = id => cat?.byId.get(id) || { id, kind: 3, warp: true, flags: 0, lvAvg: 0, lvMin: 0, lvMax: 0, tot: 0, mobs: [], mvp: 0, display: display(id) };
const mobLabel = id => { const own = mobName(id); return own.startsWith('Monstro #') ? cat?.mobs.get(id)?.name || own : own; };
const recentAgo = r => r[1] + Math.round((Date.now() - acctAt) / 1000);

async function refresh(quiet = false, force = false) {
	const mine = ++epoch;
	if (!quiet) setMessage(cat && !force ? 'Atualizando…' : 'Lendo os mapas…');
	try {
		await Promise.all([loadCat(force), loadAcct()]);
		if (force) { details.clear(); itemMaps.clear(); sugg = null; }
	} catch (error) { if (win.__active) setMessage(error.message, 'error'); return; }
	if (mine !== epoch || !win.__active) return;
	setMessage('');
	if (pendingSection) { ui.sel = mapOfSection(pendingSection, cat.maps.map(m => m.id)); pendingSection = null; }
	if (!ui.sel || !cat.byId.has(ui.sel)) ui.sel = cat.byId.has(curMap()) ? curMap() : cat.maps.find(m => m.tot)?.id || '';
	draw();
	pick(ui.sel, true);
}
async function act(work, done = '') {
	try { await work(); if (done) setMessage(done, 'good'); } catch (error) { setMessage(error.message, 'error'); try { await loadAcct(); } catch (_e) { /* fica a mensagem */ } }
	if (win.__active) draw();
}

// ---------------------------------------------------------------- filtros
const nearMe = m => m.lvAvg && m.lvAvg >= cat.lv - BELOW && m.lvAvg <= cat.lv + ABOVE;
const mobQty = m => m.mobs.find(([id]) => id === ui.mob)?.[1] || 0;
const perOf = m => itemMaps.get(ui.item)?.get(m.id) || 0;
function matchesText(m, q) {
	if (!q) return true;
	return fold(m.display).includes(q) || m.id.includes(q) || fold(titleOf(m.id)).includes(q) || fold(noteOf(m.id)).includes(q) || m.mobs.some(([id]) => fold(mobLabel(id)).includes(q));
}
/** `solto`: mapas do tipo Outros entram mesmo sem título nem favorito (Recentes); os outros filtros valem para eles também (#1746). */
function filtered(base, solto = false) {
	const q = fold(ui.text), min = +$('.at-lvmin').value || 0, max = +$('.at-lvmax').value || 9999, race = $('.at-race').value, elem = $('.at-elem').value;
	// #1746: pelo nível médio, o número em destaque na linha. Pela faixa inteira (1–142) quase todo mapa entrava em qualquer busca.
	const byLevel = $('.at-lvmin').value || $('.at-lvmax').value, items = ui.item ? itemMaps.get(ui.item) : null;
	// #678: caixas lidas uma vez, não uma por mapa
	const near = $('.at-near').checked, warp = $('.at-fwarp').checked, titled = $('.at-ftitle').checked, mvp = $('.at-fmvp').checked;
	return base.filter(m => (ui.kind === '' ? solto || m.kind !== 3 || titleOf(m.id) || acct?.favs.has(m.id) || q : m.kind === +ui.kind) && matchesText(m, q)
		&& (!ui.item || items?.has(m.id)) && (!ui.mob || mobQty(m))
		&& (!byLevel || (m.lvAvg && m.lvAvg >= min && m.lvAvg <= max)) && (!near || nearMe(m))
		&& (race === '' || (m.lvAvg && m.race === +race)) && (elem === '' || (m.lvAvg && m.ele === +elem))
		&& (!warp || m.warp) && (!titled || titleOf(m.id)) && (!mvp || m.mvp));
}
const collator = new Intl.Collator();   // #678: bem mais rápido que localeCompare em 540 mapas
function sorted(list) {
	const by = {
		rel: (a, b) => ui.item ? perOf(b) - perOf(a) : ui.mob ? mobQty(b) - mobQty(a)
			: (!!titleOf(b.id) - !!titleOf(a.id)) || (acct.favs.has(b.id) - acct.favs.has(a.id)) || (a.kind === 3) - (b.kind === 3) || collator.compare(a.display, b.display),
		name: (a, b) => collator.compare(titleOf(a.id) || a.display, titleOf(b.id) || b.display),
		lv: (a, b) => a.lvAvg - b.lvAvg || a.lvMax - b.lvMax, qty: (a, b) => b.tot - a.tot, exp: (a, b) => b.expHp - a.expHp,
	}[$('.at-sort').value] || (() => 0);
	return list.sort(by);
}

// ---------------------------------------------------------------- sprites
let sprites = [];
const lazy = new WeakMap();
const seenBy = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting) { seenBy.unobserve(e.target); lazy.get(e.target)?.(); } });
/** Sprite parado do monstro; anima com o mouse em cima. */
function sprite(id, size) {
	const canvas = el('canvas');
	canvas.width = canvas.height = size * 2;
	lazy.set(canvas, () => loadMob(id).then(mob => {
		if (!mob) return;
		const s = { canvas, mob, box: bounds(mob, 0) };
		drawMob(canvas, mob, { box: s.box, time: 0 });
		sprites.push(s);
	}));
	seenBy.observe(canvas);
	return canvas;
}
function animate() {
	sprites = sprites.filter(s => s.canvas.isConnected);
	if (!sprites.length) return;
	// #678: uma consulta de :hover por raiz, não um closest + matches por sprite a cada 100 ms
	const hot = [];
	for (const rt of new Set(sprites.map(s => s.canvas.getRootNode()))) hot.push(...rt.querySelectorAll(':is(tr,.at-opt,.at-chip):hover'));
	if (!hot.length) return;
	const now = Date.now();
	for (const s of sprites) if (hot.some(h => h.contains(s.canvas))) drawMob(s.canvas, s.mob, { box: s.box, time: now });
}

// ---------------------------------------------------------------- lista
function tags(m) {
	const out = [el('span', `tag ${KINDS[m.kind][1]}`, KINDS[m.kind][0])];
	if (m.lvMax) { const t = el('span', 'tag', `Nv ${m.lvAvg} `); t.title = 'Nível médio dos monstros (mínimo a máximo)'; t.append(el('small', '', `${m.lvMin}–${m.lvMax}`)); out.push(t); }
	if (m.tot) out.push(el('span', 'tag', `${fmt(m.tot)} monstros`));
	if (m.mvp) out.push(el('span', 'tag mvp', 'MVP'));
	if (!m.warp) out.push(el('span', 'tag nowarp', 'sem teleporte'));
	if (noteOf(m.id)) { const t = el('span', 'tag note', 'nota'); t.title = noteOf(m.id); out.push(t); }
	return out;
}
function row(m, { drag = false, extra = null, when = null } = {}) {
	const t = titleOf(m.id), f = acct.favs.get(m.id), r = el('div', `at-row${m.id === ui.sel ? ' on' : ''}`);
	r.dataset.map = m.id;
	if (drag) { r.draggable = true; r.append(el('span', 'grip', '⋮⋮')); }
	const name = el('div', 'at-t1');
	if (f) { const dot = el('i', 'dot'); dot.style.background = groupOf(m.id).c; dot.title = groupOf(m.id).n; name.append(dot); }
	name.append(t || m.display);
	const sub = el('div', 'at-t2');
	if (when !== null) sub.append(el('span', 'ago', ago(when)), ' · ');
	sub.append(t ? `${m.display} · ${m.id}` : m.id);
	const text = el('div');
	text.style.minWidth = '0';
	text.append(name, sub);
	if (extra) text.append(extra);
	const t3 = el('div', 'at-t3');
	t3.append(...tags(m));
	text.append(t3);
	const side = el('div', 'at-side');
	if (ui.item && perOf(m)) {
		const k = el('div', 'at-metric'), s = el('span');
		k.append(ItemSlot.img(plain(ui.item)), fmt2(perOf(m) / 1000));
		s.append(k, el('small', '', 'a cada 100 abates'));
		side.append(s);
	} else if (ui.mob) {
		const k = el('div', 'at-metric');
		k.append(sprite(ui.mob, 22), String(mobQty(m)));
		side.append(k, el('small', '', 'no mapa'));
	}
	const star = el('button', `at-star${f ? ' on' : ''}`, f ? '★' : '☆');
	star.dataset.star = m.id;
	star.title = f ? 'Tirar dos favoritos' : 'Favoritar';
	side.append(star);
	if (f) side.append(el('span', 'at-scope', f.s ? 'personagem' : 'conta'));
	r.append(minimap(m.id, 'at-mm'), text, side);
	return r;
}
/**
 * Linha da aba Todos guardada por mapa (#678): ☆, nota, título, filtro e ordem só refazem a linha cujo conteúdo mudou;
 * as outras voltam prontas (minimapa já carregado). Com filtro de monstro a linha tem sprite animado e é refeita sempre.
 */
const rowCache = new Map();
function rowKey(m) {
	const f = acct.favs.get(m.id), g = f ? groupOf(m.id) : null;
	return [titleOf(m.id), noteOf(m.id), f ? `${f.s}:${g.c}:${g.n}` : '', ui.item, ui.item ? perOf(m) : 0].join('\u0001');
}
function cachedRow(m) {
	if (ui.mob) return row(m);
	const key = rowKey(m), hit = rowCache.get(m.id);
	if (hit && hit.m === m && hit.key === key) { hit.r.classList.toggle('on', m.id === ui.sel); return hit.r; }
	const r = row(m);
	rowCache.set(m.id, { m, key, r });
	return r;
}
function empty(text) { const d = el('div', 'at-empty'); d.innerHTML = text; return d; }
function drawList() {
	const box = $('.at-list'), top = box.scrollTop;
	box.classList.toggle('at-world', ui.tab === 'world');
	$('.at-body').classList.toggle('world', ui.tab === 'world');
	$('.at-filters').hidden = ui.tab === 'world';
	const ordem = $('.at-sort');   // #1746: nas outras abas a ordem é a delas (sua, por data, ou a da sugestão)
	ordem.disabled = ui.tab !== 'all';
	ordem.title = ordem.disabled ? 'A ordem vale na aba Todos' : '';
	if (!cat || !acct) { box.replaceChildren(empty('Lendo os mapas…')); return; }
	if (ui.tab === 'world') { drawWorld(box); return; }
	if (ui.tab === 'all') {
		const list = sorted(filtered(cat.maps.slice()));
		$('.at-count').textContent = `${fmt(list.length)} de ${fmt(cat.maps.length)} mapas`;
		box.replaceChildren(...(list.length ? list.map(cachedRow) : [empty(ui.item && itemMaps.get(ui.item)?.size === 0 ? 'Esse item não cai de monstro de mapa (pode vir de caixa, quest ou loja).' : 'Nenhum mapa com esses filtros.')]));
	} else if (ui.tab === 'fav') drawFavs(box);
	else if (ui.tab === 'recent') {
		const src = +ui.rsrc, list = recentOf(src).map(r => [mapInfo(r[0]), recentAgo(r)]).filter(([m]) => filtered([m], true).length);
		$('.at-count').textContent = src ? `${list.length} teleportes pelo Atlas` : `${list.length} mapas visitados`;
		const head = el('div', 'at-ghead static'), seg = el('span', 'at-seg');
		for (const [s, n, tip] of [['1', 'Pelo Atlas', 'Mapas para onde você foi pelo Atlas, @ir ou teleporte rápido (últimos 30)'], ['0', 'Todos os mapas', 'Todo mapa em que você entrou, de qualquer jeito (últimos 60)']]) {
			const b = btn(n, () => { ui.rsrc = prefs.rsrc = s; prefs.save?.(); ClientData.touch('atlas'); draw(); }, ui.rsrc === s ? 'on' : '');
			b.title = tip;
			seg.append(b);
		}
		head.append(seg, el('span', 'at-rhint', src ? 'teleportes pelo Atlas, @ir e teleporte rápido · até 30' : 'todo mapa em que você entrou · até 60'));
		const clear = btn('Limpar esta lista', () => act(async () => { await request(`clearrecent ${src}`); acct.recent = acct.recent.filter(r => r[2] !== src); }));
		const foot = el('div', 'at-empty');
		foot.append(clear);
		box.replaceChildren(head, ...(list.length ? [...list.map(([m, s]) => row(m, { when: s })), foot]
			: [empty(src ? 'Os mapas para onde você for pelo Atlas aparecem aqui.' : 'Os mapas onde você entrar aparecem aqui.')]));
	} else drawSugg(box);
	box.scrollTop = top;
}
function drawFavs(box) {
	const scope = ui.favScope, all = [...acct.favs.keys()].map(mapInfo), list = filtered(all.map(m => ({ ...m, kind: m.kind === 3 ? 3 : m.kind })))
		.filter(m => scope === '' || acct.favs.get(m.id).s === +scope);
	const shown = new Set(list.map(m => m.id));
	$('.at-count').textContent = `${acct.favs.size} favoritos`;
	const head = el('div', 'at-ghead static'), seg = el('span', 'at-seg');
	for (const [s, n] of [['', 'Todos'], ['0', 'Da conta'], ['1', 'Deste personagem']]) seg.append(btn(n, () => { ui.favScope = s; drawList(); }, scope === s ? 'on' : ''));
	const add = el('span', 'gact');
	add.append(btn('+ Grupo', () => groupDialog(null)));
	head.append(seg, add);
	const out = [head];
	for (const g of [...acct.groups, NO_GROUP]) {
		const items = [...shown].filter(id => (acct.favs.get(id).g || 0) === g.id && (g.id === 0 || acct.groups.some(x => x.id === g.id)) || (g.id === 0 && !acct.groups.some(x => x.id === acct.favs.get(id).g) && acct.favs.get(id).g !== 0))
			.sort((a, b) => acct.favs.get(a).o - acct.favs.get(b).o).map(mapInfo);
		if (!items.length && g.id === 0) continue;
		const h = el('div', 'at-ghead'), dot = el('i', 'dot');
		h.dataset.group = g.id;
		dot.style.background = g.c;
		h.append(dot, g.n, el('small', '', String(items.length)));
		if (g.id) {
			dot.title = 'Trocar nome ou cor';
			dot.addEventListener('click', () => groupDialog(g));
			const acts = el('span', 'gact');
			acts.append(btn('Renomear', () => groupDialog(g)), btn('Apagar', () => act(async () => {
				await request(`ungroup ${g.id}`);
				acct.groups = acct.groups.filter(x => x.id !== g.id);
				for (const f of acct.favs.values()) if (f.g === g.id) f.g = 0;
			}, `Grupo ${g.n} apagado; os favoritos dele ficaram sem grupo.`)));
			h.append(acts);
		}
		out.push(h, ...(items.length ? items.map(m => row(m, { drag: true })) : [empty('Arraste favoritos para cá.')]));
	}
	box.replaceChildren(...(acct.favs.size ? out : [head, empty('Clique na ☆ de um mapa para favoritar.')]));
}
const SUGG = 8;   // quantas por seção
/** #1746: os filtros da barra valem aqui também. Sem nível escolhido, "para o seu nível" e o Bestiário ficam perto do seu. */
function suggFor() {
	const min = $('.at-lvmin').value, max = $('.at-lvmax').value, faixa = !!(min || max), nivel = m => (faixa ? m.lvAvg > 0 : nearMe(m));
	const top = (list, ok = () => true) => list.filter(([map]) => { const m = mapInfo(map); return ok(m) && filtered([m], true).length; }).slice(0, SUGG);
	const level = filtered(cat.maps.filter(m => m.warp && m.kind !== 0 && m.tot >= 30 && nivel(m))).sort((a, b) => b.expHp - a.expHp).slice(0, SUGG);
	return { level, cards: top(sugg.cards), rank: top(sugg.rank, nivel), faixa,
		nome: !faixa ? 'Para o seu nível' : min && max ? `Para o nível ${min} a ${max}` : min ? `Para o nível ${min} em diante` : `Para o nível até ${max}`,
		mexeu: faixa || ui.kind !== '' || !!ui.text || !!ui.item || !!ui.mob || !!$('.at-race').value || !!$('.at-elem').value || ['.at-near', '.at-fwarp', '.at-ftitle', '.at-fmvp'].some(s => $(s).checked) };
}
async function drawSugg(box) {
	$('.at-count').textContent = '';
	if (!sugg) {
		box.replaceChildren(empty('Procurando os melhores mapas para você…'));
		try { sugg = await request('sugg todos', CMD, 30000); } catch (error) { box.replaceChildren(empty(esc(error.message))); return; }
		if (ui.tab !== 'sugg' || !win.__active) return;
	}
	const why = (map, node) => { const w = el('div', 'at-why'); w.append(...[].concat(node)); return row(mapInfo(map), { extra: w }); };
	const sec = (title, note, rows, none) => { const h = el('h4'); h.append(title, el('small', '', note)); return [h, ...(rows.length ? rows : [empty(none)])]; };
	const cardsRow = ([map, cards]) => {
		const icons = el('span', 'cards');
		for (const id of cards.slice(0, 10)) icons.append(ItemSlot.img(plain(id)));
		return why(map, [`${cards.length} ${cards.length > 1 ? 'cartas faltando' : 'carta faltando'}`, icons]);
	};
	const wrap = el('div', 'at-sugg'), s = suggFor(), nada = text => (s.mexeu ? 'Nenhum mapa com esses filtros.' : text);
	wrap.append(
		...sec(s.nome, `${s.faixa ? '' : `Nv ${cat.lv}: `}mais EXP por ponto de dano (EXP somada ÷ HP somado dos monstros comuns), entre os mapas com teleporte`,
			s.level.map(m => why(m.id, `Nv médio ${m.lvAvg} · ≈ ${fmt2(m.expHp)} EXP por ponto de dano`)), nada('Nenhum mapa perto do seu nível.')),
		...sec('Cartas que faltam no seu Álbum', 'mapas com mais cartas ainda incompletas', s.cards.map(cardsRow), nada('Nada a sugerir (ou o Álbum está desligado).')),
		...sec('Bestiário', `monstros perto do próximo rank${s.faixa ? '' : ', no seu nível'}`,
			s.rank.map(([map, list]) => why(map, list.map(([id, rank, left]) => `${mobLabel(id)} (${RANKS[rank]}→${RANKS[rank + 1]}, faltam ${fmt(left)})`).join(', '))), nada('Nada a sugerir agora.')));
	box.replaceChildren(wrap);
}

// ---------------------------------------------------------------- mapa-múndi
// #353: a arte .jpg chega como blob e o MemoryManager revoga o endereço 30 s depois de parar de usar; guardar esse
// endereço deixava o fundo vazio de vez em quando. Fica uma cópia nossa por mundo, que ninguém revoga.
const worldArt = new Map();   // id do mundo -> Promise<url | null>
function artOf(world) {
	if (!worldArt.has(world.id)) {
		worldArt.set(world.id, new Promise(resolve => {
			try {
				Client.loadFile(DB.INTERFACE_PATH + world.id, async url => {
					if (!url || !/^blob:/.test(url)) { resolve(url || null); return; }
					try { resolve(URL.createObjectURL(await (await fetch(url)).blob())); } catch (_e) { worldArt.delete(world.id); resolve(url); }
				}, () => resolve(null));
			} catch (_e) { resolve(null); }
		}));
		worldArt.get(world.id).then(url => { if (!url) worldArt.delete(world.id); });
	}
	return worldArt.get(world.id);
}
const currentWorld = () => worldById(ui.world) || midgard();
function drawWorld(box) {
	$('.at-count').textContent = '';
	const world = currentWorld();
	if (!world) { box.replaceChildren(empty('Mapa-múndi indisponível.')); return; }
	const map = el('div', 'at-wmap');
	artOf(world).then(url => { if (url) map.style.backgroundImage = `url(${url})`; });
	// Mundos do jogo (#355), com quantos balões cada um tem.
	const bar = el('div', 'at-wbar');
	for (const w of worlds()) {
		const n = pins(w).length, b = btn(w.name, () => { ui.world = prefs.world = w.id; prefs.save?.(); drawList(); }, w === world ? 'on' : '');
		if (n) b.append(el('small', '', String(n)));
		if (w === worldOf(curMap())) b.title = 'Você está neste mundo';
		bar.append(b);
	}
	const pct = (v, t) => `${(v / t * 100).toFixed(3)}%`;
	const known = cat.maps.map(m => m.id), selRegion = regionOf(ui.sel, world);
	for (const s of world.maps) {
		if (!(s.width > 0 && s.height > 0)) continue;
		const target = mapOfSection(s, known), reg = el('div', `at-reg${s === selRegion ? ' on' : ''}`);
		reg.style.cssText = `left:${pct(s.left, 1280)};top:${pct(s.top, 1024)};width:${pct(s.width, 1280)};height:${pct(s.height, 1024)}`;
		reg.dataset.map = target;
		if ((s.type || 0) === 1 && s.name) reg.dataset.label = s.name.replace(/\s+1$/, '');   // balão de dungeon: o nome dela
		if (s.moblevel) reg.dataset.lv = s.moblevel;
		reg.addEventListener('click', () => select(target));
		map.append(reg);
	}
	const legend = el('div', 'at-wlegend');
	legend.innerHTML = 'Ponto verde: você está aqui<br>Pino: ★ favorito, ✎ só título (número = mapas marcados ali)<br>Clique numa região para ver a ficha';
	map.append(legend);
	// #376: contorno + pino por quadro, nomes quando cabem, filtro e lista ao lado
	const all = pins(world), show = pinFilter();
	drawPins(map, all, { onPick: id => select(id), current: worldOf(curMap()) === world ? regionOf(curMap(), world) : null, names: prefs.pinNames || 'fit', show });
	const filt = el('div', 'at-wbar at-wfilt'), chip = (key, label, n, color) => {
		const b = btn('', () => { prefs.pinFilter = key; prefs.save?.(); drawList(); }, (prefs.pinFilter || 'all') === key ? 'on' : '');
		if (color) { const d = el('i', 'gd'); d.style.background = color; b.append(d); }
		b.append(label, el('small', '', String(n)));
		filt.append(b);
	};
	filt.append(el('span', 'lbl', 'Mostrar'));
	chip('all', 'Todos', all.length);
	chip('fav', '★ Favoritos', all.filter(p => p.fav).length);
	chip('title', '✎ Com título', all.filter(p => p.titled).length);
	for (const g of acct.groups) { const n = all.filter(p => p.fav && p.group === g.id).length; if (n) chip(`g${g.id}`, g.n, n, g.c); }
	filt.append(el('span', 'sep'), el('span', 'lbl', 'Nomes'));
	for (const [k, n] of [['off', 'ocultos'], ['fit', 'quando cabem'], ['all', 'todos']])
		filt.append(btn(n, () => { prefs.pinNames = k; prefs.save?.(); drawList(); }, (prefs.pinNames || 'fit') === k ? 'on' : ''));
	filt.append(el('span', 'sep'), btn('Lista', () => { prefs.pinList = !prefs.pinList; prefs.save?.(); drawList(); }, prefs.pinList !== false ? 'on' : ''));
	// Tooltip de mapa (#374 -> MapTooltip, #375): o pino e o balão trazem os outros marcados do mesmo quadro.
	MapTooltip.delegate(map, '.at-reg,.atlas-pin,.atlas-tag', t => t.dataset.map || null, t => ({ label: t.dataset.label, lv: t.dataset.lv,
		marks: t.dataset.reg ? marksOf(t.dataset.reg, all, show) : null, foot: ['Clique: ficha'] }));
	const wrap = el('div', 'at-wwrap'), wbox = el('div', 'at-wbox'), row = el('div', 'at-wrow');
	wrap.append(map);
	row.append(wrap);
	if (prefs.pinList !== false) row.append(markList(all, show, map));
	wbox.append(bar, filt, row);
	box.replaceChildren(wbox);
	// lista e mapa conversam: passar o mouse num acende o outro
	wbox.addEventListener('pointerover', e => {
		const t = e.target.closest('[data-reg]');
		hotPins(map, t && !t.classList.contains('atlas-reg') ? t.dataset.reg : '');
		wbox.querySelectorAll('.at-wit').forEach(n => n.classList.toggle('hot', !!t && n.dataset.reg === t.dataset.reg));
	});
}
/** Filtro das marcas (#376): Todos, Favoritos, Com título ou um grupo. */
function pinFilter() {
	const f = prefs.pinFilter || 'all';
	if (f === 'fav') return p => p.fav;
	if (f === 'title') return p => p.titled;
	if (f.startsWith('g')) return p => p.fav && p.group === +f.slice(1);
	return () => true;
}
/** Lista "Marcados neste mundo", por grupo; o clique abre a ficha. */
function markList(all, show, map) {
	const side = el('div', 'at-wside'), list = el('div', 'at-wlist'), shown = all.filter(show), h = el('h4', '', 'Marcados neste mundo');
	h.append(el('small', '', `${shown.length} de ${all.length}`));
	for (const g of [...acct.groups, NO_GROUP, { id: -1, n: 'Só título', c: '#dcdcdc' }]) { // tema: dado (cor de grupo)
		const items = shown.filter(p => (g.id === -1 ? !p.fav : p.fav && p.group === g.id));
		if (!items.length) continue;
		const gh = el('div', 'at-wgh'), d = el('i', 'gd');
		d.style.background = g.c;
		gh.append(d, `${g.n} · ${items.length}`);
		list.append(gh);
		for (const p of items) {
			const it = el('div', `at-wit${p.key === ui.sel ? ' on' : ''}`), dot = el('i', 'gd'), tx = el('div');
			it.dataset.map = p.key;
			it.dataset.reg = regionKeyOf(p);
			dot.style.background = p.color;
			tx.append(el('b', '', p.label), el('small', '', `${p.region.name || ''}${p.region.name ? ' · ' : ''}${p.key}`));
			it.append(dot, tx);
			it.addEventListener('click', () => select(p.key));
			list.append(it);
		}
	}
	if (!list.childElementCount) list.append(empty(all.length ? 'Nada neste filtro.' : 'Favorite ou dê título a um mapa para marcá-lo aqui.'));
	MapTooltip.delegate(list, '.at-wit', n => n.dataset.map, { foot: ['Clique: ficha'] });
	side.append(h, list);
	return side;
}
const regionKeyOf = p => `${p.region.id || ''}_${p.region.left}_${p.region.top}_${p.region.width}`;
/** Marcas do mapa-múndi: favoritos e mapas com título. */
function pins(world) {
	const out = [];
	for (const id of new Set([...acct.favs.keys(), ...acct.titles.keys()])) {
		if (worldOf(id) !== world) continue;   // cada marca só no mundo dela
		const region = regionOf(id, world);
		if (!region) continue;
		const label = titleOf(id) || display(id);
		const fav = acct.favs.has(id);
		out.push({ key: id, region, label, title: `${label} (${display(id)})`, color: fav ? groupOf(id).c : '#dcdcdc', fav, group: fav ? acct.favs.get(id).g : null, titled: !!titleOf(id) }); // tema: balão do mapa-múndi
	}
	return out;
}

/** Marcados no mesmo quadro do mapa-múndi (o tooltip do pino lista todos; os do filtro primeiro). */
function marksOf(reg, all, show = () => true) {
	return all.filter(p => regionKeyOf(p) === reg).sort((a, b) => show(b) - show(a)).map(p => ({ map: p.key, label: p.label, color: p.color }));
}

// ---------------------------------------------------------------- ficha
async function pick(id, quiet = false) {
	if (!id) return;
	if (ui.sel !== id) { ui.editing = false; ui.tmpTg = null; }
	ui.sel = id;
	root().querySelectorAll('.at-row').forEach(r => r.classList.toggle('on', r.dataset.map === id));
	drawDetail();
	const hit = details.get(id);
	if (hit && Date.now() - hit.at < 60000) return;
	detailErr.delete(id);
	try {
		const raw = await request(`map ${id}`);
		details.set(id, { at: Date.now(), ...raw });
		if (ui.sel === id && win.__active) drawDetail();
	} catch (error) {
		// #947: sem isto a ficha ficava em "Lendo monstros e drops…" para sempre
		detailErr.add(id);
		if (ui.sel === id && win.__active) drawDetail();
		if (!quiet) setMessage(error.message, 'error');
	}
}
const detailErr = new Set();   // mapas cuja ficha não veio: a ficha diz e deixa tentar de novo
/** Traz a linha para a área visível rolando SÓ a lista (scrollIntoView rola a página do jogo junto: UI-PADROES, "Proibido"). */
function showRow(row) {
	let box = row?.parentElement;
	while (box && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
	if (!box) return;
	const r = row.getBoundingClientRect(), b = box.getBoundingClientRect();
	if (r.top < b.top) box.scrollTop -= b.top - r.top; else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom;
}
function select(id) { pick(id); if (ui.tab === 'world') drawList(); else showRow(root().querySelector(`.at-row[data-map="${id}"]`)); }

function mobRows(m, d, tg) {
	const table = el('table', 'at-mobs'), head = el('tr');
	for (const h of ['Alvo', '', 'Monstro', 'Nível', 'No mapa', 'Raça · Elemento · Tamanho', 'HP', 'EXP base', 'Rank']) { const th = el('th', '', h); if (h === 'Alvo') th.title = 'Alvo do Auto Caça'; if (h === 'Rank') th.title = 'Rank no Bestiário'; head.append(th); }
	table.append(head);
	for (const [id, qty, hp, exp, job, boss, aggro, rank, kills, next] of d.mobs.sort((a, b) => b[1] - a[1])) {
		const info = cat.mobs.get(id) || { lv: 0, race: 0, ele: 0, eleLv: 1, size: 0 }, tr = el('tr');
		tr.dataset.mob = id;
		const box = el('input');
		box.type = 'checkbox'; box.className = 'tg'; box.dataset.tg = id; box.checked = tg.has(id);
		const name = el('td');
		name.append(el('span', 'nm', mobLabel(id)));
		if (boss) name.append(el('span', `mvpb${boss === 1 ? ' boss' : ''}`, boss === 2 ? 'MVP' : 'chefe'));
		if (aggro) { name.append(el('br'), el('small', 'aggro', 'agressivo')); }
		const q = el('div', 'at-qty'), bar = el('span', 'qbar'), fill = el('i');
		fill.style.width = `${Math.round(qty / Math.max(1, m.tot) * 100)}%`;
		bar.append(fill);
		q.append(String(qty), bar, el('small', '', `${Math.round(qty / Math.max(1, m.tot) * 100)}%`));
		const rk = el('span', `rk r${rank}`, RANKS[rank]);
		rk.title = next ? `${fmt(kills)} abates; faltam ${fmt(next - kills)} para o rank ${RANKS[rank + 1]}` : `${fmt(kills)} abates; rank máximo`;
		const cells = [box, sprite(id, 23), name, String(info.lv), q, `${RACES[info.race] || ''} · ${ELEMENTS[info.ele] || ''} ${info.eleLv} · ${SIZES[info.size] || ''}`, fmt(hp), fmt(exp), rk];
		tr.append(...cells.map(c => { const td = c instanceof HTMLElement && c.tagName === 'TD' ? c : el('td'); if (td !== c) td.append(c); return td; }));
		tr.addEventListener('contextmenu', e => { e.preventDefault(); mobMenu(e, id); });
		table.append(tr);
	}
	return table;
}
function mobMenu(e, id) {
	PopupMenu.open(e.clientX, e.clientY, [
		{ title: mobLabel(id) },
		{ label: 'Ver no Bestiário', action: () => BestiarioWindow.showMob?.(id) },
		{ label: 'Mapas onde nasce', action: () => { ui.mob = id; ui.tab = 'all'; draw(); } },
	]);
}
function dropRows(m, d) {
	const album = new Map(d.album.map(([id, have, need]) => [id, { have, need }]));
	const drops = d.drops.map(([it, per, from, type]) => ({ it, per: per / 1000, from, type: kindOf(type) }));
	const counts = { all: drops.length, card: 0, equip: 0, use: 0, etc: 0 };
	for (const x of drops) counts[x.type]++;
	const shown = drops.filter(x => ui.drops === 'all' || x.type === ui.drops).sort((a, b) => (b.it === ui.item) - (a.it === ui.item) || (b.type === 'card') - (a.type === 'card') || b.per - a.per);
	const head = el('div', 'at-sech'), seg = el('span', 'at-seg right');
	head.append(el('h3', '', 'Drops do mapa'), el('small', '', 'chance de cada monstro (com seus bônus) e quantos caem a cada 100 abates'));
	for (const [k, n] of [['all', 'Todos'], ['card', 'Cartas'], ['equip', 'Equipamentos'], ['use', 'Consumíveis'], ['etc', 'Etc']])
		seg.append(btn(`${n} ${counts[k]}`, () => { ui.drops = prefs.drops = k; prefs.save?.(); drawDetail(); }, ui.drops === k ? 'on' : ''));
	head.append(seg);
	const grid = el('div', 'at-dgrid');
	for (const x of shown) {
		const r = el('div', `at-dr${x.it === ui.item ? ' hl' : ''}${x.type === 'card' ? ' card' : ''}`), dn = el('span', 'dn'), top = el('div', '', itemName(plain(x.it)));
		const a = album.get(x.it);
		if (a) top.append(el('span', `miss${a.have >= a.need ? ' done' : ''}`, a.have >= a.need ? 'Álbum ✓' : `Álbum ${a.have}/${a.need}`));
		const from = x.from.slice(0, 2).map(([mob, rate]) => `${mob ? mobLabel(mob) : 'Mapa'} ${pct(rate)}`).join(' · ') + (x.from.length > 2 ? ` +${x.from.length - 2}` : '');
		dn.append(top, el('small', '', from));
		const per = el('span', 'per', fmt2(x.per));
		per.append(el('br'), el('small', '', '/100'));
		// Filtro de Loot (épico 48, #884): clique direito no drop = regras daquele mapa (Shift+clique direito continua sendo o detalhe)
		const lf = globalThis.__lootFiltro;
		r.append(ItemSlot.create(plain(x.it), lf ? { menu: () => [{ title: itemName(plain(x.it)) }, { label: 'Informações do item', icon: 'ℹ', action: () => ItemSlot.showInfo(plain(x.it)) }, '-', ...lf.menu(x.it, m.id, x.type === 'card')] } : {}), dn, per);
		grid.append(r);
	}
	if (!shown.length) grid.append(empty('Nada nessa categoria.'));
	const sec = el('div', 'at-sec');
	sec.append(head, grid);
	return sec;
}
function history(h) {
	const sec = el('div', 'at-sec'), head = el('div', 'at-sech');
	head.append(el('h3', '', 'Seu histórico aqui'), el('small', '', 'Observatório, todos os personagens da conta'));
	sec.append(head);
	if (!h) { sec.append(el('div', 'at-cnt', 'Você ainda não caçou aqui (ou o Observatório está desligado).')); return sec; }
	const hours = Math.max(1 / 60, h.min / 60), grid = el('div', 'at-hist');
	for (const [label, value] of [['Tempo aqui', dur(h.min)], ['Abates', fmt(h.kills)], ['EXP base por hora', fmt(Math.round(h.exp / hours))], ['Loot por hora (venda no NPC)', `${fmt(Math.round(h.loot / hours))} z`], ['Última vez', h.last >= 0 ? ago(h.last) : '—']]) {
		const c = el('div');
		c.append(el('small', '', label), el('b', '', value));
		grid.append(c);
	}
	const top = Math.max(1, ...h.days), spark = el('div', 'at-spark');
	spark.title = 'Minutos por dia, últimos 14 dias';
	h.days.forEach((v, i) => { const b = el('i', i === 13 ? 't' : ''); b.style.height = `${Math.max(2, v / top * 34)}px`; b.title = `${v} min`; spark.append(b); });
	sec.append(grid, spark);
	return sec;
}
function drawDetail() {
	const box = $('.at-detail');
	if (!box || !cat || !acct) return;
	const id = ui.sel;
	if (!id) { box.replaceChildren(empty('Escolha um mapa na lista.')); return; }
	const m = mapInfo(id), t = titleOf(id), f = acct.favs.get(id), d = details.get(id), scroll = el('div', 'at-dscroll');
	const keep = box.querySelector('.at-dscroll')?.dataset.map === id ? box.querySelector('.at-dscroll').scrollTop : 0;
	scroll.dataset.map = id;
	const tg = new Set(f ? f.tg : ui.tmpTg || []);
	// cabeçalho
	const big = el('div', 'at-big'), img = el('img');
	big.append(img);
	mapImage(id).then(url => { if (url) img.src = url; else big.classList.add('none'); });
	big.title = 'Ampliar';
	big.addEventListener('click', () => { if (img.src) layer(zoom(img.src)); });
	if (id === curMap()) big.append(el('span', 'you', 'você está aqui'));
	const info = el('div'), ttl = el('div', 'at-ttl');
	info.style.minWidth = '0';
	if (ui.editing) {
		const input = el('input'), count = el('span', 'at-cnt', `${t.length}/40`);
		input.maxLength = 40; input.value = t; input.placeholder = 'Título seu para este mapa';
		input.addEventListener('input', () => { count.textContent = `${input.value.length}/40`; });
		const save = () => { if (!ui.editing) return; ui.editing = false; saveTitle(id, input.value.trim()); };
		input.addEventListener('keydown', e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') { e.stopPropagation(); ui.editing = false; drawDetail(); } });
		input.addEventListener('blur', save);
		ttl.append(input, count);
		setTimeout(() => { input.focus(); input.select(); });
	} else {
		const h2 = el('h2', t ? '' : 'ph', t || 'Dar um título a este mapa…');
		h2.title = 'Clique para editar';
		const edit = () => { ui.editing = true; drawDetail(); };
		h2.addEventListener('click', edit);
		ttl.append(h2, btn('✎', edit, 'ghost'));
	}
	const sub = el('div', 'at-sub'), code = el('code', '', id);
	sub.append(`${m.display} · `, code);
	const chips = el('div', 'at-tags');
	chips.append(el('span', `tag ${KINDS[m.kind][1]}`, KINDS[m.kind][0]));
	if (m.lvMax) chips.append(el('span', 'tag', `Nv médio ${m.lvAvg} (${m.lvMin}–${m.lvMax})`));
	if (m.tot) chips.append(el('span', 'tag', `${fmt(m.tot)} monstros · ${m.mobs.length} tipos`));
	chips.append(el('span', `tag ${m.warp ? 'ok' : 'nowarp'}`, m.warp ? 'aceita teleporte' : 'não aceita teleporte'));
	for (const [bit, name] of FLAGS) if (m.flags & bit) chips.append(el('span', 'tag', name));
	if (m.mvp) chips.append(el('span', 'tag mvp', 'MVP'));
	const favline = el('div', 'at-favline'), star = el('button', `at-star${f ? ' on' : ''}`, f ? '★ Favorito' : '☆ Favoritar');
	star.dataset.star = id;
	favline.append(star);
	if (f) {
		const group = el('select');
		for (const g of [NO_GROUP, ...acct.groups]) { const o = el('option', '', g.n); o.value = g.id; o.selected = g.id === f.g; group.append(o); }
		const novo = el('option', '', 'Novo grupo…'); novo.value = 'new'; group.append(novo);
		group.addEventListener('change', () => { if (group.value === 'new') groupDialog(null, gid => setFav(id, f.s, gid)); else setFav(id, f.s, +group.value); });
		const scope = el('select');
		for (const [v, n] of [[0, 'toda a conta'], [1, 'só este personagem']]) { const o = el('option', '', n); o.value = v; o.selected = f.s === v; scope.append(o); }
		scope.addEventListener('change', () => setFav(id, +scope.value, f.g));
		const l1 = el('label', '', 'Grupo '), l2 = el('label', '', 'Vale para ');
		l1.append(group); l2.append(scope);
		favline.append(l1, l2);
	} else favline.append(el('span', 'at-cnt', 'Título e nota valem para a conta, mesmo sem favoritar.'));
	const notebox = el('div', 'at-notebox'), note = el('textarea'), ncount = el('span', 'at-cnt', `${noteOf(id).length}/180`);
	note.maxLength = 180; note.value = noteOf(id); note.placeholder = 'Nota: o que levar, rota, horário do MVP, lembrete…';
	note.addEventListener('input', () => { ncount.textContent = `${note.value.length}/180`; });
	note.addEventListener('blur', () => { if (note.value !== noteOf(id)) saveNote(id, note.value); });
	notebox.append(note, ncount);
	info.append(ttl, sub, chips, favline, notebox);
	if (m.lvAvg) {
		const weak = elementWeak(m.ele + 20 * m.eleLv).slice(0, 3), tip = el('div', 'at-tip2');
		tip.innerHTML = `Predomina <b>${esc(RACES[m.race])}</b> (${m.racePct}%) e <b>${esc(ELEMENTS[m.ele])} ${m.eleLv}</b> (${m.elePct}%).`
			+ (weak.length ? ` Ataque mais forte: <span class="strong">${weak.map(w => `${esc(w.name)} (${w.pct}%)`).join(', ')}</span>.` : '');
		info.append(tip);
	}
	const head = el('div', 'at-dhead');
	head.append(big, info);
	scroll.append(head);
	// monstros, drops, prêmio de MVP, histórico
	if (!d && m.tot && detailErr.has(ui.sel)) {
		const again = el('div', 'at-sec at-cnt', 'Sem resposta do servidor. Clique aqui para tentar de novo ↻');
		again.style.cursor = 'pointer';
		again.addEventListener('click', () => pick(ui.sel));
		scroll.append(again);
	} else if (!d) scroll.append(el('div', 'at-sec at-cnt', m.tot ? 'Lendo monstros e drops…' : ''));
	else {
		if (d.mobs.length) {
			const sec = el('div', 'at-sec'), h = el('div', 'at-sech');
			h.append(el('h3', '', 'Monstros'), el('small', '', `${d.mobs.length} tipos · marque os alvos do Auto Caça${f ? ' (ficam salvos no favorito)' : ''} · clique direito: Bestiário`));
			sec.append(h, mobRows(m, d, tg));
			scroll.append(sec);
		}
		if (d.drops.length) scroll.append(dropRows(m, d));
		if (d.mvp.length) {
			const sec = el('div', 'at-sec'), h = el('div', 'at-sech'), grid = el('div', 'at-dgrid');
			h.append(el('h3', '', 'Prêmio de MVP'), el('small', '', 'vai direto para quem leva o MVP'));
			for (const [it, rate, mob] of d.mvp) {
				const r = el('div', 'at-dr'), dn = el('span', 'dn');
				dn.append(el('div', '', itemName(plain(it))), el('small', '', `${mobLabel(mob)} ${pct(rate)}`));
				r.append(ItemSlot.create(plain(it)), dn);
				grid.append(r);
			}
			sec.append(h, grid);
			scroll.append(sec);
		}
		scroll.append(history(d.hist));
	}
	// ações
	const bar = el('div', 'at-actions'), here = id === curMap();
	const go = btn('Teleportar', () => teleport(id), 'main');
	go.disabled = !m.warp || here;
	const huntIds = tg.size ? [...tg] : (d?.mobs || []).filter(x => x[5] !== 2).map(x => x[0]);
	const hunt = btn(`Auto Caça aqui${tg.size ? ` · ${tg.size} ${tg.size > 1 ? 'alvos' : 'alvo'}` : ''}`, () => autoHunt(id, [...tg], huntIds));
	hunt.disabled = !m.warp || !m.tot;
	hunt.title = tg.size ? 'Só nos alvos marcados' : 'Todos os monstros comuns do mapa';
	// #1596: a missão abre na janela do Grupo já com este mapa; falta só dizer quem vai
	const manda = btn('⚔ Mandar caçar…', () => UIManager.getComponent('GrupoWindow')?.mandarCacar?.({ mapa: id }));
	const grupo = UIManager.getComponent('GrupoWidget')?.estado?.()?.g?.length || 0;
	manda.disabled = !m.warp || !m.tot || m.kind === 0 || grupo < 2;
	manda.title = grupo < 2 ? 'Adicione personagens ao Grupo para mandar alguém caçar' : manda.disabled ? 'O bot não caça neste mapa' : 'Um personagem ou uma equipe do grupo caça aqui, sem você';
	const best = btn('Bestiário', () => { const top = d?.mobs.slice().sort((a, b) => b[1] - a[1])[0]?.[0]; if (top) BestiarioWindow.showMob?.(top); });
	best.disabled = !m.tot;
	best.title = 'Abre o Bestiário no monstro que mais aparece (clique direito num monstro para outro)';
	bar.append(go, hunt, manda, btn('Ver rota', () => route(id)), best, btn('No mapa-múndi', () => { const w = worldOf(id); if (w) ui.world = prefs.world = w.id; setTab('world'); draw(); }),
		el('span', 'info', here ? 'Você está neste mapa.' : m.warp ? 'Teleporta para a entrada do mapa.' : 'Sem teleporte direto: use Ver rota.'));
	box.replaceChildren(scroll, bar);
	scroll.scrollTop = keep;
}

// ---------------------------------------------------------------- ações
async function teleport(id) {
	try {
		await request(`go ${id}`);
		setMessage(`Indo para ${titleOf(id) || display(id)}…`, 'good');
	} catch (error) { setMessage(error.message, 'error'); }
}
/** Teleporta e liga o Auto Caça: `so` = só estes monstros. Devolve a frase, ou lança o motivo. */
async function hunt(id, so, ids) {
	const r = String(await ask('botui', `cacada ${so ? 2 : 1} ${id} -1 ${ids.slice(0, 25).join(',') || 0}`, 6000));
	if (!r.startsWith('ok')) throw Error(`Auto Caça: ${r.split('|')[1] || 'pedido recusado'}`);
	await request(`go ${id}`);
	return `Boa caçada em ${titleOf(id) || display(id)}!`;
}
async function autoHunt(id, targets, ids) {
	try {
		setMessage(await hunt(id, targets.length > 0, ids), 'good');
	} catch (error) { setMessage(error.message, 'error'); }
}
function route(id) {
	Navigation.show();
	const input = Navigation.getRoot().querySelector('.search-input');
	if (input) input.value = display(id) || id;
	Navigation.onSearch();
	Navigation.focus();
}
function saveTitle(id, text) {
	const hex = toHex(text);
	if (hex.length > 200) { setMessage('Título com símbolos demais; tire alguns.', 'error'); drawDetail(); return; }
	const cur = acct.titles.get(id) || { t: '', n: '' };
	acct.titles.set(id, { ...cur, t: text });
	if (!text && !cur.n) acct.titles.delete(id);
	act(() => request(`title ${id} ${hex}`), text ? 'Título salvo na conta.' : 'Título apagado.');
}
function saveNote(id, text) {
	const hex = toHex(text.trim()), parts = hex === '-' ? ['-'] : hex.match(/.{1,200}/g);
	const cur = acct.titles.get(id) || { t: '', n: '' };
	acct.titles.set(id, { ...cur, n: text.trim() });
	if (!text.trim() && !cur.t) acct.titles.delete(id);
	act(async () => { for (let i = 0; i < parts.length; i++) await request(`note ${id} ${i + 1} ${parts.length} ${parts[i]}`); }, 'Nota salva na conta.');
}
function setFav(id, scope, group) {
	const old = acct.favs.get(id);
	acct.favs.set(id, { s: scope, g: group, o: old && old.g === group ? old.o : 9999, tg: old?.tg || ui.tmpTg || [] });
	act(async () => {
		await request(`fav ${id} ${scope} ${group}`);
		if (!old && ui.tmpTg?.length) await request(`targets ${id} ${ui.tmpTg.join(',')}`);
		await loadAcct();
	}, old ? '' : `★ ${titleOf(id) || display(id)} nos favoritos ${scope ? 'deste personagem' : 'da conta'}.`);
}
function toggleFav(id) {
	if (!acct) return;
	if (!acct.favs.has(id)) { setFav(id, 0, 0); return; }
	acct.favs.delete(id);
	act(() => request(`unfav ${id}`), 'Tirado dos favoritos. O título e a nota continuam.');
}
function setTargets(id, list) {
	const f = acct.favs.get(id);
	if (!f) { ui.tmpTg = list; drawDetail(); return; }
	f.tg = list;
	act(() => request(`targets ${id} ${list.join(',') || 0}`));
}

// ---------------------------------------------------------------- camadas (diálogo, zoom, menus)
function layer(node) { $('.at-layer').append(node); return node; }
function topLayer() { return $('.at-layer').lastElementChild; }
function zoom(src) { const z = el('div', 'at-zoom'), img = el('img'); img.src = src; z.append(img); z.addEventListener('click', () => z.remove()); return z; }
function groupDialog(g, then) {
	const d = el('div', 'at-dlg'), box = el('div'), input = el('input'), cols = el('div', 'cols'), bt = el('div', 'bt');
	let color = g?.c || COLORS[(acct.groups.length) % COLORS.length];
	input.maxLength = 20; input.value = g?.n || ''; input.placeholder = 'Nome do grupo';
	for (const c of COLORS) { const i = el('i', c === color ? 'on' : ''); i.style.background = c; i.addEventListener('click', () => { color = c; cols.querySelectorAll('i').forEach(x => x.classList.toggle('on', x === i)); }); cols.append(i); }
	const ok = () => {
		const name = input.value.trim();
		if (!name) { input.focus(); return; }
		d.remove();
		act(async () => {
			const id = await request(`group ${g?.id || 0} ${color} ${toHex(name)}`);
			await loadAcct();
			if (then) await then(id);
		}, g ? 'Grupo salvo.' : `Grupo ${name} criado.`);
	};
	input.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') { e.stopPropagation(); d.remove(); } });
	bt.append(btn('Cancelar', () => d.remove()), btn('Salvar', ok, 'main'));
	box.append(el('h4', '', g ? 'Grupo de favoritos' : 'Novo grupo de favoritos'), input, cols, bt);
	d.append(box);
	d.addEventListener('mousedown', e => { if (e.target === d) d.remove(); });
	layer(d);
	setTimeout(() => input.focus());
}

// ---------------------------------------------------------------- busca
let opts = [], optAt = -1;
function hl(text, q) { const i = fold(text).indexOf(q); return i < 0 ? esc(text) : `${esc(text.slice(0, i))}<mark>${esc(text.slice(i, i + q.length))}</mark>${esc(text.slice(i + q.length))}`; }
function best(list, q) { return list.filter(([, n]) => n.includes(q)).sort((a, b) => (b[1].startsWith(q) - a[1].startsWith(q)) || a[1].length - b[1].length).slice(0, 6); }
function suggest() {
	const raw = $('.at-q').value.trim(), q = fold(raw), drop = $('.at-drop');
	if (q.length < 2 || !cat) { drop.hidden = true; opts = []; return; }
	if (!cat.itemIndex) cat.itemIndex = [...cat.items].map(id => [id, fold(itemName(plain(id)))]);
	if (!cat.mobIndex) cat.mobIndex = [...cat.mobMaps.keys()].map(id => [id, fold(`${mobLabel(id)} ${cat.mobs.get(id)?.name || ''}`)]);
	const titles = [...acct.titles].filter(([, v]) => fold(v.t).includes(q) || fold(v.n).includes(q)).slice(0, 5);
	const items = best(cat.itemIndex, q), mobs = best(cat.mobIndex, q), maps = cat.maps.filter(m => fold(m.display).includes(q) || m.id.includes(q))
		.sort((a, b) => (a.kind === 3) - (b.kind === 3) || a.display.length - b.display.length).slice(0, 6);
	opts = [];
	const nodes = [];
	const group = (name, list, make) => {
		if (!list.length) return;
		nodes.push(el('h5', '', name));
		for (const x of list) {
			const o = make(x), row = el('div', 'at-opt'), pic = el('span', 'pic'), text = el('span');
			row.dataset.o = opts.length;
			if (o.k === 'mob') row.dataset.mob = o.id; else if (o.k === 'map') row.dataset.map = o.id;
			pic.append(o.pic || '');
			text.innerHTML = o.html;
			row.append(pic, text);
			if (o.right) row.append(el('small', '', o.right));
			nodes.push(row);
			opts.push(o);
		}
	};
	const mm = id => { const img = el('img'); mapImage(id).then(u => { if (u) img.src = u; }); return img; };
	group('Seus títulos e notas', titles, ([id, v]) => ({ k: 'map', id, pic: mm(id), html: `<b>${hl(v.t || display(id), q)}</b><br><small>${fold(v.t).includes(q) ? esc(display(id)) : hl(v.n, q)}</small>` }));
	group('Itens: mostra os mapas onde cai', items, ([id]) => ({ k: 'item', id, pic: ItemSlot.img(plain(id)), html: hl(itemName(plain(id)), q) }));
	group('Monstros: mostra onde nascem', mobs, ([id]) => ({ k: 'mob', id, pic: sprite(id, 16), html: `${hl(mobLabel(id), q)} <small>Nv ${cat.mobs.get(id)?.lv || '?'}${cat.mobs.get(id)?.mvp ? ' · MVP' : ''}</small>`, right: `${cat.mobMaps.get(id).length} mapas` }));
	group('Mapas', maps, m => ({ k: 'map', id: m.id, pic: mm(m.id), html: hl(m.display, q), right: m.id }));
	nodes.push(el('div', 'at-hint', `Enter: filtrar a lista por “${raw}” · ↑↓ escolher · Esc fechar`));
	drop.replaceChildren(...nodes);
	drop.hidden = false;
	optAt = -1;
}
async function pickOpt(o) {
	$('.at-drop').hidden = true;
	$('.at-q').value = '';
	if (o.k === 'map') { if (ui.tab === 'world' || ui.tab === 'sugg') ui.tab = 'all'; ui.text = ''; draw(); select(o.id); return; }
	if (ui.tab !== 'fav') ui.tab = 'all';
	$('.at-sort').value = 'rel';
	if (o.k === 'mob') { ui.mob = o.id; ui.text = ''; }
	else {
		ui.item = o.id; ui.text = ''; ui.drops = 'all';
		if (!itemMaps.has(o.id)) {
			setMessage('Procurando onde cai…');
			try { itemMaps.set(o.id, new Map((await request(`item ${o.id}`)).map(([map, per]) => [map, per]))); setMessage(''); }
			catch (error) { setMessage(error.message, 'error'); return; }
		}
	}
	draw();
	const first = sorted(filtered(cat.maps.slice()))[0];
	if (first) pick(first.id);
}
function drawChips() {
	const box = $('.at-chips'), out = [];
	const chip = (cls, label, pic, text, key) => {
		const c = el('span', `at-chip${cls}`);
		c.append(el('b', '', label));
		if (pic) c.append(pic);
		c.append(text, btn('×', () => { ui[key] = key === 'text' ? '' : 0; draw(); }));
		return c;
	};
	if (ui.item) { const c = chip('', 'Cai', ItemSlot.img(plain(ui.item)), itemName(plain(ui.item)), 'item'); ItemTooltip.attach?.(c, plain(ui.item)); out.push(c); }
	if (ui.mob) out.push(chip(' mob', 'Tem', sprite(ui.mob, 11), mobLabel(ui.mob), 'mob'));
	if (ui.text) out.push(chip(' mob', 'Texto', null, `“${ui.text}”`, 'text'));
	box.replaceChildren(...out);
}

// Aba e origem dos recentes por conta (#354), no banco pelo @cdata (espaço atlas); o localStorage fica como cópia local.
function setTab(tab) {
	ui.tab = prefs.tab = tab;
	prefs.save?.();
	ClientData.touch('atlas');
}
ClientData.bind('atlas', {
	owner: () => Number(Session.AID) || 0,
	read: () => ({ tab: ui.tab, rsrc: ui.rsrc }),
	apply(data) {
		if (TABS.includes(data.tab)) ui.tab = prefs.tab = data.tab;
		if (data.rsrc === '0' || data.rsrc === '1') ui.rsrc = prefs.rsrc = data.rsrc;
		prefs.save?.();
		if (win.__active) draw();
	},
});

// ---------------------------------------------------------------- desenho geral
function draw() {
	if (!win.__active) return;
	root().querySelectorAll('.at-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === ui.tab));
	root().querySelectorAll('.at-kind button').forEach(b => b.classList.toggle('on', b.dataset.k === String(ui.kind)));
	if (cat) {
		$('.at-n-all').textContent = fmt(cat.maps.filter(m => m.kind !== 3).length);
		$('.at-mylv').textContent = `(Nv ${cat.lv})`;
	}
	if (acct) { $('.at-n-fav').textContent = acct.favs.size; $('.at-n-rec').textContent = recentOf(+ui.rsrc).length; }
	const here = curMap();
	$('.at-here-name').textContent = titleOf(here) ? `${titleOf(here)} (${display(here)})` : display(here);
	$('.at-fav-here').textContent = acct?.favs.has(here) ? '★ Este mapa é favorito' : '☆ Favoritar este mapa';
	drawChips();
	drawList();
	drawDetail();
}

// ---------------------------------------------------------------- teleporte rápido
let qList = [], qAt = 0;
function quickFill() {
	const r = quick.getRoot(), q = fold(r.querySelector('input').value), box = r.querySelector('.opts');
	const recent = recentMap();
	const ids = [...new Set([...(acct ? [...acct.favs.keys(), ...acct.titles.keys()] : []), ...recent.keys(), ...(q && cat ? cat.maps.filter(m => m.kind !== 3).map(m => m.id) : [])])];
	qList = ids.filter(id => !q || fold(titleOf(id)).includes(q) || fold(display(id)).includes(q) || id.includes(q)).slice(0, 12);
	if (q && !qList.length && /^[a-z0-9_]{3,15}$/.test(q)) qList = [q];
	qAt = Math.min(qAt, Math.max(0, qList.length - 1));
	box.replaceChildren(...(qList.length ? qList.map((id, i) => {
		const o = el('div', `opt${i === qAt ? ' on' : ''}`), pic = el('span', 'pic'), img = el('img'), text = el('span');
		mapImage(id).then(u => { if (u) img.src = u; });
		pic.append(img);
		text.append(el('b', '', `${acct?.favs.has(id) ? '★ ' : ''}${titleOf(id) || display(id)}`), el('small', '', titleOf(id) ? `${display(id)} · ${id}` : id));
		o.append(pic, text, el('span', 'r', cat?.byId.get(id) && !cat.byId.get(id).warp ? 'sem teleporte' : recent.has(id) ? ago(recent.get(id)) : ''));
		o.addEventListener('click', () => quickGo(id));
		return o;
	}) : [el('div', 'none', 'Nada encontrado.')]));
}
async function quickGo(id) {
	quick.remove();
	try { await request(`go ${id}`); } catch (error) { screenMessage(error.message); }
}
function screenMessage(text) { if (win.__active) setMessage(text, 'error'); else screenToast({ icon: '⚠', title: 'Atlas', text }); }
quick.init = function () {
	const r = this.getRoot(), input = r.querySelector('input');
	input.addEventListener('input', () => { qAt = 0; quickFill(); });
	input.addEventListener('keydown', e => {
		if (e.key === 'ArrowDown') { qAt = Math.min(qList.length - 1, qAt + 1); quickFill(); e.preventDefault(); }
		if (e.key === 'ArrowUp') { qAt = Math.max(0, qAt - 1); quickFill(); e.preventDefault(); }
		if (e.key === 'Enter' && qList[qAt]) quickGo(qList[qAt]);
		e.stopPropagation();
	});
};
quick.onAppend = function () {
	const input = this.getRoot().querySelector('input');
	input.value = ''; qAt = 0;
	quickFill();
	setTimeout(() => input.focus());
	if (!acct) loadAcct().then(() => { if (quick.__active) quickFill(); }).catch(() => {});
};
quick.onKeyDown = function (event) { if (event.key === 'Escape') { this.remove(); return false; } return true; };
quick.toggle = function () { if (this.__active) this.remove(); else this.append(); };

// ---------------------------------------------------------------- tooltip: "Atlas: onde cai" (#344)
const tipCache = new Map();   // item -> { at, list } | 'asking'
let tipWait = 0;
ItemTooltip.setAtlas?.(id => {
	if (!ask || !id) return null;
	const hit = tipCache.get(id);
	if (hit && hit !== 'asking' && Date.now() - hit.at < 600000) {
		if (!hit.list.length) return null;
		return { where: hit.list.slice(0, 4).map(([map, per]) => [titleOf(map) || display(map), per / 1000, map === curMap()]), more: Math.max(0, hit.list.length - 4) };
	}
	if (hit === 'asking') return null;
	clearTimeout(tipWait);
	tipWait = setTimeout(() => {
		tipCache.set(id, 'asking');
		request(`item ${id}`).then(list => { tipCache.set(id, { at: Date.now(), list }); itemMaps.set(id, new Map(list)); ItemTooltip.redraw?.(id); })
			.catch(() => tipCache.delete(id));
	}, 250);
	return null;
});

// Drops editados no jogo (#942): as fichas de mapa e os "onde cai" guardados são refeitos; item novo entra na busca
window.addEventListener('ro-drops', e => {
	details.clear(); itemMaps.clear(); tipCache.clear(); sugg = null;
	for (const id of e.detail?.ids || []) if (cat && !cat.items.has(id)) { cat.items.add(id); cat.itemIndex = null; }
});

// ---------------------------------------------------------------- componente
win.setTransport = fn => { ask = fn; WorldData.setTransport(fn); };
// Tooltips de monstro e de mapa (#371, #375): o Atlas é o dono do catálogo, da conta e das ações.
WorldData.setAtlas({
	cat: () => cat,
	acct: () => acct,
	loadCat: () => loadCat(),
	loadAcct: () => loadAcct(),
	detail: async (id, force = false) => {
		const hit = details.get(id);
		if (!force && hit && Date.now() - hit.at < 60000) return hit;
		const raw = await request(`map ${id}`);
		details.set(id, { at: Date.now(), ...raw });
		return details.get(id);
	},
	actions: {
		open: id => win.open(id),
		route,
		async go(id) { await request(`go ${id}`); return `Indo para ${titleOf(id) || display(id)}…`; },
		hunt: (id, mobs) => hunt(id, true, mobs),   // só estes monstros (Tecelão, #1780)
		async toggleFav(id) {
			if (!acct) await loadAcct();
			const had = acct.favs.has(id);
			toggleFav(id);
			return had ? 'Tirado dos favoritos.' : 'Favoritado (sem grupo). Grupo e escopo: no Atlas.';
		},
		async setTarget(map, mob, on) {
			const f = acct?.favs.get(map);
			if (!f) throw Error('Favorite o mapa no Atlas para guardar alvos.');
			const list = new Set(f.tg || []);
			if (on) list.add(mob); else list.delete(mob);
			if (list.size > 12) throw Error('No máximo 12 alvos.');
			setTargets(map, [...list]);
			WorldData.emit('acct');
			return on ? `Alvo do Auto Caça em ${titleOf(map) || display(map)}.` : 'Tirado dos alvos.';
		},
		findMob(id) { ui.mob = id; ui.tab = 'all'; win.open(); draw(); },
	},
});
win.open = function (map = null) {
	keepOpen = true;
	if (map) { ui.sel = map; if (ui.tab === 'world' || ui.tab === 'sugg') ui.tab = 'all'; }
	if (!this.__active) this.append(); else this.focus?.();
	refresh(!!cat);
	if (map) pick(map);
};
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
/** O mapa-múndi do jogo abre a ficha de um mapa. */
win.showMap = function (map) { this.open(map); };
/** Clique num quadro do mapa-múndi do jogo: no balão de dungeon, o primeiro andar com o nome dela. */
let pendingSection = null;
win.showSection = function (section) {
	if (cat) { this.open(mapOfSection(section, cat.maps.map(m => m.id))); return; }
	pendingSection = section;
	this.open(section.id);
};
/** Marcas para o mapa-múndi do jogo (WorldMap.js chama ao desenhar). */
win.worldPins = async function () {
	if (!acct) { try { await loadAcct(); } catch (_e) { return []; } }
	return pins(midgard());
};
/** Marcas de um mundo qualquer do mapa-múndi do jogo (#355). */
win.worldPinsOf = async function (world) {
	if (!acct) { try { await loadAcct(); } catch (_e) { return []; } }
	return pins(world);
};
/** Tamanho (WinResize, #1016): prefs.w/h = largura e altura do #AtlasWindow; 0 = padrão do CSS. */
const MIN = { w: 900, h: 520 };
let resizer = null;
/** Larguras das colunas (#352): lista à esquerda; no mapa-múndi, a ficha à direita. 0 = padrão do CSS. */
function applySplit() {
	const body = $('.at-body');
	body.style.setProperty('--left', prefs.split ? `min(${prefs.split}px, calc(100% - 365px))` : '');
	body.style.setProperty('--right', prefs.splitWorld ? `min(${prefs.splitWorld}px, calc(100% - 305px))` : '');
	if (!prefs.split) body.style.removeProperty('--left');
	if (!prefs.splitWorld) body.style.removeProperty('--right');
}
function initSplit() {
	const bar = $('.at-split'), body = $('.at-body');
	bar.addEventListener('pointerdown', event => {
		if (event.button !== 0) return;
		event.preventDefault(); event.stopPropagation();
		const world = body.classList.contains('world'), scale = win._host.getBoundingClientRect().width / win._host.offsetWidth || 1;
		try { bar.setPointerCapture(event.pointerId); } catch (_e) { /* ponteiro sintético */ }
		bar.classList.add('drag');
		const move = ev => {
			const r = body.getBoundingClientRect(), width = r.width / scale;
			if (world) prefs.splitWorld = Math.round(Math.max(360, Math.min(width - 305, (r.right - ev.clientX) / scale)));
			else prefs.split = Math.round(Math.max(300, Math.min(width - 365, (ev.clientX - r.left) / scale)));
			applySplit();
		};
		const up = () => {
			bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up);
			bar.classList.remove('drag');
			prefs.save?.();
		};
		bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
	});
	bar.addEventListener('dblclick', () => {
		if (body.classList.contains('world')) prefs.splitWorld = 0; else prefs.split = 0;
		prefs.save?.(); applySplit();
	});
	applySplit();
}
/** Pegas nas 4 bordas e nos 4 cantos (kit); o conteúdo é flex e acompanha a altura. */
function initResize() {
	resizer = WinResize.attach(win, { box: () => $('#AtlasWindow'), prefs, min: MIN });
	resizer.apply();
}
win.init = function () {
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.at-title');
	initResize();
	initSplit();
	RACES.forEach((r, i) => { const o = el('option', '', r); o.value = i; $('.at-race').append(o); });
	ELEMENTS.forEach((r, i) => { const o = el('option', '', r); o.value = i; $('.at-elem').append(o); });
	$('.at-sort').value = prefs.sort || 'rel';
	$('.at-near').checked = !!prefs.near;
	$('.at-close').addEventListener('click', () => this.close());
	$('.at-refresh').addEventListener('click', () => refresh(false, true));
	root().querySelectorAll('.at-tabs button').forEach(b => b.addEventListener('click', () => { setTab(b.dataset.tab); if (ui.tab === 'sugg') sugg = null; draw(); }));
	root().querySelectorAll('.at-kind button').forEach(b => b.addEventListener('click', () => { ui.kind = prefs.kind = b.dataset.k; prefs.save?.(); draw(); }));
	// #678: espera parar de digitar (cada tecla redesenhava a lista inteira)
	let lvTimer = 0;
	for (const s of ['.at-lvmin', '.at-lvmax']) $(s).addEventListener('input', () => { clearTimeout(lvTimer); lvTimer = setTimeout(() => { if (win.__active) drawList(); }, 150); });
	for (const s of ['.at-race', '.at-elem', '.at-fwarp', '.at-ftitle', '.at-fmvp']) $(s).addEventListener('change', () => drawList());
	$('.at-near').addEventListener('change', e => { prefs.near = e.target.checked; prefs.save?.(); drawList(); });
	$('.at-sort').addEventListener('change', e => { prefs.sort = e.target.value; prefs.save?.(); drawList(); });
	$('.at-fav-here').addEventListener('click', () => toggleFav(curMap()));
	$('.at-quick-btn').addEventListener('click', () => quick.toggle());
	// busca
	const q = $('.at-q'), drop = $('.at-drop');
	q.addEventListener('input', suggest);
	q.addEventListener('keydown', e => {
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			if (!opts.length) return;
			optAt = (optAt + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length;
			drop.querySelectorAll('.at-opt').forEach(o => o.classList.toggle('on', +o.dataset.o === optAt));
			drop.querySelector('.at-opt.on')?.scrollIntoView({ block: 'nearest' });
			e.preventDefault();
		}
		if (e.key === 'Enter') {
			if (optAt >= 0 && opts[optAt]) pickOpt(opts[optAt]);
			else { ui.text = q.value.trim(); q.value = ''; drop.hidden = true; if (ui.tab === 'world' || ui.tab === 'sugg') ui.tab = 'all'; draw(); }
		}
		if (e.key === 'Escape' && !drop.hidden) { drop.hidden = true; e.stopPropagation(); }
		if (e.key === 'Backspace' && !q.value) { if (ui.text) ui.text = ''; else if (ui.mob) ui.mob = 0; else if (ui.item) ui.item = 0; else return; draw(); }
	});
	MobTooltip.delegate(drop, '.at-opt[data-mob]', r => +r.dataset.mob, { foot: ['Clique: mapas onde nasce'] });
	MapTooltip.delegate(drop, '.at-opt[data-map]', r => r.dataset.map, { foot: ['Clique: ficha'] });
	drop.addEventListener('mousedown', e => { const o = e.target.closest('[data-o]'); if (o) { e.preventDefault(); pickOpt(opts[+o.dataset.o]); } });
	q.addEventListener('blur', () => setTimeout(() => { drop.hidden = true; }, 150));
	// lista: estrela, seleção, duplo clique teleporta, arrastar favoritos
	const list = $('.at-list');
	list.addEventListener('click', e => {
		const star = e.target.closest('[data-star]');
		if (star) { toggleFav(star.dataset.star); return; }
		const r = e.target.closest('.at-row');
		if (r) pick(r.dataset.map);
	});
	MapTooltip.delegate(list, '.at-row[data-map]', r => r.dataset.map, { foot: ['Clique: ficha', 'Clique duplo: teleportar'] });
	list.addEventListener('dblclick', e => { const r = e.target.closest('.at-row'); if (r && !e.target.closest('button') && mapInfo(r.dataset.map).warp) teleport(r.dataset.map); });
	let dragId = null;
	list.addEventListener('dragstart', e => { const r = e.target.closest('.at-row'); if (r) { dragId = r.dataset.map; e.dataTransfer.effectAllowed = 'move'; } });
	list.addEventListener('dragover', e => {
		const t = e.target.closest('.at-row[draggable=true],.at-ghead[data-group]');
		if (!dragId || !t) return;
		e.preventDefault();
		list.querySelectorAll('.over').forEach(x => x.classList.remove('over'));
		t.classList.add('over');
	});
	list.addEventListener('drop', e => {
		const t = e.target.closest('.at-row[draggable=true],.at-ghead[data-group]');
		if (!dragId || !t) return;
		e.preventDefault();
		const id = dragId, f = acct.favs.get(id), group = t.dataset.group !== undefined ? +t.dataset.group : acct.favs.get(t.dataset.map).g;
		dragId = null;
		const order = [...acct.favs.keys()].filter(k => acct.favs.get(k).g === group && k !== id).sort((a, b) => acct.favs.get(a).o - acct.favs.get(b).o);
		const pos = t.dataset.map ? order.indexOf(t.dataset.map) : order.length;
		order.splice(pos, 0, id);
		f.g = group;
		order.forEach((k, i) => { acct.favs.get(k).o = i; });
		act(() => request(`move ${id} ${group} ${pos}`));
	});
	list.addEventListener('dragend', () => { dragId = null; list.querySelectorAll('.over').forEach(x => x.classList.remove('over')); });
	// ficha
	const detail = $('.at-detail');
	detail.addEventListener('click', e => { if (e.target.closest('[data-star]')) toggleFav(ui.sel); });
	detail.addEventListener('change', e => {
		if (!e.target.dataset.tg) return;
		const f = acct.favs.get(ui.sel), set = new Set(f ? f.tg : ui.tmpTg || []);
		if (e.target.checked) set.add(+e.target.dataset.tg); else set.delete(+e.target.dataset.tg);
		if ([...set].length > 12) { e.target.checked = false; setMessage('No máximo 12 alvos.', 'error'); return; }
		setTargets(ui.sel, [...set]);
		if (f) drawDetail();
	});
	MobTooltip.delegate(detail, 'tr[data-mob]', tr => +tr.dataset.mob, { foot: ['Clique direito: Bestiário, onde nasce'] });
	keyControl = mountHotkeyControl({ root: root(), record: $('.at-key'), clear: $('.at-key-clear'), theme: 'dark', get: hotkey.key, set: hotkey.set });
	quickControl = mountHotkeyControl({ root: root(), record: $('.at-qkey'), clear: $('.at-qkey-clear'), theme: 'dark', get: quickKey.key, set: quickKey.set });
};
win.onAppend = function () { resizer?.apply(); clearInterval(win._anim); win._anim = setInterval(animate, 100); draw(); };
win.onRemove = function () {
	clearInterval(win._anim);
	rowCache.clear();
	keyControl?.cancel?.(); quickControl?.cancel?.();
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.();
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const top = topLayer();
	if (top) top.remove();
	else if (!$('.at-drop').hidden) $('.at-drop').hidden = true;
	else if (ui.editing) { ui.editing = false; drawDetail(); }
	else this.close();
	return false;
};
icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
// A cada mapa pronto: grava o recente, reabre a janela que estava aberta e atualiza o "você está aqui".
icon.onAppend = function () {
	setTimeout(() => {
		if (!icon.__active || !ask) return;
		// O servidor grava o recente sozinho ao carregar o mapa (#356); aqui só relê.
		(win.__active || quick.__active || acct ? loadAcct() : Promise.resolve()).then(() => { if (win.__active) draw(); }).catch(() => {});
	}, 2500);
	if (keepOpen && !win.__active) { win.append(); setTimeout(() => { if (win.__active) refresh(true); }, 2600); }
};
// Mapa-múndi do jogo (#343): o WorldMap.js chama ao desenhar o mundo e ao clicar num quadro (instalado por atlas.py).
// Marcas (#376) com a mesma escolha de "Nomes" e filtro da aba do Atlas; tooltip de mapa novo (#375) nos quadros e pinos.
const wiredViews = new WeakSet();
function sectionMap(node) {
	const dungeon = node.classList.contains('is-dungeon') || node.classList.contains('is-dungeon-stacked');
	return cat ? mapOfSection({ id: node.id, type: dungeon ? 1 : 0, name: node.getAttribute('data-displayname') || '' }, cat.maps.map(m => m.id)) : node.id;
}
globalThis.__atlasWorld = async (mapView, world) => {
	if (!world) return;
	const host = mapView.getRootNode();
	if (host && !host.querySelector?.('#atlas-pin-css')) { const st = document.createElement('style'); st.id = 'atlas-pin-css'; st.textContent = PIN_CSS; (host.head || host).append(st); }
	if (!wiredViews.has(mapView)) {
		wiredViews.add(mapView);
		MapTooltip.delegate(mapView, '.section,.atlas-pin,.atlas-tag', t => (t.classList.contains('section') ? sectionMap(t) : t.dataset.map || null), t => {
			const sec = t.classList.contains('section'), dungeon = sec && /is-dungeon/.test(t.className), pinsNow = mapView.__atlasPins;
			return { label: dungeon ? t.getAttribute('data-displayname') : undefined, lv: sec ? t.querySelector('.level-range-text')?.textContent : undefined,
				marks: t.dataset.reg && pinsNow ? marksOf(t.dataset.reg, pinsNow.list, pinsNow.show) : null, foot: ['Clique: ficha no Atlas', 'Ctrl+clique: rota'] };
		});
	}
	const list = await win.worldPinsOf(world), show = pinFilter();
	mapView.__atlasPins = { list, show };
	if (mapView.isConnected) drawPins(mapView, list, { onPick: id => win.showMap(id), current: worldOf(curMap()) === world ? regionOf(curMap(), world) : null, names: prefs.pinNames || 'fit', show });
};
// O tooltip nativo do quadro dá lugar ao tooltip de mapa (com o Atlas ligado ao servidor).
globalThis.__atlasTooltip = () => !!ask;
globalThis.__atlasSection = el => {
	if (!ask || !el?.id) return false;
	const dungeon = el.classList.contains('is-dungeon') || el.classList.contains('is-dungeon-stacked');
	win.showSection({ id: el.id, type: dungeon ? 1 : 0, name: el.getAttribute('data-displayname') || '' });
	return true;
};
/**
 * Troca de personagem do grupo (#801): favoritos, recentes e títulos são do personagem, e o "perto do meu nível" usa o nível
 * dele. Relê na hora (o catálogo de mapas é o mesmo: só o nível muda).
 */
icon.onTrocaPersonagem = function () {
	acct = null; sugg = null;
	const lv = Number(Session.Character?.level) || 0;
	if (cat && lv) cat.lv = lv;
	if (win.__active) { refresh(true); return; }
	if (quick.__active) loadAcct().then(() => { WorldData.emit('acct'); }).catch(() => {});
};

export const atlasIcon = UIManager.addComponent(icon);
// Atalhos pelo hub (#569): Atlas e Teleporte rápido, só no mapa (o ícone está montado). prefs.hotkey/quickKey seguem como cópia.
const hotkey = Hotkeys.register({
	id: 'atlas.open', label: 'Abrir o Atlas', module: 'Atlas', group: 'midgard', icon: atlasIcon,
	legacy: { prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});
const quickKey = Hotkeys.register({
	id: 'atlas.quick', label: 'Teleporte rápido', module: 'Atlas', group: 'midgard',
	legacy: { prefs, field: 'quickKey' }, when: () => icon.__active, run: () => quick.toggle(),
});
export const atlasQuick = UIManager.addComponent(quick);
export default UIManager.addComponent(win);
