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
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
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
prefs.kafra ??= true;     // #765: materiais das 20 páginas da Kafra entram na conta
prefs.first ??= 'bag';    // de onde sai primeiro: 'bag' ou 'kafra'
prefs.mode ??= 'once';    // detalhe: 'once' (uma vez) ou 'auto' (#767)
prefs.fx ??= 'full';      // efeito na bancada (#766): full, low, off
prefs.auto = { goalOn: true, triesOn: false, tries: 20, firstOn: false, capOn: false, cap: 10000000, resOn: false, res: 5000000, fast: false, ...(prefs.auto || {}) };
/** Origem do material no protocolo: 0 só a mochila, 1 mochila e depois Kafra, 2 Kafra e depois mochila. */
const src = () => prefs.kafra ? (prefs.first === 'kafra' ? 2 : 1) : 0;
let ask = null, keepOpen = false, keyControl = null, busy = false, epoch = 0, dirty = false, timer = null, hookedUI = null;
let data = null, picked = '';
let buy = { id: 0, way: 0, n: 1, quote: null };   // aba Materiais; chain (comprar o que faltar) fica em prefs
let log = [];   // tentativas desta sessão, as mais novas primeiro

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
const fmt = n => Number(n || 0).toLocaleString('pt-BR');
const plain = id => ({ ITID: id, IsIdentified: 1 });
/** Rodapé e, se for resultado de ação (tom), aviso no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela"). */
function setMessage(text, tone = '') { const box = $('.fj-message'); box.textContent = text; box.className = `fj-message ${tone}`; UiTheme.winResult(win, text, tone); }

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
		const raw = await request(`list ${src()}`);
		raw.shop = await request(`shop ${src()}`);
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
	fx('charge');
	const name = itemName(plain(gear.id));
	let shown = null;   // efeito depois de redesenhar: a bancada nova já mostra o nível novo
	try {
		const follow = gear.real && followLock(gear.real);
		const r = await request(`${gear.grade ? 'gtry' : 'try'} ${gear.uid} ${gear.id} ${gear.refine} ${gear.failures} ${gear.chance} ${gear.dust} ${gear.zeny} ${gear.ores}${gear.grade ? ` ${gear.tier}` : ''} ${src()}`);
		shown = r.hit ? milestone(gear.grade ? 'g' : 'r', gear.grade ? r.grade : r.refine) : { inc: gear.inc };
		if (r.hit && follow) {
			await new Promise(done => setTimeout(done, 80));   // o item volta para a mochila ou para o corpo
			const now = gear.equip ? worn(gear.index) || bag(gear.index) : bag(gear.index);
			if (now) follow(now);
		}
		const got = gear.grade ? `grade ${GRADES[r.grade]}` : `+${r.refine}`;
		log.unshift({ uid: gear.uid, grade: gear.grade, hit: r.hit, text: r.hit ? `${name} subiu para ${got} (${pct(gear.chance)})` : `${name}: falhou em ${goal(gear)} (${pct(gear.chance)})` });
		log = log.slice(0, 200);
		setMessage(r.hit ? `Sucesso! ${name} agora é ${got}.${gear.grade ? ' O refino voltou para +0.' : ''}` : 'Falhou. O item está intacto e a próxima chance aumentou.', r.hit ? 'good' : 'warn');
	} catch (error) { setMessage(error.message, 'error'); }
	busy = false;
	if (win.__active) await refresh();
	celebrate(shown);
}
/** Marco que merece o efeito grande: +10, +15, +20, grade A e encantamento nível 4. */
function milestone(kind, now) {
	const big = kind === 'r' ? [10, 15, 20].includes(now) : now === 4;
	return { hit: true, big, title: kind === 'r' ? `+${now}` : kind === 'g' ? `Grade ${GRADES[now]}` : `Nível ${now}` };
}
/** Efeito do resultado de uma tentativa manual, já na bancada redesenhada. */
function celebrate(shown) {
	if (!shown || !win.__active) return;
	if (shown.hit) fx(shown.big ? 'big' : 'ok', { title: shown.title, sub: 'Sucesso!' });
	else fx('bad', { float: `+${pct(shown.inc)}` });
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
	let shown = null;
	if (line && encFocus === line.line) fx('charge');
	try {
		const follow = gear.real && followLock(gear.real);
		const r = await request(line ? `etry ${head} ${line.line} ${target} ${line.failures} ${line.chance} ${line.dust} ${line.zeny}` : `erem ${head} ${data.ench.remove}`);
		if (line && encFocus === line.line) shown = r.hit ? milestone('e', target) : { inc: line.inc };
		if (r.hit && follow) {
			await new Promise(done => setTimeout(done, 80));   // o item volta para a mochila ou para o corpo
			const now = gear.equip ? worn(gear.index) || bag(gear.index) : bag(gear.index);
			if (now) follow(now);
		}
		const what = line ? ENCHANTS[line.line][2][target - 1] : ENCHANTS[old.line][0];
		setMessage(!line ? `Removido: ${what}.` : r.hit ? `Encantado: ${what}.` : 'Falhou. Nada foi perdido na peça e a próxima chance aumentou.', r.hit || !line ? 'good' : 'warn');
	} catch (error) { setMessage(error.message, 'error'); }
	busy = false;
	if (win.__active) await refresh();
	celebrate(shown);
}
function drawEnchant() {
	const gear = current(), box = $('.fj-right');
	if (gear?.official) { drawOfficial(gear); return; }
	if (gear && encFocus !== null) {   // uma linha aberta na bancada: tentar com efeito ou no automático
		const l = gear.lines.find(x => x.line === encFocus);
		if (l) { drawEnchantFocus(gear, l); return; }
		encFocus = null;
	}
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
		if ((l.now && !max && !locked) || (!l.now && room && gear.level)) {
			const b = add('Automático', () => { encFocus = l.line; prefs.mode = 'auto'; prefs.save?.(); draw(); }, false);
			b.title = 'Abre na bancada: tentar com efeito, ou várias vezes até o nível escolhido';
		}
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
		const raw = await request(`oget ${gear.uid} ${src()}`);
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
		const r = await request(`${verb} ${gear.uid} ${gear.id} ${gear.cards.join('.')} ${rest.join(' ')}${verb === 'otry' ? ` ${src()}` : ''}`);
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
			const until = btn('Sortear até sair…', () => { offAuto = offAuto?.group === g.id && offAuto.uid === gear.uid ? null : { group: g.id, uid: gear.uid, picks: new Set(), max: 10, pay: 'd', filter: '', log: [], sum: '' }; armed = false; drawOfficial(gear); });
			until.disabled = busy || !g.ok;
			until.title = 'Sorteia, remove e sorteia de novo até sair um dos resultados marcados (modo automático)';
			row.append(info, b, until);
			out.push(row);
			if (offAuto?.group === g.id && offAuto.uid === gear.uid) out.push(officialAuto(gear, g));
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

// ---------------------------------------------------------------- sortear até sair (#767, encantamento oficial)
/** O sorteio preenche a próxima posição vazia: para tentar de novo, a janela remove o último e sorteia outra vez. */
let offAuto = null;   // { group, uid, picks, max, pay, filter, active, stop, log, n, got, win, sum }
function officialAuto(gear, g) {
	const o = offAuto, box = el('div', 'fj-auto'), total = g.pool.reduce((n, p) => n + p[1], 0) || 1, roll = g.roll;
	const want = g.pool.filter(p => o.picks.has(p[0])).reduce((n, p) => n + p[1], 0) / total;
	const st = el('div', 'fj-stage'), big = el('div', 'fj-big'), next = el('div', 'fj-next'), chance = el('div', 'fj-chance'), meter = el('span', 'fj-meter'), fill = el('i'), note = el('div', 'fj-note');
	big.append(ItemSlot.create(gear.item));
	next.append(el('span', '', 'Sorteio'), el('i', '', '→'), el('span', 'roll', o.got ? itemName(plain(o.got)) : '?'));
	fill.style.width = `${Math.min(100, want * 100)}%`;
	meter.append(fill);
	chance.append(el('b', '', `${(want * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`), meter);
	for (const text of [`Aceita ${fmt(o.picks.size)} de ${fmt(g.pool.length)} resultados`, 'Se não servir, remove o último e sorteia de novo', '']) { const s = el('span', '', text); s.title = text; note.append(s); }
	st.append(big, next, chance, note, el('div', 'fj-fxl'));
	box.append(st);
	if (o.active || o.sum) {
		const head = el('div', 'top');
		head.append(el('span', '', o.active ? `Volta ${fmt(o.n || 0)} de no máximo ${fmt(o.max)}` : ''));
		if (o.active) { const stop = btn('Parar', () => { o.stop = true; stop.disabled = true; stop.textContent = 'Parando…'; }); stop.classList.add('ui-btn', 'danger'); head.append(stop); }
		const run = el('div', 'fj-run'), list = el('div', 'fj-alog');
		run.append(head);
		box.append(run);
		if (o.sum) box.append(el('div', 'fj-sum', o.sum));
		list.append(...o.log.slice(0, 60).map(l => { const d = el('div', l.hit ? 'g' : 'x'); d.append(el('b', '', l.hit ? '✓' : '✗'), el('span', '', l.text)); return d; }));
		box.append(list);
		if (!o.active) box.append(btn('Configurar de novo', () => { o.sum = ''; o.log = []; o.got = 0; drawOfficial(current()); }));
		return box;
	}
	const chips = el('div', 'fj-chips'), paint = () => {
		const text = o.filter.toLowerCase();
		chips.replaceChildren(...[...g.pool].sort((x, y) => y[1] - x[1]).filter(([id]) => !text || `${itemName(plain(id))} ${effectText(id)}`.toLowerCase().includes(text)).map(([id, w]) => {
			const b = btn(itemName(plain(id)), () => { if (o.picks.has(id)) o.picks.delete(id); else o.picks.add(id); drawOfficial(current()); });
			b.classList.toggle('on', o.picks.has(id));
			b.title = `${(w / total * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% por sorteio\n${effectText(id)}`;
			return b;
		}));
	};
	box.append(el('div', 'fj-sec', 'Sortear até sair um destes (marque um ou mais)'));
	if (g.pool.length > 12) {
		const input = el('input', 'fj-filter-official');
		Object.assign(input, { type: 'search', placeholder: 'Filtrar pelo nome ou efeito (em inglês)', value: o.filter });
		input.addEventListener('keydown', event => { if (event.key !== 'Escape') event.stopPropagation(); });
		input.addEventListener('input', () => { o.filter = input.value; paint(); });
		box.append(UiTheme.search(input));
	}
	paint();
	const cond = el('div', 'fj-cond'), max = el('input'), pay = el('select'), times = el('label');
	Object.assign(max, { type: 'number', min: 1, max: 100, value: o.max });
	max.addEventListener('keydown', event => { if (event.key !== 'Escape') event.stopPropagation(); });
	max.addEventListener('change', () => { o.max = Math.max(1, Math.min(100, Math.floor(Number(max.value) || 1))); drawOfficial(current()); });
	times.append('No máximo ', max, ' voltas');
	for (const [value, text] of [['d', `Dust: ${fmt(roll[4])} + ${fmt(roll[5])} zeny`], ['m', `Materiais + ${fmt(roll[2])} zeny`]]) { const op = el('option', '', text); op.value = value; pay.append(op); }
	pay.value = o.pay;
	pay.addEventListener('change', () => { o.pay = pay.value; drawOfficial(current()); });
	const payLabel = el('label');
	payLabel.append('Pagar com ', pay);
	const lock = el('label', 'lock', 'Parar quando acabar Dust, zeny ou material');
	lock.title = 'Sempre ligado: nunca compra nada';
	cond.append(times, payLabel, lock);
	const each = o.pay === 'd' ? roll[5] : roll[2], dust = o.pay === 'd' ? roll[4] : 0, sure = 1 - Math.pow(1 - want, o.max);
	const est = el('div', 'fj-est');
	est.append(el('div', '', o.picks.size ? `Chance de sair um dos marcados: ${(want * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% por sorteio; em ${fmt(o.max)} voltas, ${(sure * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%.` : 'Marque pelo menos um resultado.'),
		el('div', '', `No pior caso gasta ${fmt(each * o.max + off.raw.remove * (o.max - 1))} zeny${dust ? ` e ${fmt(dust * o.max)} Dust` : ' e os materiais de cada sorteio'} (cada remoção custa ${fmt(off.raw.remove)} zeny).`),
		el('div', 'dim', 'Nunca compra nada. Sem sair nenhum, fica o último sorteado.'));
	const go = el('button', `fj-go${armed ? ' armed' : ''}`, armed ? 'Clique de novo para começar' : 'Iniciar');
	go.disabled = busy || !o.picks.size || !g.ok;
	go.addEventListener('click', () => {
		if (!armed) { armed = true; go.classList.add('armed'); go.textContent = 'Clique de novo para começar'; setTimeout(() => { if (armed && go.isConnected) { armed = false; go.classList.remove('armed'); go.textContent = 'Iniciar'; } }, 4000); return; }
		armed = false;
		offRun(gear, g);
	});
	box.append(chips, cond, go, est);
	return box;
}
async function offRun(gear, g) {
	const o = offAuto, roll = g.roll, dust = o.pay === 'd' ? roll[4] : 0, zeny = o.pay === 'd' ? roll[5] : roll[2];
	Object.assign(o, { active: true, stop: false, log: [], n: 0, got: 0, win: 0, sum: '' });
	busy = true;
	drawOfficial(gear);
	let cards = gear.cards.join('.'), why = '';
	for (let i = 1; i <= o.max; i++) {
		if (o.stop) { why = 'você parou.'; break; }
		let r;
		try { r = await request(`otry ${gear.uid} ${gear.id} ${cards} ${g.id} r 0 ${o.pay} ${dust} ${zeny} ${src()}`); } catch (error) { why = error.message; break; }
		cards = r.cards; o.got = r.got; o.n = i;
		const hit = o.picks.has(r.got);
		o.log.unshift({ hit, text: `${i}ª volta: ${itemName(plain(r.got))}` });
		drawOfficial(gear);
		if (hit) { o.win = r.got; fx('big', { title: itemName(plain(r.got)), sub: `Saiu na ${i}ª volta` }); break; }
		fx('bad', { small: true });
		if (i === o.max) { why = `nenhum dos marcados em ${fmt(i)} voltas; ficou ${itemName(plain(r.got))}.`; break; }
		await sleep(prefs.auto.fast ? 0 : 400);
		try { cards = (await request(`orem ${gear.uid} ${gear.id} ${cards} ${g.id} ${off.raw.remove}`)).cards; } catch (error) { why = error.message; break; }
	}
	o.active = false;
	o.sum = o.win ? `Saiu ${itemName(plain(o.win))} na ${fmt(o.n)}ª volta.` : `Parou: ${why}`;
	busy = false;
	setMessage(o.sum, o.win ? 'good' : 'warn');
	if (o.win) await sleep(1400);
	await refresh();
}

// ---------------------------------------------------------------- tamanho e divisória (#764)
/** Tamanho: largura no host, altura no #ForjaWindow; 0 = padrão (o do CSS). A lista guarda a largura (prefs.left). */
const SIZE = { minW: 780, minH: 560, left: 330, minLeft: 240, minRight: 380 };
function applySize(w, h) {
	const box = $('#ForjaWindow');
	win._host.style.width = w ? `${Math.max(SIZE.minW, Math.min(window.innerWidth - 20, w))}px` : '';
	box.style.height = h ? `${Math.max(SIZE.minH, Math.min(window.innerHeight - 20, h))}px` : '';
	applySplit();
}
function applySplit() {
	const main = $('.fj-main'), width = main.clientWidth - 24 - 10;
	const left = !prefs.left ? 0 : main.clientWidth ? Math.max(SIZE.minLeft, Math.min(width - SIZE.minRight, prefs.left)) : prefs.left;   // sem largura ainda: vale o salvo
	if (left) main.style.setProperty('--fj-left', `${left}px`); else main.style.removeProperty('--fj-left');
}
/** Arraste com ponteiro (mouse, dedo e caneta), corrigido pela escala da HUD. */
function dragWith(handle, start, move, end) {
	handle.addEventListener('pointerdown', event => {
		if (event.button !== 0) return;
		event.preventDefault(); event.stopPropagation();
		const scale = win._host.getBoundingClientRect().width / win._host.offsetWidth || 1, sx = event.clientX, sy = event.clientY, s0 = start();
		try { handle.setPointerCapture(event.pointerId); } catch (_e) { /* ponteiro sintético */ }
		$('#ForjaWindow').classList.add('fj-resizing');
		const onMove = ev => move(s0, (ev.clientX - sx) / scale, (ev.clientY - sy) / scale);
		const up = () => {
			handle.removeEventListener('pointermove', onMove); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up);
			$('#ForjaWindow').classList.remove('fj-resizing');
			end(); prefs.save?.();
		};
		handle.addEventListener('pointermove', onMove); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
	});
}
function initResize() {
	const box = $('#ForjaWindow'), split = $('.fj-split');
	root().querySelectorAll('.fj-rs').forEach(handle => {
		const dx = handle.dataset.d.includes('e'), dy = handle.dataset.d.includes('s');
		dragWith(handle, () => ({ w: win._host.offsetWidth, h: box.offsetHeight }),
			(s0, x, y) => applySize(dx ? s0.w + x : (prefs.w ? s0.w : 0), dy ? s0.h + y : (prefs.h ? s0.h : 0)),
			() => { if (dx) prefs.w = win._host.offsetWidth; if (dy) prefs.h = box.offsetHeight; });
		handle.addEventListener('dblclick', () => { prefs.w = 0; prefs.h = 0; prefs.save?.(); applySize(0, 0); });
	});
	// a lista mantém a largura: só o detalhe acompanha o tamanho da janela
	dragWith(split, () => $('.fj-left').offsetWidth, (left, x) => { prefs.left = Math.round(left + x); applySplit(); split.classList.add('drag'); }, () => split.classList.remove('drag'));
	split.addEventListener('dblclick', () => { prefs.left = 0; prefs.save?.(); applySplit(); });
}

