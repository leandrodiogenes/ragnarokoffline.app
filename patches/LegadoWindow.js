/**
 * Legado de classes do Midgard (DEC-21): rank por caminho, bônus e EXP da conta.
 * Protocolo em third-party/midgard/files/src/map/midgard/legacy.hpp.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Renderer from 'Renderer/Renderer.js';
import { el, screenToast } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { hotkeyTyping, isRecordingHotkey, matchesHotkey, mountHotkeyControl, normalizeHotkey } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import { createViewer, viewerCss } from 'UI/Components/SpriteViewer/SpriteViewer.js';
import { POSES, charSource, drawChar, loadChar, makeChar } from './CharSprite.js';
import { createBoard } from './LegadoTabuleiro.js';
import { POWERS, createPowerConfig } from './LegadoPoderes.js';
import html from './LegadoWindow.html?raw';
import css from './LegadoWindow.css?raw';

const CMD = 'legui', RANKS = ['-', 'D', 'C', 'B', 'A', 'S'], FRAME = 120;
/** Mesma ordem do PATHS em legacy.cpp: [4ª classe, id do sprite, sexo, caminho, atributo, sufixo]. */
export const PATHS = [
	['Dragon Knight', 4252, 1, 'Swordman, Knight', 'STR'], ['Imperial Guard', 4258, 1, 'Swordman, Crusader', 'VIT'], ['Arch Mage', 4255, 0, 'Mage, Wizard', 'INT'],
	['Elemental Master', 4261, 0, 'Mage, Sage', 'MATK'], ['Meister', 4253, 1, 'Merchant, Blacksmith', 'ATK'], ['Biolo', 4259, 0, 'Merchant, Alchemist', 'HP máximo', '%'],
	['Cardinal', 4256, 0, 'Acolyte, Priest', 'SP máximo', '%'], ['Inquisitor', 4262, 1, 'Acolyte, Monk', 'DEF'], ['Windhawk', 4257, 1, 'Archer, Hunter', 'DEX'],
	['Troubadour / Trouvere', 4264, 0, 'Archer, Bard ou Dancer', 'LUK'], ['Shadow Cross', 4254, 1, 'Thief, Assassin', 'AGI'], ['Abyss Chaser', 4260, 0, 'Thief, Rogue', 'FLEE'],
	['Sky Emperor', 4302, 1, 'Taekwon, Star Gladiator', 'HIT'], ['Soul Ascetic', 4303, 0, 'Taekwon, Soul Linker', 'MDEF'], ['Shinkiro / Shiranui', 4305, 0, 'Ninja', 'FLEE'],
	['Night Watch', 4306, 0, 'Gunslinger', 'CRIT'], ['Hyper Novice', 4307, 1, 'Super Novice', 'todos os atributos'], ['Spirit Handler', 4308, 0, 'Summoner (Doram)', 'HP máximo', '%']
];

