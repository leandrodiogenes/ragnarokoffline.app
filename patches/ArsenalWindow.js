/**
 * Arsenal do Midgard (DEC-23): álbum dos equipamentos que caem de monstros.
 * Protocolo em third-party/midgard/files/src/map/midgard/arsenal.hpp. O teleporte é o da Forja (@forgeui go)
 * e o Auto Caça, o pedido das Caçadas (@botui cacada).
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import DropChance from 'UI/Components/DropChance/DropChance.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { el, fmt, itemIconImg, mapName, mobName, screenToast } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import html from './ArsenalWindow.html?raw';
import css from './ArsenalWindow.css?raw';
/** Nome de mapa e de monstro com o tooltip deles (#371, #375). */
const mapCell = map => { const s = el('span', 'tip-map', mapName(map)); s.dataset.map = map; return s; };
const mobCell = (id, text = mobName(id)) => { const s = el('span', 'tip-mob', text); s.dataset.mob = id; return s; };

const CMD = 'arsui', PAGE = 60;
const TIERS = ['Comum', 'Incomum', 'Raro'], TYPES = ['Armas', 'Armaduras e acessórios', 'Shadow'];
const ABOVE = 15, BELOW = 60;                        // "perto do meu nível"
const DROP_AT = [1, 3, 5, 6], RECYCLE_AT = [2, 4, 6];   // marco de cada bônus, igual ao arsenal.cpp

const win = new GUIComponent('ArsenalWindow', css);
win.render = () => html;
const icon = new GUIComponent('ArsenalIcon', ':host{--ui-mod:#c98d5c;right:3px;top:225px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button class="ui-hudbtn" title="Arsenal"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M4 4l11 11M20 4L9 15"/><path style="stroke:var(--ui-gold)" d="M12.500 17.500l5-5M17 17l3 3M11.500 17.500l-5-5M7 17l-3 3"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('ArsenalWindow', { x: 200, y: 70, hotkey: null, tab: 'items', show: 'missing', near: true, only: false, noBossnia: null }, 1.0);
let ask = null, keepOpen = false, keyControl = null, busy = false, epoch = 0;
let cat = null, maps = null, data = null, have = new Set(), picked = 0, info = null, page = 0;

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
const chance = n => `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 3 })}%`;
const plain = id => ({ ITID: id, IsIdentified: 1 });
const near = level => level <= data.level + ABOVE && level >= data.level - BELOW;
// Começa igual à opção do Bestiário; depois é própria.
const noBossnia = () => prefs.noBossnia ?? !!Preferences.get('BestiarioWindow', {}, 1.0).noBossnia;
const hiddenMap = map => noBossnia() && /^bossnia/.test(map);
const accessNote = map => /^bossnia/.test(map) ? 'Guardião em Prontera (140,180)' : 'sem teleporte';
/** Rodapé e, se for resultado de ação (tom), aviso no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela"). */
function setMessage(text, tone = '') { const box = $('.ar-message'); box.textContent = text; box.className = `ar-message ${tone}`; UiTheme.winResult(win, text, tone); }
function btn(text, click, cls = '') { const b = el('button', cls, text); b.addEventListener('click', click); return b; }

async function request(line, cmd = CMD) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask(cmd, line, 15000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '0');
}
async function refresh(quiet = false) {
	const mine = ++epoch;
	if (!quiet) setMessage('Carregando…');
	try {
		// #1192: catálogo, mapas e lista saem juntos (catálogo e mapas só na 1ª vez)
		const [c, m, raw] = await Promise.all([!cat ? request('cat') : null, !maps ? request('maps') : null, request('list')]);
		if (c) cat = new Map(c.map(([id, tier, rate, level, type]) => [id, { id, tier, rate, level, type, name: String(itemName(plain(id)) || `#${id}`) }]));
		if (m) maps = m.map(([map, warp, items]) => ({ map, warp, items }));
		if (mine !== epoch) return;
		data = raw;
		have = new Set(raw.have);
		if (!quiet) setMessage('');
	} catch (error) { if (mine === epoch && win.__active) setMessage(error.message, 'error'); return; }
	if (!win.__active) return;
	draw();
	if (pickLater) { pick(pickLater); pickLater = 0; }
}
let pickLater = 0;
async function act(work) {
	if (busy) return;
	busy = true;
	try { await work(); } catch (error) { setMessage(error.message, 'error'); }
	busy = false;
}
const claim = () => act(async () => { setMessage(`Você recebeu ${fmt(await request('claim'))} de Essence Dust.`, 'good'); busy = false; await refresh(true); });
/** Teleporta; com alvos, o Auto Caça liga ao chegar. */
const travel = (map, targets = null) => act(async () => {
	if (targets) {
		const r = String(await ask('botui', `cacada ${prefs.only ? 2 : 1} ${map} -1 ${targets.slice(0, 25).join(',')}`, 6000));
		if (!r.startsWith('ok')) throw Error(`Auto Caça: ${r.split('|')[1] || 'pedido recusado'}`);
	}
	await request(`go ${map}`, 'forgeui');
	setMessage(`Boa caçada em ${mapName(map)}!`, 'good');
});