// ---------------------------------------------------------------- desenho
function drawGear() {
	const text = $('.fj-search').value.trim().toLowerCase();
	const rows = gears().filter(g => (prefs.filter === 'all' || (prefs.filter === 'worn' && g.equip) || (prefs.filter === 'bag' && !g.equip) || (prefs.filter === 'count' && g.failures))
		&& (!text || itemName(g.item).toLowerCase().includes(text)));
	const top = $('.fj-gear').scrollTop;
	const enchanting = prefs.tab === 'enchant';
	$('.fj-gear').replaceChildren(...(rows.length ? rows.map(g => {
		const row = el(queue && !enchanting ? 'div' : 'button', `fj-row${g.uid === picked ? ' on' : ''}`), name = el('div', 'fj-name', itemName(g.item));   // com a Fila, a caixinha não pode ficar dentro de um botão
		if (enchanting) name.append(el('small', '', `${g.equip ? 'Vestido · ' : ''}${g.official ? `Oficial: ${officialCount(g)}` : g.level ? `Grade ${GRADES[g.level]}` : 'Sem grade'}${g.own.map(l => ` · ${ENCHANTS[l.line][2][l.now - 1]}`).join('')}${g.locked ? ' · travado' : ''}`));
		else name.append(el('small', '', `${g.equip ? 'Vestido · ' : ''}${g.grade ? `+${g.refine}, ${GRADES[g.tier]} → ${goal(g)}` : `+${g.refine} → +${g.refine + 1}`}: ${g.refine < g.min ? `precisa de +${g.min}` : pct(g.chance)}${g.failures ? ` (${fmt(g.failures)} ${g.failures === 1 ? 'falha' : 'falhas'})` : ''}${g.locked ? ' · travado' : ''}`));
		row.append(ItemSlot.create(g.item), name);
		if (queue && !enchanting) {   // Fila (#767): marcar vários para o automático
			const box = el('input', 'fj-pickq');
			box.type = 'checkbox'; box.checked = picks.has(g.uid); box.title = 'Pôr na fila do automático';
			box.addEventListener('click', event => { event.stopPropagation(); if (box.checked) picks.add(g.uid); else picks.delete(g.uid); drawDetail(); });
			row.append(box);
		}
		row.classList.toggle('run', !!run?.active && run.uid === g.uid);
		row.addEventListener('click', () => { if (run?.active) return; picked = g.uid; encFocus = null; armed = false; draw(); });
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
	if (prefs.tab === 'enchant' || prefs.tab === 'shop') return;
	const gear = current(), box = $('.fj-right');
	if (!gear) { box.replaceChildren(el('div', 'fj-empty', 'Escolha um equipamento à esquerda. Aqui o refino nunca quebra nem reduz.')); return; }
	const t = trackOf(gear), out = [headOf(gear), stage(t)];
	if (gear.grade) out.push(gainBox(gear));
	out.push(...costTable(t), modeBar(t), prefs.mode === 'auto' ? autoPanel(t) : onceButton(t, () => gear.grade ? askGrade(gear) : refine()));
	const mine = log.filter(l => l.uid === gear.uid && l.grade === gear.grade).slice(0, 30);
	if (mine.length && prefs.mode !== 'auto') {
		const list = el('div', 'fj-log');
		list.append(...mine.map(l => el('div', l.hit ? 'good' : '', l.text)));
		out.push(list);
	}
	const top = box.scrollTop;
	box.replaceChildren(...out);
	box.scrollTop = top;
	paintEstimate();
}

// ---------------------------------------------------------------- bancada, custos e automático (épico 52)
let encFocus = null;        // linha de encantamento aberta na bancada
let queue = false;          // Fila ligada (#767)
const picks = new Set();    // uids marcados na fila
let armed = false;          // 1º clique em Iniciar
let run = null;             // automático em andamento ou o último resumo
const AUTO_BATCH = 20;      // mesmo valor do forge.cpp
const sleep = ms => new Promise(done => setTimeout(done, ms));
const fxMode = () => prefs.fx === 'full' && globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'low' : prefs.fx;
const kafraOf = id => { const pages = (prefs.kafra && data?.kafra?.[id]) || []; return { pages, total: pages.reduce((n, [, q]) => n + q, 0) }; };
const haveOf = id => (data?.ore[id] || 0) + kafraOf(id).total;
const pagesText = pages => pages.map(([p, n]) => `p.${p} ×${fmt(n)}`).join(' · ');
const fromText = from => from.map(([p, n]) => `${fmt(n)} ${p ? `da Kafra p.${p}` : 'da mochila'}`).join(', ');
const capOf = gear => gear.band === SHADOW ? 10 : 20;

/** O que se tenta agora: refino, grade ou uma linha de encantamento. */
function trackOf(gear) {
	const base = { gear, chance: gear.chance, inc: gear.inc, failures: gear.failures, ore: gear.ore, ores: gear.ores, zeny: gear.zeny, dust: gear.dust };
	return gear.grade ? { ...base, kind: 'g', from: GRADES[gear.tier], to: GRADES[gear.tier + 1], cur: gear.tier, min: gear.min }
		: { ...base, kind: 'r', from: `+${gear.refine}`, to: `+${gear.refine + 1}`, cur: gear.refine, min: 0 };
}
function enchantTrack(gear, l) {
	return { kind: 'e', gear, line: l, from: l.now ? `Nível ${l.now}` : 'Nova', to: `Nível ${l.now + 1}`, cur: l.now, chance: l.chance, inc: l.inc, failures: l.failures, ore: 0, ores: 0, zeny: l.zeny, dust: l.dust, min: 0 };
}
const keyOf = t => `${t.kind}:${t.gear.uid}:${t.line?.line ?? ''}`;

function headOf(gear) {
	const head = el('div', 'fj-head'), title = el('h3');
	title.append(ItemSlot.create(gear.item), el('span', '', itemName(gear.item)));
	head.append(title);
	if (gear.equip) head.append(el('span', 'fj-tag', 'Vestido'));
	if (gear.locked) head.append(el('span', 'fj-tag', 'Travado'));
	return head;
}
/** Bancada (#766): ícone grande, de → para, chance e três linhas de altura fixa (texto novo não empurra nada). */
function stage(t) {
	const box = el('div', 'fj-stage'), big = el('div', 'fj-big'), next = el('div', 'fj-next'), chance = el('div', 'fj-chance'), meter = el('span', 'fj-meter'), fill = el('i'), more = el('u'), note = el('div', 'fj-note');
	big.append(ItemSlot.create(t.gear.item));
	next.append(el('span', '', t.from), el('i', '', '→'), el('span', 'roll', t.to));
	fill.style.width = `${Math.min(1000, t.chance) / 10}%`;
	more.style.left = fill.style.width;
	more.style.width = `${(Math.min(1000, t.chance + t.inc) - Math.min(1000, t.chance)) / 10}%`;
	more.title = 'Quanto a próxima falha soma';
	meter.append(fill, more);
	chance.append(el('b', '', pct(t.chance)), meter);
	const left = t.chance >= 1000 ? 0 : t.inc ? Math.ceil((1000 - t.chance) / t.inc) + 1 : 0;
	const band = t.kind === 'r' || (t.kind === 'g' && t.gear.kind) ? `Faixa ${TIERS[t.gear.band]} · ` : '';
	const l1 = t.kind === 'e' ? `${ENCHANTS[t.line.line][0]} · cada falha soma ${pct(t.inc)}` : `${band}cada falha soma ${pct(t.inc)}`;
	const l2 = t.chance >= 1000 ? 'Sucesso garantido' : `${t.failures ? `${fmt(t.failures)} ${t.failures === 1 ? 'falha acumulada' : 'falhas acumuladas'} · ` : ''}${left ? `no máximo mais ${fmt(left)} tentativas` : 'sem garantia'}`;
	const [l3, tone] = t.kind === 'g' ? (t.gear.refine < t.min ? [`Esta grade exige refino +${t.min}; o item está +${t.gear.refine}.`, 'bad'] : ['Se subir de grade, o refino volta para +0.', 'warn'])
		: t.kind === 'e' && t.cur + 1 > t.gear.level ? [`Precisa de grade ${GRADES[t.cur + 1]}.`, 'bad'] : ['', ''];
	for (const [text, cls] of [[l1, ''], [l2, ''], [l3, tone]]) { const line = el('span', cls, text); line.title = text; note.append(line); }
	box.append(big, next, chance, note, el('div', 'fj-fxl'));
	return box;
}
/** Efeito na bancada: charge, ok, big (marco ou fim do automático) e bad. `small`: versão curta do automático. */
function fx(kind, opts = {}) {
	const box = win.__active && root().querySelector('.fj-stage'), mode = opts.small && fxMode() === 'full' ? 'low' : fxMode();
	if (!box || mode === 'off') return;
	const big = box.querySelector('.fj-big'), layer = box.querySelector('.fj-fxl');
	const again = (node, cls) => { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); };
	const add = (cls, style = '', text = null) => {
		const node = el(text === null ? 'i' : 'div', cls);
		if (style) node.style.cssText = style;
		if (text !== null) node.append(...text);
		node.addEventListener('animationend', () => node.remove(), { once: true });
		layer.append(node);
		return node;
	};
	if (kind === 'charge') { again(big, 'charge'); return; }
	if (kind === 'bad') {
		again(big, 'shake'); again(box, 'pulse-bad');
		if (mode === 'full') for (let i = 0; i < 3; i++) add('smoke', `--dx:${(i - 1) * 18}px;animation-delay:${i * 0.08}s`);
		const m = box.querySelector('.fj-meter');
		if (opts.float && m) add('float', `left:${m.offsetLeft + m.offsetWidth / 2}px;top:${m.offsetTop - 10}px`, [opts.float]);
		return;
	}
	again(box, 'pulse-ok'); again(big, 'shine');
	const roll = box.querySelector('.roll');
	if (roll) again(roll, 'go');
	const n = mode === 'low' ? 6 : kind === 'big' ? 34 : 18;
	if (mode !== 'low') add('ring');
	const colors = ['var(--ui-gold)', 'var(--ui-ok)', 'var(--ui-tx)'];
	for (let i = 0; i < n; i++) {
		const a = Math.random() * Math.PI * 2, d = (kind === 'big' ? 110 : 70) + Math.random() * 70;
		add('spark', `--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d * 0.7}px;--t:${0.7 + Math.random() * 0.6}s;--c:${colors[i % 3]}`);
	}
	if (kind === 'big' && mode === 'full') {
		add('beam');
		add('banner', '', [opts.title || '', el('small', '', opts.sub || '')]);
	}
}

/** Custos (#765): o que precisa e quanto há na mochila e na Kafra, com a chave e a ordem de onde sai. */
function costTable(t) {
	const sec = el('div', 'fj-sec'), table = el('table', 'fj-ctab'), head = el('tr');
	sec.append(el('span', '', 'Custo por tentativa'), el('span', 'grow'));
	if (t.ores) sec.append(kafraSwitch(), firstSeg());
	head.append(...['Material', 'Precisa', 'Mochila', 'Kafra'].map(h => el('th', '', h)));
	table.append(head);
	const row = cells => { const tr = el('tr'); tr.append(...cells); table.append(tr); return tr; };
	if (t.ores) {
		const bag = data.ore[t.ore] || 0, k = kafraOf(t.ore), lack = bag + k.total < t.ores, name = el('td'), label = el('span', '', itemName(plain(t.ore))), box = el('div', 'mat');
		const where = prefs.first === 'kafra' && k.total >= t.ores ? `sai da Kafra p.${k.pages[0][0]}` : bag >= t.ores ? 'sai da mochila' : bag ? 'sai da mochila e da Kafra' : `sai da Kafra p.${k.pages[0]?.[0]}`;
		label.append(el('small', lack ? 'lack' : '', lack ? `falta ${fmt(t.ores - bag - k.total)}` : where));
		box.append(ItemSlot.create(plain(t.ore)), label);
		name.append(box);
		const kafra = el('td', prefs.kafra ? 'k' : 'off', prefs.kafra ? fmt(k.total) : '—');
		if (prefs.kafra && k.pages.length) kafra.append(el('small', '', pagesText(k.pages)));
		kafra.title = prefs.kafra ? 'Soma das 20 páginas da Kafra' : 'Ligue "Usar a Kafra" para contar o armazém';
		row([name, el('td', '', fmt(t.ores)), el('td', bag ? '' : 'off', fmt(bag)), kafra]);
		const acts = el('td', 'acts'), bar = el('div', 'fj-acts');
		acts.colSpan = 4;
		if (lack && waysOf(t.ore).length) bar.append(btn('Comprar', () => openShop(t.ore, Math.max(1, t.ores - bag - k.total))));
		bar.append(btn('Como conseguir?', () => openSource(t.ore)));
		acts.append(bar);
		row([acts]);
	}
	row([el('td', '', 'Zeny'), el('td', '', fmt(t.zeny)), el('td', data.zeny >= t.zeny ? 'ok' : 'lack', fmt(data.zeny)), el('td', 'off', '—')]);
	if (t.dust) row([el('td', '', 'Essence Dust'), el('td', '', fmt(t.dust)), el('td', data.dust >= t.dust ? 'ok' : 'lack', fmt(data.dust)), el('td', 'off', '—')]);
	return [sec, table];
}
function kafraSwitch() {
	const label = el('label', 'ui-switch'), box = el('input');
	box.type = 'checkbox'; box.checked = !!prefs.kafra;
	label.title = 'Conta e gasta o que está nas 20 páginas da Kafra, sem retirar antes';
	label.append(box, el('i'), 'Usar a Kafra');
	box.addEventListener('change', () => { prefs.kafra = box.checked; prefs.save?.(); armed = false; if (!busy) refresh(); });
	return label;
}
function firstSeg() {
	const seg = el('span', 'ui-seg');
	seg.title = 'De onde sai primeiro';
	for (const [value, text] of [['bag', 'Mochila primeiro'], ['kafra', 'Kafra primeiro']]) {
		const b = btn(text, () => { prefs.first = value; prefs.save?.(); draw(); });
		b.classList.toggle('on', prefs.first === value);
		b.disabled = !prefs.kafra && value === 'kafra';
		seg.append(b);
	}
	return seg;
}
function modeBar(t) {
	const bar = el('div', 'fj-mode'), seg = el('span', 'ui-seg');
	for (const [value, text] of [['once', 'Uma vez'], ['auto', 'Automático']]) {
		const b = btn(text, () => { prefs.mode = value; prefs.save?.(); armed = false; draw(); });
		b.classList.toggle('on', prefs.mode === value);
		b.disabled = !!run?.active;
		seg.append(b);
	}
	bar.append(seg);
	if (queue && t.kind !== 'e') bar.append(el('small', '', `Fila: ${fmt(picks.size)} ${picks.size === 1 ? 'item marcado' : 'itens marcados'}`));
	return bar;
}
function onceButton(t, go) {
	const lack = (t.ores && haveOf(t.ore) < t.ores) || data.zeny < t.zeny || data.dust < t.dust || (t.kind === 'g' && t.gear.refine < t.min) || (t.kind === 'e' && t.cur + 1 > t.gear.level);
	const text = t.kind === 'r' ? `Refinar para ${t.to}` : t.kind === 'g' ? `Tentar grade ${t.to}` : t.cur ? `Subir para o nível ${t.cur + 1}` : 'Encantar';
	const button = el('button', 'fj-go', busy ? 'Tentando…' : lack ? 'Falta material, zeny ou Dust' : text);
	button.disabled = busy || lack;
	button.addEventListener('click', go);
	return button;
}

// ---------------------------------------------------------------- modo automático (#767)
/** Alvo escolhido; volta ao padrão quando deixa de valer para o item. */
const goals = new Map();   // keyOf(t) -> alvo
function goalOf(t) {
	if (t.kind === 'g') return t.cur + 1;
	const top = t.kind === 'e' ? Math.min(4, t.gear.level) : capOf(t.gear), low = t.cur + 1, saved = goals.get(keyOf(t));
	if (saved >= low && saved <= top) return saved;
	return t.kind === 'e' ? Math.min(top, low) : Math.min(top, t.cur < 10 ? 10 : low);
}
function autoPanel(t) {
	const box = el('div', 'fj-auto');
	if (run && (run.key === keyOf(t) || (run.kind === t.kind && run.uids?.includes(t.gear.uid))) && (run.active || run.sum)) { box.append(...runView()); return box; }
	const a = prefs.auto, cond = el('div', 'fj-cond');
	const changed = () => { armed = false; prefs.save?.(); paintEstimate(); const go = box.querySelector('.fj-go'); if (go) { go.classList.remove('armed'); go.textContent = 'Iniciar automático'; } };
	const check = (key, ...rest) => {
		const label = el('label'), c = el('input');
		c.type = 'checkbox'; c.checked = !!a[key];
		c.addEventListener('change', () => { a[key] = c.checked; changed(); });
		label.append(c, ...rest);
		return label;
	};
	const num = key => {
		const input = el('input');
		Object.assign(input, { type: 'number', min: 1, value: a[key] });
		input.addEventListener('keydown', event => { if (event.key !== 'Escape') event.stopPropagation(); });
		input.addEventListener('change', () => { a[key] = Math.max(1, Math.floor(Number(input.value) || 1)); input.value = a[key]; changed(); });
		return input;
	};
	if (t.kind === 'g') {
		const lock = el('label', 'lock', `Até subir para a grade ${t.to} (uma por vez)`);
		lock.title = 'Subir de grade volta o refino para +0: a grade seguinte pede refinar de novo';
		cond.append(lock);
	} else {
		const select = el('select'), top = t.kind === 'e' ? Math.min(4, t.gear.level) : capOf(t.gear);
		for (let n = t.cur + 1; n <= top; n++) { const o = el('option', '', t.kind === 'e' ? `nível ${n}` : `+${n}`); o.value = n; select.append(o); }
		select.value = goalOf(t);
		select.addEventListener('change', () => { goals.set(keyOf(t), Number(select.value)); changed(); });
		cond.append(check('goalOn', 'Até chegar a ', select));
	}
	const lock = el('label', 'lock', 'Parar quando acabar o material');
	lock.title = 'Sempre ligado: o automático nunca compra';
	const fast = el('label', 'ui-switch full'), fastBox = el('input');
	fastBox.type = 'checkbox'; fastBox.checked = !!a.fast;
	fastBox.addEventListener('change', () => { a.fast = fastBox.checked; prefs.save?.(); });
	fast.append(fastBox, el('i'), 'Rápido: sem mostrar cada tentativa, só o resultado');
	cond.append(check('firstOn', 'Parar no primeiro sucesso'), check('triesOn', 'No máximo ', num('tries'), ' tentativas'), lock,
		check('capOn', 'Gastar até ', num('cap'), ' zeny'), check('resOn', 'Guardar ', num('res'), ' zeny'), fast);
	const go = el('button', `fj-go${armed ? ' armed' : ''}`, armed ? 'Clique de novo para começar' : 'Iniciar automático');
	go.disabled = busy || (t.kind === 'g' && t.gear.refine < t.min) || (t.kind === 'e' && t.cur + 1 > t.gear.level);
	go.addEventListener('click', () => {
		if (!armed) {
			armed = true; go.classList.add('armed'); go.textContent = 'Clique de novo para começar';
			setTimeout(() => { if (armed && go.isConnected && !run?.active) { armed = false; go.classList.remove('armed'); go.textContent = 'Iniciar automático'; } }, 4000);
			return;
		}
		armed = false;
		runAuto(t);
	});
	box.append(cond, go, el('div', 'fj-est', 'Calculando…'));
	return box;
}

/** Estimativa: média e pior caso exatos (a chance só sobe com a falha), pelos níveis que o servidor manda (plan). */
let plans = { key: '', steps: null, wait: 0 };
async function paintEstimate() {
	const box = win.__active && root().querySelector('.fj-est');
	const t = box && focusTrack();
	if (!t) return;
	const goal = prefs.auto.goalOn || t.kind === 'g' ? goalOf(t) : t.cur + 1, key = `${keyOf(t)}:${goal}:${t.failures}:${t.chance}`;
	if (plans.key !== key) {
		const mine = ++plans.wait;
		let steps = [];
		try { steps = await request(`plan ${t.kind} ${t.gear.uid} ${goal}${t.kind === 'e' ? ` ${t.line.line}` : ''}`); } catch (_e) { /* sem estimativa */ }
		if (mine !== plans.wait) return;
		plans = { key, steps, wait: plans.wait };
		if (!box.isConnected) { paintEstimate(); return; }
	}
	box.replaceChildren(...estimateLines(t, goal, plans.steps));
}
function estimateLines(t, goal, all) {
	const a = prefs.auto, steps = a.firstOn ? all.slice(0, 1) : all, out = [];
	const line = (...parts) => { const d = el('div'); d.append(...parts.map(p => typeof p === 'string' ? p : el(p[1] ? 'span' : 'b', p[1] || '', p[0]))); out.push(d); };
	if (!steps.length) { line('Nada a tentar até esse alvo.'); return out; }
	let mean = 0, max = 0, left = a.triesOn ? a.tries : Infinity;
	const worst = { zeny: 0, dust: 0, ores: 0 };
	for (const [, chance, inc, , ores, zeny, dust] of steps) {
		const tr = tries(chance, inc), k = Math.min(tr.max, left);
		mean += tr.mean; max += tr.max;
		if (Number.isFinite(k)) { worst.zeny += zeny * k; worst.dust += dust * k; worst.ores += ores * k; left -= k; }
	}
	const label = t.kind === 'r' ? `+${goal}` : t.kind === 'g' ? `grade ${GRADES[goal]}` : `nível ${goal}`, cut = a.triesOn && a.tries < max;
	line(...(a.firstOn ? ['Até o 1º sucesso'] : ['Até ', [label]]), ': esperado ', [`~${fmt(Math.ceil(mean))} tentativas`], '; pior caso ', [Number.isFinite(max) ? fmt(max) : 'sem limite'],
		...(cut ? [', mas você limitou a ', [fmt(a.tries)]] : []), '.');
	if (Number.isFinite(max) || cut)
		line('No pior caso gasta ', [`${fmt(worst.zeny)} zeny`], ...(worst.dust ? [', ', [`${fmt(worst.dust)} Dust`]] : []), ...(t.ores ? [' e ', [`${fmt(worst.ores)} ${itemName(plain(t.ore))}`]] : []), '.');
	if (t.ores) {
		const have = haveOf(t.ore);
		if (have < worst.ores) line([`O ${itemName(plain(t.ore))} que você tem (${fmt(have)}${prefs.kafra ? ', contando a Kafra' : ''}) dá para ${fmt(Math.floor(have / t.ores))} tentativas: pode parar antes.`, 'warn']);
	}
	const floor = Math.max(a.resOn ? a.res : 0, a.capOn ? data.zeny - a.cap : 0), room = Math.max(0, data.zeny - floor);
	if (t.zeny && room < worst.zeny) line([`O zeny${a.capOn || a.resOn ? ', com o teto e a reserva,' : ''} dá para ${fmt(Math.floor(room / t.zeny))} tentativas.`, 'warn']);
	if (queue && t.kind !== 'e' && picks.size > 1) line('Fila: ', [`${fmt(picks.size)} itens`], ', um depois do outro', t.kind === 'r' ? ` até ${label} (os que já passaram ficam de fora).` : ', cada um até a grade seguinte.');
	line(['Nunca compra nada: se faltar material ou zeny, ele para e avisa.', 'dim']);
	return out;
}
/** O que o detalhe mostra agora (para a estimativa). */
function focusTrack() {
	const gear = current();
	if (!gear) return null;
	if (prefs.tab === 'enchant') { const l = encFocus !== null && gear.lines?.find(x => x.line === encFocus); return l ? enchantTrack(gear, l) : null; }
	return trackOf(gear);
}

const STOPS = {
	goal: () => 'chegou ao objetivo.', first: () => 'primeiro sucesso.', max: () => 'o item chegou ao máximo.',
	refine: why => `a grade seguinte pede refino +${why}.`, grade: () => 'a grade do item não libera o próximo nível.',
	lack: why => `faltou ${itemName(plain(Number(why)))}. O automático não compra.`, zeny: () => 'chegou ao teto de gasto ou à reserva de zeny.',
	nozeny: () => 'o zeny acabou.', dust: () => 'chegou ao limite de Essence Dust.', nodust: () => 'a Essence Dust acabou.',
	changed: () => 'o item mudou (foi guardado, trocado ou não pode sair do corpo).', err: why => why, user: () => 'você parou.',
	tries: () => `chegou ao limite de ${fmt(prefs.auto.tries)} tentativas.`, closed: () => 'a janela foi fechada.',
};
/** Roda o automático em lotes de até 20 tentativas no servidor; a janela mostra cada uma (ou só o fim, no Rápido). */
async function runAuto(t) {
	if (busy || run?.active) return;
	const a = prefs.auto, goal = a.goalOn || t.kind === 'g' ? goalOf(t) : (t.kind === 'e' ? 4 : capOf(t.gear));
	const list = t.kind !== 'e' && queue && picks.size ? gears().filter(g => picks.has(g.uid)) : [t.gear];
	const zfloor = Math.max(a.resOn ? a.res : 0, a.capOn ? data.zeny - a.cap : 0);
	run = { key: keyOf(t), kind: t.kind, active: true, stop: false, n: 0, ok: 0, log: [], status: '', prog: 0, sum: null, used: {}, zeny: data.zeny, dust: data.dust, items: [], uid: t.gear.uid, uids: list.map(g => g.uid) };
	busy = true;
	draw();
	let reason = '', why = '';
	items: for (const g of list) {
		const before = t.kind === 'e' ? t.from : t.kind === 'g' ? GRADES[g.tier] : `+${g.refine}`, entry = { name: itemName(plain(g.id)), before, after: before };
		run.items.push(entry);
		run.uid = g.uid;
		if (list.length > 1) { picked = g.uid; draw(); }
		const target = t.kind === 'g' ? g.tier + 1 : goal, start = t.kind === 'g' ? g.tier : t.kind === 'e' ? t.cur : g.refine;
		let refine = g.refine, grade = t.kind === 'g' ? g.tier : Number(g.item?.enchantgrade) || 0;
		for (;;) {
			if (run.stop) { reason = 'user'; break items; }
			const room = a.triesOn ? a.tries - run.n : AUTO_BATCH;
			if (room <= 0) { reason = 'tries'; break items; }
			const max = Math.min(AUTO_BATCH, room), first = a.firstOn ? 1 : 0;
			let r;
			try {
				r = await request(t.kind === 'e' ? `eauto ${g.uid} ${g.id} ${t.line.line} ${max} ${target} ${first} ${zfloor} 0`
					: `auto ${t.kind} ${g.uid} ${g.id} ${refine} ${grade} ${src()} ${max} ${target} ${first} ${zfloor} 0`);
			} catch (error) { reason = 'err'; why = error.message; break items; }
			for (const [lvl, chance, hit, from] of r.a) {
				run.n++;
				if (hit) run.ok++;
				for (const [page, n] of from) { const k = `${g.ore}|${page}`; run.used[k] = (run.used[k] || 0) + n; }
				const to = t.kind === 'r' ? `+${lvl}` : t.kind === 'g' ? `grade ${GRADES[lvl]}` : `nível ${lvl}`;
				run.log.unshift({ hit, text: `${list.length > 1 ? `${entry.name}: ` : ''}${to} (${pct(chance)}) ${hit ? 'sucesso' : 'falhou'}${from.length ? ` · ${fromText(from)}` : ''}` });
				if (hit) entry.after = t.kind === 'r' ? `+${lvl}` : t.kind === 'g' ? GRADES[lvl] : `Nível ${lvl}`;
				run.status = `${to} · ${pct(chance)}${list.length > 1 ? ` · ${entry.name}` : ''}`;
				const done = hit ? lvl : lvl - 1;
				run.prog = a.triesOn ? run.n / a.tries * 100 : Math.min(100, (done - start + (hit ? 0 : Math.min(0.9, chance / 1000))) / Math.max(1, target - start) * 100);
				await show(t, lvl, chance, hit);
			}
			if (t.kind !== 'e') { refine = r.refine; grade = r.grade; }
			if (r.stop === 'batch') continue;
			if (['goal', 'max', 'first'].includes(r.stop) || (r.stop === 'refine' && list.length > 1)) continue items;
			reason = r.stop; why = r.why;
			break items;
		}
	}
	busy = false;
	await refresh();
	const used = new Map();   // material -> [[página, qtd]]
	for (const [k, n] of Object.entries(run.used)) { const [ore, page] = k.split('|').map(Number); used.set(ore, [...(used.get(ore) || []), [page, n]]); }
	const lines = [`${fmt(run.n)} ${run.n === 1 ? 'tentativa' : 'tentativas'}, ${fmt(run.ok)} ${run.ok === 1 ? 'sucesso' : 'sucessos'}.`, ...run.items.map(i => `${i.name}: ${i.before} → ${i.after}`)];
	if (data) lines.push(`Gastou ${fmt(run.zeny - data.zeny)} zeny${run.dust - data.dust ? ` e ${fmt(run.dust - data.dust)} Dust` : ''}.`);
	for (const [ore, from] of used) lines.push(`${itemName(plain(ore))}: ${fromText(from.sort((a, b) => a[0] - b[0]))}.`);
	const title = reason ? `Parou: ${(STOPS[reason] || (() => reason))(why)}` : list.length > 1 ? 'Fila terminada.' : 'Chegou ao objetivo!';
	run.active = false;
	run.sum = { title, lines };
	draw();
	setMessage(title, reason ? 'warn' : 'good');
	if (run.ok && (!reason || reason === 'first')) fx('big', { title: run.items.at(-1).after, sub: title });
	else if (run.ok) fx('ok');
}
/** Uma tentativa do lote na bancada: carrega, mostra o nível e a chance, e o resultado. */
async function show(t, lvl, chance, hit) {
	paintRun();
	const box = win.__active && root().querySelector('.fj-stage');
	if (prefs.auto.fast || fxMode() === 'off' || !box || run.stop) return;
	const roll = box.querySelector('.roll'), from = box.querySelector('.fj-next > span:first-child'), b = box.querySelector('.fj-chance b'), fill = box.querySelector('.fj-meter i');
	const name = n => t.kind === 'r' ? `+${n}` : t.kind === 'g' ? GRADES[n] : `Nível ${n}`;
	if (from) from.textContent = name(lvl - 1);
	if (roll) roll.textContent = name(lvl);
	if (b) b.textContent = pct(chance);
	if (fill) fill.style.width = `${chance / 10}%`;
	fx('charge');
	await sleep(240);
	if (hit) { if (from) from.textContent = name(lvl); fx('ok', { small: true }); } else fx('bad', { small: true });
	await sleep(260);
}
function runView() {
	const out = [], top = el('div', 'fj-run'), head = el('div', 'top');
	head.append(el('span', 'fj-run-status'));
	if (run.active) {
		const fast = btn('Rápido', () => { prefs.auto.fast = !prefs.auto.fast; fast.classList.toggle('on', prefs.auto.fast); });
		fast.classList.toggle('on', !!prefs.auto.fast);
		fast.title = 'Parar de mostrar cada tentativa';
		const stop = btn('Parar', () => { run.stop = true; stop.disabled = true; stop.textContent = 'Parando…'; });
		stop.classList.add('ui-btn', 'danger');
		head.append(fast, stop);
	}
	top.append(head);
	if (run.active) { const bar = el('div', 'ui-progress'); bar.append(el('i')); top.append(bar); }
	out.push(top);
	if (run.sum) { const sum = el('div', 'fj-sum'); sum.append(el('h4', '', run.sum.title), ...run.sum.lines.map(l => el('div', '', l))); out.push(sum); }
	out.push(el('div', 'fj-alog'));
	if (!run.active) out.push(btn('Configurar de novo', () => { run = null; draw(); }));
	setTimeout(paintRun);
	return out;
}
/** Atualiza só o contador, a barra e o registro (não redesenha a bancada nem mexe na rolagem). */
function paintRun() {
	if (!win.__active || !run) return;
	const status = root().querySelector('.fj-run-status'), bar = root().querySelector('.fj-run .ui-progress'), list = root().querySelector('.fj-alog');
	if (status) status.textContent = run.active ? `Tentativa ${fmt(run.n)}${prefs.auto.triesOn ? ` de no máximo ${fmt(prefs.auto.tries)}` : ''}${run.status ? ` · ${run.status}` : ''}` : '';
	if (bar) bar.style.setProperty('--v', `${Math.round(run.prog)}%`);
	if (list) list.replaceChildren(...run.log.slice(0, 80).map(l => { const d = el('div', l.hit ? 'g' : 'x'); d.append(el('b', '', l.hit ? '✓' : '✗'), el('span', '', l.text)); return d; }));
}

/** Encantamento da Forja na bancada: uma linha, uma vez ou no automático. */
function drawEnchantFocus(gear, l) {
	const box = $('.fj-right'), t = enchantTrack(gear, l), back = btn('← Todos os encantamentos', () => { if (run?.active) return; encFocus = null; draw(); });
	back.className = 'fj-back';
	const out = [back, headOf(gear)];
	if (l.now >= 4) out.push(el('div', 'fj-empty', `${ENCHANTS[l.line][2][3]}: nível máximo.`));
	else out.push(stage(t), ...costTable(t), modeBar(t), prefs.mode === 'auto' ? autoPanel(t) : onceButton(t, () => enchant(gear, l, l.now ? l.spot : -1)));
	const top = box.scrollTop;
	box.replaceChildren(...out);
	box.scrollTop = top;
	paintEstimate();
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
	try { quote = await request(`quote ${buy.way} ${buy.n} ${prefs.chain ? 1 : 0} ${src()}`); } catch (error) { if (mine === quoting) setMessage(error.message, 'error'); }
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
		await request(`buy ${way} ${n} ${prefs.chain ? 1 : 0} ${quote.zeny} ${data.shop.have[id]} ${src()}`);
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
			name.append(el('small', '', `${JEWEL[id] ? `Para ${JEWEL[id]} · ` : ''}Mochila: ${fmt(data.shop.have[id])}${data.shop.kafra[id] ? ` · Kafra: ${fmt(data.shop.kafra[id])}` : ''}`));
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
			const row = costRow(itemName(plain(id)), shop.have[id] + (prefs.kafra ? shop.kafra[id] || 0 : 0), (q.use[id] || 0) + (q.lack[id] || 0), plain(id));
			if (prefs.kafra && shop.kafra[id]) row.querySelector(':scope > span:last-of-type').append(el('small', '', `Mochila ${fmt(shop.have[id])} · Kafra ${fmt(shop.kafra[id])}`));
			if (q.lack[id] && waysOf(id).length) row.append(btn('Comprar', () => openShop(id, q.lack[id])));
			if (q.lack[id]) row.append(btn('Como conseguir?', () => openSource(id)));
			out.push(row);
		}
		out.push(costRow('Zeny', shop.zeny, q.zeny));
		if (!busy) go.textContent = `Comprar ${fmt(buy.n)}${q.zeny ? ` por ${fmt(q.zeny)} zeny` : ''}`;
		if (!q.ok && !Object.keys(q.lack).length && q.zeny <= shop.zeny) out.push(el('div', 'fj-note bad', 'Não cabe na mochila ou passa do peso.'));
	}
	if (shop.kafra[buy.id]) out.push(el('div', 'fj-note warn', `Você já tem ${fmt(shop.kafra[buy.id])} na Kafra.`));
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
	if (!on) { config = null; applySize(prefs.w || 0, prefs.h || 0); }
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
	$('.fj-queue').hidden = !['refine', 'grade'].includes(prefs.tab);
	$('.fj-queue').classList.toggle('on', queue);
	$('.fj-fx-mode').value = prefs.fx;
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
	root().querySelectorAll('.fj-tabs button').forEach(b => b.addEventListener('click', () => { if (run?.active) return; prefs.tab = b.dataset.tab; prefs.save?.(); encFocus = null; armed = false; draw(); if (prefs.tab === 'shop') askQuote(); else if (prefs.tab === 'enchant' && !busy) refresh(); }));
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
	$('.fj-queue').addEventListener('click', () => { if (run?.active) return; queue = !queue; if (queue && picked) picks.add(picked); if (queue) prefs.mode = 'auto'; draw(); });
	$('.fj-fx-mode').addEventListener('change', event => { prefs.fx = event.target.value; prefs.save?.(); });
	initResize();
	$('.fj-filter').addEventListener('change', event => { prefs.filter = event.target.value; prefs.save?.(); drawGear(); });
	keyControl = mountHotkeyControl({
		root: root(), record: $('.fj-key'), clear: $('.fj-key-clear'), theme: 'dark',
		get: hotkey.key, set: hotkey.set
	});
};
// Ao voltar de uma troca de mapa, espera o personagem entrar.
win.onAppend = function () { applySize(prefs.w || 0, prefs.h || 0); hookInventory(); draw(); if (dirty) changed(2500); };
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
	if (run?.active) run.stop = true;   // o lote em voo termina no servidor; a janela não pede o próximo
	keyControl?.cancel?.();
	clearTimeout(timer); timer = null;
	root().querySelectorAll('.fj-over').forEach(o => { o.hidden = true; });
	trail = [];
	showConfig(false);
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.();
};
// Só vale dentro do mapa: o ícone está montado.
icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
icon.onAppend = function () { hookInventory(); if (keepOpen && !win.__active) win.append(); };
globalThis.__forjaWindow = win;
export const forjaIcon = UIManager.addComponent(icon);
// Atalho pelo hub (épico 40): abre/fecha no mapa; a HUD lê a tecla do hub (icon.hotkey). prefs.hotkey segue como cópia.
const hotkey = Hotkeys.register({
	id: 'forja.open', label: 'Abrir a Forja', module: 'Forja', group: 'midgard', icon: forjaIcon,
	legacy: { prefs: prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});
/** Troca de personagem do grupo (#801): os itens são da mochila do personagem; lê os do novo na hora. */
win.onTrocaPersonagem = function () {
	if (run?.active) return;   // lote em andamento: termina com o personagem dele
	clearTimeout(timer); timer = null;
	data = null; picked = ''; picks.clear();
	if (!this.__active) { dirty = true; return; }
	hookInventory();
	draw();
	refresh();
};

export default UIManager.addComponent(win);
