/**
 * Selo de Indestrutibilidade (mod selo-indestrutivel).
 * Lista as peças do inventário que podem quebrar, mostra o preço e pede ao
 * servidor para selar ou remover o selo. O servidor valida e cobra tudo; o
 * preço mostrado aqui é só a prévia da mesma fórmula.
 * Painel Admin (GM 99): os 8 preços, gravados no servidor e válidos na hora.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import DB from 'DB/DBManager.js';
import ItemInfo from 'UI/Components/ItemInfo/ItemInfo.js';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import html from './SeloWindow.html?raw';
import css from './SeloWindow.css?raw';

const CMD = 'seloui';
export const SEAL_FIRST = 59901, SEAL_LAST = 59906;
const KINDS = ['Arma', 'Armadura', 'Escudo', 'Elmo', 'Capa', 'Calçado'];
const PRICE_KEYS = ['weapon', 'armor', 'shield', 'helm', 'garment', 'shoes', 'refine', 'remove'];
const MAX = { refine: 20000000 };

const win = new GUIComponent('SeloWindow', css);
win.render = () => html;
const icon = new GUIComponent('SeloWindowIcon', ':host{--ui-mod:#8fb7d8;right:403px;top:17px;width:48px;height:48px}button{width:43px;height:43px;cursor:pointer;font:bold 24px Georgia,serif}');
icon.render = () => '<button class="ui-hudbtn" title="Selo de Indestrutibilidade"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M12 3 5 5.500V12c0 4.500 3 7.500 7 9 4-1.500 7-4.500 7-9V5.500z"/><path style="stroke:var(--ui-gold)" d="M12 8v8M8.500 11.500h7"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const position = Preferences.get('SeloWindow', { x: 240, y: 120 }, 1.0);
let ask = null, keepOpen = false, pending = false, warpTimer = null, adminSaving = false;
let prices = { weapon: 1000000, armor: 800000, shield: 600000, helm: 600000, garment: 500000, shoes: 500000, refine: 100000, remove: 200000 };
let isAdmin = false, loaded = false;
let selected = -1, search = '', filter = 'open', message = '', messageError = false, modalAction = null;

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
const fmt = n => Number(n || 0).toLocaleString('pt-BR');
function el(tag, className = '', content = '') { const node = document.createElement(tag); node.className = className; node.textContent = content; return node; }

export function isSeal(id) { id = Number(id) || 0; return id >= SEAL_FIRST && id <= SEAL_LAST; }
export function sealOf(item) {
	const s = item?.slot;
	if (!s) return -1;
	for (let k = 0; k < 4; k++) if (isSeal(s[`card${k + 1}`])) return k;
	return -1;
}
/** Tipo de peça que quebra: 0 arma … 5 calçado; -1 não quebra. Igual ao S_Kind do servidor. */
function kind(item) {
	if (+item.type === 5) return 0;
	if (+item.type !== 4) return -1;
	const loc = +item.location || 0;
	if (loc & 256) return 3;
	if (loc & 16) return 1;
	if (loc & 32) return 2;
	if (loc & 4) return 4;
	if (loc & 64) return 5;
	return -1;
}
function special(item) { return [0x00ff, 0x00fe, 0xff00].includes(+item.slot?.card1); }
function freePos(item) {
	const slots = +DB.getItemInfo(item.ITID)?.slotCount || 0;
	for (let k = 3; k >= slots; k--) if (!+item.slot?.[`card${k + 1}`]) return k;
	return -1;
}
function price(item) { return prices[PRICE_KEYS[kind(item)]] + (+item.RefiningLevel || 0) * prices.refine; }
function name(item) {
	try { return DB.getItemName(item) || `Item #${item.ITID}`; }
	catch { return `Item #${item.ITID}`; }
}
function inventory() { return (Inventory.list || []).filter(Boolean); }
function get(index) { return inventory().find(item => item.index === index) || null; }
/** Por que a peça não pode ser selada agora (null = pode). */
function blocker(item) {
	if (!item.IsIdentified) return 'Não identificado';
	if (special(item)) return 'Forjada/criada não aceita';
	if (item.PlaceETCTab) return 'Favorito (protegido)';
	if (item.HireExpireDate || item.ExpireDate || item.ExpireTime) return 'Item de aluguel';
	if (sealOf(item) < 0 && freePos(item) < 0) return 'Sem espaço de encantamento';
	return null;
}
function candidates() {
	const q = search.trim().toLocaleLowerCase('pt-BR');
	let items = inventory().filter(item => kind(item) >= 0);
	if (filter === 'open') items = items.filter(item => sealOf(item) < 0);
	else if (filter === 'sealed') items = items.filter(item => sealOf(item) >= 0);
	if (q) items = items.filter(item => name(item).toLocaleLowerCase('pt-BR').includes(q));
	return items.sort((a, b) => kind(a) - kind(b) || name(a).localeCompare(name(b), 'pt-BR'));
}

