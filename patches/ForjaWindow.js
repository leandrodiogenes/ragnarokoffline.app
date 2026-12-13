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
import DropChance from 'UI/Components/DropChance/DropChance.js';
import { itemName, resetGrades, setEnchantText, setGrade } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { followLock, onChange as onMarksChange } from 'UI/Components/ItemMarks/ItemMarks.js';
import DB from 'DB/DBManager.js';
import { el } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { hotkeyTyping, isRecordingHotkey, matchesHotkey, mountHotkeyControl, normalizeHotkey } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import { mapName, mobName } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { ENCHANTS, LEVELS, PIECES, SHADOW, bonusText, climb, enchantText, step, tries } from './ForjaConta.js';
import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import html from './ForjaWindow.html?raw';
import css from './ForjaWindow.css?raw';

import UiTheme from 'UI/Components/UiTheme/UiTheme.js'; // campo de busca único (#555)
const CMD = 'forgeui';
const TIERS = ['', 'T1 (nível 1 a 30)', 'T2 (31 a 60)', 'T3 (61 a 99)', 'T4 (100 a 150)', 'T5 (151 a 199)', 'T6 (200 ou mais)', 'Shadow'];
const pct = n => `${(n / 10).toLocaleString('pt-BR')}%`;   // o servidor manda décimos de 1%
const GRADES = ['sem grade', 'D', 'C', 'B', 'A'];
const NEAR = 15;          // níveis acima do personagem; mesmo valor do NEAR_LEVEL em forge.cpp
const INDEX = 2;          // índice do client = servidor + 2

const win = new GUIComponent('ForjaWindow', css);
win.render = () => html;

const icon = new GUIComponent('ForjaIcon', ':host{--ui-mod:#c08a55;right:51px;top:121px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button class="ui-hudbtn" title="Forja"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M3 12h13c2 0 4-1 5-3H9M8 12c0 3 2 4 3 5h4M7 21h11l-3-4h-4z"/><path style="stroke:var(--ui-gold)" d="M13 3l1 2M17 2v2M9 4l1 1"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('ForjaWindow', { x: 300, y: 90, hotkey: null, filter: 'all', near: true, tab: 'refine' }, 1.0);
prefs.near ??= true;
prefs.chain ??= true;
let hotkey = normalizeHotkey(prefs.hotkey);
let ask = null, keepOpen = false, keyControl = null, busy = false, epoch = 0, dirty = false, timer = null, hookedUI = null;
let data = null, picked = '';
let buy = { id: 0, way: 0, n: 1, quote: null };   // aba Materiais; chain (comprar o que faltar) fica em prefs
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
	return JSON.parse(text.slice(cut + 1) || '0');
}
const quiet = fn => { try { return fn() || null; } catch (_e) { return null; } };
const bag = index => quiet(() => Inventory.getItemByIndex(index));
const worn = index => quiet(() => Equipment.getUI().getWorn(index));   // scripts/mochila/cartas.py

function shape(raw) {
	const make = grade => ([i, uid, id, equip, refine, cards, chance, failures, inc, ore, zeny, dust, tier, ores, min = 0, kind = 0, band = tier]) => {
		const index = i + INDEX, found = equip ? worn(index) : bag(index), real = found?.ITID === id ? found : null;
		const item = real || { ITID: id, IsIdentified: 1, RefiningLevel: refine, enchantgrade: grade ? tier : 0, slot: { card1: cards[0], card2: cards[1], card3: cards[2], card4: cards[3] } };
		return { uid, id, index, ores, equip, refine, chance, failures, inc, ore, zeny, dust, tier, min, kind, band, grade, item, real, locked: !!(real && followLock(real)) };
	};
	const makeEnchant = ([i, uid, id, equip, refine, level, cards, piece, band, free, lines]) => {
		const index = i + INDEX, found = equip ? worn(index) : bag(index), real = found?.ITID === id ? found : null;
		const item = real || { ITID: id, IsIdentified: 1, RefiningLevel: refine, enchantgrade: level, slot: { card1: cards[0], card2: cards[1], card3: cards[2], card4: cards[3] } };
		const all = lines.map(([line, spot, now, chance, failures, inc, dust, zeny]) => ({ line, spot, now, chance, failures, inc, dust, zeny }));
		return { uid, id, index, equip, refine, level, cards, band, free, item, real, lines: all, own: all.filter(l => l.now), failures: all.some(l => l.failures), locked: !!(real && followLock(real)) };
	};
	const sort = (a, b) => !!b.equip - !!a.equip || itemName(a.item).localeCompare(itemName(b.item), 'pt-BR');
	return { ...raw, refine: raw.gear.map(make(false)).sort(sort), grade: raw.grades.map(make(true)).sort(sort),
		enchant: [...raw.ench.gear.map(makeEnchant), ...raw.ench.official.map(r => ({ ...makeEnchant([...r, 0, 0, 0, []]), official: true }))].sort((a, b) => !!(b.level || b.official) - !!(a.level || a.official) || sort(a, b)) };
}
/** Itens da aba aberta (Refino ou Grade). */
const gears = () => prefs.tab === 'shop' ? [] : prefs.tab === 'enchant' ? data?.enchant || [] : data?.[prefs.tab === 'grade' ? 'grade' : 'refine'] || [];
const current = () => gears().find(g => g.uid === picked) || null;
const goal = g => g.grade ? `grade ${GRADES[g.tier + 1]}` : `+${g.refine + 1}`;

async function refresh() {
	const mine = ++epoch;
	dirty = false;
	clearTimeout(timer); timer = null;
	if (!data) setMessage('Lendo os itens…');
	try {
		const raw = await request('list');
		raw.shop = await request('shop');
		raw.ench = !data || prefs.tab === 'enchant' ? await request('elist') : data.ench;   // lista grande: só na aba dela
		if (mine !== epoch) return;
		if (!data) setMessage('');
		data = shape(raw);
		if (![...data.refine, ...data.grade, ...data.enchant].some(g => g.uid === picked)) picked = '';
	} catch (error) {
		if (mine !== epoch) return;
		setMessage(error.message, 'error');
	}
	if (win.__active) { draw(); if (prefs.tab === 'shop') askQuote(); else if (prefs.tab === 'enchant' && current()?.official) readOfficial(current()); }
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
			const hit = name === 'setItems' || [4, 5, 12].includes(Number(item?.type)) || (item && (data?.ore[item.ITID] ?? data?.shop.have[item.ITID]) !== undefined);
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
		const follow = gear.real && followLock(gear.real);
		const r = await request(`${gear.grade ? 'gtry' : 'try'} ${gear.uid} ${gear.id} ${gear.refine} ${gear.failures} ${gear.chance} ${gear.dust} ${gear.zeny} ${gear.ores}${gear.grade ? ` ${gear.tier}` : ''}`);
		if (r.hit && follow) {
			await new Promise(done => setTimeout(done, 80));   // o item volta para a mochila ou para o corpo
			const now = gear.equip ? worn(gear.index) || bag(gear.index) : bag(gear.index);
			if (now) follow(now);
		}
		const got = gear.grade ? `grade ${GRADES[r.grade]}` : `+${r.refine}`;
		log.unshift({ uid: gear.uid, grade: gear.grade, hit: r.hit, text: r.hit ? `${name} subiu para ${got} (${pct(gear.chance)})` : `${name}: falhou em ${goal(gear)} (${pct(gear.chance)})` });
		log = log.slice(0, 200);
		setMessage(r.hit ? `Sucesso! ${name} agora é ${got}.${gear.grade ? ' O refino voltou para +0.' : ''}` : 'Falhou. O item está intacto e a próxima chance aumentou.', r.hit ? 'good' : '');
	} catch (error) { setMessage(error.message, 'error'); }
	busy = false;
	if (win.__active) await refresh();
}

