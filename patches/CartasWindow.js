/**
 * Oficina de Cartas do Midgard (DEC-12): inserir, remover e transferir cartas.
 * O servidor confere tudo de novo por unique_id e cartas atuais; protocolo em
 * third-party/midgard/files/src/map/midgard/cards.hpp. Só aqui: as travas (ItemMarks).
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import Equipment from 'UI/Components/Equipment/Equipment.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { followLock, isLocked, onChange as onMarksChange } from 'UI/Components/ItemMarks/ItemMarks.js';
import { el } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import html from './CartasWindow.html?raw';
import css from './CartasWindow.css?raw';

const CMD = 'cardui';
const INDEX = 2;          // índice do client = servidor + 2
const TIERS = ['', 'Normal', 'Miniboss', 'MVP'];
const SHIELD = 0x20, ACC = 0x88;

const win = new GUIComponent('CartasWindow', css);
win.render = () => html;

const icon = new GUIComponent('CartasIcon', ':host{--ui-mod:#9a86bd;right:99px;top:121px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button class="ui-hudbtn" title="Oficina de Cartas"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 7l8-3 5 13-8 3z"/><path d="M14 4h6v13h-2"/><path style="stroke:var(--ui-gold)" d="m10.500 9 2 2-1 3-2-2z"/></svg></button>'.replace('10.500', '10.5');
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('CartasWindow', { x: 280, y: 90, hotkey: null, filter: 'all' }, 1.0);
let ask = null, keepOpen = false, keyControl = null, busy = false, epoch = 0, dirty = false, timer = null, hookedUI = null;
let data = null, picked = '', slot = -1, moving = false, pending = null;   // picked = uid do equipamento; slot = vaga aberta

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
const fmt = n => Number(n || 0).toLocaleString('pt-BR');
const card = id => ({ ITID: id, IsIdentified: 1, type: 6 });
/** Rodapé e, se for resultado de ação (tom), aviso no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela"). */
function setMessage(text, tone = '') { const box = $('.ct-message'); box.textContent = text; box.className = `ct-message ${tone}`; UiTheme.winResult(win, text, tone); }

async function request(line) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask(CMD, line, 12000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return text.slice(cut + 1);
}
const quiet = fn => { try { return fn() || null; } catch (_e) { return null; } };
const bag = index => quiet(() => Inventory.getItemByIndex(index));
/** O item vestido vem da janela de Equipamento (getWorn: scripts/mochila/cartas.py). */
function worn(index) {
	const item = quiet(() => Equipment.getUI().getWorn(index));
	return item?.index === index ? item : null;
}

function shape(raw) {
	const gear = raw.gear.map(([i, uid, id, slots, equip, weapon, loc, cards, tiers, refine]) => {
		const index = i + INDEX, real = equip ? worn(index) : bag(index);
		const item = real?.ITID === id ? real : { ITID: id, IsIdentified: 1, RefiningLevel: refine, slot: { card1: cards[0], card2: cards[1], card3: cards[2], card4: cards[3] } };
		return { uid, id, index, slots, equip, weapon, loc, cards, tiers, item, real: real?.ITID === id ? real : null, locked: !!(real?.ITID === id && followLock(real)) };
	}).sort((a, b) => !!b.equip - !!a.equip || itemName(a.item).localeCompare(itemName(b.item), 'pt-BR'));
	const cards = raw.cards.map(([i, id, count, loc, tier, missing, combo = '']) => ({ id, count, loc, tier, missing, combo, locked: !!bag(i + INDEX) && isLocked(bag(i + INDEX)) }));
	return { ...raw, gear, cards, auto: new Set(raw.auto) };
}
/** Mesmas regras de encaixe do servidor, só para montar a lista. */
function fits(gear, loc) {
	if (!(gear.loc & loc) || (gear.weapon && loc === SHIELD)) return false;
	return !(!gear.weapon && (loc & ACC) && (loc & ACC) !== ACC && (gear.loc & ACC) !== (loc & ACC));
}
const free = gear => gear.cards.slice(0, gear.slots).findIndex(c => !c);
const key = gear => `${gear.uid} ${gear.id} ${gear.cards.join('.')}`;
const cost = tier => data.cost[tier - 1];
const current = () => data?.gear.find(g => g.uid === picked) || null;

async function refresh(message = '', tone = '') {
	const mine = ++epoch;
	dirty = false;
	clearTimeout(timer); timer = null;
	if (!data) setMessage('Lendo os itens…');
	try {
		const raw = JSON.parse(await request('list'));
		if (mine !== epoch) return;
		data = shape(raw);
		if (!current()) { picked = ''; slot = -1; moving = false; }
		else if (slot >= current().slots || (moving && !current().tiers[slot])) { slot = -1; moving = false; }
		if (message) setMessage(message, tone); else if ($('.ct-message').textContent === 'Lendo os itens…') setMessage('');
	} catch (error) {
		if (mine !== epoch) return;
		setMessage(error.message, 'error');
	}
	if (win.__active) draw();
}

