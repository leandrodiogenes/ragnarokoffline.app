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
import { followLock, onChange as onMarksChange } from 'UI/Components/ItemMarks/ItemMarks.js';
import { el } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { hotkeyTyping, isRecordingHotkey, matchesHotkey, mountHotkeyControl, normalizeHotkey } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import { mapName, mobName } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { LEVELS, SHADOW, climb, step, tries } from './ForjaConta.js';
import { GROUPS, SELLERS, WAYS } from './ForjaFontes.js';
import html from './ForjaWindow.html?raw';
import css from './ForjaWindow.css?raw';

const CMD = 'forgeui';
const TIERS = ['', 'T1 (nível 1 a 30)', 'T2 (31 a 60)', 'T3 (61 a 99)', 'T4 (100 a 150)', 'T5 (151 a 199)', 'T6 (200 ou mais)', 'Shadow'];
const pct = n => `${(n / 10).toLocaleString('pt-BR')}%`;   // o servidor manda décimos de 1%
const GRADES = ['sem grade', 'D', 'C', 'B', 'A'];
const NEAR = 15;          // níveis acima do personagem; mesmo valor do NEAR_LEVEL em forge.cpp
const INDEX = 2;          // índice do client = servidor + 2

const win = new GUIComponent('ForjaWindow', css);
win.render = () => html;

const icon = new GUIComponent('ForjaIcon', ':host{right:51px;top:121px;width:48px;height:48px}button{width:43px;height:43px;padding:0;border:1px solid #c08a55;border-radius:8px;background:linear-gradient(#7a5230,#2c2119);cursor:pointer;box-shadow:0 2px 6px #0008;display:flex;align-items:center;justify-content:center}button:hover{background:#96683f}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button title="Forja"><svg viewBox="0 0 24 24" fill="none" stroke="#ffe3c2" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M3 12h13c2 0 4-1 5-3H9M8 12c0 3 2 4 3 5h4M7 21h11l-3-4h-4z"/><path stroke="#f5d38b" d="M13 3l1 2M17 2v2M9 4l1 1"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('ForjaWindow', { x: 300, y: 90, hotkey: null, filter: 'all', near: true, tab: 'refine' }, 1.0);
prefs.near ??= true;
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
	return JSON.parse(text.slice(cut + 1) || '0');
}
const quiet = fn => { try { return fn() || null; } catch (_e) { return null; } };
const bag = index => quiet(() => Inventory.getItemByIndex(index));
const worn = index => quiet(() => Equipment.getUI().getWorn(index));   // scripts/mochila/cartas.py

function shape(raw) {
	const make = grade => ([i, uid, id, equip, refine, cards, chance, failures, inc, ore, zeny, dust, tier, ores, min = 0]) => {
		const index = i + INDEX, found = equip ? worn(index) : bag(index), real = found?.ITID === id ? found : null;
		const item = real || { ITID: id, IsIdentified: 1, RefiningLevel: refine, enchantgrade: grade ? tier : 0, slot: { card1: cards[0], card2: cards[1], card3: cards[2], card4: cards[3] } };
		return { uid, id, index, ores, equip, refine, chance, failures, inc, ore, zeny, dust, tier, min, grade, item, real, locked: !!(real && followLock(real)) };
	};
	const sort = (a, b) => !!b.equip - !!a.equip || itemName(a.item).localeCompare(itemName(b.item), 'pt-BR');
	return { ...raw, refine: raw.gear.map(make(false)).sort(sort), grade: raw.grades.map(make(true)).sort(sort) };
}
/** Itens da aba aberta (Refino ou Grade). */
const gears = () => data?.[prefs.tab === 'grade' ? 'grade' : 'refine'] || [];
const current = () => gears().find(g => g.uid === picked) || null;
const goal = g => g.grade ? `grade ${GRADES[g.tier + 1]}` : `+${g.refine + 1}`;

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
		if (![...data.refine, ...data.grade].some(g => g.uid === picked)) picked = '';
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
function askGrade(gear) {
	$('.fj-confirm-title').textContent = `Tentar ${goal(gear)}?`;
	$('.fj-confirm-text').textContent = `${itemName(gear.item)}: ${pct(gear.chance)} de chance. Gasta ${fmt(gear.ores)}x ${itemName(plain(gear.ore))}, ${fmt(gear.dust)} de Essence Dust e ${fmt(gear.zeny)} zeny.`;
	$('.fj-confirm').hidden = false;
	$('.fj-confirm-no').focus();
}