/** Grade custa caro e zera o refino: cada tentativa é confirmada. */
const askGrade = gear => confirm(`Tentar ${goal(gear)}?`, `${itemName(gear.item)}: ${pct(gear.chance)} de chance. Gasta ${fmt(gear.ores)}x ${itemName(plain(gear.ore))}, ${fmt(gear.dust)} de Essence Dust e ${fmt(gear.zeny)} zeny.`,
	'Se der certo, o refino volta para +0. Cartas, afixos, Selo e encantamentos continuam.', 'Tentar', refine);
let onYes = null;
function confirm(title, text, warn, yes, fn) {
	$('.fj-confirm-title').textContent = title;
	$('.fj-confirm-text').textContent = text;
	$('.fj-confirm-warn').textContent = warn;
	$('.fj-confirm-yes').textContent = yes;
	onYes = fn;
	$('.fj-confirm').hidden = false;
	$('.fj-confirm-no').focus();
}

// ---------------------------------------------------------------- Encantamento
const SPOTS = 2;   // grade D libera um, C libera dois (forge.cpp)
/** Sobe, põe, troca (from = posição) ou remove (line = null). O servidor confere tudo de novo. */
async function enchant(gear, line, from) {
	if (busy) return;
	busy = true;
	draw();
	const old = gear.own.find(l => l.spot === from), target = line && (line.now || 0) + 1, head = `${gear.uid} ${gear.id} ${gear.cards.join('.')} ${from}`;
	try {
		const follow = gear.real && followLock(gear.real);
		const r = await request(line ? `etry ${head} ${line.line} ${target} ${line.failures} ${line.chance} ${line.dust} ${line.zeny}` : `erem ${head} ${data.ench.remove}`);
		if (r.hit && follow) {
			await new Promise(done => setTimeout(done, 80));   // o item volta para a mochila ou para o corpo
			const now = gear.equip ? worn(gear.index) || bag(gear.index) : bag(gear.index);
			if (now) follow(now);
		}
		const what = line ? ENCHANTS[line.line][2][target - 1] : ENCHANTS[old.line][0];
		setMessage(!line ? `Removido: ${what}.` : r.hit ? `Encantado: ${what}.` : 'Falhou. Nada foi perdido na peça e a próxima chance aumentou.', r.hit ? 'good' : '');
	} catch (error) { setMessage(error.message, 'error'); }
	busy = false;
	if (win.__active) await refresh();
}
function drawEnchant() {
	const gear = current(), box = $('.fj-right');
	if (gear?.official) { drawOfficial(gear); return; }
	if (!gear) { box.replaceChildren(el('div', 'fj-empty', 'Escolha um equipamento à esquerda. Peças com encantamento oficial do jogo usam as opções delas; nas outras, a grade D libera um encantamento e a C, dois.')); return; }
	const head = el('h3'), limit = Math.min(gear.level, SPOTS), room = gear.own.length < limit && gear.free;
	head.append(ItemSlot.create(gear.item), el('span', '', itemName(gear.item)));
	const why = !gear.level ? 'Suba esta peça para a grade D na aba Grade para liberar o primeiro encantamento.'
		: `Grade ${GRADES[gear.level]}: ${limit === 1 ? '1 encantamento' : `${limit} encantamentos`}, até o nível ${gear.level}. Faixa ${TIERS[gear.band]}.`;
	const out = [head, el('div', `fj-note${gear.level ? '' : ' warn'}`, why)];
	if (gear.level && gear.own.length < limit && !gear.free) out.push(el('div', 'fj-note warn', 'Sem posição livre: cartas, Selo e encantamentos dividem 4 posições.'));
	for (const l of gear.lines) {
		const [name, , texts] = ENCHANTS[l.line], row = el('div', `fj-line${l.now ? ' on' : ''}`), info = el('div', 'fj-name', l.now ? texts[l.now - 1] : name), acts = el('span', 'fj-travel');
		const max = l.now >= 4, locked = l.now + 1 > gear.level, poor = data.dust < l.dust || data.zeny < l.zeny;
		info.append(el('small', '', max ? 'Nível máximo' : `${l.now ? `Nível ${l.now}. ` : ''}Próximo: ${texts[l.now]}`));
		if (!max && gear.level) info.append(el('small', locked ? 'warn' : poor ? 'bad' : '', locked ? `Precisa de grade ${GRADES[l.now + 1]}` : `${pct(l.chance)} · ${fmt(l.dust)} Dust · ${fmt(l.zeny)} zeny${l.failures ? ` · ${fmt(l.failures)} ${l.failures === 1 ? 'falha' : 'falhas'}` : ''}`));
		const add = (text, fn, off) => { const b = btn(text, fn); b.disabled = busy || off; acts.append(b); return b; };
		if (l.now && !max) add('Subir', () => enchant(gear, l, l.spot), locked || poor);
		else if (!l.now && room) add('Encantar', () => enchant(gear, l, -1), poor);
		else if (!l.now && gear.level) gear.own.forEach(o => {
			const b = add(gear.own.length > 1 ? `Trocar ${ENCHANTS[o.line][0]}` : 'Trocar', () => confirm(`Trocar ${ENCHANTS[o.line][0]} por ${name}?`,
				`${pct(l.chance)} de chance. Gasta ${fmt(l.dust)} de Essence Dust e ${fmt(l.zeny)} zeny.`, `Você perde "${ENCHANTS[o.line][2][o.now - 1]}" (nível ${o.now}) e começa do nível 1.`, 'Trocar', () => enchant(gear, l, o.spot)), poor);
			b.title = `Tira ${ENCHANTS[o.line][2][o.now - 1]}`;
		});
		if (l.now) add('Remover', () => confirm(`Remover ${name}?`, `Custa ${fmt(data.ench.remove)} zeny.`, `Você perde "${texts[l.now - 1]}" e o que gastou nele.`, 'Remover', () => enchant(gear, null, l.spot)), data.zeny < data.ench.remove);
		row.append(info, acts);
		out.push(row);
	}
	const top = box.scrollTop;
	box.replaceChildren(...out);
	box.scrollTop = top;
}

