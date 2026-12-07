/**
 * Central de Reciclagem do Midgard (DEC-09). O servidor decide o que recicla e quanto vale;
 * a janela só escolhe. Protocolo em third-party/midgard/files/src/map/midgard/recycling.hpp.
 * Só aqui: trava (ItemMarks) e raridade dos afixos (AffixRarity), que o servidor não conhece.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { affixesOf, nameOf, tierOf } from 'UI/Components/AffixRarity/AffixRarity.js';
import { isLocked, onChange as onMarksChange, signature } from 'UI/Components/ItemMarks/ItemMarks.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import Session from 'Engine/SessionStorage.js';
import { el } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { hotkeyTyping, isRecordingHotkey, matchesHotkey, mountHotkeyControl, normalizeHotkey } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import html from './ReciclagemWindow.html?raw';
import css from './ReciclagemWindow.css?raw';

const CMD = 'recui';
const INDEX = 2;          // índice do client = servidor + 2
const LINE = 120;         // caracteres de seleção por pedido (a linha do chat é curta)
const AUTO_MS = 8000;     // mesmo ritmo do Auto Sell e do Auto Store
const LEVELS = [[49, 'até o nível 49'], [99, 'até o nível 99'], [149, 'até o nível 149'], [199, 'até o nível 199'], [999, 'de qualquer nível']];
const WHY = {
	lock: 'Travado (Alt+clique na mochila destrava)', equip: 'Equipado', switch: 'Na troca rápida', fav: 'Favorito', rent: 'Alugado', bound: 'Vinculado',
	grade: 'Tem grade', costume: 'Visual', card: 'Tem carta, Selo ou encantamento', refine: 'Refino alto', enchant: 'Encantamento ou carta fora do álbum',
	origin: 'Veio de loja, Cash Shop, Mercado, NPC ou GM', unknown: 'Origem desconhecida', zero: 'Sem valor de reciclagem'
};

const win = new GUIComponent('ReciclagemWindow', css);
win.render = () => html;
win.mouseMode = GUIComponent.MouseMode.STOP;

const icon = new GUIComponent('ReciclagemIcon', ':host{right:147px;top:121px;width:48px;height:48px}button{width:43px;height:43px;padding:0;border:1px solid #7da282;border-radius:8px;background:linear-gradient(#3a5f45,#1e2a21);cursor:pointer;box-shadow:0 2px 6px #0008;display:flex;align-items:center;justify-content:center}button:hover{background:#4a7857}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button title="Central de Reciclagem"><svg viewBox="0 0 24 24" fill="none" stroke="#bfeec8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 7.5 12 2l3.5 5.5M18 11l3 6h-6.5M9.5 17H3l3-6"/><path stroke="#f5d38b" d="m12 10 2.5 3-2.5 3-2.5-3z"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('ReciclagemWindow', { x: 260, y: 100, hotkey: null, sort: 'bag', plain: false }, 1.0);
let hotkey = normalizeHotkey(prefs.hotkey);
let ask = null, keepOpen = false, keyControl = null, busy = false, epoch = 0;
let tab = 'gear', data = null;
let auto = null, autoGid = 0, autoBusy = false, autoDirty = true;   // ajustes da automática deste personagem
let loading = null, dirty = false, timer = null, hookedUI = null;
const picks = new Map();   // índice do client -> unidades

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
const fmt = n => Number(n || 0).toLocaleString('pt-BR');
const plural = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many}`;
function setMessage(text, tone = '') { const box = $('.rc-message'); box.textContent = text; box.className = `rc-message ${tone}`; }

async function request(line) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask(CMD, line, 12000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return text.slice(cut + 1);
}

const bag = index => { try { return Inventory.getItemByIndex(index) || null; } catch (_e) { return null; } };

/** Avisos que tiram o item do "Marcar sem aviso". */
function cautions(row, item) {
	const out = [];
	if (row.card) {
		if (row.tier === 3) out.push('carta de MVP');
		if (row.missing) out.push(`${row.missing === 1 ? 'falta 1 cópia' : `faltam ${row.missing} cópias`} no álbum`);
		return out;
	}
	const tiers = affixesOf(item).map(tierOf), top = Math.max(0, ...tiers);
	if (top >= 3) out.push(`afixo ${nameOf(top).toLowerCase()}`);
	else if (tiers.includes(0)) out.push('afixo sem raridade conhecida');
	if (row.nosell) out.push('não pode ser vendido em loja');
	return out;
}
/** Unidades que entram sem pedir atenção. */
function safeQty(row) {
	if (row.card) return row.tier === 3 ? 0 : Math.max(0, row.count - row.missing);
	return row.warn.length ? 0 : 1;
}