/** Rodapé e, se for resultado de ação, aviso no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela"). */
function setMessage(text, tone = false) {
	message = text; messageError = tone === true || tone === 'bad'; drawMessage();
	UiTheme.winResult(win, text, tone === true ? 'bad' : tone);
}
function drawMessage() {
	const box = $('.sw-message');
	if (!box) return;
	box.textContent = message;
	box.classList.toggle('error', messageError);
}

function drawList() {
	const box = $('.sw-list');
	box.replaceChildren();
	const items = candidates();
	$('.sw-count').textContent = `${items.length} peça(s)`;
	for (const item of items) {
		const sealed = sealOf(item) >= 0, block = blocker(item);
		const row = el('button', `sw-row${item.index === selected ? ' on' : ''}${sealed ? ' sealed' : ''}${block && !sealed ? ' blocked' : ''}`);
		row.type = 'button';
		row.append(ItemSlot.fill(el('span', 'sw-ico'), item, { count: 0, tooltip: false, info: false }));
		const text = el('span', 'sw-row-text');
		text.append(el('strong', '', name(item)));
		const meta = el('small', '', KINDS[kind(item)]);
		if (sealed) meta.append(el('em', 'sw-badge', '⛨ Indestrutível'));
		else if (block) meta.append(el('em', 'sw-badge warn', block));
		else meta.append(el('em', 'sw-price', `${fmt(price(item))} z`));
		text.append(meta);
		row.append(text);
		row.addEventListener('click', () => { selected = item.index; draw(); });
		row.addEventListener('contextmenu', event => {
			event.preventDefault(); event.stopImmediatePropagation();
			ItemInfo.append(); ItemInfo.setItem(item);
		});
		ItemTooltip.attach(row, () => get(item.index));
		box.append(row);
	}
	if (!items.length) box.append(el('div', 'sw-hint', filter === 'sealed'
		? 'Nenhuma peça selada no inventário.'
		: 'Nenhuma peça que quebra no inventário. Desequipe a peça para ela aparecer aqui.'));
}

function plan(item) {
	if (!item) return { help: 'Escolha uma peça na lista. Só aparecem peças que podem quebrar: arma, armadura, escudo, elmo (chapéu do topo), capa e calçado.' };
	const sealed = sealOf(item) >= 0, block = blocker(item), zeny = Session.zeny || 0;
	if (sealed) {
		const cost = prices.remove;
		return {
			title: 'Peça indestrutível', sealed: true, cost,
			detail: 'Esta peça já tem o Selo de Indestrutibilidade.',
			op: `unseal ${item.index} ${item.ITID} ${+item.RefiningLevel || 0}`, label: 'Remover selo',
			warning: 'Remover o selo libera o espaço de encantamento. O zeny pago pelo selo NÃO é devolvido.',
			block: zeny < cost ? 'Zeny insuficiente para remover.' : null,
		};
	}
	if (block) return { title: 'Não pode ser selada', help: {
		'Não identificado': 'Identifique a peça primeiro.',
		'Forjada/criada não aceita': 'Armas forjadas/criadas guardam o nome do ferreiro nos espaços de carta; não há onde gravar o selo.',
		'Favorito (protegido)': 'Tire a peça dos favoritos no inventário para selar.',
		'Item de aluguel': 'Itens de aluguel não podem ser selados.',
		'Sem espaço de encantamento': 'Todos os espaços além dos slots de carta já estão ocupados (peça de 4 slots ou já encantada).',
	}[block] || block };
	const ref = +item.RefiningLevel || 0, base = prices[PRICE_KEYS[kind(item)]], cost = price(item);
	return {
		title: 'Selar peça', cost,
		breakdown: [[`Base (${KINDS[kind(item)].toLocaleLowerCase('pt-BR')})`, base], [`Refino +${ref} × ${fmt(prices.refine)}`, ref * prices.refine]],
		detail: 'Enquanto equipada, a peça não quebra em combate (Quebrar Arma/Armadura, Ácido, monstros etc.). O selo fica gravado nela: vai junto para a Kafra, troca e Mercado.',
		op: `seal ${item.index} ${item.ITID} ${ref}`, label: 'Selar',
		warning: 'Não protege contra falha de refino.',
		block: zeny < cost ? 'Zeny insuficiente.' : null,
	};
}