// ---------------------------------------------------------------- Encantamento oficial
const isSeal = id => id >= 59901 && id <= 59906;
let off = null, offEpoch = 0;   // { uid, cards, raw, filter }
const officialCount = g => { const n = g.cards.slice(Number(DB.getItemInfo(g.id)?.slotCount) || 0).filter(c => c && !isSeal(c)).length; return n ? `${n} encantamento${n > 1 ? 's' : ''}` : 'vazio'; };
/** Descrição do encantamento em blocos, como no tooltip: [[linha, é condição ("Refine Level +7:")]]. */
function effectBlocks(id) {
	const lines = DB.getItemInfo(id)?.identifiedDescriptionName || [], blocks = [[]];
	for (const raw of Array.isArray(lines) ? lines : String(lines).split('\n')) {
		const text = raw.replace(/\^[0-9a-fA-F]{6}/g, '').trim();
		if (/^_{4,}/.test(text)) blocks.push([]);
		else if (text) blocks.at(-1).push([text, text.endsWith(':')]);
	}
	return blocks.filter(b => b.length);
}
const effectText = id => effectBlocks(id).flat().map(l => l[0]).join(' ');
/** Tabela de duas colunas: condição à esquerda, efeito à direita. */
function effect(id) {
	const box = el('div', 'fj-effect');
	for (const block of effectBlocks(id)) {
		const when = block.filter(l => l[1]).map(l => l[0].replace(/:$/, '').replace(/^Refine Level /, 'Refino ')).join(' ');
		box.append(el('b', '', when || 'Sempre'), el('span', '', block.filter(l => !l[1]).map(l => l[0]).join('\n')));
	}
	return box;
}
/** Cartão de um encantamento: ícone, nome e botões em cima; efeito embaixo. */
function enchantCard(title, id, buttons, on = false) {
	const card = el('div', `fj-card${on ? ' on' : ''}`), head = el('div', 'fj-card-head'), acts = el('span', 'fj-travel');
	acts.append(...buttons);
	if (id) head.append(ItemSlot.create(plain(id)));
	head.append(el('span', 'fj-name', title), acts);
	card.append(head);
	if (id) card.append(effect(id));
	return card;
}
async function readOfficial(gear) {
	const mine = ++offEpoch, cards = gear.cards.join('.');
	try {
		const raw = await request(`oget ${gear.uid}`);
		if (mine !== offEpoch) return;
		off = { uid: gear.uid, cards, raw, filter: off?.uid === gear.uid ? off.filter : '' };
	} catch (error) { if (mine !== offEpoch) return; off = { uid: gear.uid, cards, raw: null, error: error.message }; }
	if (win.__active && prefs.tab === 'enchant' && current()?.uid === gear.uid) drawOfficial(current());
}
async function official(gear, line, done) {
	if (busy) return;
	busy = true;
	$('.fj-pay').hidden = true;
	draw();
	const [verb, ...rest] = line.split(' ');
	try {
		const follow = gear.real && followLock(gear.real);
		const r = await request(`${verb} ${gear.uid} ${gear.id} ${gear.cards.join('.')} ${rest.join(' ')}`);
		if (follow) {
			await new Promise(ok => setTimeout(ok, 80));   // o item volta para a mochila ou para o corpo
			const now = gear.equip ? worn(gear.index) || bag(gear.index) : bag(gear.index);
			if (now) follow(now);
		}
		setMessage(r.got ? `${done}: ${itemName(plain(r.got))}.` : `${done}.`, 'good');
	} catch (error) { setMessage(error.message, 'error'); }
	busy = false;
	if (win.__active) await refresh();
}
/** Escolha do pagamento: Dust no lugar dos materiais, ou o custo original. */
function openPay(gear, group, op, [arg, result, zeny, mats, dust, dustZeny], title) {
	const body = $('.fj-pay-body'), out = [], way = (head, rows, ok, text, line) => {
		const b = btn(text, () => official(gear, line, title));
		b.className = 'fj-go'; b.disabled = !ok;
		out.push(el('h4', '', head), ...rows, b);
	};
	$('.fj-pay-title').textContent = result ? `${title}: ${itemName(plain(result))}` : title;
	if (result) out.push(effect(result));
	if (group.seal >= 0 && op !== 'u') out.push(el('p', 'warn', 'O Selo muda de posição e continua na peça.'));
	way('Com Essence Dust', [costRow('Essence Dust', data.dust, dust), costRow('Zeny', data.zeny, dustZeny)], data.dust >= dust && data.zeny >= dustZeny, 'Pagar com Dust', `otry ${group.id} ${op} ${arg} d ${dust} ${dustZeny}`);
	const have = off.raw.have, rows = mats.map(([id, n]) => { const row = costRow(itemName(plain(id)), have[id] || 0, n, plain(id)); row.append(btn('Como conseguir?', () => { $('.fj-pay').hidden = true; openSource(id); })); return row; });
	way('Com os materiais originais', [...rows, costRow('Zeny', data.zeny, zeny)], data.zeny >= zeny && mats.every(([id, n]) => (have[id] || 0) >= n), 'Pagar com materiais', `otry ${group.id} ${op} ${arg} m 0 ${zeny}`);
	body.replaceChildren(...out);
	$('.fj-pay .fj-box').scrollTop = 0;
	$('.fj-pay').hidden = false;
	$('.fj-pay-no').focus();
}
function drawOfficial(gear) {
	const box = $('.fj-right'), head = el('h3'), out = [head], fresh = off?.uid === gear.uid && off.cards === gear.cards.join('.');
	head.append(ItemSlot.create(gear.item), el('span', '', itemName(gear.item)));
	if (!fresh || !off.raw) {
		box.replaceChildren(head, el('div', 'fj-note', fresh ? off.error : 'Lendo as opções…'));
		if (!fresh) readOfficial(gear);
		return;
	}
	const top = box.dataset.official === gear.uid ? box.scrollTop : 0;
	for (const g of off.raw.groups) {
		out.push(el('div', 'fj-note', `${off.raw.groups.length > 1 ? `Lista ${g.id}. ` : ''}Encantamento do próprio jogo: ${g.order.length} ${g.order.length > 1 ? 'espaços, preenchidos em ordem' : 'espaço'}. Não depende de grade.`));
		if (!g.ok) out.push(el('div', 'fj-note bad', g.refine ? `Exige refino +${g.refine}; o item está +${gear.refine}.` : 'A peça não atende às exigências deste encantamento.'));
		g.order.forEach((k, i) => {
			const card = gear.cards[k], seal = isSeal(card), up = g.up.find(u => u[0] === k), buttons = [];
			const add = (text, fn, off = false) => { const b = btn(text, fn); b.disabled = busy || off; buttons.push(b); };
			if (up) add('Subir', () => openPay(gear, g, 'u', up, 'Subir'), !g.ok);
			if (g.last === k) add('Remover', () => confirm(`Remover ${itemName(plain(card))}?`, `Custa ${fmt(off.raw.remove)} zeny.`, 'Você perde este encantamento; materiais e Dust não voltam.', 'Remover', () => official(gear, `orem ${g.id} ${off.raw.remove}`, 'Encantamento removido')));
			out.push(enchantCard(!card ? `${i + 1}º espaço: vazio` : seal ? `${i + 1}º espaço: ocupado pelo Selo` : `${i + 1}º: ${itemName(plain(card))}`, card && !seal ? card : 0, buttons, !!card));
		});
		if (g.spot < 0) {
			const sealed = g.order.some(k => isSeal(gear.cards[k]));
			out.push(el('div', 'fj-note', sealed ? 'O Selo ocupa o último espaço. Para usá-lo, remova o Selo da peça.' : 'Todos os espaços estão preenchidos.'));
			continue;
		}
		out.push(el('h4', 'fj-group', `Opções para o ${g.n}º espaço`));
		if (g.roll) {
			const row = el('div', 'fj-card fj-card-head'), info = el('div', 'fj-name', `Sortear entre ${fmt(g.pool.length)}`), sum = g.pool.reduce((s, p) => s + p[1], 0) || 1, b = btn('Sortear', () => openPay(gear, g, 'r', g.roll, 'Sortear'));
			info.append(el('small', '', 'Sempre dá um encantamento; passe o mouse para ver as chances.'));
			info.title = [...g.pool].sort((x, y) => y[1] - x[1]).map(([id, n]) => `${itemName(plain(id))}: ${(n / sum * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`).join('\n');
			b.disabled = busy || !g.ok;
			row.append(info, b);
			out.push(row);
		}
		const list = el('div'), paint = () => {
			const text = (off.filter || '').toLowerCase(), rows = g.pick.map(p => [p, itemName(plain(p[1])), effectText(p[1])]).filter(([, name, fx]) => !text || `${name} ${fx}`.toLowerCase().includes(text));
			list.replaceChildren(...rows.map(([p, name]) => {
				const b = btn('Escolher', () => openPay(gear, g, 'p', p, 'Encantar'));
				b.disabled = busy || !g.ok;
				return enchantCard(name, p[1], [b]);
			}));
			if (!rows.length) list.append(el('div', 'fj-note', g.pick.length ? 'Nenhuma opção com esse texto.' : g.roll ? 'Este espaço só tem sorteio.' : 'Nenhuma opção para este espaço.'));
		};
		if (g.pick.length > 10) {
			const input = el('input', 'fj-filter-official');
			Object.assign(input, { type: 'search', placeholder: 'Filtrar pelo nome ou efeito (em inglês)', value: off.filter || '' });
			input.addEventListener('keydown', event => { if (event.key !== 'Escape') event.stopPropagation(); });
			input.addEventListener('input', () => { off.filter = input.value; paint(); });
			out.push(UiTheme.search(input));
		}
		paint();
		out.push(list);
	}
	box.replaceChildren(...out);
	box.dataset.official = gear.uid;
	box.scrollTop = top;
}

