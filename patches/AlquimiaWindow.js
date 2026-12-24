/**
 * Alquimia (épico 59): todas as receitas de alquimia numa janela, em lote, com os materiais da Kafra. O servidor sorteia, tira os
 * materiais e confere tudo (protocolo em third-party/midgard/files/src/map/midgard/alquimia.hpp); as contas da tela ficam no
 * AlquimiaConta.js. Prévia aprovada: docs/alquimia/preview.html. Instalado por scripts/mochila/alquimia.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import MarketPrices from 'UI/Components/MarketPrices/MarketPrices.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import StageFx from 'UI/Components/UiTheme/StageFx.js';
import { playOnce } from 'UI/Components/ItemVisual/ItemVisual.js';
import { FAMILIES, KITS, MAX_USES, SKILL_NAME, conta, inFamily } from './AlquimiaConta.js';
import html from './AlquimiaWindow.html?raw';
import css from './AlquimiaWindow.css?raw';

const win = new GUIComponent('AlquimiaWindow', css);
win.render = () => html;

const icon = new GUIComponent('AlquimiaIcon', ':host{--ui-mod:#6fae7c;right:51px;top:121px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button class="ui-hudbtn" title="Alquimia"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/><path style="stroke:var(--ui-gold)" d="M8 15h8M11 18h.01M14 12h.01"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('AlquimiaWindow', { x: 260, y: 80, w: 0, h: 0, hotkey: null, kafra: true, first: 'bag', chain: true, fam: 'pot', only: false, n: 100, dest: 'auto', all: false }, 1.0);
prefs.fx ??= 'full';   // efeito do resultado (#1201): full (janela, personagem e som), win (só a janela), low, off
const src = () => prefs.kafra ? (prefs.first === 'kafra' ? 2 : 1) : 0;

let ask = null, keepOpen = false, keyControl = null, resizer = null, hookedUI = null;
let data = null, C = null;            // resposta do "list" e a conta sobre ela
let deposits = [], fame = null;
let sel = 0, tab = 'rec', query = '', out = '', queue = [], run = null;   // run = { recipe, stop, id }
let epoch = 0, dirty = false, timer = null, waiting = null;

const root = () => win.getRoot();
const $ = s => root().querySelector(s);
const $$ = s => [...root().querySelectorAll(s)];
const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
const pct = n => `${(n / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const plain = id => ({ ITID: id, IsIdentified: 1 });
const nameOf = id => itemName(plain(id));
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const label = id => esc(nameOf(id));
const skillOf = r => r.own ? 'Receita especial' : SKILL_NAME[r.skill];
const familyTest = key => { const f = FAMILIES.find(x => x[0] === key); return f?.[3] ? r => inFamily(f, r) : null; };
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const sleep = ms => new Promise(done => setTimeout(done, ms));
const save = () => prefs.save?.();
const slot = id => `<span class="islot" data-slot="${id}"></span>`;
const fillSlots = box => box.querySelectorAll('[data-slot]').forEach(s => ItemSlot.fill(s, plain(+s.dataset.slot), { count: 0 }));

function setMessage(text, tone = '') { const box = $('.aq-message'); box.textContent = text; box.title = text; box.className = `aq-message ${tone}`; UiTheme.winResult(win, text, tone); }
async function request(line, cmd = 'alqui', timeout = 15000) {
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
		recount();
		pruneQueue();
		if (!C.get(sel)) sel = (C.byItem(504) || C.recipes[0])?.i ?? 0;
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
async function loadFame() {
	try { fame = await request('fame'); } catch (error) { fame = null; setMessage(error.message, 'bad'); }
	if (win.__active && tab === 'fame') drawPane();
}
function changed(wait = 600) {
	dirty = true;
	if (!win.__active || timer) return;
	timer = setTimeout(() => { timer = null; if (win.__active && dirty && !run) refresh(); }, wait);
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
const rows = new Map();   // índice da receita -> linha pronta (DESEMPENHO.md: a busca não recria a lista)
function draw() {
	if (!win.__active) return;
	$('.aq-kafra').checked = prefs.kafra;
	$$('.aq-first button').forEach(b => { b.classList.toggle('on', b.dataset.first === (prefs.kafra ? prefs.first : 'bag')); b.disabled = !prefs.kafra; });
	$('.aq-all').checked = prefs.all;
	drawDest();
	if (!data) return;
	$('.aq-who').innerHTML = data.can === 2 ? '<b>Pelo Legado do Biolo</b> · skills de alquimia no máximo' : data.can === 1 ? '<b>Alchemist</b> · usa as skills que este personagem aprendeu' : '';
	$('.aq-admin').disabled = $('.aq-recipes').disabled = !data.admin;
	const lock = $('.aq-lock');
	lock.hidden = data.can > 0;
	if (!data.can) { lock.innerHTML = `<div>A Alquimia é do <b>Alchemist</b> e das classes acima dele.<br>No Legado, o caminho do <b>Biolo no nível ${data.cfg.nivel || 200}</b> libera para todos os personagens da conta.</div>`; return; }
	drawFamilies(); drawList(); drawPane();
}
function drawDest() {
	const box = $('.aq-dest'), options = [['auto', 'Depósito certo do item'], ...deposits.map(d => [String(d.page), `Depósito ${d.page}${d.name ? ` · ${d.name}` : ''} (${d.used}/${d.max})`]), ['stop', 'Só parar']];
	if (prefs.dest !== 'auto' && prefs.dest !== 'stop' && !options.some(o => o[0] === prefs.dest)) options.push([prefs.dest, `Depósito ${prefs.dest}`]);
	const text = options.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('');
	if (box.dataset.html !== text) { box.dataset.html = text; box.innerHTML = text; }
	box.value = prefs.dest;
	$('.aq-all').disabled = prefs.dest === 'stop';
}
function drawFamilies() {
	const box = $('.aq-fam'), counts = FAMILIES.map(f => f[3] ? C.recipes.filter(r => inFamily(f, r)).length : KITS.length), key = counts.join();
	if (box.dataset.counts !== key) {   // não `children.length`: o jogo já pôs a barra de rolagem dele aqui dentro
		box.dataset.counts = key;
		box.querySelectorAll('button').forEach(b => b.remove());
		const add = (key, name, item, count) => {
			const b = document.createElement('button');
			b.dataset.fam = key;
			b.innerHTML = `<span class="n">${name}</span><small>${count}</small>`;
			if (item) b.prepend(ItemSlot.img(plain(item)));
			box.append(b);
		};
		add('all', 'Todas', 0, C.recipes.length);
		FAMILIES.forEach(([key, name, item], k) => { if (counts[k]) add(key, name, item || C.recipes.find(familyTest(key))?.item, counts[k]); });
		if (prefs.fam !== 'all' && !box.querySelector(`[data-fam="${prefs.fam}"]`)) prefs.fam = 'all';   // a família ficou sem receitas
	}
	for (const b of box.querySelectorAll('button')) b.classList.toggle('on', b.dataset.fam === prefs.fam);
}
const perUse = r => r.high > 1 ? `${(r.mean / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} por vez` : '1 por vez';
const blocked = r => r.open ? '' : (data.lv ?? 999) < r.level ? `precisa do nível ${r.level}` : !r.known ? `precisa de ${SKILL_NAME[r.skill]}` : `falta ${nameOf(r.book)}`;
const extras = r => [r.zeny && `${fmt(r.zeny)} z por vez`, r.level && `nível ${r.level}`, r.day && `${fmt(r.used)} de ${fmt(r.day)} hoje`].filter(Boolean).join(' · ');
function rowOf(r) {
	let row = rows.get(r.i);
	if (!row) {
		row = document.createElement('div');
		row.dataset.r = r.i;
		row.innerHTML = `${slot(r.item)}<span class="nm"><span>${label(r.item)}</span><small></small></span><span class="can"></span>`;
		fillSlots(row);
		rows.set(r.i, row);
	}
	const most = r.open ? C.most(r) : 0, wide = query || prefs.fam === 'all', set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
	row.className = `aq-row${r.i === sel ? ' on' : ''}${r.open ? '' : ' off'}`;
	set(row.querySelector('small'), blocked(r) || `${r.chance < 10000 ? `${pct(r.chance)} · ` : ''}${perUse(r)}${wide ? ` · ${skillOf(r)}` : ''}`);
	const can = row.lastElementChild;
	can.classList.toggle('y', most > 0);
	set(can, r.open ? (most >= MAX_USES ? '30 mil+' : `${fmt(most)}×`) : '');
	return row;
}
const terms = new Map();
const termOf = r => { if (!terms.has(r.i)) terms.set(r.i, norm([r.item, ...r.mats.map(m => m[0])].map(nameOf).join(' '))); return terms.get(r.i); };
function drawList() {
	const box = $('.aq-list'), test = familyTest(prefs.fam), q = norm(query), top = box.scrollTop;
	$('.aq-only').classList.toggle('on', prefs.only);
	if (prefs.fam === 'tw' && !q) {
		box.innerHTML = KITS.map(([name, list], k) => `<div class="aq-row" data-kit="${k}">${slot(list.at(-1)[0])}<span class="nm"><b>${name}</b><small>${kitText(list)}</small></span></div>`).join('');
		fillSlots(box);
		return;
	}
	const list = C.recipes.filter(r => q ? termOf(r).includes(q) : prefs.fam === 'all' || test?.(r)).filter(r => !prefs.only || (r.open && C.most(r) > 0));
	box.replaceChildren(...list.map(rowOf));
	if (!list.length) box.innerHTML = '<div class="ui-empty">Nenhuma receita aqui.</div>';
	box.scrollTop = top;
}
const kitText = list => list.map(([id, n]) => `${label(id)} ×${n}`).join(', ');
const current = () => C?.get(sel);
/** Receita que saiu do jogo (o admin desligou) não fica na fila. */
const pruneQueue = () => { queue = queue.filter(j => C.get(j.i)); };