function shape(raw) {
	const rows = [], locked = raw.locked.map(([i, why]) => ({ index: i + INDEX, item: bag(i + INDEX), why }));
	for (const [i, gain, card, a, b] of raw.items) {
		const index = i + INDEX, item = bag(index);
		if (!item) continue;
		if (isLocked(item)) { locked.push({ index, item, why: 'lock' }); continue; }
		const row = { index, item, gain, card: !!card, pct: card ? 100 : a, tier: card ? a : 0, missing: card ? b : 0, nosell: !card && !!b, count: card ? item.count || 1 : 1 };
		row.sig = signature(item);
		row.warn = cautions(row, item);
		rows.push(row);
	}
	return { ...raw, rows, locked };
}

/** Lê a lista de novo. `quiet` (a mochila mudou): mantém a lista na tela, a mensagem e o que está marcado. */
function refresh(message = '', tone = '', quiet = false) {
	const mine = ++epoch;
	dirty = false;
	clearTimeout(timer); timer = null;
	if (!quiet) {
		picks.clear();
		data = null;
		setMessage(message || 'Lendo a mochila…', tone);
		draw();
	}
	const job = (async () => {
		try {
			const raw = JSON.parse(await request('list'));
			if (mine !== epoch) return;
			const old = new Map((data?.rows || []).map(r => [r.index, r.sig]));
			data = shape(raw);
			const now = new Map(data.rows.map(r => [r.index, r]));
			for (const [index, qty] of picks) {
				const row = now.get(index);
				if (!row || row.sig !== old.get(index)) picks.delete(index);
				else picks.set(index, Math.min(qty, row.count));
			}
			if (!quiet && !message) setMessage('');
		} catch (error) {
			if (mine !== epoch) return;
			if (quiet) dirty = true;
			else setMessage(error.message, 'error');
		}
		if (win.__active) draw();
	})();
	loading = job;
	job.then(() => { if (loading === job) loading = null; });
	return job;
}

// ---------------------------------------------------------------- a mochila mudou
const recyclable = item => [4, 5, 6, 12].includes(Number(item?.type));   // armadura, arma, carta, shadow
/** Reciclando, confirmando ou digitando a quantidade: espera terminar. */
const occupied = () => busy || !$('.rc-confirm').hidden || !!root().activeElement?.classList.contains('rc-qty');
/** Agrupa as mudanças. Janela fechada: só anota, sem pedir nem desenhar. */
function changed(wait = 500) {
	dirty = autoDirty = true;
	if (!win.__active || timer) return;
	timer = setTimeout(() => {
		timer = null;
		if (win.__active && dirty && !occupied()) refresh('', '', true);
	}, wait);
}
function resume() { if (dirty) changed(); }
function hookInventory() {
	const ui = Inventory.getUI?.();
	if (!ui || ui === hookedUI) return;
	for (const key of ['addItem', 'removeItem', 'updateItem', 'setItems', 'updatePlaceETCTab']) {
		const original = ui[key];
		if (typeof original !== 'function') continue;
		ui[key] = function (...args) {
			// Antes da chamada: o removeItem tira o item da lista.
			const hit = key === 'setItems' || recyclable(key === 'addItem' ? args[0] : bag(args[0]));
			const result = original.apply(this, args);
			if (hit) changed();
			return result;
		};
	}
	if (!hookedUI) onMarksChange(() => changed());
	hookedUI = ui;
}

