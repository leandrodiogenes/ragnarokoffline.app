/**
 * Cozinha (épico 81): pratos em lote, com um nível de Cozinha da conta que sobe cozinhando. O servidor sorteia, tira os ingredientes e
 * confere tudo (protocolo em third-party/midgard/files/src/map/midgard/cozinha.hpp); as contas da tela ficam no CozinhaConta.js e a
 * produção em lote no CraftKit.js, comum à Alquimia. Regras e números: COZINHA-PROJECT.md. Instalado por scripts/mochila/cozinha.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import MarketPrices from 'UI/Components/MarketPrices/MarketPrices.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import { mapLabel } from 'UI/Components/Tooltips/MobTooltip.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import WinGuide from 'UI/Components/UiTheme/WinGuide.js';
import StageFx from 'UI/Components/UiTheme/StageFx.js';
import { playOnce } from 'UI/Components/ItemVisual/ItemVisual.js';
import { runner } from 'UI/Components/CraftKit/CraftKit.js';
import OficioKit from 'UI/Components/CraftKit/OficioKit.js';
import { EFFECT as ALQUIMIA } from 'UI/Components/AlquimiaWindow/AlquimiaDados.js';
import UsarNaCacada from 'UI/Components/BotWindow/UsarNaCacada.js';   // #1340
import { FAMILIES, MAX_USES, STARS, TECS, conta, familyName, familyOf, isClassic, titleOf } from './CozinhaConta.js';
import { EFFECT, HOUR } from './CozinhaDados.js';
import Mesa, { SLOT, SLOTS } from './CozinhaMesa.js';
import { topics } from './CozinhaGuia.js';
import html from './CozinhaWindow.html?raw';
import css from './CozinhaWindow.css?raw';

const win = new GUIComponent('CozinhaWindow', css + OficioKit.CSS);
win.render = () => html.replace('<!--OFICIO-->', OficioKit.topo('Cozinha'));

const icon = new GUIComponent('CozinhaIcon', ':host{--ui-mod:#d08a4e;right:51px;top:121px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button class="ui-hudbtn" title="Cozinha"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M4 11h16v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM2 11h20"/><path style="stroke:var(--ui-gold)" d="M8 7c0-1.5 1.5-1.5 1.5-3M12 7c0-1.5 1.5-1.5 1.5-3M16 7c0-1.5 1.5-1.5 1.5-3"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('CozinhaWindow', { x: 280, y: 90, w: 0, h: 0, hotkey: null, kafra: true, first: 'bag', chain: true, book: 'own', fam: 'all', only: false, n: 10, dest: 'auto', all: false, fx: 'full' }, 1.0);
const src = () => prefs.kafra ? (prefs.first === 'kafra' ? 2 : 1) : 0;

let ask = null, keepOpen = false, keyControl = null, resizer = null, guide = null, hookedUI = null;
let data = null, C = null;            // resposta do "list" e a conta sobre ela
let deposits = [];
let sel = 0, tab = 'rec', query = '', out = '', queue = [], run = null, point = null;   // run = { recipe, stop, id }; point = ponto certo em curso
let epoch = 0, dirty = false, timer = null, tick = 0, gain = null;   // gain = o que a produção em curso rendeu além dos itens

const root = () => win.getRoot();
const $ = s => root().querySelector(s);
const $$ = s => [...root().querySelectorAll(s)];
const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
const one = n => (n / 100).toLocaleString('pt-BR', { maximumFractionDigits: n >= 1000 ? 0 : 1 });
const pct = n => `${(n / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const plain = id => ({ ITID: id, IsIdentified: 1 });
const nameOf = id => `${itemName(plain(id))}${HOUR.has(+id) ? ' (60 min)' : ''}`;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const label = id => esc(nameOf(id));
const effect = id => EFFECT[id] || 'veja o efeito parando o mouse no prato';
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const sleep = ms => new Promise(done => setTimeout(done, ms));
const save = () => prefs.save?.();
const slot = id => `<span class="islot" data-slot="${id}"></span>`;
const fillSlots = box => box.querySelectorAll('[data-slot]').forEach(s => ItemSlot.fill(s, plain(+s.dataset.slot), { count: 0 }));
const strip = text => { const box = document.createElement('i'); box.innerHTML = text; return box.textContent; };

function setMessage(text, tone = '') { const box = $('.cz-message'); box.textContent = text; box.title = text; box.className = `cz-message ${tone}`; UiTheme.winResult(win, text, tone); }
async function request(line, cmd = 'cozui', timeout = 15000) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask(cmd, line, timeout)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '0');
}

// ---------------------------------------------------------------- dados
const recount = () => { C = conta(data, prefs); };
async function refresh() {
	const mine = ++epoch;
	dirty = false;
	clearTimeout(timer); timer = null;
	if (!data) setMessage('Lendo as receitas…');
	try {
		const raw = await request(`list ${src()}`);
		if (mine !== epoch) return;
		if (!data) setMessage('');
		data = raw;
		Mesa.read(raw.mesa || '-');
		recount();
		queue = queue.filter(j => C.get(j.i));   // receita que o admin desligou não fica na fila
		if (!C.get(sel)) sel = (inBook().filter(r => r.open).sort((a, b) => a.level - b.level).at(-1) || C.recipes[0])?.i ?? 0;
	} catch (error) {
		if (mine !== epoch) return;
		setMessage(error.message, 'bad');
	}
	draw();
}
async function loadDeposits() {
	try { deposits = (await request('paginas', 'kafraui')).p.map(([page, name, used, max]) => ({ page, name: hex(name), used, max })); } catch (_e) { deposits = []; }
	if (win.__active) drawDest();
}
function hex(text) { try { return new TextDecoder().decode(Uint8Array.from(String(text).match(/../g) || [], h => parseInt(h, 16))); } catch (_e) { return ''; } }
function changed(wait = 600) {
	dirty = true;
	if (!win.__active || timer) return;
	timer = setTimeout(() => { timer = null; if (win.__active && dirty && !run && !point) refresh(); }, wait);
}
/** A mochila mudou por fora: relê, agrupado, só com a janela aberta. */
function hookInventory() {
	const ui = Inventory.getUI?.();
	if (!ui || ui === hookedUI) return;
	for (const name of ['addItem', 'removeItem', 'updateItem', 'setItems']) {
		const original = ui[name];
		if (typeof original !== 'function') continue;
		ui[name] = function (...args) { const result = original.apply(this, args); if (win.__active && !run) changed(); return result; };
	}
	hookedUI = ui;
}