function drawWork() {
	const item = get(selected);
	if (selected >= 0 && !item) selected = -1;
	const p = plan(item), box = $('.sw-work');
	box.replaceChildren();
	if (item) {
		const head = el('div', `sw-picked${p.sealed ? ' sealed' : ''}`);
		head.append(ItemSlot.fill(el('span', 'sw-ico'), item, { count: 0, tooltip: false, info: false }));
		const t = el('div', 'sw-picked-text');
		t.append(el('strong', '', name(item)), el('small', '', `${KINDS[kind(item)]}${item.RefiningLevel ? ` • refino +${item.RefiningLevel}` : ''}`));
		head.append(t);
		ItemTooltip.attach(head, () => get(item.index));
		box.append(head);
	}
	box.append(el('h4', '', p.title || 'Selo de Indestrutibilidade'));
	if (p.detail) box.append(el('p', '', p.detail));
	if (p.help) box.append(el('p', 'sw-hint', p.help));
	if (p.breakdown) {
		const table = el('div', 'sw-breakdown');
		for (const [label, value] of p.breakdown) {
			const line = el('div', 'sw-line');
			line.append(el('span', '', label), el('b', '', `${fmt(value)} z`));
			table.append(line);
		}
		box.append(table);
	}
	if (p.warning) box.append(el('p', 'sw-warn', p.warning));
	const zeny = Session.zeny || 0;
	const foot = el('div', 'sw-actions');
	const money = el('div', 'sw-money');
	if (p.cost !== undefined) {
		money.append(el('span', '', 'Custo '), el('b', '', `${fmt(p.cost)} z`));
		money.append(el('span', 'sw-after', `Seu zeny: ${fmt(zeny)} → `), el('b', zeny - p.cost < 0 ? 'bad' : '', fmt(zeny - p.cost)));
	} else money.append(el('span', 'sw-after', `Seu zeny: ${fmt(zeny)}`));
	foot.append(money);
	if (p.op) {
		const run = el('button', p.sealed ? 'sw-danger' : 'sw-go', pending ? 'Aguarde…' : p.label);
		run.type = 'button';
		run.disabled = pending || !loaded || !!p.block;
		if (p.block) run.title = p.block;
		run.addEventListener('click', () => confirm(item, p));
		foot.append(run);
	}
	box.append(foot);
	if (p.block) box.append(el('p', 'sw-warn', p.block));
}

function draw() {
	if (!win.__active) return;
	$('.sw-admin').hidden = !isAdmin;
	root().querySelectorAll('.sw-filter button').forEach(b => b.classList.toggle('on', b.dataset.filter === filter));
	drawList(); drawWork(); drawMessage();
}

function showModal(title, text, acceptLabel, action) {
	const modal = $('.sw-modal');
	modal.querySelector('h3').textContent = title;
	modal.querySelector('.sw-modal-text').textContent = text;
	modal.querySelector('.sw-accept').textContent = acceptLabel;
	modal.hidden = false; modalAction = action;
}
function hideModal() { $('.sw-modal').hidden = true; modalAction = null; }
function confirm(item, p) {
	showModal(p.label, `${name(item)}\n\n${p.detail}\n${p.warning || ''}\n\nCusto: ${fmt(p.cost)} zeny.`, p.label, () => execute(p.op));
}

async function refresh(quiet = false) {
	if (!ask) { if (!quiet) setMessage('Ponte com o servidor indisponível.', true); return; }
	try {
		const parts = String(await ask(CMD, 'status', 8000)).split('|');
		if (parts[0] !== 'ok') throw Error(parts[1] || 'Falha ao consultar o servidor.');
		const values = parts.slice(1, 9).map(Number);
		if (values.length === 8 && values.every(v => Number.isInteger(v) && v >= 0)) PRICE_KEYS.forEach((k, i) => { prices[k] = values[i]; });
		isAdmin = parts[9] === '1';
		loaded = true;
		if (!isAdmin) hideAdmin();
		draw();
	} catch (error) { if (!quiet && win.__active) setMessage(error.message, true); }
}
async function execute(command) {
	hideModal();
	if (!ask || pending) return;
	pending = true; draw();
	try {
		const parts = String(await ask(CMD, command, 12000)).split('|');
		if (parts[0] !== 'ok') throw Error(parts.slice(1).join('|') || 'Operação recusada.');
		selected = -1;
		setMessage(parts.slice(1).join('|'), 'ok');
	} catch (error) { setMessage(error.message, true); }
	finally { pending = false; draw(); }
}

