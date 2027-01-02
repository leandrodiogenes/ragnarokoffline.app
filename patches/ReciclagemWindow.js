/**
 * Central de Reciclagem do Midgard (DEC-09). O servidor decide o que recicla e quanto vale;
 * a janela só escolhe. Protocolo em third-party/midgard/files/src/map/midgard/recycling.hpp.
 * Só aqui: trava (ItemMarks) e raridade dos afixos (AffixRarity), que o servidor não conhece.
 */
import GUIComponent from 'UI/GUIComponent.js';
import { makeHudIcon } from 'UI/Components/AutoSellWindow/HudIcon.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { affixesOf, nameOf, tierOf } from 'UI/Components/AffixRarity/AffixRarity.js';
import { isLocked, onChange as onMarksChange, ready as marksReady, signature } from 'UI/Components/ItemMarks/ItemMarks.js';
import ItemGrid from 'UI/Components/ItemGrid/ItemGrid.js';
import ItemGuard, { RECYCLE } from 'UI/Components/ItemGuard/ItemGuard.js';
import { CATEGORIES, categoryOf } from 'UI/Components/ItemCategory/ItemCategory.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import Session from 'Engine/SessionStorage.js';
import { el } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { searchItems } from 'Plugins/Ragnarok/PluginWindows.mjs';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import DragLote from 'UI/Components/UiTheme/DragLote.js';
import * as RegraLote from 'UI/Components/AutoSellWindow/RegraLote.js';
import html from './ReciclagemWindow.html?raw';
import css from './ReciclagemWindow.css?raw';

const CMD = 'recui';
const INDEX = 2;          // índice do client = servidor + 2
const LINE = 120;         // caracteres de seleção por pedido (a linha do chat é curta)
const AUTO_MS = 8000;     // mesmo ritmo do Auto Sell e do Auto Store
const WHY = {
	lock: 'Travado (Alt+clique na mochila destrava)', equip: 'Equipado', switch: 'Na troca rápida', fav: 'Favorito', rent: 'Alugado', bound: 'Vinculado',
	grade: 'Tem grade', costume: 'Visual', card: 'Tem carta, Selo ou encantamento', refine: 'Refino alto', enchant: 'Encantamento ou carta fora do álbum',
	origin: 'Veio de loja, Cash Shop, NPC, GM ou de uma caixa vendida', unknown: 'Origem desconhecida', zero: 'Sem valor de reciclagem'
};

const win = new GUIComponent('ReciclagemWindow', css);
win.render = () => html;
win.mouseMode = GUIComponent.MouseMode.STOP;

// A bolinha diz se a reciclagem automática deste personagem está ligada (o Menu Esc e a HUD mostram).
const icon = makeHudIcon({
	name: 'ReciclagemIcon', right: 147, top: 121, title: 'Central de Reciclagem', host: '--ui-mod:#7da282;',
	svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 7.5 12 2l3.5 5.5M18 11l3 6h-6.5M9.5 17H3l3-6"/><path style="stroke:var(--ui-gold)" d="m12 10 2.5 3-2.5 3-2.5-3z"/></svg>',
	onClick: () => win.toggle(),
	// Trocar de mapa desmonta as janelas. A seleção continua: o lote do servidor não depende do mapa.
	onAppend() { luz(); hookInventory(); autoDirty = true; if (keepOpen && !win.__active) win.append(); },
});
/** null = ainda não sabe: o personagem trocou e o servidor não respondeu. */
const luz = () => icon.update(auto && autoGid === Session.GID ? !!auto.on : null);