// ---------------------------------------------------------------- desenho
const rows = new Map();   // receita -> linha pronta (DESEMPENHO.md: a busca não recria a lista)
const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
function draw() {
	if (!win.__active) return;
	$('.cz-kafra').checked = prefs.kafra;
	$$('.cz-first button').forEach(b => { b.classList.toggle('on', b.dataset.first === (prefs.kafra ? prefs.first : 'bag')); b.disabled = !prefs.kafra; });
	$('.cz-all').checked = prefs.all;
	drawDest(); drawMesa();
	$('.cz-warnend').checked = Mesa.prefs.warn;
	if (!data) return;
	$('.cz-admin').disabled = $('.cz-recipes').disabled = !data.admin;
	drawLevel(); drawFamilies(); drawList(); drawPane();
}
const drawLevel = () => OficioKit.nivel(root(), { ...data, titulo: titleOf(data.lv) });
const drawMesa = () => { if (win.__active) OficioKit.mesa(root(), nameOf); };
function drawDest() {
	const box = $('.cz-dest'), options = [['auto', 'Depósito certo do item'], ...deposits.map(d => [String(d.page), `Depósito ${d.page}${d.name ? ` · ${d.name}` : ''} (${d.used}/${d.max})`]), ['stop', 'Só parar']];
	if (prefs.dest !== 'auto' && prefs.dest !== 'stop' && !options.some(o => o[0] === prefs.dest)) options.push([prefs.dest, `Depósito ${prefs.dest}`]);
	const text = options.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('');
	if (box.dataset.html !== text) { box.dataset.html = text; box.innerHTML = text; }
	box.value = prefs.dest;
	$('.cz-all').disabled = prefs.dest === 'stop';
}
/** Pratos próprios ou Clássicos (#1343): a busca procura nos dois. */
const inBook = () => C.recipes.filter(r => isClassic(r) === (prefs.book === 'old'));
function drawFamilies() {
	$$('.cz-book button').forEach(b => b.classList.toggle('on', b.dataset.book === prefs.book));
	const box = $('.cz-fam'), pool = inBook(), groups = FAMILIES.map(([key]) => pool.filter(r => familyOf(r) === key)), key = prefs.book + groups.map(g => `${g.filter(r => r.open).length}/${g.length}`).join();
	if (box.dataset.counts !== key) {   // não `children.length`: o jogo já pôs a barra de rolagem dele aqui dentro
		box.dataset.counts = key;
		box.querySelectorAll('button').forEach(b => b.remove());
		const add = (key, name, item, list) => {
			const b = document.createElement('button');
			b.dataset.fam = key;
			b.innerHTML = `<span class="n">${name}</span><small>${list.filter(r => r.open).length}/${list.length}</small>`;
			b.title = 'Liberadas no seu nível / todas';
			if (item) b.prepend(ItemSlot.img(plain(item)));
			box.append(b);
		};
		add('all', 'Todas', 0, pool);
		FAMILIES.forEach(([key, name, item], k) => { if (groups[k].length) add(key, name, item || groups[k][0].item, groups[k]); });
		if (prefs.fam !== 'all' && !box.querySelector(`[data-fam="${prefs.fam}"]`)) prefs.fam = 'all';
	}
	for (const b of box.querySelectorAll('button')) b.classList.toggle('on', b.dataset.fam === prefs.fam);
}
const blocked = r => r.open ? '' : `abre no nível ${r.level}`;
function rowOf(r) {
	let row = rows.get(r.i);
	if (!row) {
		row = document.createElement('div');
		row.dataset.r = r.i;
		row.innerHTML = `<span class="lv"></span>${slot(r.item)}<span class="nm"><span>${label(r.item)}</span><small></small></span><span class="can"><b></b><i></i></span>`;
		fillSlots(row);
		rows.set(r.i, row);
	}
	const most = r.open ? C.most(r) : 0, small = row.querySelector('small'), can = row.querySelector('.can');
	row.className = `cz-row${r.i === sel ? ' on' : ''}${r.open ? '' : ' off'}`;
	set(row.firstElementChild, String(r.level));
	set(small, SLOT[r.item] ? effect(r.item).replace(/ por 60 min$/, '') : effect(r.item));   // todas as próprias duram 60 min
	small.title = effect(r.item);
	can.classList.toggle('y', most > 0);
	set(can.firstElementChild, r.open ? (most >= MAX_USES ? '30 mil+' : `${fmt(most)}×`) : '🔒');
	set(can.lastElementChild, r.open ? '★'.repeat(r.stars) : '');
	return row;
}
const terms = new Map();
const termOf = r => { if (!terms.has(r.i)) terms.set(r.i, norm(`${[r.item, ...r.mats.map(m => m[0])].map(nameOf).join(' ')} ${EFFECT[r.item] || ''}`)); return terms.get(r.i); };
function drawList() {
	const box = $('.cz-list'), q = norm(query), top = box.scrollTop;
	$('.cz-only').classList.toggle('on', prefs.only);
	const list = (q ? C.recipes.filter(r => termOf(r).includes(q)) : inBook().filter(r => prefs.fam === 'all' || familyOf(r) === prefs.fam)).filter(r => !prefs.only || (r.open && C.most(r) > 0)).sort((a, b) => a.level - b.level || a.i - b.i);
	box.replaceChildren(...list.map(rowOf));
	if (!list.length) box.innerHTML = `<div class="ui-empty">${prefs.only ? 'Nada dá para fazer com o que você tem. A aba Onde caçar mostra o que falta.' : 'Nenhuma receita aqui.'}</div>`;
	box.scrollTop = top;
}
const current = () => C?.get(sel);