// ---------------------------------------------------------------- desenho
function drawGear() {
	const text = $('.fj-search').value.trim().toLowerCase();
	const rows = gears().filter(g => (prefs.filter === 'all' || (prefs.filter === 'worn' && g.equip) || (prefs.filter === 'bag' && !g.equip) || (prefs.filter === 'count' && g.failures))
		&& (!text || itemName(g.item).toLowerCase().includes(text)));
	const top = $('.fj-gear').scrollTop;
	$('.fj-gear').replaceChildren(...(rows.length ? rows.map(g => {
		const row = el('button', `fj-row${g.uid === picked ? ' on' : ''}`), name = el('div', 'fj-name', itemName(g.item));
		name.append(el('small', '', `${g.equip ? 'Vestido · ' : ''}${g.grade ? `+${g.refine}, ${GRADES[g.tier]} → ${goal(g)}` : `+${g.refine} → +${g.refine + 1}`}: ${g.refine < g.min ? `precisa de +${g.min}` : pct(g.chance)}${g.failures ? ` (${fmt(g.failures)} ${g.failures === 1 ? 'falha' : 'falhas'})` : ''}${g.locked ? ' · travado' : ''}`));
		row.append(ItemSlot.create(g.item), name);
		row.addEventListener('click', () => { picked = g.uid; draw(); });
		return row;
	}) : [el('div', 'fj-empty', data ? prefs.tab === 'grade' ? 'Nenhum equipamento aceita grade neste filtro. Só armas nível 5 e armaduras nível 2 que o jogo libera.' : 'Nenhum equipamento refinável neste filtro.' : 'Sem dados.')]));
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
	costs[0].append(btn('Como conseguir?', () => openSource(gear.ore)));
	if (gear.dust) costs.push(costRow('Essence Dust', data.dust, gear.dust));
	button.disabled = busy || gear.refine < gear.min || ore < gear.ores || data.zeny < gear.zeny || data.dust < gear.dust;
	button.addEventListener('click', () => gear.grade ? askGrade(gear) : refine());
	const out = [head, next, el('div', 'fj-chance', `${pct(gear.chance)} de chance`), meter,
		el('div', 'fj-note', gear.chance >= 1000 ? `${gear.grade ? '' : `Faixa ${TIERS[gear.tier]}. `}Sucesso garantido.` : `${gear.grade ? '' : `Faixa ${TIERS[gear.tier]}. `}Cada falha soma ${pct(gear.inc)}. ${more ? `No máximo mais ${fmt(more)} tentativas.` : ''}${gear.failures ? ` Já falhou ${fmt(gear.failures)}.` : ''}`), ...costs];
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
function btn(text, click) {
	const b = el('button', '', text);
	b.addEventListener('click', click);
	return b;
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
	const out = [el('p', '', `Na mochila: ${fmt(raw.have)}.`)], ways = WAYS[id] || [];
	for (const group of Object.keys(GROUPS)) {
		const list = ways.filter(w => (w.group || 'ore') === group);
		if (!list.length) continue;
		out.push(el('h4', '', GROUPS[group]));
		for (const w of list) {
			const line = el('div', 'fj-way'), price = w.zeny ? `${fmt(w.zeny)} zeny` : '';
			line.append(el('b', '', w.items.length ? 'Trocar' : 'Comprar'));
			w.items.forEach(([item, n]) => line.append(`${fmt(n)}x`, btn(name(item), () => openSource(item)), '+'));
			if (price) line.append(price); else line.lastChild.remove();
			if (w.menu) line.append(el('small', '', `Opção no NPC: "${w.menu}"`));
			out.push(line);
		}
		out.push(grid(['Vendedor', 'Onde', 'Coordenada', ''], SELLERS.map((s, i) => [...s, i]).filter(s => s[3] === group)
			.map(([npc, place, at, , i]) => [npc, place, at, btn('Ir até lá', () => leave(`npc ${i}`, `Você está ao lado de ${npc}.`))])));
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
	const rate = n => `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
	const level = mobs => mobs.reduce((s, m) => s + m[1] * m[3], 0) / mobs.reduce((s, m) => s + m[3], 0);
	const paint = () => {
		const rows = raw.spots.filter(s => !prefs.near || level(s[4]) <= raw.level + NEAR).slice(0, 15);
		host.replaceChildren(rows.length ? grid(['Mapa e monstros', 'Nível', 'Chance por abate', 'Monstros', ''], rows.map(([map, chance, total, warp, mobs]) => {
			const where = el('div'), levels = mobs.map(m => m[1]), low = Math.min(...levels), high = Math.max(...levels);
			const names = mobs.map(([id, lv, n, qty, name]) => { const own = mobName(id); return { text: own.startsWith('Monstro #') ? name || own : own, tip: `nível ${lv}, ${rate(n)}, ${fmt(qty)} no mapa` }; });
			where.append(el('b', '', mapName(map)), el('small', '', names.slice(0, 3).map(n => n.text).join(', ') + (names.length > 3 ? ` e mais ${names.length - 3}` : '')));
			where.title = names.map(n => `${n.text}: ${n.tip}`).join('\n');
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
const invalid = () => [...TIER_FIELDS.map(f => [f, SHADOW]), ...LEVEL_FIELDS.map(f => [f, LEVELS]), ...GRADE_FIELDS.map(f => [f, 4])].some(([f, n]) => Array.from({ length: n }, (_, i) => config.edit[`${f[0]}_${i + 1}`]).some(v => wrong(f, v)));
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
	const grades = el('details');
	grades.open = !!$('.fj-config-body details:last-child')?.open;
	grades.append(el('summary', '', 'Grade (D, C, B, A)'), grid(['Grade', ...GRADE_FIELDS.map(f => f[1])], [1, 2, 3, 4].map(g => [GRADES[g], ...GRADE_FIELDS.map(f => field(f, g))])),
		el('h4', '', 'Prévia: gasto médio para subir'), el('div', 'fj-grade-preview'));
	$('.fj-config-body').replaceChildren(
		grid(['Faixa do item', ...TIER_FIELDS.map(f => f[1])], TIERS.slice(1).map((label, i) => [label, ...TIER_FIELDS.map(f => field(f, i + 1))])),
		el('p', 'fj-note', 'Zeny % é sobre a tabela do jogo; Dust % e minérios, sobre a curva abaixo. 100 = sem mudança.'),
		el('h4', '', 'Prévia'), pick, el('div', 'fj-preview'), levels, grades);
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
	root().querySelectorAll('.fj-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === (prefs.tab === 'grade' ? 'grade' : 'refine')));
	$('.fj-admin').hidden = !data?.admin;
	if (data) { $('.fj-dust').textContent = fmt(data.dust); $('.fj-zeny').textContent = fmt(data.zeny); }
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
	prefs.tab = 'refine';
	$('.fj-search').value = '';
	await refresh();
	const gear = data?.refine.find(g => g.index === item.index && g.id === item.ITID);
	if (gear) { picked = gear.uid; draw(); root().querySelector('.fj-gear .on')?.scrollIntoView({ block: 'nearest' }); }
	else if (data) setMessage(`${itemName(item)} não pode ser refinado aqui. Veja os limites em "?".`, 'error');
};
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
	root().querySelectorAll('.fj-tabs button').forEach(b => b.addEventListener('click', () => { prefs.tab = b.dataset.tab; prefs.save?.(); draw(); }));
	$('.fj-confirm-no').addEventListener('click', () => { $('.fj-confirm').hidden = true; });
	$('.fj-confirm-yes').addEventListener('click', () => { $('.fj-confirm').hidden = true; refine(); });
	$('.fj-admin').addEventListener('click', openConfig);
	$('.fj-config-cancel').addEventListener('click', () => showConfig(false));
	$('.fj-config-default').addEventListener('click', () => { config.edit = { ...config.def }; drawConfig(); });
	$('.fj-config-save').addEventListener('click', saveConfig);
	$('.fj-source-done').addEventListener('click', closeSource);
	$('.fj-source-back').addEventListener('click', () => { trail.pop(); openSource(trail.at(-1), true); });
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
	else if (!$('.fj-confirm').hidden) $('.fj-confirm').hidden = true;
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
export default UIManager.addComponent(win);