// ---------------------------------------------------------------- automática (DEC-10)
/** Marca no servidor e recicla. Ele confere unique_id e estado de cada item contra a lista do token. */
async function send(token, parts, rows, dust, card) {
	for (let i = 0; i < parts.length;) {
		let line = parts[i++];
		while (i < parts.length && line.length + parts[i].length < LINE) line += `,${parts[i++]}`;
		await request(`sel ${token} ${line}`);
	}
	return JSON.parse(await request(`go ${token} ${rows} ${dust} ${card}`));
}
async function autoRequest(line) {
	const gid = Session.GID;
	const raw = JSON.parse(await request(`auto ${line}`));
	if (gid !== Session.GID) return;
	if (autoGid !== gid) autoDirty = true;
	auto = raw; autoGid = gid;
	if (win.__active && tab === 'auto') draw();
}
/** Só pergunta ao servidor se algum equipamento ou carta mudou desde a última vez. */
async function autoTick() {
	if (!ask || !icon.__active || !Session.Entity || autoBusy || busy || (win.__active && !$('.rc-confirm').hidden)) return;
	autoBusy = true;
	try {
		if (!auto || autoGid !== Session.GID) await autoRequest('get');
		if (!auto?.on || !autoDirty) return;
		autoDirty = false;
		const raw = JSON.parse(await request('auto list')), parts = [];
		let dust = 0, card = 0;
		for (const [i, id, gain, isCard, qty] of raw.items) {
			const item = bag(i + INDEX);
			// O client precisa ver o mesmo item, e sem trava.
			if (!item || item.ITID !== id || isLocked(item) || (!isCard && (affixesOf(item).length || item.RefiningLevel))) continue;
			parts.push(qty > 1 ? `${i}:${qty}` : String(i));
			if (isCard) card += gain * qty; else dust += gain * qty;
		}
		if (!parts.length) return;
		const done = await send(raw.token, parts, parts.length, dust, card);
		ChatBox.addText(`Reciclagem automática: ${plural(done.n, 'item', 'itens')}, ${gains(done)}.`, ChatBox.TYPE.BLUE, ChatBox.FILTER.PUBLIC_LOG);
		if (win.__active && tab === 'auto') await autoRequest('get');
	} catch (error) {
		autoDirty = true;   // armazém aberto, troca de mapa, mochila mudou: tenta de novo na próxima volta
		// Módulo desligado no servidor: para de perguntar. Outra falha (troca de mapa) tenta de novo.
		if (error.message.startsWith('A Reciclagem está desligada')) { auto = { on: 0, level: 99, cards: 0, keep: [], like: [], log: [] }; autoGid = Session.GID; }
	} finally { autoBusy = false; }
}
setInterval(autoTick, AUTO_MS);

async function autoSave(line) {
	try { await autoRequest(line); setMessage('Ajuste salvo.', 'good'); } catch (error) { setMessage(error.message, 'error'); draw(); }
}
function autoItem(id, label, keep) {
	const line = el('div', 'rc-row'), item = { ITID: id, IsIdentified: 1 }, button = el('button', '', label);
	button.addEventListener('click', () => autoSave(`keep ${id} ${keep}`));
	line.append(ItemSlot.create(item), el('div', 'rc-name', itemName(item)), button);
	return line;
}
function check(text, on, change) {
	const label = el('label'), box = el('input');
	box.type = 'checkbox'; box.checked = !!on;
	box.addEventListener('change', () => change(box.checked));
	label.append(box, text);
	return label;
}
function drawAuto() {
	if (!auto) return el('div', 'rc-empty', 'Lendo os ajustes…');
	const box = el('div', 'rc-auto'), save = next => { const a = { ...auto, ...next }; return autoSave(`set ${a.on ? 1 : 0} ${a.level} ${a.cards ? 1 : 0}`); };
	const level = el('label', '', 'Reciclar equipamentos '), select = el('select');
	select.append(...LEVELS.map(([n, text]) => { const o = el('option', '', text); o.value = n; return o; }));
	select.value = String(auto.level);
	select.addEventListener('change', () => save({ level: Number(select.value) }));
	level.append(select);
	box.append(
		el('p', `rc-state${auto.on ? ' on' : ''}`, auto.on ? 'Ligada neste personagem' : 'Desligada neste personagem'),
		check('Reciclar sozinha, a cada 8 segundos', auto.on, on => save({ on })), level,
		check('Incluir cartas normais que sobram do álbum (fica 1 na mochila)', auto.cards, cards => save({ cards })),
		el('p', '', 'Só vale para o que cair de agora em diante, sem afixo e sem refino. Mudar um ajuste recomeça a contagem.'));
	const known = new Set(auto.keep), recent = [...new Set(auto.log.flatMap(l => l[3] || []))].filter(id => !known.has(id));
	if (auto.log.length) {
		box.append(el('h4', '', 'Últimas reciclagens'));
		for (const [at, dust, card, ids, qty] of auto.log) {
			const names = new Map();
			(ids || []).forEach((id, i) => names.set(id, (names.get(id) || 0) + Number(qty[i] || 1)));
			box.append(el('p', '', `${new Date(at * 1000).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}: ${[...names].map(([id, n]) => `${n > 1 ? `${n}x ` : ''}${itemName({ ITID: id, IsIdentified: 1 })}`).join(', ')} (${gains({ dust, card })})`));
		}
	}
	if (auto.keep.length) box.append(el('h4', '', 'Nunca reciclar sozinha'), ...auto.keep.map(id => autoItem(id, 'Permitir', 0)));
	const like = [...new Set([...recent, ...auto.like])];
	if (like.length) box.append(el('h4', '', 'Exemplos do que entraria'), el('p', '', 'Reciclados há pouco ou iguais aos da sua mochila. Os que já estão na mochila não serão tocados.'), ...like.map(id => autoItem(id, 'Nunca reciclar', 1)));
	return box;
}