// ---------------------------------------------------------------- MVP vivo ou morto (relógio das Caçadas)
let alive = new Map();   // "monstro:mapa" -> vivo; fora do relógio, o botão fica ativo
async function readAlive() {
	try {
		const [ok, , text = ''] = String(await ask('cacadasui', 'mvpstate', 8000)).split('|'), found = new Map();
		if (ok !== 'ok') return;
		for (const row of text.split('~').filter(Boolean)) { const [, mob, map, state] = row.split(':'), key = `${mob}:${map}`; found.set(key, found.get(key) || +state === 1); }
		alive = found;
		if (win.__active && info) drawDetail();
	} catch (_e) { /* sem resposta: fica como estava */ }
}
function huntButtons(map, mob, mvp) {
	const hunt = btn('Auto Caça', () => travel(map, [mob]), 'ar-hunt');
	if (mvp && alive.get(`${mob}:${map}`) === false) { hunt.disabled = true; hunt.title = 'O MVP está morto'; }
	return [btn('Ir', () => travel(map)), hunt];
}

/** Avisos do servidor: "item <id> <raridade> <pontos> <dust> <bônus melhorou>" e "map <mapa> <dust>". */
win.serverEvent = function (text) {
	const [verb, id, a, b, c, better] = String(text || '').trim().split(/\s+/);
	if (verb === 'item') {
		const tier = +a;
		// Comum sem novidade não interrompe: só entra no álbum.
		if (tier > 0 || +better) screenToast({ icon: itemIconImg(+id), cls: tier === 2 ? 'fav' : 'rank', title: `Arsenal: ${itemName(plain(+id))}`, text: `${TIERS[tier]} novo · +${b} pontos, ${c} Dust a receber${+better ? ' · bônus melhorado!' : ''} · clique para ver`, click: () => { prefs.tab = 'items'; pickLater = +id; this.open(); } });
	} else if (verb === 'map') screenToast({ icon: '★', cls: 'fav', title: `Arsenal: ${mapName(id)} completo!`, text: `Todos os equipamentos do mapa · ${a} Dust a receber · clique para ver`, click: () => { prefs.tab = 'maps'; this.open(); } });
	if (this.__active) refresh(true);
};

