/**
 * Alquimia (épico 59): todas as receitas de alquimia numa janela, em lote, com os materiais da Kafra. O servidor sorteia, tira os
 * materiais e confere tudo (protocolo em third-party/midgard/files/src/map/midgard/alquimia.hpp); as contas da tela ficam no
 * AlquimiaConta.js. Receitas próprias, com nível da conta e em cadeia (#1344 a #1346): dados no AlquimiaDados.js. Instalado por scripts/mochila/alquimia.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import MarketPrices from 'UI/Components/MarketPrices/MarketPrices.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import { mapLabel } from 'UI/Components/Tooltips/MobTooltip.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import WinGuide from 'UI/Components/UiTheme/WinGuide.js';
import StageFx from 'UI/Components/UiTheme/StageFx.js';
import { playOnce } from 'UI/Components/ItemVisual/ItemVisual.js';
import { runner } from 'UI/Components/CraftKit/CraftKit.js';
import OficioKit from 'UI/Components/CraftKit/OficioKit.js';
import Mesa, { SLOT, SLOTS } from 'UI/Components/CozinhaWindow/CozinhaMesa.js';
import UsarNaCacada from 'UI/Components/BotWindow/UsarNaCacada.js';   // #1340
import { FAMILIES, KITS, MAX_USES, SKILL_NAME, STARS, TECS, conta, inFamily, isOwn, titleOf } from './AlquimiaConta.js';
import { EFFECT, HINT, RARE } from './AlquimiaDados.js';
import { topics } from './AlquimiaGuia.js';
import html from './AlquimiaWindow.html?raw';
import css from './AlquimiaWindow.css?raw';

const win = new GUIComponent('AlquimiaWindow', css + OficioKit.CSS);
win.render = () => html.replace('<!--OFICIO-->', OficioKit.topo('Alquimia'));

const icon = new GUIComponent('AlquimiaIcon', ':host{--ui-mod:#6fae7c;right:51px;top:121px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button class="ui-hudbtn" title="Alquimia"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/><path style="stroke:var(--ui-gold)" d="M8 15h8M11 18h.01M14 12h.01"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('AlquimiaWindow', { x: 260, y: 80, w: 0, h: 0, hotkey: null, kafra: true, first: 'bag', chain: true, fam: 'pot', only: false, n: 100, dest: 'auto', all: false }, 1.0);
prefs.book ??= 'own'; prefs.few ??= 1;   // Próprias ou Do jogo; quantas vezes, nas próprias (as do jogo usam o n)
prefs.fx ??= 'full';   // efeito do resultado (#1201): full (janela, personagem e som), win (só a janela), low, off
const src = () => prefs.kafra ? (prefs.first === 'kafra' ? 2 : 1) : 0;

let ask = null, keepOpen = false, keyControl = null, resizer = null, guide = null, hookedUI = null;
let data = null, C = null;            // resposta do "list" e a conta sobre ela
let deposits = [], fame = null;
let sel = 0, tab = 'rec', query = '', out = '', queue = [], run = null;   // run = { recipe, stop, id }
let epoch = 0, dirty = false, timer = null, tick = 0, gain = null;   // gain = o que a produção em curso rendeu além dos itens

const root = () => win.getRoot();
const $ = s => root().querySelector(s);
const $$ = s => [...root().querySelectorAll(s)];
const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
const pct = n => `${(n / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const plain = id => ({ ITID: id, IsIdentified: 1 });
const nameOf = id => itemName(plain(id));
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const label = id => esc(nameOf(id));
const skillOf = r => r.nova ? 'Receita própria' : r.own ? 'Receita especial' : SKILL_NAME[r.skill];
const times = r => r.nova ? prefs.few : prefs.n;
const setTimes = (r, n) => { prefs[r.nova ? 'few' : 'n'] = n; save(); };
const familyTest = key => { const f = FAMILIES.find(x => x[0] === key); return f && key !== 'tw' ? r => inFamily(f, r) : null; };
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
		Mesa.read(raw.mesa || '-');
		recount();
		pruneQueue();
		if (!C.get(sel)) sel = (prefs.book === 'old' ? C.byItem(504) : inBook().filter(r => r.open).sort((a, b) => a.alq - b.alq).at(-1))?.i ?? C.recipes[0]?.i ?? 0;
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
	if (!win.__active) return;
	if (tab === 'fame') drawPane();
	guide?.refresh();
}
/** O assunto da fama mostra a situação deste personagem: relê enquanto o guia abre. */
function openGuide(topic) { guide.open(topic); loadFame(); }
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
	$('.aq-admin').disabled = $('.aq-recipes').disabled = !data.admin;
	const lock = $('.aq-lock');
	lock.hidden = data.can > 0;
	if (!data.can) { lock.innerHTML = `<div>A Alquimia é do <b>Alchemist</b> e das classes acima dele.<br>No Legado, o caminho do <b>Biolo no nível ${data.cfg.nivel || 200}</b> libera para todos os personagens da conta.</div>`; return; }
	drawLevel(); drawMesa(); drawFamilies(); drawList(); drawPane();
}
function drawLevel() {
	OficioKit.nivel(root(), { ...data.al, titulo: titleOf(data.al.lv) });
	$('.ck-lv').title = `Nível de Alquimia da conta. Nas receitas do jogo: ${data.can === 2 ? 'pelo Legado do Biolo, com as skills de alquimia no máximo' : 'as skills que este personagem aprendeu'}`;
}
const drawMesa = () => { if (win.__active) OficioKit.mesa(root(), nameOf); };
/** Próprias ou do jogo: a busca procura nas duas. */
const inBook = () => C.recipes.filter(r => isOwn(r) === (prefs.book === 'own'));
function drawDest() {
	const box = $('.aq-dest'), options = [['auto', 'Depósito certo do item'], ...deposits.map(d => [String(d.page), `Depósito ${d.page}${d.name ? ` · ${d.name}` : ''} (${d.used}/${d.max})`]), ['stop', 'Só parar']];
	if (prefs.dest !== 'auto' && prefs.dest !== 'stop' && !options.some(o => o[0] === prefs.dest)) options.push([prefs.dest, `Depósito ${prefs.dest}`]);
	const text = options.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('');
	if (box.dataset.html !== text) { box.dataset.html = text; box.innerHTML = text; }
	box.value = prefs.dest;
	$('.aq-all').disabled = prefs.dest === 'stop';
}
function drawFamilies() {
	$$('.aq-book button').forEach(b => b.classList.toggle('on', b.dataset.book === prefs.book));
	const box = $('.aq-fam'), pool = inBook(), mine = prefs.book === 'own', groups = FAMILIES.map(f => f[0] === 'tw' ? (mine ? [] : KITS) : pool.filter(familyTest(f[0])));
	const size = list => mine ? `${list.filter(r => r.open).length}/${list.length}` : String(list.length), key = prefs.book + groups.map(size).join();
	if (box.dataset.counts !== key) {   // não `children.length`: o jogo já pôs a barra de rolagem dele aqui dentro
		box.dataset.counts = key;
		box.querySelectorAll('button').forEach(b => b.remove());
		const add = (key, name, item, count) => {
			const b = document.createElement('button');
			b.dataset.fam = key;
			b.innerHTML = `<span class="n">${name}</span><small>${count}</small>`;
			b.title = mine ? 'Liberadas no seu nível / todas' : '';
			if (item) b.prepend(ItemSlot.img(plain(item)));
			box.append(b);
		};
		add('all', 'Todas', 0, size(pool));
		FAMILIES.forEach(([key, name, item], k) => { if (groups[k].length) add(key, name, item || groups[k][0].item, size(groups[k])); });
		if (prefs.fam !== 'all' && !box.querySelector(`[data-fam="${prefs.fam}"]`)) prefs.fam = 'all';   // a família ficou sem receitas
	}
	for (const b of box.querySelectorAll('button')) b.classList.toggle('on', b.dataset.fam === prefs.fam);
}
const perUse = r => r.high > 1 ? `${(r.mean / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} por vez` : '1 por vez';
const blocked = r => r.open ? '' : data.al.lv < r.alq ? `abre no nível ${r.alq}` : (data.lv ?? 999) < r.level ? `precisa do nível ${r.level}` : !r.known ? `precisa de ${SKILL_NAME[r.skill]}` : `falta ${nameOf(r.book)}`;
const extras = r => [r.zeny && `${fmt(r.zeny)} z por vez`, r.level && `nível ${r.level}`, r.day && `${fmt(r.used)} de ${fmt(r.day)} hoje`].filter(Boolean).join(' · ');
function rowOf(r) {
	let row = rows.get(r.i);
	if (!row) {
		row = document.createElement('div');
		row.dataset.r = r.i;
		row.innerHTML = `<span class="lv"></span>${slot(r.item)}<span class="nm"><span>${label(r.item)}</span><small></small></span><span class="can"><b></b><i></i></span>`;
		fillSlots(row);
		rows.set(r.i, row);
	}
	const most = r.open ? C.most(r) : 0, wide = query || prefs.fam === 'all', set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
	row.className = `aq-row${r.i === sel ? ' on' : ''}${r.open ? '' : ' off'}`;
	const small = row.querySelector('small');
	set(row.firstElementChild, r.alq ? String(r.alq) : '');
	set(small, r.nova ? EFFECT[r.item].replace(/ por 60 min$/, '') : blocked(r) || `${r.chance < 10000 ? `${pct(r.chance)} · ` : ''}${perUse(r)}${wide ? ` · ${skillOf(r)}` : ''}`);
	small.title = r.nova ? EFFECT[r.item] : '';
	const can = row.lastElementChild;
	can.classList.toggle('y', most > 0);
	set(can.firstElementChild, r.open ? (most >= MAX_USES ? '30 mil+' : `${fmt(most)}×`) : r.nova ? '🔒' : '');
	set(can.lastElementChild, r.open ? '★'.repeat(r.stars) : '');
	return row;
}
const terms = new Map();
const termOf = r => { if (!terms.has(r.i)) terms.set(r.i, norm(`${[r.item, ...r.mats.map(m => m[0])].map(nameOf).join(' ')} ${EFFECT[r.item] || ''} ${HINT[r.item] || ''}`)); return terms.get(r.i); };
function drawList() {
	const box = $('.aq-list'), test = familyTest(prefs.fam), q = norm(query), top = box.scrollTop;
	$('.aq-only').classList.toggle('on', prefs.only);
	if (prefs.fam === 'tw' && !q) {
		box.innerHTML = KITS.map(([name, list], k) => `<div class="aq-row" data-kit="${k}">${slot(list.at(-1)[0])}<span class="nm"><b>${name}</b><small>${kitText(list)}</small></span></div>`).join('');
		fillSlots(box);
		return;
	}
	const list = (q ? C.recipes.filter(r => termOf(r).includes(q)) : inBook().filter(r => prefs.fam === 'all' || test?.(r))).filter(r => !prefs.only || (r.open && C.most(r) > 0)).sort((a, b) => isOwn(b) - isOwn(a) || a.alq - b.alq || a.i - b.i);
	box.classList.toggle('old', !list.some(r => r.alq));
	box.replaceChildren(...list.map(rowOf));
	if (!list.length) box.innerHTML = `<div class="ui-empty">${prefs.only ? 'Nada dá para fazer com o que você tem. A aba Onde caçar mostra o que falta.' : 'Nenhuma receita aqui.'}</div>`;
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
	const mats = pane.querySelector('.aq-mats, .aq-queue, .ck-hunt'), top = mats?.scrollTop || 0;
	pane.innerHTML = { rec: recipeHtml, hunt: huntHtml, queue: queueHtml, lv: levelHtml, fame: fameHtml }[tab]();
	fillSlots(pane);
	const now = pane.querySelector('.aq-mats, .aq-queue, .ck-hunt');
	if (now) now.scrollTop = top;
	if (tab === 'hunt') loadDrops();
}
const small = n => n.toLocaleString('pt-BR', { maximumFractionDigits: n < 10 ? 1 : 0 });
/** EXP de uma vez, somando fazer e usar, e quanto dela vem do uso (#1344). */
const xpOf = r => r.exp * r.lot;
const xpText = r => r.exp ? `${small(xpOf(r))} EXP${r.lot > 1 && !r.nova ? ` a cada ${r.lot}` : ''}${data.cfg.usar ? `, ${small(xpOf(r) * data.cfg.usar / 100)} ao usar` : ''}` : 'sem EXP';
const pendText = r => r.room && r.exp ? `<span title="Beber, dar ao Auto Caça ou gastar em outra receita abre lugar. Sozinha, a conta cai ${fmt(data.cfg.queda * r.lot)} por dia.">Sem usar: <b>${fmt(r.pend)}</b> de ${fmt(r.room)}${r.pend >= r.room ? '. <span class="aq-warn">Use alguns: fazer mais não dá EXP agora</span>' : '; acima disso, fazer não dá EXP'}.</span>` : '';
/** Só fabrica perto do NPC do ofício (#1437)? null = pode. */
const away = () => OficioKit.npc(data?.npc, { quem: 'alquimista', fazer: 'fazer alquimia', admin: data?.admin });
const idle = text => `<span class="ui-muted">${text}</span>`;
function recipeHtml() {
	const r = current();
	if (!r) return '<div class="ui-empty">Escolha uma receita.</div>';
	const n = times(r), p = C.plan(r, n), most = C.most(r), got = n * r.mean / 100;
	MarketPrices.want([r.item, ...Object.keys(p.use).map(Number), ...Object.keys(p.lack).map(Number)]);
	const price = id => MarketPrices.price(id), all = [...Object.entries(p.use), ...Object.entries(p.lack)];
	const cost = all.some(([id]) => price(id) === undefined) ? null : all.reduce((sum, [id, q]) => sum + price(id) * q, r.zeny * n);
	const sell = price(r.item) === undefined ? null : got * price(r.item), gain = cost === null || sell === null ? null : sell - cost;
	const zeny = v => v === null ? '…' : `${fmt(v)} z`;
	const direct = C.mats(r, n), extra = Object.keys(p.lack).map(Number).filter(id => !direct.some(m => m[0] === id));
	const matRow = (id, q, note = '') => {
		const lack = p.lack[id] || 0, pages = C.pages(id).map(([page, k]) => `p.${page} ×${fmt(k)}`).join(' · ');
		return `<tr><td><span class="mt">${slot(id)}<span>${label(id)}${note}${r.nova && RARE.has(+id) ? ' <span class="ui-tag ac" title="1 em 400 abates. A falha não o gasta">raro</span>' : ''}</span></span></td><td>${q ? fmt(q) : '—'}</td><td>${fmt(C.bag(id))}</td><td class="k" title="${pages}">${prefs.kafra ? fmt(C.stored(id)) : '—'}</td>
			<td>${lack ? `<span class="lack">falta ${fmt(lack)}</span>` : q > C.have(id) ? '<span class="ui-tag info">faz antes</span>' : '<span class="ui-tag ok">tem</span>'}</td></tr>`;
	};
	const before = p.steps.slice(0, -1);
	const feeds = r.nova ? C.feeds(r.item) : [];
	const own = r.nova && `${before.length ? `Faz nesta ordem: ${p.steps.map(([s, k], i) => `${i + 1}. <b>${label(s.item)}</b> ${fmt(k)}×`).join(' → ')}` : r.stars < 5
		? `Você fez <b>${fmt(r.count)}</b> ${r.count === 1 ? 'vez' : 'vezes'}. Próxima estrela com <b>${fmt(STARS[r.stars])}</b>: +2% de acerto${SLOT[r.item] ? ` e +${data.cfg.estrela}% de duração` : ''}.` : `Você fez <b>${fmt(r.count)}</b> vezes. Cinco estrelas: esta receita já é sua especialidade.`}<br>${
		feeds.length ? `Vira ingrediente de: ${feeds.map(f => `<b>${label(f.item)}</b> (nível ${f.alq})`).join(', ')}.` : 'É o fim da linha: não entra em outra receita.'}`;
	const steps = own || before.length ? `Faz nesta ordem: ${p.steps.map(([s, k], i) => `${i + 1}. <b>${label(s.item)}</b> ${fmt(k)}×`).join(' → ')}<br>A conta já inclui as falhas: ${before.map(([s]) => `${label(s.item)} sai em ${pct(s.chance)}`).join(', ')}.`
		: r.exp ? `${xpText(r)}, do nível de Alquimia. ${pendText(r)}` : prefs.chain ? 'Nenhum intermediário a fazer.' : 'Intermediários desligados: usa só o que já está pronto.';
	const why = blocked(r), can = Math.min(n, most), far = away();
	const per = r.high > 1 ? r.low === r.high ? `${r.high} por vez` : `${r.low} a ${r.high} por vez` : '1 por vez', all5 = r.nova ? [1, 5, 10, 50] : [10, 50, 100, 200];
	const chance = `<div class="aq-chance"><b>${pct(r.chance)}</b><div class="ui-progress ok" style="--v:${r.chance / 100}%"><i></i></div><span class="per" title="${esc(xpText(r))}">${per}${r.nova ? ` · ${xpText(r)}` : ''}</span></div>`;
	return `<div class="aq-stage"><div class="aq-pot">${slot(r.item)}</div><h3 title="${esc(nameOf(r.item))}">${label(r.item)}${r.nova ? ` ${OficioKit.estrelas(r.stars)}` : ''}</h3>${UsarNaCacada.botao(r.item)}
			${r.nova ? `<div class="aq-note eff" title="${esc(EFFECT[r.item])}">${SLOT[r.item] ? `<span class="ui-tag">${SLOTS[SLOT[r.item]]} · ${60 + Math.round(.6 * r.stars * data.cfg.estrela)} min</span> ` : ''}${esc(EFFECT[r.item].replace(/ por 60 min$/, ''))}</div>${chance}
			<div class="aq-note" title="${esc(HINT[r.item])}"><b>Quando usar:</b> ${esc(HINT[r.item])}${extras(r) ? ` · ${esc(extras(r))}` : ''}</div></div>` : `${chance}
			<div class="aq-note" title="${esc(extras(r))}">${skillOf(r)}${extras(r) ? ` · ${esc(extras(r))}` : ''}${r.book && data.cfg.livros ? ` · Livro: ${label(r.book)}` : ''}</div></div>`}
		<div class="aq-qty"><span>Fazer</span><input class="ui-input aq-n" inputmode="numeric" maxlength="6" value="${n}"><span class="ui-seg">${all5.map(k => `<button data-n="${k}" class="${n === k ? 'on' : ''}">${k}</button>`).join('')}<button data-n="max">Máximo</button></span><span class="mx">dá para ${most >= MAX_USES ? '30 mil+' : fmt(most)}</span><span class="grow"></span>
			<label class="ui-switch" title="Faz antes o que falta e também é de alquimia, como o Alcohol do Fire Bottle"><input type="checkbox" class="aq-chain" ${prefs.chain ? 'checked' : ''}><i></i>Intermediários</label></div>
		<div class="aq-mats"><table><tr><th>Material</th><th>Precisa</th><th>Mochila</th><th>Kafra</th><th>Situação</th></tr>${direct.map(([id, q]) => matRow(id, q)).join('')}${extra.map(id => matRow(id, 0, ' <small class="ui-muted">(do intermediário)</small>')).join('')}</table></div>
		<div class="aq-steps">${own || steps}</div>
		<div class="aq-cost"><div><small>Sai em média</small><b>${small(got)}</b> un.</div><div title="Preço base do Mercado Central de tudo o que a receita gasta"><small>Custo dos materiais</small><b class="ui-zeny">${zeny(cost)}</b></div>${r.nova ? `<div title="Beber, passar, dar ao Auto Caça ou gastar em outra receita abre lugar. Sozinha, a conta cai ${fmt(data.cfg.queda * r.lot)} por dia"><small>Feitos e sem usar</small><b class="${r.room && r.pend >= r.room ? 'aq-warn' : ''}">${fmt(r.pend)}</b>${r.room ? ` de ${fmt(r.room)}` : ''}</div><div title="Com muitos sem usar, fazer mais não dá EXP. Usar sempre dá"><small>EXP ao fazer agora</small><b class="${r.room && r.pend >= r.room ? 'aq-warn' : ''}">${r.room && r.pend >= r.room ? 'nenhuma: use alguns' : `${small(xpOf(r) * (100 - data.cfg.usar) / 100)} por vez`}</b></div></div>` : `<div title="Preço base do Mercado Central"><small>Valor do resultado</small><b class="ui-zeny">${zeny(sell)}</b></div><div><small>${gain !== null && gain < 0 ? 'Prejuízo' : 'Lucro'}</small><b class="${gain === null ? '' : gain < 0 ? 'ui-down' : 'ui-up'}">${zeny(gain === null ? null : Math.abs(gain))}</b></div></div>`}
		<div class="aq-go">${run ? run.short ? '<button class="ui-btn lg pri main" disabled>Fazendo…</button>' : '<button class="ui-btn lg danger main" data-act="stop">Parar</button>' : (!why && far?.botao) || `<button class="ui-btn lg pri main" data-act="make" ${why || !can ? 'disabled' : ''}>${why ? esc(why[0].toUpperCase() + why.slice(1)) : can ? `Fazer ${fmt(can)}${can < n ? ' (o que dá)' : ''}` : r.day && r.used >= r.day ? 'Limite de hoje usado' : r.zeny > data.zeny ? 'Falta zeny' : 'Falta material'}</button>`}<button class="ui-btn lg side" data-act="queue" ${why || run ? 'disabled' : ''}>Pôr na fila</button></div>
		<div class="aq-out">${out || idle(far?.texto || 'O resultado aparece aqui. Nunca compra nada: se faltar material, para e avisa.')}</div>`;
}
const hunt = OficioKit.cacar({ request: (line, cmd) => request(line, cmd), redraw: () => drawPane(), vivo: () => win.__active && tab === 'hunt', feito: id => EFFECT[id] ? 'faça aqui na Alquimia' : '' });
function loadDrops() { const r = current(); if (r) hunt.pedir(Object.keys(C.missing(r, 1, true)).map(Number)); }
function huntHtml() { const r = current(); return r ? hunt.html(r.item, times(r), C.missing(r, times(r), false), C.missing(r, times(r), true)) : '<div class="ui-empty">Escolha uma receita.</div>'; }
function levelHtml() {
	const mine = C.recipes.filter(r => r.nova), [done, failed, twice] = data.al.tot, next = mine.filter(r => !r.open).sort((a, b) => a.alq - b.alq).slice(0, 12), stat = (name, value) => `<div class="ui-stat"><span>${name}</span><b>${value}</b></div>`;
	return `<div class="aq-stats">${stat('Deram certo', fmt(done))}${stat('Falharam', fmt(failed))}${stat('Em dobro', fmt(twice))}${stat('Provadas', `${mine.filter(r => r.count).length} de ${mine.length}`)}${stat('Estrelas', `${mine.reduce((n, r) => n + r.stars, 0)} de ${mine.length * 5}`)}</div>
		<div class="aq-two"><div class="ui-card"><h3 class="ui-sec">Técnicas</h3>${OficioKit.tecnicas(TECS, data.al.lv)}</div>
		<div class="ui-card"><h3 class="ui-sec">Próximas receitas</h3>${next.map(r => `<div class="aq-row" data-r="${r.i}"><span class="lv">${r.alq}</span>${slot(r.item)}<span class="nm"><span>${label(r.item)}</span><small>${esc(EFFECT[r.item])}</small></span></div>`).join('') || '<div class="ui-empty">Você já abriu todas.</div>'}</div></div>`;
}
function queueHtml() {
	const taken = {};   // a receita de baixo não conta o material que a de cima vai gastar
	const list = queue.map((job, k) => {
		const r = C.get(job.i), most = C.most(r, taken);
		C.plan(r, Math.min(most, job.n), taken);
		return `<div class="aq-row">${slot(r.item)}<span class="nm"><b>${label(r.item)} ×${fmt(job.n)}</b><small>${skillOf(r)}</small></span><span class="st">${job.st || (blocked(r) ? `<span class="aq-bad">${esc(blocked(r))}</span>` : most >= job.n ? 'pronto para fazer' : `<span class="aq-bad">material para ${fmt(most)}</span>`)}</span><button class="ui-iconbtn" data-del="${k}" title="Tirar da fila" ${run ? 'disabled' : ''}>×</button></div>`;
	}).join('');
	const far = away();
	return `<div class="aq-kits" title="Kits do Twilight Pharmacy">${KITS.map(([name, items], k) => `<button data-kit="${k}"><b>${name}</b><small>${kitText(items)}</small></button>`).join('')}</div>
		<div class="aq-queue">${list || '<div class="ui-empty">Fila vazia. Clique num kit do Twilight ou em "Pôr na fila" numa receita.</div>'}</div>
		<div class="aq-go">${run ? '<button class="ui-btn lg danger main" data-act="stop">Parar</button>' : far?.botao || `<button class="ui-btn lg pri main" data-act="runq" ${queue.length ? '' : 'disabled'}>Fazer a fila</button>`}<button class="ui-btn lg side" data-act="clearq" ${queue.length && !run ? '' : 'disabled'}>Esvaziar</button></div>
		<div class="aq-out">${out || idle(far?.texto || 'Faz uma receita depois da outra. Se uma parar por falta de material, passa para a próxima e avisa no fim.')}</div>`;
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
	return `<div class="ui-card"><h3 class="ui-sec">Fama de alquimista<span class="grow"></span><button class="ui-btn sm" data-act="guide">O que é isto?</button></h3>${card}</div>
		<div class="ui-card"><h3 class="ui-sec">Homúnculo<span class="grow"></span><button class="ui-btn sm" data-act="guide">Como ter um?</button></h3><div class="ui-row aq-hom">${slot(7142)}<div class="g"><b>${h ? esc(h.name) : 'Sem homúnculo ativo'}</b><br><span class="ui-muted">${state}</span></div>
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
const hitsOf = x => x.r.nova ? x.g.ok : !x.made[x.r.item] ? 0 : x.r.high === 1 || x.r.low === x.r.high ? Math.min(x.done, Math.round(x.main / x.r.high)) : null;
function verdict(x) {
	const units = x.made[x.r.item] || 0, hits = hitsOf(x), lost = hits === null ? 0 : x.done - hits;
	if (!x.done) return ['Nada foi feito', strip(x.why)];
	const xp = x.g.xp ? ` · +${fmt(x.g.xp)} EXP` : '';
	if (!units) return [x.done === 1 ? 'Falhou!' : `As ${fmt(x.done)} falharam!`, x.r.nova ? `Metade do material voltou${xp}` : 'Os materiais foram gastos.'];
	if (x.r.nova) return [`+${fmt(units)} ${nameOf(x.r.item)}`, [x.done > 1 && `${fmt(hits)} de ${fmt(x.done)} deram certo`, x.g.twice && `${fmt(x.g.twice)} em dobro`, x.g.saved && `${fmt(x.g.saved)} sem gastar nada`, x.g.spared && `reagente poupado ${fmt(x.g.spared)}×`].filter(Boolean).join(' · ') + (x.done > 1 || x.g.twice || x.g.saved || x.g.spared ? xp : `Deu certo!${xp}`)];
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
const craft = runner({
	request, label, itemOf: i => C.get(i)?.item, dest: () => prefs.dest, all: () => prefs.all,
	line: (r, left, key) => `make ${r.i} ${left} ${src()} ${prefs.chain ? 1 : 0} ${key}`,
	stops: { sp: 'acabou o SP', zeny: 'acabou o zeny', day: 'chegou ao limite de hoje', busy: 'a Kafra mudou no meio; os itens foram relidos' },
	show({ head, done, goal, made, item }) {
		out = `<b>${head}</b> · ${fmt(done)} de ${fmt(goal)}<div class="ui-progress ok" style="--v:${Math.round(done / goal * 100)}%"><i></i></div>${Object.entries(made).map(([i, n]) => `${label(i)}: ${fmt(n)}`).join(' · ')}`;
		const box = win.__active && $('.aq-out');
		if (box) box.innerHTML = out;
		scene.progress({ sub: `${strip(head)} · ${fmt(done)} de ${fmt(goal)}${made[item] ? ` · +${fmt(made[item])}` : ''}`, ratio: done / goal });
	},
	long(job) { if (job.short) { job.short = false; drawPane(); } },
	answer(a) {
		gain.xp += a.xp || 0; gain.noexp += a.noexp || 0;
		if (a.al) gain.lv = [Math.min(gain.lv[0], a.al[0]), Math.max(gain.lv[1], a.al[1])];
		gain.first.push(...(a.first || [])); gain.star.push(...(a.star || []));
		for (const s of a.a) if (s[0] === run?.recipe && s[4]) ['ok', 'fail', 'twice', 'spared', 'saved'].forEach((k, i) => { gain[k] += s[4][i]; });
	},
});
async function brew(r, n) {
	gain = { xp: 0, noexp: 0, lv: [999, 0], first: [], star: [], ok: 0, fail: 0, twice: 0, spared: 0, saved: 0 };
	const x = await craft.make(r, n, run);
	x.g = gain;
	return x;
}
/** Nível, primeira vez e estrela: um aviso só no alto da tela, com o mais importante. */
function celebrate(list) {
	const lv = [Math.min(...list.map(x => x.g.lv[0])), Math.max(...list.map(x => x.g.lv[1]))], first = list.reduce((n, x) => n + x.g.first.length, 0), star = list.flatMap(x => x.g.star), lines = [], up = lv[1] > lv[0];
	if (up) {
		const fresh = (C?.recipes || []).filter(r => r.alq > lv[0] && r.alq <= lv[1]);
		for (const t of TECS.filter(t => t[0] > lv[0] && t[0] <= lv[1])) lines.push(`Técnica nova: ${t[1]}`);
		if (fresh.length) lines.push(fresh.length > 3 ? `${fresh.length} receitas novas` : `Receita nova: ${fresh.map(r => nameOf(r.item)).join(', ')}`);
	}
	for (const [i, n] of star.slice(0, 2)) lines.push(`${nameOf(C?.get(i)?.item)}: ${n} ${n === 1 ? 'estrela' : 'estrelas'}`);
	if (first) lines.push(first === 1 ? 'Primeira vez desta receita: bônus de EXP' : `${first} receitas pela primeira vez: bônus de EXP`);
	if (lines.length || up) NotifyCenter.aviso({ icon: '⚗', title: up ? `Alquimia nível ${lv[1]}!` : 'Alquimia', text: lines.join(' · ') || titleOf(lv[1]), cls: up ? 'fav' : 'rank', click: () => { tab = 'lv'; win.open(); drawPane(); } });
}
/** ExtensionBridge: "@@event alquimia receitas" (o admin mudou uma receita, #1189) ou "guardou …" (CraftKit). */
win.serverEvent = text => {
	if (text.startsWith('npc ')) { if (data?.npc) data.npc.ok = +text.slice(4); if (win.__active && C && !run) drawPane(); return; }   // falou com o NPC do ofício ou saiu de perto (#1437)
	if (text === 'receitas') { rows.clear(); terms.clear(); globalThis.__alquimiaReceitas?.changed?.(); changed(200); return; }
	if (text.startsWith('nivel ')) {   // subiu usando um item, não fazendo
		celebrate([{ g: { lv: text.split(' ').slice(1).map(Number), first: [], star: [] } }]);
		changed(400);
		return;
	}
	craft.serverEvent(text);
};
function summary(x) {
	const parts = x.done && x.why ? [`<span class="aq-warn">Parou em ${fmt(x.done)} de ${fmt(x.goal)}: ${x.why}.</span>`] : [];
	if (x.g.noexp) parts.push(`<span class="aq-warn">${fmt(x.g.noexp)} sem EXP: use os que já fez.</span>`);
	const more = Object.entries(x.made).filter(([i]) => +i !== x.r.item).map(([i, n]) => `${label(i)} ${fmt(n)}`);
	if (more.length) parts.push(`Também saiu: ${more.join(', ')}.`);
	const places = Object.entries(x.from).map(([page, n]) => `${fmt(n)} ${+page ? `da Kafra p.${page}` : 'da Mochila'}`);
	if (places.length) parts.push(`Materiais: ${places.join(', ')}.`);
	const kept = Object.entries(x.put).map(([page, n]) => `${fmt(n)} no depósito ${page}`);
	if (kept.length) parts.push(`Guardou na Kafra: ${kept.join(', ')}.`);
	return parts.join(' ');
}
const strip = text => { const box = document.createElement('i'); box.innerHTML = text; return box.textContent; };
async function finish(list) { run = null; await refresh(); if (C) celebrate(list); if (deposits.length) loadDeposits(); }
/** Muito feito e sem usar não dá EXP: pergunta antes (#1484). */
const sure = jobs => OficioKit.semExp(win, jobs, C, data.cfg);
const askOne = async () => { const r = current(); if (r && !away() && await sure([[r, times(r)]])) makeOne(); };
const askQueue = async () => { if (!away() && await sure(queue.map(j => [C.get(j.i), j.n]))) makeQueue(); };
async function makeOne() {
	const r = current(), n = r && Math.min(times(r), C.most(r));
	if (run || !n || !r.open || away()) return;
	run = { recipe: r.i, stop: false, short: n <= ACT };
	out = '';
	drawPane();
	working(r, n);
	const since = performance.now(), x = await brew(r, n);
	await suspense(since);
	reveal(x);
	out = card(x);
	await finish([x]);
	flash(toneOf(x));
	const [title, sub] = verdict(x);
	setMessage(`${title}${/[!.]$/.test(title) ? '' : ' ·'} ${x.done && x.why ? `parou: ${strip(x.why)}` : sub}`, toneOf(x) !== 'ok' ? 'bad' : x.why ? 'warn' : 'ok');
}
async function makeQueue() {
	if (run || !queue.length || away()) return;
	run = { stop: false };
	const list = [], results = [];
	let short = 0;
	for (const job of queue) job.st = '';
	for (const job of queue) {
		if (run.stop) break;
		const r = C.get(job.i);
		run.recipe = job.i;
		job.st = 'fazendo…';
		drawPane();
		working(r, job.n);
		const since = performance.now(), x = await brew(r, job.n);
		await suspense(since);
		reveal(x);
		job.st = x.done >= x.goal ? '<span class="ui-up">feito</span>' : `<span class="aq-bad">${fmt(x.done)} de ${fmt(x.goal)}</span>`;
		short += x.done < x.goal || toneOf(x) !== 'ok' ? 1 : 0;
		list.push(card(x));
		results.push(x);
		out = list.join('');
		drawPane();
		if (job !== queue.at(-1)) await suspense(performance.now());  // dá tempo de ver cada resultado
	}
	await finish(results);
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
	$('.aq-setlv').value = data.al.lv;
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

async function setLevel() {
	const lv = Number($('.aq-setlv').value);
	try { await request(`ofnivel ${lv}`); setMessage(`Sua Alquimia está no nível ${lv}.`, 'ok'); refresh(); } catch (error) { setMessage(error.message, 'bad'); }
}

// ---------------------------------------------------------------- janela
win.setTransport = fn => { ask = fn; };
win.open = function () { keepOpen = true; if (!this.__active) this.append(); if (!run) refresh(); if (!deposits.length) loadDeposits(); if (tab === 'fame') loadFame(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
function onClick(event) {
	const b = event.target.closest('button, [data-r], [data-kit], [data-map]'), d = b?.dataset;
	if (!b || b.disabled) return;
	if (d.act === 'stop') { if (run) { run.stop = true; b.disabled = true; b.textContent = 'Parando…'; } return; }
	if (d.map) { WorldData.actions?.open?.(d.map); return; }
	if (d.book || d.fam) { if (run || !C) return; if (d.book) prefs.book = d.book; prefs.fam = d.fam || 'all'; save(); query = ''; const box = $('.aq-search'); box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); pickFamily(); draw(); return; }
	if (b.classList.contains('aq-only')) { prefs.only = !prefs.only; save(); drawList(); return; }
	if (!C || run) return;
	if (d.r || d.tab) scene.clear();
	if (d.r) { sel = +d.r; if (tab !== 'hunt') tab = 'rec'; out = ''; drawList(); drawPane(); }
	else if (d.kit) addKit(+d.kit);
	else if (d.tab) { tab = d.tab; out = ''; drawPane(); if (tab === 'fame') loadFame(); }
	else if (d.first) { prefs.first = d.first; save(); refresh(); }
	else if (d.n) { setTimes(current(), d.n === 'max' ? Math.max(1, C.most(current())) : +d.n); drawPane(); }
	else if (d.act === 'guide') openGuide('fama');
	else if (d.act === 'drops') { hunt.limpar(); drawPane(); }
	else if (d.del) { queue.splice(+d.del, 1); drawPane(); }
	else if (d.hom) homun(d.hom);
	else if (d.act === 'hunt') { const at = b.getBoundingClientRect(); UsarNaCacada.abrir(current().item, at.left, at.bottom + 2, win); }
	else if (d.act === 'make') askOne();
	else if (d.act === 'runq') askQueue();
	else if (d.act === 'clearq') { queue = []; out = ''; drawPane(); }
	else if (d.act === 'queue') { const r = current(); enqueue([{ i: r.i, n: times(r) }], `${nameOf(r.item)} ×${fmt(times(r))}`); }
}
/** Família nova: mostra a primeira receita dela; o Twilight abre a fila com os kits. */
function pickFamily() {
	const test = familyTest(prefs.fam);
	out = '';
	if (prefs.fam === 'tw') { tab = 'queue'; return; }
	if (C && !(test ? test(current()) : isOwn(current()) === (prefs.book === 'own'))) { sel = (inBook().filter(r => !test || test(r)).sort((a, b) => b.open - a.open || b.alq - a.alq)[0] || current()).i; if (tab !== 'hunt') tab = 'rec'; }
	else if (tab === 'queue') tab = 'rec';
}
function onChange(event) {
	const n = event.target;
	if (n.classList.contains('aq-kafra')) { if (run) { n.checked = prefs.kafra; return; } prefs.kafra = n.checked; save(); refresh(); }
	else if (n.classList.contains('aq-chain')) { if (run) { n.checked = prefs.chain; return; } prefs.chain = n.checked; save(); recount(); drawList(); drawPane(); }
	else if (n.classList.contains('aq-n')) { setTimes(current(), Math.max(1, Math.min(MAX_USES, Number(n.value.replace(/\D/g, '')) || 1))); if (!run) drawPane(); }
	else if (n.classList.contains('aq-dest')) { prefs.dest = n.value; if (n.value === 'stop') prefs.all = false; save(); drawDest(); $('.aq-all').checked = prefs.all; }
	else if (n.classList.contains('aq-all')) { prefs.all = n.checked; save(); }
	else if (n.classList.contains('aq-fxsel')) { prefs.fx = n.value; save(); if (n.value === 'off') scene.clear(); }
}
win.init = function () {
	const r = this.getRoot();
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.aq-title');
	$('.aq-close').addEventListener('click', () => this.close());
	const mapButton = m => `<button class="ui-btn sm" data-go="map:${m}" data-map="${m}">${esc(mapLabel(m))}</button>`;
	guide = WinGuide.attach(win, { title: 'Como funciona a Alquimia', topics: () => topics(() => ({ data, C, fame, name: label, map: mapButton })), paint: fillSlots, go: where => { if (where.startsWith('map:')) WorldData.actions?.open?.(where.slice(4)); else if (!run && C) { tab = where; out = ''; drawPane(); if (tab === 'fame') loadFame(); } } });
	$('.aq-help').addEventListener('click', () => openGuide());
	$('.aq-refresh').addEventListener('click', () => { if (!run) { hunt.limpar(); refresh(); loadDeposits(); } });
	$('.aq-admin').addEventListener('click', openConfig);
	$('.aq-recipes').addEventListener('click', () => UIManager.getComponent('AlquimiaReceitas').open());
	$('.aq-config-cancel').addEventListener('click', () => { $('.aq-config').hidden = true; });
	$('.aq-config-default').addEventListener('click', () => fillConfig(config.def));
	$('.aq-config-save').addEventListener('click', saveConfig);
	$('.aq-setlv-go').addEventListener('click', setLevel);
	let typing = null;
	$('.aq-search').addEventListener('input', event => { query = event.target.value.trim(); clearTimeout(typing); typing = setTimeout(() => { if (win.__active && C) drawList(); }, 120); });
	$('.aq-main').addEventListener('click', onClick);
	$('.aq-first').addEventListener('click', onClick);
	r.addEventListener('change', onChange);
	r.addEventListener('keydown', event => {   // número e busca não viram tecla do jogo
		if (event.target.matches('input') && event.key !== 'Escape') { event.stopPropagation(); if (event.key === 'Enter' && event.target.classList.contains('aq-n')) event.target.blur(); }
	});
	MapTooltip.delegate(r, '[data-map]', n => n.dataset.map, { foot: ['Clique: ficha no Atlas'] });
	Mesa.onChange(drawMesa);
	window.addEventListener('ro-drops', () => hunt.limpar());   // drop editado no jogo
	scene = StageFx.attach($('.aq-scene'), { mode: () => prefs.fx === 'win' ? 'full' : prefs.fx, slim: () => tab === 'queue' });
	$('.aq-fxsel').value = prefs.fx;
	resizer = WinResize.attach(win, { box: () => $('#AlquimiaWindow'), prefs, min: { w: 1100, h: 700 } });
	keyControl = mountHotkeyControl({ root: r, record: $('.aq-key'), clear: $('.aq-key-clear'), theme: 'dark', get: hotkey.key, set: hotkey.set });
	MarketPrices.onChange(() => { if (win.__active && tab === 'rec' && !run && C && !root().activeElement?.matches?.('.aq-n')) drawPane(); });
};
win.onAppend = function () { resizer?.apply(); hookInventory(); draw(); clearInterval(tick); tick = setInterval(drawMesa, 10000); if (dirty) changed(2500); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const open = $$('.ui-dialog').find(d => !d.hidden);
	if (open) open.hidden = true; else this.close();
	return false;
};
win.onRemove = function () {
	// Troca de mapa também passa aqui: o pedido em voo termina no servidor; a janela não pede o próximo.
	if (run) run.stop = true;
	clearInterval(tick);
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