function sum() {
	const out = { rows: 0, units: 0, dust: 0, card: 0, warn: [] };
	for (const row of data?.rows || []) {
		const qty = picks.get(row.index) || 0;
		if (!qty) continue;
		out.rows++; out.units += qty; out[row.card ? 'card' : 'dust'] += qty * row.gain;
		if (qty > safeQty(row)) out.warn.push(row);
	}
	return out;
}
function gains(s) { return [s.dust && `+${fmt(s.dust)} Essence Dust`, s.card && `+${fmt(s.card)} Card Essence`].filter(Boolean).join(' e '); }

function drawTotal() {
	const s = sum(), over = data && s.units > data.max;
	$('.rc-total').textContent = !s.units ? 'Nada marcado' : over ? `${fmt(s.units)} itens: o limite por vez é ${fmt(data.max)}` : `${plural(s.units, 'item', 'itens')}: ${gains(s)}`;
	$('.rc-go').disabled = busy || !s.units || over;
}
const affixes = row => affixesOf(row.item).length;
const byName = (a, b) => itemName(a.item).localeCompare(itemName(b.item), 'pt-BR') || a.index - b.index;
const SORTS = {
	bag: (a, b) => a.index - b.index,
	name: byName,
	high: (a, b) => (b.gain || 0) - (a.gain || 0) || byName(a, b),
	low: (a, b) => (a.gain || 0) - (b.gain || 0) || byName(a, b),
	affix: (a, b) => affixes(a) - affixes(b) || byName(a, b)
};
/** Busca e "Só sem afixos" (carta não tem afixo, então sempre passa). */
function passes(row) {
	const text = $('.rc-search').value.trim().toLowerCase();
	return (!prefs.plain || !affixes(row)) && (!text || itemName(row.item).toLowerCase().includes(text));
}
function visible() {
	const list = !data ? [] : tab === 'locked' ? data.locked.filter(r => r.item) : data.rows.filter(r => r.card === (tab === 'card'));
	return list.filter(passes).sort(SORTS[prefs.sort] || SORTS.bag);
}
function drawRow(row) {
	const lock = tab === 'locked', line = el(lock ? 'div' : 'label', 'rc-row'), name = el('div', 'rc-name', itemName(row.item));
	if (lock) {
		name.append(el('small', '', WHY[row.why] || row.why));
		line.append(ItemSlot.create(row.item), name);
		return line;
	}
	const box = el('input'), gain = el('span', 'rc-gain');
	box.type = 'checkbox';
	if (row.pct < 100) name.append(el('small', '', `Origem desconhecida: vale ${row.pct}%`));
	if (row.warn.length) name.append(el('small', 'warn', `Atenção: ${row.warn.join(', ')}`));
	line.append(box, ItemSlot.create(row.item), name);
	let qty = null;
	if (row.count > 1) {
		qty = el('input', 'rc-qty');
		Object.assign(qty, { type: 'number', min: 0, max: row.count, title: `Quantas reciclar (você tem ${row.count})` });
		qty.addEventListener('click', event => event.preventDefault());
		qty.addEventListener('keydown', event => event.stopPropagation());
		qty.addEventListener('input', () => set(Math.floor(Number(qty.value) || 0), false));
		qty.addEventListener('blur', () => { set(picks.get(row.index) || 0); setTimeout(resume); });
		line.append(qty);
	}
	const set = (n, write = true) => {
		n = Math.max(0, Math.min(row.count, n));
		if (n) picks.set(row.index, n); else picks.delete(row.index);
		box.checked = n > 0;
		line.classList.toggle('picked', n > 0);
		if (qty && write) qty.value = n;
		gain.textContent = `+${fmt(row.gain * (n || 1))}`;
		drawTotal();
	};
	box.addEventListener('change', () => set(box.checked ? safeQty(row) || 1 : 0));
	line.append(gain);
	set(picks.get(row.index) || 0);
	return line;
}
function draw() {
	if (!win.__active) return;
	const autoTab = tab === 'auto';
	$('.rc-filters').style.visibility = $('.rc-search').style.visibility = autoTab ? 'hidden' : '';
	root().querySelectorAll('.rc-tabs [data-tab]').forEach(b => {
		b.classList.toggle('on', b.dataset.tab === tab);
		if (b.dataset.tab === 'auto') return;
		const n = !data ? '' : ` (${b.dataset.tab === 'locked' ? data.locked.filter(r => r.item).length : data.rows.filter(r => r.card === (b.dataset.tab === 'card')).length})`;
		b.textContent = { gear: 'Equipamentos', card: 'Cartas', locked: 'Protegidos' }[b.dataset.tab] + n;
	});
	if (data) { $('.rc-dust').textContent = fmt(data.dust); $('.rc-card').textContent = fmt(data.card); }
	$('.rc-sort').value = SORTS[prefs.sort] ? prefs.sort : 'bag';
	$('.rc-plain').checked = !!prefs.plain;
	$('.rc-plain-box').hidden = tab === 'card';
	if (autoTab) {
		const top = $('.rc-body').scrollTop;
		$('.rc-body').replaceChildren(drawAuto());
		$('.rc-body').scrollTop = top;
		$('.rc-safe').disabled = true;
		drawTotal();
		return;
	}
	const rows = visible(), top = $('.rc-body').scrollTop;
	$('.rc-body').replaceChildren(...(rows.length ? rows.map(drawRow)
		: [el('div', 'rc-empty', !data ? 'Sem dados da mochila.' : $('.rc-search').value || (prefs.plain && tab !== 'card') ? 'Nenhum item com esta busca ou filtro.' : tab === 'locked' ? 'Nenhum item protegido.' : 'Nada para reciclar aqui. Veja a aba Protegidos.')]));
	$('.rc-body').scrollTop = top;
	$('.rc-safe').disabled = tab === 'locked' || !rows.length;
	drawTotal();
}
/** Marca o que está visível e não pede atenção, até o limite do lote. */
function pickSafe() {
	let room = data.max - sum().units, left = 0;
	for (const row of visible()) {
		const want = safeQty(row) - (picks.get(row.index) || 0);
		if (want <= 0) continue;
		const n = Math.min(want, room);
		left += want - n;
		if (n > 0) { picks.set(row.index, (picks.get(row.index) || 0) + n); room -= n; }
	}
	setMessage(left ? `Limite de ${fmt(data.max)} por vez: ${plural(left, 'ficou', 'ficaram')} de fora.` : '');
	draw();
}
async function confirm() {
	while (loading) await loading;   // a lista nova troca o token do lote
	if (!win.__active || !data || busy || $('.rc-go').disabled) return;
	// A trava pode ter mudado com a janela aberta.
	for (const row of data.rows) if (picks.has(row.index) && (!bag(row.index) || isLocked(bag(row.index)))) picks.delete(row.index);
	const s = sum();
	draw();
	if (!s.units) { setMessage('Os itens marcados foram travados ou saíram da mochila.', 'error'); return; }
	$('.rc-confirm-text').textContent = `${plural(s.units, 'item', 'itens')} por ${gains(s)}.`;
	const hidden = data.rows.filter(r => picks.has(r.index) && !passes(r)).length, note = $('.rc-hidden-note');
	note.hidden = !hidden;
	note.textContent = `Inclui ${plural(hidden, 'item marcado que a busca ou o filtro está escondendo', 'itens marcados que a busca ou o filtro está escondendo')}.`;
	$('.rc-warn').replaceChildren(...s.warn.map(r => el('div', '', `${itemName(r.item)}: ${r.warn.join(', ')}`)));
	$('.rc-confirm').hidden = false;
	$('.rc-cancel').focus();
}
async function recycle() {
	if (busy || !data) return;
	busy = true;
	$('.rc-confirm').hidden = true;
	const s = sum(), { token } = data;
	const parts = data.rows.filter(r => picks.has(r.index)).map(r => `${r.index - INDEX}${picks.get(r.index) > 1 ? `:${picks.get(r.index)}` : ''}`);
	setMessage('Reciclando…');
	drawTotal();
	let message = '', tone = 'good';
	try {
		const done = await send(token, parts, s.rows, s.dust, s.card);
		message = `${plural(done.n, 'item reciclado', 'itens reciclados')}: ${gains(done)}.`;
	} catch (error) { message = error.message; tone = 'error'; }
	busy = false;
	if (win.__active) refresh(message, tone);
}