const win = new GUIComponent('LegadoWindow', css + viewerCss);
win.render = () => html;
const icon = new GUIComponent('LegadoIcon', ':host{right:3px;top:173px;width:48px;height:48px}button{width:43px;height:43px;padding:0;border:1px solid #a48bd0;border-radius:8px;background:linear-gradient(#5c477d,#261f33);cursor:pointer;box-shadow:0 2px 6px #0008;display:flex;align-items:center;justify-content:center}button:hover{background:#745b9c}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button title="Legado de classes"><svg viewBox="0 0 24 24" fill="none" stroke="#f0e4ff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/><path stroke="#f5d38b" d="M12 8l1.2 2.6 2.8.3-2.1 1.9.6 2.8-2.5-1.4-2.5 1.4.6-2.8L8 10.9l2.8-.3z"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('LegadoWindow', { x: 220, y: 60, hotkey: null, pose: 0, pick: {}, tab: 'list' }, 1.0);
let hotkey = normalizeHotkey(prefs.hotkey);
let ask = null, keepOpen = false, keyControl = null, busy = false, epoch = 0, data = null, chars = [], board = null, config = null;

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
const fmt = n => Number(n || 0).toLocaleString('pt-BR');
function setMessage(text, tone = '') { const box = $('.lg-message'); box.textContent = text; box.className = `lg-message ${tone}`; }
async function request(line) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask(CMD, line, 10000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '0');
}
async function refresh(quiet = false) {
	const mine = ++epoch;
	if (!quiet) setMessage('Carregando…');
	try {
		const raw = await request('list'), list = await request('chars');
		if (mine !== epoch) return;
		data = raw;
		chars = list.map(([path, name, job, [id, jobId, level, jobLevel, sex, head, headpalette, bodypalette, body, weapon, shield, accessory, accessory2, accessory3, robe]]) =>
			({ path, name, job, id, level, jobLevel, look: { job: jobId, sex, head, headpalette, bodypalette, body, weapon, shield, accessory, accessory2, accessory3, robe } }));
		if (prefs.tab === 'board') await board.refresh();
		if (!quiet) setMessage('');
	} catch (error) { if (mine === epoch && win.__active) setMessage(error.message, 'error'); return; }
	if (win.__active) draw();
}
async function claim() {
	if (busy) return;
	busy = true;
	try { setMessage(`Você recebeu ${fmt(await request('claim'))} de Essence Dust.`, 'good'); } catch (error) { setMessage(error.message, 'error'); }
	busy = false;
	await refresh(true);
}

// ---------------------------------------------------------------- personagens
let figures = [], last = 0, viewer = null;
const people = new Map();   // aparência -> { entity, ready }: redesenhar a lista não recarrega
const own = i => chars.filter(c => c.path === i);
/** Personagem mostrado no caminho: o escolhido, senão o de maior nível; null = modelo da classe. */
const shown = i => { const list = own(i), id = prefs.pick?.[i]; return id === 0 ? null : list.find(c => c.id === id) || list[0] || null; };
function person(i) {
	const [, job, sex] = PATHS[i], look = shown(i)?.look || { job, sex, head: i % 12 + 1, headpalette: i % 8, bodypalette: 0 }, key = JSON.stringify(look);
	if (!people.has(key)) {
		const p = { entity: makeChar(look, people.size), ready: false };
		people.set(key, p);
		loadChar(p.entity).then(ok => { p.ready = ok; if (!ok) people.delete(key); });   // pode ser passageiro (mapa carregando)
	}
	return people.get(key);
}
function figure(i) {
	const button = el('button', 'lg-art'), canvas = el('canvas');
	canvas.width = canvas.height = 200;
	button.title = 'Ver grande, com animações e folha de sprites';
	button.append(canvas);
	button.addEventListener('click', () => openView(i));
	figures.push({ canvas, person: person(i) });
	return button;
}
function renderFigures() {
	const now = Date.now();
	if (!win.__active) return;
	if (prefs.tab === 'board') return;
	viewer.render(now);
	if (viewer.active || now - last < FRAME) return;
	last = now;
	for (const { canvas, person: p } of figures) if (p.ready) drawChar(canvas, p.entity, { action: POSES[prefs.pose]?.[1] ?? 0, time: now });
}
/** Detalhes: animações, folha e qual personagem representa o caminho. */
function openView(i) {
	const list = own(i), who = shown(i), extra = [];
	if (list.length) {
		const label = el('label', '', 'Mostrar '), select = el('select');
		for (const [value, text] of [...list.map(c => [c.id, `${c.name}, nível ${c.level}`]), [0, 'Modelo da classe']]) { const o = el('option', '', text); o.value = value; select.append(o); }
		select.value = String(who?.id || 0);
		select.addEventListener('change', () => { prefs.pick = { ...prefs.pick, [i]: Number(select.value) }; prefs.save?.(); draw(); openView(i); });
		label.append(select);
		extra.push(label);
	}
	extra.push(el('span', '', who ? `${who.job}, nível ${who.level}, nível de classe ${who.jobLevel}` : `${PATHS[i][0]} (${PATHS[i][3]})`));
	viewer.open(who?.name || PATHS[i][0], charSource(person(i).entity), { extra, missing: 'Não encontrei a imagem desta classe.' });
}