// ---------------------------------------------------------------- desenho
function drawGear() {
	const text = $('.fj-search').value.trim().toLowerCase();
	const rows = gears().filter(g => (prefs.filter === 'all' || (prefs.filter === 'worn' && g.equip) || (prefs.filter === 'bag' && !g.equip) || (prefs.filter === 'count' && g.failures))
		&& (!text || itemName(g.item).toLowerCase().includes(text)));
	const top = $('.fj-gear').scrollTop;
	const enchanting = prefs.tab === 'enchant';
	$('.fj-gear').replaceChildren(...(rows.length ? rows.map(g => {
		const row = el('button', `fj-row${g.uid === picked ? ' on' : ''}`), name = el('div', 'fj-name', itemName(g.item));
		if (enchanting) name.append(el('small', '', `${g.equip ? 'Vestido · ' : ''}${g.official ? `Oficial: ${officialCount(g)}` : g.level ? `Grade ${GRADES[g.level]}` : 'Sem grade'}${g.own.map(l => ` · ${ENCHANTS[l.line][2][l.now - 1]}`).join('')}${g.locked ? ' · travado' : ''}`));
		else name.append(el('small', '', `${g.equip ? 'Vestido · ' : ''}${g.grade ? `+${g.refine}, ${GRADES[g.tier]} → ${goal(g)}` : `+${g.refine} → +${g.refine + 1}`}: ${g.refine < g.min ? `precisa de +${g.min}` : pct(g.chance)}${g.failures ? ` (${fmt(g.failures)} ${g.failures === 1 ? 'falha' : 'falhas'})` : ''}${g.locked ? ' · travado' : ''}`));
		row.append(ItemSlot.create(g.item), name);
		row.addEventListener('click', () => { picked = g.uid; draw(); });
		return row;
	}) : [el('div', 'fj-empty', data ? enchanting ? 'Nenhum equipamento aceita encantamento neste filtro.' : prefs.tab === 'grade' ? 'Nenhum equipamento aceita grade neste filtro. Acessório, shadow, visual e peça sem refino não têm grade.' : 'Nenhum equipamento refinável neste filtro.' : 'Sem dados.')]));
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
	const head = el('h3'), next = el('div', 'fj-next'), meter = el('div', 'fj-meter'), fill = el('i'), button = el('button', 'fj-go', busy ? 'Refinando…' : gear.grade ? `Tentar ${goal(gear)}` : `Refinar para +${gear.refine + 1}`);
	head.append(ItemSlot.create(gear.item), el('span', '', itemName(gear.item)));
	next.append(gear.grade ? GRADES[gear.tier] : `+${gear.refine}`, el('i', '', '→'), gear.grade ? GRADES[gear.tier + 1] : `+${gear.refine + 1}`);
	fill.style.width = `${gear.chance / 10}%`;
	meter.append(fill);
	const more = gear.chance >= 1000 ? 1 : gear.inc ? Math.ceil((1000 - gear.chance) / gear.inc) + 1 : 0;
	const ore = data.ore[gear.ore] || 0;
	const costs = [costRow(itemName(plain(gear.ore)), ore, gear.ores, plain(gear.ore)), costRow('Zeny', data.zeny, gear.zeny)];
	if (waysOf(gear.ore).length) costs[0].append(btn('Comprar', () => openShop(gear.ore, Math.max(1, gear.ores - ore))));
	costs[0].append(btn('Como conseguir?', () => openSource(gear.ore)));
	if (gear.dust) costs.push(costRow('Essence Dust', data.dust, gear.dust));
	button.disabled = busy || gear.refine < gear.min || ore < gear.ores || data.zeny < gear.zeny || data.dust < gear.dust;
	button.addEventListener('click', () => gear.grade ? askGrade(gear) : refine());
	const band = !gear.grade || gear.kind ? `Faixa ${TIERS[gear.band]}. ` : '';
	const out = [head, next, el('div', 'fj-chance', `${pct(gear.chance)} de chance`), meter,
		el('div', 'fj-note', gear.chance >= 1000 ? `${band}Sucesso garantido.` : `${band}Cada falha soma ${pct(gear.inc)}. ${more ? `No máximo mais ${fmt(more)} tentativas.` : ''}${gear.failures ? ` Já falhou ${fmt(gear.failures)}.` : ''}`), ...costs];
	if (gear.grade) out.splice(2, 0, gainBox(gear));
	if (gear.grade) out.push(el('div', `fj-note${gear.refine < gear.min ? ' bad' : ' warn'}`, gear.refine < gear.min ? `Esta grade exige refino +${gear.min}; o item está +${gear.refine}.` : 'Se subir de grade, o refino volta para +0.'));
	out.push(button);
	const mine = log.filter(l => l.uid === gear.uid && l.grade === gear.grade).slice(0, 30);
	if (mine.length) {
		const list = el('div', 'fj-log');
		list.append(...mine.map(l => el('div', l.hit ? 'good' : '', l.text)));
		out.push(list);
	}
	const top = box.scrollTop;
	box.replaceChildren(...out);
	box.scrollTop = top;
}
/** O que o item ganha em cada grade. */
function gainBox(gear) {
	const box = el('div', 'fj-gain');
	if (!gear.kind) { box.append(el('div', '', 'Bônus de grade do próprio item: veja na descrição dele.')); return box; }
	box.append(el('div', '', `Bônus por grade (${PIECES[gear.kind][0].toLowerCase()}):`));
	data.bonus[gear.kind - 1].forEach((values, i) => {
		const row = el('div', i + 1 === gear.tier ? 'now' : i === gear.tier ? 'goal' : '');
		row.append(el('b', '', GRADES[i + 1]), bonusText(gear.kind, values), i + 1 === gear.tier ? el('small', '', 'atual') : i === gear.tier ? el('small', '', 'próxima') : '');
		box.append(row);
	});
	return box;
}
function btn(text, click) {
	const b = el('button', '', text);
	b.addEventListener('click', click);
	return b;
}