function drawPane() {
	if (!win.__active || !data?.can) return;
	$$('.aq-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
	$('.aq-count').textContent = `(${queue.length})`;
	const pane = $('.aq-pane');
	const mats = pane.querySelector('.aq-mats, .aq-queue'), top = mats?.scrollTop || 0;
	pane.innerHTML = tab === 'queue' ? queueHtml() : tab === 'fame' ? fameHtml() : recipeHtml();
	fillSlots(pane);
	const now = pane.querySelector('.aq-mats, .aq-queue');
	if (now) now.scrollTop = top;
}
const idle = text => `<span class="ui-muted">${text}</span>`;
function recipeHtml() {
	const r = current();
	if (!r) return '<div class="ui-empty">Escolha uma receita.</div>';
	const n = prefs.n, p = C.plan(r, n), most = C.most(r), got = n * r.mean / 100;
	MarketPrices.want([r.item, ...Object.keys(p.use).map(Number), ...Object.keys(p.lack).map(Number)]);
	const price = id => MarketPrices.price(id), all = [...Object.entries(p.use), ...Object.entries(p.lack)];
	const cost = all.some(([id]) => price(id) === undefined) ? null : all.reduce((sum, [id, q]) => sum + price(id) * q, r.zeny * n);
	const sell = price(r.item) === undefined ? null : got * price(r.item), gain = cost === null || sell === null ? null : sell - cost;
	const zeny = v => v === null ? '…' : `${fmt(v)} z`;
	const direct = C.mats(r, n), extra = Object.keys(p.lack).map(Number).filter(id => !direct.some(m => m[0] === id));
	const matRow = (id, q, note = '') => {
		const lack = p.lack[id] || 0, pages = C.pages(id).map(([page, k]) => `p.${page} ×${fmt(k)}`).join(' · ');
		return `<tr><td><span class="mt">${slot(id)}<span>${label(id)}${note}</span></span></td><td>${q ? fmt(q) : '—'}</td><td>${fmt(C.bag(id))}</td><td class="k" title="${pages}">${prefs.kafra ? fmt(C.stored(id)) : '—'}</td>
			<td>${lack ? `<span class="lack">falta ${fmt(lack)}</span>` : q > C.have(id) ? '<span class="ui-tag info">faz antes</span>' : '<span class="ui-tag ok">tem</span>'}</td></tr>`;
	};
	const before = p.steps.slice(0, -1);
	const steps = before.length ? `Faz nesta ordem: ${p.steps.map(([s, k], i) => `${i + 1}. <b>${label(s.item)}</b> ${fmt(k)}×`).join(' → ')}<br>A conta já inclui as falhas: ${before.map(([s]) => `${label(s.item)} sai em ${pct(s.chance)}`).join(', ')}.`
		: prefs.chain ? 'Nenhum intermediário a fazer.' : 'Intermediários desligados: usa só o que já está pronto.';
	const why = blocked(r), can = Math.min(n, most);
	return `<div class="aq-stage"><div class="aq-pot">${slot(r.item)}</div><h3>${label(r.item)}</h3>
			<div class="aq-chance"><b>${pct(r.chance)}</b><div class="ui-progress ok" style="--v:${r.chance / 100}%"><i></i></div><span class="per">${r.high > 1 ? r.low === r.high ? `${r.high} por vez` : `${r.low} a ${r.high} por vez` : '1 por vez'}</span></div>
			<div class="aq-note" title="${esc(extras(r))}">${skillOf(r)}${extras(r) ? ` · ${esc(extras(r))}` : ''}${r.book && data.cfg.livros ? ` · Livro: ${label(r.book)}` : ''}</div></div>
		<div class="aq-qty"><span>Fazer</span><input class="ui-input aq-n" inputmode="numeric" maxlength="6" value="${n}"><span class="ui-seg">${[10, 50, 100, 200].map(k => `<button data-n="${k}" class="${n === k ? 'on' : ''}">${k}</button>`).join('')}<button data-n="max">Máximo</button></span><span class="mx">dá para ${most >= MAX_USES ? '30 mil+' : fmt(most)}</span><span class="grow"></span>
			<label class="ui-switch" title="Faz antes o que falta e também é de alquimia, como o Alcohol do Fire Bottle"><input type="checkbox" class="aq-chain" ${prefs.chain ? 'checked' : ''}><i></i>Intermediários</label></div>
		<div class="aq-mats"><table><tr><th>Material</th><th>Precisa</th><th>Mochila</th><th>Kafra</th><th>Situação</th></tr>${direct.map(([id, q]) => matRow(id, q)).join('')}${extra.map(id => matRow(id, 0, ' <small class="ui-muted">(do intermediário)</small>')).join('')}</table></div>
		<div class="aq-steps">${steps}</div>
		<div class="aq-cost"><div><small>Sai em média</small><b>${fmt(got)}</b> un.</div><div title="Preço base do Mercado Central de tudo o que a receita gasta"><small>Custo dos materiais</small><b class="ui-zeny">${zeny(cost)}</b></div><div title="Preço base do Mercado Central"><small>Valor do resultado</small><b class="ui-zeny">${zeny(sell)}</b></div><div><small>${gain !== null && gain < 0 ? 'Prejuízo' : 'Lucro'}</small><b class="${gain === null ? '' : gain < 0 ? 'ui-down' : 'ui-up'}">${zeny(gain === null ? null : Math.abs(gain))}</b></div></div>
		<div class="aq-go">${run ? run.short ? '<button class="ui-btn lg pri main" disabled>Fazendo…</button>' : '<button class="ui-btn lg danger main" data-act="stop">Parar</button>' : `<button class="ui-btn lg pri main" data-act="make" ${why || !can ? 'disabled' : ''}>${why ? esc(why[0].toUpperCase() + why.slice(1)) : can ? `Fazer ${fmt(can)}${can < n ? ' (o que dá)' : ''}` : r.day && r.used >= r.day ? 'Limite de hoje usado' : r.zeny > data.zeny ? 'Falta zeny' : 'Falta material'}</button>`}<button class="ui-btn lg side" data-act="queue" ${why || run ? 'disabled' : ''}>Pôr na fila</button></div>
		<div class="aq-out">${out || idle('O resultado aparece aqui. Nunca compra nada: se faltar material, para e avisa.')}</div>`;
}
function queueHtml() {
	const taken = {};   // a receita de baixo não conta o material que a de cima vai gastar
	const list = queue.map((job, k) => {
		const r = C.get(job.i), most = C.most(r, taken);
		C.plan(r, Math.min(most, job.n), taken);
		return `<div class="aq-row">${slot(r.item)}<span class="nm"><b>${label(r.item)} ×${fmt(job.n)}</b><small>${skillOf(r)}</small></span><span class="st">${job.st || (blocked(r) ? `<span class="aq-bad">${esc(blocked(r))}</span>` : most >= job.n ? 'pronto para fazer' : `<span class="aq-bad">material para ${fmt(most)}</span>`)}</span><button class="ui-iconbtn" data-del="${k}" title="Tirar da fila" ${run ? 'disabled' : ''}>×</button></div>`;
	}).join('');
	return `<div class="aq-kits">${KITS.map(([name, items], k) => `<button data-kit="${k}"><b>${name}</b><small>${kitText(items)}</small></button>`).join('')}</div>
		<div class="aq-queue">${list || '<div class="ui-empty">Fila vazia. Clique num kit do Twilight ou em "Pôr na fila" numa receita.</div>'}</div>
		<div class="aq-go">${run ? '<button class="ui-btn lg danger main" data-act="stop">Parar</button>' : `<button class="ui-btn lg pri main" data-act="runq" ${queue.length ? '' : 'disabled'}>Fazer a fila</button>`}<button class="ui-btn lg side" data-act="clearq" ${queue.length && !run ? '' : 'disabled'}>Esvaziar</button></div>
		<div class="aq-out">${out || idle('Faz uma receita depois da outra. Se uma parar por falta de material, passa para a próxima e avisa no fim.')}</div>`;
}
const GRADE = ['odeia você', 'não gosta de você', 'desconfiado', 'tímido', 'neutro', 'amigável', 'leal'];
function fameHtml() {
	if (!fame) return '<div class="ui-empty">Lendo…</div>';
	const f = fame, h = f.hom, can = id => f.sk[id] > 0;
	const card = !f.class ? '<div class="ui-row"><div class="lab">Só Alchemist<small>este personagem usa a Alquimia pelo Legado: não entra no ranking</small></div></div>'
		: `<div class="ui-row"><div class="lab">Seus pontos<small>posição no ranking do servidor</small></div><b>${fmt(f.points)}</b> <span class="ui-tag ${f.rank ? 'ok' : ''}">${f.rank ? `${f.rank}º lugar` : 'fora do top 10'}</span></div>
		<div class="ui-row"><div class="lab">Slim Potions em sequência<small>3, 5, 7 e 10 seguidas sem falhar dão pontos</small></div><b>${f.streak} de 10</b></div>
		<div class="ui-row"><div class="lab">Poção assinada<small>a de quem está no top 10 cura mais</small></div><span class="ui-tag ${f.rank ? 'ok' : ''}">${f.rank ? 'vale para você' : 'ainda não'}</span></div>`;
	const state = !h ? (f.owns ? 'Ainda não foi chamado nesta sessão.' : f.embryo ? `Você ainda não tem. Embryo na mochila: ${fmt(f.embryo)}.` : 'Você ainda não tem. Chamar o primeiro pede um Embryo na mochila.')
		: `Nv. ${h.level} · fome ${h.hunger}/100 · ${GRADE[h.grade] || ''} · HP ${fmt(h.hp[0])}/${fmt(h.hp[1])} · ${h.hp[0] <= 0 ? 'morto' : ['ativo', 'descansando', 'em mutação'][h.state] || ''}`;
	const alive = h && h.hp[0] > 0, off = on => on ? '' : 'disabled';
	return `<div class="ui-card"><h3 class="ui-sec">Fama de alquimista</h3>${card}</div>
		<div class="ui-card"><h3 class="ui-sec">Homúnculo</h3><div class="ui-row aq-hom">${slot(7142)}<div class="g"><b>${h ? esc(h.name) : 'Sem homúnculo ativo'}</b><br><span class="ui-muted">${state}</span></div>
			<button class="ui-btn sm" data-hom="call" ${off(can(243) && !(alive && h.state === 0))}>Chamar</button><button class="ui-btn sm" data-hom="rest" ${off(can(244) && alive && h.state === 0)}>Descansar</button><button class="ui-btn sm" data-hom="revive" ${off(can(247) && h && !alive)}>Reviver</button></div></div>
		<div class="ui-card"><h3 class="ui-sec">Top 10 do servidor</h3><div class="aq-top10"><table class="ui-table">${f.top.map(([name, points, me], i) => `<tr class="${me ? 'sel' : ''}"><td>${i + 1}º</td><td>${esc(name)}</td><td class="r">${fmt(points)}</td></tr>`).join('') || '<tr><td>Ninguém pontuou ainda.</td></tr>'}</table></div></div>`;
}
// ---------------------------------------------------------------- resultado (#1201)
// A cena mora fora do painel: a mochila muda logo depois de produzir, o painel se redesenha e levava o efeito junto.
let scene = null;
const ACT = 100, EF_OK = 305, EF_FAIL = 306;   // até ACT usos cabem num pedido só; efeitos de Pharmacy do jogo, com o som deles
const picture = r => ItemSlot.img(plain(r.item));
/** ok = saiu alguma coisa; bad = tentou e nada saiu; warn = nem começou. */
const toneOf = x => !x.done ? 'warn' : x.made[x.r.item] ? 'ok' : 'bad';
/** Quantas vezes deram certo; null quando a receita solta uma quantidade variável (não dá para saber). */
const hitsOf = x => !x.made[x.r.item] ? 0 : x.r.high === 1 || x.r.low === x.r.high ? Math.min(x.done, Math.round(x.main / x.r.high)) : null;
function verdict(x) {
	const units = x.made[x.r.item] || 0, hits = hitsOf(x), lost = hits === null ? 0 : x.done - hits;
	if (!x.done) return ['Nada foi feito', strip(x.why)];
	if (!units) return [x.done === 1 ? 'Falhou!' : `As ${fmt(x.done)} falharam!`, 'Os materiais foram gastos.'];
	return [`+${fmt(units)} ${nameOf(x.r.item)}`, x.done === 1 ? 'Deu certo!' : hits === null ? `em ${fmt(x.done)} vezes` : lost ? `${fmt(hits)} de ${fmt(x.done)} deram certo · ${fmt(lost)} ${lost === 1 ? 'falhou' : 'falharam'}` : `Todas as ${fmt(x.done)} deram certo!`];
}
function working(r, goal) {
	const layer = $('.aq-scene');
	layer.classList.toggle('queue', tab === 'queue');
	scene.work({ icon: picture(r), title: `Fazendo ${nameOf(r.item)}…`, sub: goal > 1 ? `${fmt(goal)} vezes` : '' });
}
function reveal(x) {
	const [title, sub] = verdict(x), hits = hitsOf(x), tone = toneOf(x);
	scene.done({ tone, icon: picture(x.r), title, sub, ok: hits ?? 0, total: x.done > 1 && hits !== null ? x.done : 0 });
	if (tone !== 'warn' && prefs.fx === 'full') playOnce(tone === 'ok' ? EF_OK : EF_FAIL);
}
/** Tempo mínimo de preparo, para o resultado ter expectativa; sem efeito, nada espera. */
const suspense = since => ['full', 'win'].includes(prefs.fx) ? sleep(Math.max(0, 480 - (performance.now() - since))) : null;
/** Cartão que fica na tela depois que a cena passa. */
function card(x) {
	const [title, sub] = verdict(x), hits = hitsOf(x), tone = toneOf(x), units = x.made[x.r.item] || 0, info = summary(x);
	return `<div class="aq-res ${tone}"><b class="n">${units ? `+${fmt(units)}` : tone === 'bad' ? '✕' : '!'}</b><div class="t"><b>${tone === 'ok' ? label(x.r.item) : `${label(x.r.item)}: ${esc(title.toLowerCase())}`}</b> <span>${esc(sub)}</span>${
		x.done > 1 && hits !== null ? `<div class="aq-split"><i style="width:${hits / x.done * 100}%"></i></div>` : ''}${info ? `<small>${info}</small>` : ''}</div></div>`;
}
function flash(tone) { const box = win.__active && $('.aq-out'); if (box && prefs.fx !== 'off') box.classList.add(`flash-${tone}`); }

// ---------------------------------------------------------------- produzir
const DROPPED = 'A Kafra não respondeu a tempo.';
/** Espera o @@event alquimia guardou desta produção. */
function stored(id) {
	return new Promise((done, fail) => {
		const late = setTimeout(() => { waiting = null; fail(Error(DROPPED)); }, 30000);
		waiting = { id, done: units => { clearTimeout(late); waiting = null; done(units); } };
	});
}
/** Leva o que a produção fez para o depósito. Devolve [unidades, página]; 0 = nada coube. */
async function stash(r, id) {
	let page = Number(prefs.dest) || 0;
	if (!page) page = (await request(`onde ${r.item}`, 'kafraui')).s || 1;   // casa do Organizar, onde já tem mais, ou o principal
	for (let tries = 0; tries < 20; tries++) {
		const answer = stored(id);
		try { await request(`guardar ${id} ${page}`); } catch (error) {
			waiting?.done(null);
			await answer;
			if (!/lote anterior|Auto Store/.test(error.message) || tries === 19) throw error;
			await sleep(700);   // a Kafra está com outro lote: espera a vez
			continue;
		}
		const { units, error } = await answer;
		if (error && !units) throw Error(error);
		return [units, page];
	}
	return [0, page];
}
/** ExtensionBridge: "@@event alquimia guardou <produção> <página> <unidades> <erro>". */
win.serverEvent = text => {
	if (text === 'receitas') { rows.clear(); terms.clear(); globalThis.__alquimiaReceitas?.changed?.(); changed(200); return; }   // o admin mudou uma receita (#1189)
	const m = /^guardou (\S+) (\d+) (-?\d+) ?(.*)$/.exec(String(text));
	if (m && waiting?.id === m[1]) waiting.done({ units: +m[3], error: m[4] });
};
const STOPS = { sp: 'acabou o SP', zeny: 'acabou o zeny', day: 'chegou ao limite de hoje', busy: 'a Kafra mudou no meio; os itens foram relidos' };
async function produce(r, goal) {
	const id = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, made = {}, from = {}, put = {};
	let left = goal, k = 0, why = '', waits = 0, stuck = false, main = 0;
	run.id = id;
	const show = head => {
		const done = goal - left;
		out = `<b>${head}</b> · ${fmt(done)} de ${fmt(goal)}<div class="ui-progress ok" style="--v:${Math.round(done / goal * 100)}%"><i></i></div>${Object.entries(made).map(([i, n]) => `${label(i)}: ${fmt(n)}`).join(' · ')}`;
		const box = win.__active && $('.aq-out');
		if (box) box.innerHTML = out;
		scene.progress({ sub: `${strip(head)} · ${fmt(done)} de ${fmt(goal)}${made[r.item] ? ` · +${fmt(made[r.item])}` : ''}`, ratio: done / goal });
	};
	const keep = async () => { const [units, page] = await stash(r, id); if (units) put[page] = (put[page] || 0) + units; return units; };
	if (!run.short) show(`Fazendo ${label(r.item)}`);
	try {
		while (left > 0 && !why) {
			if (run.stop) { why = 'você parou'; break; }
			const line = `make ${r.i} ${left} ${src()} ${prefs.chain ? 1 : 0} ${id}.${k++}`;
			let a;
			try { a = await request(line); } catch (error) {
				if (!/timeout|tempo|timed/i.test(error.message)) throw error;
				a = await request(line);   // mesma senha: se já tinha feito, só devolve a resposta
			}
			left = a.left;
			for (const [i, n] of Object.entries(a.made)) made[i] = (made[i] || 0) + n;
			for (const [, , , mats] of a.a || []) for (const [, places] of mats) for (const [page, n] of places) from[page] = (from[page] || 0) + n;
			for (const s of a.a || []) if (s[0] === r.i) main += s[2];
			if (a.a?.length) { stuck = false; waits = 0; if (left) show(`Fazendo ${label(C.get(a.a.at(-1)[0]).item)}`); }   // o fim quem conta é a cena
			if (a.stop === 'done') break;
			if (a.stop === 'batch') { await sleep(250); continue; }
			if (a.stop === 'wait') { if (++waits > 40) why = 'a Kafra ficou ocupada'; else { if (run.short) { run.short = false; drawPane(); } show('Esperando a Kafra'); await sleep(500); } continue; }
			if (a.stop === 'full') {
				if (prefs.dest === 'stop' || stuck || !made[r.item]) { why = 'a mochila encheu'; break; }
				show('Mochila cheia: guardando na Kafra…');
				stuck = true;
				if (!await keep()) why = 'a mochila e o depósito encheram';
				continue;
			}
			why = a.stop === 'lack' ? `acabou ${label(a.why)}` : STOPS[a.stop] || 'o servidor parou';
		}
		if (prefs.all && prefs.dest !== 'stop' && made[r.item]) { show('Guardando na Kafra…'); await keep(); }
	} catch (error) { why = esc(error.message); }
	return { r, done: goal - left, goal, made, main, from, put, why };
}
function summary(x) {
	const parts = x.done && x.why ? [`<span class="aq-warn">Parou em ${fmt(x.done)} de ${fmt(x.goal)}: ${x.why}.</span>`] : [];
	const more = Object.entries(x.made).filter(([i]) => +i !== x.r.item).map(([i, n]) => `${label(i)} ${fmt(n)}`);
	if (more.length) parts.push(`Também saiu: ${more.join(', ')}.`);
	const places = Object.entries(x.from).map(([page, n]) => `${fmt(n)} ${+page ? `da Kafra p.${page}` : 'da Mochila'}`);
	if (places.length) parts.push(`Materiais: ${places.join(', ')}.`);
	const kept = Object.entries(x.put).map(([page, n]) => `${fmt(n)} no depósito ${page}`);
	if (kept.length) parts.push(`Guardou na Kafra: ${kept.join(', ')}.`);
	return parts.join(' ');
}
const strip = text => { const box = document.createElement('i'); box.innerHTML = text; return box.textContent; };
async function finish() { run = null; await refresh(); if (deposits.length) loadDeposits(); }
async function makeOne() {
	const r = current(), n = r && Math.min(prefs.n, C.most(r));
	if (run || !n || !r.open) return;
	run = { recipe: r.i, stop: false, short: n <= ACT };
	out = '';
	drawPane();
	working(r, n);
	const since = performance.now(), x = await produce(r, n);
	await suspense(since);
	reveal(x);
	out = card(x);
	await finish();
	flash(toneOf(x));
	const [title, sub] = verdict(x);
	setMessage(`${title}${/[!.]$/.test(title) ? '' : ' ·'} ${x.done && x.why ? `parou: ${strip(x.why)}` : sub}`, toneOf(x) !== 'ok' ? 'bad' : x.why ? 'warn' : 'ok');
}
async function makeQueue() {
	if (run || !queue.length) return;
	run = { stop: false };
	const list = [];
	let short = 0;
	for (const job of queue) job.st = '';
	for (const job of queue) {
		if (run.stop) break;
		const r = C.get(job.i);
		run.recipe = job.i;
		job.st = 'fazendo…';
		drawPane();
		working(r, job.n);
		const since = performance.now(), x = await produce(r, job.n);
		await suspense(since);
		reveal(x);
		job.st = x.done >= x.goal ? '<span class="ui-up">feito</span>' : `<span class="aq-bad">${fmt(x.done)} de ${fmt(x.goal)}</span>`;
		short += x.done < x.goal || toneOf(x) !== 'ok' ? 1 : 0;
		list.push(card(x));
		out = list.join('');
		drawPane();
		if (job !== queue.at(-1)) await suspense(performance.now());  // dá tempo de ver cada resultado
	}
	await finish();
	flash(short ? 'warn' : 'ok');
	setMessage(short ? `Fila terminada; ${short} ${short > 1 ? 'não saíram' : 'não saiu'} por inteiro.` : 'Fila terminada.', short ? 'warn' : 'ok');
}
function enqueue(list, text) {
	const add = list.filter(j => C.get(j.i)?.open);
	if (add.length < list.length) { setMessage('Este personagem não faz todas as receitas desse kit.', 'warn'); return; }
	for (const j of queue) j.st = '';
	queue.push(...add);
	drawPane();
	setMessage(`${text} na fila.`, 'ok');
}
function addKit(k) {
	tab = 'queue'; out = '';
	enqueue(KITS[k][1].map(([id, n]) => ({ i: C.byItem(id)?.i, n })), KITS[k][0]);
}
async function homun(what) {
	try {
		await request(`hom ${what}`);
		setMessage({ call: 'Chamando o homúnculo…', rest: 'Homúnculo descansando.', revive: 'Revivendo o homúnculo…' }[what], 'ok');
		setTimeout(loadFame, 1500);
	} catch (error) { setMessage(error.message, 'bad'); }
}

// ---------------------------------------------------------------- configurar (GM)
let config = null;
async function openConfig() {
	try { config = await request('cfg'); } catch (error) { setMessage(error.message, 'bad'); return; }
	fillConfig(config.now);
	$('.aq-config').hidden = false;
}
const fillConfig = values => $$('[data-cfg]').forEach(n => { n.value = values[n.dataset.cfg]; });
async function saveConfig() {
	const list = $$('[data-cfg]').filter(n => n.value !== '' && Number(n.value) !== config.now[n.dataset.cfg]).map(n => `${n.dataset.cfg}=${Math.trunc(Number(n.value) || 0)}`);
	if (list.length) {
		try { await request(`cfgset ${list.join(',')}`); } catch (error) { setMessage(error.message, 'bad'); return; }
		setMessage('Configuração da Alquimia salva; já vale para todos.', 'ok');
		refresh();
	}
	$('.aq-config').hidden = true;
}

// ---------------------------------------------------------------- janela
win.setTransport = fn => { ask = fn; };
win.open = function () { keepOpen = true; if (!this.__active) this.append(); if (!run) refresh(); if (!deposits.length) loadDeposits(); if (tab === 'fame') loadFame(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
function onClick(event) {
	const b = event.target.closest('button, [data-r], [data-kit]'), d = b?.dataset;
	if (!b || b.disabled) return;
	if (d.act === 'stop') { if (run) { run.stop = true; b.disabled = true; b.textContent = 'Parando…'; } return; }
	if (d.fam) { if (run) return; prefs.fam = d.fam; save(); query = ''; const box = $('.aq-search'); box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); pickFamily(); draw(); return; }
	if (b.classList.contains('aq-only')) { prefs.only = !prefs.only; save(); drawList(); return; }
	if (!C || run) return;
	if (d.r || d.tab) scene.clear();
	if (d.r) { sel = +d.r; tab = 'rec'; out = ''; drawList(); drawPane(); }
	else if (d.kit) addKit(+d.kit);
	else if (d.tab) { tab = d.tab; out = ''; drawPane(); if (tab === 'fame') loadFame(); }
	else if (d.first) { prefs.first = d.first; save(); refresh(); }
	else if (d.n) { prefs.n = d.n === 'max' ? Math.max(1, C.most(current())) : +d.n; save(); drawPane(); }
	else if (d.del) { queue.splice(+d.del, 1); drawPane(); }
	else if (d.hom) homun(d.hom);
	else if (d.act === 'make') makeOne();
	else if (d.act === 'runq') makeQueue();
	else if (d.act === 'clearq') { queue = []; out = ''; drawPane(); }
	else if (d.act === 'queue') { const r = current(); enqueue([{ i: r.i, n: prefs.n }], `${nameOf(r.item)} ×${fmt(prefs.n)}`); }
}
/** Família nova: mostra a primeira receita dela; o Twilight abre a fila com os kits. */
function pickFamily() {
	const test = familyTest(prefs.fam);
	out = '';
	if (prefs.fam === 'tw') { tab = 'queue'; return; }
	if (test && C && !test(current())) { sel = C.recipes.find(test).i; tab = 'rec'; }
	else if (tab === 'queue') tab = 'rec';
}
function onChange(event) {
	const n = event.target;
	if (n.classList.contains('aq-kafra')) { if (run) { n.checked = prefs.kafra; return; } prefs.kafra = n.checked; save(); refresh(); }
	else if (n.classList.contains('aq-chain')) { if (run) { n.checked = prefs.chain; return; } prefs.chain = n.checked; save(); recount(); drawList(); drawPane(); }
	else if (n.classList.contains('aq-n')) { prefs.n = Math.max(1, Math.min(MAX_USES, Number(n.value.replace(/\D/g, '')) || 1)); save(); if (!run) drawPane(); }
	else if (n.classList.contains('aq-dest')) { prefs.dest = n.value; if (n.value === 'stop') prefs.all = false; save(); drawDest(); $('.aq-all').checked = prefs.all; }
	else if (n.classList.contains('aq-all')) { prefs.all = n.checked; save(); }
	else if (n.classList.contains('aq-fxsel')) { prefs.fx = n.value; save(); if (n.value === 'off') scene.clear(); }
}
win.init = function () {
	const r = this.getRoot();
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.aq-title');
	$('.aq-close').addEventListener('click', () => this.close());
	$('.aq-help').addEventListener('click', () => { $('.aq-level').textContent = data?.cfg.nivel || 200; $('.aq-help-back').hidden = false; });
	$('.aq-help-done').addEventListener('click', () => { $('.aq-help-back').hidden = true; });
	$('.aq-refresh').addEventListener('click', () => { if (!run) { refresh(); loadDeposits(); } });
	$('.aq-admin').addEventListener('click', openConfig);
	$('.aq-recipes').addEventListener('click', () => UIManager.getComponent('AlquimiaReceitas').open());
	$('.aq-config-cancel').addEventListener('click', () => { $('.aq-config').hidden = true; });
	$('.aq-config-default').addEventListener('click', () => fillConfig(config.def));
	$('.aq-config-save').addEventListener('click', saveConfig);
	let typing = null;
	$('.aq-search').addEventListener('input', event => { query = event.target.value.trim(); clearTimeout(typing); typing = setTimeout(() => { if (win.__active && C) drawList(); }, 120); });
	$('.aq-main').addEventListener('click', onClick);
	$('.aq-first').addEventListener('click', onClick);
	r.addEventListener('change', onChange);
	r.addEventListener('keydown', event => {   // número e busca não viram tecla do jogo
		if (event.target.matches('input') && event.key !== 'Escape') { event.stopPropagation(); if (event.key === 'Enter' && event.target.classList.contains('aq-n')) event.target.blur(); }
	});
	scene = StageFx.attach($('.aq-scene'), { mode: () => prefs.fx === 'win' ? 'full' : prefs.fx, slim: () => tab === 'queue' });
	$('.aq-fxsel').value = prefs.fx;
	resizer = WinResize.attach(win, { box: () => $('#AlquimiaWindow'), prefs, min: { w: 1060, h: 700 } });
	keyControl = mountHotkeyControl({ root: r, record: $('.aq-key'), clear: $('.aq-key-clear'), theme: 'dark', get: hotkey.key, set: hotkey.set });
	MarketPrices.onChange(() => { if (win.__active && tab === 'rec' && !run && C && !root().activeElement?.matches?.('.aq-n')) drawPane(); });
};
win.onAppend = function () { resizer?.apply(); hookInventory(); draw(); if (dirty) changed(2500); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const open = $$('.ui-dialog').find(d => !d.hidden);
	if (open) open.hidden = true; else this.close();
	return false;
};
win.onRemove = function () {
	// Troca de mapa também passa aqui: o pedido em voo termina no servidor; a janela não pede o próximo.
	if (run) run.stop = true;
	keyControl?.cancel?.();
	clearTimeout(timer); timer = null;
	$$('.ui-dialog').forEach(d => { d.hidden = true; });
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; save();
};
/** Troca de personagem do grupo (#801): mochila, skills e fama são do personagem novo. */
win.onTrocaPersonagem = function () {
	if (run) run.stop = true;
	data = null; C = null; fame = null; queue = []; out = ''; rows.clear();
	if (!this.__active) { dirty = true; return; }
	hookInventory();
	refresh();
	if (tab === 'fame') loadFame();
};
icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
icon.onAppend = function () { hookInventory(); if (keepOpen && !win.__active) win.append(); };
globalThis.__alquimiaWindow = win;
export const alquimiaIcon = UIManager.addComponent(icon);
const hotkey = Hotkeys.register({
	id: 'alquimia.open', label: 'Abrir a Alquimia', module: 'Alquimia', group: 'midgard', icon: alquimiaIcon,
	legacy: { prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});

export default UIManager.addComponent(win);
