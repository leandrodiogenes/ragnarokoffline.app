/**
 * Forja do Midgard (DEC-13): refino seguro. O servidor sorteia e confere unique_id, refino, falhas e custo;
 * protocolo em third-party/midgard/files/src/map/midgard/forge.hpp. Só aqui: as travas (ItemMarks).
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import Equipment from 'UI/Components/Equipment/Equipment.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { isLocked, lockedVersion, onChange as onMarksChange } from 'UI/Components/ItemMarks/ItemMarks.js';
import { el } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { hotkeyTyping, isRecordingHotkey, matchesHotkey, mountHotkeyControl, normalizeHotkey } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import html from './ForjaWindow.html?raw';
import css from './ForjaWindow.css?raw';

const CMD = 'forgeui';
const TIERS = ['', 'T1 (nível 1 a 30)', 'T2 (31 a 60)', 'T3 (61 a 99)', 'T4 (100 a 150)', 'T5 (151 a 199)', 'T6 (200 ou mais)', 'Shadow'];
const pct = n => `${(n / 10).toLocaleString('pt-BR')}%`;   // o servidor manda décimos de 1%
const INDEX = 2;          // índice do client = servidor + 2

const win = new GUIComponent('ForjaWindow', css);
win.render = () => html;

const icon = new GUIComponent('ForjaIcon', ':host{right:51px;top:121px;width:48px;height:48px}button{width:43px;height:43px;padding:0;border:1px solid #c08a55;border-radius:8px;background:linear-gradient(#7a5230,#2c2119);cursor:pointer;box-shadow:0 2px 6px #0008;display:flex;align-items:center;justify-content:center}button:hover{background:#96683f}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button title="Forja"><svg viewBox="0 0 24 24" fill="none" stroke="#ffe3c2" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M3 12h13c2 0 4-1 5-3H9M8 12c0 3 2 4 3 5h4M7 21h11l-3-4h-4z"/><path stroke="#f5d38b" d="M13 3l1 2M17 2v2M9 4l1 1"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('ForjaWindow', { x: 300, y: 90, hotkey: null, filter: 'all' }, 1.0);
let hotkey = normalizeHotkey(prefs.hotkey);
let ask = null, keepOpen = false, keyControl = null, busy = false, epoch = 0, dirty = false, timer = null, hookedUI = null;
let data = null, picked = '';
let log = [];   // tentativas desta sessão, as mais novas primeiro

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
const fmt = n => Number(n || 0).toLocaleString('pt-BR');
const plain = id => ({ ITID: id, IsIdentified: 1 });
function setMessage(text, tone = '') { const box = $('.fj-message'); box.textContent = text; box.className = `fj-message ${tone}`; }

async function request(line) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask(CMD, line, 12000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1));
}
const quiet = fn => { try { return fn() || null; } catch (_e) { return null; } };
const bag = index => quiet(() => Inventory.getItemByIndex(index));
const worn = index => quiet(() => Equipment.getUI().getWorn(index));   // scripts/mochila/cartas.py

function shape(raw) {
	const gear = raw.gear.map(([i, uid, id, equip, refine, cards, chance, failures, inc, ore, zeny, dust, tier]) => {
		const index = i + INDEX, real = equip ? worn(index) : bag(index);
		const item = real?.ITID === id ? real : { ITID: id, IsIdentified: 1, RefiningLevel: refine, slot: { card1: cards[0], card2: cards[1], card3: cards[2], card4: cards[3] } };
		return { uid, id, equip, refine, chance, failures, inc, ore, zeny, dust, tier, item, locked: real ? (equip ? lockedVersion(real) : isLocked(real)) : false };
	}).sort((a, b) => !!b.equip - !!a.equip || itemName(a.item).localeCompare(itemName(b.item), 'pt-BR'));
	return { ...raw, gear };
}
const current = () => data?.gear.find(g => g.uid === picked) || null;

async function refresh() {
	const mine = ++epoch;
	dirty = false;
	clearTimeout(timer); timer = null;
	if (!data) setMessage('Lendo os itens…');
	try {
		const raw = await request('list');
		if (mine !== epoch) return;
		if (!data) setMessage('');
		data = shape(raw);
		if (!current()) picked = '';
	} catch (error) {
		if (mine !== epoch) return;
		setMessage(error.message, 'error');
	}
	if (win.__active) draw();
}

// Mochila mudou: só com a janela aberta, agrupado.
function changed(wait = 500) {
	dirty = true;
	if (!win.__active || timer) return;
	timer = setTimeout(() => { timer = null; if (win.__active && dirty && !busy) refresh(); }, wait);
}
function hookInventory() {
	const ui = Inventory.getUI?.();
	if (!ui || ui === hookedUI) return;
	for (const name of ['addItem', 'removeItem', 'updateItem', 'setItems']) {
		const original = ui[name];
		if (typeof original !== 'function') continue;
		ui[name] = function (...args) {
			const item = name === 'addItem' ? args[0] : name === 'setItems' ? null : bag(args[0]);
			const hit = name === 'setItems' || [4, 5, 12].includes(Number(item?.type)) || (item && data?.ore[item.ITID] !== undefined);
			const result = original.apply(this, args);
			if (hit) changed();
			return result;
		};
	}
	if (!hookedUI) onMarksChange(() => changed());
	hookedUI = ui;
}

async function refine() {
	const gear = current();
	if (busy || !gear) return;
	busy = true;
	draw();
	const name = itemName(plain(gear.id));
	try {
		const r = await request(`try ${gear.uid} ${gear.id} ${gear.refine} ${gear.failures} ${gear.chance} ${gear.dust}`);
		log.unshift({ hit: r.hit, text: r.hit ? `${name} subiu para +${r.refine} (${pct(gear.chance)})` : `${name}: falhou em +${gear.refine + 1} (${pct(gear.chance)})` });
		log = log.slice(0, 30);
		setMessage(r.hit ? `Sucesso! ${name} agora é +${r.refine}.` : 'Falhou. O item está intacto e a próxima chance aumentou.', r.hit ? 'good' : '');
	} catch (error) { setMessage(error.message, 'error'); }
	busy = false;
	if (win.__active) await refresh();
}

// ---------------------------------------------------------------- desenho
function drawGear() {
	const text = $('.fj-search').value.trim().toLowerCase();
	const rows = (data?.gear || []).filter(g => (prefs.filter === 'all' || (prefs.filter === 'worn' && g.equip) || (prefs.filter === 'bag' && !g.equip) || (prefs.filter === 'count' && g.failures))
		&& (!text || itemName(g.item).toLowerCase().includes(text)));
	const top = $('.fj-gear').scrollTop;
	$('.fj-gear').replaceChildren(...(rows.length ? rows.map(g => {
		const row = el('button', `fj-row${g.uid === picked ? ' on' : ''}`), name = el('div', 'fj-name', itemName(g.item));
		name.append(el('small', g.locked ? 'warn' : '', `${g.equip ? 'Vestido · ' : ''}+${g.refine} → +${g.refine + 1}: ${pct(g.chance)}${g.failures ? ` (${fmt(g.failures)} ${g.failures === 1 ? 'falha' : 'falhas'})` : ''}${g.locked ? ' · travado' : ''}`));
		row.append(ItemSlot.create(g.item), name);
		row.addEventListener('click', () => { picked = g.uid; draw(); });
		return row;
	}) : [el('div', 'fj-empty', data ? 'Nenhum equipamento refinável neste filtro.' : 'Sem dados.')]));
	$('.fj-gear').scrollTop = top;
}
function costRow(label, have, need, item = null) {
	const row = el('div', 'fj-cost');
	if (item) row.append(ItemSlot.create(item));
	row.append(el('span', '', label), el('b', have < need ? 'bad' : '', `${fmt(need)} (você tem ${fmt(have)})`));
	return row;
}
function drawDetail() {
	const gear = current(), box = $('.fj-right');
	if (!gear) { box.replaceChildren(el('div', 'fj-empty', 'Escolha um equipamento à esquerda. Aqui o refino nunca quebra nem reduz.')); return; }
	const head = el('h3'), next = el('div', 'fj-next'), meter = el('div', 'fj-meter'), fill = el('i'), button = el('button', 'fj-go', busy ? 'Refinando…' : `Refinar para +${gear.refine + 1}`);
	head.append(ItemSlot.create(gear.item), el('span', '', itemName(gear.item)));
	next.append(`+${gear.refine}`, el('i', '', '→'), `+${gear.refine + 1}`);
	fill.style.width = `${gear.chance / 10}%`;
	meter.append(fill);
	const more = gear.chance >= 1000 ? 1 : gear.inc ? Math.ceil((1000 - gear.chance) / gear.inc) + 1 : 0;
	const ore = data.ore[gear.ore] || 0;
	const costs = [costRow(itemName(plain(gear.ore)), ore, 1, plain(gear.ore)), costRow('Zeny', data.zeny, gear.zeny)];
	if (gear.dust) costs.push(costRow('Essence Dust', data.dust, gear.dust));
	button.disabled = busy || gear.locked || ore < 1 || data.zeny < gear.zeny || data.dust < gear.dust;
	button.addEventListener('click', refine);
	const out = [head, next, el('div', 'fj-chance', `${pct(gear.chance)} de chance`), meter,
		el('div', 'fj-note', gear.chance >= 1000 ? `Faixa ${TIERS[gear.tier]}. Sucesso garantido.` : `Faixa ${TIERS[gear.tier]}. Cada falha soma ${pct(gear.inc)}. ${more ? `No máximo mais ${fmt(more)} tentativas.` : ''}${gear.failures ? ` Já falhou ${fmt(gear.failures)}.` : ''}`), ...costs];
	if (gear.locked) out.push(el('div', 'fj-note warn', `Item travado. ${gear.equip ? 'Tire do corpo e destrave' : 'Destrave'} com Alt+clique na mochila para refinar.`));
	out.push(button);
	if (log.length) {
		const list = el('div', 'fj-log');
		list.append(...log.map(l => el('div', l.hit ? 'good' : '', l.text)));
		out.push(list);
	}
	const top = box.scrollTop;
	box.replaceChildren(...out);
	box.scrollTop = top;
}
function draw() {
	if (!win.__active) return;
	$('.fj-filter').value = prefs.filter;
	if (data) { $('.fj-dust').textContent = fmt(data.dust); $('.fj-zeny').textContent = fmt(data.zeny); }
	drawGear();
	drawDetail();
}

win.setTransport = fn => { ask = fn; };
win.open = function () { keepOpen = true; if (!this.__active) this.append(); if (!busy) refresh(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.init = function () {
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.fj-title');
	$('.fj-close').addEventListener('click', () => this.close());
	$('.fj-help').addEventListener('click', () => { $('.fj-help-back').hidden = false; });
	$('.fj-help-done').addEventListener('click', () => { $('.fj-help-back').hidden = true; });
	$('.fj-refresh').addEventListener('click', () => { if (!busy) refresh(); });
	$('.fj-recycle').addEventListener('click', () => UIManager.getComponent('ReciclagemWindow').openTab('gear'));
	$('.fj-search').addEventListener('input', drawGear);
	$('.fj-filter').addEventListener('change', event => { prefs.filter = event.target.value; prefs.save?.(); drawGear(); });
	keyControl = mountHotkeyControl({
		root: root(), record: $('.fj-key'), clear: $('.fj-key-clear'), theme: 'dark',
		get: () => hotkey, set: value => { hotkey = value; prefs.hotkey = value; prefs.save?.(); }
	});
};
// Ao voltar de uma troca de mapa, espera o personagem entrar.
win.onAppend = function () { hookInventory(); draw(); if (dirty) changed(2500); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (!$('.fj-help-back').hidden) $('.fj-help-back').hidden = true;
	else this.close();
	return false;
};
win.onRemove = function () {
	keyControl?.cancel?.();
	clearTimeout(timer); timer = null;
	$('.fj-help-back').hidden = true;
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
icon.onAppend = function () { hookInventory(); if (keepOpen && !win.__active) win.append(); };
export const forjaIcon = UIManager.addComponent(icon);
export default UIManager.addComponent(win);