// Mochila mudou: só com a janela aberta, agrupado, e nunca por cima de uma pergunta.
const asking = () => !$('.ct-confirm').hidden;
function changed(wait = 500) {
	dirty = true;
	if (!win.__active || timer) return;
	timer = setTimeout(() => { timer = null; if (win.__active && dirty && !busy && !asking()) refresh(); }, wait);
}
function hookInventory() {
	const ui = Inventory.getUI?.();
	if (!ui || ui === hookedUI) return;
	for (const name of ['addItem', 'removeItem', 'updateItem', 'setItems']) {
		const original = ui[name];
		if (typeof original !== 'function') continue;
		ui[name] = function (...args) {
			const item = name === 'addItem' ? args[0] : name === 'setItems' ? null : bag(args[0]);
			const hit = name === 'setItems' || [4, 5, 6].includes(Number(item?.type));
			const result = original.apply(this, args);
			if (hit) changed();
			return result;
		};
	}
	if (!hookedUI) onMarksChange(() => changed());
	hookedUI = ui;
}

// ---------------------------------------------------------------- operações
function confirm(items, title, text, line, done, warn = '') {
	pending = { items, line, done };
	$('.ct-confirm-title').textContent = title;
	$('.ct-confirm-text').textContent = text;
	$('.ct-warn').textContent = warn;
	$('.ct-confirm').hidden = false;
	$('.ct-cancel').focus();
}
async function run() {
	if (busy || !pending) return;
	const { line, done, items } = pending;
	const locks = items.filter(g => g.real).map(g => [followLock(g.real), g]);
	pending = null; busy = true;
	$('.ct-confirm').hidden = true;
	setMessage('Aplicando…');
	let message = done, tone = 'good';
	try {
		await request(line);
		slot = -1; moving = false;
		await new Promise(done => setTimeout(done, 80));   // o item volta para a mochila ou para o corpo
		for (const [follow, g] of locks) { const now = g.equip ? worn(g.index) || bag(g.index) : bag(g.index); if (follow && now) follow(now); }
	} catch (error) { message = error.message; tone = 'error'; }
	busy = false;
	if (win.__active) refresh(message, tone);
}
const autoWarn = ids => ids.some(id => data.auto.has(id)) ? 'Atenção: esta carta tem regra no Auto Sell, Auto Store ou na reciclagem automática. De volta à mochila, ela pode sair de lá sozinha.' : '';
function askInsert(gear, c) {
	confirm([gear], 'Inserir esta carta?', `${itemName(card(c.id))} em ${itemName(gear.item)}. É grátis; tirar depois custa ${fmt(cost(c.tier))} de Card Essence.`,
		`ins ${key(gear)} ${slot} ${c.id}`, 'Carta inserida.', c.missing && c.count <= c.missing ? `O álbum ainda pede ${fmt(c.missing)} desta carta.` : '');
}
function askRemove(gear, slots) {
	const ids = slots.map(k => gear.cards[k]), price = slots.reduce((n, k) => n + cost(gear.tiers[k]), 0);
	confirm([gear], slots.length > 1 ? 'Remover todas as cartas?' : 'Remover esta carta?', `${ids.map(id => itemName(card(id))).join(', ')}, de ${itemName(gear.item)}. Custa ${fmt(price)} de Card Essence.`,
		`rem ${key(gear)} ${slots.reduce((m, k) => m | 1 << k, 0)} ${price}`, `${slots.length > 1 ? 'Cartas removidas' : 'Carta removida'}: −${fmt(price)} Card Essence.`, autoWarn(ids));
}
function askMove(gear, target) {
	const price = cost(gear.tiers[slot]);
	confirm([gear, target], 'Transferir esta carta?', `${itemName(card(gear.cards[slot]))}, de ${itemName(gear.item)} para ${itemName(target.item)}. Custa ${fmt(price)} de Card Essence.`,
		`mov ${key(gear)} ${slot} ${price} ${key(target)} ${free(target)}`, `Carta transferida: −${fmt(price)} Card Essence.`);
}