// ---------------------------------------------------------------- desenho
const rankOf = level => data.lv.filter(n => level >= n).length;
const bonusText = ([, , , , name, unit = ''], value) => `${name} +${value}${unit}`;
/** Soma dos bônus da conta, juntando caminhos que dão o mesmo atributo. */
function totals() {
	const sum = new Map();
	data.paths.forEach(([level], i) => {
		const value = data.bonus[i][rankOf(level) - 1] || 0, [, , , , name, unit = ''] = PATHS[i];
		if (value) sum.set(name, { value: (sum.get(name)?.value || 0) + value, unit });
	});
	return [...sum].map(([name, { value, unit }]) => `${name} +${value}${unit}`).join(', ');
}
/** Linha de efeito do cartão: rótulo e texto em altura fixa, para os cartões ficarem alinhados. */
function effect(label, text, on) {
	const line = el('div', `lg-effect${on ? ' now' : ''}`);
	line.title = `${label}: ${text}`;
	line.append(el('small', '', label), el('span', '', text));
	return line;
}
function card(path, i) {
	const [level, who] = data.paths[i], rank = rankOf(level), next = data.lv[rank], from = rank ? data.lv[rank - 1] : 0, values = data.bonus[i], power = data.power[i], on = data.pon[i], [powerName, powerText] = POWERS[i];
	const box = el('div', `lg-card${rank || own(i).length ? '' : ' none'}${data.mine === i ? ' mine' : ''}`), steps = el('div', 'lg-steps'), bar = el('div', 'lg-bar'), fill = el('i');
	data.lv.forEach((need, r) => {
		const s = el('span', rank > r ? `r${r + 1}` : '', RANKS[r + 1]);
		s.title = `Rank ${RANKS[r + 1]}, no nível ${need}\n${values[r] ? bonusText(path, values[r]) : 'Sem atributo'}\n${powerName}: ${powerText(power[r])}\n${fmt(data.dust[r])} Dust`;
		steps.append(s);
	});
	fill.style.width = `${next ? Math.max(0, Math.min(100, (level - from) / (next - from) * 100)) : 100}%`;
	bar.append(fill);
	const now = values[rank - 1] || 0, first = values.find(Boolean), title = el('b', 'lg-name', path[0]), line = el('small', 'lg-line', path[3]);
	title.title = path[0]; line.title = path[3];
	box.append(figure(i), title, line, steps,
		effect('Atributo', now ? bonusText(path, now) : `${bonusText(path, first)} no rank ${RANKS[values.indexOf(first) + 1]}`, now),
		effect(powerName, !on ? 'Desligado' : powerText(power[Math.max(0, rank - 1)]), rank && on),
		el('small', 'lg-line', level ? `${who}, nível ${level}` : 'Nenhum personagem'), el('small', 'lg-line', next ? `Rank ${RANKS[rank + 1]} no nível ${next}` : 'Rank máximo'), bar);
	if (data.mine === i) box.title = 'Caminho deste personagem';
	return box;
}
function draw() {
	const onBoard = prefs.tab === 'board';
	root().querySelectorAll('.lg-tabs button').forEach(b => b.classList.toggle('on', (b.dataset.tab === 'board') === onBoard));
	$('.lg-board').hidden = !onBoard;
	$('.lg-grid').hidden = $('.lg-total').hidden = $('.lg-pose').parentNode.hidden = onBoard;
	if (!win.__active || !data) return;
	const sum = totals(), full = Math.min(data.exp[1], data.ranks * data.exp[0]);
	$('.lg-ranks').textContent = `${fmt(data.ranks)} de ${fmt(PATHS.length * data.lv.length)}`;
	$('.lg-exp').textContent = data.now ? `Este personagem recebe +${data.now}% de EXP de monstros` : full ? `+${full}% de EXP para os personagens abaixo do nível ${data.top}` : `Cada rank dará +${data.exp[0]}% de EXP aos outros personagens`;
	$('.lg-total').textContent = sum ? `Bônus de todos os personagens: ${sum}` : 'Nenhum bônus ainda: leve um personagem ao nível 90.';
	$('.lg-claim').textContent = data.owed ? `Receber ${fmt(data.owed)} Dust` : 'Nada a receber';
	$('.lg-claim').disabled = busy || !data.owed;
	$('.lg-admin').hidden = !data.admin;
	figures = [];
	const grid = $('.lg-grid'), top = grid.scrollTop;
	grid.replaceChildren(...PATHS.map(card));
	grid.scrollTop = top;
}