// ---------------------------------------------------------------- Materiais
const SHOP = { 'Joias de grade': [1000325, 1000326, 1000327, 1000328], 'Ingredientes das joias': [1000323, 720, 728, 719, 1000321],
	'Minérios de refino': [1010, 1011, 984, 985, 6224, 6223, 1000332, 1000331, 1000368, 1000370], 'Minérios de shadow': [25729, 25731] };
const JEWEL = { 1000325: 'grade D', 1000326: 'grade C', 1000327: 'grade B', 1000328: 'grade A' };
/** Receitas do item; `way` é o índice que o servidor usa. */
const waysOf = id => (data?.shop.ways || []).map(([item, zeny, items], way) => ({ item, zeny, items, way })).filter(w => w.item === id);
function openShop(id, n = 1, way = waysOf(id)[0].way) {
	prefs.tab = 'shop'; prefs.save?.();
	$('.fj-search').value = '';
	buy = { id, way, n, quote: null };
	draw();
	root().querySelector('.fj-gear .on')?.scrollIntoView({ block: 'nearest' });
	askQuote();
}
let quoting = 0;
/** Preço e falta vêm sempre do servidor. */
async function askQuote() {
	const mine = ++quoting;
	if (!buy.id || !Number.isInteger(buy.n) || buy.n < 1) { buy.quote = null; drawShop(); return; }
	let quote = null;
	try { quote = await request(`quote ${buy.way} ${buy.n} ${prefs.chain ? 1 : 0}`); } catch (error) { if (mine === quoting) setMessage(error.message, 'error'); }
	if (mine !== quoting) return;
	buy.quote = quote;
	drawShop();
}
async function purchase() {
	if (busy || !buy.quote?.ok) return;
	busy = true;
	drawShop();
	const { id, n, way, quote } = buy;
	try {
		await request(`buy ${way} ${n} ${prefs.chain ? 1 : 0} ${quote.zeny} ${data.shop.have[id]}`);
		setMessage(`Comprado: ${fmt(n)}x ${itemName(plain(id))}.`, 'good');
		buy.n = 1;
	} catch (error) { setMessage(error.message, 'error'); }
	busy = false;
	buy.quote = null;
	if (win.__active) await refresh();
}
function drawShopList() {
	const text = $('.fj-search').value.trim().toLowerCase(), out = [];
	for (const [group, ids] of Object.entries(SHOP)) {
		const rows = ids.filter(id => waysOf(id).length && itemName(plain(id)).toLowerCase().includes(text));
		if (rows.length) out.push(el('div', 'fj-group', group));
		out.push(...rows.map(id => {
			const row = el('button', `fj-row${id === buy.id ? ' on' : ''}`), name = el('div', 'fj-name', itemName(plain(id)));
			name.append(el('small', '', `${JEWEL[id] ? `Para ${JEWEL[id]} · ` : ''}Você tem ${fmt(data.shop.have[id])}${data.shop.kafra[id] ? ` · armazém: ${fmt(data.shop.kafra[id])}` : ''}`));
			row.append(ItemSlot.create(plain(id)), name);
			row.addEventListener('click', () => openShop(id));
			return row;
		}));
	}
	const box = $('.fj-gear'), top = box.scrollTop;
	box.replaceChildren(...(out.length ? out : [el('div', 'fj-empty', data ? 'Nenhum material com esse nome.' : 'Sem dados.')]));
	box.scrollTop = top;
}
/** Lado direito da aba Materiais. O campo de quantidade é mantido enquanto se digita. */
function drawShop() {
	if (!win.__active || prefs.tab !== 'shop') return;
	const box = $('.fj-right'), ways = waysOf(buy.id), shop = data?.shop;
	if (!ways.length) { box.replaceChildren(el('div', 'fj-empty', 'Escolha um material à esquerda. Os preços e as trocas são os mesmos dos NPCs.')); return; }
	if (box.dataset.buy !== String(buy.way) || !box.querySelector('.fj-buy')) {
		const head = el('h3'), amount = el('div', 'fj-amount'), input = el('input'), label = el('label', 'fj-pick'), chain = el('input');
		const set = n => { buy.n = Math.max(1, Math.min(10000, n)); input.value = buy.n; askQuote(); };
		head.append(ItemSlot.create(plain(buy.id)), el('span', '', itemName(plain(buy.id))));
		Object.assign(input, { type: 'number', min: 1, max: 10000, value: buy.n });
		input.addEventListener('keydown', event => { if (event.key !== 'Escape') event.stopPropagation(); });
		input.addEventListener('input', () => { buy.n = Number(input.value); if (buy.n > 10000) set(buy.n); else askQuote(); });
		const most = btn('Máximo', () => set(buy.quote?.max || 1));
		most.title = 'O máximo que dá com os materiais, o zeny e o peso de agora';
		amount.append('Quantidade', btn('-', () => set((buy.n || 1) - 1)), input, btn('+', () => set((buy.n || 0) + 1)), most);
		chain.type = 'checkbox'; chain.checked = !!prefs.chain;
		chain.addEventListener('change', () => { prefs.chain = chain.checked; prefs.save?.(); askQuote(); });
		label.append(chain, 'Comprar também os ingredientes que faltarem');
		const choose = el('div', 'fj-choose');
		if (ways.length > 1) choose.append(...ways.map(w => {
			const b = btn(w.items.length ? `Trocar ${w.items.map(([i, n]) => `${n}x ${itemName(plain(i))}`).join(' + ')}${w.zeny ? ` + ${fmt(w.zeny)} zeny` : ''}` : `Comprar por ${fmt(w.zeny)} zeny`, () => openShop(buy.id, buy.n || 1, w.way));
			b.classList.toggle('on', w.way === buy.way);
			return b;
		}));
		box.dataset.buy = String(buy.way);
		label.hidden = !ways.find(w => w.way === buy.way).items.some(([i]) => waysOf(i).length);
		box.replaceChildren(head, choose, amount, label, el('div', 'fj-buy'));
	}
	const input = box.querySelector('.fj-amount input');
	if (Number(input.value) !== buy.n && Number.isInteger(buy.n)) input.value = buy.n;
	const q = buy.quote, out = [], go = el('button', 'fj-go', busy ? 'Comprando…' : 'Comprar');
	if (q) {
		for (const id of new Set([...Object.keys(q.use), ...Object.keys(q.lack)].map(Number))) {
			const row = costRow(itemName(plain(id)), shop.have[id], (q.use[id] || 0) + (q.lack[id] || 0), plain(id));
			if (q.lack[id] && shop.kafra[id]) row.querySelector(':scope > span:last-of-type').append(el('small', 'warn', `No armazém: ${fmt(shop.kafra[id])}`));
			if (q.lack[id] && waysOf(id).length) row.append(btn('Comprar', () => openShop(id, q.lack[id])));
			if (q.lack[id]) row.append(btn('Como conseguir?', () => openSource(id)));
			out.push(row);
		}
		out.push(costRow('Zeny', shop.zeny, q.zeny));
		if (!busy) go.textContent = `Comprar ${fmt(buy.n)}${q.zeny ? ` por ${fmt(q.zeny)} zeny` : ''}`;
		if (!q.ok && !Object.keys(q.lack).length && q.zeny <= shop.zeny) out.push(el('div', 'fj-note bad', 'Não cabe na mochila ou passa do peso.'));
	}
	if (shop.kafra[buy.id]) out.push(el('div', 'fj-note warn', `Você já tem ${fmt(shop.kafra[buy.id])} na primeira página do armazém.`));
	go.disabled = busy || !q?.ok;
	go.addEventListener('click', purchase);
	box.querySelector('.fj-buy').replaceChildren(...out, go);
}