// ---------------------------------------------------------------- desenho
/** Deposita no Álbum as cópias que faltam desta carta. */
async function toAlbum(c) {
	if (busy || !ask) return;
	busy = true;
	try {
		const text = String(await ask('albui', `dep ${c.id} ${Math.min(c.count, c.missing)}`, 12000)), cut = text.indexOf('|');
		if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'O álbum recusou.');
		busy = false;
		await refresh(JSON.parse(text.slice(cut + 1)).text, 'good');
	} catch (error) { busy = false; setMessage(error.message, 'error'); }
}
function button(text, click, disabled = false, title = '') {
	const b = el('button', '', text);
	b.disabled = disabled; b.title = title;
	b.addEventListener('click', click);
	return b;
}
function drawGear() {
	const text = $('.ct-search').value.trim().toLowerCase();
	const rows = (data?.gear || []).filter(g => (prefs.filter !== 'card' || g.tiers.some(Boolean)) && (prefs.filter !== 'free' || free(g) >= 0)
		&& (!text || [itemName(g.item), ...g.cards.map((c, k) => g.tiers[k] ? itemName(card(c)) : '')].some(n => n.toLowerCase().includes(text))));
	const top = $('.ct-gear').scrollTop;
	$('.ct-gear').replaceChildren(...(rows.length ? rows.map(g => {
		const row = el('button', `ct-row${g.uid === picked ? ' on' : ''}`), name = el('div', 'ct-name', itemName(g.item)), used = g.tiers.filter(Boolean).length;
		name.append(el('small', '', `${g.equip ? 'Vestido · ' : ''}${used} de ${g.slots} ${g.slots === 1 ? 'vaga' : 'vagas'}${g.locked ? ' · travado' : ''}`));
		row.append(ItemSlot.create(g.item), name);
		row.addEventListener('click', () => { picked = g.uid; slot = -1; moving = false; draw(); });
		return row;
	}) : [el('div', 'ct-empty', data ? 'Nenhum equipamento com vaga de carta neste filtro.' : 'Sem dados.')]));
	$('.ct-gear').scrollTop = top;
}
function drawCards(gear) {
	const list = data.cards.filter(c => fits(gear, c.loc)).sort((a, b) => itemName(card(a.id)).localeCompare(itemName(card(b.id)), 'pt-BR'));
	return [el('h4', '', 'Cartas que cabem'), ...(list.length ? list.map(c => {
		const row = el('div', 'ct-row'), name = el('div', 'ct-name', itemName(card(c.id)));
		name.append(el('small', '', `${TIERS[c.tier]} · ${fmt(c.count)} na mochila${c.missing ? ` · faltam ${fmt(c.missing)} no álbum` : ''}${c.combo ? ` · falta para o combo ${c.combo}` : ''}`));
		row.append(ItemSlot.create(card(c.id)), name);
		// Depositar direto no Álbum de Cartas (DEC-29), só o que falta para completar.
		if (c.missing && !c.locked) row.append(button(`Álbum +${fmt(Math.min(c.count, c.missing))}`, () => toAlbum(c), busy, 'Depositar no Álbum de Cartas as cópias que faltam (cobra a taxa do álbum)'));
		row.append(button(c.locked ? 'Travada' : 'Inserir', () => askInsert(gear, c), c.locked || busy));
		return row;
	}) : [el('div', 'ct-empty', 'Nenhuma carta da mochila cabe neste equipamento.')])];
}
function drawTargets(gear) {
	const list = data.gear.filter(g => g !== gear && free(g) >= 0 && fits(g, data.locs[gear.cards[slot]]));
	return [el('h4', '', 'Transferir para'), ...(list.length ? list.map(g => {
		const row = el('div', 'ct-row'), name = el('div', 'ct-name', itemName(g.item));
		name.append(el('small', '', g.equip ? 'Vestido' : 'Na mochila'));
		row.append(ItemSlot.create(g.item), name, button('Transferir', () => askMove(gear, g), busy));
		return row;
	}) : [el('div', 'ct-empty', 'Nenhum outro equipamento aceita esta carta com vaga livre.')])];
}
function drawDetail() {
	const gear = current(), box = $('.ct-right');
	if (!gear) { box.replaceChildren(el('div', 'ct-empty', 'Escolha um equipamento à esquerda.')); return; }
	const head = el('h3');
	head.append(ItemSlot.create(gear.item), el('span', '', itemName(gear.item)));
	const out = [head];
	for (let k = 0; k < gear.slots; k++) {
		const id = gear.cards[k], tier = gear.tiers[k], line = el('div', `ct-row ct-slot${slot === k ? ' on' : ''}`);
		if (!id) {
			const name = el('div', 'ct-name', 'Vaga livre');
			line.append(el('span', 'ct-blank'), name, button('Escolher carta', () => { slot = slot === k ? -1 : k; moving = false; draw(); }, busy));
		} else {
			const name = el('div', 'ct-name', itemName(card(id)));
			name.append(el('small', '', tier ? `${TIERS[tier]} · ${fmt(cost(tier))} de Card Essence` : 'Encantamento ou Selo: não pode sair'));
			line.append(ItemSlot.create(card(id)), name);
			if (tier) {
				const poor = data.card < cost(tier), why = poor ? 'Card Essence insuficiente' : '';
				line.append(button('Transferir', () => { moving = !(moving && slot === k); slot = moving ? k : -1; draw(); }, busy || poor, why),
					button('Remover', () => askRemove(gear, [k]), busy || poor, why));
			}
		}
		out.push(line);
	}
	const all = gear.tiers.map((t, k) => t ? k : -1).filter(k => k >= 0);
	if (all.length > 1) {
		const price = all.reduce((n, k) => n + cost(gear.tiers[k]), 0);
		out.push(button(`Remover todas (${fmt(price)})`, () => askRemove(gear, all), busy || data.card < price, data.card < price ? 'Card Essence insuficiente' : ''));
	}
	if (slot >= 0) out.push(...(moving ? drawTargets(gear) : gear.cards[slot] ? [] : drawCards(gear)));
	const top = box.scrollTop;
	box.replaceChildren(...out);
	box.scrollTop = top;
}
function draw() {
	if (!win.__active) return;
	$('.ct-filter').value = prefs.filter;
	if (data) {
		$('.ct-essence').textContent = fmt(data.card);
		$('.ct-prices').textContent = `Remover: normal ${fmt(data.cost[0])}, miniboss ${fmt(data.cost[1])}, MVP ${fmt(data.cost[2])}`;
	}
	drawGear();
	drawDetail();
}