function drawPane() {
	if (!win.__active || !data) return;
	$$('.cz-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
	set($('.cz-count'), `(${queue.length})`);
	set($('.cz-pcount'), data.ped ? `(${data.ped.l.filter(p => p[2] >= p[1]).length}/3)` : '');
	const pane = $('.cz-pane'), keep = pane.querySelector('.cz-scroll, .ck-hunt')?.scrollTop || 0;
	pane.innerHTML = { rec: recipeHtml, hunt: huntHtml, queue: queueHtml, ped: ordersHtml, lv: levelHtml }[tab]();
	fillSlots(pane);
	const now = pane.querySelector('.cz-scroll, .ck-hunt');
	if (now) now.scrollTop = keep;
	if (tab === 'hunt') loadDrops();
}
/** Só fabrica perto do NPC do ofício (#1437)? null = pode. */
const away = () => OficioKit.npc(data?.npc, { quem: 'cozinheiro', fazer: 'cozinhar', admin: data?.admin });
const idle = text => `<span class="ui-muted">${text}</span>`;
const capText = r => r.top ? `<b>${label(r.top)}</b>${data.tec[5] ? ' em dobro' : ''}` : `<b>${data.tec[5] ? 'porção tripla' : 'porção em dobro'}</b>`;
/** EXP de fazer e de usar, e quantos já feitos esperam para ser usados (#1341). */
const expText = r => { const use = Math.round(r.exp * (data.cfg.usar ?? 0) / 100); return use ? `${fmt(r.exp - use)} EXP ao fazer e ${fmt(use)} ao usar` : `${fmt(r.exp)} EXP ao fazer`; };
const pendText = r => r.room ? `<span title="Comer, dar ao Auto Caça ou gastar em outra receita abre lugar. Sozinha, a conta cai ${fmt(data.cfg.queda)} por dia.">Sem usar: <b>${fmt(r.pend)}</b> de ${fmt(r.room)}${r.pend >= r.room ? '. <span class="cz-warn">Use alguns: fazer mais não dá EXP agora</span>' : '; acima disso, fazer não dá EXP'}.</span>` : '';
const extras = r => [r.zeny && `${fmt(r.zeny)} z por vez`, r.day && `${fmt(r.used)} de ${fmt(r.day)} hoje`].filter(Boolean).join(' · ');
function recipeHtml() {
	const r = current();
	if (!r) return '<div class="ui-empty">Escolha uma receita.</div>';
	const n = prefs.n, p = C.plan(r, n), most = C.most(r), all = [...Object.entries(p.use), ...Object.entries(p.lack)];
	MarketPrices.want([r.item, ...(r.top ? [r.top] : []), ...all.map(([id]) => +id)]);
	const price = id => MarketPrices.price(id), cost = all.some(([id]) => price(id) === undefined) ? null : all.reduce((sum, [id, q]) => sum + price(id) * q, r.zeny * n);
	const sell = price(r.item) === undefined || (r.top && price(r.top) === undefined) ? null : n * (r.mean * price(r.item) + (r.top ? r.topMean * price(r.top) : 0)) / 100;
	const zeny = v => v === null ? '…' : `${fmt(v)} z`;
	const direct = C.mats(r, n), extra = Object.keys(p.lack).map(Number).filter(id => !direct.some(m => m[0] === id));
	const matRow = (id, q, note = '') => {
		const lack = p.lack[id] || 0, pages = C.pages(id).map(([page, k]) => `p.${page} ×${fmt(k)}`).join(' · ');
		return `<tr><td><span class="mt">${slot(id)}<span>${label(id)}${note}</span></span></td><td>${q ? fmt(q) : '—'}</td><td>${fmt(C.bag(id))}</td><td class="k" title="${pages}">${prefs.kafra ? fmt(C.stored(id)) : '—'}</td>
			<td>${lack ? `<span class="lack">falta ${fmt(lack)}</span>` : q > C.have(id) ? '<span class="ui-tag info">faz antes</span>' : '<span class="ui-tag ok">tem</span>'}</td></tr>`;
	};
	const steps = p.steps.length > 1 ? `Faz nesta ordem: ${p.steps.map(([s, k], i) => `${i + 1}. <b>${label(s.item)}</b> ${fmt(k)}×`).join(' → ')}` : r.stars < 5
		? `Você fez <b>${fmt(r.count)}</b>. Próxima estrela com <b>${fmt(STARS[r.stars])}</b>: +2% de dar certo, +1% de capricho e +${data.cfg.estrela ?? 0}% de duração.` : `Você fez <b>${fmt(r.count)}</b>. Cinco estrelas: este prato já é sua especialidade.`;
	const why = blocked(r), can = Math.min(n, most), lot = data.cfg.ponto_lote, far = away(), off = why || !can || far ? 'disabled' : '';
	const main = why ? esc(why[0].toUpperCase() + why.slice(1)) : can ? `Cozinhar ${fmt(can)}${can < n ? ' (o que dá)' : ''}` : r.day && r.used >= r.day ? 'Limite de hoje usado' : r.zeny > data.zeny ? 'Falta zeny' : 'Falta ingrediente';
	const go = point ? '<button class="ui-btn lg pri main hot" data-act="pull">Tirar do fogo!</button>' : run ? run.short ? '<button class="ui-btn lg pri main" disabled>Cozinhando…</button>' : '<button class="ui-btn lg danger main" data-act="stop">Parar</button>'
		: (!why && far?.botao) || `<button class="ui-btn lg pri main" data-act="make" ${off}>${main}</button>`;
	return `<div class="cz-stage"><div class="cz-pot">${slot(r.item)}</div><h3 title="${esc(nameOf(r.item))}">${label(r.item)} ${OficioKit.estrelas(r.stars)}</h3>${UsarNaCacada.botao(r.item)}
			<div class="cz-note eff" title="${esc(effect(r.item))}">${SLOT[r.item] ? `<span class="ui-tag">${SLOTS[SLOT[r.item]]}</span> ` : isClassic(r) ? '<span class="ui-tag" title="Prato do jogo: dá 25% da EXP">Clássico</span> ' : ''}${esc(effect(r.item))}${SLOT[r.item] && r.stars && data.cfg.estrela ? ` <span class="ui-tag ok" title="As estrelas da receita alongam o efeito">+${r.stars * data.cfg.estrela}% de tempo</span>` : ''}</div>
			<div class="cz-chance"><span>Dá certo</span><b>${pct(r.chance)}</b><div class="ui-progress ok" style="--v:${r.chance / 10}%"><i></i></div><span class="per">${r.high > 1 ? r.low === r.high ? `${r.high} por vez` : `${r.low} a ${r.high} por vez` : '1 por vez'} · <span title="${expText(r)}">${fmt(r.exp)} EXP${data.cfg.usar ? `, ${fmt(Math.round(r.exp * data.cfg.usar / 100))} ao usar` : ''}</span></span></div>
			<div class="cz-chance cap"><span>Capricho</span><b>${pct(r.cap)}</b><div class="ui-progress" style="--v:${r.cap / 10}%;--b:var(--ui-gold)"><i></i></div><span class="per" title="${esc(strip(capText(r)))}">${capText(r)}</span></div></div>
		<div class="cz-qty"><span>Fazer</span><input class="ui-input cz-n" inputmode="numeric" maxlength="6" value="${n}"><span class="ui-seg">${[1, 10, 50, 100].map(k => `<button data-n="${k}" class="${n === k ? 'on' : ''}">${k}</button>`).join('')}<button data-n="max">Máximo</button></span><span class="mx">dá para ${most >= MAX_USES ? '30 mil+' : fmt(most)}</span><span class="grow"></span>
			<label class="ui-switch" title="Faz antes o prato que falta, como os seis de um banquete"><input type="checkbox" class="cz-chain" ${prefs.chain ? 'checked' : ''}><i></i>Intermediários</label></div>
		<div class="cz-mats cz-scroll"><table><tr><th>Ingrediente</th><th>Precisa</th><th>Mochila</th><th>Kafra</th><th>Situação</th></tr>${direct.map(([id, q]) => matRow(id, q)).join('')}${extra.map(id => matRow(id, 0, ' <small class="ui-muted">(do intermediário)</small>')).join('')}</table></div>
		<div class="cz-steps">${steps}<br>${[pendText(r), esc(extras(r))].filter(Boolean).join(' · ')}</div>
		<div class="cz-cost"><div><small>Sai em média</small><b>${one(n * r.mean)}</b> un.</div><div title="${r.top ? esc(nameOf(r.top)) : 'O capricho já está na média ao lado'}"><small>Caprichados</small><b>${r.top ? one(n * r.topMean) : '—'}</b></div><div title="Preço base do Mercado Central de tudo o que a receita gasta"><small>Vale em ingredientes</small><b class="ui-zeny">${zeny(cost)}</b></div><div title="Preço base do Mercado Central"><small>Vale pronto</small><b class="ui-zeny">${zeny(sell)}</b></div></div>
		<div class="cz-go">${go}<button class="ui-btn lg side" data-act="point" ${point || run ? 'disabled' : off} title="Cozinha até ${lot} por vez. Tire do fogo na hora certa: mais capricho e mais EXP. Errar não custa nada.">No ponto (${fmt(Math.min(lot, can || lot))})</button><button class="ui-btn lg side" data-act="queue" ${why || run || point ? 'disabled' : ''}>Pôr na fila</button></div>
		<div class="cz-out">${out || idle(far?.texto || 'O resultado aparece aqui. Nunca compra nada: se faltar ingrediente, para e avisa.')}</div>`;
}

// ---------------------------------------------------------------- onde caçar
const hunt = OficioKit.cacar({ request: (line, cmd) => request(line, cmd), redraw: () => drawPane(), vivo: () => win.__active && tab === 'hunt', feito: id => ALQUIMIA[id] ? 'faça na Alquimia' : '' });
function loadDrops() { const r = current(); if (r) hunt.pedir(Object.keys(C.missing(r, 1, true)).map(Number)); }
function huntHtml() { const r = current(); return r ? hunt.html(r.item, prefs.n, C.missing(r, prefs.n, false), C.missing(r, prefs.n, true)) : '<div class="ui-empty">Escolha uma receita.</div>'; }

// ---------------------------------------------------------------- fila, pedidos e nível
function queueHtml() {
	const taken = {};   // a receita de baixo não conta o ingrediente que a de cima vai gastar
	const list = queue.map((job, k) => {
		const r = C.get(job.i), most = C.most(r, taken);
		C.plan(r, Math.min(most, job.n), taken);
		return `<div class="cz-row">${slot(r.item)}<span class="nm"><b>${label(r.item)} ×${fmt(job.n)}</b><small>${esc(effect(r.item))}</small></span><span class="st">${job.st || (blocked(r) ? `<span class="cz-bad">${esc(blocked(r))}</span>` : most >= job.n ? 'pronto para fazer' : `<span class="cz-bad">ingrediente para ${fmt(most)}</span>`)}</span><button class="ui-iconbtn" data-del="${k}" title="Tirar da fila" ${run ? 'disabled' : ''}>×</button></div>`;
	}).join('');
	const far = away();
	return `<div class="ck-head">${slot(100080)}<div><b>Vários pratos de uma vez</b><small>Faz um depois do outro. Se um parar por falta de ingrediente, passa para o próximo.</small></div></div>
		<div class="cz-queue cz-scroll">${list || '<div class="ui-empty">Fila vazia. Clique em "Pôr na fila" numa receita.</div>'}</div>
		<div class="cz-go">${run ? '<button class="ui-btn lg danger main" data-act="stop">Parar</button>' : far?.botao || `<button class="ui-btn lg pri main" data-act="runq" ${queue.length ? '' : 'disabled'}>Cozinhar a fila</button>`}<button class="ui-btn lg side" data-act="clearq" ${queue.length && !run ? '' : 'disabled'}>Esvaziar</button></div>
		<div class="cz-out">${out || idle(far?.texto || 'O resultado de cada prato aparece aqui.')}</div>`;
}
function ordersHtml() {
	const p = data.ped;
	if (!p) return '<div class="ui-empty">Os pedidos do dia estão desligados neste servidor.</div>';
	const done = p.l.filter(o => o[2] >= o[1]).length;
	return `<div class="ck-head">${slot(100075)}<div><b>Três pedidos por dia</b><small>Conta qualquer prato que der certo. Pedidos novos à meia-noite do servidor.</small></div></div>
		${p.l.map(([i, want, got], k) => { const r = C.get(i), ok = got >= want; return r ? `<div class="ui-card cz-order">${slot(r.item)}<div class="g"><b>${label(r.item)}</b><small>nível ${r.level} · ${esc(familyName(r))}</small><div class="ui-progress ok" style="--v:${Math.min(100, got / want * 100)}%"><i></i></div></div>
			<span class="q">${fmt(got)} de ${fmt(want)}</span><span class="ui-tag ${ok ? 'ok' : 'ac'}">${ok ? 'entregue' : `+${fmt(p.xp)} EXP`}</span><button class="ui-btn sm" data-see="${i}" data-want="${Math.max(1, want - got)}">Ver receita</button><button class="ui-btn sm ghost" data-swap="${k}" ${ok || !p.swap || run ? 'disabled' : ''} title="Sorteia outro pedido no lugar">Trocar</button></div>` : ''; }).join('')}
		<div class="ui-card cz-order">${slot(23604)}<div class="g"><b>Os três no mesmo dia</b><small>bônus por entregar tudo</small><div class="ui-progress ok" style="--v:${done / 3 * 100}%"><i></i></div></div><span class="q">${done} de 3</span><span class="ui-tag ${done === 3 ? 'ok' : 'ac'}">${done === 3 ? 'recebido' : `+${fmt(p.all)} EXP`}</span></div>
		<div class="cz-steps">Trocas que restam hoje: <b>${p.swap}</b>.</div>`;
}
function levelHtml() {
	const [cooked, fine, burnt] = data.tot, next = C.recipes.filter(r => !r.open && !isClassic(r)).sort((a, b) => a.level - b.level).slice(0, 12), tried = C.recipes.filter(r => r.count).length, stars = C.recipes.reduce((n, r) => n + r.stars, 0);
	return `<div class="cz-stats"><div class="ui-stat"><span>Pratos feitos</span><b>${fmt(cooked)}</b></div><div class="ui-stat"><span>Caprichados</span><b>${fmt(fine)}</b></div><div class="ui-stat"><span>Queimados</span><b>${fmt(burnt)}</b></div><div class="ui-stat"><span>Provadas</span><b>${tried} de ${C.recipes.length}</b></div><div class="ui-stat"><span>Estrelas</span><b>${stars} de ${C.recipes.length * 5}</b></div></div>
		<div class="cz-two"><div class="ui-card cz-scroll"><h3 class="ui-sec">Técnicas</h3>${OficioKit.tecnicas(TECS, data.lv)}</div>
		<div class="ui-card cz-next"><h3 class="ui-sec">Próximas receitas</h3>${next.map(r => `<div class="cz-row" data-see="${r.i}"><span class="lv">${r.level}</span>${slot(r.item)}<span class="nm"><span>${label(r.item)}</span><small>${esc(effect(r.item))}</small></span></div>`).join('') || '<div class="ui-empty">Você já abriu todas.</div>'}</div></div>`;
}

// ---------------------------------------------------------------- resultado
let scene = null;   // mora fora do painel, que se redesenha
const ACT = 100, EF_OK = 608, EF_FAIL = 609;   // até ACT pratos cabem num pedido só; efeitos de cozinhar do jogo
const picture = id => ItemSlot.img(plain(id));
const units = x => Object.values(x.made).reduce((a, b) => a + b, 0);
/** ok = saiu alguma coisa; bad = queimou tudo; warn = nem começou. */
const toneOf = x => !x.done ? 'warn' : x.g.ok ? 'ok' : 'bad';
function verdict(x) {
	const g = x.g;
	if (!x.done) return ['Nada foi feito', strip(x.why)];
	if (!g.ok) return [x.done === 1 ? 'Queimou!' : `As ${fmt(x.done)} panelas queimaram!`, `+${fmt(g.xp)} EXP mesmo assim`];
	const main = x.made[x.r.item] || 0, fine = x.r.top ? x.made[x.r.top] || 0 : 0;
	const bits = [g.caps && main && (fine ? `+${fmt(fine)} ${nameOf(x.r.top)} no capricho` : `${fmt(g.caps)} no capricho`), g.burnt && `${fmt(g.burnt)} ${g.burnt === 1 ? 'queimou' : 'queimaram'}`, g.saved && `${fmt(g.saved)} sem gastar`, `+${fmt(g.xp)} EXP`, g.noexp && `${fmt(g.noexp)} sem EXP`].filter(Boolean);
	return [main ? `+${fmt(main)} ${nameOf(x.r.item)}` : `Caprichou! +${fmt(fine)} ${nameOf(x.r.top)}`, bits.join(' · ')];
}
function working(r, goal) {
	$('.cz-scene').classList.toggle('queue', tab === 'queue');
	scene.work({ icon: picture(r.item), title: `Cozinhando ${nameOf(r.item)}…`, sub: goal > 1 ? `${fmt(goal)} vezes` : '' });
}
function reveal(x) {
	const [title, sub] = verdict(x), tone = toneOf(x);
	scene.done({ tone, icon: picture(x.g.caps && x.r.top ? x.r.top : x.r.item), title, sub, ok: x.g.ok, total: x.done > 1 ? x.g.ok + x.g.burnt : 0 });
	if (tone !== 'warn' && prefs.fx === 'full') playOnce(tone === 'ok' ? EF_OK : EF_FAIL);
}
/** Tempo mínimo de preparo, para o resultado ter expectativa; sem efeito, nada espera. */
const suspense = since => ['full', 'win'].includes(prefs.fx) ? sleep(Math.max(0, 480 - (performance.now() - since))) : null;
function card(x) {
	const [title] = verdict(x), g = x.g, tone = toneOf(x), n = units(x), total = g.ok + g.burnt;
	const items = Object.entries(x.made).sort((a, b) => (+b[0] === x.r.item) - (+a[0] === x.r.item)).map(([i, q]) => `${label(i)} ×${fmt(q)}`).join(' · ');
	const parts = x.why ? [`<span class="cz-warn">${x.done ? `Parou em ${fmt(x.done)} de ${fmt(x.goal)}: ` : ''}${x.why.replace(/\.$/, '')}.</span>`] : [];
	const places = Object.entries(x.from).map(([page, q]) => `${fmt(q)} ${+page ? `da Kafra p.${page}` : 'da Mochila'}`), kept = Object.entries(x.put).map(([page, q]) => `${fmt(q)} no depósito ${page}`);
	if (places.length) parts.push(`Ingredientes: ${places.join(', ')}.`);
	if (kept.length) parts.push(`Guardou na Kafra: ${kept.join(', ')}.`);
	const sub = [total > 1 && `${fmt(g.ok)} de ${fmt(total)} deram certo`, g.caps && `${fmt(g.caps)} no capricho`, g.saved && `${fmt(g.saved)} sem gastar ingrediente`, g.xp && `+${fmt(g.xp)} EXP`, g.noexp && `<span class="cz-warn">${fmt(g.noexp)} sem EXP: use os que já fez</span>`].filter(Boolean).join(' · ');
	return `<div class="cz-res ${tone}"><b class="n">${n ? `+${fmt(n)}` : tone === 'bad' ? '✕' : '!'}</b><div class="t"><b>${items || `${label(x.r.item)}: ${esc(title.toLowerCase())}`}</b> <span>${sub}</span>${total > 1 ? `<div class="cz-split"><i style="width:${g.ok / total * 100}%"></i></div>` : ''}${parts.length ? `<small>${parts.join(' ')}</small>` : ''}</div></div>`;
}
function flash(tone) { const box = win.__active && $('.cz-out'); if (box && prefs.fx !== 'off') box.classList.add(`flash-${tone}`); }
/** Nível, primeira vez, estrela e pedido: um aviso só no alto da tela, com o mais importante. */
function celebrate(list) {
	const g = list.reduce((a, x) => ({ lv: [Math.min(a.lv[0], x.g.lv[0]), Math.max(a.lv[1], x.g.lv[1])], first: a.first + x.g.first.length, star: [...a.star, ...x.g.star], ped: [...a.ped, ...x.g.ped] }), { lv: [999, 0], first: 0, star: [], ped: [] });
	const lines = [], up = g.lv[1] > g.lv[0];
	if (up) {
		const fresh = (C?.recipes || []).filter(r => r.level > g.lv[0] && r.level <= g.lv[1]), tec = TECS.filter(t => t[0] > g.lv[0] && t[0] <= g.lv[1]);
		for (const t of tec) lines.push(`Técnica nova: ${t[1]}`);
		if (fresh.length) lines.push(fresh.length > 3 ? `${fresh.length} receitas novas` : `Receita nova: ${fresh.map(r => nameOf(r.item)).join(', ')}`);
	}
	if (g.ped.length) lines.push(g.ped.includes(3) ? 'Os três pedidos do dia entregues!' : `Pedido do dia entregue${g.ped.length > 1 ? ` (${g.ped.length})` : ''}`);
	for (const [i, n] of g.star.slice(0, 2)) lines.push(`${nameOf(C?.get(i)?.item)}: ${n} ${n === 1 ? 'estrela' : 'estrelas'}`);
	if (g.first) lines.push(g.first === 1 ? 'Primeira vez deste prato: bônus de EXP' : `${g.first} pratos pela primeira vez: bônus de EXP`);
	if (lines.length || up) NotifyCenter.aviso({ icon: '🍲', title: up ? `Cozinha nível ${g.lv[1]}!` : 'Cozinha', text: lines.join(' · ') || titleOf(g.lv[1]), cls: up ? 'fav' : 'rank', click: () => { tab = up ? 'lv' : 'ped'; win.open(); drawPane(); } });
}

// ---------------------------------------------------------------- cozinhar
const craft = runner({
	request, label, itemOf: i => C.get(i)?.item, dest: () => prefs.dest, all: () => prefs.all,
	line: (r, left, key) => `make ${r.i} ${left} ${src()} ${prefs.chain ? 1 : 0} ${run?.point || 0} ${key}`,
	stops: { zeny: 'acabou o zeny', day: 'chegou ao limite de hoje', busy: 'a Kafra mudou no meio; os itens foram relidos' },
	show({ head, done, goal, made }) {
		const text = head.replace(/^Fazendo/, 'Cozinhando'), n = Object.values(made).reduce((a, b) => a + b, 0);
		out = `<b>${text}</b> · ${fmt(done)} de ${fmt(goal)}<div class="ui-progress ok" style="--v:${Math.round(done / goal * 100)}%"><i></i></div>${Object.entries(made).map(([i, q]) => `${label(i)}: ${fmt(q)}`).join(' · ')}`;
		const box = win.__active && $('.cz-out');
		if (box) box.innerHTML = out;
		scene.progress({ sub: `${strip(text)} · ${fmt(done)} de ${fmt(goal)}${n ? ` · +${fmt(n)}` : ''}`, ratio: done / goal });
	},
	long(job) { if (job.short) { job.short = false; drawPane(); } },
	answer(a) {
		gain.xp += a.xp; gain.noexp += a.noexp || 0; gain.lv = [Math.min(gain.lv[0], a.lv[0]), Math.max(gain.lv[1], a.lv[1])];
		gain.first.push(...a.first); gain.star.push(...a.star); gain.ped.push(...a.ped);
		for (const s of a.a) if (s[0] === run?.recipe) { gain.ok += s[4][0]; gain.caps += s[4][1]; gain.burnt += s[4][2]; gain.saved += s[4][3]; }
	},
});
async function cook(r, n) {
	gain = { xp: 0, noexp: 0, lv: [999, 0], first: [], star: [], ped: [], ok: 0, caps: 0, burnt: 0, saved: 0 };
	const x = await craft.make(r, n, run);
	x.g = gain;
	return x;
}
/** ExtensionBridge: "@@event cozinha receitas" (o admin mudou uma receita) ou "guardou …" (CraftKit). */
win.serverEvent = text => {
	if (text.startsWith('npc ')) { if (data?.npc) data.npc.ok = +text.slice(4); if (win.__active && C && !run && !point) drawPane(); return; }   // falou com o NPC do ofício ou saiu de perto (#1437)
	if (text === 'receitas') { rows.clear(); terms.clear(); globalThis.__cozinhaReceitas?.changed?.(); changed(200); return; }
	if (text.startsWith('mesa ')) { Mesa.read(text.slice(5)); return; }
	if (text.startsWith('salvou ')) {   // golpe fatal evitado por uma comida ou revestimento (#1401)
		const s = Number(text.slice(7)) || 0;
		NotifyCenter.aviso({ icon: '🛡', title: 'Golpe fatal evitado!', text: `Pode acontecer de novo em ${s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`}.`, cls: 'fav' });
		return;
	}
	if (text.startsWith('nivel ')) {   // subiu usando um prato, não cozinhando (#1341)
		celebrate([{ g: { lv: text.split(' ').slice(1).map(Number), first: [], star: [], ped: [] } }]);
		changed(400);
		return;
	}
	craft.serverEvent(text);
};
async function finish(list) { run = null; await refresh(); if (C) celebrate(list); if (deposits.length) loadDeposits(); }
/** Muito feito e sem usar não dá EXP: pergunta antes (#1484). No ponto, pergunta antes de acender o fogo. */
const sure = jobs => OficioKit.semExp(win, jobs, C, data.cfg);
const askOne = async () => { const r = current(); if (r && !away() && await sure([[r, prefs.n]])) makeOne(); };
const askQueue = async () => { if (!away() && await sure(queue.map(j => [C.get(j.i), j.n]))) makeQueue(); };
const askPoint = async () => { const r = current(); if (r && !away() && await sure([[r, Math.min(prefs.n, data.cfg.ponto_lote)]])) startPoint(); };
/** aim: 0 normal, 1 bom, 2 perfeito (ponto certo). */
async function makeOne(aim = 0, limit = MAX_USES) {
	const r = current(), n = r && Math.min(prefs.n, C.most(r), limit);
	if (run || !n || !r.open || away()) return;
	run = { recipe: r.i, stop: false, short: n <= ACT, point: aim };
	out = '';
	drawPane();
	working(r, n);
	const since = performance.now(), x = await cook(r, n);
	await suspense(since);
	reveal(x);
	out = card(x);
	await finish([x]);
	flash(toneOf(x));
	const [title, sub] = verdict(x);
	setMessage(`${title}${/[!.]$/.test(title) ? '' : ' ·'} ${x.done && x.why ? `parou: ${strip(x.why)}` : sub}`, toneOf(x) !== 'ok' ? 'bad' : x.why ? 'warn' : 'ok');
}
async function makeQueue() {
	if (run || point || !queue.length || away()) return;
	run = { stop: false };
	const cards = [], results = [];
	let short = 0;
	for (const job of queue) job.st = '';
	for (const job of queue) {
		if (run.stop) break;
		const r = C.get(job.i);
		run.recipe = job.i;
		job.st = 'cozinhando…';
		drawPane();
		working(r, job.n);
		const since = performance.now(), x = await cook(r, job.n);
		await suspense(since);
		reveal(x);
		job.st = x.done >= x.goal ? '<span class="ui-up">feito</span>' : `<span class="cz-bad">${fmt(x.done)} de ${fmt(x.goal)}</span>`;
		short += x.done < x.goal || toneOf(x) !== 'ok' ? 1 : 0;
		cards.push(card(x));
		results.push(x);
		out = cards.join('');
		drawPane();
		if (job !== queue.at(-1)) await suspense(performance.now());   // dá tempo de ver cada resultado
	}
	await finish(results);
	flash(short ? 'warn' : 'ok');
	setMessage(short ? `Fila terminada; ${short} ${short > 1 ? 'não saíram' : 'não saiu'} por inteiro.` : 'Fila terminada.', short ? 'warn' : 'ok');
}

// ---------------------------------------------------------------- ponto certo: o ponteiro vai e volta; tirar no dourado
const GOOD = .11, BEST = .035, LAPS = 5;   // metade da largura de cada faixa; idas e voltas até queimar a chance
function startPoint() {
	const r = current();
	if (run || point || !r?.open || !C.most(r) || away()) return;
	scene.clear();
	const layer = $('.cz-point'), needle = layer.querySelector('u'), at = .3 + Math.random() * .55, place = (node, half) => { node.style.left = `${(at - half) * 100}%`; node.style.width = `${half * 200}%`; };
	place(layer.querySelector('.good'), GOOD);
	place(layer.querySelector('.best'), BEST);
	out = '';
	point = { at, since: performance.now(), lap: 1300 - Math.min(500, r.level * 5), frame: 0 };   // prato difícil anda mais rápido
	layer.classList.add('on');
	const step = () => {
		if (!point) return;
		if (performance.now() - point.since > point.lap * LAPS * 2) { pull(true); return; }
		needle.style.left = `${needleAt() * 100}%`;
		point.frame = requestAnimationFrame(step);
	};
	step();
	drawPane();
}
function needleAt() { const t = (performance.now() - point.since) / point.lap % 2; return t < 1 ? t : 2 - t; }
function stopPoint() { if (!point) return; cancelAnimationFrame(point.frame); point = null; $('.cz-point').classList.remove('on'); }
function pull(late = false) {
	if (!point) return;
	const off = Math.abs(needleAt() - point.at), aim = late || off > GOOD ? 0 : off > BEST ? 1 : 2;
	stopPoint();
	setMessage(aim === 2 ? 'Ponto perfeito!' : aim ? 'Bom ponto!' : 'Passou do ponto: sai como sempre.', aim ? 'ok' : 'warn');
	makeOne(aim, data.cfg.ponto_lote);
}

function enqueue(r) {
	for (const j of queue) j.st = '';
	queue.push({ i: r.i, n: prefs.n });
	drawPane();
	setMessage(`${nameOf(r.item)} ×${fmt(prefs.n)} na fila.`, 'ok');
}
async function swapOrder(k) {
	try { await request(`troca ${k}`); setMessage('Pedido trocado.', 'ok'); } catch (error) { setMessage(error.message, 'bad'); }
	refresh();
}
function see(i, n = 0) { sel = i; tab = 'rec'; out = ''; if (n) prefs.n = n; if (query) { query = ''; $('.cz-search').value = ''; } prefs.fam = 'all'; prefs.book = isClassic(C.get(i)) ? 'old' : 'own'; prefs.only = false; save(); drawFamilies(); drawList(); drawPane(); rows.get(i) && scrollRow(rows.get(i)); }
function scrollRow(row) { const box = $('.cz-list'); box.scrollTop += row.getBoundingClientRect().top - box.getBoundingClientRect().top - 60; }

// ---------------------------------------------------------------- configurar (GM)
let config = null;
async function openConfig() {
	try { config = await request('cfg'); } catch (error) { setMessage(error.message, 'bad'); return; }
	fillConfig(config.now);
	$('.cz-setlv').value = data.lv;
	$('.cz-config').hidden = false;
}
const fillConfig = values => $$('[data-cfg]').forEach(n => { n.value = values[n.dataset.cfg]; });
async function saveConfig() {
	const list = $$('[data-cfg]').filter(n => n.value !== '' && Number(n.value) !== config.now[n.dataset.cfg]).map(n => `${n.dataset.cfg}=${Math.trunc(Number(n.value) || 0)}`);
	if (list.length) {
		try { await request(`cfgset ${list.join(',')}`); } catch (error) { setMessage(error.message, 'bad'); return; }
		setMessage('Configuração da Cozinha salva; já vale para todos.', 'ok');
		refresh();
	}
	$('.cz-config').hidden = true;
}
async function setLevel() {
	const lv = Number($('.cz-setlv').value);
	try { await request(`nivel ${lv}`); setMessage(`Sua Cozinha está no nível ${lv}.`, 'ok'); refresh(); } catch (error) { setMessage(error.message, 'bad'); }
}

// ---------------------------------------------------------------- janela
win.setTransport = fn => { ask = fn; };
win.open = function () { keepOpen = true; if (!this.__active) this.append(); if (!run) refresh(); if (!deposits.length) loadDeposits(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
function onClick(event) {
	const b = event.target.closest('button, [data-r], [data-see], [data-map]'), d = b?.dataset;
	if (!b || b.disabled) return;
	if (d.act === 'pull') { pull(); return; }
	if (d.act === 'stop') { if (run) { run.stop = true; b.disabled = true; b.textContent = 'Parando…'; } return; }
	if (point || !C) return;
	if (d.book || d.fam) { if (run) return; if (d.book) prefs.book = d.book; prefs.fam = d.fam || 'all'; save(); query = ''; const box = $('.cz-search'); box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); drawFamilies(); drawList(); return; }
	if (b.classList.contains('cz-only')) { prefs.only = !prefs.only; save(); drawList(); return; }
	if (d.map) { WorldData.actions?.open?.(d.map); return; }
	if (run) return;
	if (d.r || d.tab) scene.clear();
	if (d.r) { sel = +d.r; if (tab !== 'hunt') tab = 'rec'; out = ''; drawList(); drawPane(); }
	else if (d.see) see(+d.see, +d.want || 0);
	else if (d.tab) { tab = d.tab; out = ''; drawPane(); }
	else if (d.first) { prefs.first = d.first; save(); refresh(); }
	else if (d.n) { prefs.n = d.n === 'max' ? Math.max(1, C.most(current())) : +d.n; save(); drawPane(); }
	else if (d.del) { queue.splice(+d.del, 1); drawPane(); }
	else if (d.swap) swapOrder(+d.swap);
	else if (d.act === 'hunt') { const at = b.getBoundingClientRect(); UsarNaCacada.abrir(current().item, at.left, at.bottom + 2, win); }
	else if (d.act === 'make') askOne();
	else if (d.act === 'point') askPoint();
	else if (d.act === 'drops') drawPane();
	else if (d.act === 'runq') askQueue();
	else if (d.act === 'clearq') { queue = []; out = ''; drawPane(); }
	else if (d.act === 'queue') enqueue(current());
}
function onChange(event) {
	const n = event.target, busy = run || point;
	if (n.classList.contains('cz-kafra')) { if (busy) { n.checked = prefs.kafra; return; } prefs.kafra = n.checked; save(); refresh(); }
	else if (n.classList.contains('cz-chain')) { if (busy) { n.checked = prefs.chain; return; } prefs.chain = n.checked; save(); recount(); drawList(); drawPane(); }
	else if (n.classList.contains('cz-n')) { prefs.n = Math.max(1, Math.min(MAX_USES, Number(n.value.replace(/\D/g, '')) || 1)); save(); if (!busy) drawPane(); }
	else if (n.classList.contains('cz-dest')) { prefs.dest = n.value; if (n.value === 'stop') prefs.all = false; save(); drawDest(); $('.cz-all').checked = prefs.all; }
	else if (n.classList.contains('cz-warnend')) { Mesa.prefs.warn = n.checked; Mesa.prefs.save?.(); }
	else if (n.classList.contains('cz-all')) { prefs.all = n.checked; save(); }
	else if (n.classList.contains('cz-fxsel')) { prefs.fx = n.value; save(); if (n.value === 'off') scene.clear(); }
}
win.init = function () {
	const r = this.getRoot();
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.cz-title');
	$('.cz-close').addEventListener('click', () => this.close());
	const mapButton = m => `<button class="ui-btn sm" data-go="map:${m}" data-map="${m}">${esc(mapLabel(m))}</button>`;
	guide = WinGuide.attach(win, { title: 'Como funciona a Cozinha', topics: () => topics(() => ({ data, C, name: label, map: mapButton })), paint: fillSlots, go: where => { if (where.startsWith('map:')) WorldData.actions?.open?.(where.slice(4)); else if (!run && !point && C) { tab = where; out = ''; drawPane(); } } });
	$('.cz-help').addEventListener('click', () => guide.open());
	$('.cz-refresh').addEventListener('click', () => { if (!run && !point) { hunt.limpar(); refresh(); loadDeposits(); } });
	$('.cz-admin').addEventListener('click', openConfig);
	$('.cz-recipes').addEventListener('click', () => UIManager.getComponent('CozinhaReceitas').open());
	$('.cz-config-cancel').addEventListener('click', () => { $('.cz-config').hidden = true; });
	$('.cz-config-default').addEventListener('click', () => fillConfig(config.def));
	$('.cz-config-save').addEventListener('click', saveConfig);
	$('.cz-setlv-go').addEventListener('click', setLevel);
	let typing = null;
	$('.cz-search').addEventListener('input', event => { query = event.target.value.trim(); clearTimeout(typing); typing = setTimeout(() => { if (win.__active && C) drawList(); }, 120); });
	$('.cz-main').addEventListener('click', onClick);
	$('.cz-first').addEventListener('click', onClick);
	r.addEventListener('change', onChange);
	r.addEventListener('keydown', event => {   // número e busca não viram tecla do jogo
		if (event.target.matches('input') && event.key !== 'Escape') { event.stopPropagation(); if (event.key === 'Enter' && event.target.classList.contains('cz-n')) event.target.blur(); }
	});
	MapTooltip.delegate(r, '[data-map]', n => n.dataset.map, { foot: ['Clique: ficha no Atlas'] });
	scene = StageFx.attach($('.cz-scene'), { mode: () => prefs.fx === 'win' ? 'full' : prefs.fx, slim: () => tab === 'queue' });
	$('.cz-fxsel').value = prefs.fx;
	resizer = WinResize.attach(win, { box: () => $('#CozinhaWindow'), prefs, min: { w: 1100, h: 700 } });
	keyControl = mountHotkeyControl({ root: r, record: $('.cz-key'), clear: $('.cz-key-clear'), theme: 'dark', get: hotkey.key, set: hotkey.set });
	MarketPrices.onChange(() => { if (win.__active && tab === 'rec' && !run && !point && C && !root().activeElement?.matches?.('.cz-n')) drawPane(); });
	Mesa.onChange(drawMesa);
	window.addEventListener('ro-drops', () => hunt.limpar());   // drop editado no jogo
};
win.onAppend = function () { resizer?.apply(); hookInventory(); draw(); clearInterval(tick); tick = setInterval(drawMesa, 10000); if (dirty) changed(2500); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const open = $$('.ui-dialog').find(d => !d.hidden);
	if (open) open.hidden = true;
	else if (point) { stopPoint(); drawPane(); }
	else this.close();
	return false;
};
win.onRemove = function () {
	// Troca de mapa também passa aqui: o pedido em voo termina no servidor; a janela não pede o próximo.
	if (run) run.stop = true;
	stopPoint();
	clearInterval(tick);
	keyControl?.cancel?.();
	clearTimeout(timer); timer = null;
	$$('.ui-dialog').forEach(d => { d.hidden = true; });
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; save();
};
/** Troca de personagem do grupo (#801): a mochila é do personagem novo; o nível é o mesmo, da conta. */
win.onTrocaPersonagem = function () {
	if (run) run.stop = true;
	stopPoint();
	data = null; C = null; queue = []; out = ''; rows.clear();
	if (!this.__active) { dirty = true; return; }
	hookInventory();
	refresh();
};
icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
icon.onAppend = function () { hookInventory(); if (keepOpen && !win.__active) win.append(); };
globalThis.__cozinhaWindow = win;
export const cozinhaIcon = UIManager.addComponent(icon);
const hotkey = Hotkeys.register({
	id: 'cozinha.open', label: 'Abrir a Cozinha', module: 'Cozinha', group: 'midgard', icon: cozinhaIcon,
	legacy: { prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});

export default UIManager.addComponent(win);