// ---------------------------------------------------------------- Como conseguir?
let trail = [];   // itens abertos, para o botão Voltar
async function openSource(id, back = false) {
	if (!back) trail.push(id);
	const body = $('.fj-source-body'), name = i => itemName(plain(i));
	$('.fj-source-title').textContent = `Como conseguir: ${name(id)}`;
	$('.fj-source-back').hidden = trail.length < 2;
	body.replaceChildren(el('p', '', 'Procurando…'));
	$('.fj-source .fj-box').scrollTop = 0;
	$('.fj-source').hidden = false;
	let raw;
	try { raw = await request(`src ${id}`); } catch (error) { body.replaceChildren(el('p', 'bad', error.message)); return; }
	if (trail.at(-1) !== id) return;
	const out = [el('p', '', `Na mochila: ${fmt(raw.have)}.`)], ways = waysOf(id);
	if (ways.length) {
		out.push(el('h4', '', 'Comprar ou trocar'));
		for (const w of ways) {
			const line = el('div', 'fj-way');
			line.append(el('b', '', w.items.length ? 'Trocar' : 'Comprar'));
			w.items.forEach(([item, n]) => line.append(`${fmt(n)}x`, btn(name(item), () => openSource(item)), '+'));
			if (w.zeny) line.append(`${fmt(w.zeny)} zeny`); else line.lastChild.remove();
			const here = btn('Comprar aqui', () => { closeSource(); openShop(id, 1, w.way); });
			here.className = 'fj-here';
			line.append(here);
			out.push(line);
		}
	}
	if (raw.spots.length) out.push(...drawSpots(raw));
	else out.push(el('p', '', 'Nenhum monstro dropa este item.'));
	out.push(el('h4', '', 'Mercado Central'), el('p', '', 'Também pode estar à venda no Mercado Central; procure pelo nome.'));
	body.replaceChildren(...out);
}
/** Alvos do Auto Caça: sem MVP e miniboss, que nascem poucos por mapa. 0 = nenhum alvo novo. */
const targets = mobs => mobs.filter(m => m[3] >= 5).map(m => m[0]).join(',') || '0';
/** Mapas de farm, com filtro pelo nível (média dos monstros que dropam). */
function drawSpots(raw) {
	const head = el('h4', '', 'Melhores mapas para caçar'), label = el('label', 'fj-pick'), box = el('input'), host = el('div');
	const rate = n => DropChance.percent(n, 'm');  // o servidor já manda com os bônus de drop do personagem (#167)
	const level = mobs => mobs.reduce((s, m) => s + m[1] * m[3], 0) / mobs.reduce((s, m) => s + m[3], 0);
	const paint = () => {
		const rows = raw.spots.filter(s => !prefs.near || level(s[4]) <= raw.level + NEAR).slice(0, 15);
		host.replaceChildren(rows.length ? grid(['Mapa e monstros', 'Nível', 'Chance por abate (com seus bônus)', 'Monstros', ''], rows.map(([map, chance, total, warp, mobs]) => {
			const where = el('div'), levels = mobs.map(m => m[1]), low = Math.min(...levels), high = Math.max(...levels);
			const names = mobs.map(([id, lv, n, qty, name]) => { const own = mobName(id); return { text: own.startsWith('Monstro #') ? name || own : own, tip: `nível ${lv}, ${rate(n)}, ${fmt(qty)} no mapa` }; });
			const mapEl = el('b', '', mapName(map)), mobsEl = el('small', '', names.slice(0, 3).map(n => n.text).join(', ') + (names.length > 3 ? ` e mais ${names.length - 3}` : ''));
			mapEl.dataset.map = map;   // tooltip de mapa (#393)
			mobsEl.title = names.map(n => `${n.text}: ${n.tip}`).join('\n');
			where.append(mapEl, mobsEl);
			return [where, low === high ? String(low) : `${low} a ${high}`, rate(chance), fmt(total), travel(targets(mobs), map, warp)];
		})) : el('p', '', 'Nenhum mapa perto do seu nível. Desmarque o filtro para ver todos.'));
	};
	box.type = 'checkbox'; box.checked = prefs.near;
	box.addEventListener('change', () => { prefs.near = box.checked; prefs.save?.(); paint(); });
	label.append(box, `Só perto do meu nível (até ${fmt(raw.level + NEAR)})`);
	paint();
	return [head, label, host, el('p', 'fj-note', 'Chance média ao matar qualquer monstro do mapa, sem os seus bônus de drop. Passe o mouse no mapa para ver cada monstro.')];
}
/** "Ir" só teleporta; "Auto Caça" deixa o bot armado (mesmo pedido das Caçadas) e ele liga ao chegar. */
function travel(mob, map, warp) {
	if (!warp) return 'sem teleporte';
	const box = el('span', 'fj-travel'), hunt = btn('Auto Caça', () => go(map, mob, true)), walk = btn('Ir', () => go(map, mob, false));
	walk.title = 'Teleporta; o Auto Caça fica como está';
	hunt.title = 'Teleporta e chega com o Auto Caça ligado, com os monstros que dropam o item marcados como alvo';
	box.append(walk, hunt);
	return box;
}
async function go(map, mob, bot) {
	if (busy) return;
	busy = true;
	try {
		if (bot) {
			const r = String(await ask('botui', `cacada 1 ${map} -1 ${mob}`, 6000));
			if (!r.startsWith('ok')) throw Error(`Auto Caça: ${r.split('|')[1] || 'pedido recusado'}`);
		}
	} catch (error) { busy = false; closeSource(); setMessage(error.message, 'error'); return; }
	busy = false;
	await leave(`go ${map}`, `Boa caçada em ${mapName(map)}!`);
}
/** Teleporta e fecha a orientação; a Forja continua aberta no destino. */
async function leave(line, message) {
	if (busy) return;
	busy = true;
	let tone = 'good';
	try { await request(line); } catch (error) { message = error.message; tone = 'error'; }
	busy = false;
	closeSource();
	setMessage(message, tone);
}
function closeSource() { trail = []; $('.fj-source').hidden = true; }