function openAdmin() {
	if (!isAdmin) return;
	const panel = $('.sw-admin-back');
	for (const key of PRICE_KEYS) panel.querySelector(`[data-price="${key}"]`).value = String(prices[key]);
	panel.querySelector('.sw-admin-error').textContent = '';
	panel.hidden = false;
	panel.querySelector('[data-price="weapon"]').focus();
}
function hideAdmin() { const p = $('.sw-admin-back'); if (p) p.hidden = true; }
async function saveAdmin() {
	if (!isAdmin || adminSaving || !ask) return;
	const panel = $('.sw-admin-back'), errorBox = panel.querySelector('.sw-admin-error');
	const values = PRICE_KEYS.map(key => panel.querySelector(`[data-price="${key}"]`).value.trim());
	const bad = values.some((v, i) => v === '' || !Number.isInteger(+v) || +v < 0 || +v > (MAX[PRICE_KEYS[i]] || 400000000));
	if (bad) { errorBox.textContent = 'Use inteiros de 0 a 400.000.000 (acréscimo por refino: até 20.000.000).'; return; }
	adminSaving = true;
	const button = panel.querySelector('.sw-admin-save');
	button.disabled = true; errorBox.textContent = '';
	try {
		const parts = String(await ask(CMD, `config ${values.map(Number).join(' ')}`, 8000)).split('|');
		if (parts[0] !== 'ok') throw Error(parts.slice(1).join('|') || 'O servidor recusou a configuração.');
		hideAdmin();
		setMessage(parts.slice(1).join('|'), 'ok');
		await refresh(true);
	} catch (error) { errorBox.textContent = error.message; }
	finally { adminSaving = false; button.disabled = false; }
}

// Inventário mudou (selo aplicado recria a peça em outro índice, Zeny muda…)
let hookedUI = null, invTimer = null;
function hookInventory() {
	const ui = Inventory.getUI?.();
	if (!ui || hookedUI === ui) return;
	for (const key of ['addItem', 'removeItem', 'updateItem', 'setItems']) {
		const original = ui[key];
		if (typeof original !== 'function') continue;
		ui[key] = function (...args) {
			const result = original.apply(this, args);
			clearTimeout(invTimer);
			invTimer = setTimeout(() => { if (win.__active) draw(); }, 150);
			return result;
		};
	}
	hookedUI = ui;
}

win.setTransport = fn => { ask = fn; };
win.serverEvent = function (text) { if (String(text).trim() === 'open') this.open(); };
win.open = function () { keepOpen = true; if (!this.__active) this.append(); draw(); refresh(); };
win.close = function () { keepOpen = false; hideModal(); hideAdmin(); this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
/** Menu do item: 'open' (peça que quebra, sem selo), 'sealed' (já selada), null (não se aplica). */
win.sealState = item => (!item || kind(item) < 0 ? null : sealOf(item) >= 0 ? 'sealed' : 'open');
/** Abre a janela já com a peça (índice da mochila) escolhida. */
win.openFor = function (index) { selected = index; if (filter === 'sealed') filter = 'open'; this.open(); };
globalThis.__seloWindow = win;
win.init = function () {
	this._host.style.left = `${position.x}px`; this._host.style.top = `${position.y}px`;
	this.draggable('.sw-title');
	$('.sw-close').addEventListener('click', () => this.close());
	$('.sw-admin').addEventListener('click', openAdmin);
	$('.sw-admin-close').addEventListener('click', hideAdmin);
	$('.sw-admin-cancel').addEventListener('click', hideAdmin);
	$('.sw-admin-save').addEventListener('click', saveAdmin);
	$('.sw-admin-back').addEventListener('click', event => { if (event.target === event.currentTarget) hideAdmin(); });
	$('.sw-help').addEventListener('click', () => { $('.sw-help-back').hidden = false; });
	$('.sw-help-done').addEventListener('click', () => { $('.sw-help-back').hidden = true; });
	$('.sw-refresh').addEventListener('click', () => refresh());
	$('.sw-search').addEventListener('input', event => { search = event.target.value; draw(); });
	root().querySelectorAll('.sw-filter button').forEach(b => b.addEventListener('click', () => { filter = b.dataset.filter; draw(); }));
	$('.sw-cancel').addEventListener('click', hideModal);
	$('.sw-accept').addEventListener('click', () => { const action = modalAction; if (action) action(); });
};
win.onAppend = function () { hookInventory(); draw(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (!$('.sw-help-back').hidden) $('.sw-help-back').hidden = true;
	else if (!$('.sw-admin-back').hidden) hideAdmin();
	else if (modalAction) hideModal();
	else this.close();
	return false;
};
win.onRemove = function () {
	ItemTooltip.hide(); hideAdmin(); isAdmin = false;
	position.x = this._host.offsetLeft; position.y = this._host.offsetTop; position.save?.();
};
icon.init = function () {
	const button = this.getRoot().querySelector('button');
	button.addEventListener('mousedown', event => event.stopImmediatePropagation());
	button.addEventListener('click', () => win.toggle());
};
icon.onAppend = function () {
	if (keepOpen && !win.__active) win.append();
	clearTimeout(warpTimer);
	warpTimer = setTimeout(() => { if (keepOpen) refresh(true); }, 2500);
};
export const seloWindowIcon = UIManager.addComponent(icon);
export default UIManager.addComponent(win);