win.setTransport = fn => { ask = fn; };
win.open = function () { keepOpen = true; if (!this.__active) this.append(); if (!busy) refresh(); };
/** Menu do item (ItemMenu): abre já com o equipamento escolhido. */
win.openFor = async function (item) {
	keepOpen = true;
	if (!this.__active) this.append();
	if (busy) return;
	prefs.filter = 'all';
	$('.ct-search').value = '';
	await refresh();
	const gear = data?.gear.find(g => g.index === item.index && g.id === item.ITID);
	if (gear) { picked = gear.uid; slot = -1; moving = false; draw(); root().querySelector('.ct-row.on')?.scrollIntoView({ block: 'nearest' }); }
	else if (data) setMessage(`${itemName(item)} não tem vaga de carta ou não pode ser alterado aqui.`, 'error');
};
globalThis.__cartasWindow = win;
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.init = function () {
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.ct-title');
	$('.ct-close').addEventListener('click', () => this.close());
	$('.ct-help').addEventListener('click', () => { $('.ct-help-back').hidden = false; });
	$('.ct-help-done').addEventListener('click', () => { $('.ct-help-back').hidden = true; });
	$('.ct-refresh').addEventListener('click', () => { if (!busy) refresh(); });
	$('.ct-recycle').addEventListener('click', () => UIManager.getComponent('ReciclagemWindow').openTab('card'));
	$('.ct-search').addEventListener('input', drawGear);
	$('.ct-filter').addEventListener('change', event => { prefs.filter = event.target.value; prefs.save?.(); drawGear(); });
	$('.ct-cancel').addEventListener('click', () => { pending = null; $('.ct-confirm').hidden = true; if (dirty) changed(); });
	$('.ct-yes').addEventListener('click', run);
	keyControl = mountHotkeyControl({
		root: root(), record: $('.ct-key'), clear: $('.ct-key-clear'), theme: 'dark',
		get: hotkey.key, set: hotkey.set
	});
};
// Ao voltar de uma troca de mapa, espera o personagem entrar.
win.onAppend = function () { hookInventory(); draw(); if (dirty) changed(2500); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const over = [...root().querySelectorAll('.ct-over')].find(o => !o.hidden);
	if (over) { over.hidden = true; pending = null; if (dirty) changed(); }
	else this.close();
	return false;
};
win.onRemove = function () {
	keyControl?.cancel?.();
	clearTimeout(timer); timer = null; pending = null;
	root().querySelectorAll('.ct-over').forEach(o => { o.hidden = true; });
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.();
};
// Só vale dentro do mapa: o ícone está montado.
icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
icon.onAppend = function () { hookInventory(); if (keepOpen && !win.__active) win.append(); };
export const cartasIcon = UIManager.addComponent(icon);
// Atalho pelo hub (épico 40): abre/fecha no mapa; a HUD lê a tecla do hub (icon.hotkey). prefs.hotkey segue como cópia.
const hotkey = Hotkeys.register({
	id: 'cartas.open', label: 'Abrir a Oficina de Cartas', module: 'Oficina de Cartas', group: 'midgard', icon: cartasIcon,
	legacy: { prefs: prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});
/** Troca de personagem do grupo (#801): os itens são da mochila do personagem; lê os do novo na hora. */
win.onTrocaPersonagem = function () {
	clearTimeout(timer); timer = null;
	data = null; picked = ''; slot = -1; moving = false; pending = null;
	if (!this.__active) { dirty = true; return; }
	$('.ct-confirm').hidden = true;
	hookInventory();
	draw();
	refresh();
};

export default UIManager.addComponent(win);