// ---------------------------------------------------------------- painel de admin
const KINDS = { armor1: 'Armadura nível 1', armor2: 'Armadura nível 2', weapon4: 'Arma nível 4', weapon5: 'Arma nível 5' };
const TIER_FIELDS = [['tier', 'Chance %', 1, 1000], ['tzeny', 'Zeny %', 0, 10000], ['tore', 'Minérios por tentativa', 1, 1000], ['tdust', 'Dust %', 0, 10000]];
const LEVEL_FIELDS = [['base', 'Chance base %', 0, 100], ['inc', 'Soma por falha %', 0, 100], ['ore', 'Minérios (x)', 1, 1000], ['dust', 'Dust', 0, 100000]];
const GRADE_FIELDS = [['gmin', 'Refino mínimo', 0, 20], ['gbase', 'Chance base %', 0, 100], ['ginc', 'Soma por falha %', 0, 100], ['gjewel', 'Joias', 0, 1000], ['gdust', 'Dust', 0, 1000000], ['gzeny', 'Zeny', 0, 999999999]];
const ENCHANT_FIELDS = [['ebase', 'Chance base %', 0, 100], ['einc', 'Soma por falha %', 0, 100], ['edust', 'Dust', 0, 1000000], ['ezeny', 'Zeny', 0, 999999999]], REMOVE_FIELD = ['eremove', 'Remover', 0, 999999999];
const OFFICIAL_FIELDS = [[['opick', 'Dust', 0, 1000000], 3], [['opickz', 'Zeny', 0, 999999999], 3], [['oroll', 'Dust', 0, 1000000], 1], [['orollz', 'Zeny', 0, 999999999], 1], [['oup', 'Dust', 0, 1000000], 1], [['oremove', 'Zeny', 0, 999999999], 1]];
const BONUS_FIELDS = [['gk1a', 'Arma física: ATK %', 0, 100], ['gk1b', 'Arma física: HIT', 0, 1000], ['gk2a', 'Arma mágica: MATK %', 0, 100], ['gk2b', 'Arma mágica: conjuração variável -%', 0, 100],
	['gk3a', 'Armadura: HP %', 0, 100], ['gk3b', 'Armadura: DEF', 0, 1000], ['gk4a', 'Escudo: dano físico e mágico recebido -%', 0, 50], ['gk5a', 'Capa: dano de todos os elementos -%', 0, 50],
	['gk5b', 'Capa: FLEE', 0, 1000], ['gk6a', 'Botas: HP e SP %', 0, 100], ['gk7a', 'Capacete: todos os atributos', 0, 100]];
let config = null;   // { now, def, native, edit, kind }
/** A janela cresce com o painel aberto, para os campos e a prévia aparecerem juntos. */
function showConfig(on) {
	$('.fj-config').hidden = !on;
	$('#ForjaWindow').classList.toggle('fj-configuring', on);
	win._host.style.width = on ? '980px' : '';
	if (!on) config = null;
}
async function openConfig() {
	try { const raw = await request('cfg'); config = { ...raw, edit: { ...raw.now }, kind: 'armor1' }; } catch (error) { setMessage(error.message, 'error'); return; }
	drawConfig();
	showConfig(true);
}
const wrong = ([, , low, high], v) => !Number.isInteger(v) || v < low || v > high;
const invalid = () => [...TIER_FIELDS.map(f => [f, SHADOW]), ...LEVEL_FIELDS.map(f => [f, LEVELS]), ...[...GRADE_FIELDS, ...BONUS_FIELDS, ...ENCHANT_FIELDS].map(f => [f, 4]), [REMOVE_FIELD, 1], ...OFFICIAL_FIELDS].some(([f, n]) => Array.from({ length: n }, (_, i) => config.edit[`${f[0]}_${i + 1}`]).some(v => wrong(f, v)));
const changes = () => Object.keys(config.edit).filter(k => config.edit[k] !== config.now[k]);
function field(f, n) {
	const key = `${f[0]}_${n}`, input = el('input', f[3] > 999999 ? 'big' : '');
	Object.assign(input, { type: 'number', min: f[2], max: f[3], value: config.edit[key] });
	const paint = () => { input.classList.toggle('changed', config.edit[key] !== config.now[key]); input.classList.toggle('wrong', wrong(f, config.edit[key])); };
	input.addEventListener('keydown', event => { if (event.key !== 'Escape') event.stopPropagation(); });
	input.addEventListener('input', () => { config.edit[key] = input.value === '' ? NaN : Number(input.value); paint(); drawPreview(); });
	paint();
	return input;
}
function grid(head, rows) {
	const t = el('table'), tr = el('tr');
	tr.append(...head.map(h => el('th', '', h)));
	t.append(tr, ...rows.map(cells => { const r = el('tr'); r.append(...cells.map(c => { const td = el('td'); td.append(c); return td; })); return r; }));
	return t;
}
function drawPreview() {
	const box = $('.fj-preview'), bad = invalid(), n = v => Number.isFinite(v) ? fmt(Math.round(v)) : 'sem limite';
	$('.fj-config-save').disabled = bad || !changes().length;
	$('.fj-config-message').textContent = bad ? 'Corrija os valores em vermelho.' : '';
	if (bad) return;
	$('.fj-grade-preview').replaceChildren(grid(['Grade', 'Tentativas', 'Joias', 'Dust', 'Zeny'], [1, 2, 3, 4].map(g => {
		const c = config.edit, t = tries(Math.min(1000, c[`gbase_${g}`] * 10), c[`ginc_${g}`] * 10);
		return [GRADES[g], `${t.mean.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} (máx. ${n(t.max)})`, ...['gjewel', 'gdust', 'gzeny'].map(k => n(c[`${k}_${g}`] * t.mean))];
	})));
	box.replaceChildren(grid(['Faixa', '1ª tentativa de +10', 'Tentativas até +10', 'Dust até +10', 'Minérios até +10', 'Zeny até +10', 'Dust +10 a +15', 'Minérios +10 a +15', 'Zeny +10 a +15'], TIERS.slice(1).map((label, i) => {
		const tier = i + 1, zeny = config.native[tier === SHADOW ? 'shadow' : config.kind], a = climb(config.edit, tier, 0, 10, zeny), b = tier === SHADOW ? null : climb(config.edit, tier, 10, 15, zeny);
		return [label, pct(step(config.edit, tier, 10).chance), `${n(a.mean)} (máx. ${n(a.max)})`, n(a.dust), n(a.ore), n(a.zeny), ...(b ? [n(b.dust), n(b.ore), n(b.zeny)] : ['não passa de +10', '', ''])];
	})));
}
function drawConfig() {
	const kind = el('select'), pick = el('div', 'fj-pick'), levels = el('details'), summary = el('summary', '', 'Curva por nível de refino (+1 a +20)');
	kind.append(...Object.entries(KINDS).map(([value, text]) => { const o = el('option', '', text); o.value = value; return o; }));
	kind.value = config.kind;
	kind.addEventListener('change', () => { config.kind = kind.value; drawPreview(); });
	pick.append('Zeny da prévia para:', kind, 'Médias; valores ainda não salvos já entram na conta.');
	levels.open = !!$('.fj-config-body details')?.open;
	levels.append(summary, el('p', '', 'Vale para todas as faixas, antes dos percentuais acima. Base 100% é sempre garantida.'),
		grid(['Refino', ...LEVEL_FIELDS.map(f => f[1])], Array.from({ length: LEVELS }, (_, i) => [`+${i + 1}`, ...LEVEL_FIELDS.map(f => field(f, i + 1))])));
	const grades = el('details', 'fj-grades'), bonus = el('details', 'fj-bonus');
	grades.open = !!$('.fj-config-body .fj-grades')?.open;
	grades.append(el('summary', '', 'Grade (D, C, B, A)'), grid(['Grade', ...GRADE_FIELDS.map(f => f[1])], [1, 2, 3, 4].map(g => [GRADES[g], ...GRADE_FIELDS.map(f => field(f, g))])),
		el('h4', '', 'Prévia: gasto médio para subir'), el('div', 'fj-grade-preview'));
	bonus.open = !!$('.fj-config-body .fj-bonus')?.open;
	bonus.append(el('summary', '', 'Bônus de grade do equipamento comum'), el('p', '', 'Total em cada grade. Não muda os itens que já têm grade no jogo. A chance usa o percentual da faixa do item.'),
		grid(['Peça', 'D', 'C', 'B', 'A'], BONUS_FIELDS.map(f => [f[1], ...[1, 2, 3, 4].map(g => field(f, g))])));
	const ench = el('details', 'fj-ench'), remove = el('div', 'fj-pick');
	ench.open = !!$('.fj-config-body .fj-ench')?.open;
	remove.append('Zeny para remover um encantamento:', field(REMOVE_FIELD, 1));
	ench.append(el('summary', '', 'Encantamento'), el('p', '', 'A chance usa o percentual da faixa do item.'),
		grid(['Nível', ...ENCHANT_FIELDS.map(f => f[1])], [1, 2, 3, 4].map(n => [`Nível ${n}`, ...ENCHANT_FIELDS.map(f => field(f, n))])), remove,
		el('h4', '', 'Encantamento oficial, pago com Dust'), grid(['Operação', 'Dust', 'Zeny'], [
			...[1, 2, 3].map(n => [`Escolher o ${n}º`, field(OFFICIAL_FIELDS[0][0], n), field(OFFICIAL_FIELDS[1][0], n)]),
			['Sortear', field(OFFICIAL_FIELDS[2][0], 1), field(OFFICIAL_FIELDS[3][0], 1)],
			['Subir, vezes o nível', field(OFFICIAL_FIELDS[4][0], 1), 'oficial'], ['Remover', '', field(OFFICIAL_FIELDS[5][0], 1)]]),
		el('p', 'fj-note', 'Se o zeny oficial for maior, vale o oficial.'));
	$('.fj-config-body').replaceChildren(
		grid(['Faixa do item', ...TIER_FIELDS.map(f => f[1])], TIERS.slice(1).map((label, i) => [label, ...TIER_FIELDS.map(f => field(f, i + 1))])),
		el('p', 'fj-note', 'Zeny % é sobre a tabela do jogo; Dust % e minérios, sobre a curva abaixo. 100 = sem mudança.'),
		el('h4', '', 'Prévia'), pick, el('div', 'fj-preview'), levels, grades, bonus, ench);
	drawPreview();
}
async function saveConfig() {
	const list = changes().map(k => `${k}=${config.edit[k]}`);
	$('.fj-config-save').disabled = true;
	try {
		for (let i = 0; i < list.length;) {
			let line = list[i++];
			while (i < list.length && line.length + list[i].length < 150) line += `,${list[i++]}`;
			await request(`cfgset ${line}`);
		}
		resetGrades();
		showConfig(false);
		setMessage('Configuração da Forja salva.', 'good');
		refresh();
	} catch (error) {
		try { config.now = (await request('cfg')).now; } catch (_e) { /* mantém o que já tinha */ }
		drawConfig();
		$('.fj-config-message').textContent = error.message;
	}
}