const prefs = Preferences.get('ReciclagemWindow', { x: 260, y: 100, hotkey: null, sort: 'bag', plain: false, look: false, view: 'list', cat: '' }, 1.0);
const GUARD_TEXT = { kafra: 'marcado (saiu da Kafra ou à mão)', card: 'tem carta equipada', affix: 'afixo protegido', perfect: 'afixo perfeito', pct: 'afixo perto do máximo', combo: 'afixos favoritos juntos' };
let ask = null, keepOpen = false, keyControl = null, busy = false, epoch = 0;
let tab = 'gear', data = null;
let batchArmed = null, touched = new Set();   // touched: índices do client com item já alterado na Oficina, Selo...
let rules = new Map(), editing = null;   // regras da automática por id; { id, item } no editor
let auto = null, autoGid = 0, autoBusy = false, autoDirty = true;   // ajustes da automática deste personagem
let loading = null, dirty = false, timer = null, hookedUI = null;
const picks = new Map();   // índice do client -> unidades

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
const fmt = n => Number(n || 0).toLocaleString('pt-BR');
const plural = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many}`;
/** Rodapé e, se for resultado de ação (tom), aviso no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela"). */
function setMessage(text, tone = '') { const box = $('.rc-message'); box.textContent = text; box.className = `rc-message ${tone}`; UiTheme.winResult(win, text, tone); }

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
		if (row.combo) out.push(`falta para o combo ${row.combo}`);
		return out;
	}
	const tiers = affixesOf(item).map(tierOf), top = Math.max(0, ...tiers);
	if (top >= 3) out.push(`afixo ${nameOf(top).toLowerCase()}`);
	else if (tiers.includes(0)) out.push('afixo sem raridade conhecida');
	if (row.nosell) out.push('não pode ser vendido em loja');
	// Proteções (#284, #285, #288): a automática não mexe; aqui só pedem confirmação um por um.
	out.push(...row.guards);
	return out;
}
/** Motivos de proteção da cópia: os do client (refino, afixo, Kafra) e o que o servidor disse, se o client ainda não sabe. */
function guardsOf(item, server) {
	const list = ItemGuard.reasons(item, RECYCLE);
	const code = String(server || '').split(':')[0];
	if (code && !list.some(r => r.code === code)) list.unshift({ code, text: GUARD_TEXT[code] || 'protegido' });
	return list.map(r => r.text);
}
/** Unidades que entram sem pedir atenção. */
function safeQty(row) {
	if (row.card) return row.tier === 3 ? 0 : Math.max(0, row.count - row.missing);
	return row.warn.length ? 0 : 1;
}

function shape(raw) {
	const rows = [], locked = raw.locked.map(([i, why]) => ({ index: i + INDEX, item: bag(i + INDEX), why }));
	for (const [i, gain, card, a, b, extra = ''] of raw.items) {
		const index = i + INDEX, item = bag(index);
		if (!item) continue;
		if (isLocked(item)) { locked.push({ index, item, why: 'lock' }); continue; }
		const row = { index, item, gain, card: !!card, pct: card ? 100 : a, tier: card ? a : 0, missing: card ? b : 0, combo: card ? extra : '', nosell: !card && !!b, count: card ? item.count || 1 : 1 };
		row.guard = card ? '' : extra;
		row.guards = card ? [] : guardsOf(item, extra);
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
const asking = () => ['.rc-confirm', '.rc-editor', '.rc-drop', '.rc-lote'].some(s => !$(s).hidden);
const occupied = () => busy || asking() || !!root().activeElement?.classList.contains('rc-qty');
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
	luz();
	rules = new Map(raw.rules.map(([id, trigger, keep, active, affix, scope, blocked]) => [id, { id, trigger, keep, active, affix, scope, blocked }]));
	if (win.__active) draw();
}
/** Só para o personagem que você controla: os outros do grupo, sem client, o servidor recicla (#1762, recycling.hpp).
 *  Só pergunta ao servidor se algum equipamento ou carta mudou desde a última vez. */
async function autoTick() {
	if (!ask || !icon.__active || !Session.Entity || autoBusy || busy || (win.__active && asking())) return;
	if (!marksReady()) return;   // #475: sem as travas do servidor, reciclaria item travado (igual ao Auto Sell, #279)
	autoBusy = true;
	try {
		if (!auto || autoGid !== Session.GID) await autoRequest('get');
		if (!auto?.on || !autoDirty) return;
		autoDirty = false;
		const raw = JSON.parse(await request('auto list')), parts = [], groups = new Map();
		touched = new Set((raw.touched || []).map(i => i + INDEX));
		if (win.__active && tab === 'auto' && touched.size) draw();
		for (const [i, id, gain, isCard, qty] of raw.items) {
			const item = bag(i + INDEX);
			// O client precisa ver o mesmo item, sem trava e só com afixos que a regra aceita.
			if (!item || item.ITID !== id || isLocked(item) || (!isCard && (item.RefiningLevel || !rules.has(id) || !affixOk(rules.get(id), item)))) continue;
			if (!groups.has(id)) groups.set(id, []);
			groups.get(id).push({ i, gain, isCard, qty });
		}
		let dust = 0, card = 0, room = data?.max || 200;
		for (const [id, list] of groups) {
			const rule = rules.get(id), have = list.reduce((n, c) => n + c.qty, 0);
			if (!rule?.active || have <= rule.trigger) continue;
			let left = have - rule.keep;
			for (const c of list.reverse()) {   // como o Auto Sell: as últimas da mochila primeiro
				const n = Math.min(c.qty, left, room);
				if (n <= 0) break;
				left -= n; room -= n;
				parts.push(n > 1 ? `${c.i}:${n}` : String(c.i));
				if (c.isCard) card += c.gain * n; else dust += c.gain * n;
			}
		}
		if (room <= 0) autoDirty = true;
		if (!parts.length) return;
		const done = await send(raw.token, parts, parts.length, dust, card);
		ChatBox.addText(`Reciclagem automática: ${plural(done.n, 'item', 'itens')}, ${gains(done)}.`, ChatBox.TYPE.BLUE, ChatBox.FILTER.PUBLIC_LOG);
		if (win.__active && tab === 'auto') await autoRequest('get');
	} catch (error) {
		autoDirty = true;   // armazém aberto, troca de mapa, mochila mudou: tenta de novo na próxima volta
		// Módulo desligado no servidor: para de perguntar. Outra falha (troca de mapa) tenta de novo.
		if (error.message.startsWith('A Reciclagem está desligada')) { auto = { on: 0, rules: [], log: [] }; rules = new Map(); autoGid = Session.GID; luz(); }
	} finally { autoBusy = false; }
}
setInterval(autoTick, AUTO_MS);

async function autoSave(line, message = 'Ajuste salvo.') {
	try {
		await autoRequest(line);
		autoDirty = true;
		setMessage(message, 'good');
		return true;
	} catch (error) { setMessage(error.message, 'error'); draw(); return false; }
}
/** Afixos que a regra aceita, por nível (0 a 3): texto e maior raridade. Afixo sem raridade conhecida só entra no 3. */
const AFFIX = [['', 0], [' · afixos até incomum', 2], [' · afixos até raro', 3], [' · todos os afixos', 4]];
const affixOk = (rule, item) => affixesOf(item).map(tierOf).every(t => rule.affix === 3 || (t > 0 && t <= AFFIX[rule.affix][1]));
const ruleText = r => `${r.blocked ? 'Parada: já tem regra no Auto Sell ou Auto Store' : `Mais que ${fmt(r.trigger)}, manter ${fmt(r.keep)}`} · ${r.scope === 2 ? 'Personagem' : 'Conta'}${AFFIX[r.affix][0]}${r.active ? '' : ' · desligada'}`;
const plainItem = id => ({ ITID: id, IsIdentified: 1 });
/** Editor para vários itens (#1789): gatilho, manter, afixos e onde vale são os mesmos para todos. */
function openEditorLote(ids, itens) {
	const cartas = ids.every(id => Number(globalThis.__itemMeta?.type?.(id)) === 6), mine = editing = { ids, itens, conflito: '' };
	drawEditorLote();
	$('.rc-ed-trigger').value = $('.rc-ed-keep').value = 0;
	$('.rc-ed-scope').value = '2';
	$('.rc-ed-affix').value = '0';
	$('.rc-ed-affix-box').hidden = cartas;
	$('.rc-ed-active').checked = true;
	RegraLote.conflitos(ids, 'recicla').then(c => {
		const n = c.store + c.sell;
		if (editing !== mine || !n) return;
		mine.conflito = `${plural(n, 'regra', 'regras')} de Auto Sell ou Auto Store para estes itens: enquanto existirem, a reciclagem não mexe neles.`;
		drawEditorLote();
	});
	$('.rc-editor').hidden = false;
	$('.rc-ed-trigger').focus({ preventScroll: true });
}
/** Grade, conta e nota do editor em lote. A nota tem altura fixa: o conflito chega depois. */
function drawEditorLote() {
	const { ids, itens, conflito } = editing, ja = ids.filter(id => rules.has(id)).length;
	$('.rc-ed-name').textContent = `Regra para ${plural(ids.length, 'tipo de item', 'tipos de item')}`;
	$('.rc-editor').classList.add('lote');
	$('.rc-ed-grade').hidden = false;
	RegraLote.grade($('.rc-ed-grade'), itens, {
		nota: id => (rules.has(id) ? `Já tem regra: ${ruleText(rules.get(id))}` : ''),
		tira: id => { editing.ids = ids.filter(x => x !== id); editing.itens = itens.filter(i => Number(i.ITID) !== id); drawEditorLote(); },
	});
	$('.rc-ed-note').textContent = [ja ? `${fmt(ja)} já ${ja === 1 ? 'tem regra: ela será substituída' : 'têm regra: elas serão substituídas'}.` : 'Nenhum deles tem regra ainda.',
		'Conta só as cópias sem refino, carta, trava ou favorito.', auto?.on ? 'Começa a valer em até 8 segundos, inclusive para o que já está na mochila.' : 'A reciclagem automática está desligada.', conflito].filter(Boolean).join(' ');
}
function openEditor(id, isCard = false) {
	const rule = rules.get(id) || { trigger: 0, keep: 0, scope: 2, affix: 0, active: 1 };
	editing = { id };
	$('.rc-editor').classList.remove('lote');
	$('.rc-ed-grade').hidden = true;
	$('.rc-ed-name').textContent = itemName(plainItem(id));
	$('.rc-ed-trigger').value = rule.trigger;
	$('.rc-ed-keep').value = rule.keep;
	$('.rc-ed-scope').value = String(rule.scope);
	$('.rc-ed-affix').value = String(rule.affix);
	$('.rc-ed-affix-box').hidden = isCard;
	$('.rc-ed-active').checked = !!rule.active;
	$('.rc-ed-note').textContent = rule.blocked ? 'Este item já tem regra no Auto Sell ou Auto Store. Enquanto ela existir, a reciclagem não mexe nele.'
		: `${isCard ? 'Cópias que faltam no álbum são guardadas e não entram na conta.' : 'Conta só as cópias sem refino, carta, trava ou favorito.'}${auto?.on ? ' Começa a valer em até 8 segundos, inclusive para o que já está na mochila.' : ' A reciclagem automática está desligada; ligue na aba Automático.'}`;
	$('.rc-editor').hidden = false;
	$('.rc-ed-trigger').focus({ preventScroll: true });
}
async function saveEditor() {
	const trigger = Number($('.rc-ed-trigger').value || 0), keep = Number($('.rc-ed-keep').value || 0), { id } = editing;
	$('.rc-editor').hidden = true;
	if (![trigger, keep].every(n => Number.isInteger(n) && n >= 0 && n <= 100000)) { setMessage('Use quantidades inteiras de 0 a 100000.', 'error'); return; }
	if (editing.ids) {
		const { ids } = editing;
		try {
			const r = await rulesMany(ids, trigger, keep, $('.rc-ed-active').checked ? 1 : 0, $('.rc-ed-affix').value, $('.rc-ed-scope').value);
			const parada = ids.filter(x => rules.get(x)?.blocked).length;
			setMessage(`${plural(r.ok, 'regra salva', 'regras salvas')}${r.nao ? `; ${fmt(r.nao)} recusada(s): ${r.por}` : '.'}${parada ? ` ${fmt(parada)} parada(s): já têm regra no Auto Sell ou Auto Store.` : ''}`, r.nao ? 'error' : 'good');
		} catch (error) { setMessage(error.message, 'error'); }
		return;
	}
	await autoSave(`set ${id} ${trigger} ${keep} ${$('.rc-ed-active').checked ? 1 : 0} ${$('.rc-ed-affix').value} ${$('.rc-ed-scope').value}`, `Regra salva: ${itemName(plainItem(id))}.`);
}
/** A mesma regra para vários itens, num pedido só (#1789); depois relê as regras. */
async function rulesMany(ids, trigger, keep, active, affix, scope) {
	const corpo = `${trigger} ${keep} ${active} ${affix} ${scope}`;
	const r = await RegraLote.gravar(CMD, ids, lista => request(`auto setm ${corpo} ${lista}`), id => request(`auto set ${id} ${corpo}`));
	await autoRequest('get');
	autoDirty = true;
	return r;
}
/** Regra 0/0 (reciclar todas as cópias, sem afixo) para cada item marcado que ainda não tem. */
async function batchRules() {
	const ids = [...new Set(data.rows.filter(r => picks.has(r.index)).map(r => r.item.ITID))].filter(id => !rules.has(id));
	if (!ids.length) { setMessage('Os itens marcados já têm regra.', 'error'); return; }
	busy = true;
	let done = 0, failed = '';
	try { const r = await rulesMany(ids, 0, 0, 1, 0, 2); done = r.ok; failed = r.por; } catch (error) { failed = error.message; }
	busy = false;
	autoDirty = true;
	if (!failed) picks.clear();
	setMessage(failed || `${plural(done, 'regra criada', 'regras criadas')}${auto.on ? '' : '. A automática está desligada'}.`, failed ? 'error' : 'good');
	draw();
}
function ruleButton(id, isCard) {
	const button = el('button', '', rules.has(id) ? 'Editar regra' : 'Regra');
	button.addEventListener('click', event => { event.preventDefault(); openEditor(id, isCard); });
	return button;
}
/** O que a regra encontra na mochila agora e por que o resto fica de fora. */
function ruleStock(rule) {
	if (!data) return '';
	let ready = 0, total = 0;
	const out = new Map(), skip = (why, n) => out.set(why, (out.get(why) || 0) + n);
	for (const l of data.locked) if (l.item?.ITID === rule.id) { total += l.item.count || 1; skip((WHY[l.why] || l.why).toLowerCase(), l.item.count || 1); }
	for (const row of data.rows) {
		if (row.item.ITID !== rule.id) continue;
		total += row.count;
		const tiers = row.card ? [] : affixesOf(row.item).map(tierOf);
		if (row.card) {
			const hold = Math.min(row.count, row.missing);
			if (hold) skip('para o álbum', hold);
			ready += row.count - hold;
		} else if (touched.has(row.index)) skip('já alterado na Oficina', 1);
		else if (row.item.RefiningLevel) skip('refinado', 1);
		else if (row.guard) skip(row.guard === 'kafra' ? 'protegido: marcado' : row.guard.startsWith('perfect') ? 'protegido: afixo perfeito' : row.guard.startsWith('combo') ? 'protegido: combinação de afixos' : 'protegido: afixo', 1);
		else if (row.item.IsDamaged) skip('quebrado', 1);
		else if (!affixOk(rule, row.item)) skip(!rule.affix ? 'com afixo' : `com afixo ${tiers.includes(4) ? 'épico' : tiers.includes(3) ? 'raro' : 'desconhecido'}`, 1);
		else ready++;
	}
	if (!total) return 'Nenhuma cópia na mochila';
	return `Na mochila: ${fmt(total)}, ${plural(ready, 'conta para a regra', 'contam para a regra')}${out.size ? `. Fora: ${[...out].map(([why, n]) => `${fmt(n)} ${why}`).join('; ')}` : ''}`;
}
// ---------------------------------------------------------------- desenho (#166: Lista ou Cards, categoria)
const cards = () => prefs.view === 'cards';
const catOk = item => !prefs.cat || categoryOf(item) === prefs.cat;
const isCardId = id => categoryOf(plainItem(id)) === 'card';
function ruleToggle(id, rule) {
	const on = el('input');
	on.type = 'checkbox'; on.checked = !!rule.active; on.title = 'Regra ligada';
	on.addEventListener('click', event => event.stopPropagation());
	on.addEventListener('change', () => { on.disabled = true; autoSave(`set ${id} ${rule.trigger} ${rule.keep} ${on.checked ? 1 : 0} ${rule.affix} ${rule.scope}`, `${itemName(plainItem(id))}: regra ${on.checked ? 'ligada' : 'desligada'}.`); });
	return on;
}
function ruleMenu(id) {
	const rule = rules.get(id);
	return [{ title: itemName(plainItem(id)) },
		{ label: rule ? 'Editar regra' : 'Criar regra', action: () => openEditor(id, isCardId(id)) },
		rule && { label: rule.active ? 'Desligar regra' : 'Ligar regra', action: () => autoSave(`set ${id} ${rule.trigger} ${rule.keep} ${rule.active ? 0 : 1} ${rule.affix} ${rule.scope}`) },
		rule && { label: 'Remover regra', danger: true, action: () => autoSave(`del ${id}`, 'Regra removida.') }];
}
function autoItem(id) {
	const rule = rules.get(id);
	if (cards()) {
		const card = el('div', `rc-tile${rule && !rule.active ? ' paused' : ''}`);
		card.title = 'Clique para editar a regra';
		card.append(ItemSlot.create(plainItem(id), { note: () => rule ? `${ruleText(rule)}. ${ruleStock(rule)}` : 'Sem regra', menu: () => ruleMenu(id) }),
			el('small', rule ? (rule.blocked ? 'warn' : 'rule') : '', !rule ? 'Sem regra' : rule.blocked ? 'Parada' : `>${fmt(rule.trigger)} · ${fmt(rule.keep)}`));
		if (rule) card.append(ruleToggle(id, rule));
		card.addEventListener('click', () => openEditor(id, isCardId(id)));
		return card;
	}
	const line = el('div', 'rc-row'), name = el('div', 'rc-name', itemName(plainItem(id)));
	if (rule) {
		name.append(el('small', rule.blocked ? 'warn' : rule.active ? 'rule' : '', ruleText(rule)), el('small', '', ruleStock(rule)));
		line.classList.toggle('paused', !rule.active);
		line.append(ruleToggle(id, rule));
	}
	line.append(ItemSlot.create(plainItem(id), { menu: () => ruleMenu(id) }), name, ruleButton(id, isCardId(id)));
	if (rule) {
		const remove = el('button', '', 'Remover');
		remove.addEventListener('click', () => autoSave(`del ${id}`, 'Regra removida.'));
		line.append(remove);
	}
	return line;
}
const holder = () => el('div', cards() ? 'rc-grid-cards' : 'rc-grid-list');
function drawAuto() {
	if (!auto) return [el('div', 'rc-empty', 'Lendo as regras…')];
	const text = $('.rc-search').value.trim(), low = text.toLowerCase();
	const named = id => !text || itemName(plainItem(id)).toLowerCase().includes(low) || String(id) === text.replace('#', '');
	const mine = [...rules.keys()].filter(id => named(id) && catOk(plainItem(id)))
		.sort((a, b) => itemName(plainItem(a)).localeCompare(itemName(plainItem(b)), 'pt-BR'));
	const out = [el('h4', 'rc-h', `Minhas regras (${[...rules.values()].filter(r => r.active).length} de ${rules.size} ligadas)`)];
	const grid = holder();
	if (mine.length) ItemGrid.render('rc', grid, mine.map(id => ({ key: id, item: plainItem(id), id })), { cell: e => autoItem(e.id), empty: 'Nenhuma regra passa nos filtros avançados.' });
	else grid.append(el('p', 'rc-note', rules.size ? 'Nenhuma regra com esse nome ou categoria.' : 'Nenhuma ainda. Use o botão Regra nas abas Equipamentos e Cartas, ou busque um item acima.'));
	out.push(grid);
	if (text) {
		const found = searchItems(text.replace(/^#/, ''), 30).map(x => x.id).filter(id => !rules.has(id) && catOk(plainItem(id)));
		const more = holder();
		more.append(...(found.length ? found.map(autoItem) : [el('p', 'rc-note', 'Nada encontrado.')]));
		out.push(el('h4', 'rc-h', 'Catálogo'), more);
	}
	return out;
}
function drawLog() {
	const box = $('.rc-log-list');
	if (!auto?.log?.length) { box.replaceChildren(el('p', '', 'A reciclagem automática ainda não reciclou nada neste personagem nem no grupo.')); return; }
	box.replaceChildren(...auto.log.map(([at, dust, card, ids, qty, who]) => {
		const names = new Map();
		(ids || []).forEach((id, i) => names.set(id, (names.get(id) || 0) + Number(qty[i] || 1)));
		const line = el('div', 'rc-log-row');
		line.append(el('b', '', new Date(at * 1000).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })),
			el('span', '', `${who ? `${who}: ` : ''}${[...names].map(([id, n]) => `${n > 1 ? `${n}x ` : ''}${itemName(plainItem(id))}`).join(', ')}`),
			el('em', '', gains({ dust, card })));
		return line;
	}));
}
async function openLog() {
	$('.rc-logbox').hidden = false;
	drawLog();
	try { await autoRequest('get'); } catch (error) { setMessage(error.message, 'error'); }
	if (!$('.rc-logbox').hidden) drawLog();
}

function sum(chosen = picks) {
	const out = { rows: 0, units: 0, dust: 0, card: 0, warn: [] };
	for (const row of data?.rows || []) {
		const qty = chosen.get(row.index) || 0;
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
	$('.rc-batch').disabled = busy || !s.units;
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
/** Busca, categoria e "Só sem afixos" (carta não tem afixo, então sempre passa). */
function passes(row) {
	const text = $('.rc-search').value.trim().toLowerCase();
	return (!prefs.plain || tab === 'locked' || !affixes(row)) && (!prefs.look || tab !== 'gear' || globalThis.__armario?.state(row.item) === 'tem') && catOk(row.item) && (!text || itemName(row.item).toLowerCase().includes(text));
}
/** Também os filtros avançados do ItemGrid (Uso, afixos). */
const shown = row => passes(row) && ItemGrid.passes(row.item, 'rc');
function tabRows() {
	return !data ? [] : tab === 'locked' ? data.locked.filter(r => r.item) : data.rows.filter(r => r.card === (tab === 'card'));
}
function visible() {
	return tabRows().filter(passes).sort(SORTS[prefs.sort] || SORTS.bag);
}
/** Seletor de categoria: só as que esta aba tem (e a escolhida, mesmo vazia). */
function fillCats() {
	const select = $('.rc-cat'), count = new Map();
	const items = tab === 'auto' ? [...rules.keys()].map(plainItem) : tabRows().map(r => r.item);
	for (const item of items) { const c = categoryOf(item); count.set(c, (count.get(c) || 0) + 1); }
	const opts = [['', `Todas (${items.length})`], ...CATEGORIES.filter(c => count.has(c.id) || c.id === prefs.cat).map(c => [c.id, `${c.label} (${count.get(c.id) || 0})`])];
	const key = opts.map(o => o.join(':')).join('|');
	if (select.dataset.k !== key) {
		select.dataset.k = key;
		select.replaceChildren(...opts.map(([v, label]) => { const o = el('option', '', label); o.value = v; return o; }));
	}
	select.value = prefs.cat || '';
}
/** Marcar ou desmarcar uma linha ou card. */
function pick(row, n) {
	n = Math.max(0, Math.min(row.count, n));
	if (n) picks.set(row.index, n); else picks.delete(row.index);
	return n;
}
function cardNote(row) {
	const out = [row.card ? `+${fmt(row.gain)} Card Essence por unidade` : `+${fmt(row.gain)} Essence Dust`];
	if (row.pct < 100) out.push(`Origem desconhecida: vale ${row.pct}%`);
	const other = row.warn.filter(w => !row.guards.includes(w));
	if (other.length) out.push(`Atenção: ${other.join(', ')}`);
	if (row.guards.length) out.push(`Protegido da automática: ${row.guards.join(', ')}`);
	if (rules.has(row.item.ITID)) out.push(`Regra: ${ruleText(rules.get(row.item.ITID))}`);
	if (row.count > 1) out.push(`Você tem ${fmt(row.count)}. Clique marca ${fmt(safeQty(row) || 1)}; na Lista dá para escolher a quantidade.`);
	return out.join(' · ');
}
function rowMenu(row) {
	const on = picks.has(row.index);
	return [{ title: itemName(row.item) },
		{ label: on ? 'Desmarcar' : 'Marcar para reciclar', action: () => { pick(row, on ? 0 : safeQty(row) || 1); draw(); } },
		{ label: rules.has(row.item.ITID) ? 'Editar regra' : 'Criar regra', action: () => openEditor(row.item.ITID, row.card) }];
}
function drawCard(row) {
	const card = el('div', 'rc-tile'), gain = el('small', 'rc-gain'), check = el('i', 'rc-check');
	const paint = () => {
		const n = picks.get(row.index) || 0;
		card.classList.toggle('picked', n > 0);
		gain.textContent = `+${fmt(row.gain * (n || 1))}`;
		check.textContent = n > 1 ? String(n) : n ? '✓' : '';
	};
	card.classList.toggle('warn', row.warn.length > 0);
	card.title = row.warn.length ? `Atenção: ${row.warn.join(', ')}` : '';
	card.append(ItemSlot.create(row.item, { note: () => cardNote(row), menu: () => rowMenu(row) }), gain, check);
	card.addEventListener('click', () => { pick(row, picks.has(row.index) ? 0 : safeQty(row) || 1); paint(); drawTotal(); });
	paint();
	return card;
}
function drawLocked(row) {
	if (cards()) {
		const card = el('div', 'rc-tile locked');
		card.append(ItemSlot.create(row.item, { note: () => WHY[row.why] || row.why }), el('small', '', (WHY[row.why] || row.why).split(' (')[0]));
		return card;
	}
	const line = el('div', 'rc-row'), name = el('div', 'rc-name', itemName(row.item));
	name.append(el('small', '', WHY[row.why] || row.why));
	line.append(ItemSlot.create(row.item), name);
	return line;
}
function drawRow(row) {
	const line = el('label', 'rc-row'), name = el('div', 'rc-name', itemName(row.item));
	const box = el('input'), gain = el('span', 'rc-gain');
	box.type = 'checkbox';
	if (row.pct < 100) name.append(el('small', '', `Origem desconhecida: vale ${row.pct}%`));
	const other = row.warn.filter(w => !row.guards.includes(w));
	if (other.length) name.append(el('small', 'warn', `Atenção: ${other.join(', ')}`));
	if (row.guards.length) name.append(el('small', 'guard', `Protegido da automática: ${row.guards.join(', ')}`));
	line.append(box, ItemSlot.create(row.item, { menu: () => rowMenu(row) }), name);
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
		n = pick(row, n);
		box.checked = n > 0;
		line.classList.toggle('picked', n > 0);
		if (qty && write) qty.value = n;
		gain.textContent = `+${fmt(row.gain * (n || 1))}`;
		drawTotal();
	};
	box.addEventListener('change', () => set(box.checked ? safeQty(row) || 1 : 0));
	if (rules.has(row.item.ITID)) name.append(el('small', 'rule', `Regra: ${ruleText(rules.get(row.item.ITID))}`));
	line.append(gain, ruleButton(row.item.ITID, row.card));
	set(picks.get(row.index) || 0);
	return line;
}
function emptyText() {
	if (!data) return 'Sem dados da mochila.';
	if ($('.rc-search').value || prefs.cat || ((prefs.plain || prefs.look) && tab === 'gear')) return 'Nenhum item com esta busca, categoria ou filtro.';
	return tab === 'locked' ? 'Nenhum item protegido.' : 'Nada para reciclar aqui. Veja a aba Protegidos.';
}
function draw() {
	if (!win.__active) return;
	const autoTab = tab === 'auto', body = $('.rc-body');
	root().querySelectorAll('.rc-tabs [data-tab]').forEach(b => {
		b.classList.toggle('on', b.dataset.tab === tab);
		if (b.dataset.tab === 'auto') return;
		const n = !data ? '' : ` (${b.dataset.tab === 'locked' ? data.locked.filter(r => r.item).length : data.rows.filter(r => r.card === (b.dataset.tab === 'card')).length})`;
		b.textContent = { gear: 'Equipamentos', card: 'Cartas', locked: 'Protegidos' }[b.dataset.tab] + n;
	});
	if (data) { $('.rc-dust').textContent = fmt(data.dust); $('.rc-card').textContent = fmt(data.card); }
	const box = $('.rc-auto-box');
	box.checked = !!auto?.on; box.disabled = !auto;
	$('.rc-auto-state').textContent = !auto ? '' : auto.on ? '· ligada neste personagem' : '· desligada neste personagem';
	$('.rc-auto-on').classList.toggle('on', !!auto?.on);
	root().querySelectorAll('.rc-view [data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === (cards() ? 'cards' : 'list')));
	$('.rc-sort').value = SORTS[prefs.sort] ? prefs.sort : 'bag';
	$('.rc-sort').hidden = autoTab;
	$('.rc-plain').checked = !!prefs.plain;
	$('.rc-look').checked = !!prefs.look;
	root().querySelectorAll('.rc-plain-box').forEach(box => { box.hidden = tab !== 'gear'; });
	fillCats();
	ItemGrid.syncControls('rc');
	const top = body.scrollTop;
	body.classList.toggle('rc-cards', cards());
	if (autoTab) {
		body.replaceChildren(...drawAuto());
		$('.rc-safe').disabled = $('.rc-all').disabled = true;
	} else {
		const rows = visible(), grid = holder();
		if (!data) grid.append(el('div', 'rc-empty', emptyText()));
		else ItemGrid.render('rc', grid, rows.map(row => ({ key: row.index, item: row.item, row })), {
			cell: e => tab === 'locked' ? drawLocked(e.row) : cards() ? drawCard(e.row) : drawRow(e.row),
			empty: ({ total }) => total ? 'Nenhum item passa nos filtros avançados.' : emptyText(),
		});
		body.replaceChildren(grid);
		$('.rc-safe').disabled = $('.rc-all').disabled = tab === 'locked' || !rows.some(shown);
	}
	body.scrollTop = top;
	drawTotal();
}

/**
 * Marca o que está visível, até o limite do lote. `qtyOf(row)`: unidades que a linha deve ter marcadas
 * (Marcar sem aviso: só as seguras; Marcar tudo: todas). Retorno pelo aviso na janela (#781).
 */
function pickVisible(qtyOf) {
	let room = data.max - sum().units, left = 0, added = 0;
	for (const row of visible().filter(shown)) {
		const want = qtyOf(row) - (picks.get(row.index) || 0);
		if (want <= 0) continue;
		const n = Math.min(want, room);
		left += want - n;
		if (n > 0) { picks.set(row.index, (picks.get(row.index) || 0) + n); room -= n; added += n; }
	}
	setMessage('');
	draw();
	const total = sum().units;
	if (left) UiTheme.winToast(win, `${added ? `${plural(added, 'item marcado', 'itens marcados')}. ` : ''}Limite de ${fmt(data.max)} por vez: ${plural(left, 'ficou', 'ficaram')} de fora.`, 'warn');
	else if (added) UiTheme.winToast(win, `${plural(added, 'item marcado', 'itens marcados')} (${fmt(total)} no total).`, 'ok');
	else UiTheme.winToast(win, 'Nada novo para marcar nesta aba.', 'warn');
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
	const hidden = data.rows.filter(r => picks.has(r.index) && (!shown(r) || r.card !== (tab === 'card'))).length, note = $('.rc-hidden-note');
	note.hidden = !hidden;
	note.textContent = `Inclui ${plural(hidden, 'item marcado que a busca ou o filtro está escondendo', 'itens marcados que a busca ou o filtro está escondendo')}.`;
	$('.rc-warn').replaceChildren(...s.warn.map(r => el('div', '', `${itemName(r.item)}: ${r.warn.join(', ')}`)));
	$('.rc-confirm').hidden = false;
	$('.rc-cancel').focus({ preventScroll: true });
}
/** `chosen`: índice -> unidades. O item arrastado vai sozinho, sem mexer no que está marcado. */
async function recycle(chosen = picks) {
	if (busy || !data) return;
	busy = true;
	$('.rc-confirm').hidden = true;
	const s = sum(chosen), { token } = data;
	const parts = data.rows.filter(r => chosen.has(r.index)).map(r => `${r.index - INDEX}${chosen.get(r.index) > 1 ? `:${chosen.get(r.index)}` : ''}`);
	setMessage('Reciclando…');
	drawTotal();
	let message = '', tone = 'good';
	try {
		const done = await send(token, parts, s.rows, s.dust, s.card);
		message = `${plural(done.n, 'item reciclado', 'itens reciclados')}: ${gains(done)}.`;
	} catch (error) { message = error.message; tone = 'error'; }
	busy = false;
	if (!win.__active) return;
	if (chosen === picks) { refresh(message, tone); return; }
	setMessage(message, tone);
	refresh('', '', true);
}

// ---------------------------------------------------------------- arrastar da mochila
// Mesmo mecanismo do Auto Store (AutoStoreWindow.js).
let dropped = null;   // { id, row } na pergunta aberta
function draggedItem(event) {
	let drag = window._OBJ_DRAG_;
	if (!drag && event?.dataTransfer) try { drag = JSON.parse(event.dataTransfer.getData('Text')); } catch (_e) { drag = null; }
	return drag?.type === 'item' && drag.from === 'Inventory' && drag.data?.ITID > 0 ? drag.data : null;
}
function initDrop() {
	const box = $('#ReciclagemWindow'), stop = () => box.classList.remove('rc-dragging', 'rc-dragover');
	// O _OBJ_DRAG_ é preenchido pelo próprio item, depois deste listener.
	document.addEventListener('dragstart', () => setTimeout(() => { if (win.__active && (draggedItem() || DragLote.arrastando()?.from === 'Inventory')) box.classList.add('rc-dragging'); }), true);
	document.addEventListener('dragend', stop, true);
	document.addEventListener('drop', () => setTimeout(stop), true);
	box.addEventListener('dragover', event => {
		if (!draggedItem()) return;
		event.preventDefault(); event.stopImmediatePropagation();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
		box.classList.add('rc-dragging', 'rc-dragover');
	});
	box.addEventListener('dragleave', event => { if (!box.contains(event.relatedTarget)) box.classList.remove('rc-dragover'); });
	DragLote.destino(win, { de: ['Inventory'], marca: event => box.classList.toggle('rc-dragover', !!event), soltar: l => { stop(); dropLote(l.itens); } });
	box.addEventListener('drop', event => {
		const item = draggedItem(event);
		stop();
		if (!item) return;
		event.preventDefault(); event.stopImmediatePropagation();   // senão o jogo solta o item no chão
		delete window._OBJ_DRAG_;
		dropItem(item.index, item.ITID);
	});
}
// ---------------------------------------------------------------- vários itens (#1789)
let lote = null;   // { prontos: [[linha, unidades]], avisos: idem, ids, vai }
/** `itens`: [{ index, ITID }]. `regra`: vai direto para o editor da regra. */
async function dropLote(itens, regra = false) {
	if (busy || asking()) return;
	if (!data || dirty) refresh('', '', !!data);
	while (loading) await loading;
	if (!win.__active || !data || busy || asking()) return;
	const fora = new Map(), sai = why => fora.set(why, (fora.get(why) || 0) + 1), ids = new Set();
	lote = { prontos: [], avisos: [], fora, itens: [] };
	for (const { index, ITID } of itens) {
		const item = bag(index);
		if (!item || item.ITID !== ITID) { sai('já não está na mochila'); continue; }
		if (!recyclable(item)) { sai('não é equipamento nem carta'); continue; }
		ids.add(ITID);
		lote.itens.push(item);
		const sig = signature(item), row = data.rows.find(r => r.index === index && r.sig === sig), why = isLocked(item) ? 'lock' : data.locked.find(l => l.index === index)?.why;
		if (!row || why === 'lock') { sai((WHY[why] || 'a mochila mudou').toLowerCase()); continue; }
		const ok = safeQty(row);   // carta: as cópias que faltam no Álbum são as com aviso
		if (ok) lote.prontos.push([row, ok]);
		if (row.count > ok) lote.avisos.push([row, row.count - ok]);
	}
	lote.ids = [...ids];
	if (!lote.ids.length) { setMessage('Só equipamentos e cartas podem ser reciclados: nenhum dos marcados serve.', 'error'); return; }
	if (regra) { openEditorLote(lote.ids, lote.itens); return; }
	$('.rc-lt-title').textContent = `O que fazer com ${RegraLote.conta(itens.length, RegraLote.tipos(itens).length)}?`;
	$('.rc-lt-inc').checked = false;
	$('.rc-lt-inc').disabled = !lote.avisos.length;
	$('.rc-lt-warn').toggleAttribute('data-off', !lote.avisos.length);
	$('.rc-lt-warn span').textContent = lote.avisos.length ? `Incluir ${plural(lote.avisos.reduce((n, [, q]) => n + q, 0), 'item com aviso', 'itens com aviso')} (${gains(sum(escolha(lote.avisos)))})` : 'Nenhum item com aviso';
	$('.rc-lt-list').replaceChildren(...lote.avisos.map(([r, n]) => { const d = el('div', '', `${itemName(r.item)}${n > 1 ? ` ×${fmt(n)}` : ''}: ${r.warn.join(', ') || 'falta no Álbum'}`); d.title = d.textContent; return d; }));
	$('.rc-lt-fora').textContent = fora.size ? `Ficam de fora: ${[...fora].map(([why, n]) => `${fmt(n)} ${n === 1 ? 'item' : 'itens'} (${why})`).join('; ')}.` : 'Nenhum fica de fora.';
	$('.rc-lt-rule').textContent = `Criar regra (${plural(lote.ids.length, 'tipo', 'tipos')})`;
	drawLote();
	$('.rc-lote').hidden = false;
	$('.rc-lt-cancel').focus({ preventScroll: true });
}
/** Unidades de cada linha, até o limite por vez do servidor. */
function escolha(linhas, max = Infinity) {
	const out = new Map();
	for (const [r, q] of linhas) { const n = Math.min(q, max); if (n <= 0) break; out.set(r.index, (out.get(r.index) || 0) + n); max -= n; }
	return out;
}
function drawLote() {
	const linhas = [...lote.prontos, ...($('.rc-lt-inc').checked ? lote.avisos : [])], tudo = linhas.reduce((n, [, q]) => n + q, 0);
	lote.vai = escolha(linhas, data.max);
	const s = sum(lote.vai);
	$('.rc-lt-pronto').textContent = !s.units ? 'Nenhum item pronto para reciclar agora.' : `${plural(s.units, 'item vira', 'itens viram')} ${gains(s)}.${tudo > s.units ? ` Limite de ${fmt(data.max)} por vez: ${plural(tudo - s.units, 'fica', 'ficam')} para depois.` : ''}`;
	$('.rc-lt-go').disabled = !s.units;
	$('.rc-lt-go').textContent = s.units ? `Reciclar ${fmt(s.units)} agora` : 'Reciclar agora';
}
/** Menu dos marcados (ItemMenu): a pergunta, ou direto a regra. */
win.openMany = async function (itens, regra = false) {
	if (!this.__active) this.open();
	await loading;
	try { if (!auto || autoGid !== Session.GID) await autoRequest('get'); } catch (_e) { /* a pergunta abre mesmo assim */ }
	dropLote(itens, regra);
};

async function dropItem(index, id) {
	if (busy || asking()) return;
	const item = bag(index);
	if (!item || item.ITID !== id) { setMessage('O item saiu da mochila.', 'error'); return; }
	if (!recyclable(item)) { setMessage('Só equipamentos e cartas podem ser reciclados.', 'error'); return; }
	if (!data || dirty) refresh('', '', !!data);
	while (loading) await loading;
	if (!win.__active || !data || busy || asking()) return;
	const sig = signature(item), row = data.rows.find(r => r.index === index && r.sig === sig) || null;
	const why = isLocked(item) ? 'lock' : data.locked.find(l => l.index === index)?.why;
	const line = el('div', 'rc-row'), name = el('div', 'rc-name', itemName(item)), gain = el('span', 'rc-gain');
	dropped = { id, card: Number(item.type) === 6, row: why === 'lock' ? null : row, qty: 1 };
	line.append(ItemSlot.create(item), name);
	if (dropped.row) {
		if (row.pct < 100) name.append(el('small', '', `Origem desconhecida: vale ${row.pct}%`));
		if (row.warn.length) name.append(el('small', 'warn', `Atenção: ${row.warn.join(', ')}`));
		const show = () => { gain.textContent = gains({ [row.card ? 'card' : 'dust']: row.gain * dropped.qty }); };
		if (row.count > 1) {
			const qty = el('input', 'rc-qty');
			Object.assign(qty, { type: 'number', min: 1, max: row.count, value: 1, title: `Quantas reciclar (você tem ${row.count})` });
			qty.addEventListener('keydown', event => { if (event.key !== 'Escape') event.stopPropagation(); });
			qty.addEventListener('input', () => { dropped.qty = Math.max(1, Math.min(row.count, data.max, Math.floor(Number(qty.value) || 1))); show(); });
			qty.addEventListener('blur', () => { qty.value = dropped.qty; });
			line.append(qty);
		}
		show();
		line.append(gain);
	}
	$('.rc-drop-item').replaceChildren(line);
	$('.rc-drop-text').textContent = dropped.row ? 'Reciclar destrói o item. Não dá para desfazer.' : `Este item não pode ser reciclado agora: ${WHY[why] || 'a mochila mudou, tente de novo'}.`;
	$('.rc-drop-go').disabled = !dropped.row;
	$('.rc-drop-rule').textContent = rules.has(id) ? 'Editar regra' : 'Criar regra';
	$('.rc-drop').hidden = false;
	$('.rc-drop-cancel').focus({ preventScroll: true });
}

win.setTransport = fn => { ask = fn; ItemGuard.setTransport(fn); };
/** As proteções mudaram: os avisos das linhas acompanham, e a lista é lida de novo (quem diz o motivo de cada linha é o servidor). */
ItemGuard.onChange(what => {
	if (!data) return;
	if (what === 'rules') changed();
	for (const row of data.rows) {
		if (row.card) continue;
		row.guards = guardsOf(row.item, row.guard);
		row.warn = cautions(row, row.item);
	}
	if (win.__active && !busy) draw();
});
win.open = function () { keepOpen = true; if (!this.__active) this.append(); if (!busy) refresh(); autoRequest('get').catch(() => {}); };
/** Menu do item (ItemMenu): mesma pergunta de quando o item é solto na janela. */
win.openFor = async function (item) {
	if (!this.__active) this.open();
	await loading;
	dropItem(item.index, item.ITID);
};
/** Filtro de Loot (épico 48, #885): texto da regra da automática ('' = sem regra), sem abrir a janela. */
win.ruleFor = async function (id) {
	if (!auto || autoGid !== Session.GID) await autoRequest('get');
	const r = rules.get(Number(id));
	return r ? ruleText(r) : '';
};
/** Filtro de Loot: abre a janela no editor da regra da automática deste item. */
win.editRule = async function (id) {
	if (!this.__active) this.open();
	try { if (!auto || autoGid !== Session.GID) await autoRequest('get'); } catch (_e) { /* o editor abre mesmo assim */ }
	openEditor(Number(id), Number(globalThis.__itemMeta?.type?.(Number(id))) === 6);
};
/** Abre já numa aba (Oficina de Cartas). */
win.openTab = function (name) { tab = name; this.open(); };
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
	$('.rc-auto-box').addEventListener('change', event => { event.target.disabled = true; autoSave(`on ${event.target.checked ? 1 : 0}`, event.target.checked ? 'Reciclagem automática ligada.' : 'Reciclagem automática desligada.'); });
	$('.rc-guard').addEventListener('click', () => ItemGuard.openPanel(RECYCLE));
	$('.rc-log').addEventListener('click', () => openLog());
	$('.rc-log-done').addEventListener('click', () => { $('.rc-logbox').hidden = true; resume(); });
	root().querySelectorAll('.rc-view [data-view]').forEach(b => b.addEventListener('click', () => { prefs.view = b.dataset.view; prefs.save?.(); draw(); }));
	$('.rc-cat').addEventListener('change', event => { prefs.cat = event.target.value; prefs.save?.(); $('.rc-body').scrollTop = 0; draw(); });
	ItemGrid.register('rc', {
		label: 'Central de Reciclagem', theme: 'dark', host: () => $('#ReciclagemWindow'), refresh: () => draw(),
		groupKey: () => `rc:${tab}`, sortMode: () => 'default',   // a ordem é a da janela (rendimento, afixos)
		items: () => tab === 'auto' ? [...rules.keys()].map(plainItem) : tabRows().map(r => r.item),
	});
	ItemGrid.controls('rc', $('.rc-grid'));
	$('.rc-sort').addEventListener('change', event => { prefs.sort = event.target.value; prefs.save?.(); $('.rc-body').scrollTop = 0; draw(); });
	$('.rc-look').addEventListener('change', event => { prefs.look = event.target.checked; prefs.save?.(); $('.rc-body').scrollTop = 0; draw(); });
	$('.rc-plain').addEventListener('change', event => { prefs.plain = event.target.checked; prefs.save?.(); $('.rc-body').scrollTop = 0; draw(); });
	$('.rc-safe').addEventListener('click', () => { if (data && !busy) pickVisible(safeQty); });
	$('.rc-all').addEventListener('click', () => { if (data && !busy) pickVisible(row => row.count); });
	$('.rc-clear').addEventListener('click', () => { if (!busy) { picks.clear(); draw(); } });
	$('.rc-go').addEventListener('click', () => { if (data && !busy) confirm(); });
	$('.rc-batch').addEventListener('click', event => {
		if (!data || busy) return;
		// Segundo clique em 4 s: com a automática ligada, a regra 0/0 recicla os itens logo em seguida.
		const button = event.currentTarget, reset = () => { clearTimeout(batchArmed); batchArmed = null; button.textContent = 'Criar regra 0/0 dos marcados'; };
		if (batchArmed) { reset(); batchRules(); return; }
		button.textContent = auto?.on ? 'Reciclar todas as cópias?' : 'Confirmar regras?';
		batchArmed = setTimeout(reset, 4000);
	});
	$('.rc-ed-cancel').addEventListener('click', () => { $('.rc-editor').hidden = true; resume(); });
	$('.rc-ed-save').addEventListener('click', () => saveEditor().then(resume));
	$('.rc-cancel').addEventListener('click', () => { $('.rc-confirm').hidden = true; resume(); });
	$('.rc-yes').addEventListener('click', () => recycle());
	$('.rc-drop-cancel').addEventListener('click', () => { $('.rc-drop').hidden = true; resume(); });
	$('.rc-drop-rule').addEventListener('click', () => { $('.rc-drop').hidden = true; openEditor(dropped.id, dropped.card); });
	$('.rc-drop-go').addEventListener('click', () => { $('.rc-drop').hidden = true; if (dropped.row) recycle(new Map([[dropped.row.index, dropped.qty]])); });
	$('.rc-lt-cancel').addEventListener('click', () => { $('.rc-lote').hidden = true; resume(); });
	$('.rc-lt-inc').addEventListener('change', drawLote);
	$('.rc-lt-rule').addEventListener('click', () => { $('.rc-lote').hidden = true; openEditorLote(lote.ids, lote.itens); });
	$('.rc-lt-go').addEventListener('click', () => { $('.rc-lote').hidden = true; if (lote.vai.size) recycle(lote.vai); });
	initDrop();
	root().querySelectorAll('.rc-tabs [data-tab]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; $('.rc-body').scrollTop = 0; draw(); if (tab === 'auto') autoRequest('get').catch(error => setMessage(error.message, 'error')); }));
	keyControl = mountHotkeyControl({
		root: root(), record: $('.rc-key'), clear: $('.rc-key-clear'), theme: 'dark',
		get: hotkey.key, set: hotkey.set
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
globalThis.__reciclagemWindow = win;
export const reciclagemIcon = icon;
// Atalho pelo hub (épico 40): abre/fecha no mapa; a HUD lê a tecla do hub (icon.hotkey). prefs.hotkey segue como cópia.
const hotkey = Hotkeys.register({
	id: 'reciclagem.open', label: 'Abrir a Central de Reciclagem', module: 'Central de Reciclagem', group: 'midgard', icon: reciclagemIcon,
	legacy: { prefs: prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});
export default UIManager.addComponent(win);