/** Avisos do servidor: "rank <caminho> <rank> <dust>" e "chance <minutos>". */
win.serverEvent = function (text) {
	const [verb, path, rank, dust] = String(text || '').trim().split(/\s+/);
	if (verb === 'chance') { screenToast({ icon: '★', cls: 'fav', title: 'Segunda chance!', text: `O poder do Hyper Novice salvou você. Volta em ${path} min` }); return; }
	if (verb !== 'rank' || !PATHS[path]) return;
	screenToast({ icon: '★', cls: 'fav', title: `Legado: ${PATHS[path][0]} chegou ao rank ${RANKS[rank]}!`, text: `${fmt(dust)} Dust a receber · bônus para todos os personagens · clique para ver`, click: () => this.open() });
	if (this.__active) refresh(true);
};
win.setTransport = fn => { ask = fn; };
win.open = function () { keepOpen = true; if (!this.__active) this.append(); refresh(); };
/** Abre numa aba ('list' ou 'board'). Usado pelo Compêndio. */
win.openTab = function (tab) { prefs.tab = tab; this.open(); draw(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.init = function () {
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.lg-title');
	board = createBoard($('.lg-board'), { request, chars: () => chars, nameOf: i => PATHS[i][0], say: setMessage });
	root().querySelectorAll('.lg-tabs button').forEach(b => b.addEventListener('click', () => { board.cancel(); prefs.tab = b.dataset.tab; prefs.save?.(); draw(); refresh(); }));
	config = createPowerConfig($('.lg-config'), { request, nameOf: i => PATHS[i][0], saved: () => { setMessage('Poderes salvos. Já estão valendo.', 'good'); refresh(true); } });
	$('.lg-admin').addEventListener('click', () => config.open().catch(error => setMessage(error.message, 'error')));
	viewer = createViewer($('#LegadoWindow'), text => setMessage(text, 'error'));
	POSES.forEach(([name], i) => { const o = el('option', '', name); o.value = i; $('.lg-pose').append(o); });
	$('.lg-pose').value = String(prefs.pose || 0);
	$('.lg-pose').addEventListener('change', event => { prefs.pose = Number(event.target.value); prefs.save?.(); });
	$('.lg-claim').addEventListener('click', claim);
	$('.lg-refresh').addEventListener('click', () => refresh());
	$('.lg-close').addEventListener('click', () => this.close());
	$('.lg-help').addEventListener('click', () => { $('.lg-over').hidden = false; });
	$('.lg-help-done').addEventListener('click', () => { $('.lg-over').hidden = true; });
	keyControl = mountHotkeyControl({
		root: root(), record: $('.lg-key'), clear: $('.lg-key-clear'), theme: 'dark',
		get: () => hotkey, set: value => { hotkey = value; prefs.hotkey = value; prefs.save?.(); }
	});
};
// Renderer.stop() limpa os callbacks no teleporte: registra de novo.
win.onAppend = function () { Renderer.render(renderFigures); draw(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (!$('.lg-over').hidden) $('.lg-over').hidden = true; else if (!$('.lg-config').hidden) $('.lg-config').hidden = true; else if (viewer.active) viewer.close(); else this.close();
	return false;
};
win.onRemove = function () {
	Renderer.stop(renderFigures);
	viewer.close();
	board.cancel();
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
// Ao voltar de uma troca de mapa ou de personagem, espera ele entrar.
icon.onAppend = function () { if (keepOpen && !win.__active) { win.append(); setTimeout(() => { if (win.__active) refresh(true); }, 2500); } };
export const legadoIcon = UIManager.addComponent(icon);
export default UIManager.addComponent(win);