function draw() {
	if (!win.__active) return;
	$('.fj-filter').value = prefs.filter;
	root().querySelectorAll('.fj-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === (['grade', 'enchant', 'shop'].includes(prefs.tab) ? prefs.tab : 'refine')));
	$('.fj-filter').hidden = prefs.tab === 'shop';
	$('.fj-admin').hidden = !data?.admin;
	if (data) { $('.fj-dust').textContent = fmt(data.dust); $('.fj-zeny').textContent = fmt(data.zeny); }
	if (prefs.tab === 'shop') { drawShopList(); drawShop(); return; }
	drawGear();
	if (prefs.tab === 'enchant') drawEnchant(); else drawDetail();
}

win.setTransport = fn => { ask = fn; };
// Tooltip de item com grade: bônus da Forja; null = grade nativa (a descrição do item já mostra).
setEnchantText(enchantText);
setGrade(async id => {
	const r = await request(`bonus ${id}`);
	return r.kind ? r.values.map(v => bonusText(r.kind, v)) : null;
});
win.open = function () { keepOpen = true; if (!this.__active) this.append(); if (!busy) refresh(); };
/** Menu do item (ItemMenu): abre na aba pedida (refine, grade ou enchant) já com o equipamento escolhido. */
const REFUSED = { refine: 'não pode ser refinado', grade: 'não aceita grade, ou já está na A,', enchant: 'não aceita encantamento' };
win.openFor = async function (item, tab = 'refine') {
	keepOpen = true;
	if (!this.__active) this.append();
	if (busy) return;
	prefs.filter = 'all';
	prefs.tab = tab;
	$('.fj-search').value = '';
	await refresh();
	const gear = data?.[tab].find(g => g.index === item.index && g.id === item.ITID);
	if (gear) { picked = gear.uid; setMessage(''); draw(); root().querySelector('.fj-gear .on')?.scrollIntoView({ block: 'nearest' }); }
	else if (data) setMessage(`${itemName(item)} ${REFUSED[tab]} aqui. Veja os limites em "?".`, 'error');
};
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.init = function () {
	// tooltips de monstro e de mapa (#371, #375)
	MobTooltip.delegate(this.getRoot(), '[data-mob]', n => +n.dataset.mob);
	MapTooltip.delegate(this.getRoot(), '[data-map]', n => n.dataset.map);
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.fj-title');
	$('.fj-close').addEventListener('click', () => this.close());
	$('.fj-help').addEventListener('click', () => { $('.fj-help-back').hidden = false; });
	$('.fj-help-done').addEventListener('click', () => { $('.fj-help-back').hidden = true; });
	$('.fj-refresh').addEventListener('click', () => { if (!busy) refresh(); });
	$('.fj-recycle').addEventListener('click', () => UIManager.getComponent('ReciclagemWindow').openTab('gear'));
	root().querySelectorAll('.fj-tabs button').forEach(b => b.addEventListener('click', () => { prefs.tab = b.dataset.tab; prefs.save?.(); draw(); if (prefs.tab === 'shop') askQuote(); else if (prefs.tab === 'enchant' && !busy) refresh(); }));
	$('.fj-confirm-no').addEventListener('click', () => { $('.fj-confirm').hidden = true; });
	$('.fj-confirm-yes').addEventListener('click', () => { $('.fj-confirm').hidden = true; onYes?.(); });
	$('.fj-pay-no').addEventListener('click', () => { $('.fj-pay').hidden = true; });
	$('.fj-admin').addEventListener('click', openConfig);
	$('.fj-config-cancel').addEventListener('click', () => showConfig(false));
	$('.fj-config-default').addEventListener('click', () => { config.edit = { ...config.def }; drawConfig(); });
	$('.fj-config-save').addEventListener('click', saveConfig);
	$('.fj-source-done').addEventListener('click', closeSource);
	$('.fj-source-back').addEventListener('click', () => { trail.pop(); openSource(trail.at(-1), true); });
	$('.fj-search').addEventListener('input', () => prefs.tab === 'shop' ? drawShopList() : drawGear());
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
	else if (!$('.fj-confirm').hidden) $('.fj-confirm').hidden = true;
	else if (!$('.fj-pay').hidden) $('.fj-pay').hidden = true;
	else if (!$('.fj-source').hidden) closeSource();
	else if (!$('.fj-config').hidden) showConfig(false);
	else this.close();
	return false;
};
win.onRemove = function () {
	keyControl?.cancel?.();
	clearTimeout(timer); timer = null;
	root().querySelectorAll('.fj-over').forEach(o => { o.hidden = true; });
	trail = [];
	showConfig(false);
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
globalThis.__forjaWindow = win;
export const forjaIcon = UIManager.addComponent(icon);
forjaIcon.hotkey = () => hotkey; // tecla mostrada no botão da HUD (HudButtonDock)
export default UIManager.addComponent(win);