win.setTransport = fn => { ask = fn; };
win.open = function () { keepOpen = true; if (!this.__active) this.append(); if (!busy) refresh(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.init = function () {
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.rc-title');
	$('.rc-close').addEventListener('click', () => this.close());
	$('.rc-help').addEventListener('click', () => { $('.rc-help-back').hidden = false; });
	$('.rc-help-done').addEventListener('click', () => { $('.rc-help-back').hidden = true; });
	$('.rc-refresh').addEventListener('click', () => { if (!busy) refresh(); });
	$('.rc-search').addEventListener('input', draw);
	$('.rc-sort').addEventListener('change', event => { prefs.sort = event.target.value; prefs.save?.(); $('.rc-body').scrollTop = 0; draw(); });
	$('.rc-plain').addEventListener('change', event => { prefs.plain = event.target.checked; prefs.save?.(); $('.rc-body').scrollTop = 0; draw(); });
	$('.rc-safe').addEventListener('click', () => { if (data && !busy) pickSafe(); });
	$('.rc-clear').addEventListener('click', () => { if (!busy) { picks.clear(); draw(); } });
	$('.rc-go').addEventListener('click', () => { if (data && !busy) confirm(); });
	$('.rc-cancel').addEventListener('click', () => { $('.rc-confirm').hidden = true; resume(); });
	$('.rc-yes').addEventListener('click', recycle);
	root().querySelectorAll('.rc-tabs [data-tab]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; $('.rc-body').scrollTop = 0; draw(); if (tab === 'auto') autoRequest('get').catch(error => setMessage(error.message, 'error')); }));
	keyControl = mountHotkeyControl({
		root: root(), record: $('.rc-key'), clear: $('.rc-key-clear'), theme: 'dark',
		get: () => hotkey, set: value => { hotkey = value; prefs.hotkey = value; prefs.save?.(); }
	});
};
// Ao voltar de uma troca de mapa, espera o personagem entrar.
win.onAppend = function () { hookInventory(); draw(); if (dirty) changed(2500); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const over = [...root().querySelectorAll('.rc-over')].find(o => !o.hidden);
	if (over) { over.hidden = true; resume(); }
	else this.close();
	return false;
};
win.onRemove = function () {
	keyControl?.cancel?.();
	clearTimeout(timer); timer = null;
	root().querySelectorAll('.rc-over').forEach(o => { o.hidden = true; });
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.();
};
// Só vale dentro do mapa: o ícone está montado.
document.addEventListener('keydown', event => {
	if (!icon.__active || event.repeat || isRecordingHotkey() || hotkeyTyping(event) || !matchesHotkey(hotkey, event)) return;
	event.preventDefault(); event.stopPropagation();
	win.toggle();
}, true);
icon.init = function () {
	const button = this.getRoot().querySelector('button');
	button.addEventListener('mousedown', event => event.stopImmediatePropagation());
	button.addEventListener('click', () => win.toggle());
};
// Trocar de mapa desmonta as janelas. A seleção continua: o lote do servidor não depende do mapa.
icon.onAppend = function () { hookInventory(); autoDirty = true; if (keepOpen && !win.__active) win.append(); };
export const reciclagemIcon = UIManager.addComponent(icon);
export default UIManager.addComponent(win);