// ---------------------------------------------------------------- desenho
const badge = tier => el('span', `ar-tier t${tier}`, TIERS[tier]);
const slot = id => { const s = ItemSlot.create(plain(id)); if (!have.has(id)) s.classList.add('missing'); return s; };
function grid(head, rows) {
	const t = el('table'), tr = el('tr');
	tr.append(...head.map(h => el('th', '', h)));
	t.append(tr, ...rows.map(cells => { const r = el('tr'); r.append(...cells.map(c => { const td = el('td'); td.append(...[].concat(c)); return td; })); return r; }));
	return t;
}
const here = () => String(MapRenderer.currentMap || '').replace(/\.gat$/i, '');
function filtered() {
	const text = $('.ar-search').value.trim().toLowerCase(), type = $('.ar-type').value, tier = $('.ar-rarity').value, show = prefs.show, local = show === 'here' ? new Set(maps.find(m => m.map === here())?.items) : null;
	const list = [...cat.values()].filter(i => (text ? i.name.toLowerCase().includes(text) || String(i.id) === text : (show === 'all' || (show === 'have' ? have.has(i.id) : show === 'here' ? local.has(i.id) : !have.has(i.id))) && (!prefs.near || show === 'here' || show === 'have' || near(i.level)))
		&& (type === '' || i.type === +type) && (tier === '' || i.tier === +tier));
	return list.sort((a, b) => b.rate - a.rate || a.id - b.id);   // mais fácil primeiro
}
function drawItems() {
	const list = filtered(), pages = Math.max(1, Math.ceil(list.length / PAGE));
	page = Math.max(0, Math.min(page, pages - 1));
	$('.ar-list').replaceChildren(...(list.length ? list.slice(page * PAGE, (page + 1) * PAGE).map(i => {
		const card = btn('', () => pick(i.id), `ar-card${i.id === picked ? ' on' : ''}`), text = el('span', 'ar-name');
		card.dataset.id = i.id;
		text.append(el('b', '', i.name), el('small', '', `${chance(i.rate)} · Nv ${i.level}+`));
		card.append(slot(i.id), text, badge(i.tier));
		if (have.has(i.id)) card.append(el('span', 'ar-have', '✓'));
		return card;
	}) : [el('div', 'ar-empty', prefs.show === 'here' ? 'Este mapa não tem uma coleção de equipamentos.' : 'Nenhum equipamento com esses filtros.')]));
	$('.ar-pages span').textContent = `${page + 1} de ${pages} · ${fmt(list.length)} equipamentos`;
	$('.ar-prev').disabled = page === 0;
	$('.ar-next').disabled = page >= pages - 1;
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
	root().querySelectorAll('.ar-card').forEach(c => c.classList.toggle('on', +c.dataset.id === id));
	drawDetail();
	$('.ar-detail').scrollTop = 0;
	try { const raw = await request(`get ${id}`); if (picked !== id) return; info = raw; drawDetail(); if (raw.mobs.some(m => m[2])) readAlive(); } catch (error) { if (picked === id) { infoErr = true; drawDetail(); } setMessage(error.message, 'error'); }
}
function drawDetail() {
	const i = cat.get(picked), box = $('.ar-detail');
	if (!i) { box.replaceChildren(el('div', 'ar-empty', 'Escolha um equipamento para ver quem derruba e onde.')); return; }
	const head = el('div', 'ar-head'), text = el('div');
	text.append(el('h3', '', i.name), badge(i.tier), el('span', have.has(i.id) ? 'ar-have' : 'ar-miss', have.has(i.id) ? ' ✓ No álbum' : ` Vale ${data.pts[i.tier]} ${data.pts[i.tier] === 1 ? 'ponto' : 'pontos'} e ${data.pay[i.tier]} Dust`));
	head.append(slot(i.id), text);
	const out = [head];
	if (!info) out.push(infoErr ? retryNote('ar-empty') : el('div', 'ar-empty', 'Lendo quem derruba…'));
	else {
		let hidden = false;
		const shown = list => list.filter(([map]) => { const no = hiddenMap(map); hidden ||= no; return !no; });
		for (const [mob, level, mvp, rate, prize, where, mine = rate] of [...info.mobs].sort((a, b) => (b[6] ?? b[3]) - (a[6] ?? a[3]))) {
			const places = shown(where).sort((a, b) => b[1] - a[1]);
			if (!places.length) continue;
			const title = el('h4', mvp ? 'ar-mvp' : '');
			title.append(mobCell(mob, `${mobName(mob)}${mvp ? ' (MVP)' : ''}`), `, nível ${level}: ${DropChance.text(rate, mine, 'm')}${prize ? ' no prêmio de MVP' : ''}`);
			out.push(title, grid(['Mapa', 'Qtd', ''], places.map(([map, qty, total, warp]) => [mapCell(map), `${fmt(qty)} de ${fmt(total)}`, warp ? huntButtons(map, mob, mvp) : accessNote(map)])));
		}
		const extra = shown(info.extra).sort((a, b) => b[1] - a[1]);
		if (extra.length) out.push(el('h4', '', 'Drop extra do mapa'), grid(['Mapa', 'De quem', 'Chance', ''], extra.map(([map, rate, warp, mobs]) =>
			[mapCell(map), mobs.length ? mobs.flatMap((id, i) => [...(i ? [', '] : []), mobCell(id)]) : 'qualquer monstro', chance(rate), warp ? mobs.length ? huntButtons(map, mobs[0], false) : btn('Ir', () => travel(map)) : accessNote(map)])));
		if (out.length === 1) out.push(el('div', 'ar-empty', hidden ? 'Só na Bossnia, escondida nesta lista.' : 'Ninguém derruba este item agora.'));
	}
	const top = box.scrollTop;
	box.replaceChildren(...out);
	box.scrollTop = top;
}
/** Mapas incompletos primeiro, do que falta menos para o que falta mais. */
function drawMaps() {
	const box = $('.ar-wide'), text = $('.ar-search').value.trim().toLowerCase(), paid = new Set(data.paid);
	const rows = maps.filter(m => !hiddenMap(m.map)).map(m => ({ ...m, missing: m.items.filter(id => !have.has(id)).map(id => cat.get(id)) }))
		.filter(m => text ? mapName(m.map).toLowerCase().includes(text) || m.items.some(id => cat.get(id).name.toLowerCase().includes(text)) : prefs.show === 'all' || (prefs.show === 'have' ? !m.missing.length : prefs.show === 'here' ? m.map === here() : m.missing.length && (!prefs.near || m.missing.every(i => near(i.level)))));
	// Entre iguais, o que tem a peça mais difícil por último.
	const hardest = m => Math.min(Infinity, ...m.missing.map(i => i.rate));
	rows.sort((a, b) => a.missing.length - b.missing.length || hardest(b) - hardest(a) || a.map.localeCompare(b.map));
	box.replaceChildren(rows.length ? grid(['Mapa', 'Álbum', 'O que falta', ''], rows.slice(0, 60).map(m => {
		const chips = el('div', 'ar-chips');
		for (const i of m.missing.slice(0, 12)) {
			const chip = btn('', () => { prefs.tab = 'items'; draw(); pick(i.id); }, 'ar-chip');
			chip.append(slot(i.id), el('span', '', i.name), badge(i.tier));
			chips.append(chip);
		}
		if (m.missing.length > 12) chips.append(el('span', 'ar-miss', `e mais ${m.missing.length - 12}`));
		return [mapCell(m.map), `${m.items.length - m.missing.length} de ${m.items.length}`, m.missing.length ? chips : el('span', 'ar-have', paid.has(m.map) ? '✓ Completo' : `✓ Completo: ${data.map} Dust a receber`), m.warp ? btn('Ir', () => travel(m.map)) : accessNote(m.map)];
	})) : el('div', 'ar-empty', 'Nenhum mapa com esses filtros.'));
}
/** Bônus do marco `n` (1 a 6) na resposta do list. */
export function markText(data, n) {
	const drop = DROP_AT.indexOf(n), recycle = RECYCLE_AT.indexOf(n);
	return [drop >= 0 && `drop +${data.drop[drop]}%`, recycle >= 0 && `Dust da Reciclagem +${data.recycle[recycle]}%`].filter(Boolean).join(' e ');
}
function drawBonus() {
	const total = [...cat.values()], count = tier => total.filter(i => i.tier === tier), done = maps.filter(m => m.items.every(id => have.has(id))).length;
	$('.ar-wide').replaceChildren(el('h4', '', 'Seus bônus agora'), el('p', 'ar-have', `Drop +${data.now[0]}% e Dust da Reciclagem +${data.now[1]}%`),
		el('h4', '', 'Marcos: os bônus se somam'), grid(['Pontos', 'Bônus', ''], data.marks.map((n, i) => [fmt(n), markText(data, i + 1), el('span', data.points >= n ? 'ar-have' : '', data.points >= n ? 'ativo' : `faltam ${fmt(n - data.points)}`)])),
		el('h4', '', 'Seu álbum'), grid(['', 'Você tem', 'Pontos cada', 'Dust cada'], [...TIERS.map((name, t) => [name, `${fmt(count(t).filter(i => have.has(i.id)).length)} de ${fmt(count(t).length)}`, data.pts[t], data.pay[t]]), ['Mapas completos', `${fmt(done)} de ${fmt(maps.length)}`, '-', data.map]]),
		el('p', '', 'Vale para todos os personagens da conta. O drop multiplica a chance: com +33%, um item de 1% passa a 1,33%. Ele soma com o bônus de drop de equipamentos e cartas.'));
}
function draw() {
	if (!win.__active) return;
	const tab = prefs.tab;
	root().querySelectorAll('.ar-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
	$('.ar-left').hidden = $('.ar-detail').hidden = tab !== 'items';
	$('.ar-wide').hidden = tab === 'items';
	$('.ar-filters').style.visibility = tab === 'bonus' ? 'hidden' : '';
	$('.ar-type').hidden = $('.ar-rarity').hidden = tab !== 'items';
	$('.ar-show').value = prefs.show;
	$('.ar-near input').checked = prefs.near;
	$('.ar-only input').checked = prefs.only;
	$('.ar-bossnia input').checked = noBossnia();
	if (!data) return;
	const next = data.marks.findIndex(n => data.points < n), from = next > 0 ? data.marks[next - 1] : 0;
	$('.ar-points').textContent = fmt(data.points);
	$('.ar-count').textContent = `${fmt(have.size)} de ${fmt(cat.size)}`;
	$('.ar-mark i').style.width = `${next < 0 ? 100 : (data.points - from) / (data.marks[next] - from) * 100}%`;
	$('.ar-mark small').textContent = next < 0 ? 'Todos os marcos alcançados' : `Próximo: ${markText(data, next + 1)} com ${fmt(data.marks[next])} pontos`;
	$('.ar-claim').textContent = data.dust ? `Receber ${fmt(data.dust)} Dust` : 'Nada a receber';
	$('.ar-claim').disabled = !data.dust;
	if (tab === 'items') { drawItems(); drawDetail(); } else if (tab === 'maps') drawMaps(); else drawBonus();
}

win.setTransport = fn => { ask = fn; };
win.open = function () { keepOpen = true; if (!this.__active) this.append(); refresh(); };
/** Abre numa aba; com `id`, mostra o item. Usado pelo Compêndio. */
win.openTab = function (tab, id = 0) { prefs.tab = tab; pickLater = id; this.open(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.init = function () {
	// tooltips de monstro e de mapa (#371, #375)
	MobTooltip.delegate(this.getRoot(), '[data-mob]', n => +n.dataset.mob);
	MapTooltip.delegate(this.getRoot(), '[data-map]', n => n.dataset.map);
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.ar-title');
	const options = (sel, label, list) => $(sel).append(...[['', label], ...list.map((text, i) => [i, text])].map(([value, text]) => { const o = el('option', '', text); o.value = value; return o; }));
	options('.ar-type', 'Todos os tipos', TYPES);
	options('.ar-rarity', 'Todas as raridades', TIERS);
	const again = () => { page = 0; if (data) draw(); }, check = (sel, key) => $(`${sel} input`).addEventListener('change', event => { prefs[key] = event.target.checked; prefs.save?.(); again(); });
	for (const s of ['.ar-type', '.ar-rarity']) $(s).addEventListener('change', again);
	$('.ar-search').addEventListener('input', again);
	$('.ar-show').addEventListener('change', event => { prefs.show = event.target.value; prefs.save?.(); again(); });
	check('.ar-near', 'near'); check('.ar-only', 'only'); check('.ar-bossnia', 'noBossnia');
	$('.ar-prev').addEventListener('click', () => { page--; drawItems(); });
	$('.ar-next').addEventListener('click', () => { page++; drawItems(); });
	$('.ar-claim').addEventListener('click', claim);
	$('.ar-refresh').addEventListener('click', () => refresh());
	$('.ar-close').addEventListener('click', () => this.close());
	$('.ar-help').addEventListener('click', () => { $('.ar-over').hidden = false; });
	$('.ar-help-done').addEventListener('click', () => { $('.ar-over').hidden = true; });
	root().querySelectorAll('.ar-tabs button').forEach(b => b.addEventListener('click', () => { prefs.tab = b.dataset.tab; prefs.save?.(); draw(); refresh(true); }));
	keyControl = mountHotkeyControl({
		root: root(), record: $('.ar-key'), clear: $('.ar-key-clear'), theme: 'dark',
		get: hotkey.key, set: hotkey.set
	});
};
win.onAppend = draw;
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (!$('.ar-over').hidden) $('.ar-over').hidden = true; else this.close();
	return false;
};
win.onRemove = function () {
	keyControl?.cancel?.();
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.();
};
// Só vale dentro do mapa: o ícone está montado.
icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
// Ao voltar de uma troca de mapa ou de personagem, espera ele entrar.
icon.onAppend = function () { if (keepOpen && !win.__active) { win.append(); setTimeout(() => { if (win.__active) refresh(true); }, 2500); } };
export const arsenalIcon = UIManager.addComponent(icon);
// Atalho pelo hub (épico 40): abre/fecha no mapa; a HUD lê a tecla do hub (icon.hotkey). prefs.hotkey segue como cópia.
const hotkey = Hotkeys.register({
	id: 'arsenal.open', label: 'Abrir o Arsenal', module: 'Arsenal', group: 'midgard', icon: arsenalIcon,
	legacy: { prefs: prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});
export default UIManager.addComponent(win);
